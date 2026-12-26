import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { config } from '~/config';
import type { WriterApi } from '~/lib/types';
import { announceLetters } from '~/server/letters';
import { take } from '~/server/limits';
import { sendMail } from '~/server/mail';
import {
  cleanEmail,
  confirmReader,
  joinReaders,
  leaveReaders,
  writeBack
} from '~/server/visitors';
import { mail, sent } from './stubs/workers';
import { signInOwner, visitor, writerFor } from './helpers';

const HOUR = 3_600_000;
const slug = 'teeth';
let write: WriterApi;
let ip = 0;
const someone = () => visitor(`10.0.${ip >> 8}.${ip++ & 255}`);

beforeAll(async () => {
  write = writerFor(await signInOwner());
});
beforeEach(async () => {
  sent.length = 0;
  mail.fail = false;
  await env.DB.prepare('delete from counter').run();
  await env.DB.prepare('delete from reply').run();
});

const keyIn = (text: string) => /key=([\w-]{22})/.exec(text)![1]!;
const statusOf = async (email: string) =>
  (await write.listReaders(null)).find((r) => r.email === email)?.status;

async function join(email: string, now = Date.now()) {
  expect(await joinReaders(someone(), { email }, now)).toEqual({ ok: true });
  return keyIn(sent.at(-1)!.text!);
}

describe('the reader list', () => {
  it('adds nobody until they open the link', async () => {
    const key = await join('ada@example.com');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe('ada@example.com');
    expect(await statusOf('ada@example.com')).toBe('waiting');
    expect((await write.exportReaders(null)).csv).not.toContain('ada@');
    expect(await confirmReader({ key: 'A'.repeat(22) })).toMatchObject({ ok: false });
    expect(await confirmReader({ key })).toEqual({ ok: true });
    expect(await statusOf('ada@example.com')).toBe('confirmed');
    // A link works once.
    expect(await confirmReader({ key })).toMatchObject({ ok: false });
  });

  it('lets a link run out after 48 hours', async () => {
    const now = Date.now();
    const key = await join('late@example.com', now);
    expect(await confirmReader({ key }, now + 48 * HOUR)).toMatchObject({ ok: false });
    expect(await confirmReader({ key }, now + 48 * HOUR - 1000)).toEqual({ ok: true });
  });

  it('never exports people who left, and says who left since the last export', async () => {
    for (const email of ['stay@example.com', 'go@example.com'])
      await confirmReader({ key: await join(email) });
    const { csv, total } = await write.exportReaders(null);
    expect(csv.split('\r\n')[0]).toBe('email,confirmed,leave_link');
    expect(csv.trim().split('\r\n')).toHaveLength(total + 1);
    const leave = keyIn(csv.split('\r\n').find((row) => row.startsWith('go@'))!);
    expect(await leaveReaders({ key: leave })).toEqual({ ok: true });
    expect(await leaveReaders({ key: leave })).toEqual({ ok: true });
    expect(await leaveReaders({ key: 'B'.repeat(22) })).toMatchObject({ ok: false });
    const after = (await write.exportReaders(null)).csv;
    expect(after).toContain('stay@example.com');
    expect(after).not.toContain('go@example.com');
    expect(
      (await write.listReaders(null)).find((r) => r.email === 'go@example.com')
    ).toMatchObject({ status: 'left', leftSinceExport: true });
  });

  it('needs a new confirmation to come back after leaving', async () => {
    const key = await join('go@example.com');
    expect((await write.exportReaders(null)).csv).not.toContain('go@');
    await confirmReader({ key });
    expect((await write.exportReaders(null)).csv).toContain('go@example.com');
  });

  it('an unused link stops working when the person leaves', async () => {
    const key = await join('mixed@example.com');
    const row = await env.DB.prepare('select leave_token t from reader where email = ?')
      .bind('mixed@example.com')
      .first<{ t: string }>();
    await leaveReaders({ key: row!.t });
    expect(await confirmReader({ key })).toMatchObject({ ok: false });
  });

  it('answers the same for a new address and one already on the list', async () => {
    const answer = await joinReaders(someone(), { email: 'ADA@example.com ' });
    expect(answer).toEqual({ ok: true });
    expect(sent).toHaveLength(0);
  });

  it('takes nothing from the hidden field, and no odd addresses', async () => {
    expect(await joinReaders(someone(), { email: 'bot@example.com', website: 'x' })).toEqual({ ok: true });
    expect(await statusOf('bot@example.com')).toBeUndefined();
    for (const bad of ['', 'x', 'a@b', '=cmd@example.com', 'a@b.com,c@d.com', 'a b@c.com', 'a@b.com\nBcc: x@y.com', 7])
      expect(cleanEmail(bad), String(bad)).toBeNull();
  });
});

describe('rate limits', () => {
  it('count exactly, even when requests arrive together', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => take('same', 5, HOUR, 1_000_000))
    );
    expect(results.filter(Boolean)).toHaveLength(5);
    expect(await take('same', 5, HOUR, 1_000_000 + HOUR)).toBe(true);
  });

  it('stop 1 visitor, and not the next one', async () => {
    const max = config.limits.signUpsPerHour;
    const one = visitor('6.6.6.6');
    const now = Date.now();
    for (let i = 0; i < max; i++)
      expect(await joinReaders(one, { email: `n${i}@example.com` }, now)).toEqual({ ok: true });
    expect(await joinReaders(one, { email: 'more@example.com' }, now)).toMatchObject({ ok: false });
    expect(await joinReaders(visitor('7.7.7.7'), { email: 'more@example.com' }, now)).toEqual({ ok: true });
  });

  it('send 1 address at most 3 links a day', async () => {
    const now = Date.now();
    for (let i = 0; i < 6; i++) await joinReaders(someone(), { email: 'target@example.com' }, now);
    expect(sent).toHaveLength(config.limits.signUpsPerAddressPerDay);
  });

  it('never send more than 50 emails a day, and keep 10 for the owner', async () => {
    const now = Date.now();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const results = [];
    for (let i = 0; i < 60; i++)
      results.push(await sendMail({ to: 'x@example.com', subject: 'x', text: 'x' }, now));
    expect(results.filter(Boolean)).toHaveLength(40);
    const { takeMail } = await import('~/server/mail');
    let owner = 0;
    for (let i = 0; i < 20; i++) if (await takeMail(true, now)) owner++;
    expect(owner).toBe(10);
    expect(await joinReaders(someone(), { email: 'full@example.com' }, now)).toMatchObject({ ok: false });
    warn.mockRestore();
  });
});

describe('letters', () => {
  const letter = (over = {}) => ({ slug, name: 'Pat', body: 'I had that bus.', ...over });

  it('land in the room, and 1 email tells the owner', async () => {
    expect(await writeBack(someone(), letter({ body: '<b>Hi</b> Denise' }))).toEqual({ ok: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(config.owner);
    expect(sent[0]!.html).toContain('&lt;b&gt;Hi&lt;/b&gt; Denise');
    expect(await write.listLetters(null)).toMatchObject([{ name: 'Pat', pieceTitle: 'Teeth', read: false }]);
  });

  it('that come within 1 hour go out together', async () => {
    const now = Date.now();
    for (let i = 0; i < 6; i++)
      await writeBack(someone(), letter({ name: `Rider ${i}` }), now + i * 60_000);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('Rider 0');
    // Nothing is scheduled: the next visit after the hour sends the rest.
    expect(await announceLetters(now + HOUR - 1000)).toBe(false);
    expect(await announceLetters(now + HOUR)).toBe(true);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.subject).toBe('5 letters for you');
    expect(sent[1]!.text).not.toContain('Rider 0');
    expect(await announceLetters(now + 3 * HOUR)).toBe(false);
  });

  it('are announced once when visits arrive together', async () => {
    const now = Date.now();
    await writeBack(someone(), letter(), now);
    await writeBack(someone(), letter(), now + 1000);
    await Promise.all(Array.from({ length: 8 }, () => announceLetters(now + 2 * HOUR)));
    expect(sent).toHaveLength(2);
  });

  it('are kept when email is down, and announced later', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const now = Date.now();
    mail.fail = true;
    expect(await writeBack(someone(), letter(), now)).toEqual({ ok: true });
    expect(await write.listLetters(null)).toHaveLength(1);
    mail.fail = false;
    expect(await announceLetters(now + 6 * 60_000)).toBe(true);
    expect(sent).toHaveLength(1);
    warn.mockRestore();
  });

  it('stop at 3 an hour, and scripts get nowhere', async () => {
    const one = visitor('8.8.8.8');
    const now = Date.now();
    for (let i = 0; i < 3; i++) expect(await writeBack(one, letter(), now)).toEqual({ ok: true });
    expect(await writeBack(one, letter(), now)).toMatchObject({ ok: false });
    expect(await writeBack(someone(), letter({ website: 'spam' }), now)).toEqual({ ok: true });
    expect(await write.listLetters(null)).toHaveLength(3);
    expect(await writeBack(someone(), letter({ slug: 'nope' }), now)).toMatchObject({ ok: false });
    expect(await writeBack(someone(), letter({ body: 'x'.repeat(5001) }), now)).toMatchObject({ ok: false });
  });
});
