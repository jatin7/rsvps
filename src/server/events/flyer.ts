// Checks and cleans an uploaded flyer. The browser's checks are courtesy;
// these are the real ones (ticket 18). Nothing the visitor controls ends up
// in what we keep: not the bytes, not the metadata, not the name.
import { randomBytes } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import {
  FLYER_EXTENSIONS,
  FLYER_MAX_BYTES,
  FLYER_MAX_SIDE,
  FLYER_MESSAGES,
  FLYER_TYPES,
} from "@/lib/flyer";
import { ApiError } from "@/server/http/errors";

export type FlyerFormat = "jpeg" | "png" | "webp";

const EXTENSION: Record<FlyerFormat, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
};
export const FLYER_CONTENT_TYPE: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const invalid = (message: string) =>
  new ApiError(422, "validation", message, { flyer: [message] });

/** The format the first bytes say this is, whatever the file is called. */
function sniff(bytes: Buffer): FlyerFormat | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "png";
  }
  if (
    bytes.length >= 12 &&
    bytes.toString("latin1", 0, 4) === "RIFF" &&
    bytes.toString("latin1", 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

function formatOfType(type: string): FlyerFormat | null {
  if (!(FLYER_TYPES as readonly string[]).includes(type)) return null;
  return type === "image/jpeg" ? "jpeg" : type === "image/png" ? "png" : "webp";
}

function formatOfName(name: string): FlyerFormat | null {
  const extension = path.extname(name).toLowerCase();
  if (!(FLYER_EXTENSIONS as readonly string[]).includes(extension)) return null;
  return extension === ".png" ? "png" : extension === ".webp" ? "webp" : "jpeg";
}

export interface ProcessedFlyer {
  bytes: Buffer;
  /** "jpg", "png" or "webp". */
  extension: string;
  width: number;
  height: number;
}

/**
 * Accepts a JPG, PNG or WebP image and returns a clean copy of it: the same
 * picture, rotated upright if the camera said so, re-encoded, with every bit
 * of metadata (EXIF, GPS, comments, colour profiles) gone.
 *
 * Rejects, with a message the host can act on: anything whose first bytes
 * aren't one of the three formats (SVG, GIF, executables, a renamed file);
 * a file whose name or declared type says something else than its bytes do;
 * more than 5 MB; more than 4000 pixels on a side; animations; and anything
 * that doesn't decode. The name and type are only used for that comparison;
 * they are never stored.
 */
export async function processFlyer(
  bytes: Buffer,
  declared: { type: string; name: string },
): Promise<ProcessedFlyer> {
  if (bytes.length === 0) throw invalid(FLYER_MESSAGES.missing);
  if (bytes.length > FLYER_MAX_BYTES) {
    throw new ApiError(413, "payload_too_large", FLYER_MESSAGES.tooBig, {
      flyer: [FLYER_MESSAGES.tooBig],
    });
  }

  const format = sniff(bytes);
  if (!format) throw invalid(FLYER_MESSAGES.type);
  // The type the browser reported, and the file's extension, must agree with
  // the bytes. A missing type (some clients send none) is left to the bytes.
  // (multipart sends application/octet-stream when the type is unknown)
  const type = declared.type.toLowerCase();
  const byType =
    type === "" || type === "application/octet-stream"
      ? format
      : formatOfType(type);
  const byName = formatOfName(declared.name);
  if (byType === null || byName === null) throw invalid(FLYER_MESSAGES.type);
  if (byType !== format || byName !== format) {
    throw invalid(FLYER_MESSAGES.mismatch);
  }

  try {
    const meta = await sharp(bytes, { failOn: "error" }).metadata();
    if (meta.format !== format) throw invalid(FLYER_MESSAGES.mismatch);
    if (!meta.width || !meta.height) throw invalid(FLYER_MESSAGES.unreadable);
    if (meta.width > FLYER_MAX_SIDE || meta.height > FLYER_MAX_SIDE) {
      throw invalid(FLYER_MESSAGES.tooLarge);
    }
    if ((meta.pages ?? 1) > 1) throw invalid(FLYER_MESSAGES.animated);

    // Decoding is capped as well, so a small file can't claim a huge picture.
    let pipeline = sharp(bytes, {
      failOn: "error",
      limitInputPixels: FLYER_MAX_SIDE * FLYER_MAX_SIDE,
    }).rotate(); // upright per EXIF, before the EXIF is dropped
    pipeline =
      format === "jpeg"
        ? pipeline.jpeg({ quality: 85, mozjpeg: true })
        : format === "png"
          ? pipeline.png({ compressionLevel: 9 })
          : pipeline.webp({ quality: 85 });
    // No withMetadata(): output carries none.
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    return {
      bytes: data,
      extension: EXTENSION[format],
      width: info.width,
      height: info.height,
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw invalid(FLYER_MESSAGES.unreadable);
  }
}

/** A new random key: 128 random bits, and nothing from the upload. */
export function newFlyerKey(extension: string): string {
  return `flyers/${randomBytes(16).toString("hex")}.${extension}`;
}
