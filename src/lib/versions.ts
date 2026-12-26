import { config } from '~/config';
import { Friendly } from '~/lib/friendly';
import { cleanMarkdown } from '~/lib/markdown';
import type { PieceFields } from '~/lib/types';

/**
 * Saves come every second or so. Versions are kept every 20 seconds of writing:
 * a save soon after the last version updates it, a later one starts a new one.
 */
export function nextVersion(
  last: { kind: string; createdAt: number } | undefined,
  now: number
): 'add' | 'update' {
  if (!last || last.kind !== 'auto') return 'add';
  return now - last.createdAt < config.limits.versionSeconds * 1000
    ? 'update'
    : 'add';
}

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.slice(0, max) : '';
const line = (value: unknown, max: number): string =>
  text(value, max * 2)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** Whatever the browser sends, only these fields, in these shapes, are kept. */
export function checkFields(input: Partial<PieceFields>): PieceFields {
  if (
    typeof input?.body === 'string' &&
    input.body.length > config.limits.bodyMax
  )
    throw new Friendly(
      `A piece can have up to ${config.limits.bodyMax.toLocaleString('en-US')} characters.`
    );
  return {
    title: line(input.title, 200),
    stop: line(input.stop, 80),
    summary: line(input.summary, 300),
    body: cleanMarkdown(text(input.body, config.limits.bodyMax)),
    slug: line(input.slug, 80),
    topicId: config.topics.some((topic) => topic.id === input.topicId)
      ? input.topicId!
      : config.topics[0]!.id,
    photoId:
      typeof input.photoId === 'string' && /^[\w-]{1,64}$/.test(input.photoId)
        ? input.photoId
        : null,
    showReplay: input.showReplay === true
  };
}
