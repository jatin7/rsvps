/**
 * True for a real IANA time zone name such as "America/Chicago" or "UTC".
 * The database only checks the name isn't blank; the app checks it is real,
 * with the same data the browser and Node use to show times.
 */
export function isValidTimeZone(name: string): boolean {
  if (name.trim() === "" || name !== name.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
