import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

// The form runs on the development-only page; the API is answered here.
const PATH = "/styleguide/event-form";
const EVENTS = "**/api/v1/events";
const FLYER = "**/api/v1/events/*/flyer";

const png = (width = 60, height = 40) =>
  sharp({ create: { width, height, channels: 3, background: "#7a1f3d" } })
    .png()
    .toBuffer();

async function open(page: Page) {
  await page.route("**/api/v1/auth/csrf", (route) =>
    route.fulfill({ json: { csrfToken: "t" } }),
  );
  await page.goto(PATH);
  await expect(page.getByLabel(/^Time zone/)).not.toHaveValue("");
  await expect(
    page.getByRole("textbox", { name: /^Description/ }),
  ).toBeVisible();
}

const picker = (page: Page) => page.locator('input[type="file"]');
const flyerPreview = (page: Page) =>
  page.getByLabel("Invite preview").getByAltText("Event flyer");

async function pick(
  page: Page,
  buffer: Buffer,
  name = "flyer.png",
  mimeType = "image/png",
) {
  await picker(page).setInputFiles({ name, mimeType, buffer });
}

test("a chosen image shows at once, before anything is uploaded", async ({
  page,
}) => {
  await open(page);
  let uploads = 0;
  await page.route(FLYER, (route) => {
    uploads += 1;
    return route.fulfill({ json: { event: { id: "e1" } } });
  });
  await pick(page, await png());
  await expect(page.getByAltText("Flyer preview")).toBeVisible();
  await expect(flyerPreview(page)).toBeVisible();
  await expect(
    page.getByText("flyer.png will be uploaded when you save."),
  ).toBeVisible();
  expect(uploads).toBe(0);
  const src = await page.getByAltText("Flyer preview").getAttribute("src");
  expect(src).toMatch(/^blob:/);
});

test("saving uploads the image, with the CSRF token, to the new event", async ({
  page,
}) => {
  await open(page);
  let upload:
    { url: string; type: string; csrf: string; body: string } | undefined;
  await page.route(EVENTS, (route) =>
    route.fulfill({ status: 201, json: { event: { id: "e1" } } }),
  );
  await page.route(FLYER, (route) => {
    const request = route.request();
    upload = {
      url: request.url(),
      type: request.headers()["content-type"] ?? "",
      csrf: request.headers()["x-csrf-token"] ?? "",
      body: request.postDataBuffer()?.toString("latin1") ?? "",
    };
    expect(request.method()).toBe("PUT");
    return route.fulfill({ json: { event: { id: "e1" } } });
  });
  await pick(page, await png(), "my party.png");
  await page.getByLabel(/^Title/).fill("Party");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Created event e1" }),
  ).toBeVisible();
  expect(upload?.url).toContain("/api/v1/events/e1/flyer");
  expect(upload?.type).toMatch(/^multipart\/form-data; boundary=/);
  expect(upload?.csrf).toBe("t");
  expect(upload?.body).toContain('name="flyer"');
  expect(upload?.body).toContain("PNG");
});

const bad: [
  string,
  () => Promise<{ buffer: Buffer; name: string; type: string }>,
  string,
][] = [
  [
    "a text file",
    async () => ({
      buffer: Buffer.from("hello"),
      name: "a.txt",
      type: "text/plain",
    }),
    "JPG, PNG or WebP",
  ],
  [
    "an SVG",
    async () => ({
      buffer: Buffer.from("<svg/>"),
      name: "a.svg",
      type: "image/svg+xml",
    }),
    "JPG, PNG or WebP",
  ],
  [
    "a GIF",
    async () => ({
      buffer: await sharp({
        create: { width: 4, height: 4, channels: 3, background: "#fff" },
      })
        .gif()
        .toBuffer(),
      name: "a.gif",
      type: "image/gif",
    }),
    "JPG, PNG or WebP",
  ],
  [
    "a file over 5 MB",
    async () => ({
      buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
      name: "a.png",
      type: "image/png",
    }),
    "larger than 5 MB",
  ],
  [
    "an image over 4000 pixels",
    async () => ({
      buffer: await png(4001, 8),
      name: "a.png",
      type: "image/png",
    }),
    "4000 × 4000",
  ],
  [
    "a broken image",
    async () => ({
      buffer: Buffer.from("not really a png"),
      name: "a.png",
      type: "image/png",
    }),
    "couldn't be read",
  ],
];
for (const [name, make, message] of bad) {
  test(`${name} is refused at once, with a reason`, async ({ page }) => {
    await open(page);
    const file = await make();
    await pick(page, file.buffer, file.name, file.type);
    await expect(
      page.getByRole("alert").filter({ hasText: message }),
    ).toBeVisible();
    await expect(page.getByAltText("Flyer preview")).toHaveCount(0);
    await expect(picker(page)).toHaveAttribute("aria-invalid", "true");
  });
}

test("a refused file doesn't replace a good one", async ({ page }) => {
  await open(page);
  await pick(page, await png());
  await pick(page, Buffer.from("hello"), "a.txt", "text/plain");
  await expect(
    page.getByRole("alert").filter({ hasText: "JPG, PNG or WebP" }),
  ).toBeVisible();
  await expect(page.getByAltText("Flyer preview")).toBeVisible();
});

test("an image can be dropped on the zone", async ({ page }) => {
  await open(page);
  const data = (await png()).toString("base64");
  const transfer = await page.evaluateHandle((base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "dropped.png", { type: "image/png" }));
    return dt;
  }, data);
  const zone = page.getByText("Choose an image, or drop one here");
  await zone.dispatchEvent("dragover", { dataTransfer: transfer });
  await zone.dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.getByAltText("Flyer preview")).toBeVisible();
  await expect(
    page.getByText("dropped.png will be uploaded when you save."),
  ).toBeVisible();
});

test("remove and replace", async ({ page }) => {
  await open(page);
  await pick(page, await png(), "one.png");
  await page
    .getByRole("button", { name: "Replace flyer" })
    .click()
    .catch(() => undefined);
  await pick(page, await png(80, 80), "two.png");
  await expect(
    page.getByText("two.png will be uploaded when you save."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remove flyer" }).click();
  await expect(page.getByAltText("Flyer preview")).toHaveCount(0);
  await expect(flyerPreview(page)).toHaveCount(0);
  await expect(
    page.getByText("Choose an image, or drop one here"),
  ).toBeVisible();
});

test("the server's refusal shows on the field, and the event is still saved", async ({
  page,
}) => {
  await open(page);
  await page.route(EVENTS, (route) =>
    route.fulfill({ status: 201, json: { event: { id: "e1" } } }),
  );
  await page.route(FLYER, (route) =>
    route.fulfill({
      status: 422,
      json: {
        error: {
          code: "validation",
          message: "x",
          fields: {
            flyer: [
              "The image is larger than 4000 × 4000 pixels. Resize it and try again.",
            ],
          },
        },
      },
    }),
  );
  await pick(page, await png());
  await page.getByLabel(/^Title/).fill("Party");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Created event e1" }),
  ).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "4000 × 4000" }),
  ).toBeVisible();
});

test("a chosen flyer counts as an unsaved change", async ({ page }) => {
  await open(page);
  await pick(page, await png());
  const messages: string[] = [];
  page.on("dialog", async (dialog) => {
    messages.push(dialog.message());
    await dialog.dismiss();
  });
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect.poll(() => messages.length).toBe(1);
});

test("the zone works from the keyboard", async ({ page }) => {
  await open(page);
  await picker(page).focus();
  await expect(picker(page)).toBeFocused();
  await expect(
    page.getByText("Choose an image, or drop one here"),
  ).toBeVisible();
});

test.describe("at 360 px wide", () => {
  test.use({ viewport: { width: 360, height: 800 } });
  test("empty and with an image, it fits and is accessible", async ({
    page,
  }) => {
    await open(page);
    for (const withImage of [false, true]) {
      if (withImage) {
        await pick(page, await png(3000, 2000), "big.png");
        await expect(page.getByAltText("Flyer preview")).toBeVisible();
      }
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      const violations = (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations;
      expect(
        violations.map(
          (v) =>
            `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 120)).join(" | ")}`,
        ),
      ).toEqual([]);
    }
  });
});
