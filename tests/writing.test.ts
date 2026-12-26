import { beforeAll, describe, expect, it, vi } from 'vitest';
import { config } from '~/config';
import type { WriterApi } from '~/lib/types';
import { homePage, piecePage, replayFor } from '~/server/pages';
import { addNote, sharedDraft } from '~/server/visitors';
import { stored } from './stubs/workers';
import { fields, importable, signInOwner, visitor, writerFor } from './helpers';

let write: WriterApi;
beforeAll(async () => {
  write = writerFor(await signInOwner());
});

const save = async (id: string, rev: number, body: string) =>
  write.savePiece({ id, rev, fields: fields({ body }) });

describe('versions', () => {
  it('keep 1 version for each 20 seconds of writing', async () => {
    const { id } = await write.createPiece(null);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    let rev = 1;
    for (let i = 1; i <= 12; i++) {
      const result = await save(id, rev, `Take ${i}.`);
      if (!result.saved) throw new Error('conflict');
      rev = result.rev;
      vi.setSystemTime(Date.now() + 5000);
    }
    vi.useRealTimers();
    const versions = await write.listVersions({ id });
    expect(versions.map((v) => v.body)).toEqual(['Take 12.', 'Take 8.', 'Take 4.']);
  });

  it('restore an old text and keep the one it replaced', async () => {
    const { id } = await write.createPiece(null);
    await save(id, 1, 'The good one.');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 });
    await save(id, 2, 'The bad one.');
    vi.useRealTimers();
    const good = (await write.listVersions({ id })).find((v) => v.body === 'The good one.')!;
    const piece = await write.restoreVersion({ id, versionId: good.id });
    expect(piece.body).toBe('The good one.');
    expect(piece.rev).toBe(4);
    expect((await write.listVersions({ id })).map((v) => v.body)).toContain('The bad one.');
  });

  it('can’t be restored into a different piece', async () => {
    const a = await write.createPiece(null);
    const b = await write.createPiece(null);
    await save(a.id, 1, 'From A.');
    const [version] = await write.listVersions({ id: a.id });
    await expect(
      write.restoreVersion({ id: b.id, versionId: version!.id })
    ).rejects.toThrow('isn’t here');
  });

  it('stay under the limit without losing the first or the last', async () => {
    const limit = config.limits.versionsPerPiece;
    config.limits.versionsPerPiece = 10;
    const { id } = await write.createPiece(null);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    for (let i = 1; i <= 30; i++) {
      await save(id, i, `Take ${i}.`);
      vi.setSystemTime(Date.now() + 30_000);
    }
    vi.useRealTimers();
    config.limits.versionsPerPiece = limit;
    const bodies = (await write.listVersions({ id })).map((v) => v.body);
    expect(bodies.length).toBeLessThanOrEqual(11);
    expect(bodies[0]).toBe('Take 30.');
    expect(bodies.at(-1)).toBe('Take 1.');
  });
});

describe('2 open tabs', () => {
  it('never overwrite each other, and both texts are kept', async () => {
    const { id } = await write.createPiece(null);
    const first = await save(id, 1, 'Tab 1 wrote this.');
    const second = await save(id, 1, 'Tab 2 wrote this.');
    expect(first.saved).toBe(true);
    expect(second).toMatchObject({ saved: false, current: { body: 'Tab 1 wrote this.', rev: 2 } });
    expect((await write.getPiece({ id })).body).toBe('Tab 1 wrote this.');
    expect(await write.listVersions({ id })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'tab', body: 'Tab 2 wrote this.' })
      ])
    );
  });

  it('saving at the same moment lets exactly 1 through', async () => {
    const { id } = await write.createPiece(null);
    const results = await Promise.all(
      ['a', 'b', 'c', 'd'].map((text) => save(id, 1, text))
    );
    expect(results.filter((result) => result.saved)).toHaveLength(1);
    const bodies = (await write.listVersions({ id })).map((v) => v.body).sort();
    expect(bodies).toEqual(['a', 'b', 'c', 'd']);
  });

  it('accept the same text twice without a fuss about versions', async () => {
    const { id } = await write.createPiece(null);
    await save(id, 1, 'Same.');
    expect((await save(id, 1, 'Same.')).saved).toBe(false);
    expect(await write.listVersions({ id })).toHaveLength(1);
  });
});

describe('publishing', () => {
  it('needs a title, some text, and a description for every photo', async () => {
    const { id } = await write.createPiece(null);
    await expect(write.publish({ id, at: null })).rejects.toThrow('title');
    await write.savePiece({ id, rev: 1, fields: fields({ body: '' }) });
    await expect(write.publish({ id, at: null })).rejects.toThrow('nothing in it');
    const photo = await write.addPhoto({
      alt: '',
      width: 4,
      height: 3,
      files: [{ width: 4, blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }) }]
    });
    await write.savePiece({ id, rev: 2, fields: fields({ photoId: photo.id }) });
    await expect(write.publish({ id, at: null })).rejects.toThrow('description');
    await write.describePhoto({ id: photo.id, alt: 'A wet street.' });
    expect((await write.publish({ id, at: null })).status).toBe('live');
  });

  it('deletes a photo with the last piece that uses it', async () => {
    const add = () =>
      write.addPhoto({
        alt: 'A bus',
        width: 4,
        height: 3,
        files: [{ width: 4, blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }) }]
      });
    const [lead, inside] = [await add(), await add()];
    const kept = `![A bus](photo:${inside.id})`;
    const one = await write.createPiece(null);
    await write.savePiece({ id: one.id, rev: 1, fields: fields({ body: kept, photoId: lead.id }) });
    const two = await write.createPiece(null);
    await write.savePiece({ id: two.id, rev: 1, fields: fields({ body: kept }) });
    const has = (id: string) => [...stored.keys()].some((key) => key.includes(id));

    await write.deletePiece({ id: one.id });
    expect([has(lead.id), has(inside.id)]).toEqual([false, true]);
    await write.deletePiece({ id: two.id });
    expect(has(inside.id)).toBe(false);
  });

  it('refuses files that only claim to be photos', async () => {
    const size = stored.size;
    const upload = (bytes: number[] | string, type: string) =>
      write.addPhoto({
        alt: 'x',
        width: 4,
        height: 3,
        files: [{ width: 4, blob: new Blob([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)], { type }) }]
      });
    await expect(upload('<svg onload=alert(1)>', 'image/svg+xml')).rejects.toThrow('JPEG');
    await expect(upload('<script>alert(1)</script>', 'image/png')).rejects.toThrow('isn’t a photo');
    expect(stored.size).toBe(size);
  });

  it('gives 2 pieces with 1 title 2 addresses, and back to a draft hides it', async () => {
    const make = async () => {
      const { id } = await write.createPiece(null);
      await write.savePiece({ id, rev: 1, fields: fields({ title: 'Twin' }) });
      return write.publish({ id, at: null });
    };
    const [a, b] = [await make(), await make()];
    expect([a.slug, b.slug]).toEqual(['twin', 'twin-2']);
    expect(await piecePage('twin')).not.toBeNull();
    await write.unpublish({ id: a.id });
    expect(await piecePage('twin')).toBeNull();
  });

  it('puts a new piece at the front of the line', async () => {
    const before = (await homePage()).stops.length;
    const { id } = await write.createPiece(null);
    await write.savePiece({ id, rev: 1, fields: fields({ title: 'Newest' }) });
    await write.publish({ id, at: null });
    const { stops } = await homePage(Date.now() + 1);
    expect(stops).toHaveLength(before + 1);
    expect(stops[0]!.title).toBe('Newest');
  });
});

describe('written on the way', () => {
  it('shows versions only while the writer has it turned on', async () => {
    const { id } = await write.createPiece(null);
    const input = fields({ title: 'Replayed', body: 'Done.' });
    await write.savePiece({ id, rev: 1, fields: input });
    await write.publish({ id, at: null });
    expect(await replayFor('replayed', Date.now() + 1)).toEqual([]);
    await write.savePiece({ id, rev: 3, fields: { ...input, slug: 'replayed', showReplay: true } });
    expect((await replayFor('replayed', Date.now() + 1)).at(-1)).toMatchObject({ body: 'Done.' });
  });
});

describe('draft links', () => {
  it('open with the link, take comments, and close for good', async () => {
    const { id } = await write.createPiece(null);
    await save(id, 1, 'Half a thought.');
    const { token } = await write.shareDraft({ id, on: true });
    expect(token).toMatch(/^[\w-]{22}$/); // 22 characters hold 128 bits.
    expect((await sharedDraft(token))!.html).toContain('Half a thought.');
    expect(await sharedDraft('A'.repeat(22))).toBeNull();
    expect(await sharedDraft(null)).toBeNull();
    expect(
      await addNote(visitor('1.1.1.1'), { key: token, name: 'Tess', body: 'Keep going.' })
    ).toEqual({ ok: true });
    expect(await write.listNotes({ id })).toMatchObject([{ name: 'Tess', body: 'Keep going.' }]);
    await write.shareDraft({ id, on: false });
    expect(await sharedDraft(token)).toBeNull();
    expect(
      await addNote(visitor('1.1.1.1'), { key: token, name: 'Tess', body: 'Again' })
    ).toMatchObject({ ok: false });
    expect((await write.shareDraft({ id, on: true })).token).not.toBe(token);
  });
});

describe('import and tickets', () => {
  it('imports pieces as drafts or with their dates, and cleans them', async () => {
    const at = Date.UTC(2024, 4, 14, 12);
    const { added } = await write.importPieces({
      pieces: [
        importable({ title: 'Old one', status: 'live', publishedAt: at }),
        importable({ title: 'Bad', body: 'Hi <script>alert(1)</script> there' })
      ]
    });
    expect(added).toBe(2);
    const { pieces } = await write.exportPieces(null);
    expect(pieces.find((p) => p.title === 'Old one')).toMatchObject({ status: 'live', publishedAt: at });
    expect(pieces.find((p) => p.title === 'Bad')!.body).not.toContain('alert');
  });

  it('punches 1 ticket a day and counts words written, not words cut', async () => {
    const [before] = (await write.desk(null)).tickets;
    const { id } = await write.createPiece(null);
    await save(id, 1, 'one two three four');
    await save(id, 2, 'one');
    const { layovers } = await write.finishLayover({ words: 4 });
    expect(layovers).toBe(1);
    const { tickets } = await write.desk(null);
    expect(tickets).toHaveLength(1);
    expect(tickets[0]!.words - before!.words).toBe(4);
  });
});
