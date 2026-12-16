import { MemoryEmailPort } from "@/server/email/memory";

/**
 * Every email the app handed to the email port during the current test.
 * Emptied before each test. Assert on it like any other output:
 *
 *   expect(outbox.to("ana@example.test")).toEqual([
 *     expect.objectContaining({ template: "verify-email" }),
 *   ]);
 */
export const outbox = new MemoryEmailPort();
