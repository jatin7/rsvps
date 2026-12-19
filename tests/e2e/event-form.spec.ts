import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The form runs on a development-only page with no sign-in, so the API calls
// are answered here. The real endpoints are covered by the API tests.
const PATH = "/styleguide/event-form";
const CSRF = "**/api/v1/auth/csrf";
const EVENTS = "**/api/v1/events";

async function open(page: Page) {
  await page.route(CSRF, (route) =>
    route.fulfill({ json: { csrfToken: "test-token" } }),
  );
  await page.goto(PATH);
  // The browser's time zone is applied once the page has hydrated.
  await expect(page.getByLabel(/^Time zone/)).not.toHaveValue("");
  // The description editor loads in the browser only.
  await expect(
    page.getByRole("textbox", { name: /^Description/ }),
  ).toBeVisible();
}

test.use({ timezoneId: "America/Chicago" });

test("a draft needs only a title, and says so instantly", async ({ page }) => {
  await open(page);
  const title = page.getByLabel(/^Title/);
  await title.focus();
  await title.blur();
  await expect(
    page.getByRole("alert").filter({ hasText: "Enter a title." }),
  ).toBeVisible();
  await expect(title).toHaveAttribute("aria-invalid", "true");

  let body: Record<string, unknown> | undefined;
  await page.route(EVENTS, async (route) => {
    body = route.request().postDataJSON();
    expect(route.request().headers()["x-csrf-token"]).toBe("test-token");
    await route.fulfill({ status: 201, json: { event: { id: "abc" } } });
  });
  await title.fill("Backyard party");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Created event abc" }),
  ).toBeVisible();
  expect(body).toEqual({
    title: "Backyard party",
    timeZone: "America/Chicago",
  });
});

test("Save also needs a start time", async ({ page }) => {
  await open(page);
  await page.getByLabel(/^Title/).fill("Party");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Enter when the event starts.")).toBeVisible();
});

test("times are read in the event's zone and sent as instants", async ({
  page,
}) => {
  await open(page);
  await page.getByLabel(/^Time zone/).selectOption("Pacific/Auckland");
  await page.getByLabel(/^Title/).fill("Diwali");
  await page.getByLabel(/^Starts/).fill("2027-11-05T18:00");
  await page.getByLabel(/^Ends/).fill("2027-11-05T17:00");
  await page.getByLabel(/^Ends/).blur();
  await expect(
    page.getByText("The end can't be before the start."),
  ).toBeVisible();
  await page.getByLabel(/^Ends/).fill("2027-11-05T22:00");

  await expect(page.getByLabel("Invite preview")).toContainText("6:00 PM");
  await expect(page.getByLabel("Invite preview")).toContainText("GMT+13");

  let body: Record<string, unknown> | undefined;
  await page.route(EVENTS, async (route) => {
    body = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { event: { id: "x" } } });
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Created event" }),
  ).toBeVisible();
  expect(body).toMatchObject({
    startsAt: "2027-11-05T05:00:00.000Z",
    endsAt: "2027-11-05T09:00:00.000Z",
    timeZone: "Pacific/Auckland",
  });
});

test("the theme colour shows in the preview", async ({ page }) => {
  await open(page);
  await page.getByLabel(/^Theme colour/).fill("#000080");
  const header = page.getByLabel("Invite preview").locator("div").first();
  await expect(header).toHaveCSS("background-color", "rgb(0, 0, 128)");
  await expect(header).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.getByLabel(/^Theme colour/).fill("red");
  await page.getByLabel(/^Theme colour/).blur();
  await expect(page.getByText("Use a colour like #1A2B3C.")).toBeVisible();
});

test("the server's field errors appear on their fields", async ({ page }) => {
  await open(page);
  await page.route(EVENTS, (route) =>
    route.fulfill({
      status: 422,
      json: {
        error: {
          code: "validation",
          message: "Some fields are invalid.",
          fields: {
            title: ["That title is taken."],
            maxGuestsPerRsvp: ["At most 1000."],
          },
        },
      },
    }),
  );
  await page.getByLabel(/^Title/).fill("Party");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("That title is taken.")).toBeVisible();
  await expect(page.getByLabel(/^Most people/)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
});

test("a failure with no field is shown at the top", async ({ page }) => {
  await open(page);
  await page.route(EVENTS, (route) =>
    route.fulfill({
      status: 429,
      json: {
        error: {
          code: "rate_limited",
          message: "Too many attempts. Try again in 5 minutes.",
        },
      },
    }),
  );
  await page.getByLabel(/^Title/).fill("Party");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Too many attempts",
  );
});

test("leaving with unsaved changes asks first", async ({ page }) => {
  await open(page);
  await page.getByLabel(/^Title/).fill("Party");
  const messages: string[] = [];
  page.on("dialog", async (dialog) => {
    messages.push(dialog.message());
    await dialog.dismiss();
  });
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect.poll(() => messages.length).toBe(1);
  expect(messages[0]).toContain("unsaved changes");
  await expect(page).toHaveURL(new RegExp(`${PATH}$`));
});

test("with nothing changed, leaving needs no confirmation", async ({
  page,
}) => {
  await open(page);
  let asked = false;
  page.on("dialog", async (dialog) => {
    asked = true;
    await dialog.dismiss();
  });
  await page.getByRole("link", { name: "Cancel" }).click();
  await page.waitForURL(/\/(dashboard|login)/);
  expect(asked).toBe(false);
});

test.describe("at 360 px wide", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("it fits, is accessible and the buttons are reachable", async ({
    page,
  }) => {
    await open(page);
    await page.getByLabel(/^Title/).fill("Party");
    await page.getByLabel(/^Theme colour/).fill("#7a1f3d");
    // A long word with no spaces must wrap, not widen the page.
    await page.getByLabel(/^Location/).fill("L".repeat(150));
    await page.getByLabel(/^Title/).fill("T".repeat(190));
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
    expect(violations.map((v) => v.id)).toEqual([]);
    const save = page.getByRole("button", { name: "Save", exact: true });
    await save.scrollIntoViewIfNeeded();
    const box = await save.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  });
});
