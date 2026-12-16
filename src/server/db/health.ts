import { pool } from "@/server/db/pool";

export type DatabaseHealth =
  { status: "ok"; latencyMs: number } | { status: "unreachable" };

/**
 * Runs `select 1` with a time limit. The reason for a failure is logged on
 * the server only; callers see just "unreachable".
 */
export async function checkDatabase(
  timeoutMs = 2_000,
): Promise<DatabaseHealth> {
  const started = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pool().query("select 1"),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`no answer within ${timeoutMs} ms`)),
          timeoutMs,
        );
      }),
    ]);
    return { status: "ok", latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    console.error(
      "Health check: database unreachable:",
      error instanceof Error ? error.message : error,
    );
    return { status: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
}
