// One-time tokens (email verification now; password reset and invitations
// later). The token goes to the user and is never kept: only its SHA-256 is
// stored, so a copy of the database can't be used to verify anyone. Tokens
// are 256 random bits, so a fast hash is enough (ADR-007).
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { authTokens } from "@/server/db/schema";

type Purpose = (typeof authTokens.$inferSelect)["purpose"];
type Tx = Pick<Database, "insert" | "update">;

export const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/**
 * Creates a token for `purpose`. Older unused tokens of the same purpose stop
 * working, so only the newest link in the user's inbox is valid.
 */
export async function issueToken(
  tx: Tx,
  { userId, purpose, ttlMs, now }: IssueOptions,
): Promise<{ token: string; tokenHash: string }> {
  await tx
    .update(authTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(authTokens.userId, userId),
        eq(authTokens.purpose, purpose),
        isNull(authTokens.usedAt),
      ),
    );
  const token = newToken();
  const tokenHash = hashToken(token);
  await tx.insert(authTokens).values({
    userId,
    purpose,
    tokenHash,
    expiresAt: new Date(now.getTime() + ttlMs),
  });
  return { token, tokenHash };
}

interface IssueOptions {
  userId: string;
  purpose: Purpose;
  ttlMs: number;
  now: Date;
}

/**
 * Spends a token: valid only if it exists, is for this purpose, is unused and
 * hasn't expired. One UPDATE ... WHERE ... RETURNING does the check and the
 * spend together, so two requests with the same token can't both succeed.
 * Returns the user it belongs to, or null.
 */
export async function consumeToken(
  tx: Pick<Database, "update">,
  token: string,
  purpose: Purpose,
  now: Date,
): Promise<{ userId: string } | null> {
  const [row] = await tx
    .update(authTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(authTokens.tokenHash, hashToken(token)),
        eq(authTokens.purpose, purpose),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, now),
      ),
    )
    .returning({ userId: authTokens.userId });
  return row ?? null;
}
