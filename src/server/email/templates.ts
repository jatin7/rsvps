// The emails the app sends: one shared layout (HTML and plain text) and a
// template per kind. Templates are plain functions, so they need no provider.
import { z } from "zod";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export class EmailTemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailTemplateError";
  }
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/** Links in emails must be http(s): no javascript: or data: URLs. */
const link = z
  .url()
  .refine((value) => /^https?:\/\//i.test(value), "must be an http(s) URL");

interface Layout {
  heading: string;
  paragraphs: string[];
  action?: { label: string; url: string };
  footer: string;
}

/** The base layout shared by every email. */
function layout({ heading, paragraphs, action, footer }: Layout) {
  const body = paragraphs
    .map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`)
    .join("\n");
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="background:#1f3a5f;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(action.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#555555">If the button doesn't work, copy this link into your browser:<br>${escapeHtml(action.url)}</p>`
    : "";
  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f4f4f6;font-family:Arial,Helvetica,sans-serif;color:#222222;line-height:1.5">
<div style="max-width:560px;margin:0 auto;background:#ffffff;padding:32px;border-radius:8px">
<h1 style="margin:0 0 20px;font-size:22px">${escapeHtml(heading)}</h1>
${body}
${button}
<p style="margin:24px 0 0;font-size:12px;color:#777777">${escapeHtml(footer)}</p>
</div>
</body>
</html>`;
  const text = [
    heading,
    "",
    ...paragraphs.flatMap((p) => [p, ""]),
    ...(action ? [`${action.label}: ${action.url}`, ""] : []),
    footer,
  ].join("\n");
  return { html, text };
}

const FOOTER_IGNORE =
  "If you didn't expect this email, you can ignore it. Nothing happens until the link is used.";

const templates = {
  "verify-email": {
    schema: z.object({ name: z.string().min(1), verifyUrl: link }),
    render: ({ name, verifyUrl }) => ({
      subject: "Confirm your email address",
      ...layout({
        heading: "Confirm your email address",
        paragraphs: [
          `Hi ${name},`,
          "Confirm your email address to finish creating your RSVP account.",
        ],
        action: { label: "Confirm email address", url: verifyUrl },
        footer: FOOTER_IGNORE,
      }),
    }),
  },
  "already-registered": {
    schema: z.object({ name: z.string().min(1), appUrl: link }),
    render: ({ name, appUrl }) => ({
      subject: "You already have an RSVP account",
      ...layout({
        heading: "You already have an account",
        paragraphs: [
          `Hi ${name},`,
          "Someone tried to sign up for RSVP with this email address, but you already have an account. Sign in instead, or reset your password if you have forgotten it.",
        ],
        action: { label: "Open RSVP", url: appUrl },
        footer: FOOTER_IGNORE,
      }),
    }),
  },
  "password-reset": {
    schema: z.object({ name: z.string().min(1), resetUrl: link }),
    render: ({ name, resetUrl }) => ({
      subject: "Reset your password",
      ...layout({
        heading: "Reset your password",
        paragraphs: [
          `Hi ${name},`,
          "Someone asked to reset the password for your RSVP account. The link works once and expires soon.",
        ],
        action: { label: "Choose a new password", url: resetUrl },
        footer: FOOTER_IGNORE,
      }),
    }),
  },
  "user-invite": {
    schema: z.object({
      inviterName: z.string().min(1),
      inviteUrl: link,
      name: z.string().min(1).optional(),
    }),
    render: ({ inviterName, inviteUrl, name }) => ({
      subject: `${inviterName} invited you to RSVP`,
      ...layout({
        heading: "You're invited",
        paragraphs: [
          name ? `Hi ${name},` : "Hi,",
          `${inviterName} invited you to join RSVP.`,
        ],
        action: { label: "Accept the invitation", url: inviteUrl },
        footer: FOOTER_IGNORE,
      }),
    }),
  },
} satisfies Record<
  string,
  {
    schema: z.ZodType;
    render: (data: never) => RenderedEmail;
  }
>;

export type TemplateName = keyof typeof templates;

export const TEMPLATE_NAMES = Object.keys(templates) as TemplateName[];

/**
 * Renders a template with its data. Throws EmailTemplateError for an unknown
 * template or data that doesn't fit it: that is a bug in the caller, not a
 * delivery failure. The message names the template and the fields, never
 * their values.
 */
export function renderEmail(
  template: string,
  data: Record<string, unknown>,
): RenderedEmail {
  if (!Object.hasOwn(templates, template)) {
    throw new EmailTemplateError(`Unknown email template "${template}".`);
  }
  const entry = templates[template as TemplateName];
  const parsed = entry.schema.safeParse(data);
  if (!parsed.success) {
    const fields = parsed.error.issues
      .map((issue) => issue.path.join(".") || "(data)")
      .join(", ");
    throw new EmailTemplateError(
      `Email template "${template}" got invalid data: ${fields}.`,
    );
  }
  return (entry.render as (data: unknown) => RenderedEmail)(parsed.data);
}
