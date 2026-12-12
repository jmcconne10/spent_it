const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Converts an ISO timestamp, YYYY-MM-DD date string, or Date object into a
 * local calendar YYYY-MM-DD key. Date-only strings are returned untouched so
 * Monarch dates and purchasedAt values never shift across timezones.
 */
export function toLocalDateKey(
  input: string | Date,
  timeZone?: string
): string {
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (DATE_ONLY_PATTERN.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return trimmed.slice(0, 10);
    }
    return formatDateKey(parsed, timeZone);
  }
  return formatDateKey(input, timeZone);
}

function formatDateKey(date: Date, timeZone?: string): string {
  if (timeZone) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getLocalIsoDate(
  date: Date = new Date(),
  timeZone?: string
): string {
  return formatDateKey(date, timeZone);
}
