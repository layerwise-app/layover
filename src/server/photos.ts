import { and, eq, like, or } from 'drizzle-orm';
import { config } from '~/config';
import { db } from '~/db';
import { photo, piece } from '~/db/schema';
import { isLive } from '~/server/library';
import { isToken } from '~/server/limits';

const uses = (id: string) =>
  or(eq(piece.photoId, id), like(piece.body, `%](photo:${id}%`));

/** Whether a visitor may see a photo: it's in a published piece or a shared draft. */
export async function photoIsOpen(
  id: string,
  key: string | null,
  now = Date.now()
): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return false;
  const [live] = await db
    .select({ id: piece.id })
    .from(piece)
    .where(and(isLive(now), uses(id)))
    .limit(1);
  if (live) return true;
  if (!config.parts.draftLinks || !isToken(key)) return false;
  const [shared] = await db
    .select({ id: piece.id })
    .from(piece)
    .where(and(eq(piece.shareToken, key), uses(id)))
    .limit(1);
  return Boolean(shared);
}

export async function photoKey(id: string, width: number) {
  const [row] = await db
    .select({ sizes: photo.sizes })
    .from(photo)
    .where(eq(photo.id, id));
  return row?.sizes.find((size) => size.width === width)?.key ?? null;
}
