import { and, eq, gt } from 'drizzle-orm';
import { config } from '~/config';
import { db } from '~/db';
import { note, piece, reader, reply } from '~/db/schema';
import { photoIds, renderMarkdown } from '~/lib/markdown';
import { siteUrl } from '~/lib/site';
import { announceLetters } from '~/server/letters';
import { photosById, publishedPieces } from '~/server/library';
import {
  isToken,
  randomToken,
  sha256,
  take,
  visitorKey
} from '~/server/limits';
import { mailLayout, sendMail } from '~/server/mail';

/** What anyone can do without an account: join, leave, and write a letter. */

export type Answer = { ok: true } | { ok: false; message: string };
const no = (message: string): Answer => ({ ok: false, message });
const HOUR = 3_600_000;

export function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 &&
    /^[a-z0-9_][^\s@"<>(),;:\\[\]]*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(
      email
    )
    ? email
    : null;
}

const oneLine = (value: unknown, max: number) =>
  typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, max)
    : '';

/** People never see the hidden field, so anything in it came from a script. */
const isScript = (input: { website?: unknown }) => Boolean(input?.website);

export async function joinReaders(
  headers: Headers,
  input: { email?: unknown; website?: unknown },
  now = Date.now()
): Promise<Answer> {
  if (!config.parts.readers) return no('The reader list is closed.');
  if (isScript(input)) return { ok: true };
  const email = cleanEmail(input?.email);
  if (!email) return no('That doesn’t look like an email address.');
  const visitor = await visitorKey(headers);
  if (
    !(await take(`join:${visitor}`, config.limits.signUpsPerHour, HOUR, now))
  )
    return no('That’s a lot of addresses. Try again in an hour.');

  const [known] = await db.select().from(reader).where(eq(reader.email, email));
  // The answer is the same either way, so the form can't be used to find out
  // who reads this site.
  if (known?.status === 'confirmed') return { ok: true };
  if (
    !(await take(
      `join-to:${(await sha256(email)).slice(0, 24)}`,
      config.limits.signUpsPerAddressPerDay,
      24 * HOUR,
      now
    ))
  )
    return { ok: true };

  const token = randomToken();
  const pending = {
    status: 'waiting' as const,
    confirmHash: await sha256(token),
    confirmExpiresAt: new Date(now + config.limits.confirmHours * HOUR)
  };
  if (known)
    await db.update(reader).set(pending).where(eq(reader.id, known.id));
  else
    await db
      .insert(reader)
      .values({ email, leaveToken: randomToken(), ...pending })
      .onConflictDoUpdate({ target: reader.email, set: pending });

  const url = siteUrl(`/readers/confirm?key=${token}`);
  const { firstName } = config.writer;
  const sent = await sendMail(
    {
      to: email,
      subject: `Confirm your address for ${config.name}`,
      html: mailLayout({
        heading: 'Is this you?',
        html: `<p style="margin:0">Someone, probably you, asked ${firstName} to let this address know when there’s a new piece on ${config.name}. Press the button to say yes.</p>`,
        button: { label: 'Yes, add me', url },
        footer: `This link works for ${config.limits.confirmHours} hours. If it wasn’t you, do nothing and you won’t hear from us again.`
      }),
      text: `Is this you?\n\nSomeone, probably you, asked ${firstName} to let this address know when there’s a new piece on ${config.name}. Open this link to say yes:\n\n${url}\n\nThe link works for ${config.limits.confirmHours} hours. If it wasn’t you, do nothing and you won’t hear from us again.`
    },
    now
  );
  return sent
    ? { ok: true }
    : no('The confirmation email couldn’t go out just now. Try again tomorrow.');
}

export async function confirmReader(
  input: { key?: unknown },
  now = Date.now()
): Promise<Answer> {
  const expired = `This link has run out. Links work for ${config.limits.confirmHours} hours. Add your address again to get a new one.`;
  if (!isToken(input?.key)) return no(expired);
  const [row] = await db
    .update(reader)
    .set({
      status: 'confirmed',
      confirmedAt: new Date(now),
      confirmHash: null,
      confirmExpiresAt: null,
      leftAt: null,
      exportedAt: null
    })
    .where(
      and(
        eq(reader.confirmHash, await sha256(input.key)),
        eq(reader.status, 'waiting'),
        gt(reader.confirmExpiresAt, new Date(now))
      )
    )
    .returning({ id: reader.id });
  return row ? { ok: true } : no(expired);
}

export async function leaveReaders(
  input: { key?: unknown },
  now = Date.now()
): Promise<Answer> {
  const unknown = 'This link doesn’t match anyone on the list.';
  if (!isToken(input?.key)) return no(unknown);
  const [row] = await db
    .update(reader)
    .set({
      status: 'left',
      leftAt: new Date(now),
      confirmHash: null,
      confirmExpiresAt: null
    })
    .where(eq(reader.leaveToken, input.key))
    .returning({ id: reader.id });
  return row ? { ok: true } : no(unknown);
}

export async function writeBack(
  headers: Headers,
  input: {
    slug?: unknown;
    name?: unknown;
    email?: unknown;
    body?: unknown;
    website?: unknown;
  },
  now = Date.now()
): Promise<Answer> {
  if (!config.parts.letters) return no('The letter box is closed.');
  if (isScript(input)) return { ok: true };
  const name = oneLine(input?.name, 80);
  const body =
    typeof input?.body === 'string'
      ? input.body.replace(/\r\n?/g, '\n').trim()
      : '';
  if (!name) return no('Add your name, so the letter has someone in it.');
  if (!body) return no('The letter is empty.');
  if (body.length > config.limits.letterMax)
    return no(
      `Letters can have up to ${config.limits.letterMax.toLocaleString('en-US')} characters. This one has ${body.length.toLocaleString('en-US')}.`
    );
  const wantsReply = oneLine(input?.email, 254);
  const email = wantsReply ? cleanEmail(wantsReply) : null;
  if (wantsReply && !email)
    return no('That doesn’t look like an email address. You can leave it out.');
  const found = (await publishedPieces(now)).find((p) => p.slug === input?.slug);
  if (!found) return no('That piece isn’t here any more.');
  const visitor = await visitorKey(headers);
  if (
    !(await take(`letter:${visitor}`, config.limits.lettersPerHour, HOUR, now))
  )
    return no(
      `The letter box takes ${config.limits.lettersPerHour} letters an hour from 1 person. Keep this one and try later.`
    );
  await db.insert(reply).values({
    pieceSlug: found.slug,
    pieceTitle: found.title,
    name,
    email,
    body,
    createdAt: new Date(now)
  });
  // The letter is in the room now. An email problem doesn't change that.
  await announceLetters(now).catch((error: unknown) =>
    console.warn('[letters]', error)
  );
  return { ok: true };
}

export async function sharedDraft(key: unknown) {
  if (!config.parts.draftLinks || !isToken(key)) return null;
  const [row] = await db.select().from(piece).where(eq(piece.shareToken, key));
  if (!row) return null;
  const photos = await photosById([
    ...(row.photoId ? [row.photoId] : []),
    ...photoIds(row.body)
  ]);
  // The key is what opens a draft's photos to someone who isn't the owner.
  for (const photo of photos.values())
    for (const size of photo.sizes) size.url += `?key=${key}`;
  return {
    title: row.title,
    stop: row.stop,
    photo: row.photoId ? (photos.get(row.photoId) ?? null) : null,
    html: renderMarkdown(row.body, {
      photo: (source) => photos.get(source.replace(/^photo:/, '')) ?? null
    })
  };
}

export async function addNote(
  headers: Headers,
  input: { key?: unknown; name?: unknown; body?: unknown; website?: unknown },
  now = Date.now()
): Promise<Answer> {
  const closed = 'This draft isn’t shared any more.';
  if (!config.parts.draftLinks || !isToken(input?.key)) return no(closed);
  const [row] = await db
    .select({ id: piece.id })
    .from(piece)
    .where(eq(piece.shareToken, input.key));
  if (!row) return no(closed);
  if (isScript(input)) return { ok: true };
  const name = oneLine(input.name, 80);
  const body = typeof input.body === 'string' ? input.body.trim() : '';
  if (!name) return no('Add your name.');
  if (!body) return no('The comment is empty.');
  if (body.length > config.limits.letterMax)
    return no('That comment is too long. Try a shorter one.');
  const visitor = await visitorKey(headers);
  if (!(await take(`note:${visitor}`, config.limits.notesPerHour, HOUR, now)))
    return no('That’s a lot of comments. Try again in an hour.');
  await db
    .insert(note)
    .values({ pieceId: row.id, name, body, createdAt: new Date(now) });
  return { ok: true };
}
