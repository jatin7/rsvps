import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The screens run on the development-only page; the API is answered here.
const PATH = "/styleguide/events";

async function open(page: Page, query = "") {
  await page.route("**/api/v1/auth/csrf", (route) =>
    route.fulfill({ json: { csrfToken: "t" } }),
  );
  await page.goto(`${PATH}${query}`);
  await expect(page.getByRole("heading", { name: "Event page" })).toBeVisible();
}

const dialog = (page: Page) => page.getByRole("dialog");
const toast = (page: Page, text: string) =>
  page.getByRole("region", { name: /Notifications/ }).getByText(text);

test.describe("the list", () => {
  test("shows each event with its status, date in its own zone and place", async ({
    page,
  }) => {
    await open(page);
    const items = page
      .getByRole("list")
      .filter({ has: page.getByRole("link", { name: "Backyard party" }) })
      .getByRole("listitem");
    await expect(items).toHaveCount(4);
    await expect(items.nth(0)).toContainText("Published");
    await expect(items.nth(0)).toContainText("Sat, Jun 1, 2030, 6:00 PM CDT");
    await expect(items.nth(0)).toContainText("12 Elm Street");
    await expect(items.nth(1)).toContainText("No date yet");
    await expect(items.nth(1)).toContainText("Draft");
    await expect(items.nth(2)).toContainText("Cancelled");
    await expect(items.nth(3)).toContainText("Over");
    await expect(
      page.getByRole("link", { name: "Backyard party" }),
    ).toHaveAttribute("href", "/events/e1");
  });

  test("the filter is links, and the current one is marked", async ({
    page,
  }) => {
    await open(page);
    const nav = page.getByRole("navigation", {
      name: "Filter events by status",
    });
    await expect(nav.getByRole("link", { name: "All" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(nav.getByRole("link", { name: "Drafts" })).toHaveAttribute(
      "href",
      "/styleguide/events?filter=DRAFT",
    );
    await nav.getByRole("link", { name: "Published" }).click();
    await expect(page).toHaveURL(/filter=PUBLISHED/);
    await expect(nav.getByRole("link", { name: "Published" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByText("None of your events match this filter."),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Show all events" }),
    ).toBeVisible();
  });

  test("no events: an empty state with a way to create one", async ({
    page,
  }) => {
    await open(page, "?list=empty");
    await expect(
      page.getByRole("heading", { name: "No events yet" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Create event" }),
    ).toHaveAttribute("href", "/events/new");
  });
});

test.describe("a draft", () => {
  test("publishes, and says so", async ({ page }) => {
    await open(page, "?status=DRAFT");
    let request: { url: string; csrf: string; method: string } | undefined;
    await page.route("**/api/v1/events/e1/publish", (route) => {
      const r = route.request();
      request = {
        url: r.url(),
        csrf: r.headers()["x-csrf-token"] ?? "",
        method: r.method(),
      };
      return route.fulfill({ json: { event: { id: "e1" } } });
    });
    await expect(
      page.getByRole("button", { name: "Copy invite link" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(toast(page, "Event published")).toBeVisible();
    expect(request).toMatchObject({ method: "POST", csrf: "t" });
    expect(request?.url).toContain("/api/v1/events/e1/publish");
  });

  test("an incomplete event lists what's missing, in an alert", async ({
    page,
  }) => {
    await open(page, "?status=DRAFT");
    await page.route("**/api/v1/events/e1/publish", (route) =>
      route.fulfill({
        status: 422,
        json: {
          error: {
            code: "validation",
            message:
              "This event can't be published yet. Fix the problems listed and try again.",
            fields: {
              startsAt: ["Add a start time before publishing."],
              timeZone: ["Choose a time zone before publishing."],
            },
          },
        },
      }),
    );
    await page.getByRole("button", { name: "Publish" }).click();
    const alert = page
      .locator('[role="alert"]')
      .filter({ hasText: "published yet" });
    await expect(alert).toContainText("can't be published yet");
    await expect(
      page.getByText("Add a start time before publishing."),
    ).toBeVisible();
    await expect(
      page.getByText("Choose a time zone before publishing."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Publish" })).toBeEnabled();
  });
});

test.describe("a published event", () => {
  test("copies the invite link and announces it", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    await page.getByRole("button", { name: "Copy invite link" }).click();
    await expect(toast(page, "Invite link copied")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "https://rsvp.example.test/i/Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MDEy",
    );
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  });

  test("the copy toast is in a live region, so screen readers hear it", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    await page.getByRole("button", { name: "Copy invite link" }).click();
    const live = page
      .locator("[aria-live]")
      .filter({ hasText: "Invite link copied" });
    await expect(live.first()).toBeAttached();
  });

  test("when the clipboard is refused, the link is selected to copy by hand", async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: () => Promise.reject(new Error("no")) },
        configurable: true,
      });
    });
    await page.getByRole("button", { name: "Copy invite link" }).click();
    await expect(toast(page, "Couldn't copy automatically")).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Invite link" }),
    ).toBeFocused();
  });

  test("cancelling asks first, and Keep event changes nothing", async ({
    page,
  }) => {
    await open(page);
    let calls = 0;
    await page.route("**/api/v1/events/e1/cancel", (route) => {
      calls += 1;
      return route.fulfill({ json: { event: { id: "e1" } } });
    });
    await page.getByRole("button", { name: "Cancel event" }).click();
    await expect(dialog(page)).toContainText("Cancel this event?");
    await dialog(page).getByRole("button", { name: "Keep event" }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(calls).toBe(0);
    await page.getByRole("button", { name: "Cancel event" }).click();
    await dialog(page).getByRole("button", { name: "Cancel event" }).click();
    await expect(toast(page, "Event cancelled")).toBeVisible();
    expect(calls).toBe(1);
  });

  test("Escape closes the dialog and focus returns to the button", async ({
    page,
  }) => {
    await open(page);
    const trigger = page.getByRole("button", { name: "Cancel event" });
    await trigger.click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
});

test.describe("delete", () => {
  test("asks first, then removes the event", async ({ page }) => {
    await open(page, "?status=DRAFT");
    let request: { method: string; csrf: string } | undefined;
    await page.route("**/api/v1/events/e1", (route) => {
      const r = route.request();
      request = { method: r.method(), csrf: r.headers()["x-csrf-token"] ?? "" };
      return route.fulfill({ status: 204 });
    });
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(dialog(page)).toContainText("Delete this event?");
    await dialog(page).getByRole("button", { name: "Delete event" }).click();
    await expect(toast(page, "Event deleted")).toBeVisible();
    await expect(page.getByText("Back to the list.")).toBeVisible();
    expect(request).toEqual({ method: "DELETE", csrf: "t" });
  });

  test("a failed delete says why and keeps the event", async ({ page }) => {
    await open(page, "?status=DRAFT");
    await page.route("**/api/v1/events/e1", (route) =>
      route.fulfill({
        status: 404,
        json: {
          error: { code: "not_found", message: "We couldn't find that." },
        },
      }),
    );
    await page.getByRole("button", { name: "Delete" }).click();
    await dialog(page).getByRole("button", { name: "Delete event" }).click();
    await expect(
      page
        .locator('[role="alert"]')
        .filter({ hasText: "We couldn't find that." }),
    ).toBeVisible();
    await expect(page.getByText("Back to the list.")).toHaveCount(0);
  });
});

test("a cancelled or finished event can't be published or cancelled again", async ({
  page,
}) => {
  for (const status of ["CANCELLED", "COMPLETED"]) {
    await open(page, `?status=${status}`);
    await expect(page.getByRole("button", { name: "Publish" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Cancel event" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete" })).toBeVisible();
  }
});

test.describe("at 360 px wide", () => {
  test.use({ viewport: { width: 360, height: 800 } });
  test("a long title doesn't scroll sideways, and there are no axe violations", async ({
    page,
  }) => {
    await open(page);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations.map(
        (v) =>
          `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 100)).join(" | ")}`,
      ),
    ).toEqual([]);
  });

  test("the open dialog has no axe violations", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Cancel event" }).click();
    await expect(dialog(page)).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
