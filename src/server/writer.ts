import { env } from 'cloudflare:workers';
import {
  and,
  asc,
  count as countRows,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  sql
} from 'drizzle-orm';
import { config } from '~/config';
import { db } from '~/db';
import {
  note,
  photo,
  piece,
  reader,
  reply,
  ticket,
  topic,
  version
} from '~/db/schema';
import { readersCsv } from '~/lib/csv';
import { slugify } from '~/lib/frontmatter';
import { measure, photoIds } from '~/lib/markdown';
import { siteUrl } from '~/lib/site';
import { getStorageErrorCode } from '~/lib/storage';
import { dayKey } from '~/lib/time';
import type {
  EditorPiece,
  PieceFields,
  TicketInfo,
  WriterApi
} from '~/lib/types';
import { checkFields, nextVersion } from '~/lib/versions';
import { Friendly } from '~/lib/friendly';
import { requireOwner } from '~/server/guard';
import { photosById, publishedPieces, toPhoto } from '~/server/library';
import { randomToken } from '~/server/limits';

type PieceRow = typeof piece.$inferSelect;

const GONE = 'That piece isn’t here any more.';

async function findPiece(id: string): Promise<PieceRow> {
  const [row] = await db.select().from(piece).where(eq(piece.id, String(id)));
  if (!row) throw new Friendly(GONE);
  return row;
}

/**
 * Deletes photos that no piece and no saved version uses: the ones named, and
 * any that were added more than a day ago and never kept.
 */
async function dropUnusedPhotos(ids: string[]) {
  const named = new Set(ids);
  const dayAgo = Date.now() - 86_400_000;
  const unused = await db
    .select()
    .from(photo)
    .where(
      sql`not exists (select 1 from ${piece} where ${piece.photoId} = ${photo.id} or instr(${piece.body}, ${photo.id}))
        and not exists (select 1 from ${version} where instr(${version.body}, ${photo.id}))`
    );
  const gone = unused.filter(
    (row) => named.has(row.id) || row.createdAt.getTime() < dayAgo
  );
  for (const row of gone) {
    await env.STORAGE.delete(row.sizes.map((size) => size.key));
    await db.delete(photo).where(eq(photo.id, row.id));
  }
}

async function toEditor(row: PieceRow): Promise<EditorPiece> {
  const photos = await photosById([
    ...(row.photoId ? [row.photoId] : []),
    ...photoIds(row.body)
  ]);
  return {
    id: row.id,
    title: row.title,
    stop: row.stop,
    summary: row.summary,
    body: row.body,
    slug: row.slug,
    topicId: row.topicId ?? config.topics[0]!.id,
    photoId: row.photoId,
    showReplay: row.showReplay,
    status: row.status,
    publishedAt: row.publishedAt?.getTime() ?? null,
    shareToken: row.shareToken,
    rev: row.rev,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
    photos: [...photos.values()]
  };
}

/** Topics come from the config file; the table follows it. */
async function syncTopics() {
  await db.batch(
    config.topics.map(({ id, name }, position) =>
      db
        .insert(topic)
        .values({ id, name, position })
        .onConflictDoUpdate({ target: topic.id, set: { name, position } })
    ) as unknown as Parameters<typeof db.batch>[0]
  );
}

async function freeSlug(wanted: string, exceptId?: string): Promise<string> {
  const base = slugify(wanted);
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const [taken] = await db
      .select({ id: piece.id })
      .from(piece)
      .where(
        exceptId
          ? and(eq(piece.slug, slug), ne(piece.id, exceptId))
          : eq(piece.slug, slug)
      );
    if (!taken) return slug;
  }
}

/** Adds to today's ticket, and punches it if today has none yet. */
async function punch(words: number, layovers: number): Promise<TicketInfo> {
  const [row] = await db
    .insert(ticket)
    .values({ day: dayKey(Date.now()), words, layovers })
    .onConflictDoUpdate({
      target: ticket.day,
      set: {
        words: sql`${ticket.words} + ${words}`,
        layovers: sql`${ticket.layovers} + ${layovers}`
      }
    })
    .returning();
  return { day: row!.day, words: row!.words, layovers: row!.layovers };
}

async function trimVersions(pieceId: string) {
  const rows = await db
    .select({ id: version.id, kind: version.kind })
    .from(version)
    .where(eq(version.pieceId, pieceId))
    .orderBy(asc(version.createdAt));
  const extra = rows.length - config.limits.versionsPerPiece;
  if (extra <= 0) return;
  // Every other automatic version goes, oldest first, so the story of the
  // piece keeps its shape. Kept versions stay.
  const cut = rows
    .filter((row, index) => row.kind === 'auto' && index > 0 && index % 2 === 1)
    .slice(0, Math.max(extra, 20))
    .map((row) => row.id);
  if (cut.length) await db.delete(version).where(inArray(version.id, cut));
}

const api: WriterApi = {
  async desk() {
    await syncTopics();
    const [rows, tickets, [unread], [confirmed], notes, live] =
      await Promise.all([
        db.select().from(piece).orderBy(desc(piece.updatedAt)),
        db.select().from(ticket).orderBy(desc(ticket.day)).limit(60),
        db.select({ n: countRows() }).from(reply).where(isNull(reply.readAt)),
        db
          .select({ n: countRows() })
          .from(reader)
          .where(eq(reader.status, 'confirmed')),
        db
          .select({ id: note.pieceId, n: countRows() })
          .from(note)
          .groupBy(note.pieceId),
        publishedPieces()
      ]);
    const noteCounts = new Map(notes.map((row) => [row.id, row.n]));
    return {
      pieces: rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        stop: row.stop,
        topicId: row.topicId ?? config.topics[0]!.id,
        status: row.status,
        publishedAt: row.publishedAt?.getTime() ?? null,
        updatedAt: row.updatedAt.getTime(),
        words: measure(row.body).words,
        shared: Boolean(row.shareToken),
        notes: noteCounts.get(row.id) ?? 0
      })),
      tickets: tickets.map(({ day, words, layovers }) => ({
        day,
        words,
        layovers
      })),
      today: dayKey(Date.now()),
      unreadLetters: unread?.n ?? 0,
      readers: confirmed?.n ?? 0,
      samplesShowing: live[0]?.sample ?? false
    };
  },

  async getPiece({ id }) {
    return toEditor(await findPiece(id));
  },

  async createPiece() {
    await syncTopics();
    const id = crypto.randomUUID();
    await db.insert(piece).values({
      id,
      slug: `draft-${id.slice(0, 8)}`,
      topicId: config.topics[0]!.id
    });
    return { id };
  },

  async savePiece({ id, rev, fields: input }) {
    const fields = checkFields(input);
    const before = await findPiece(id);
    const slug =
      fields.slug === before.slug
        ? // A draft's address follows its title until it is published.
          before.status === 'draft' && fields.title !== before.title
          ? await freeSlug(fields.title || `draft-${id.slice(0, 8)}`, id)
          : before.slug
        : await freeSlug(fields.slug || fields.title, id);
    const at = new Date();
    const [saved] = await db
      .update(piece)
      .set({
        ...fields,
        slug,
        rev: sql`${piece.rev} + 1`,
        updatedAt: at
      })
      .where(and(eq(piece.id, id), eq(piece.rev, Number(rev))))
      .returning({ rev: piece.rev });

    if (!saved) {
      // Another tab saved first. This text is kept as a version, so whichever
      // copy the writer picks, the other one is still there.
      const current = await findPiece(id);
      if (current.body !== fields.body || current.title !== fields.title)
        await db.insert(version).values({
          pieceId: id,
          title: fields.title,
          body: fields.body,
          kind: 'tab'
        });
      return { saved: false, current: await toEditor(current) };
    }

    if (fields.body !== before.body || fields.title !== before.title) {
      const [last] = await db
        .select()
        .from(version)
        .where(eq(version.pieceId, id))
        .orderBy(desc(version.createdAt))
        .limit(1);
      const step = nextVersion(
        last && { kind: last.kind, createdAt: last.createdAt.getTime() },
        at.getTime()
      );
      if (step === 'update')
        await db
          .update(version)
          .set({ title: fields.title, body: fields.body, updatedAt: at })
          .where(eq(version.id, last!.id));
      else {
        await db.insert(version).values({
          pieceId: id,
          title: fields.title,
          body: fields.body,
          kind: 'auto',
          createdAt: at,
          updatedAt: at
        });
        await trimVersions(id);
      }
      const words = measure(fields.body).words - measure(before.body).words;
      if (words > 0) await punch(words, 0);
    }
    return { saved: true, rev: saved.rev, at: at.getTime(), slug };
  },

  async publish({ id, at }) {
    const row = await findPiece(id);
    if (!row.title.trim()) throw new Friendly('Give it a title first.');
    if (!row.body.trim()) throw new Friendly('There’s nothing in it yet.');
    if (at !== null && !Number.isFinite(at))
      throw new Friendly('That date doesn’t work. Pick another one.');
    const photos = await photosById([
      ...(row.photoId ? [row.photoId] : []),
      ...photoIds(row.body)
    ]);
    if ([...photos.values()].some((p) => !p.alt.trim()))
      throw new Friendly(
        'A photo has no description yet. Add 1 line about what it shows, for people who can’t see it.'
      );
    const slug = /^draft-[0-9a-f]{8}$/.test(row.slug)
      ? await freeSlug(row.title, id)
      : row.slug;
    const [updated] = await db
      .update(piece)
      .set({
        status: 'live',
        slug,
        publishedAt: new Date(at ?? Date.now()),
        rev: sql`${piece.rev} + 1`
      })
      .where(eq(piece.id, id))
      .returning();
    return toEditor(updated!);
  },

  async unpublish({ id }) {
    await findPiece(id);
    const [updated] = await db
      .update(piece)
      .set({
        status: 'draft',
        publishedAt: null,
        rev: sql`${piece.rev} + 1`
      })
      .where(eq(piece.id, id))
      .returning();
    return toEditor(updated!);
  },

  async deletePiece({ id }) {
    const row = await findPiece(id);
    const versions = await db
      .select({ body: version.body })
      .from(version)
      .where(eq(version.pieceId, row.id));
    await db.delete(piece).where(eq(piece.id, row.id));
    await dropUnusedPhotos([
      ...(row.photoId ? [row.photoId] : []),
      ...[row, ...versions].flatMap(({ body }) => photoIds(body))
    ]);
    return null;
  },

  async listVersions({ id }) {
    const rows = await db
      .select()
      .from(version)
      .where(eq(version.pieceId, String(id)))
      .orderBy(desc(version.createdAt));
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      kind: row.kind,
      at: row.updatedAt.getTime(),
      words: measure(row.body).words
    }));
  },

  async restoreVersion({ id, versionId }) {
    const row = await findPiece(id);
    const [old] = await db
      .select()
      .from(version)
      .where(and(eq(version.id, String(versionId)), eq(version.pieceId, id)));
    if (!old) throw new Friendly('That version isn’t here any more.');
    // The text on the page now is kept first, so restoring can be undone.
    const [, , [updated]] = await db.batch([
      db.insert(version).values({
        pieceId: id,
        title: row.title,
        body: row.body,
        kind: 'kept'
      }),
      db.insert(version).values({
        pieceId: id,
        title: old.title,
        body: old.body,
        kind: 'auto',
        createdAt: new Date(Date.now() + 1),
        updatedAt: new Date(Date.now() + 1)
      }),
      db
        .update(piece)
        .set({
          title: old.title,
          body: old.body,
          rev: sql`${piece.rev} + 1`,
          updatedAt: new Date()
        })
        .where(eq(piece.id, id))
        .returning()
    ]);
    return toEditor(updated!);
  },

  async shareDraft({ id, on }) {
    const row = await findPiece(id);
    if (on && !config.parts.draftLinks)
      throw new Friendly('Draft links are turned off in the config file.');
    const token = on ? (row.shareToken ?? randomToken()) : null;
    await db.update(piece).set({ shareToken: token }).where(eq(piece.id, id));
    return { token };
  },

  async listNotes({ id }) {
    const rows = await db
      .select()
      .from(note)
      .where(eq(note.pieceId, String(id)))
      .orderBy(asc(note.createdAt));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      body: row.body,
      at: row.createdAt.getTime()
    }));
  },

  async deleteNote({ id }) {
    await db.delete(note).where(eq(note.id, String(id)));
    return null;
  },

  async addPhoto({ alt, width, height, files }) {
    const max = config.limits.photoMegabytes * 1024 * 1024;
    const known = files.filter(
      (file) =>
        file.blob.size > 0 &&
        ['image/webp', 'image/jpeg', 'image/png'].includes(file.blob.type)
    );
    if (!known.length || !(width > 0) || !(height > 0))
      throw new Friendly('Use a JPEG, PNG, or WebP photo.');
    if (known.some((file) => file.blob.size > max))
      throw new Friendly(
        `Photos can be up to ${config.limits.photoMegabytes} MB.`
      );
    const id = crypto.randomUUID();
    const sizes: { width: number; key: string }[] = [];
    try {
      const files = await Promise.all(
        known
          .sort((a, b) => a.width - b.width)
          .map(async ({ width, blob }) => ({
            width: Math.round(width),
            type: blob.type,
            bytes: new Uint8Array(await blob.arrayBuffer())
          }))
      );
      if (!files.every(({ bytes }) => looksLikeImage(bytes)))
        throw new Friendly('That file isn’t a photo this site can read.');
      for (const { width } of files) sizes.push({ width, key: `photos/${id}/${width}` });
      // Wait for all of them, so a failed one can't leave the others behind.
      const done = await Promise.allSettled(
        files.map(({ width, bytes, type }) =>
          env.STORAGE.put(`photos/${id}/${width}`, bytes.buffer as ArrayBuffer, {
            contentType: type
          })
        )
      );
      const failed = done.find((put) => put.status === 'rejected');
      if (failed) throw failed.reason;
    } catch (error) {
      if (sizes.length)
        await env.STORAGE.delete(sizes.map((size) => size.key)).catch(() => {});
      const code = getStorageErrorCode(error);
      if (code === 'StorageQuotaExceeded')
        throw new Friendly('Storage is full. Delete some files and try again.');
      if (code === 'FileTooLarge')
        throw new Friendly('This photo is too large for your plan.');
      throw error;
    }
    const [row] = await db
      .insert(photo)
      .values({
        id,
        alt: String(alt).trim().slice(0, 500),
        width: Math.round(width),
        height: Math.round(height),
        sizes
      })
      .returning();
    return toPhoto(row!);
  },

  async describePhoto({ id, alt }) {
    await db
      .update(photo)
      .set({ alt: String(alt).trim().slice(0, 500) })
      .where(eq(photo.id, String(id)));
    return null;
  },

  finishLayover: ({ words }) =>
    punch(0, words >= 0 ? 1 : 0),

  async listLetters() {
    const rows = await db
      .select()
      .from(reply)
      .orderBy(desc(reply.createdAt))
      .limit(500);
    return rows.map((row) => ({
      id: row.id,
      pieceSlug: row.pieceSlug,
      pieceTitle: row.pieceTitle,
      name: row.name,
      email: row.email,
      body: row.body,
      at: row.createdAt.getTime(),
      read: Boolean(row.readAt)
    }));
  },

  async markLetter({ id, read }) {
    await db
      .update(reply)
      .set({ readAt: read ? new Date() : null })
      .where(eq(reply.id, String(id)));
    return null;
  },

  async deleteLetter({ id }) {
    await db.delete(reply).where(eq(reply.id, String(id)));
    return null;
  },

  async listReaders() {
    const rows = await db
      .select()
      .from(reader)
      .orderBy(desc(reader.createdAt));
    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      status: row.status,
      at: (row.leftAt ?? row.confirmedAt ?? row.createdAt).getTime(),
      leftSinceExport: row.status === 'left' && Boolean(row.exportedAt)
    }));
  },

  async exportReaders() {
    // Marking and reading in 1 statement: someone who leaves in between can't
    // end up in the file.
    const rows = await db
      .update(reader)
      .set({ exportedAt: new Date() })
      .where(and(eq(reader.status, 'confirmed'), isNotNull(reader.confirmedAt)))
      .returning();
    rows.sort((a, b) => a.confirmedAt!.getTime() - b.confirmedAt!.getTime());
    return {
      csv: readersCsv(
        rows.map((row) => ({
          email: row.email,
          confirmedAt: row.confirmedAt!.getTime(),
          leaveUrl: siteUrl(`/readers/leave?key=${row.leaveToken}`)
        }))
      ),
      total: rows.length
    };
  },

  async importPieces({ pieces }) {
    if (!Array.isArray(pieces) || pieces.length > config.limits.importFiles)
      throw new Friendly(
        `Import up to ${config.limits.importFiles} files at a time.`
      );
    await syncTopics();
    const checked = pieces.map((item) => ({
      fields: checkFields(item),
      status: item.status === 'live' ? ('live' as const) : ('draft' as const),
      publishedAt: Number.isFinite(item.publishedAt) ? item.publishedAt : null
    }));
    for (const { fields, status, publishedAt } of checked) {
      const live = status === 'live' && publishedAt !== null;
      const id = crypto.randomUUID();
      const slug = await freeSlug(fields.slug || fields.title);
      await db.batch([
        db.insert(piece).values({
          id,
          ...fields,
          slug,
          status: live ? 'live' : 'draft',
          publishedAt: live ? new Date(publishedAt!) : null
        }),
        db.insert(version).values({
          pieceId: id,
          title: fields.title,
          body: fields.body,
          kind: 'kept'
        })
      ]);
    }
    return { added: checked.length };
  },

  async exportPieces() {
    const rows = await db.select().from(piece).orderBy(asc(piece.createdAt));
    const photos = await photosById(
      rows.flatMap((row) => [
        ...(row.photoId ? [row.photoId] : []),
        ...photoIds(row.body)
      ])
    );
    return {
      pieces: rows.map((row) => ({
        title: row.title,
        stop: row.stop,
        summary: row.summary,
        body: row.body,
        slug: row.slug,
        topicId: row.topicId ?? config.topics[0]!.id,
        photoId: row.photoId,
        showReplay: row.showReplay,
        status: row.status,
        publishedAt: row.publishedAt?.getTime() ?? null
      })),
      photos: [...photos.values()]
    };
  }
};

function looksLikeImage(b: Uint8Array): boolean {
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...b.slice(from, to));
  return (
    (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||
    (b[0] === 0x89 && ascii(1, 4) === 'PNG') ||
    (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP')
  );
}

export type WriterAction = keyof WriterApi;
export const writerActions = Object.keys(api) as WriterAction[];

/**
 * The one door into the writer's room. It checks for the owner first, every
 * time, so no action can be reached without that check.
 */
export async function runWriterAction(
  headers: Headers,
  action: string,
  input: unknown
): Promise<unknown> {
  await requireOwner(headers);
  if (!Object.hasOwn(api, action)) throw new Friendly('Unknown action.');
  const run = api[action as WriterAction] as (input: unknown) => Promise<unknown>;
  return run(input);
}

export type { PieceFields };
