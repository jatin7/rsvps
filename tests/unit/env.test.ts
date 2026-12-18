import { describe, expect, it } from "vitest";
import { EnvError, parseDatabaseEnv, parseEnv } from "@/server/env";

const valid = {
  APP_URL: "https://rsvp.example.com",
  DATABASE_URL: "postgres://user:pass@127.0.0.1:5432/rsvp",
  BETTER_AUTH_SECRET: "x".repeat(32),
};

function problemsFor(source: Record<string, string | undefined>): string[] {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof EnvError) return error.problems;
    throw error;
  }
  throw new Error("expected parseEnv to throw");
}

describe("parseEnv", () => {
  it("accepts a complete configuration and fills defaults", () => {
    const env = parseEnv(valid);
    expect(env.DATABASE_URL).toBe(valid.DATABASE_URL);
    expect(env.APP_VERSION).toBe("dev");
    expect(env.NODE_ENV).toBe("development");
  });

  it("lists every missing setting at once, by name", () => {
    expect(problemsFor({}).sort()).toEqual([
      "APP_URL: is required but not set",
      "BETTER_AUTH_SECRET: is required but not set",
      "DATABASE_URL: is required but not set",
    ]);
  });

  it("treats an empty value as missing", () => {
    expect(problemsFor({ ...valid, DATABASE_URL: "" })).toEqual([
      "DATABASE_URL: is required but not set",
    ]);
  });

  it("explains a malformed value without echoing it", () => {
    const secret = "too-short-secret";
    const problems = problemsFor({
      ...valid,
      DATABASE_URL: "mysql://u:p@host/db",
      BETTER_AUTH_SECRET: secret,
    });
    expect(problems).toEqual([
      "DATABASE_URL: must be a postgres:// connection string",
      "BETTER_AUTH_SECRET: must be at least 32 characters",
    ]);
    expect(problems.join("\n")).not.toContain(secret);
    expect(problems.join("\n")).not.toContain("mysql://");
  });

  it("checks only DATABASE_URL for the database scripts", () => {
    expect(parseDatabaseEnv({ DATABASE_URL: valid.DATABASE_URL })).toEqual({
      NODE_ENV: "development",
      DATABASE_URL: valid.DATABASE_URL,
    });
    expect(() => parseDatabaseEnv({})).toThrow(
      /DATABASE_URL: is required but not set/,
    );
  });

  it("gives a message that points to .env.example", () => {
    expect(() => parseEnv({})).toThrow(
      /Invalid environment configuration[\s\S]*\.env\.example/,
    );
  });

  it("leaves the email settings optional, with a default sender", () => {
    const env = parseEnv(valid);
    expect(env.EMAIL_FROM).toBe("RSVP <no-reply@localhost>");
    expect(env.SMTP_HOST).toBeUndefined();
    expect(env.SMTP_PORT).toBeUndefined();
    expect(env.SMTP_SECURE).toBe(false);
  });

  it("reads the SMTP settings, and treats empty ones as not set", () => {
    const env = parseEnv({
      ...valid,
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "465",
      SMTP_SECURE: "true",
      SMTP_USER: "",
    });
    expect(env).toMatchObject({
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: 465,
      SMTP_SECURE: true,
    });
    expect(env.SMTP_USER).toBeUndefined();
  });

  it("rejects a bad SMTP port without echoing it", () => {
    const problems = problemsFor({ ...valid, SMTP_PORT: "mail" });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^SMTP_PORT:/);
    expect(problems[0]).not.toContain("mail");
  });
});
