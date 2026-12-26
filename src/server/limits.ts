import { env } from 'cloudflare:workers';
import { and, lt, sql } from 'drizzle-orm';
import { db } from '~/db';
import { counter } from '~/db/schema';

const DAY = 86_400_000;

/**
 * Counts 1 use of `key` and says whether it is still within `max` for this
 * window. A single statement does both, so 2 requests at once can't both take
 * the last place.
 */
export async function take(
  key: string,
  max: number,
  windowMs: number,
  now = Date.now()
): Promise<boolean> {
  const window = Math.floor(now / windowMs) * windowMs;
  return takeFrom(key, max, window, now);
}

export async function takeFrom(
  key: string,
  max: number,
  window: number,
  now = Date.now()
): Promise<boolean> {
  if (max <= 0) return false;
  const [row] = await db
    .insert(counter)
    .values({ key, window, count: 1 })
    .onConflictDoUpdate({
      target: [counter.key, counter.window],
      set: { count: sql`${counter.count} + 1` },
      setWhere: sql`${counter.count} < ${max}`
    })
    .returning({ count: counter.count });
  // Old windows are cleared as new ones open, so the table stays small.
  if (row?.count === 1)
    await db.delete(counter).where(and(lt(counter.window, now - 3 * DAY)));
  return Boolean(row);
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** 128 random bits, safe in an address. */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export const isToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{22}$/.test(value);

/** A visitor as a keyed hash, so no IP address is stored. */
export async function visitorKey(headers: Headers): Promise<string> {
  const ip = headers.get('cf-connecting-ip') ?? 'local';
  return (await sha256(`${env.BETTER_AUTH_SECRET || 'local'}:${ip}`)).slice(
    0,
    24
  );
}
