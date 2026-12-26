import { seasonOf } from '~/lib/time';

/**
 * Works out where the route runs. `t` goes along the line and `u` across it, so
 * the same geometry draws a line across a wide screen or down a phone. The line
 * changes lanes with a 45-degree bend wherever the season changes.
 */

export type LineOptions = {
  /** Room before the first stop and after the last. */
  before: number;
  after: number;
  /** Distance between stops, and extra room where the season changes. */
  step: number;
  seasonGap: number;
  /** Positions across the line, used in turn for each season. */
  lanes: readonly number[];
};

export type LinePoint = { t: number; u: number };
export type LineLayout = {
  main: LinePoint[];
  stops: LinePoint[];
  seasons: { season: string; year: string; at: LinePoint; first: number }[];
  length: number;
};

export function layoutLine(
  stops: readonly { at: number }[],
  { before, after, step, seasonGap, lanes }: LineOptions
): LineLayout {
  const main: LinePoint[] = [{ t: 0, u: lanes[0]! }];
  const placed: LinePoint[] = [];
  const seasons: LineLayout['seasons'] = [];
  let t = before;
  let lane = 0;
  let previous: string | null = null;
  stops.forEach((stop, index) => {
    const { season, year, key } = seasonOf(stop.at);
    if (index > 0) {
      if (key !== previous) {
        const from = lanes[lane % lanes.length]!;
        lane += 1;
        const to = lanes[lane % lanes.length]!;
        const rise = Math.abs(to - from);
        const bend = t + step * 0.46 + seasonGap * 0.5;
        main.push({ t: bend, u: from }, { t: bend + rise, u: to });
        t += step + seasonGap + rise;
      } else t += step;
    }
    const point = { t, u: lanes[lane % lanes.length]! };
    if (key !== previous)
      seasons.push({
        season,
        year: season === 'Winter' ? `${year - 1}–${String(year).slice(2)}` : String(year),
        at: point,
        first: index
      });
    previous = key;
    placed.push(point);
  });
  const end = t + after;
  main.push({ t: end, u: lanes[lane % lanes.length]! });
  return { main, stops: placed, seasons, length: end };
}

/** Where the line is across the page, at a distance along it. */
export function crossAt(main: readonly LinePoint[], t: number): number {
  for (let i = 1; i < main.length; i++) {
    const a = main[i - 1]!;
    const b = main[i]!;
    if (t <= b.t)
      return b.t === a.t ? b.u : a.u + ((b.u - a.u) * (t - a.t)) / (b.t - a.t);
  }
  return main.at(-1)?.u ?? 0;
}

/** A branch that leaves the line before `from`, runs beside it, and rejoins. */
export function branchPath(
  main: readonly LinePoint[],
  from: number,
  to: number,
  offset: number,
  lead: number,
  /** Where the main line stops. A branch that can't rejoin before it ends too. */
  end: number
): LinePoint[] {
  const size = Math.abs(offset);
  const start = Math.max(0, from - lead);
  const out = start + size;
  const back = to + lead;
  const ends = back + size > end;
  return [
    { t: start, u: crossAt(main, start) },
    { t: out, u: crossAt(main, out) + offset },
    ...main
      .filter((point) => point.t > out && point.t < (ends ? to : back))
      .map((point) => ({ t: point.t, u: point.u + offset })),
    ...(ends
      ? [{ t: to, u: crossAt(main, to) + offset }]
      : [
          { t: back, u: crossAt(main, back) + offset },
          { t: back + size, u: crossAt(main, back + size) }
        ])
  ];
}

export const toPath = (points: readonly LinePoint[], down: boolean): string =>
  points
    .map(({ t, u }, i) => {
      const [x, y] = down ? [u, t] : [t, u];
      return `${i ? 'L' : 'M'}${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`;
    })
    .join('');

/** The stop nearest to a distance along the line. */
export function nearestStop(stops: readonly LinePoint[], t: number): number {
  let best = 0;
  for (let i = 1; i < stops.length; i++)
    if (Math.abs(stops[i]!.t - t) < Math.abs(stops[best]!.t - t)) best = i;
  return best;
}
