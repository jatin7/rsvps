// Ticket 18: flyer upload, checked on the server through the HTTP seam.
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { auditLog, events } from "@/server/db/schema";
import { storage } from "@/server/storage";
import {
  createApiClient,
  createEvent,
  createVerifiedUser,
  signedIn,
} from "../support";

const api = createApiClient({ appDirs: ["app"] });

type Body = { event: Record<string, unknown> & { id: string } };
type Errors = {
  error: { code: string; message: string; fields?: Record<string, string[]> };
};

const image = (width = 40, height = 20, color = "#cc3355") =>
  sharp({ create: { width, height, channels: 3, background: color } });
const jpeg = (w?: number, h?: number) => image(w, h).jpeg().toBuffer();
const png = (w?: number, h?: number) => image(w, h).png().toBuffer();
const webp = (w?: number, h?: number) => image(w, h).webp().toBuffer();

function formWith(bytes: Buffer | Uint8Array, name: string, type: string) {
  const form = new FormData();
  form.set("flyer", new File([new Uint8Array(bytes)], name, { type }));
  return form;
}

async function setup() {
  const user = await createVerifiedUser();
  const headers = await signedIn(user);
  const event = await createEvent({ ownerUserId: user.id });
  return { user, headers, event, url: `/api/v1/events/${event.id}/flyer` };
}

async function upload(bytes: Buffer | Uint8Array, name: string, type: string) {
  const s = await setup();
  const response = await api.put<Body & Errors>(s.url, {
    headers: s.headers,
    form: formWith(bytes, name, type),
  });
  return { ...s, response };
}

const row = async (id: string) =>
  (await db().select().from(events).where(eq(events.id, id)))[0]!;

describe("accepting a flyer", () => {
  it("stores a clean copy under a random key and serves it back", async () => {
    const bytes = await image(40, 20)
      .jpeg()
      .withExif({
        IFD0: { Copyright: "secret-owner", ImageDescription: "private note" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "40/1 0/1 0/1" },
      })
      .toBuffer();
    expect((await sharp(bytes).metadata()).exif).toBeDefined();

    const { response, event, url, headers } = await upload(
      bytes,
      "My Secret Name ../ & more.JPG",
      "image/jpeg",
    );
    expect(response.status).toBe(200);
    expect(response.body.event.flyerUrl).toMatch(
      new RegExp(`^/api/v1/events/${event.id}/flyer\\?v=[0-9a-f]{12}$`),
    );
    expect(JSON.stringify(response.body)).not.toMatch(/flyers\/|objectKey/i);

    const stored = await row(event.id);
    expect(stored.flyerObjectKey).toMatch(/^flyers\/[0-9a-f]{32}\.jpg$/);
    expect(stored.flyerObjectKey).not.toMatch(/secret|name|jpg\.|\.\./i);

    const kept = (await storage().get(stored.flyerObjectKey!))!;
    const meta = await sharp(kept).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(kept.includes(Buffer.from("secret-owner"))).toBe(false);
    expect(kept.includes(Buffer.from("private note"))).toBe(false);

    const served = await api.get(url, { headers });
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/jpeg");
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
    expect(served.headers.get("cache-control")).toBe("private, no-cache");
    expect(served.headers.get("content-security-policy")).toContain("sandbox");
    expect(served.bytes.equals(kept)).toBe(true);
  });

  it("turns a rotated photo upright before dropping the rotation", async () => {
    const tilted = await image(40, 20)
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const { response, event } = await upload(tilted, "photo.jpg", "image/jpeg");
    expect(response.status).toBe(200);
    const meta = await sharp(
      (await storage().get((await row(event.id)).flyerObjectKey!))!,
    ).metadata();
    expect([meta.width, meta.height]).toEqual([20, 40]);
    expect(meta.orientation).toBeUndefined();
  });

  it("accepts PNG and WebP", async () => {
    for (const [make, name, type, ext] of [
      [png, "a.png", "image/png", "png"],
      [webp, "a.webp", "image/webp", "webp"],
    ] as const) {
      const { response, event } = await upload(await make(), name, type);
      expect(response.status).toBe(200);
      expect((await row(event.id)).flyerObjectKey).toMatch(
        new RegExp(`\\.${ext}$`),
      );
    }
  });

  it("accepts exactly the largest size, 4000 × 4000 not needed: 4000 on a side", async () => {
    const { response } = await upload(
      await png(4000, 20),
      "wide.png",
      "image/png",
    );
    expect(response.status).toBe(200);
  });

  it("accepts a missing content type, trusting the bytes and the name", async () => {
    const { response } = await upload(await png(), "a.png", "");
    expect(response.status).toBe(200);
  });
});

describe("rejecting a flyer", () => {
  const exe = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(300, 1)]);
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
  );
  const text = Buffer.from("just some words");
  const cases: [string, () => Promise<Buffer>, string, string, string][] = [
    [
      "an SVG",
      async () => svg,
      "logo.svg",
      "image/svg+xml",
      "JPG, PNG or WebP",
    ],
    [
      "an SVG called .png",
      async () => svg,
      "logo.png",
      "image/png",
      "JPG, PNG or WebP",
    ],
    [
      "a renamed executable",
      async () => exe,
      "photo.png",
      "image/png",
      "JPG, PNG or WebP",
    ],
    [
      "a renamed executable, called .jpg",
      async () => exe,
      "photo.jpg",
      "image/jpeg",
      "JPG, PNG or WebP",
    ],
    [
      "an executable with no type",
      async () => exe,
      "setup.exe",
      "application/octet-stream",
      "JPG, PNG or WebP",
    ],
    [
      "a text file",
      async () => text,
      "notes.txt",
      "text/plain",
      "JPG, PNG or WebP",
    ],
    [
      "a GIF",
      () => image().gif().toBuffer(),
      "a.gif",
      "image/gif",
      "JPG, PNG or WebP",
    ],
    [
      "a GIF called .png",
      () => image().gif().toBuffer(),
      "a.png",
      "image/png",
      "JPG, PNG or WebP",
    ],
    [
      "a PDF",
      async () => Buffer.from("%PDF-1.7 ..."),
      "a.pdf",
      "application/pdf",
      "JPG, PNG or WebP",
    ],
    [
      "a JPEG called .png",
      () => jpeg(),
      "a.png",
      "image/png",
      "isn't what its name says",
    ],
    [
      "a PNG that says it is a JPEG",
      () => png(),
      "a.png",
      "image/jpeg",
      "isn't what its name says",
    ],
    [
      "a PNG whose extension is .gif",
      () => png(),
      "a.gif",
      "image/png",
      "JPG, PNG or WebP",
    ],
    [
      "a PNG with no extension",
      () => png(),
      "flyer",
      "image/png",
      "JPG, PNG or WebP",
    ],
    [
      "an image over 4000 pixels wide",
      () => png(4001, 10),
      "a.png",
      "image/png",
      "4000 × 4000",
    ],
    [
      "an image over 4000 pixels tall",
      () => jpeg(10, 4001),
      "a.jpg",
      "image/jpeg",
      "4000 × 4000",
    ],
    [
      "a cut-off JPEG",
      async () => (await jpeg(200, 200)).subarray(0, 300),
      "a.jpg",
      "image/jpeg",
      "couldn't be read",
    ],
    [
      "JPEG magic bytes and nothing else",
      async () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]),
      "a.jpg",
      "image/jpeg",
      "couldn't be read",
    ],
    [
      "an empty file",
      async () => Buffer.alloc(0),
      "a.png",
      "image/png",
      "Choose an image",
    ],
  ];
  for (const [name, make, file, type, message] of cases) {
    it(`rejects ${name} with a clear message, and keeps nothing`, async () => {
      const { response, event } = await upload(await make(), file, type);
      expect(response.status).toBe(422);
      expect(response.body.error.code).toBe("validation");
      expect(response.body.error.fields?.flyer?.[0]).toContain(message);
      expect(response.body.error.message).toContain(message);
      expect((await row(event.id)).flyerObjectKey).toBeNull();
    });
  }

  it("rejects an animated image", async () => {
    const a = await image(10, 10, "#f00").png().toBuffer();
    const b = await image(10, 10, "#00f").png().toBuffer();
    const animated = await sharp([a, b], { join: { animated: true } })
      .webp()
      .toBuffer();
    expect((await sharp(animated, { animated: true }).metadata()).pages).toBe(
      2,
    );
    const { response } = await upload(animated, "a.webp", "image/webp");
    expect(response.status).toBe(422);
    expect(response.body.error.fields?.flyer?.[0]).toContain("Animated");
  });

  it("rejects a file over 5 MB with 413", async () => {
    const big = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(5 * 1024 * 1024 + 1, 7),
    ]);
    const { response, event } = await upload(big, "a.png", "image/png");
    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe("payload_too_large");
    expect(response.body.error.fields?.flyer?.[0]).toContain("5 MB");
    expect((await row(event.id)).flyerObjectKey).toBeNull();
  });

  it("stops reading a body that is far over the limit", async () => {
    const huge = Buffer.alloc(8 * 1024 * 1024, 1);
    const { response } = await upload(huge, "a.png", "image/png");
    expect(response.status).toBe(413);
  });

  it("refuses a request that isn't multipart, or has no file", async () => {
    const s = await setup();
    const json = await api.put<Errors>(s.url, {
      headers: s.headers,
      json: { flyer: "x" },
    });
    expect(json.status).toBe(422);
    const empty = await api.put<Errors>(s.url, {
      headers: s.headers,
      form: new FormData(),
    });
    expect(empty.status).toBe(422);
    expect(empty.body.error.fields?.flyer?.[0]).toContain("Choose an image");
    const wrongField = new FormData();
    wrongField.set(
      "file",
      new File([new Uint8Array(await png())], "a.png", { type: "image/png" }),
    );
    const wrong = await api.put<Errors>(s.url, {
      headers: s.headers,
      form: wrongField,
    });
    expect(wrong.status).toBe(422);
  });

  it("a text field called flyer is not a file", async () => {
    const s = await setup();
    const form = new FormData();
    form.set("flyer", "not a file");
    const response = await api.put<Errors>(s.url, { headers: s.headers, form });
    expect(response.status).toBe(422);
  });
});

describe("who may do what", () => {
  it("needs sign-in and the CSRF token", async () => {
    const s = await setup();
    const anonymous = await createApiClient({ appDirs: ["app"] }).put(s.url, {
      form: formWith(await png(), "a.png", "image/png"),
    });
    expect(anonymous.status).toBe(401);
    const { "x-csrf-token": _token, ...withoutToken } = s.headers;
    void _token;
    const noToken = await api.put(s.url, {
      headers: withoutToken,
      form: formWith(await png(), "a.png", "image/png"),
    });
    expect(noToken.status).toBe(403);
  });

  it("someone else's event is a 404 for every method, and nothing is stored", async () => {
    const s = await setup();
    const other = await createVerifiedUser();
    const otherHeaders = await signedIn(other);
    const put = await api.put(s.url, {
      headers: otherHeaders,
      form: formWith(await png(), "a.png", "image/png"),
    });
    expect(put.status).toBe(404);
    expect((await api.get(s.url, { headers: otherHeaders })).status).toBe(404);
    expect((await api.delete(s.url, { headers: otherHeaders })).status).toBe(
      404,
    );
    expect((await row(s.event.id)).flyerObjectKey).toBeNull();
  });

  it("a missing or deleted event is a 404", async () => {
    const s = await setup();
    const gone = await api.put(`/api/v1/events/${crypto.randomUUID()}/flyer`, {
      headers: s.headers,
      form: formWith(await png(), "a.png", "image/png"),
    });
    expect(gone.status).toBe(404);
    const notUuid = await api.get("/api/v1/events/nope/flyer", {
      headers: s.headers,
    });
    expect(notUuid.status).toBe(404);
  });

  it("an event with no flyer answers 404 on GET", async () => {
    const s = await setup();
    expect((await api.get(s.url, { headers: s.headers })).status).toBe(404);
  });

  it("the flyer can't be set through PATCH", async () => {
    const s = await setup();
    const response = await api.patch<Errors>(`/api/v1/events/${s.event.id}`, {
      headers: s.headers,
      json: { flyerObjectKey: "flyers/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png" },
    });
    expect(response.status).toBe(422);
  });

  it("limits how often one account can upload", async () => {
    const s = await setup();
    let last = 0;
    for (let i = 0; i < 31; i++) {
      last = (
        await api.put(s.url, { headers: s.headers, form: new FormData() })
      ).status;
    }
    expect(last).toBe(429);
  });
});

describe("replacing and removing", () => {
  it("a replacement gets a new key and the old file is deleted", async () => {
    const s = await setup();
    const first = await api.put<Body>(s.url, {
      headers: s.headers,
      form: formWith(await png(), "a.png", "image/png"),
    });
    expect(first.status).toBe(200);
    const oldKey = (await row(s.event.id)).flyerObjectKey!;
    const second = await api.put<Body>(s.url, {
      headers: s.headers,
      form: formWith(await jpeg(), "b.jpg", "image/jpeg"),
    });
    expect(second.status).toBe(200);
    const newKey = (await row(s.event.id)).flyerObjectKey!;
    expect(newKey).not.toBe(oldKey);
    expect(second.body.event.flyerUrl).not.toBe(first.body.event.flyerUrl);
    expect(await storage().get(oldKey)).toBeNull();
    expect(await storage().get(newKey)).not.toBeNull();
  });

  it("a rejected replacement keeps the current flyer", async () => {
    const s = await setup();
    await api.put(s.url, {
      headers: s.headers,
      form: formWith(await png(), "a.png", "image/png"),
    });
    const key = (await row(s.event.id)).flyerObjectKey!;
    const bad = await api.put(s.url, {
      headers: s.headers,
      form: formWith(Buffer.from("MZ...."), "a.png", "image/png"),
    });
    expect(bad.status).toBe(422);
    expect((await row(s.event.id)).flyerObjectKey).toBe(key);
    expect(await storage().get(key)).not.toBeNull();
  });

  it("removing deletes the file and clears the event, and can be repeated", async () => {
    const s = await setup();
    await api.put(s.url, {
      headers: s.headers,
      form: formWith(await png(), "a.png", "image/png"),
    });
    const key = (await row(s.event.id)).flyerObjectKey!;
    const removed = await api.delete(s.url, { headers: s.headers });
    expect(removed.status).toBe(204);
    expect((await row(s.event.id)).flyerObjectKey).toBeNull();
    expect(await storage().get(key)).toBeNull();
    expect((await api.delete(s.url, { headers: s.headers })).status).toBe(204);
    const read = await api.get<Body>(`/api/v1/events/${s.event.id}`, {
      headers: s.headers,
    });
    expect(read.body.event.flyerUrl).toBeNull();
  });

  it("changes are audited, without the image or its key", async () => {
    const s = await setup();
    await api.put(s.url, {
      headers: s.headers,
      form: formWith(await png(), "a.png", "image/png"),
    });
    await api.delete(s.url, { headers: s.headers });
    const entries = await db()
      .select()
      .from(auditLog)
      .where(eq(auditLog.targetId, s.event.id));
    const flyerEntries = entries.filter((e) =>
      (e.metadata as { fields?: string[] } | null)?.fields?.includes("flyer"),
    );
    expect(flyerEntries).toHaveLength(2);
    expect(JSON.stringify(flyerEntries.map((e) => e.metadata))).not.toMatch(
      /flyers\//,
    );
  });

  it("caches by version: an unchanged image is a 304", async () => {
    const s = await setup();
    await api.put(s.url, {
      headers: s.headers,
      form: formWith(await png(), "a.png", "image/png"),
    });
    const first = await api.get(s.url, { headers: s.headers });
    const etag = first.headers.get("etag")!;
    const again = await api.get(s.url, {
      headers: { ...s.headers, "if-none-match": etag },
    });
    expect(again.status).toBe(304);
  });
});
