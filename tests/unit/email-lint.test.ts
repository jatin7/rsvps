import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// Proves application code can't reach a mail library (eslint.config.mjs):
// it depends on the email port only.
const eslint = new ESLint({ cwd: process.cwd() });

async function importProblems(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages
    .filter((m) => m.ruleId === "no-restricted-imports")
    .map((m) => m.ruleId);
}

describe("lint rule: email only through the port", { timeout: 30_000 }, () => {
  const code =
    'import nodemailer from "nodemailer";\nexport const m = nodemailer;';

  it.each([
    "app/api/v1/example/route.ts",
    "src/server/example.ts",
    "src/server/db/example.ts",
  ])("rejects importing nodemailer in %s", async (file) => {
    expect(await importProblems(code, file)).toEqual(["no-restricted-imports"]);
  });

  it("allows it inside src/server/email", async () => {
    expect(await importProblems(code, "src/server/email/example.ts")).toEqual(
      [],
    );
  });

  it("keeps pg out of the email layer", async () => {
    const pg = 'import { Pool } from "pg";\nexport const p = new Pool();';
    expect(await importProblems(pg, "src/server/email/example.ts")).toEqual([
      "no-restricted-imports",
    ]);
  });
});
