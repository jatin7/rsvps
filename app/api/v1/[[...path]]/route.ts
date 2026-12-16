import { connection } from "next/server";
import { notFound, withErrorHandling } from "@/server/http/errors";

/**
 * Fallback for /api/v1 paths no route handles, so unknown endpoints get a
 * JSON 404 in the standard envelope instead of an HTML page. Real endpoints
 * live in their own folders under app/api/v1/ and take precedence.
 */
const unknownEndpoint = withErrorHandling(async () => {
  await connection();
  throw notFound("No API endpoint matches this path.");
});

export {
  unknownEndpoint as GET,
  unknownEndpoint as POST,
  unknownEndpoint as PUT,
  unknownEndpoint as PATCH,
  unknownEndpoint as DELETE,
};
