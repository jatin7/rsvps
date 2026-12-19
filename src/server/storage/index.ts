import path from "node:path";
import { env } from "@/server/env";
import { LocalDiskStorage } from "./local";
import type { StoragePort } from "./port";

let current: StoragePort | undefined;

/** The store for this process (ADR-017). */
export function storage(): StoragePort {
  current ??= new LocalDiskStorage(
    env().STORAGE_DIR ??
      (env().NODE_ENV === "production"
        ? "/opt/rsvps/storage"
        : path.resolve("storage")),
  );
  return current;
}

/** For tests: use another store. */
export function setStorage(port: StoragePort | undefined): void {
  current = port;
}

export type { StoragePort } from "./port";
