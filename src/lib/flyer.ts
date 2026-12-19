// What a flyer may be. Shared by the form (instant feedback) and the server
// (the enforcement point, ticket 18).
export const FLYER_MAX_BYTES = 5 * 1024 * 1024;
export const FLYER_MAX_SIDE = 4000;
export const FLYER_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const FLYER_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;

export const FLYER_MESSAGES = {
  missing: "Choose an image to upload.",
  type: "Use a JPG, PNG or WebP image. SVG, GIF and other kinds of file aren't accepted.",
  mismatch:
    "This file isn't what its name says it is. Choose a real JPG, PNG or WebP image.",
  tooBig: "The image is larger than 5 MB. Choose a smaller one.",
  tooLarge:
    "The image is larger than 4000 × 4000 pixels. Resize it and try again.",
  unreadable: "That file couldn't be read as an image. Try another one.",
  animated: "Animated images aren't accepted. Choose a still image.",
} as const;
