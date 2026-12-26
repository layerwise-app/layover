import { config } from '~/config';
import { readersCsv } from '~/lib/csv';
import { slugify } from '~/lib/frontmatter';
import { Friendly } from '~/lib/friendly';
import { measure, photoIds } from '~/lib/markdown';
import { dayKey } from '~/lib/time';
import type {
  EditorPiece,
  Letter,
  Note,
  Photo,
  PieceFields,
  ReaderInfo,
  TicketInfo,
  VersionInfo,
  WriterApi
} from '~/lib/types';
import { checkFields, nextVersion } from '~/lib/versions';
import { getDemoPieces } from '~/lib/writer.functions';

/**
 * The demo of the writer's room. It does what the real one does, with the same
 * rules, but everything stays in this browser's IndexedDB.
 */

type StoredPiece = Omit<EditorPiece, 'photos'>;
type StoredVersion = VersionInfo & { pieceId: string; createdAt: number };
type StoredPhoto = Omit<Photo, 'sizes'> & {
  sizes: { width: number; url?: string; blob?: Blob }[];
};
type State = {
  pieces: StoredPiece[];
  versions: StoredVersion[];
  photos: StoredPhoto[];
  notes: (Note & { pieceId: string })[];
  letters: Letter[];
  readers: ReaderInfo[];
  tickets: TicketInfo[];
};

const DAY = 86_400_000;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('layover-demo', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('room');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function firstState(): Promise<State> {
  const now = Date.now();
  const seeds = await getDemoPieces();
  const photos: StoredPhoto[] = [];
  const pieces = seeds.map((seed, i): StoredPiece => {
    const { sample, ...fields } = seed;
    let photoId: string | null = null;
    if (sample) {
      photoId = crypto.randomUUID();
      photos.push({
        id: photoId,
        alt: sample.alt,
        width: sample.width,
        height: sample.height,
        sizes: [{ width: 1200, url: sample.url }]
      });
    }
    const at = seed.status === 'live' && seed.publishedAt! < now ? seed.publishedAt! : now - (i + 1) * 26 * 3_600_000;
    return {
      ...fields,
      photoId,
      id: crypto.randomUUID(),
      shareToken: null,
      rev: 1,
      createdAt: at,
      updatedAt: at
    };
  });
  const draft = pieces.find((piece) => piece.slug === 'dales-key') ?? pieces[0]!;
  return {
    pieces,
    photos,
    versions: pieces.flatMap((piece) => {
      const base = { pieceId: piece.id, title: piece.title, kind: 'auto' as const };
      const blocks = piece.body.split('\n\n');
      // The first draft shows 3 versions, so there is something to compare.
      const cuts = piece === draft ? [2, 4, blocks.length] : [blocks.length];
      return cuts.map((n, i) => {
        const body = blocks.slice(0, n).join('\n\n');
        const at = piece.updatedAt - (cuts.length - 1 - i) * 240_000;
        return { ...base, id: crypto.randomUUID(), body, at, createdAt: at, words: measure(body).words };
      });
    }),
    notes: [
      {
        id: crypto.randomUUID(),
        pieceId: draft.id,
        name: 'Tess',
        body: 'Leave the knee out, Mom. He reads these.',
        at: now - 5 * 3_600_000
      }
    ],
    letters: [
      {
        id: crypto.randomUUID(),
        pieceSlug: 'the-man-who-rides-with-a-cake',
        pieceTitle: 'The man who rides with a cake',
        name: 'Marguerite',
        email: 'marguerite@example.com',
        body: 'I worked at the dentist’s. It was a coconut cake and we did sing. We thought he had the wrong office, and nobody wanted to be the one to say so.\n\nPlease tell him the hygienist says hello.',
        at: now - 7 * 3_600_000,
        read: false
      },
      {
        id: crypto.randomUUID(),
        pieceSlug: 'fog-and-a-gentleman',
        pieceTitle: 'Fog, and a gentleman',
        name: 'Stan P.',
        email: null,
        body: 'That is my garbage can. Thank you for standing him up.',
        at: now - 2 * DAY,
        read: true
      }
    ],
    readers: [
      ['ruth@example.com', 'confirmed', 3],
      ['h.okafor@example.com', 'confirmed', 9],
      ['walt.and.june@example.com', 'confirmed', 31],
      ['new.reader@example.com', 'waiting', 0.2],
      ['moved.away@example.com', 'left', 12]
    ].map(([email, status, days]) => ({
      id: crypto.randomUUID(),
      email: email as string,
      status: status as ReaderInfo['status'],
      at: now - (days as number) * DAY,
      leftSinceExport: status === 'left'
    })),
    tickets: [1, 2, 4, 5, 6, 9, 11, 12].map((ago) => ({
      day: dayKey(now - ago * DAY),
      words: 140 + ((ago * 67) % 230),
      layovers: 1
    }))
  };
}

let queue: Promise<unknown> = Promise.resolve();

/** Reads the room, lets `change` edit it, and writes it back, 1 at a time. */
function room<T>(change: (state: State) => T): Promise<T> {
  const run = queue.then(async () => {
    const db = await openDb();
    try {
      const get = <R>(request: IDBRequest<R>) =>
        new Promise<R>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      const there = (await get(
        db.transaction('room').objectStore('room').getKey('state')
      )) as string | undefined;
      const seed = there ? null : await firstState();
      // 1 transaction for reading and writing, so 2 open tabs take turns.
      const work = db.transaction('room', 'readwrite');
      const store = work.objectStore('room');
      const state = ((await get(store.get('state'))) as State | undefined) ?? seed!;
      const result = change(state);
      store.put(state, 'state');
      await new Promise<void>((resolve, reject) => {
        work.oncomplete = () => resolve();
        work.onerror = () => reject(work.error);
        work.onabort = () => reject(work.error);
      });
      return result;
    } finally {
      db.close();
    }
  });
  queue = run.catch(() => {});
  return run;
}

export async function resetDemo(): Promise<void> {
  await queue;
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('layover-demo');
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}

const urls = new Map<string, string>();
const toPhoto = (photo: StoredPhoto): Photo => ({
  ...photo,
  sizes: photo.sizes.map(({ width, url, blob }) => {
    if (url) return { width, url };
    const key = `${photo.id}/${width}`;
    if (!urls.has(key)) urls.set(key, URL.createObjectURL(blob!));
    return { width, url: urls.get(key)! };
  })
});

const find = (state: State, id: string): StoredPiece => {
  const piece = state.pieces.find((p) => p.id === id);
  if (!piece) throw new Friendly('That piece isn’t here any more.');
  return piece;
};
const photosFor = (state: State, piece: PieceFields): Photo[] => {
  const ids = [...(piece.photoId ? [piece.photoId] : []), ...photoIds(piece.body)];
  return state.photos.filter((p) => ids.includes(p.id)).map(toPhoto);
};
const toEditor = (state: State, piece: StoredPiece): EditorPiece => ({
  ...piece,
  photos: photosFor(state, piece)
});
const freeSlug = (state: State, wanted: string, exceptId?: string): string => {
  const base = slugify(wanted);
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!state.pieces.some((p) => p.slug === slug && p.id !== exceptId)) return slug;
  }
};
const punch = (state: State, words: number, layovers: number): TicketInfo => {
  const day = dayKey(Date.now());
  let found = state.tickets.find((t) => t.day === day);
  if (!found) state.tickets.unshift((found = { day, words: 0, layovers: 0 }));
  found.words += words;
  found.layovers += layovers;
  return { ...found };
};
const addVersion = (
  state: State,
  piece: { id: string; title: string; body: string },
  kind: StoredVersion['kind'],
  at = Date.now()
) =>
  state.versions.push({
    id: crypto.randomUUID(),
    pieceId: piece.id,
    title: piece.title,
    body: piece.body,
    kind,
    at,
    createdAt: at,
    words: measure(piece.body).words
  });

export const demoApi: WriterApi = {
  desk: () =>
    room((state) => ({
      pieces: [...state.pieces]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((piece) => ({
          id: piece.id,
          slug: piece.slug,
          title: piece.title,
          stop: piece.stop,
          topicId: piece.topicId,
          status: piece.status,
          publishedAt: piece.publishedAt,
          updatedAt: piece.updatedAt,
          words: measure(piece.body).words,
          shared: Boolean(piece.shareToken),
          notes: state.notes.filter((n) => n.pieceId === piece.id).length
        })),
      tickets: [...state.tickets].sort((a, b) => b.day.localeCompare(a.day)),
      today: dayKey(Date.now()),
      unreadLetters: state.letters.filter((l) => !l.read).length,
      readers: state.readers.filter((r) => r.status === 'confirmed').length,
      samplesShowing: false
    })),
  getPiece: ({ id }) => room((state) => toEditor(state, find(state, id))),
  createPiece: () =>
    room((state) => {
      const id = crypto.randomUUID();
      const now = Date.now();
      state.pieces.push({
        id,
        title: '',
        stop: '',
        summary: '',
        body: '',
        slug: `draft-${id.slice(0, 8)}`,
        topicId: config.topics[0]!.id,
        photoId: null,
        showReplay: false,
        status: 'draft',
        publishedAt: null,
        shareToken: null,
        rev: 1,
        createdAt: now,
        updatedAt: now
      });
      return { id };
    }),
  savePiece: ({ id, rev, fields: input }) => {
    const fields = checkFields(input);
    return room((state) => {
      const piece = find(state, id);
      if (piece.rev !== rev) {
        if (piece.body !== fields.body || piece.title !== fields.title)
          addVersion(state, { id, ...fields }, 'tab');
        return { saved: false, current: toEditor(state, piece) };
      }
      const now = Date.now();
      if (piece.body !== fields.body || piece.title !== fields.title) {
        const last = state.versions
          .filter((v) => v.pieceId === id)
          .sort((a, b) => b.createdAt - a.createdAt)[0];
        if (nextVersion(last, now) === 'update')
          Object.assign(last!, {
            title: fields.title,
            body: fields.body,
            at: now,
            words: measure(fields.body).words
          });
        else addVersion(state, { id, ...fields }, 'auto', now);
        const words = measure(fields.body).words - measure(piece.body).words;
        if (words > 0) punch(state, words, 0);
      }
      const slug =
        fields.slug === piece.slug
          ? piece.status === 'draft' && fields.title !== piece.title
            ? freeSlug(state, fields.title || `draft-${id.slice(0, 8)}`, id)
            : piece.slug
          : freeSlug(state, fields.slug || fields.title, id);
      Object.assign(piece, fields, { slug, rev: piece.rev + 1, updatedAt: now });
      return { saved: true, rev: piece.rev, at: now, slug };
    });
  },
  publish: ({ id, at }) =>
    room((state) => {
      const piece = find(state, id);
      if (!piece.title.trim()) throw new Friendly('Give it a title first.');
      if (!piece.body.trim()) throw new Friendly('There’s nothing in it yet.');
      if (photosFor(state, piece).some((p) => !p.alt.trim()))
        throw new Friendly(
          'A photo has no description yet. Add 1 line about what it shows, for people who can’t see it.'
        );
      if (/^draft-[0-9a-f]{8}$/.test(piece.slug))
        piece.slug = freeSlug(state, piece.title, id);
      piece.status = 'live';
      piece.publishedAt = at ?? Date.now();
      piece.rev += 1;
      return toEditor(state, piece);
    }),
  unpublish: ({ id }) =>
    room((state) => {
      const piece = find(state, id);
      Object.assign(piece, { status: 'draft', publishedAt: null, rev: piece.rev + 1 });
      return toEditor(state, piece);
    }),
  deletePiece: ({ id }) =>
    room((state) => {
      state.pieces = state.pieces.filter((p) => p.id !== id);
      state.versions = state.versions.filter((v) => v.pieceId !== id);
      state.notes = state.notes.filter((n) => n.pieceId !== id);
      return null;
    }),
  listVersions: ({ id }) =>
    room((state) =>
      state.versions
        .filter((v) => v.pieceId === id)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((v) => ({ id: v.id, title: v.title, body: v.body, kind: v.kind, at: v.at, words: v.words }))
    ),
  restoreVersion: ({ id, versionId }) =>
    room((state) => {
      const piece = find(state, id);
      const old = state.versions.find((v) => v.id === versionId && v.pieceId === id);
      if (!old) throw new Friendly('That version isn’t here any more.');
      const now = Date.now();
      addVersion(state, piece, 'kept', now);
      addVersion(state, { id, title: old.title, body: old.body }, 'auto', now + 1);
      Object.assign(piece, { title: old.title, body: old.body, rev: piece.rev + 1, updatedAt: now });
      return toEditor(state, piece);
    }),
  shareDraft: () =>
    Promise.reject(
      new Friendly(
        'Draft links need a real room, since this demo never leaves your browser.'
      )
    ),
  listNotes: ({ id }) =>
    room((state) => state.notes.filter((n) => n.pieceId === id).map(({ id: noteId, name, body, at }) => ({ id: noteId, name, body, at }))),
  deleteNote: ({ id }) =>
    room((state) => {
      state.notes = state.notes.filter((n) => n.id !== id);
      return null;
    }),
  addPhoto: ({ alt, width, height, files }) =>
    room((state) => {
      const photo: StoredPhoto = {
        id: crypto.randomUUID(),
        alt: alt.trim(),
        width,
        height,
        // 1 size is enough for a page only you can see.
        sizes: files.slice(-1)
      };
      state.photos.push(photo);
      return toPhoto(photo);
    }),
  describePhoto: ({ id, alt }) =>
    room((state) => {
      const photo = state.photos.find((p) => p.id === id);
      if (photo) photo.alt = alt.trim();
      return null;
    }),
  finishLayover: () => room((state) => punch(state, 0, 1)),
  listLetters: () => room((state) => [...state.letters].sort((a, b) => b.at - a.at)),
  markLetter: ({ id, read }) =>
    room((state) => {
      const letter = state.letters.find((l) => l.id === id);
      if (letter) letter.read = read;
      return null;
    }),
  deleteLetter: ({ id }) =>
    room((state) => {
      state.letters = state.letters.filter((l) => l.id !== id);
      return null;
    }),
  listReaders: () => room((state) => [...state.readers].sort((a, b) => b.at - a.at)),
  exportReaders: () =>
    room((state) => {
      const rows = state.readers.filter((r) => r.status === 'confirmed');
      return {
        total: rows.length,
        csv: readersCsv(
          rows.map((r) => ({
            email: r.email,
            confirmedAt: r.at,
            leaveUrl: `${location.origin}/readers/leave?key=demo`
          }))
        )
      };
    }),
  importPieces: ({ pieces }) =>
    room((state) => {
      for (const item of pieces) {
        const fields = checkFields(item);
        const id = crypto.randomUUID();
        const live = item.status === 'live' && item.publishedAt !== null;
        const now = Date.now();
        state.pieces.push({
          ...fields,
          id,
          slug: freeSlug(state, fields.slug || fields.title),
          status: live ? 'live' : 'draft',
          publishedAt: live ? item.publishedAt : null,
          shareToken: null,
          rev: 1,
          createdAt: now,
          updatedAt: now
        });
        addVersion(state, { id, ...fields }, 'kept', now);
      }
      return { added: pieces.length };
    }),
  exportPieces: () =>
    room((state) => ({
      pieces: state.pieces.map(
        ({ title, stop, summary, body, slug, topicId, photoId, showReplay, status, publishedAt }) => ({
          title, stop, summary, body, slug, topicId, photoId, showReplay, status, publishedAt
        })
      ),
      photos: state.photos.map(toPhoto)
    }))
};
