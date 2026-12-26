import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { config } from '~/config';
import { openZip, readFiles, resolvePath, withPhotoIds, writeArchive } from '~/lib/archive';
import { csvCell } from '~/lib/csv';
import { diffWords } from '~/lib/diff';
import { emailCopy } from '~/lib/emailcopy';
import { readFrontmatter, slugify, writeFrontmatter } from '~/lib/frontmatter';
import { measure, plainText, renderMarkdown } from '~/lib/markdown';
import { chooseRide, rideSeconds } from '~/lib/ride';
import { dayKey, fromLocalStamp, fromZoned, localStamp, seasonOf, zoned } from '~/lib/time';
import { samplePieces } from '~/server/samples';
import { importable } from './helpers';

/** A small seeded random, so a failure can be run again. */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

describe('I have 6 minutes', () => {
  it('never goes over, never repeats, and never picks a piece already read', () => {
    const random = seeded(11);
    for (let round = 0; round < 1500; round++) {
      const pieces = Array.from({ length: Math.floor(random() * 80) }, (_, i) => ({
        slug: `p${i}`,
        seconds: Math.floor(random() * 420),
        topicId: `t${i % 4}`
      }));
      const minutes = random() * 15;
      const read = new Set(pieces.filter(() => random() < 0.3).map((p) => p.slug));
      const ride = chooseRide(pieces, minutes, read, random);
      expect(rideSeconds(ride)).toBeLessThanOrEqual(minutes * 60);
      expect(ride.length).toBeLessThanOrEqual(3);
      expect(new Set(ride.map((p) => p.slug)).size).toBe(ride.length);
      expect(ride.some((p) => read.has(p.slug))).toBe(false);
      const fits = pieces.some((p) => p.seconds > 0 && p.seconds <= Math.floor(minutes * 60) && !read.has(p.slug));
      expect(ride.length > 0).toBe(fits);
    }
  });

  it('fits exactly, and says no to nothing, zero, and nonsense', () => {
    const pieces = [{ slug: 'a', seconds: 120, topicId: 'x' }];
    expect(chooseRide(pieces, 2, new Set())).toHaveLength(1);
    expect(chooseRide(pieces, 1.99, new Set())).toHaveLength(0);
    for (const minutes of [0, -5, NaN]) expect(chooseRide(pieces, minutes, new Set())).toEqual([]);
  });

  it('fills most of 6 minutes from the samples', () => {
    const ride = chooseRide(samplePieces(Date.now()), 6, new Set(), seeded(3));
    expect(rideSeconds(ride)).toBeGreaterThan(240);
  });
});

describe('Markdown', () => {
  it('removes scripts and every way to run one', () => {
    const attacks = [
      '<script>alert(1)</script>',
      '<SCRIPT SRC=//evil.example></SCRIPT>',
      '<script>alert(1)',
      '<img src=x onerror=alert(1)>',
      '<svg><script>alert(1)</script></svg>',
      '<iframe src="javascript:alert(1)"></iframe>',
      '<style>body{display:none}</style>',
      '<a href="javascript:alert(1)">x</a>',
      '[x](javascript:alert(1))',
      '[x](JaVaScRiPt:alert(1))',
      '[x](data:text/html;base64,PHNjcmlwdD4=)',
      '[x](vbscript:x)',
      '![x](javascript:alert(1))',
      '![x](photo:1" onerror="alert(1))',
      'a[^1]\n\n[^1]: <script>alert(1)</script><b onclick=alert(1)>n</b>',
      '> <img src=x onerror=alert(1)>',
      '# <script>alert(1)</script>',
      '<!-- <script>alert(1)</script> -->',
      '[a]: javascript:alert(1)\n\n[x][a]',
      '<scr<script></script>ipt>alert(1)</script>'
    ];
    for (const mode of ['page', 'feed', 'email'] as const)
      for (const source of attacks) {
        const html = renderMarkdown(source, { mode });
        // Whatever is left as text is escaped, so only real tags matter.
        const tags = html.match(/<[^>]+>/g) ?? [];
        for (const tag of tags) {
          expect(tag, source).toMatch(/^<\/?(p|a|b|br|blockquote|h2|h3|hr|ol|ul|li|em|strong|s|sup|span|button|code|pre|figure|figcaption|img)[\s>]/);
          expect(tag, source).not.toMatch(/\son\w+\s*=|javascript:|vbscript:|data:/i);
        }
      }
  });

  it('keeps the words around a removed tag', () => {
    expect(renderMarkdown('It <b>rained</b> hard')).toBe('<p>It rained hard</p>\n');
    expect(renderMarkdown('5 < 6 & 7 > 6')).toBe('<p>5 &lt; 6 &amp; 7 &gt; 6</p>\n');
  });

  it('draws headings, quotes, lists, pull lines, notes, and photos', () => {
    const html = renderMarkdown(
      '# One\n\n### Two\n\n> quoted\n\n>> Big line.\n\n- a\n- b\n\nText[^n].\n\n![A dog](photo:abc "On a bus")\n\n[^n]: The *note*.',
      { photo: (s) => (s === 'photo:abc' ? { width: 1600, height: 900, sizes: [{ width: 800, url: '/x/800' }, { width: 1600, url: '/x/1600' }] } : null) }
    );
    expect(html).toContain('<h2>One</h2>');
    expect(html).toContain('<h3>Two</h3>');
    expect(html).toContain('<blockquote><p>quoted</p>');
    expect(html).toContain('<p class="pull">Big line.</p>');
    expect(html).toContain('<b>1</b> The <em>note</em>.');
    expect(html).toContain('srcset="/x/800 800w, /x/1600 1600w"');
    expect(html).toContain('alt="A dog"');
    expect(html).toContain('<figcaption>On a bus</figcaption>');
  });

  it('leaves out photos it doesn’t know, so nothing loads from other sites', () => {
    expect(renderMarkdown('![x](https://tracker.example/a.png)')).not.toContain('img');
  });

  it('prints curly quotes', () => {
    expect(renderMarkdown('"It\'s in a jar," she said.')).toBe('<p>“It’s in a jar,” she said.</p>\n');
  });

  it('measures words and photos', () => {
    const words = Array(230).fill('word').join(' ');
    expect(measure(words)).toEqual({ words: 230, seconds: 60 });
    expect(measure(words, true).seconds).toBe(60 + config.reading.secondsPerPhoto);
    expect(measure('').words).toBe(0);
    expect(plainText('1 **bold** [link](/x) end[^1]\n\n[^1]: Note')).toBe('1 bold link end [1]\n\n[1] Note');
  });
});

describe('differences', () => {
  it('put both texts back together', () => {
    const random = seeded(5);
    const words = 'the man had a cake on a hat .'.split(' ');
    const text = () => Array.from({ length: Math.floor(random() * 30) }, () => words[Math.floor(random() * words.length)]).join(' ');
    for (let i = 0; i < 200; i++) {
      const [a, b] = [text(), text()];
      const parts = diffWords(a, b);
      expect(parts.filter((p) => p.type !== 'add').map((p) => p.text).join('')).toBe(a);
      expect(parts.filter((p) => p.type !== 'cut').map((p) => p.text).join('')).toBe(b);
    }
  });
});

describe('import and export', () => {
  const zip = zipSync({
    'pieces/first.md': strToU8('---\ntitle: First\ndate: 2025-03-04T05:06\nstatus: published\nphoto: ../photos/a.webp\nalt: A street\n---\n\nHi ![Dog](../photos/b.jpg "A dog").'),
    'pieces/bare.md': strToU8('# From a heading\n\nBody.'),
    'photos/a.webp': new Uint8Array([1]),
    'photos/b.jpg': new Uint8Array([2]),
    '__MACOSX/pieces/._first.md': new Uint8Array([0, 1]),
    'run.exe': new Uint8Array([9])
  });

  it('reads pieces and finds their photos', () => {
    const { pieces, problems } = readFiles(openZip(zip));
    expect(problems).toEqual([]);
    expect(pieces).toHaveLength(2);
    expect(pieces.find((p) => p.title === 'First')).toMatchObject({
      status: 'live',
      publishedAt: fromLocalStamp('2025-03-04T05:06'),
      leadPhoto: 'photos/a.webp',
      photos: [{ path: 'photos/b.jpg', alt: 'Dog' }]
    });
    expect(pieces.find((p) => p.title === 'From a heading')).toMatchObject({ status: 'draft', body: 'Body.' });
  });

  it('says so plainly when a zip is broken', () => {
    const cutShort = zip.slice(0, zip.length / 2);
    const scrambled = zip.slice();
    scrambled.fill(255, zip.length - 60);
    for (const bad of [cutShort, scrambled, strToU8('not a zip'), new Uint8Array()])
      expect(() => openZip(bad)).toThrow('can’t be opened');
  });

  it('refuses a zip that unpacks too big', () => {
    const limit = config.limits.importMegabytes;
    config.limits.importMegabytes = 1;
    const bomb = zipSync({ 'a.md': new Uint8Array(3 * 1024 * 1024) });
    expect(() => openZip(bomb)).toThrow('too big');
    config.limits.importMegabytes = limit;
  });

  it('skips a bad file and keeps the good ones', () => {
    const { pieces, problems } = readFiles([
      { path: 'good.md', bytes: strToU8('Fine.') },
      { path: 'image.md', bytes: new Uint8Array([0xff, 0xfe, 0x00, 0xd8]) },
      { path: 'empty.md', bytes: strToU8('') },
      { path: 'lost.md', bytes: strToU8('![x](gone.jpg)') }
    ]);
    expect(pieces.map((p) => p.title)).toEqual(['good', 'lost']);
    expect(problems).toHaveLength(3);
  });

  it('gives back what it was given', () => {
    const at = fromLocalStamp('2025-12-01T23:59')!;
    const piece = importable({
      title: 'A: "tricky" #title',
      slug: 'tricky',
      body: 'One.\n\n![Dog](photo:abc "It\'s a dog")\n\nTwo.[^1]\n\n[^1]: Three.',
      photoId: 'abc',
      status: 'live',
      publishedAt: at,
      summary: 'Line 1',
      showReplay: true
    });
    const files = openZip(writeArchive([piece], [{ id: 'abc', alt: 'A dog', bytes: new Uint8Array([7]), type: 'image/webp' }]));
    const { pieces: [back], problems } = readFiles(files);
    expect(problems).toEqual([]);
    expect(back).toMatchObject({ title: piece.title, slug: 'tricky', summary: 'Line 1', status: 'live', publishedAt: at, showReplay: true, leadPhoto: 'photos/abc.webp', leadAlt: 'A dog' });
    expect(withPhotoIds(back!.body, new Map([['../photos/abc.webp', 'abc']]))).toBe(piece.body);
  });

  it('handles paths, front matter, addresses, and spreadsheets', () => {
    expect(resolvePath('a/b.md', '../c/d%20e.jpg')).toBe('c/d e.jpg');
    expect(resolvePath('a.md', '../../../x.jpg')).toBe('x.jpg');
    expect(readFrontmatter(writeFrontmatter({ a: 'x: y', b: '"q"' }, 'Body')).data).toEqual({ a: 'x: y', b: '"q"' });
    expect(slugify('Dale’s Key — Été!')).toBe('dales-key-ete');
    expect(slugify('???')).toBe('untitled');
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
  });
});

describe('time', () => {
  it('goes to the time zone and back, across clock changes', () => {
    for (let day = 0; day < 800; day++) {
      const ms = Date.UTC(2025, 0, 1, 15, 30) + day * 86_400_000;
      expect(fromZoned(zoned(ms))).toBe(ms);
      expect(fromLocalStamp(localStamp(ms))).toBe(ms);
    }
    expect(dayKey(Date.UTC(2026, 11, 26, 3))).toBe('2026-12-25');
    expect(fromLocalStamp('2026-99-01')).toBeNull();
  });
  it('keeps a winter together', () => {
    expect(seasonOf(Date.UTC(2025, 11, 20)).key).toBe(seasonOf(Date.UTC(2026, 1, 20)).key);
  });
});

describe('copy for an email tool', () => {
  it('is self-contained, absolute, and has both formats', () => {
    const piece = samplePieces(Date.now()).find((p) => p.slug === 'the-window-writes-back')!;
    const { html, text } = emailCopy({ ...piece, photos: [] }, 'https://example.com');
    expect(html).toContain('https://example.com/photos/fogged-window-1200.webp');
    expect(html).not.toMatch(/<(script|link|style)|class=|(?:src|href)="\//);
    expect(text).toContain('[1] It’s the oil');
    expect(text).not.toMatch(/<\w|\*\w/);
  });
});
