/**
 * Date helpers.
 *
 * Calendar days (attendance date, leave start/end) are stored as plain
 * "YYYY-MM-DD" strings instead of JS Dates. A Date is a moment in UTC, so
 * "3 Dec in India" can silently become "2 Dec" on a server running in UTC.
 * A string has no time zone, sorts correctly and is easy to query by range.
 */

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Today's date ("YYYY-MM-DD") in the company's time zone, e.g. Asia/Kolkata. */
export const todayIn = (timeZone: string, now = new Date()): string =>
  // The en-CA locale formats dates as YYYY-MM-DD.
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** Parses "YYYY-MM-DD" as a UTC midnight Date so day arithmetic is time-zone safe. */
const toUTC = (day: string): Date => new Date(`${day}T00:00:00Z`);

const fromUTC = (d: Date): string => d.toISOString().slice(0, 10);

export const addDays = (day: string, n: number): string => {
  const d = toUTC(day);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUTC(d);
};

/** Saturday and Sunday are treated as weekly offs. */
export const isWeekend = (day: string): boolean => {
  const dow = toUTC(day).getUTCDay();
  return dow === 0 || dow === 6;
};

/** Every date from start to end, both included. */
export const eachDay = (start: string, end: string): string[] => {
  const days: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
};

/** Number of Monday–Friday days between start and end (inclusive). */
export const countWorkingDays = (start: string, end: string): number =>
  eachDay(start, end).filter((d) => !isWeekend(d)).length;

/** First and last day of a "YYYY-MM" month. */
export const monthRange = (month: string): { start: string; end: string } => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  // Day 0 of the next month is the last day of this month.
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
};

/** Overlap of [aStart, aEnd] with [bStart, bEnd], or null if they do not overlap. */
export const intersectRange = (
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): { start: string; end: string } | null => {
  const start = aStart > bStart ? aStart : bStart;
  const end = aEnd < bEnd ? aEnd : bEnd;
  return start <= end ? { start, end } : null;
};
