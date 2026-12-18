import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

// Ticket 06: application code has no UPDATE or DELETE path on audit_log.
// Only the table definition and recordAudit() may mention the table; any new
// file that does has to be looked at by a person (and this list changed).
const ALLOWED = new Set([
  join("src", "server", "db", "schema", "identity.ts"),
  join("src", "server", "db", "audit.ts"),
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|mts|js|mjs)$/.test(name) ? [path] : [];
  });
}

describe("audit_log is append-only in application code", () => {
  it("is referenced only by the schema and recordAudit()", () => {
    const users = ["src", "app"]
      .flatMap(sourceFiles)
      .filter((file) =>
        /\bauditLog\b|\baudit_log\b/.test(readFileSync(file, "utf8")),
      )
      .map((file) => relative(process.cwd(), file));
    expect(
      users.filter((file) => !ALLOWED.has(file.split(sep).join(sep))),
    ).toEqual([]);
  });

  it("exposes no update or delete in recordAudit()", () => {
    const code = readFileSync(join("src", "server", "db", "audit.ts"), "utf8");
    expect(code).not.toMatch(/\.(update|delete)\(/);
  });
});
