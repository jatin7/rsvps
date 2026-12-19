import { describe, expect, it } from "vitest";
import {
  EmailTemplateError,
  renderEmail,
  TEMPLATE_NAMES,
} from "@/server/email/templates";

const data = {
  "verify-email": { name: "Ana", verifyUrl: "https://rsvp.test/verify?t=abc" },
  "already-registered": { name: "Ana", appUrl: "https://rsvp.test/" },
  "password-reset": { name: "Ana", resetUrl: "https://rsvp.test/reset?t=abc" },
  "user-invite": {
    inviterName: "Bo",
    inviteUrl: "https://rsvp.test/invite?t=abc",
  },
} as const;

describe("email templates", () => {
  it("has test data for every template", () => {
    expect(TEMPLATE_NAMES.sort()).toEqual(Object.keys(data).sort());
  });

  it.each(Object.entries(data))(
    "renders %s as HTML and plain text with the link in both",
    (template, values) => {
      const email = renderEmail(template, values);
      const url = Object.values(values).find((v) => v.startsWith("https://"))!;
      expect(email.subject).not.toBe("");
      expect(email.html).toContain("<html");
      expect(email.html).toContain(`href="${url}"`);
      expect(email.text).toContain(url);
      expect(email.text).not.toMatch(/<[a-z]/i);
    },
  );

  it("escapes HTML in values", () => {
    const email = renderEmail("verify-email", {
      name: `<script>alert("x")</script>`,
      verifyUrl: "https://rsvp.test/verify?a=1&b=2",
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("a=1&amp;b=2");
  });

  it("refuses links that are not http(s)", () => {
    expect(() =>
      renderEmail("verify-email", {
        name: "Ana",
        verifyUrl: "javascript:alert(1)",
      }),
    ).toThrow(EmailTemplateError);
  });

  it("names the template and fields, not the values, when data is wrong", () => {
    const attempt = () =>
      renderEmail("password-reset", {
        name: "",
        resetUrl: "secret-token-value",
      });
    expect(attempt).toThrow(/password-reset.*name, resetUrl/);
    expect(attempt).not.toThrow(/secret-token-value/);
  });

  it("rejects an unknown template", () => {
    expect(() => renderEmail("nope", {})).toThrow(/Unknown email template/);
    expect(() => renderEmail("constructor", {})).toThrow(
      /Unknown email template/,
    );
  });
});
