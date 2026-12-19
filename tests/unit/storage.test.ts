import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalDiskStorage } from "@/server/storage/local";

let dir: string;
let store: LocalDiskStorage;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "rsvps-local-storage-"));
  store = new LocalDiskStorage(dir);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("LocalDiskStorage", () => {
  it("stores, reads and deletes", async () => {
    await store.put("flyers/abc123.png", Buffer.from("hello"));
    expect((await store.get("flyers/abc123.png"))?.toString()).toBe("hello");
    await store.put("flyers/abc123.png", Buffer.from("again"));
    expect((await store.get("flyers/abc123.png"))?.toString()).toBe("again");
    await store.delete("flyers/abc123.png");
    expect(await store.get("flyers/abc123.png")).toBeNull();
  });

  it("deleting or reading what isn't there is fine", async () => {
    await store.delete("flyers/missing.png");
    expect(await store.get("flyers/missing.png")).toBeNull();
  });

  it("leaves no temporary files behind", async () => {
    await store.put("flyers/abc123.png", Buffer.from("x"));
    expect(await readdir(path.join(dir, "flyers"))).toEqual(["abc123.png"]);
  });

  const bad = [
    "../escape.png",
    "flyers/../../escape.png",
    "/etc/passwd.png",
    "C:\\Windows\\x.png",
    "flyers\\..\\x.png",
    "flyers//x.png",
    "flyers/x",
    "flyers/x.png/",
    "Flyers/X.png",
    "flyers/x y.png",
    "flyers/x.png\0.exe",
    "",
    "flyers/.hidden.png",
  ];
  for (const key of bad) {
    it(`refuses the key ${JSON.stringify(key)}`, async () => {
      await expect(store.put(key, Buffer.from("x"))).rejects.toThrow("Invalid");
      await expect(store.get(key)).rejects.toThrow("Invalid");
      await expect(store.delete(key)).rejects.toThrow("Invalid");
    });
  }
});
