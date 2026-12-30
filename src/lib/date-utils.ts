/**
 * Normalize a Date whose year was erroneously stored in Buddhist Era (พ.ศ., e.g. 2568)
 * back to Gregorian Era (ค.ศ., e.g. 2025).
 * Avoids double-adding +543 (e.g. 2568 + 543 = 3111) when formatting Thai dates.
 */
export function normalizeBuddhistEraYear(year: number): number {
  if (!Number.isFinite(year)) return year;
  let normalized = year;
  // Handle single or rare accidental double-offset years (e.g. 2568 -> 2025, 3111 -> 2025)
  while (normalized >= 2400) {
    normalized -= 543;
  }
  return normalized;
}

/**
 * Normalize a Date instance if its UTC year is in Buddhist Era (>= 2400).
 * Returns a new Date instance without mutating the input.
 */
export function normalizeBuddhistEraDate(date: Date): Date {
  const normalized = new Date(date.getTime());
  const utcYear = normalized.getUTCFullYear();
  if (utcYear >= 2400) {
    normalized.setUTCFullYear(normalizeBuddhistEraYear(utcYear));
  }
  return normalized;
}

/**
 * Parse a raw EXIF date (Date object or "YYYY:MM:DD HH:mm:ss" string)
 * and ensure the resulting Date uses Gregorian year (ค.ศ.).
 */
export function parseExifDateToCE(rawDate: unknown): Date | undefined {
  if (rawDate instanceof Date) {
    if (isNaN(rawDate.getTime())) return undefined;
    return normalizeBuddhistEraDate(rawDate);
  }

  if (typeof rawDate === "string") {
    const trimmed = rawDate.trim();
    if (!trimmed) return undefined;

    const match = trimmed.match(/^(\d{4})[:\-](\d{2})[:\-](\d{2})(.*)$/);
    if (match) {
      const ceYear = normalizeBuddhistEraYear(parseInt(match[1], 10));
      const standardDateStr = `${String(ceYear).padStart(4, "0")}-${match[2]}-${match[3]}${match[4]}`;
      const parsedDate = new Date(standardDateStr);
      if (!isNaN(parsedDate.getTime())) {
        return normalizeBuddhistEraDate(parsedDate);
      }
      return undefined;
    }

    const fallback = new Date(trimmed);
    if (!isNaN(fallback.getTime())) {
      return normalizeBuddhistEraDate(fallback);
    }
  }

  return undefined;
}
