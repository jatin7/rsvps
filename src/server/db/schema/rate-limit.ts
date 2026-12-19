// Rate limiting (ticket 12): one row per counted attempt. The limiter
// (src/server/rate-limit) counts the rows of a key inside a time window.
import { index, pgTable, text } from "drizzle-orm/pg-core";
import { createdAt, id } from "./columns";

export const rateLimitEvents = pgTable(
  "rate_limit_event",
  {
    id: id(),
    /** The rule, e.g. "signup.ip". */
    bucket: text().notNull(),
    /** HMAC of the address or email: no personal data is stored. */
    keyHash: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("rate_limit_event_key_idx").on(t.bucket, t.keyHash, t.createdAt),
    index("rate_limit_event_created_at_idx").on(t.createdAt),
  ],
);
