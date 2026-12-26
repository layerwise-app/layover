import { config, topicById } from '~/config';
import { escapeHtml, renderMarkdown } from '~/lib/markdown';
import type { Photo } from '~/lib/types';

type FeedPiece = {
  slug: string;
  title: string;
  summary: string;
  topicId: string;
  at: number;
  body: string;
  photo: Photo | null;
  photos: Photo[];
};

/** Characters XML 1.0 doesn't allow, which can arrive with pasted text. */
const xmlSafe = (value: string) =>
  // eslint-disable-next-line no-control-regex
  value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
export const xml = (value: string) =>
  escapeHtml(xmlSafe(value)).replaceAll('&#39;', '&apos;');

export const lookupIn =
  (photos: Photo[]) =>
  (source: string): Photo | null =>
    photos.find((photo) => `photo:${photo.id}` === source) ?? null;

function fullText(piece: FeedPiece, origin: string): string {
  const lead = piece.photo;
  const image = lead
    ? `<p><img src="${escapeHtml(origin + (lead.sizes.find((s) => s.width >= 1200) ?? lead.sizes.at(-1)!).url)}" alt="${escapeHtml(lead.alt)}"></p>`
    : '';
  return xmlSafe(
    image +
      renderMarkdown(piece.body, {
        mode: 'feed',
        origin,
        photo: lookupIn(piece.photos)
      })
  );
}

const FEED_LENGTH = 50;

export function rssFeed(pieces: FeedPiece[], origin: string): string {
  const items = pieces.slice(0, FEED_LENGTH).map((piece) => {
    const url = `${origin}/pieces/${piece.slug}`;
    return `    <item>
      <title>${xml(piece.title)}</title>
      <link>${xml(url)}</link>
      <guid isPermaLink="true">${xml(url)}</guid>
      <pubDate>${new Date(piece.at).toUTCString()}</pubDate>
      <dc:creator>${xml(config.writer.name)}</dc:creator>
      <category>${xml(topicById(piece.topicId).name)}</category>
      <description>${xml(piece.summary)}</description>
      <content:encoded><![CDATA[${fullText(piece, origin).replaceAll(']]>', ']]]]><![CDATA[>')}]]></content:encoded>
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${xml(config.name)}</title>
    <link>${xml(origin)}/</link>
    <atom:link href="${xml(origin)}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>${xml(config.description)}</description>
    <language>en-US</language>
${pieces[0] ? `    <lastBuildDate>${new Date(pieces[0].at).toUTCString()}</lastBuildDate>\n` : ''}${items.join('\n')}
  </channel>
</rss>
`;
}

export function jsonFeed(pieces: FeedPiece[], origin: string) {
  return {
    version: 'https://jsonfeed.org/version/1.1',
    title: config.name,
    home_page_url: `${origin}/`,
    feed_url: `${origin}/feed.json`,
    description: config.description,
    language: 'en-US',
    icon: `${origin}/android-chrome-512x512.png`,
    authors: [{ name: config.writer.name }],
    items: pieces.slice(0, FEED_LENGTH).map((piece) => ({
      id: `${origin}/pieces/${piece.slug}`,
      url: `${origin}/pieces/${piece.slug}`,
      title: piece.title,
      summary: piece.summary,
      content_html: fullText(piece, origin),
      ...(piece.photo
        ? { image: origin + piece.photo.sizes.at(-1)!.url }
        : {}),
      date_published: new Date(piece.at).toISOString(),
      tags: [topicById(piece.topicId).name]
    }))
  };
}

export function sitemap(urls: { url: string; at?: number }[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(({ url, at }) => `  <url><loc>${xml(url)}</loc>${at ? `<lastmod>${new Date(at).toISOString()}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
}
