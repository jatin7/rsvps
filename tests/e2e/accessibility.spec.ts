import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// WCAG 2.2 A and AA rules, including colour contrast.
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const PAGES = [
  { name: "home", path: "/" },
  { name: "sign in", path: "/login" },
  { name: "admin", path: "/admin" },
  { name: "style guide", path: "/styleguide" },
  { name: "sign up", path: "/signup" },
  { name: "check your email", path: "/signup/check-email" },
  { name: "verify email (no token)", path: "/verify-email" },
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
    await page.goto("/admin");
    const menu = page.getByRole("button", { name: "Menu" });
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await menu.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await expect(
      page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "Overview" }),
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

test.describe("sign up form", () => {
  test("shows client-side errors linked to each field, without calling the API", async ({
    page,
  }) => {
    const calls: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/")) calls.push(r.url());
    });
    await page.goto("/signup");
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();

    for (const [label, text] of [
      ["Your name", "Enter your name"],
      ["Email", "Enter a valid email address"],
      ["Password", "Use at least 12 characters"],
    ] as const) {
      const field = page.getByLabel(label);
      await expect(field).toHaveAttribute("aria-invalid", "true");
      const ids = ((await field.getAttribute("aria-describedby")) ?? "").split(
        " ",
      );
      const texts = await Promise.all(
        ids.map((id) => page.locator(`[id="${id}"]`).innerText()),
      );
      expect(texts.join(" ")).toContain(text);
    }
    expect(await scan(page)).toEqual([]);
    expect(calls).toEqual([]);
  });

  test("shows a server error on the right field", async ({ page }) => {
    await page.route("**/api/v1/auth/signup", (route) =>
      route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "validation",
            message: "Some fields are invalid.",
            fields: { password: ["Choose a less common password."] },
          },
        }),
      }),
    );
    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Ana Lima");
    await page.getByLabel("Email").fill("ana@example.test");
    await page.getByLabel("Password").fill("a long enough password");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(
      page.getByText("Choose a less common password."),
    ).toBeVisible();
    await expect(page.getByLabel("Password")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  test("goes to the check-email page after a successful signup", async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/signup", (route) =>
      route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({ status: "check_your_email" }),
      }),
    );
    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Ana Lima");
    await page.getByLabel("Email").fill("ana@example.test");
    await page.getByLabel("Password").fill("a long enough password");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/signup\/check-email$/);
    await expect(
      page.getByRole("heading", { name: "Check your email" }),
    ).toBeVisible();
    expect(page.url()).not.toContain("example.test");
  });
});

test.describe("verify email page", () => {
  test("confirms the email and removes the token from the address bar", async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/verify-email", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "verified" }),
      }),
    );
    await page.goto("/verify-email?token=abc123");
    await expect(
      page.getByRole("heading", { name: "Email confirmed" }),
    ).toBeVisible();
    expect(page.url()).not.toContain("token");
    expect(await scan(page)).toEqual([]);
  });

  test("says what to do when the link is invalid or expired", async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/verify-email", (route) =>
      route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "invalid_token",
            message: "This link is invalid or has expired. Request a new one.",
          },
        }),
      }),
    );
    await page.goto("/verify-email?token=old");
    await expect(page.locator("main").getByRole("alert")).toContainText(
      "invalid or has expired",
    );
    await expect(
      page.getByRole("link", { name: "Get a new link" }),
    ).toBeVisible();
    expect(await scan(page)).toEqual([]);
  });
});

test.describe("sign in form", () => {
  test("shows client-side errors without calling the API", async ({ page }) => {
    const calls: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/")) calls.push(r.url());
    });
    await page.goto("/login");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByLabel("Email")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(page.getByLabel("Password")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(await scan(page)).toEqual([]);
    expect(calls).toEqual([]);
  });

  test("shows one generic message when sign-in fails", async ({ page }) => {
    await page.route("**/api/v1/auth/login", (route) =>
      route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "unauthorized",
            message: "Invalid email or password.",
          },
        }),
      }),
    );
    await page.goto("/login");
    await page.getByLabel("Email").fill("ana@example.test");
    await page.getByLabel("Password").fill("not the password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("main").getByRole("alert")).toHaveText(
      "Invalid email or password.",
    );
    // Neither field is singled out.
    await expect(page.getByLabel("Email")).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(page.getByLabel("Password")).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
});
