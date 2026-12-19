import { expect, test, type Page } from "@playwright/test";

// The editor runs on the development-only form page; the API is answered here.
const PATH = "/styleguide/event-form";

async function open(page: Page) {
  await page.route("**/api/v1/auth/csrf", (route) =>
    route.fulfill({ json: { csrfToken: "t" } }),
  );
  await page.goto(PATH);
  await expect(page.getByLabel(/^Time zone/)).not.toHaveValue("");
  await expect(editor(page)).toBeVisible();
}

const editor = (page: Page) =>
  page.getByRole("textbox", { name: /^Description/ });
const toolbar = (page: Page) =>
  page.getByRole("toolbar", { name: "Formatting" });

test("formatting is applied and shown in the preview", async ({ page }) => {
  await open(page);
  await editor(page).click();
  await toolbar(page)
    .getByRole("button", { name: "Heading", exact: true })
    .click();
  await page.keyboard.type("The plan");
  await page.keyboard.press("Enter");
  const bold = toolbar(page).getByRole("button", { name: "Bold" });
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("Bring food");
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.type(" and drinks");
  await page.keyboard.press("Enter");
  await toolbar(page).getByRole("button", { name: "Bulleted list" }).click();
  await page.keyboard.type("Salad");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Bread");

  const preview = page.getByLabel("Invite preview");
  await expect(
    preview.getByRole("heading", { level: 2, name: "The plan" }),
  ).toBeVisible();
  await expect(preview.locator("strong")).toHaveText("Bring food");
  await expect(preview.getByRole("listitem")).toHaveText(["Salad", "Bread"]);

  let body: Record<string, unknown> | undefined;
  await page.route("**/api/v1/events", async (route) => {
    body = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { event: { id: "e1" } } });
  });
  await page.getByLabel(/^Title/).fill("Party");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Created event" }),
  ).toBeVisible();
  expect(String(body?.descriptionHtml)).toContain("<h2>The plan</h2>");
  expect(String(body?.descriptionHtml)).toContain(
    "<strong>Bring food</strong>",
  );
  expect(body?.descriptionJson).toMatchObject({ type: "doc" });
});

test("the toolbar works from the keyboard and Tab leaves the editor", async ({
  page,
}) => {
  await open(page);
  await page.getByLabel(/^Theme colour/).focus();
  await page.keyboard.press("Tab"); // the colour picker
  await page.keyboard.press("Tab"); // the toolbar: one tab stop
  const bold = toolbar(page).getByRole("button", { name: "Bold" });
  await expect(bold).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(
    toolbar(page).getByRole("button", { name: "Italic" }),
  ).toBeFocused();
  await page.keyboard.press("End");
  await expect(
    toolbar(page).getByRole("button", { name: "Link" }),
  ).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("Space");
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  // Using a toolbar button puts the cursor back in the text.
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("hi");
  await page.keyboard.press("Tab");
  // Next in the page: the flyer picker.
  await expect(page.locator('input[type="file"]')).toBeFocused();
});

test("Tab inside a list moves on instead of indenting", async ({ page }) => {
  await open(page);
  await editor(page).click();
  await toolbar(page).getByRole("button", { name: "Bulleted list" }).click();
  await page.keyboard.type("one");
  await page.keyboard.press("Tab");
  // Next in the page: the flyer picker.
  await expect(page.locator('input[type="file"]')).toBeFocused();
});

test("links are added from the toolbar, with a bad address refused", async ({
  page,
}) => {
  await open(page);
  await editor(page).click();
  await page.keyboard.type("Visit our site");
  await page.keyboard.press("Shift+Home");
  await toolbar(page).getByRole("button", { name: "Link" }).click();
  const address = page.getByLabel("Link address");
  await expect(address).toBeFocused();
  await address.fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Enter a web address")).toBeVisible();
  await address.fill("example.com/party");
  await address.press("Enter");
  const link = page
    .getByLabel("Invite preview")
    .getByRole("link", { name: "Visit our site" });
  await expect(link).toHaveAttribute("href", "https://example.com/party");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
});

test("pasted dangerous HTML never becomes anything but allowed formatting", async ({
  page,
}) => {
  await open(page);
  await editor(page).click();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData(
      "text/html",
      '<p onclick="window.__x=1">hi<script>window.__x=2</script><img src=x onerror="window.__x=3"><a href="javascript:window.__x=4">bad</a></p>',
    );
    document.querySelector('[role="textbox"][aria-multiline]')!.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  const html = await editor(page).innerHTML();
  expect(html).not.toMatch(/<script|<img|onclick|onerror|javascript:/i);
  expect(
    await page.evaluate(() => (window as unknown as { __x?: number }).__x),
  ).toBeUndefined();
});

test("a description that is too long says so", async ({ page }) => {
  await open(page);
  await editor(page).click();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "a".repeat(10_001));
    document.querySelector('[role="textbox"][aria-multiline]')!.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(page.getByText(/description is too long/i)).toBeVisible();
});

test("a server error on the description shows under the editor", async ({
  page,
}) => {
  await open(page);
  await page.route("**/api/v1/events", (route) =>
    route.fulfill({
      status: 422,
      json: {
        error: {
          code: "validation",
          message: "x",
          fields: { descriptionHtml: ["The description is too long."] },
        },
      },
    }),
  );
  await page.getByLabel(/^Title/).fill("Party");
  await editor(page).click();
  await page.keyboard.type("hello");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("The description is too long.")).toBeVisible();
  await expect(editor(page)).toHaveAttribute("aria-invalid", "true");
});
