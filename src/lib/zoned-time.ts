// Times in the event's own time zone. A host types "6:00 PM" meaning the
// zone they chose, which may not be the browser's; the API stores an instant
// (UTC). These convert between the two with the zone data built into the
// browser and Node (Intl), so daylight saving is handled.

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** The zone's wall-clock fields at an instant. */
function wallParts(ts: number, timeZone: string) {
  const out: Record<string, number> = {};
  for (const part of formatter(timeZone).formatToParts(new Date(ts))) {
    if (part.type !== "literal") out[part.type] = Number(part.value);
  }
  return out as {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
  };
}

/** How far the zone is ahead of UTC at this instant, in ms. */
function offsetMs(ts: number, timeZone: string): number {
  const p = wallParts(ts, timeZone);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second,
  );
  return asUtc - Math.floor(ts / 1000) * 1000;
}

const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * "2027-06-01T18:00" read in `timeZone`, as a Date. Null when the text isn't
 * a date and time or the zone is unknown. A time that doesn't exist (the
 * hour skipped when clocks go forward) lands just after the gap.
 */
export function wallTimeToInstant(wall: string, timeZone: string): Date | null {
  const m = WALL.exec(wall);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(guess);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour
  ) {
    return null;
  }
  try {
    const first = guess - offsetMs(guess, timeZone);
    const second = guess - offsetMs(first, timeZone);
    const result = new Date(second);
    // A time inside the skipped hour doesn't round-trip: use the reading
    // that lands after the gap.
    return instantToWallTime(result, timeZone) === wall
      ? result
      : new Date(Math.max(first, second));
  } catch {
    return null;
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

/** An instant as "2027-06-01T18:00" on the clock in `timeZone`. */
export function instantToWallTime(instant: Date, timeZone: string): string {
  const p = wallParts(instant.getTime(), timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** "Tue, Jun 1, 2027, 6:00 PM CDT": always with the zone's label. */
export function formatInZone(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(instant);
}
