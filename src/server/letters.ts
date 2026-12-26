import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { config } from '~/config';
import { db } from '~/db';
import { counter, reply } from '~/db/schema';
import { escapeHtml } from '~/lib/markdown';
import { count } from '~/lib/time';
import { siteUrl } from '~/lib/site';
import { mailLayout, sendMail } from '~/server/mail';

const LAST_SENT = 'letter-mail';

/**
 * Tells the owner about new letters, at most once an hour, with every letter
 * that has come in since. It runs when a letter arrives. There are no
 * scheduled tasks, so letters held back by the hour go out with the next visit
 * to the site after it is over.
 */
export async function announceLetters(now = Date.now()): Promise<boolean> {
  const [waiting] = await db
    .select({ id: reply.id })
    .from(reply)
    .where(and(isNull(reply.announcedAt), isNull(reply.readAt)))
    .limit(1);
  if (!waiting) return false;

  // Only 1 request can move the clock forward, so only 1 sends. The time is
  // kept in seconds in `count`.
  const seconds = Math.floor(now / 1000);
  const free = seconds - config.limits.letterBatchMinutes * 60;
  const [claimed] = await db
    .insert(counter)
    .values({ key: LAST_SENT, window: Number.MAX_SAFE_INTEGER, count: seconds })
    .onConflictDoUpdate({
      target: [counter.key, counter.window],
      set: { count: seconds },
      setWhere: or(lt(counter.count, free), eq(counter.count, free))
    })
    .returning({ key: counter.key });
  if (!claimed) return false;

  const letters = await db
    .update(reply)
    .set({ announcedAt: new Date(now) })
    .where(and(isNull(reply.announcedAt), isNull(reply.readAt)))
    .returning();
  if (letters.length === 0) return false;
  letters.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const heading =
    letters.length === 1
      ? 'A letter came in'
      : `${count(letters.length, 'letter')} came in`;
  const shown = letters.slice(0, 20);
  const more = letters.length - shown.length;
  const cut = (text: string) =>
    text.length > 600 ? `${text.slice(0, 600).replace(/\s+\S*$/, '')} …` : text;
  const url = siteUrl('/dashboard/letters');
  const sent = await sendMail(
    {
      to: config.owner,
      subject:
        letters.length === 1
          ? `A letter from ${oneLine(letters[0]!.name)}`
          : `${count(letters.length, 'letter')} for you`,
      html: mailLayout({
        heading,
        html:
          shown
            .map(
              (letter) =>
                `<p style="margin:0 0 6px;font-family:Arial,sans-serif;font-size:15px"><b>${escapeHtml(letter.name)}</b>, about “${escapeHtml(letter.pieceTitle)}”</p><p style="margin:0 0 28px;white-space:pre-line">${escapeHtml(cut(letter.body))}</p>`
            )
            .join('') + (more ? `<p>And ${more} more in your room.</p>` : ''),
        button: { label: 'Read it in your room', url },
        footer: `Letters are private. Only you can see them. Letters that arrive within ${config.limits.letterBatchMinutes} minutes come together in 1 email.`
      }),
      text: `${heading}\n\n${shown
        .map(
          (letter) =>
            `${letter.name}, about “${letter.pieceTitle}”:\n${cut(letter.body)}`
        )
        .join('\n\n')}${more ? `\n\nAnd ${more} more.` : ''}\n\nRead: ${url}`
    },
    now
  );
  if (!sent) {
    // Nothing is lost: the letters stay unannounced and go with the next email.
    for (let i = 0; i < letters.length; i += 90)
      await db
        .update(reply)
        .set({ announcedAt: null })
        .where(
          inArray(
            reply.id,
            letters.slice(i, i + 90).map((letter) => letter.id)
          )
        );
    await db
      .update(counter)
      .set({ count: sql`${counter.count} - ${(config.limits.letterBatchMinutes - 5) * 60}` })
      .where(eq(counter.key, LAST_SENT));
  }
  return sent;
}

export const oneLine = (value: string) =>
  value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);

