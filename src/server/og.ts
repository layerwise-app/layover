import { initWasm, Resvg } from '@resvg/resvg-wasm';
import wasm from '@resvg/resvg-wasm/index_bg.wasm';
import font from '~/server/fonts/special-gothic-700.bin';
import advances from '~/server/fonts/special-gothic-700.json';
import { config } from '~/config';
import { escapeHtml } from '~/lib/markdown';

/**
 * Link preview images: 1200 x 630, drawn from the piece's title and stop with
 * the site's own type and colors.
 */

const widths = advances as Record<string, number>;
export const textWidth = (text: string, size: number): number =>
  ([...text].reduce((sum, char) => sum + (widths[char] ?? 620), 0) / 1000) *
  size;

export function wrapText(text: string, size: number, max: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last && textWidth(`${last} ${word}`, size) <= max)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

export function ogSvg(options: {
  title: string;
  /** Up to 3 cells across the bottom, like the date and the stop. */
  cells: string[];
}): string {
  const c = config.colors.day;
  const max = 960;
  let size = 128;
  let lines = wrapText(options.title, size, max);
  while (
    size > 52 &&
    (lines.length > 3 || lines.some((line) => textWidth(line, size) > max))
  ) {
    size -= 6;
    lines = wrapText(options.title, size, max);
  }
  if (lines.length > 4) lines = [...lines.slice(0, 3), `${lines[3]} …`];
  const lead = size * 0.98;
  const top = 128 + size * 0.76;
  const label = (value: string, x: number, y: number, s: number, fill = c.ink) =>
    `<text x="${x}" y="${y}" font-size="${s}" fill="${fill}">${escapeHtml(value)}</text>`;
  const cells = options.cells.filter(Boolean).slice(0, 3);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="Special Gothic" font-weight="700">
<rect width="1200" height="630" fill="${c.frame}"/>
<rect x="20" y="84" width="1160" height="526" fill="${c.paper}"/>
${label(config.name, 40, 58, 40, c.onFrame)}
<text x="1160" y="56" text-anchor="end" font-size="26" fill="${c.frameQuiet}">${escapeHtml(config.writer.name)}</text>
<path d="M92 84V430L152 490H1180" fill="none" stroke="${c.line}" stroke-width="28" stroke-linejoin="round"/>
<circle cx="92" cy="${128 + size * 0.42}" r="25" fill="${c.stop}" stroke="${c.stopRing}" stroke-width="10"/>
${lines.map((line, i) => `<text x="160" y="${top + i * lead}" font-size="${size}" letter-spacing="${-size * 0.015}" fill="${c.ink}">${escapeHtml(line)}</text>`).join('\n')}
${cells.map((cell, i) => label(cell, 160 + i * 345, 568, 30)).join('\n')}
</svg>`;
}

let ready: Promise<void> | undefined;

export async function ogPng(options: {
  title: string;
  cells: string[];
}): Promise<Uint8Array> {
  ready ??= initWasm(wasm as WebAssembly.Module);
  await ready;
  const image = new Resvg(ogSvg(options), {
    font: {
      fontBuffers: [new Uint8Array(font)],
      defaultFontFamily: 'Special Gothic',
      loadSystemFonts: false
    }
  });
  const png = image.render().asPng();
  image.free();
  return png;
}
