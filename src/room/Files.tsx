import { useRef, useState } from 'react';
import { config } from '~/config';
import {
  openZip,
  readFiles,
  withPhotoIds,
  writeArchive,
  type ArchiveFile,
  type FoundPiece
} from '~/lib/archive';
import { count, dayKey, formatDate } from '~/lib/time';
import type { ImportPiece } from '~/lib/types';
import { useRoom } from '~/room/api';
import { download } from '~/room/download';
import { preparePhoto } from '~/room/photoFile';

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
};
const typeOf = (path: string) => TYPES[path.split('.').pop()!.toLowerCase()] ?? '';
const messageOf = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'That didn’t work.';

type Found = { files: ArchiveFile[]; pieces: FoundPiece[]; problems: string[] };

export function Files() {
  return (
    <div className='room-page'>
      <h1 className='big'>Files</h1>
      <div className='files'>
        <Import />
        <Export />
      </div>
    </div>
  );
}

function Import() {
  const { api } = useRoom();
  const [found, setFound] = useState<Found | null>(null);
  const [asDrafts, setAsDrafts] = useState(false);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');
  const zip = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);

  const read = async (list: FileList | null) => {
    if (!list?.length) return;
    setProblem('');
    setDone('');
    setFound(null);
    setBusy('Reading');
    try {
      const files: ArchiveFile[] = [];
      for (const file of list) {
        const path = file.webkitRelativePath || file.name;
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (/\.zip$/i.test(path)) files.push(...openZip(bytes));
        else files.push({ path, bytes });
      }
      setFound({ files, ...readFiles(files) });
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy('');
    if (zip.current) zip.current.value = '';
    if (folder.current) folder.current.value = '';
  };

  const bring = async () => {
    if (!found) return;
    setProblem('');
    const ids = new Map<string, string>();
    const lost: string[] = [];
    const upload = async (path: string, alt: string) => {
      const known = ids.get(path);
      if (known) return known;
      const file = found.files.find((f) => f.path === path)!;
      try {
        const ready = await preparePhoto(
          new Blob([file.bytes as Uint8Array<ArrayBuffer>], { type: typeOf(path) })
        );
        const { id } = await api.addPhoto({ alt, ...ready });
        ids.set(path, id);
        return id;
      } catch (error) {
        lost.push(`${path}: ${messageOf(error)}`);
        return null;
      }
    };
    try {
      let n = 0;
      for (const piece of found.pieces) {
        setBusy(`Bringing in ${++n} of ${found.pieces.length}`);
        const bySource = new Map<string, string>();
        for (const photo of piece.photos) {
          const id = await upload(photo.path, photo.alt);
          if (id) bySource.set(photo.source, id);
        }
        const { leadPhoto, leadAlt, photos: _, ...rest } = piece;
        const item: ImportPiece = {
          ...rest,
          photoId: leadPhoto ? await upload(leadPhoto, leadAlt) : null,
          body: withPhotoIds(piece.body, bySource),
          ...(asDrafts ? { status: 'draft' as const, publishedAt: null } : {})
        };
        await api.importPieces({ pieces: [item] });
      }
      setDone(
        `${count(found.pieces.length, 'piece')} came in.${lost.length ? ` These photos didn’t: ${lost.join(' ')}` : ''}`
      );
      setFound(null);
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy('');
  };

  const live = found?.pieces.filter((p) => p.status === 'live').length ?? 0;
  return (
    <section aria-labelledby='import-title'>
      <h2 id='import-title'>Bring pieces in</h2>
      <p>
        A zip or a folder of Markdown files, with their photos beside them. You’ll
        see what’s in it before anything is added.
      </p>
      <div className='btn-row'>
        <button type='button' className='btn' disabled={Boolean(busy)} onClick={() => zip.current?.click()}>
          Choose a zip or files
        </button>
        <button type='button' className='btn plain' disabled={Boolean(busy)} onClick={() => folder.current?.click()}>
          Choose a folder
        </button>
        <input ref={zip} type='file' hidden multiple accept='.zip,.md,.markdown,.jpg,.jpeg,.png,.webp' data-testid='import-zip' onChange={(e) => void read(e.target.files)} />
        <input ref={folder} type='file' hidden {...{ webkitdirectory: '' }} onChange={(e) => void read(e.target.files)} />
      </div>
      <p role='status'>{busy || done}</p>
      {problem ? (
        <p className='problem' role='alert'>
          {problem}
        </p>
      ) : null}
      {found ? (
        <div className='found'>
          {found.pieces.length ? (
            <>
              <h3>{count(found.pieces.length, 'piece')} found</h3>
              <ul>
                {found.pieces.map((piece, i) => (
                  <li key={i}>
                    <b>{piece.title}</b>
                    <span>
                      {piece.status === 'live' && !asDrafts
                        ? formatDate(piece.publishedAt!)
                        : 'Draft'}
                      {piece.photos.length + (piece.leadPhoto ? 1 : 0)
                        ? `, ${count(piece.photos.length + (piece.leadPhoto ? 1 : 0), 'photo')}`
                        : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {found.problems.map((text) => (
            <p key={text} className='hint'>
              {text}
            </p>
          ))}
          {live ? (
            <label className='check'>
              <input type='checkbox' checked={asDrafts} onChange={(e) => setAsDrafts(e.target.checked)} />
              Bring everything in as drafts. Otherwise {count(live, 'piece')} with a
              date and “published” in the file {live === 1 ? 'goes' : 'go'} on the line.
            </label>
          ) : null}
          {found.pieces.length ? (
            <button type='button' className='btn' disabled={Boolean(busy)} onClick={() => void bring()}>
              Bring {found.pieces.length === 1 ? 'it' : 'them'} in
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function Export() {
  const { api } = useRoom();
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setSaid('Packing');
    try {
      const { pieces, photos } = await api.exportPieces(null);
      const files = [];
      const lost: string[] = [];
      for (const photo of photos) {
        const response = await fetch(photo.sizes.at(-1)!.url);
        if (!response.ok) {
          lost.push(photo.alt || photo.id);
          continue;
        }
        const blob = await response.blob();
        files.push({ id: photo.id, alt: photo.alt, type: blob.type, bytes: new Uint8Array(await blob.arrayBuffer()) });
      }
      const zip = writeArchive(pieces, files);
      download(`${config.name.toLowerCase()}-${dayKey(Date.now())}.zip`, zip as Uint8Array<ArrayBuffer>, 'application/zip');
      setSaid(
        `Saved ${count(pieces.length, 'piece')} and ${count(files.length, 'photo')}.${lost.length ? ` ${count(lost.length, 'photo')} couldn’t be read: ${lost.join(', ')}.` : ''}`
      );
    } catch (error) {
      setSaid(messageOf(error));
    }
    setBusy(false);
  };
  return (
    <section aria-labelledby='export-title'>
      <h2 id='export-title'>Take everything out</h2>
      <p>
        1 zip with every piece as a Markdown file, drafts included, and every photo.
        It can be brought back in as it is, here or somewhere else.
      </p>
      <div className='btn-row'>
        <button type='button' className='btn' disabled={busy} onClick={() => void run()}>
          Export everything
        </button>
      </div>
      <p role='status'>{said}</p>
    </section>
  );
}
