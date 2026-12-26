import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { config } from '~/config';
import { readFrontmatter, slugify, writeFrontmatter } from '~/lib/frontmatter';
import { cleanMarkdown } from '~/lib/markdown';
import { fromLocalStamp, localStamp } from '~/lib/time';
import type { ExportPiece, ImportPiece } from '~/lib/types';

/**
 * Pieces going in and out as Markdown files with photos beside them. Runs in
 * the browser, so a bad file never reaches the server.
 */

export type ArchiveFile = { path: string; bytes: Uint8Array };

/** A photo in an archive, by the path its Markdown file uses. */
export type FoundPiece = Omit<ImportPiece, 'photoId'> & {
  /** Archive path of the photo at the top. */
  leadPhoto: string | null;
  leadAlt: string;
  /** Every photo in the text: the source as written, and its archive path. */
  photos: { source: string; path: string; alt: string }[];
};

export type ReadArchive = { pieces: FoundPiece[]; problems: string[] };

const isPhoto = (path: string) => /\.(jpe?g|png|webp)$/i.test(path);
const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path);
const isHidden = (path: string) =>
  /(^|\/)(\.|__MACOSX)/.test(path) || path.includes('..');

export function openZip(bytes: Uint8Array): ArchiveFile[] {
  let total = 0;
  let files = 0;
  const limit = config.limits.importMegabytes * 1024 * 1024;
  let unpacked: Record<string, Uint8Array>;
  try {
    unpacked = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        if (isHidden(name) || !(isMarkdown(name) || isPhoto(name))) return false;
        total += originalSize;
        files += 1;
        if (total > limit || files > config.limits.importFiles)
          throw new RangeError('too big');
        return true;
      }
    });
  } catch (error) {
    if (error instanceof RangeError && error.message === 'too big')
      throw new Error(
        `This zip is too big. Import up to ${config.limits.importFiles} files and ${config.limits.importMegabytes} MB at a time.`
      );
    throw new Error(
      'This zip can’t be opened. It may be damaged or only partly downloaded. Nothing was imported.'
    );
  }
  return Object.entries(unpacked).map(([path, data]) => ({ path, bytes: data }));
}

/** `../photos/a.jpg`, seen from `pieces/x.md`, is `photos/a.jpg`. */
export function resolvePath(from: string, to: string): string {
  let decoded = to;
  try {
    decoded = decodeURIComponent(to);
  } catch {
    // Keep it as written.
  }
  const parts = decoded.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const part of decoded.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

export function readDate(value: string | undefined): number | null {
  if (!value) return null;
  const stamp = fromLocalStamp(value);
  if (stamp !== null) return stamp;
  const long = /^([A-Za-z]{3,9})\.? (\d{1,2}), (\d{4})$/.exec(value.trim());
  if (!long) return null;
  const month = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(
    long[1]!.slice(0, 3).toLowerCase()
  );
  if (month < 0 || month % 3) return null;
  return fromLocalStamp(
    `${long[3]}-${String(month / 3 + 1).padStart(2, '0')}-${long[2]!.padStart(2, '0')}T06:00`
  );
}

export function readFiles(files: ArchiveFile[]): ReadArchive {
  const pieces: FoundPiece[] = [];
  const problems: string[] = [];
  const paths = new Set(files.map((file) => file.path));
  for (const file of files.filter((f) => isMarkdown(f.path) && !isHidden(f.path))) {
    const name = file.path.split('/').pop()!;
    if (/^readme\.(md|markdown)$/i.test(name)) continue;
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
    } catch {
      problems.push(`${name} isn’t a text file, so it was left out.`);
      continue;
    }
    const { data, body: raw } = readFrontmatter(text);
    let body = cleanMarkdown(raw).trim();
    const heading = /^#[^\S\n]+(.+?)#*\s*(?:\n|$)/.exec(body);
    if (!data.title && heading) body = body.slice(heading[0].length).trim();
    const title =
      data.title ||
      heading?.[1]?.trim() ||
      name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ');
    if (!body && !data.title) {
      problems.push(`${name} is empty, so it was left out.`);
      continue;
    }
    if (body.length > config.limits.bodyMax) {
      problems.push(`${name} is longer than 1 piece can be, so it was left out.`);
      continue;
    }

    const photos: FoundPiece['photos'] = [];
    for (const match of body.matchAll(
      /!\[([^\]\n]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"\n]*")?\)/g
    )) {
      const source = match[2]!;
      const path = resolvePath(file.path, source);
      if (/^[a-z][a-z0-9+.-]*:/i.test(source) || !isPhoto(path) || !paths.has(path)) {
        problems.push(`${name}: the photo “${source}” wasn’t found.`);
        continue;
      }
      photos.push({ source, path, alt: match[1]! });
    }
    let leadPhoto: string | null = null;
    if (data.photo) {
      // Named by path, or just by file name from a photos folder.
      const near = resolvePath(file.path, data.photo);
      leadPhoto = paths.has(near)
        ? near
        : ([...paths].find((path) => path.endsWith(`/${data.photo}`)) ?? null);
      if (!leadPhoto)
        problems.push(`${name}: the photo “${data.photo}” wasn’t found.`);
    }

    const publishedAt = readDate(data.date);
    const wantsLive = /^(live|published|scheduled)$/i.test(data.status ?? '');
    pieces.push({
      title,
      stop: data.stop ?? '',
      summary: data.summary ?? data.description ?? '',
      body,
      slug: slugify(data.slug || name.replace(/\.\w+$/, '')),
      topicId: data.topic ?? '',
      showReplay: data.replay === 'yes',
      status: wantsLive && publishedAt !== null ? 'live' : 'draft',
      publishedAt: wantsLive ? publishedAt : null,
      leadPhoto,
      leadAlt: data.alt ?? '',
      photos
    });
  }
  if (!pieces.length && !problems.length)
    problems.push('There are no Markdown files in there.');
  return { pieces, problems };
}

/** Puts the stored photo ids where the file paths were. */
export function withPhotoIds(
  body: string,
  ids: ReadonlyMap<string, string>
): string {
  return body.replace(
    /(!\[[^\]\n]*\]\()<?([^)\s>]+)>?((?:\s+"[^"\n]*")?\))/g,
    (whole, start: string, source: string, end: string) => {
      const id = ids.get(source);
      return id ? `${start}photo:${id}${end}` : whole;
    }
  );
}

export function writeArchive(
  pieces: ExportPiece[],
  photos: { id: string; alt: string; bytes: Uint8Array; type: string }[]
): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const photoFile = new Map<string, string>();
  const alts = new Map<string, string>();
  for (const photo of photos) {
    const ending =
      photo.type === 'image/jpeg' ? 'jpg' : photo.type === 'image/png' ? 'png' : 'webp';
    photoFile.set(photo.id, `${photo.id}.${ending}`);
    alts.set(photo.id, photo.alt);
    files[`photos/${photo.id}.${ending}`] = photo.bytes;
  }
  const used = new Set<string>();
  for (const piece of pieces) {
    let name = piece.slug || slugify(piece.title);
    for (let n = 2; used.has(name); n++) name = `${piece.slug}-${n}`;
    used.add(name);
    const body = piece.body.replace(/\]\(photo:([\w-]+)/g, (whole, id: string) =>
      photoFile.has(id) ? `](../photos/${photoFile.get(id)}` : whole
    );
    const lead = piece.photoId ? photoFile.get(piece.photoId) : undefined;
    files[`pieces/${name}.md`] = strToU8(
      writeFrontmatter(
        {
          title: piece.title,
          slug: piece.slug,
          stop: piece.stop,
          date: piece.publishedAt === null ? null : localStamp(piece.publishedAt),
          status: piece.status === 'live' ? 'published' : 'draft',
          topic: piece.topicId,
          photo: lead ? `../photos/${lead}` : null,
          alt: lead ? alts.get(piece.photoId!) : null,
          replay: piece.showReplay ? 'yes' : null,
          summary: piece.summary
        },
        body
      )
    );
  }
  // Photos are already compressed; storing them as they are is faster.
  return zipSync(files, { level: 0 });
}

export { strFromU8 };
