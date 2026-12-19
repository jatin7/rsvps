// The browser's quick look at a flyer, so a host hears about a problem
// before waiting for an upload. The server checks again and decides
// (src/server/events/flyer.ts).
import {
  FLYER_MAX_BYTES,
  FLYER_MAX_SIDE,
  FLYER_MESSAGES,
  FLYER_TYPES,
} from "./flyer";

/** The problem with this file, or undefined when it looks fine. */
export async function checkFlyerFile(file: File): Promise<string | undefined> {
  if (!(FLYER_TYPES as readonly string[]).includes(file.type)) {
    return FLYER_MESSAGES.type;
  }
  if (file.size > FLYER_MAX_BYTES) return FLYER_MESSAGES.tooBig;
  if (file.size === 0) return FLYER_MESSAGES.unreadable;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    if (width > FLYER_MAX_SIDE || height > FLYER_MAX_SIDE) {
      return FLYER_MESSAGES.tooLarge;
    }
  } catch {
    return FLYER_MESSAGES.unreadable;
  }
  return undefined;
}
