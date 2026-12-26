import {
  Extension,
  InputRule,
  Node,
  getSchema,
  mergeAttributes,
  textblockTypeInputRule,
  type Extensions
} from '@tiptap/core';
import {
  MarkdownParser,
  MarkdownSerializer,
  type MarkdownSerializerState
} from 'prosemirror-markdown';
import type { Node as Doc } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import { createMarkdown, splitNotes } from '~/lib/markdown';

/** The parts a piece can have, and the bridge between them and Markdown. */

export const Pull = Node.create({
  name: 'pull',
  group: 'block',
  content: 'inline*',
  defining: true,
  parseHTML: () => [{ tag: 'p.pull', priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => [
    'p',
    mergeAttributes(HTMLAttributes, { class: 'pull' }),
    0
  ],
  addInputRules() {
    return [textblockTypeInputRule({ find: /^\s*>>\s$/, type: this.type })];
  },
  addKeyboardShortcuts() {
    return {
      // Return after a pull line goes back to plain text.
      Enter: () =>
        this.editor.isActive('pull') &&
        this.editor.chain().splitBlock().setNode('paragraph').run()
    };
  }
});

export const Footnote = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ text: { default: '' } }),
  parseHTML: () => [
    {
      tag: 'span[data-footnote]',
      getAttrs: (el) => ({ text: (el as HTMLElement).dataset.footnote ?? '' })
    }
  ],
  renderHTML: ({ node }) => [
    'span',
    { 'data-footnote': String(node.attrs.text), class: 'fn-mark' }
  ],
  addInputRules() {
    return [
      new InputRule({
        // `[^1]` starts an empty note; `[^some words]` starts one with words.
        find: /\[\^([^\]]+)\]$/,
        handler: ({ range, match, chain }) => {
          const text = match[1]!.trim();
          chain()
            .deleteRange(range)
            .insertContentAt(range.from, {
              type: 'footnote',
              attrs: { text: /^\d+$/.test(text) ? '' : text }
            })
            .run();
        }
      })
    ];
  }
});

export const PhotoBlock = Node.create({
  name: 'photo',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    src: { default: '' },
    alt: { default: '' },
    caption: { default: '' }
  }),
  parseHTML: () => [
    {
      tag: 'figure[data-photo]',
      getAttrs: (el) => {
        const { photo, alt, caption } = (el as HTMLElement).dataset;
        return { src: photo ?? '', alt: alt ?? '', caption: caption ?? '' };
      }
    }
  ],
  renderHTML: ({ node }) => [
    'figure',
    {
      'data-photo': String(node.attrs.src),
      'data-alt': String(node.attrs.alt),
      'data-caption': String(node.attrs.caption)
    }
  ]
});

/** `[words](https://…)` typed out becomes a link. */
const TypedLink = Extension.create({
  name: 'typedLink',
  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|[^!\\])\[([^\]^][^\]]*)\]\(((?:https?:\/\/|mailto:|\/)[^\s)]+)\)$/,
        handler: ({ range, match, chain }) => {
          const extra = match[0].startsWith('[') ? 0 : 1;
          chain()
            .insertContentAt(
              { from: range.from + extra, to: range.to },
              {
                type: 'text',
                text: match[1]!,
                marks: [{ type: 'link', attrs: { href: match[2]! } }]
              }
            )
            .unsetMark('link')
            .run();
        }
      })
    ];
  }
});

export const baseExtensions: Extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    underline: false,
    link: {
      openOnClick: false,
      autolink: true,
      protocols: ['http', 'https', 'mailto'],
      HTMLAttributes: { target: null, rel: null, class: null }
    },
    dropcursor: { color: 'var(--line)', width: 4 }
  }),
  Pull,
  Footnote,
  PhotoBlock,
  TypedLink
];

export const schema = getSchema(baseExtensions);

const tokenizer = createMarkdown();
const parser = new MarkdownParser(
  schema,
  tokenizer as unknown as ConstructorParameters<typeof MarkdownParser>[1],
  {
    paragraph: { block: 'paragraph' },
    heading: {
      block: 'heading',
      getAttrs: (token) => ({ level: Number(token.tag.slice(1)) })
    },
    blockquote: { block: 'blockquote' },
    bullet_list: { block: 'bulletList' },
    ordered_list: {
      block: 'orderedList',
      getAttrs: (token) => ({ start: Number(token.attrGet('start') ?? 1) })
    },
    list_item: { block: 'listItem' },
    hr: { node: 'horizontalRule' },
    fence: { block: 'codeBlock', noCloseToken: true },
    code_block: { block: 'codeBlock', noCloseToken: true },
    hardbreak: { node: 'hardBreak' },
    pull: { block: 'pull' },
    photo: {
      node: 'photo',
      getAttrs: (token) =>
        token.meta as { src: string; alt: string; caption: string }
    },
    footnote: {
      node: 'footnote',
      getAttrs: (token) => ({ text: (token.meta as { text: string }).text })
    },
    em: { mark: 'italic' },
    strong: { mark: 'bold' },
    s: { mark: 'strike' },
    code_inline: { mark: 'code', noCloseToken: true },
    link: {
      mark: 'link',
      getAttrs: (token) => ({ href: String(token.attrGet('href') ?? '') })
    }
  }
);

export function fromMarkdown(source: string): Doc {
  const { text, notes } = splitNotes(source);
  const doc = parser.parse(text, { notes });
  // An empty piece still needs a line to type on.
  return doc.childCount ? doc : schema.nodes.doc!.createAndFill()!;
}

type State = MarkdownSerializerState & { notes: string[] };

const quote = (text: string) => text.replaceAll('"', '\\"').replace(/\s+/g, ' ');

const serializer = new MarkdownSerializer(
  {
    paragraph(state, node) {
      state.renderInline(node);
      state.closeBlock(node);
    },
    heading(state, node) {
      state.write(`${'#'.repeat(Number(node.attrs.level))} `);
      state.renderInline(node);
      state.closeBlock(node);
    },
    blockquote(state, node) {
      state.wrapBlock('> ', null, node, () => state.renderContent(node));
    },
    pull(state, node) {
      state.write('>> ');
      state.renderInline(node);
      state.closeBlock(node);
    },
    bulletList(state, node) {
      state.renderList(node, '  ', () => '- ');
    },
    orderedList(state, node) {
      const start = Number(node.attrs.start ?? 1);
      state.renderList(node, '   ', (i) => `${start + i}. `);
    },
    listItem(state, node) {
      state.renderContent(node);
    },
    horizontalRule(state, node) {
      state.write('---');
      state.closeBlock(node);
    },
    codeBlock(state, node) {
      state.write('```\n');
      state.text(node.textContent, false);
      state.ensureNewLine();
      state.write('```');
      state.closeBlock(node);
    },
    hardBreak(state, node, parent, index) {
      for (let i = index + 1; i < parent.childCount; i++)
        if (parent.child(i).type !== node.type) {
          state.write('\\\n');
          return;
        }
    },
    photo(state, node) {
      const { src, alt, caption } = node.attrs as Record<string, string>;
      const words = alt!.replace(/[[\]\n]/g, ' ').trim();
      state.write(
        `![${words}](${src}${caption ? ` "${quote(caption)}"` : ''})`
      );
      state.closeBlock(node);
    },
    footnote(state, node) {
      const { notes } = state as State;
      notes.push(String(node.attrs.text).replace(/\s*\n\s*/g, ' ').trim());
      state.write(`[^${notes.length}]`);
    },
    text(state, node) {
      state.text(node.text ?? '');
    }
  },
  {
    italic: { open: '*', close: '*', mixable: true, expelEnclosingWhitespace: true },
    bold: { open: '**', close: '**', mixable: true, expelEnclosingWhitespace: true },
    strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
    link: {
      open: () => '[',
      close: (_state, mark) => `](${String(mark.attrs.href).replace(/[()\s]/g, encodeURIComponent)})`,
      mixable: false
    },
    code: { open: '`', close: '`', escape: false }
  },
  // Otherwise a typed `<b>` would read as a tag next time.
  { escapeExtraCharacters: /<(?=[a-z/!?])/gi }
);

export function toMarkdown(doc: Doc): string {
  const notes: string[] = [];
  // The serializer hands its options to the state, which is where notes gather.
  const originalFootnote = serializer.nodes.footnote!;
  const text = new MarkdownSerializer(
    {
      ...serializer.nodes,
      footnote(state, node, parent, index) {
        (state as State).notes = notes;
        originalFootnote(state, node, parent, index);
      }
    },
    serializer.marks,
    serializer.options
  )
    .serialize(doc, { tightLists: true })
    .trim();
  return notes.length
    ? `${text}\n\n${notes.map((note, i) => `[^${i + 1}]: ${note}`).join('\n')}`
    : text;
}

/** Pasted plain text that is clearly Markdown is read as Markdown. */
export const looksLikeMarkdown = (text: string): boolean =>
  /^(#{1,3} |>{1,2} |[-*] |\d+\. |\[\^[\w-]+\]:)/m.test(text) ||
  /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\((https?:|\/)[^)\s]+\)/.test(text);

/**
 * Cleans HTML from a document before the editor reads it. The schema already
 * drops colors and fonts; this keeps meaning that word processors put in styles.
 */
export function cleanPastedHtml(html: string): string {
  const page = new DOMParser().parseFromString(html, 'text/html');
  page
    .querySelectorAll('style, script, meta, link, title, img')
    .forEach((el) => el.remove());
  const move = (from: globalThis.Node, to: globalThis.Node) => {
    while (from.firstChild) to.appendChild(from.firstChild);
  };
  const rename = (el: Element, tag: string) => {
    const next = page.createElement(tag);
    move(el, next);
    el.parentNode?.replaceChild(next, el);
  };
  // Google Docs wraps everything in a <b> that isn't bold.
  page.querySelectorAll('b[id^="docs-internal"], b[style*="normal"]').forEach((el) => {
    const inside = page.createDocumentFragment();
    move(el, inside);
    el.parentNode?.replaceChild(inside, el);
  });
  page.querySelectorAll('h1').forEach((el) => rename(el, 'h2'));
  page.querySelectorAll('h4, h5, h6').forEach((el) => rename(el, 'h3'));
  page.querySelectorAll('p[class*="MsoTitle"]').forEach((el) => rename(el, 'h2'));

  // Word writes list items as paragraphs with a bullet or number in front.
  let list: Element | null = null;
  page.querySelectorAll('p').forEach((el) => {
    if (!/MsoListParagraph/i.test(el.className)) {
      list = null;
      return;
    }
    const text = el.textContent ?? '';
    const tag = /^\s*\(?(\d+|[a-z])[.)]\s/i.test(text) ? 'ol' : 'ul';
    if (!list || list.nextElementSibling !== el || list.localName !== tag) {
      list = page.createElement(tag);
      el.parentNode?.insertBefore(list, el);
    }
    const item = page.createElement('li');
    move(el, item);
    const walker = page.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    let left = /^\s*(?:[·•§o▪-]|\(?(?:\d+|[a-z])[.)])\s+/i.exec(text)?.[0].length ?? 0;
    while (left > 0 && walker.nextNode()) {
      const node = walker.currentNode as Text;
      const cut = Math.min(left, node.data.length);
      node.data = node.data.slice(cut);
      left -= cut;
    }
    el.remove();
    list.appendChild(item);
  });

  // Bold and italic kept only as styles become real marks.
  page.querySelectorAll<HTMLElement>('span[style]').forEach((el) => {
    const { fontWeight, fontStyle } = el.style;
    if (fontStyle === 'italic') {
      const em = page.createElement('em');
      move(el, em);
      el.appendChild(em);
    }
    if ((fontWeight === 'bold' || Number(fontWeight) >= 600) && !el.closest('h2, h3')) {
      const strong = page.createElement('strong');
      move(el, strong);
      el.appendChild(strong);
    }
  });
  page.querySelectorAll('[style]').forEach((el) => el.removeAttribute('style'));
  return page.body.innerHTML;
}
