import { config } from '~/config';

type Parts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

const partsFormat = (timeZone: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric'
  });
const cachedParts = partsFormat(config.timeZone);

/** Clock parts of a moment in the site's time zone. */
export function zoned(ms: number): Parts {
  const parts: Record<string, number> = {};
  for (const { type, value } of cachedParts.formatToParts(ms)) {
    if (type !== 'literal') parts[type] = Number(value);
  }
  return parts as Parts;
}

/** The moment a clock in the site's time zone shows these parts. */
export function fromZoned(parts: Parts): number {
  const wanted = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute
  );
  let guess = wanted;
  // Twice, so days when the clocks change also come out right.
  for (let i = 0; i < 2; i++) {
    const shown = zoned(guess);
    const asUtc = Date.UTC(
      shown.year,
      shown.month - 1,
      shown.day,
      shown.hour,
      shown.minute
    );
    guess += wanted - asUtc;
  }
  return guess;
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: config.timeZone,
    ...options
  });
  // Some engines put a narrow no-break space before AM; use a plain space so
  // the server and the browser print the same text.
  return (ms: number) => formatter.format(ms).replace(/\u202f/g, ' ');
};

/** May 14, 2026 */
export const formatDate = format({
  year: 'numeric',
  month: 'long',
  day: 'numeric'
});
/** May 14 */
export const formatDay = format({ month: 'long', day: 'numeric' });
/** 5:04 AM */
export const formatTime = format({ hour: 'numeric', minute: '2-digit' });
/** Tuesday */
export const formatWeekday = format({ weekday: 'long' });

/** `2026-05-14`, in the site's time zone. */
export function dayKey(ms: number): string {
  const p = zoned(ms);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** `2026-05-14T05:04`, for date inputs and Markdown files. */
export function localStamp(ms: number): string {
  const p = zoned(ms);
  return `${dayKey(ms)}T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

export function fromLocalStamp(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(value);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number) as number[];
  if (month! < 1 || month! > 12 || day! < 1 || day! > 31) return null;
  return fromZoned({
    year: year!,
    month: month!,
    day: day!,
    hour: hour || 0,
    minute: minute || 0
  });
}

export const minuteOfDay = (ms: number): number => {
  const p = zoned(ms);
  return p.hour * 60 + p.minute;
};

export type Season = 'Winter' | 'Spring' | 'Summer' | 'Fall';

/** Winter runs from December to February and carries January's year. */
export function seasonOf(ms: number): { season: Season; year: number; key: string } {
  const { month, year } = zoned(ms);
  const season: Season =
    month === 12 || month < 3
      ? 'Winter'
      : month < 6
        ? 'Spring'
        : month < 9
          ? 'Summer'
          : 'Fall';
  const seasonYear = month === 12 ? year + 1 : year;
  return { season, year: seasonYear, key: `${season} ${seasonYear}` };
}

/** 2 min 40 s */
export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m === 0) return `${s} s`;
  return s === 0 ? `${m} min` : `${m} min ${s} s`;
}

/** 2:40 */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** `1 stop`, `2 stops` */
export const count = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
