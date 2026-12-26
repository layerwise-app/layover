import { and, desc, eq, inArray, lte } from 'drizzle-orm';
import { config } from '~/config';
import { db } from '~/db';
import { photo, piece, version } from '~/db/schema';
import { curly, measure, photoIds, plainText, splitNotes } from '~/lib/markdown';
import { formatDay, formatTime } from '~/lib/time';
import type { Photo, Stop } from '~/lib/types';
import {
  samplePieces,
  sampleVersions,
  type ReplayFrame,
  type SamplePiece
} from '~/server/samples';

/**
 * The only way public pages read pieces. A scheduled piece is filtered out
 * here, so no page, feed, sitemap, search, or preview can show it early.
 */

export type FullPiece = Stop & {
  id: string;
  body: string;
  sample: boolean;
  photos: Photo[];
};

type PhotoRow = typeof photo.$inferSelect;

export const toPhoto = (row: PhotoRow): Photo => ({
  id: row.id,
  alt: row.alt,
  width: row.width,
  height: row.height,
  sizes: row.sizes.map(({ width }) => ({
    width,
    url: `/photo/${row.id}/${width}`
  }))
});

export async function photosById(
  ids: Iterable<string>
): Promise<Map<string, Photo>> {
  const wanted = [...new Set(ids)];
  const found = new Map<string, Photo>();
  // D1 allows 100 values in 1 query.
  for (let i = 0; i < wanted.length; i += 90) {
    const rows = await db
      .select()
      .from(photo)
      .where(inArray(photo.id, wanted.slice(i, i + 90)));
    for (const row of rows) found.set(row.id, toPhoto(row));
  }
  return found;
}

export const isLive = (now: number) =>
  and(eq(piece.status, 'live'), lte(piece.publishedAt, new Date(now)));

const fromSample = (sample: SamplePiece): FullPiece => ({
  ...sample,
  title: curly(sample.title),
  stop: curly(sample.stop),
  summary: curly(sample.summary),
  sample: true,
  photos: []
});

/** Every published piece, newest first, with its text. */
export async function publishedPieces(now = Date.now()): Promise<FullPiece[]> {
  const rows = await db
    .select()
    .from(piece)
    .where(isLive(now))
    .orderBy(desc(piece.publishedAt));
  if (rows.length === 0)
    return config.showSamples ? samplePieces(now).map(fromSample) : [];

  const photos = await photosById(
    rows.flatMap((row) => [
      ...(row.photoId ? [row.photoId] : []),
      ...photoIds(row.body)
    ])
  );
  return rows.map((row) => {
    const lead = row.photoId ? (photos.get(row.photoId) ?? null) : null;
    return {
      id: row.id,
      slug: row.slug,
      title: curly(row.title),
      stop: curly(row.stop),
      summary: curly(row.summary || firstWords(row.body)),
      topicId: row.topicId ?? config.topics[0]!.id,
      at: row.publishedAt!.getTime(),
      photo: lead,
      replay: config.parts.replay && row.showReplay,
      body: row.body,
      sample: false,
      photos: photoIds(row.body).flatMap((id) => photos.get(id) ?? []),
      ...measure(row.body, Boolean(lead))
    };
  });
}

export function firstWords(body: string, length = 150): string {
  const text = plainText(splitNotes(body).text.replace(/\[\^[^\]]*\]/g, ''))
    .replace(/\[(?:Photo: [^\]]*|\d+)\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= length) return text;
  return `${text.slice(0, length).replace(/\s+\S*$/, '')} …`;
}

export const toStop = ({
  slug,
  title,
  stop,
  summary,
  topicId,
  at,
  words,
  seconds,
  photo: lead,
  replay
}: FullPiece): Stop => ({
  slug,
  title,
  stop,
  summary,
  topicId,
  at,
  words,
  seconds,
  photo: lead,
  replay
});

/** How a piece was written, only when the writer has turned that on. */
export async function replayFrames(found: FullPiece): Promise<ReplayFrame[]> {
  if (!found.replay || !config.parts.replay) return [];
  const last = { label: 'Finished', title: found.title, body: found.body };
  if (found.sample)
    return [
      ...sampleVersions(samplePieces(Date.now()).find((s) => s.slug === found.slug)!),
      last
    ];
  const rows = await db
    .select()
    .from(version)
    .where(and(eq(version.pieceId, found.id), lte(version.updatedAt, new Date(found.at))))
    .orderBy(version.createdAt);
  // Text from a second tab was never part of the piece.
  const frames = rows
    .filter((row) => row.kind !== 'tab')
    .map((row) => ({
      label: `${formatDay(row.updatedAt.getTime())}, ${formatTime(row.updatedAt.getTime())}`,
      title: row.title,
      body: row.body
    }));
  const step = Math.max(1, Math.ceil(frames.length / 40));
  return [...frames.filter((_, i) => i % step === 0), last];
}

/** Title matches come first, then the rest of the words. */
export function searchPieces(pieces: FullPiece[], query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean).slice(0, 8);
  if (words.length === 0) return [];
  return pieces
    .flatMap((found) => {
      const title = fold(`${found.title} ${found.stop}`);
      const text = plainText(found.body).replace(/\s+/g, ' ');
      const body = fold(text);
      if (!words.every((word) => title.includes(word) || body.includes(word)))
        return [];
      const score = words.reduce(
        (sum, word) =>
          sum + (title.includes(word) ? 10 : 0) + Math.min(5, body.split(word).length - 1),
        0
      );
      const at = Math.max(0, body.indexOf(words.find((w) => body.includes(w)) ?? ''));
      const start = at < 70 ? 0 : text.indexOf(' ', at - 60) + 1;
      const end = text.indexOf(' ', start + 190);
      const excerpt = `${start ? '… ' : ''}${end < 0 ? text.slice(start) : `${text.slice(start, end)} …`}`;
      return [{ stop: toStop(found), excerpt, score }];
    })
    .sort((a, b) => b.score - a.score || b.stop.at - a.stop.at)
    .map(({ stop, excerpt }) => ({ stop, excerpt }));
}

const fold = (value: string) =>
  // Same length as the input, so positions still match the original text.
  value.toLowerCase().replaceAll('’', "'").replaceAll('“', '"').replaceAll('”', '"');
