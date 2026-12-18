import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmailPort } from "@/server/email/factory";
import { messageIdFor, SmtpEmailPort } from "@/server/email/smtp";
import { UnconfiguredEmailPort } from "@/server/email/unconfigured";
import { parseEnv } from "@/server/env";

const message = {
  to: "ana@example.test",
  template: "verify-email",
  data: { name: "Ana", verifyUrl: "https://rsvp.test/verify?t=secret-token" },
  idempotencyKey: "verify:user-1:1",
};

const transport = (impl?: () => Promise<{ messageId: string }>) => ({
  sendMail: vi.fn(impl ?? (async () => ({ messageId: "<m1@mail.test>" }))),
});

afterEach(() => vi.restoreAllMocks());

describe("SmtpEmailPort", () => {
  it("renders the template and hands the mail to the transport", async () => {
    const smtp = transport();
    const port = new SmtpEmailPort(smtp as never, "RSVP <no-reply@rsvp.test>");

    const result = await port.send(message);

    expect(result).toEqual({
      status: "sent",
      providerMessageId: "<m1@mail.test>",
    });
    expect(smtp.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "RSVP <no-reply@rsvp.test>",
        to: "ana@example.test",
        subject: "Confirm your email address",
        text: expect.stringContaining(
          "https://rsvp.test/verify?t=secret-token",
        ),
        html: expect.stringContaining("<html"),
        messageId: messageIdFor("verify:user-1:1", "RSVP <no-reply@rsvp.test>"),
      }),
    );
  });

  it("sends the same idempotency key once", async () => {
    const smtp = transport();
    const port = new SmtpEmailPort(smtp as never, "no-reply@rsvp.test");

    const first = await port.send(message);
    const second = await port.send(message);

    expect(smtp.sendMail).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    await port.send({ ...message, idempotencyKey: "verify:user-1:2" });
    expect(smtp.sendMail).toHaveBeenCalledTimes(2);
  });

  it("derives a stable Message-ID that does not contain the key", () => {
    const id = messageIdFor("verify:user-1:1", "RSVP <no-reply@rsvp.test>");
    expect(id).toMatch(/^<[0-9a-f]{32}@rsvp\.test>$/);
    expect(id).toBe(
      messageIdFor("verify:user-1:1", "RSVP <no-reply@rsvp.test>"),
    );
    expect(id).not.toContain("user-1");
    expect(messageIdFor("k", "nobody")).toMatch(/@localhost>$/);
  });

  it("reports a delivery failure without logging the address or the token", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const smtp = transport(async () => {
      throw Object.assign(
        new Error("550 rejected ana@example.test secret-token"),
        { code: "EENVELOPE" },
      );
    });
    const port = new SmtpEmailPort(smtp as never, "no-reply@rsvp.test");

    expect(await port.send(message)).toEqual({ status: "failed" });

    const logged = log.mock.calls.flat().join(" ");
    expect(logged).toContain("verify-email");
    expect(logged).toContain("EENVELOPE");
    expect(logged).not.toContain("ana@example.test");
    expect(logged).not.toContain("secret-token");
    // A failed send is retried by the caller, so it is not remembered.
    await port.send(message);
    expect(smtp.sendMail).toHaveBeenCalledTimes(2);
  });

  it("throws, rather than reporting a failure, for a bad template", async () => {
    const smtp = transport();
    const port = new SmtpEmailPort(smtp as never, "no-reply@rsvp.test");
    await expect(port.send({ ...message, template: "nope" })).rejects.toThrow(
      /Unknown email template/,
    );
    expect(smtp.sendMail).not.toHaveBeenCalled();
  });
});

describe("createEmailPort", () => {
  const base = {
    APP_URL: "https://rsvp.test",
    DATABASE_URL: "postgres://u:p@127.0.0.1:5432/db",
    BETTER_AUTH_SECRET: "x".repeat(32),
  };

  it("uses SMTP when a host is set", () => {
    const env = parseEnv({
      ...base,
      NODE_ENV: "production",
      SMTP_HOST: "smtp.test",
    });
    expect(createEmailPort(env)).toBeInstanceOf(SmtpEmailPort);
  });

  it("uses Mailpit in development with no host", () => {
    expect(createEmailPort(parseEnv(base))).toBeInstanceOf(SmtpEmailPort);
  });

  it("starts, but cannot send, in production with no host", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const port = createEmailPort(parseEnv({ ...base, NODE_ENV: "production" }));
    expect(port).toBeInstanceOf(UnconfiguredEmailPort);
    expect(await port.send(message)).toEqual({ status: "failed" });
    await port.send(message);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.flat().join(" ")).not.toContain("ana@example.test");
  });
});
