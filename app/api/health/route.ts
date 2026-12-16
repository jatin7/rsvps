import { connection } from "next/server";
import { checkDatabase } from "@/server/db/health";
import { env } from "@/server/env";
import { withErrorHandling } from "@/server/http/errors";

/**
 * GET /api/health: app and database status, for the deploy check and
 * monitoring. 200 when the database answers, 503 when it doesn't.
 */
export const GET = withErrorHandling(async () => {
  await connection(); // always run per request, never prerendered
  const db = await checkDatabase();
  const ok = db.status === "ok";
  return Response.json(
    {
      status: ok ? "ok" : "degraded",
      app: {
        version: env().APP_VERSION,
        uptimeSeconds: Math.round(process.uptime()),
      },
      db,
    },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
});
