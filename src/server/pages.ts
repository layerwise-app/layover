import { waitUntil } from 'cloudflare:workers';
import { config } from '~/config';
import { jsonFeed, lookupIn, rssFeed, sitemap } from '~/lib/feeds';
import { curly, curlyMarkdown, renderMarkdown } from '~/lib/markdown';
import { sitemapPaths, siteUrl } from '~/lib/site';
import { formatDate, formatTime, count } from '~/lib/time';
import { announceLetters } from '~/server/letters';
import {
  publishedPieces,
  replayFrames,
  searchPieces,
  toStop
} from '~/server/library';
import { samplePhoto } from '~/server/samples';

/** What each public page and file shows. All of it comes from `publishedPieces`. */

const origin = () => siteUrl('/').replace(/\/$/, '');

/** Letters held back by the hourly limit go out with a later visit. */
function sendWaitingLetters() {
  if (config.parts.letters)
    waitUntil(
      announceLetters().catch((error: unknown) =>
        console.warn('[letters]', error)
      )
    );
}

export async function allStops(now = Date.now()) {
  const pieces = await publishedPieces(now);
  return { now, sample: pieces[0]?.sample ?? false, stops: pieces.map(toStop) };
}

export async function homePage(now = Date.now()) {
  sendWaitingLetters();
  const pieces = await publishedPieces(now);
  const first = pieces[0];
  return {
    now,
    stops: pieces.map(toStop),
    opening: first ? openingOf(first.body) : ''
  };
}

/** The first paragraphs of a piece, up to about 90 words, as HTML. */
function openingOf(body: string): string {
  const blocks = body
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .filter((block) => block.trim() && !/^(#|!\[|\[\^|---|===)/.test(block.trim()));
  let words = 0;
  const kept: string[] = [];
  for (const block of blocks) {
    if (words > 60 || kept.length >= 3) break;
    kept.push(block.replace(/\[\^[\w-]+\]/g, ''));
    words += block.split(/\s+/).length;
  }
  return renderMarkdown(kept.join('\n\n'), { mode: 'feed' });
}

export async function piecePage(slug: string, now = Date.now()) {
  sendWaitingLetters();
  const pieces = await publishedPieces(now);
  const index = pieces.findIndex((piece) => piece.slug === slug);
  const found = pieces[index];
  if (!found) return null;
  const stored = lookupIn(found.photos);
  return {
    now,
    stop: toStop(found),
    number: pieces.length - index,
    total: pieces.length,
    html: renderMarkdown(found.body, {
      photo: (source) => stored(source) ?? samplePhoto(source.replace(/^.*\//, ''))
    }),
    /** Titles by address, for the rides a reader can be on. */
    titles: Object.fromEntries(pieces.map((p) => [p.slug, p.title])),
    /** The line runs back in time, so the next stop is the one before. */
    next: pieces[index + 1] ? toStop(pieces[index + 1]!) : null,
    previous: pieces[index - 1] ? toStop(pieces[index - 1]!) : null
  };
}

export async function replayFor(slug: string, now = Date.now()) {
  const found = (await publishedPieces(now)).find((p) => p.slug === slug);
  if (!found) return [];
  return (await replayFrames(found)).map((frame) => ({
    ...frame,
    title: curly(frame.title),
    body: curlyMarkdown(frame.body)
  }));
}

export async function searchPage(query: string, now = Date.now()) {
  if (!config.parts.search) return [];
  return searchPieces(await publishedPieces(now), query);
}

export const rssPage = async (now = Date.now()) =>
  rssFeed(await publishedPieces(now), origin());

export const jsonPage = async (now = Date.now()) =>
  jsonFeed(await publishedPieces(now), origin());

export async function sitemapPage(now = Date.now()) {
  const pieces = await publishedPieces(now);
  return sitemap([
    ...sitemapPaths.map((path) => ({
      url: siteUrl(path),
      at: path === '/' || path === '/line' ? pieces[0]?.at : undefined
    })),
    ...pieces.map((piece) => ({
      url: siteUrl(`/pieces/${piece.slug}`),
      at: piece.at
    }))
  ]);
}

/** Title and cells for a link preview, or null when there's nothing to show. */
export async function previewCard(name: string, now = Date.now()) {
  const pieces = await publishedPieces(now);
  if (name === 'home')
    return {
      title: config.tagline,
      cells: [config.writer.city, count(pieces.length, 'stop'), `${config.layoverMinutes} minutes each`]
    };
  const found = pieces.find((piece) => piece.slug === name);
  if (!found) return null;
  return {
    title: found.title,
    cells: [formatDate(found.at), formatTime(found.at), found.stop]
  };
}
