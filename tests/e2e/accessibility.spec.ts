import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// WCAG 2.2 A and AA rules, including colour contrast.
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const PAGES = [
  { name: "home", path: "/" },
  { name: "dashboard", path: "/dashboard" },
  { name: "admin", path: "/admin" },
  { name: "style guide", path: "/styleguide" },
  { name: "404", path: "/this-page-does-not-exist" },
];

// 320 px is the smallest width the app supports; 1280 px is a laptop.
const WIDTHS = [320, 1280];

async function scan(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    targets: v.nodes.map((n) => n.target.join(" ")),
  }));
}

for (const width of WIDTHS) {
  test.describe(`at ${width}px wide`, () => {
    test.use({ viewport: { width, height: 800 } });

    for (const { name, path } of PAGES) {
      test(`${name} has no axe violations`, async ({ page }) => {
        await page.goto(path);
        await expect(page.locator("h1").first()).toBeAttached();
        expect(await scan(page)).toEqual([]);
      });

      test(`${name} does not scroll sideways`, async ({ page }) => {
        await page.goto(path);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  });
}

test.describe("keyboard", () => {
  test("the first Tab stop is the skip link, and it shows a focus ring", async ({
    page,
  }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to main content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    const outline = await skip.evaluate(
      (el) => getComputedStyle(el).outlineStyle,
    );
    expect(outline).not.toBe("none");
  });

  test("every interactive control shows a focus outline", async ({ page }) => {
    await page.goto("/styleguide");
    const missing: string[] = [];
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        // nextjs-portal is the dev-server error overlay, not our UI.
        if (!el || el === document.body || el.tagName === "NEXTJS-PORTAL")
          return null;
        const style = getComputedStyle(el);
        return {
          label: `${el.tagName.toLowerCase()}[role=${el.getAttribute("role")}] ${(
            el.getAttribute("aria-label") ??
            el.textContent ??
            ""
          )
            .trim()
            .slice(0, 40)}`,
          visible:
            style.outlineStyle !== "none" &&
            parseFloat(style.outlineWidth) >= 2,
        };
      });
      if (info && !info.visible) missing.push(info.label);
    }
    expect(missing).toEqual([]);
  });

  test("the mobile menu opens with the keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto("/dashboard");
    const menu = page.getByRole("button", { name: "Menu" });
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await menu.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await expect(
      page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "Dashboard" }),
    ).toBeVisible();
  });

  test("a dialog traps focus and returns it to its trigger", async ({
    page,
  }) => {
    await page.goto("/styleguide");
    const trigger = page.getByRole("button", { name: "Open dialog" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Delete this draft?" });
    await expect(dialog).toBeVisible();
    expect(await scan(page)).toEqual([]);
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press("Tab");
      expect(
        await page.evaluate(() =>
          Boolean(document.activeElement?.closest('[role="dialog"]')),
        ),
      ).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test.describe("form errors", () => {
  test("each error is linked to its field and announced", async ({ page }) => {
    await page.goto("/styleguide");
    await page.getByRole("button", { name: "Send reply" }).click();

    const name = page.getByLabel("Your name");
    await expect(name).toHaveAttribute("aria-invalid", "true");
    const describedBy = await name.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(page.locator(`[id="${describedBy}"]`)).toHaveText(
      "Enter your name",
    );
    await expect(page.locator(`[id="${describedBy}"]`)).toHaveAttribute(
      "role",
      "alert",
    );

    const email = page.getByLabel("Email");
    const emailDescribed = (await email.getAttribute("aria-describedby")) ?? "";
    // The email field has a hint and an error: both are referenced.
    expect(emailDescribed.split(" ")).toHaveLength(2);

    expect(await scan(page)).toEqual([]);
  });

  test("a server validation error lands on the right field", async ({
    page,
  }) => {
    await page.goto("/styleguide");
    await page.getByLabel("Your name").fill("Ana Lima");
    await page.getByLabel("Email").fill("ana@taken.test");
    await page.getByRole("radio", { name: "Yes" }).click();
    await page.getByRole("combobox", { name: /People in your party/ }).click();
    await page.getByRole("option", { name: "2" }).click();
    await page.getByRole("checkbox", { name: /Send me a reminder/ }).click();
    await page.getByRole("button", { name: "Send reply" }).click();

    const email = page.getByLabel("Email");
    await expect(email).toHaveAttribute("aria-invalid", "true");
    const describedBy = (
      (await email.getAttribute("aria-describedby")) ?? ""
    ).split(" ");
    const texts = await Promise.all(
      describedBy.map((id) => page.locator(`[id="${id}"]`).innerText()),
    );
    expect(texts.join(" ")).toContain("That email is already registered.");
    expect(await scan(page)).toEqual([]);
  });

  test("a toast is announced in a live region", async ({ page }) => {
    await page.goto("/styleguide");
    await page.getByRole("button", { name: "Show toast" }).click();
    const toast = page.getByRole("status").filter({ hasText: "Saved" });
    await expect(toast).toBeVisible();
    await expect(
      page.getByRole("region", { name: /Notifications/ }),
    ).toBeAttached();
    expect(await scan(page)).toEqual([]);
  });
});
