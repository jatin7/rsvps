import { z } from "zod";

/** What the database scripts need (db:migrate, db:seed, db:reset). */
const databaseSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, "must be a postgres:// connection string"),
});

/** An optional setting: an empty value counts as not set. */
const optionalText = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).optional(),
);

/**
 * Outbound email. Every setting is optional so that a server without them
 * still starts: development falls back to Mailpit on this machine, and
 * production without SMTP_HOST starts but cannot send (docs/email.md).
 */
const emailSchema = z.object({
  EMAIL_FROM: z.string().min(3).default("RSVP <no-reply@localhost>"),
  SMTP_HOST: optionalText,
  SMTP_PORT: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().min(1).max(65535).optional(),
  ),
  SMTP_SECURE: z
    .enum(["true", "false"], { error: "must be true or false" })
    .default("false")
    .transform((value) => value === "true"),
  SMTP_USER: optionalText,
  SMTP_PASSWORD: optionalText,
});

/**
 * Every setting the server needs. Validated once at startup
 * (instrumentation.ts), so a missing or malformed value stops the server
 * with a clear message instead of failing on the first request.
 */
const schema = databaseSchema.extend(emailSchema.shape).extend({
  APP_URL: z.url("must be a full URL, e.g. https://rsvp.example.com"),
  BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
  APP_VERSION: z.string().min(1).default("dev"),
  // Where flyer images are kept (ADR-017). Empty: /opt/rsvps/storage in
  // production, ./storage in development.
  STORAGE_DIR: optionalText,
  // Who may register (ADR-002).
  SIGNUP_MODE: z.enum(["open", "invite_only"]).default("open"),
});

export type Env = z.infer<typeof schema>;
export type DatabaseEnv = z.infer<typeof databaseSchema>;

export class EnvError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(
      [
        "Invalid environment configuration:",
        ...problems.map((problem) => `  - ${problem}`),
        "Set these in .env.local (development) or the server's .env file. See .env.example.",
      ].join("\n"),
    );
    this.name = "EnvError";
    this.problems = problems;
  }
}

type Source = Record<string, string | undefined>;

/** Error messages name the setting but never echo its value. */
function parseWith<T extends z.ZodType>(
  settings: T,
  source: Source,
): z.infer<T> {
  const result = settings.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join(".");
    const missing = source[name] === undefined || source[name] === "";
    return `${name}: ${missing ? "is required but not set" : issue.message}`;
  });
  throw new EnvError(problems);
}

/** Validates every setting the server needs. */
export function parseEnv(source: Source): Env {
  return parseWith(schema, source);
}

/** Validates only what the database scripts need. */
export function parseDatabaseEnv(source: Source): DatabaseEnv {
  return parseWith(databaseSchema, source);
}

let cached: Env | undefined;

/** The validated settings for this process. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
