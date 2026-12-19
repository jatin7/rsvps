// Password hashing: Argon2id with the library's defaults (the OWASP minimum:
// 19 MiB of memory, 2 passes). The hash string carries its own parameters,
// so they can be raised later and old hashes still verify.
import { hash, verify } from "@node-rs/argon2";

export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

/** False for a wrong password and for a malformed hash: never throws. */
export async function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
