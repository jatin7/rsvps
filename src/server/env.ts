import { z } from "zod";

/**
 * Every setting the server needs. Validated once at startup
 * (instrumentation.ts), so a missing or malformed value stops the server
 * with a clear message instead of failing on the first request.
 */
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  APP_URL: z.url("must be a full URL, e.g. https://rsvp.example.com"),
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, "must be a postgres:// connection string"),
  BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
  APP_VERSION: z.string().min(1).default("dev"),
});

export type Env = z.infer<typeof schema>;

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

/** Validates `source`. Error messages name the setting but never echo its value. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join(".");
    const missing = source[name] === undefined || source[name] === "";
    return `${name}: ${missing ? "is required but not set" : issue.message}`;
  });
  throw new EnvError(problems);
}

let cached: Env | undefined;

/** The validated settings for this process. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
