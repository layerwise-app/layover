import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WriterApi } from '~/lib/types';
import {
  allStops,
  homePage,
  jsonPage,
  piecePage,
  previewCard,
  replayFor,
  rssPage,
  searchPage,
  sitemapPage
} from '~/server/pages';
import { writeBack } from '~/server/visitors';
import { photoIsOpen } from '~/server/photos';
import { fields, signInOwner, visitor, writerFor } from './helpers';

let write: WriterApi;
const SECRET = 'zeppelin';
const at = Date.now() + 3_600_000;

async function add(title: string, body: string, when: number | null) {
  const { id } = await write.createPiece(null);
  await write.savePiece({ id, rev: 1, fields: fields({ title, body, showReplay: true }) });
  return write.publish({ id, at: when });
}

/** Every public place a piece can show up, as 1 string. */
async function everywhere(slug: string, now: number) {
  return JSON.stringify([
    await homePage(now),
    await allStops(now),
    await rssPage(now),
    await jsonPage(now),
    await sitemapPage(now),
    await searchPage(SECRET, now),
    await piecePage(slug, now),
    await previewCard(slug, now),
    await previewCard('home', now),
    await replayFor(slug, now)
  ]);
}

describe('samples', () => {
  it('show until the first real piece, and always look recent', async () => {
    for (const now of [Date.UTC(2026, 11, 26), Date.UTC(2027, 1, 28), Date.UTC(2028, 6, 4, 9)]) {
      const { stops, sample } = await allStops(now);
      expect(sample).toBe(true);
      expect(stops).toHaveLength(22);
      expect(now - stops[0]!.at).toBeLessThan(45 * 86_400_000);
      expect(stops.at(-1)!.at).toBeGreaterThan(now - 2 * 366 * 86_400_000);
      expect(stops.every((stop, i) => i === 0 || stop.at <= stops[i - 1]!.at)).toBe(true);
    }
  });

  it('are finished pieces of 250 to 900 words, about 12 with a photo', async () => {
    const { stops } = await allStops();
    for (const stop of stops) {
      expect(stop.words, stop.slug).toBeGreaterThanOrEqual(250);
      expect(stop.words, stop.slug).toBeLessThanOrEqual(900);
      if (stop.photo) expect(stop.photo.alt.length, stop.slug).toBeGreaterThan(20);
    }
    const photos = stops.flatMap((stop) => stop.photo?.id ?? []);
    expect(photos.length).toBeGreaterThanOrEqual(11);
    expect(new Set(photos).size).toBe(photos.length);
  });
});

describe('a scheduled piece', () => {
  let slug: string;
  let photoId: string;
  beforeAll(async () => {
    write = writerFor(await signInOwner());
    await add('Open stop', 'Everyone can read this.', null);
    const photo = await write.addPhoto({
      alt: 'A test',
      width: 10,
      height: 10,
      files: [{ width: 10, blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' }) }]
    });
    photoId = photo.id;
    const piece = await add(
      `The ${SECRET}`,
      `A ${SECRET} went over.\n\n![A test](photo:${photo.id})`,
      at
    );
    slug = piece.slug;
    expect(slug).toBe(`the-${SECRET}`);
  });

  it('is nowhere until its time', async () => {
    for (const now of [Date.now(), at - 1]) {
      expect(await everywhere(slug, now)).not.toContain(SECRET);
      expect(await piecePage(slug, now)).toBeNull();
      expect(await previewCard(slug, now)).toBeNull();
      expect(await photoIsOpen(photoId, null, now)).toBe(false);
    }
    expect(
      await writeBack(visitor('9.9.9.9'), { slug, name: 'A', body: 'Hello' })
    ).toMatchObject({ ok: false });
  });

  it('is everywhere from its time on, first on the line', async () => {
    expect((await allStops(at)).stops[0]!.slug).toBe(slug);
    expect((await piecePage(slug, at))!.html).toContain(SECRET);
    for (const page of [
      await rssPage(at),
      JSON.stringify(await jsonPage(at)),
      await sitemapPage(at),
      JSON.stringify(await searchPage(SECRET, at))
    ])
      expect(page).toContain(SECRET);
    expect(await previewCard(slug, at)).toMatchObject({ title: `The ${SECRET}` });
    expect(await photoIsOpen(photoId, null, at)).toBe(true);
  });

  it('hides the samples once a real piece is out', async () => {
    const { sample, stops } = await allStops();
    expect(sample).toBe(false);
    expect(stops.map((stop) => stop.title)).toEqual(['Open stop']);
  });
});

describe('feeds', () => {
  const nasty = 'Cats & <dogs> ]]> "quoted" \u0007 end';
  let rss: string;
  beforeAll(async () => {
    await add(nasty, `${nasty}\n\nA note.[^1]\n\n[^1]: See [home](/line).`, null);
    rss = await rssPage();
  });

  it('are valid XML with everything RSS 2.0 asks for', async () => {
    expect(XMLValidator.validate(rss)).toBe(true);
    expect(XMLValidator.validate(await sitemapPage())).toBe(true);
    const { rss: root } = new XMLParser({ ignoreAttributes: false }).parse(rss) as {
      rss: {
        '@_version': string;
        channel: {
          title: string;
          link: string;
          description: string;
          'atom:link': { '@_href': string };
          item: Record<string, unknown>[];
        };
      };
    };
    expect(root['@_version']).toBe('2.0');
    expect(root.channel.title && root.channel.link && root.channel.description).toBeTruthy();
    expect(root.channel['atom:link']['@_href']).toBe('http://localhost/feed.xml');
    expect(root.channel.item).toHaveLength(2);
    for (const item of root.channel.item) {
      expect(String(item.link)).toMatch(/^http:\/\/localhost\/pieces\//);
      expect(item.guid).toBeTruthy();
      expect(String(item.pubDate)).toMatch(/^\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/);
      expect(item['content:encoded']).toBeTruthy();
    }
    expect(rss).not.toContain('\u0007');
    expect(rss).toContain('href="http://localhost/line"');
  });

  it('are valid JSON Feed 1.1', async () => {
    const feed = JSON.parse(JSON.stringify(await jsonPage())) as Awaited<ReturnType<typeof jsonPage>>;
    expect(feed.version).toBe('https://jsonfeed.org/version/1.1');
    expect(feed.title).toBeTruthy();
    expect(feed.items).toHaveLength(2);
    for (const item of feed.items) {
      expect(typeof item.id).toBe('string');
      expect(item.content_html.length).toBeGreaterThan(10);
      expect(new Date(item.date_published).toISOString()).toBe(item.date_published);
    }
    expect(new Set(feed.items.map((item) => item.id)).size).toBe(2);
  });
});
