import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '~/lib/markdown';
import { fromMarkdown, looksLikeMarkdown, toMarkdown } from '~/room/schema';
import { sampleDrafts, samplePieces } from '~/server/samples';

const round = (source: string) => toMarkdown(fromMarkdown(source));
const known = { photo: () => ({ width: 10, height: 10, sizes: [{ width: 10, url: '/x' }] }) };

describe('the editor', () => {
  it('gives back every sample exactly as it reads on the page', () => {
    for (const piece of [...samplePieces(Date.now()), ...sampleDrafts(Date.now())]) {
      const once = round(piece.body);
      expect(renderMarkdown(once), piece.slug).toBe(renderMarkdown(piece.body));
      expect(round(once), piece.slug).toBe(once);
    }
  });

  it('keeps every kind of part', () => {
    const source = `## A heading

Some *slanted* and **heavy** and ~~gone~~ words, [a link](https://example.com/a_b), and a note.[^1]

>> A pull line with *stress*.

> A quote.
>
> In 2 parts.

- a
- b
  - deeper

3. three
4. four

![A dog](photo:abc "It's a \\"good\\" dog")

---

First line\\
second line[^2]

[^1]: With *marks* in it.
[^2]: Second.`;
    const back = round(source);
    expect(renderMarkdown(back, known)).toBe(renderMarkdown(source, known));
    expect(renderMarkdown(back, known)).toContain('good');
  });

  it('keeps odd characters as typed', () => {
    for (const text of ['5 < 6', 'a <b>c</b>'.replaceAll('<', '\\<'), '1\\. not a list', '\\* star', 'under_score_d', '\\[^1] not a note', '# \\#1', 'C:\\\\path'])
      expect(renderMarkdown(round(text)), text).toBe(renderMarkdown(text));
  });

  it('opens an empty piece on 1 empty line', () => {
    expect(round('')).toBe('');
    expect(fromMarkdown('').childCount).toBe(1);
  });

  it('knows Markdown from plain text', () => {
    expect(looksLikeMarkdown('## Hi\n\nThere')).toBe(true);
    expect(looksLikeMarkdown('see [this](https://x.com)')).toBe(true);
    expect(looksLikeMarkdown('It was 5 - maybe 6 - of us.')).toBe(false);
  });
});
