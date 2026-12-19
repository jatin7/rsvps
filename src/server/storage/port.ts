// Where uploaded files live (ADR-017). The app talks to this interface only,
// so moving from the server's disk to S3-compatible storage later is a new
// class and one line in index.ts.
export interface StoragePort {
  /** Stores `bytes` under `key`, replacing anything there. */
  put(key: string, bytes: Buffer): Promise<void>;
  /** The bytes, or null when there is nothing under that key. */
  get(key: string): Promise<Buffer | null>;
  /** Removes the object. Removing what isn't there is not an error. */
  delete(key: string): Promise<void>;
}

/** Keys are made by the server from random bytes; this is the shape it makes. */
export const STORAGE_KEY = /^[a-z0-9]+(\/[a-z0-9]+)*\.[a-z0-9]{2,5}$/;
