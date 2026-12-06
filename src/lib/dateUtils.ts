/**
 * Date helpers that avoid timezone-shift bugs.
 *
 * Calendar days in Grim follow Europe/Stockholm, not UTC and not whatever
 * timezone the device or CI runner happens to use. `toISOString().slice(0, 10)`
 * is wrong after 22:00 during summer time (and after 23:00 in winter).
 *
 * The shadcn `Calendar` component returns a `Date` at LOCAL midnight.
 * Calling `.toISOString()` on that converts to UTC, which in any
 * timezone east of UTC (e.g. Sweden CET/CEST) rolls the date back
 * to the previous day. These helpers also keep a calendar-day Date
 * anchored at noon UTC so the ISO string round-trips to the same day.
 */

export const APP_TIME_ZONE = "Europe/Stockholm";

/** YYYY-MM-DD for `date` in Europe/Stockholm. */
export const toLocalDateKey = (date: Date): string => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};

/** Today's calendar date in Europe/Stockholm. */
export const todayLocalDateKey = (): string => toLocalDateKey(new Date());

/**
 * Shift a YYYY-MM-DD calendar key by a whole number of days.
 * Safe around DST: the key is treated as a calendar date, not a time-of-day.
 */
export const addDaysToDateKey = (key: string, days: number): string => {
  const d = parseDateKeyNoonUtc(key);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * Convert a calendar-day Date (typically local midnight from a date
 * picker) to an ISO string anchored at 12:00 UTC of the same calendar
 * date. Safe to store in `timestamptz` columns without losing the day.
 */
export const toNoonUtcIso = (date: Date): string => {
  const y = date.getFullYear();
  const m = date.getMonth();
  const d = date.getDate();
  return new Date(Date.UTC(y, m, d, 12, 0, 0)).toISOString();
};

/** Parse a YYYY-MM-DD string into a Date at noon UTC (safe to format). */
export const parseDateKeyNoonUtc = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
};
