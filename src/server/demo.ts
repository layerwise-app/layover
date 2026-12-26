import { curly, curlyMarkdown } from '~/lib/markdown';
import type { ExportPiece } from '~/lib/types';
import { sampleDrafts, samplePieces } from '~/server/samples';

/**
 * What the demo of the room starts with: the 2 drafts, the scheduled piece, and
 * the newest finished ones. It is all sample text, so anyone may have it.
 */
export function demoPieces(now = Date.now()): (ExportPiece & {
  sample: { url: string; width: number; height: number; alt: string } | null;
})[] {
  const shape = (
    piece: ReturnType<typeof samplePieces>[number],
    status: 'draft' | 'live'
  ) => {
    const size = piece.photo?.sizes.find((s) => s.width >= 1200) ?? piece.photo?.sizes.at(-1);
    return {
      title: curly(piece.title),
      stop: piece.stop,
      summary: curly(piece.summary),
      body: curlyMarkdown(piece.body),
      slug: piece.slug,
      topicId: piece.topicId,
      photoId: null,
      showReplay: piece.replay,
      status,
      publishedAt: status === 'live' ? piece.at : null,
      sample: piece.photo && size
        ? { url: size.url, width: piece.photo.width, height: piece.photo.height, alt: piece.photo.alt }
        : null
    };
  };
  return [
    ...sampleDrafts(now).map((piece) => shape(piece, piece.scheduled ? 'live' : 'draft')),
    ...samplePieces(now).slice(0, 8).map((piece) => shape(piece, 'live'))
  ];
}
