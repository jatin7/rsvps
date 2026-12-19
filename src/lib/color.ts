// Colours a host picks for their event. The invite page needs readable text
// on whatever they choose; ticket 52 audits contrast across the whole page.

function channels(hex: string): [number, number, number] | null {
  const m = /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(hex);
  if (!m) return null;
  return [m[1]!, m[2]!, m[3]!].map((c) => parseInt(c, 16)) as [
    number,
    number,
    number,
  ];
}

/** WCAG relative luminance, 0 (black) to 1 (white). Null for a bad colour. */
export function luminance(hex: string): number | null {
  const rgb = channels(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours (1 to 21), or null. */
export function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white, whichever reads better on this background. */
export function readableTextColor(background: string): "#000000" | "#ffffff" {
  const onBlack = contrastRatio(background, "#000000") ?? 0;
  const onWhite = contrastRatio(background, "#ffffff") ?? 0;
  return onBlack >= onWhite ? "#000000" : "#ffffff";
}
