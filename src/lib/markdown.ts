import MarkdownItClass from 'markdown-it';
import type { MarkdownIt, StateInline, Token } from 'markdown-it';
import { config } from '~/config';

/**
 * Pieces are stored as Markdown with 3 additions: footnotes (`[^1]`), photos
 * (`![alt](photo:ID "caption")` alone on a line), and a pull line (`>> text`).
 * HTML in the source is never passed through: scripts and styles are removed
 * whole, and any other tag is dropped while its text stays.
 */

export type PhotoSource = {
  width: number;
  height: number;
  sizes: { width: number; url: string }[];
};
export type PhotoLookup = (source: string) => PhotoSource | null;

type Notes = Record<string, string>;

const HIDDEN_HTML =
  /<(script|style|iframe|object|embed|noscript|template|svg|math)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<!--[\s\S]*?(?:-->|$)/gi;

/** Runs `change` on the parts of the text that are not inside code. */
function outsideCode(source: string, change: (text: string) => string): string {
  return source
    .split(/(^```[\s\S]*?^```[^\S\n]*$|`[^`\n]+`)/m)
    .map((part, index) => (index % 2 ? part : change(part)))
    .join('');
}

export function cleanMarkdown(source: string): string {
  return outsideCode(
    source.replace(/\r\n?/g, '\n').replaceAll('\0', ''),
    (text) => text.replace(HIDDEN_HTML, '')
  );
}

/** Takes the footnote texts out of the source. */
export function splitNotes(source: string): { text: string; notes: Notes } {
  const notes: Notes = Object.create(null) as Notes;
  const lines: string[] = [];
  let open: string | null = null;
  for (const line of cleanMarkdown(source).split('\n')) {
    const start = /^\[\^([\w-]{1,40})\]:[^\S\n]*(.*)$/.exec(line);
    if (start) {
      open = start[1]!;
      notes[open] = start[2]!;
    } else if (open && /^(?: {2,}|\t)\S/.test(line)) {
      notes[open] += ` ${line.trim()}`;
    } else {
      open = null;
      lines.push(line);
    }
  }
  return { text: lines.join('\n'), notes };
}

function footnoteRule(state: StateInline, silent: boolean): boolean {
  const match = /^\[\^([\w-]{1,40})\]/.exec(state.src.slice(state.pos));
  if (!match) return false;
  const notes = (state.env as { notes?: Notes }).notes ?? {};
  const text = notes[match[1]!];
  if (text === undefined) return false;
  if (!silent) {
    const token = state.push('footnote', '', 0);
    token.meta = { text };
  }
  state.pos += match[0].length;
  return true;
}

/** Whether a paragraph is nothing but 1 photo. */
const only = (tokens: Token[]) =>
  tokens.length === 1 && tokens[0]!.type === 'image';

/** Drops tags, and turns a photo in the middle of a sentence into its words. */
function wordsOnly(tokens: Token[], keepPhoto: boolean): Token[] {
  if (keepPhoto) return tokens;
  for (const token of tokens)
    if (token.type === 'image') {
      token.type = 'text';
      token.children = null;
    }
  return tokens.filter((token) => token.type !== 'html_inline');
}

/** `curly` turns straight quotes into printed ones; the editor leaves them. */
export function createMarkdown(curly = false): MarkdownIt {
  const md = new MarkdownItClass({
    html: true,
    linkify: false,
    typographer: curly
  });
  md.disable(['table', 'html_block', 'replacements']);
  md.inline.ruler.before('link', 'footnote', footnoteRule);
  md.core.ruler.push('layover', (state) => {
    const out: Token[] = [];
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (token.type === 'inline')
        token.children = wordsOnly(token.children!, only(token.children!));
      // The title is the page's only h1, so headings start at h2.
      if (token.type === 'heading_open' || token.type === 'heading_close')
        token.tag = Number(token.tag.slice(1)) <= 2 ? 'h2' : 'h3';

      const inline = tokens[i + 1];
      if (
        token.type === 'paragraph_open' &&
        inline?.type === 'inline' &&
        only(inline.children!)
      ) {
        const image = inline.children![0]!;
        const figure = new state.Token('photo', 'figure', 0);
        figure.block = true;
        figure.meta = {
          src: String(image.attrGet('src') ?? ''),
          alt: image.content,
          caption: String(image.attrGet('title') ?? '')
        };
        out.push(figure);
        i += 2;
        continue;
      }

      // `>> text`: a quote holding only another quote with 1 paragraph.
      if (
        token.type === 'blockquote_open' &&
        tokens[i + 1]?.type === 'blockquote_open' &&
        tokens[i + 2]?.type === 'paragraph_open' &&
        tokens[i + 5]?.type === 'blockquote_close' &&
        tokens[i + 6]?.type === 'blockquote_close'
      ) {
        const text = tokens[i + 3]!;
        text.children = wordsOnly(text.children!, false);
        const pullOpen = new state.Token('pull_open', 'p', 1);
        pullOpen.block = true;
        const pullClose = new state.Token('pull_close', 'p', -1);
        pullClose.block = true;
        out.push(pullOpen, text, pullClose);
        i += 6;
        continue;
      }
      out.push(token);
    }
    state.tokens = out;
  });
  return md;
}

/** Turns typed quote marks in a title or a summary into printed ones. */
export const curly = (text: string): string =>
  text
    .replace(/(^|[\s([–—-])"/g, '$1“')
    .replaceAll('"', '”')
    .replace(/(^|[\s([–—“-])'(?!\d\d)/g, '$1‘')
    .replaceAll("'", '’');

/** The same for a whole piece. Addresses and code keep their plain marks. */
export function curlyMarkdown(body: string): string {
  const kept: string[] = [];
  const text = body.replace(/\]\([^)]*\)|`[^`]*`/g, (match) => {
    kept.push(match);
    return '\uE000';
  });
  return curly(text).replace(/\uE000/g, () => kept.shift()!);
}

export const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export type RenderOptions = {
  photo?: PhotoLookup;
  /** `page` puts notes beside the text; `feed` and `email` list them after it. */
  mode?: 'page' | 'feed' | 'email';
  /** Makes site links absolute, for feeds and email. */
  origin?: string;
  /** Keeps note ids apart when 2 pieces share a page. */
  prefix?: string;
};

const EMAIL_STYLE: Record<string, string> = {
  p: 'margin:0 0 20px',
  h2: `margin:36px 0 12px;font-family:Arial,sans-serif;font-size:24px;line-height:1.2;color:${config.colors.day.ink}`,
  h3: `margin:28px 0 10px;font-family:Arial,sans-serif;font-size:19px;line-height:1.3;color:${config.colors.day.ink}`,
  blockquote: `margin:0 0 20px;padding:0 0 0 18px;border-left:2px solid ${config.colors.day.ink}`,
  ul: 'margin:0 0 20px;padding:0 0 0 24px',
  ol: 'margin:0 0 20px;padding:0 0 0 24px',
  li: 'margin:0 0 8px',
  hr: `margin:32px 0;border:0;border-top:1px solid ${config.colors.day.ink}`,
  a: `color:${config.colors.day.ink}`,
  pull: `margin:32px 0;padding:14px 0;border-top:6px solid ${config.colors.day.line};font-family:Arial,sans-serif;font-weight:bold;font-size:26px;line-height:1.15`,
  img: 'display:block;width:100%;height:auto;border:0',
  caption: `margin:8px 0 24px;font-family:Arial,sans-serif;font-size:14px;line-height:1.4;color:${config.colors.day.quiet}`
};

const parser = createMarkdown(true);

export function renderMarkdown(
  source: string,
  { photo, mode = 'page', origin = '', prefix = 'note' }: RenderOptions = {}
): string {
  const { text, notes } = splitNotes(source);
  const env = { notes };
  const tokens = parser.parse(text, env);
  const collected: string[] = [];
  const email = mode === 'email';
  const style = (key: string) =>
    email && EMAIL_STYLE[key] ? ` style="${EMAIL_STYLE[key]}"` : '';
  const absolute = (url: string) =>
    origin && url.startsWith('/') && !url.startsWith('//') ? origin + url : url;

  const inline = (list: Token[]): string => {
    let html = '';
    for (const token of list) {
      switch (token.type) {
        case 'text':
          html += escapeHtml(token.content);
          break;
        case 'softbreak':
          html += '\n';
          break;
        case 'hardbreak':
          html += '<br>';
          break;
        case 'code_inline':
          html += `<code>${escapeHtml(token.content)}</code>`;
          break;
        case 'link_open': {
          const href = absolute(String(token.attrGet('href') ?? ''));
          const away = /^https?:/i.test(href) && !(origin && href.startsWith(origin));
          html += `<a href="${escapeHtml(href)}"${away && mode === 'page' ? ' rel="noopener"' : ''}${style('a')}>`;
          break;
        }
        case 'footnote': {
          const note = inline(
            (parser.parseInline(
              (token.meta as { text: string }).text,
              {}
            )[0]?.children ?? []).filter((t: Token) => t.type !== 'html_inline')
          );
          collected.push(note);
          const n = collected.length;
          html +=
            mode === 'page'
              ? `<span class="fn"><button type="button" class="fn-mark" data-note="${n}" aria-expanded="false" aria-controls="${prefix}-${n}" aria-label="Footnote ${n}">${n}</button><span class="fn-note" id="${prefix}-${n}" role="note"><b>${n}</b> ${note}</span></span>`
              : `<sup>${n}</sup>`;
          break;
        }
        default:
          if (token.nesting && /^(strong|em|s|link)_/.test(token.type))
            html += token.nesting > 0 ? `<${token.tag}>` : `</${token.tag}>`;
      }
    }
    return html;
  };

  let html = '';
  for (const token of tokens) {
    switch (token.type) {
      case 'inline':
        html += inline(token.children ?? []);
        break;
      case 'photo': {
        const { src, alt, caption } = token.meta as {
          src: string;
          alt: string;
          caption: string;
        };
        const found = photo?.(src);
        if (!found) break;
        const largest = found.sizes.at(-1)!;
        const middle = found.sizes.find((s) => s.width >= 1200) ?? largest;
        const cap = caption
          ? email
            ? `<p${style('caption')}>${escapeHtml(caption)}</p>`
            : `<figcaption>${escapeHtml(caption)}</figcaption>`
          : '';
        const set =
          mode === 'page'
            ? ` srcset="${found.sizes.map((s) => `${escapeHtml(s.url)} ${s.width}w`).join(', ')}" sizes="(min-width: 900px) 720px, 100vw" loading="lazy" decoding="async"`
            : '';
        const img = `<img src="${escapeHtml(absolute(middle.url))}"${set} width="${email ? 600 : found.width}"${email ? '' : ` height="${found.height}"`} alt="${escapeHtml(alt)}"${style('img')}>`;
        html += email ? img + cap : `<figure>${img}${cap}</figure>`;
        break;
      }
      case 'pull_open':
        html += email ? `<p${style('pull')}>` : '<p class="pull">';
        break;
      case 'pull_close':
        html += '</p>\n';
        break;
      case 'hr':
        html += `<hr${style('hr')}>\n`;
        break;
      case 'fence':
      case 'code_block':
        html += `<pre><code>${escapeHtml(token.content)}</code></pre>\n`;
        break;
      default:
        if (token.hidden || !token.tag) break;
        html +=
          token.nesting > 0
            ? `<${token.tag}${token.tag === 'ol' && token.attrGet('start') ? ` start="${Number(token.attrGet('start'))}"` : ''}${style(token.tag)}>`
            : `</${token.tag}>\n`;
    }
  }
  if (mode !== 'page' && collected.length) {
    html += `<hr${style('hr')}><ol${style('ol')}>${collected.map((note) => `<li${style('li')}>${note}</li>`).join('')}</ol>`;
  }
  return html;
}

/** The words of a piece, without marks. Footnotes come after the text. */
export function plainText(source: string): string {
  const { text, notes } = splitNotes(source);
  const out: string[] = [];
  const footnotes: string[] = [];
  const walk = (tokens: Token[]): string =>
    tokens
      .map((token) => {
        if (token.type === 'text' || token.type === 'code_inline')
          return token.content;
        if (token.type === 'softbreak') return ' ';
        if (token.type === 'hardbreak') return '\n';
        if (token.type === 'footnote') {
          footnotes.push((token.meta as { text: string }).text);
          return ` [${footnotes.length}]`;
        }
        return '';
      })
      .join('');
  let item = '';
  const orders: (number | null)[] = [];
  for (const token of parser.parse(text, { notes })) {
    if (token.type === 'ordered_list_open')
      orders.push(Number(token.attrGet('start') ?? 1));
    else if (token.type === 'bullet_list_open') orders.push(null);
    else if (token.type.endsWith('_list_close')) orders.pop();
    else if (token.type === 'list_item_open') {
      const n = orders.at(-1);
      if (typeof n === 'number') {
        item = `${n}. `;
        orders[orders.length - 1] = n + 1;
      } else item = '- ';
    } else if (token.type === 'inline') {
      out.push(item + walk(token.children ?? []));
      item = '';
    } else if (token.type === 'fence' || token.type === 'code_block')
      out.push(token.content.trimEnd());
    else if (token.type === 'photo') {
      const { alt } = token.meta as { alt: string };
      if (alt) out.push(`[Photo: ${alt}]`);
    } else if (token.type === 'hr') out.push('* * *');
  }
  const strip = (note: string) =>
    walk(parser.parseInline(note, {})[0]?.children ?? []);
  return [
    ...out,
    ...footnotes.map((note, index) => `[${index + 1}] ${strip(note)}`)
  ].join('\n\n');
}

export function measure(source: string, leadPhoto = false) {
  const text = plainText(source).replace(/\[Photo: [^\]]*\]/g, '');
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}’'.,-]*/gu)?.length ?? 0;
  const photos =
    (source.match(/^!\[[^\]\n]*\]\([^)\n]+\)\s*$/gm)?.length ?? 0) +
    (leadPhoto ? 1 : 0);
  const seconds = Math.ceil(
    (words / config.reading.wordsPerMinute) * 60 +
      photos * config.reading.secondsPerPhoto
  );
  return { words, seconds };
}

/** Which stored photos a piece uses. */
export const photoIds = (source: string): string[] => [
  ...new Set(
    [...source.matchAll(/\]\(photo:([\w-]+)/g)].map((match) => match[1]!)
  )
];
