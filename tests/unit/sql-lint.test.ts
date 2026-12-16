import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// Proves the project's ESLint config rejects SQL built from strings
// (eslint.config.mjs, "rsvps/parameterized-sql").
const eslint = new ESLint({ cwd: process.cwd() });

async function sqlProblems(code: string, filePath = "src/server/example.ts") {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages
    .filter((m) =>
      ["no-restricted-syntax", "no-restricted-imports"].includes(m.ruleId!),
    )
    .map((m) => m.ruleId);
}

describe("lint rule: parameterized SQL only", { timeout: 30_000 }, () => {
  it.each([
    ["sql.raw", "export const q = (id: string) => sql.raw(`select ${id}`);"],
    [
      "a template string passed to execute",
      "export const q = (id: string) => db.execute(`select * from t where id = ${id}`);",
    ],
    [
      "a template string passed to query",
      "export const q = (id: string) => client.query(`select * from t where id = '${id}'`);",
    ],
    [
      "concatenation passed to query",
      "export const q = (id: string) => client.query('select * from t where id = ' + id);",
    ],
  ])("rejects %s", async (_name, code) => {
    expect(await sqlProblems(code)).toEqual(["no-restricted-syntax"]);
  });

  it.each([
    [
      "the sql`` template",
      "export const q = (id: string) => db.execute(sql`select * from t where id = ${id}`);",
    ],
    [
      "a placeholder with values",
      "export const q = (id: string) => client.query('select * from t where id = $1', [id]);",
    ],
    ["a constant query", "export const q = () => client.query(`select 1`);"],
  ])("allows %s", async (_name, code) => {
    expect(await sqlProblems(code)).toEqual([]);
  });

  it("keeps the pg driver inside src/server/db", async () => {
    const code = 'import { Pool } from "pg";\nexport const p = new Pool();';
    expect(await sqlProblems(code, "app/api/v1/example/route.ts")).toEqual([
      "no-restricted-imports",
    ]);
    expect(await sqlProblems(code, "src/server/db/example.ts")).toEqual([]);
  });
});

describe("lint rule: the clock is a parameter", { timeout: 30_000 }, () => {
  const clockProblems = async (code: string, filePath: string) => {
    const [result] = await eslint.lintText(code, { filePath });
    return result!.messages
      .filter((m) => m.ruleId === "no-restricted-syntax")
      .map((m) => m.message);
  };

  it.each([
    ["new Date()", "export const today = () => new Date();"],
    ["Date.now()", "export const stamp = () => Date.now();"],
  ])("rejects %s in src/", async (_name, code) => {
    const messages = await clockProblems(code, "src/server/rsvp/deadline.ts");
    expect(messages).toEqual([expect.stringMatching(/now: Date/)]);
  });

  it("allows dates built from a value, and `now` passed in", async () => {
    const code = [
      "export const isClosed = (deadline: Date, now: Date) => now >= deadline;",
      "export const parse = (text: string) => new Date(text);",
    ].join("\n");
    expect(await clockProblems(code, "src/server/rsvp/deadline.ts")).toEqual(
      [],
    );
  });

  it("allows route handlers to read the time once per request", async () => {
    const code =
      "export const GET = async () => Response.json({ at: new Date() });";
    expect(await clockProblems(code, "app/api/v1/example/route.ts")).toEqual(
      [],
    );
  });

  it("still rejects string SQL in src/", async () => {
    const code = "export const q = (id: string) => sql.raw(`select ${id}`);";
    expect(await clockProblems(code, "src/server/rsvp/queries.ts")).toEqual([
      expect.stringMatching(/sql\.raw/),
    ]);
  });
});
