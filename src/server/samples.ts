import photoList from '../../content/photos.json';
import { config } from '~/config';
import { readFrontmatter } from '~/lib/frontmatter';
import { measure } from '~/lib/markdown';
import { fromLocalStamp, fromZoned, zoned } from '~/lib/time';
import type { Photo, Stop } from '~/lib/types';

/**
 * The sample pieces: Markdown files in `content/`, described in the README.
 * Their dates have a month and a day but no year, so the newest one is always
 * a few weeks old and snow always falls in the winter.
 */

const files = (list: Record<string, unknown>) =>
  Object.entries(list).map(([path, text]) => ({
    slug: path.split('/').pop()!.replace(/\.md$/, ''),
    ...readFrontmatter(text as string)
  }));

const pieceFiles = files(
  import.meta.glob('../../content/pieces/*.md', {
    query: '?raw',
    import: 'default',
    eager: true
  })
);
const draftFiles = files(
  import.meta.glob('../../content/drafts/*.md', {
    query: '?raw',
    import: 'default',
    eager: true
  })
);
const versionFiles = import.meta.glob('../../content/versions/*.md', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;

export type SamplePiece = Stop & { body: string; id: string };

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december'
];

function readTime(value = ''): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})\s*([AP]M)?$/i.exec(value.trim());
  if (!m) return { hour: 6, minute: 0 };
  let hour = Number(m[1]) % 24;
  if (m[3]) hour = (hour % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  return { hour, minute: Number(m[2]) };
}

/**
 * `December 17` with `year: latest` is the last December 17 before `now`;
 * `year: previous` is the one before that. A date with a year stays put.
 */
export function sampleDate(
  data: { date?: string; year?: string; time?: string },
  now: number
): number {
  const { hour, minute } = readTime(data.time);
  const named = /^([A-Za-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?$/.exec(
    data.date?.trim() ?? ''
  );
  if (named) {
    const month = MONTHS.findIndex((m) =>
      m.startsWith(named[1]!.toLowerCase().slice(0, 3))
    );
    if (month >= 0) {
      const at = (year: number) =>
        fromZoned({ year, month: month + 1, day: Number(named[2]), hour, minute });
      if (named[3]) return at(Number(named[3]));
      const thisYear = zoned(now).year;
      const latest = at(thisYear) <= now ? thisYear : thisYear - 1;
      return at(data.year === 'previous' ? latest - 1 : latest);
    }
  }
  return fromLocalStamp(data.date ?? '') ?? now - 86_400_000;
}

export function samplePhoto(file: string | undefined, alt = ''): Photo | null {
  const found = file
    ? (
        photoList as Record<
          string,
          { width: number; height: number; sizes: number[] }
        >
      )[file]
    : undefined;
  if (!found) return null;
  const name = file!.replace(/\.\w+$/, '');
  return {
    id: name,
    alt,
    width: found.width,
    height: found.height,
    sizes: found.sizes.map((width) => ({
      width,
      url: `/photos/${name}-${width}.webp`
    }))
  };
}

const topicOf = (id: string | undefined) =>
  config.topics.some((topic) => topic.id === id) ? id! : config.topics[0]!.id;

function toPiece(
  { slug, data, body }: (typeof pieceFiles)[number],
  at: number
): SamplePiece {
  const photo = samplePhoto(data.photo, data.alt);
  return {
    id: `sample-${slug}`,
    slug,
    title: data.title ?? slug,
    stop: data.stop ?? '',
    summary: data.summary ?? '',
    topicId: topicOf(data.topic),
    at,
    photo,
    replay:
      data.replay === 'yes' &&
      `../../content/versions/${slug}.md` in versionFiles,
    body,
    ...measure(body, Boolean(photo))
  };
}

/** Finished sample pieces, newest first. */
export const samplePieces = (now: number): SamplePiece[] =>
  pieceFiles
    .map((file) => toPiece(file, sampleDate(file.data, now)))
    .filter((piece) => piece.at <= now)
    .sort((a, b) => b.at - a.at);

/** The drafts and the scheduled piece in the demo of the writer's room. */
export const sampleDrafts = (now: number) =>
  draftFiles.map((file) => {
    const scheduled = file.data.status === 'scheduled';
    const day = zoned(now + Number(file.data.inDays ?? 0) * 86_400_000);
    const at = fromZoned({ ...day, ...readTime(file.data.time) });
    return { ...toPiece(file, at), scheduled };
  });

export type ReplayFrame = { label: string; title: string; body: string };

/** Saved versions of a sample, written as `=== 7:52 AM` blocks. */
export function sampleVersions(piece: SamplePiece): ReplayFrame[] {
  const source = versionFiles[`../../content/versions/${piece.slug}.md`];
  if (!source) return [];
  return source
    .replace(/\r\n?/g, '\n')
    .split(/^=== /m)
    .slice(1)
    .map((block) => {
      const end = block.indexOf('\n');
      return {
        label: block.slice(0, end).trim(),
        title: piece.title,
        body: block.slice(end).trim()
      };
    });
}
