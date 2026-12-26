import { config } from '~/config';
import { curly, escapeHtml, plainText, renderMarkdown } from '~/lib/markdown';
import { formatDate } from '~/lib/time';
import type { Photo } from '~/lib/types';

/**
 * A piece as clean HTML and plain text, for the writer to paste into the email
 * tool they use. This site never sends it.
 */
export function emailCopy(
  piece: {
    title: string;
    stop: string;
    body: string;
    slug: string;
    at: number;
    photo: Photo | null;
    photos: Photo[];
  },
  origin: string
): { html: string; text: string } {
  const c = config.colors.day;
  const title = curly(piece.title);
  const url = `${origin}/pieces/${piece.slug}`;
  const sans = 'Arial, Helvetica, sans-serif';
  const line = [formatDate(piece.at), piece.stop].filter(Boolean).join(', ');
  const largest = (photo: Photo) =>
    photo.sizes.find((s) => s.width >= 1200) ?? photo.sizes.at(-1)!;
  const lead = piece.photo
    ? `<img src="${escapeHtml(origin + largest(piece.photo).url)}" width="600" alt="${escapeHtml(piece.photo.alt)}" style="display:block;width:100%;height:auto;border:0;margin:0 0 28px">`
    : '';
  const body = renderMarkdown(piece.body, {
    mode: 'email',
    origin,
    photo: (source) =>
      piece.photos.find((photo) => `photo:${photo.id}` === source) ?? null
  });
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#ffffff">
<div style="max-width:600px;margin:0 auto;padding:28px 20px;color:${c.ink};font-family:Georgia,'Times New Roman',serif;font-size:19px;line-height:1.6">
<p style="margin:0 0 12px;font-family:${sans};font-size:14px;line-height:1.4;color:${c.quiet}">${escapeHtml(line)}</p>
<h1 style="margin:0 0 24px;padding:0 0 20px;border-bottom:10px solid ${c.line};font-family:${sans};font-size:36px;line-height:1.05;letter-spacing:-1px">${escapeHtml(title)}</h1>
${lead}${body}<p style="margin:36px 0 0;padding:14px 0 0;border-top:1px solid ${c.ink};font-family:${sans};font-size:15px;line-height:1.5"><a href="${escapeHtml(url)}" style="color:${c.ink}">Read it on ${escapeHtml(config.name)}</a></p>
</div>
</body></html>
`;
  const text = `${title}\n${line}\n\n${plainText(piece.body)}\n\nRead it on ${config.name}: ${url}\n`;
  return { html, text };
}
