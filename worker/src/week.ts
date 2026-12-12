// Group weeks: Monday 00:00 to Sunday 23:59 in the group's own time zone. Shared by the server
// and the game, so both agree which week a level win belongs to.

/** The calendar date at `when` in `timeZone` (falls back to UTC for an unknown zone). */
export function localDate(when: Date, timeZone: string): { year: number; month: number; day: number; weekday: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(when);
  } catch {
    parts = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(when);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')); // 0 = Monday
  return { year: Number(get('year')), month: Number(get('month')), day: Number(get('day')), weekday };
}

/** ISO week key, e.g. "2026-W51", for the week containing `when` in `timeZone`. */
export function weekKey(when: Date, timeZone: string): string {
  const { year, month, day, weekday } = localDate(when, timeZone);
  // The Thursday of this week decides the ISO year and week number.
  const thursday = new Date(Date.UTC(year, month - 1, day + (3 - weekday)));
  const isoYear = thursday.getUTCFullYear();
  const jan1 = Date.UTC(isoYear, 0, 1);
  const week = Math.floor((thursday.getTime() - jan1) / 86_400_000 / 7) + 1;
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

/** The week before `key`. */
export function previousWeek(key: string): string {
  const m = /^(\d{4})-W(\d{2})$/.exec(key);
  if (!m) return key;
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (week > 1) return `${year}-W${String(week - 1).padStart(2, '0')}`;
  // Week 1's previous week is the last week of the year before (52 or 53).
  const dec28 = new Date(Date.UTC(year - 1, 11, 28));
  return weekKey(dec28, 'UTC');
}

/** Days into the week (0 = Monday … 6 = Sunday) and the share of the week gone, 0–1. */
export function weekProgress(when: Date, timeZone: string): { weekday: number; share: number } {
  const { weekday } = localDate(when, timeZone);
  let hour = 12;
  try {
    hour = Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(when));
  } catch {
    // keep midday
  }
  return { weekday, share: Math.min(1, (weekday * 24 + hour) / (7 * 24)) };
}
