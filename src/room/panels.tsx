import { useEffect, useMemo, useRef, useState } from 'react';
import { config } from '~/config';
import { Field, Mark } from '~/components/Bits';
import { diffWords } from '~/lib/diff';
import { emailCopy } from '~/lib/emailcopy';
import { count, formatDate, formatDay, formatTime, fromLocalStamp, localStamp } from '~/lib/time';
import type { EditorPiece, Photo, PieceFields, VersionInfo } from '~/lib/types';
import { useRoom } from '~/room/api';
import { Panel } from '~/room/Panel';
import { useLoad } from '~/room/useLoad';

const messageOf = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'That didn’t work. Try again.';

export function DetailsPanel({
  piece,
  lead,
  notice,
  onClose,
  onChange,
  onDescribe,
  onPhoto,
  onDelete
}: {
  piece: EditorPiece;
  lead: Photo | null;
  notice: string;
  onClose: () => void;
  onChange: (fields: Partial<PieceFields>) => void;
  onDescribe: (id: string, alt: string) => void;
  onPhoto: (file: File) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [slug, setSlug] = useState(piece.slug);
  const [problem, setProblem] = useState('');
  useEffect(() => setSlug(piece.slug), [piece.slug]);
  return (
    <Panel title='Details' onClose={onClose}>
      <div className='panel-body'>
        <Field label='Stop' hint='Where on the route it happens, like “Bakery corner.”'>
          {(props) => (
            <input {...props} maxLength={80} value={piece.stop} onChange={(e) => onChange({ stop: e.target.value })} />
          )}
        </Field>
        <fieldset className='topics'>
          <legend>Branch</legend>
          {config.topics.map((topic) => (
            <label key={topic.id}>
              <input
                type='radio'
                name='topic'
                checked={piece.topicId === topic.id}
                onChange={() => onChange({ topicId: topic.id })}
              />
              <span>
                <Mark shape={topic.mark} /> {topic.name}
              </span>
            </label>
          ))}
        </fieldset>
        <Field label='1 or 2 sentences about it' hint='For lists, search results, and link previews. Left empty, the first words are used.'>
          {(props) => (
            <textarea {...props} rows={3} maxLength={300} value={piece.summary} onChange={(e) => onChange({ summary: e.target.value })} />
          )}
        </Field>
        <div className='field'>
          <span>Photo at the top</span>
          {lead ? (
            <>
              <img className='lead-preview' src={lead.sizes.at(-1)!.url} alt={lead.alt} width={lead.width} height={lead.height} />
              <Field label='What does it show?' hint='1 line, for people who can’t see it. A photo needs this before the piece can go out.'>
                {(props) => (
                  <input
                    {...props}
                    key={lead.id}
                    defaultValue={lead.alt}
                    maxLength={500}
                    onBlur={(e) => e.target.value !== lead.alt && onDescribe(lead.id, e.target.value)}
                  />
                )}
              </Field>
            </>
          ) : null}
          <div className='btn-row'>
            <button type='button' className='btn small plain' onClick={() => file.current?.click()}>
              {lead ? 'Choose a different photo' : 'Choose a photo'}
            </button>
            {lead ? (
              <button type='button' className='textlink' onClick={() => onChange({ photoId: null })}>
                Remove it
              </button>
            ) : null}
          </div>
          <input
            ref={file}
            type='file'
            hidden
            accept='image/jpeg,image/png,image/webp'
            data-testid='lead-file'
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = '';
              if (picked) void onPhoto(picked);
            }}
          />
          <p className='hint'>
            {notice ||
              `JPEG, PNG, or WebP, up to ${config.limits.photoMegabytes} MB. It’s resized here, and where it was taken is removed.`}
          </p>
        </div>
        <Field label='Address' hint={`It ends up at /pieces/${slug || 'your-title'}. Changing it breaks old links.`}>
          {(props) => (
            <input
              {...props}
              value={slug}
              maxLength={80}
              onChange={(e) => setSlug(e.target.value)}
              onBlur={() => slug.trim() && slug !== piece.slug && onChange({ slug })}
            />
          )}
        </Field>
        {problem ? (
          <p className='problem' role='alert'>
            {problem}
          </p>
        ) : null}
        <button
          type='button'
          className='btn small plain danger'
          onClick={() => {
            if (!window.confirm(`Delete “${piece.title || 'this piece'}” and all its versions? It can’t be brought back.`)) return;
            onDelete().catch((error: unknown) => setProblem(messageOf(error)));
          }}
        >
          Delete this piece
        </button>
      </div>
    </Panel>
  );
}

export function PublishPanel({
  piece,
  onClose,
  onDetails,
  onPublish,
  onUnpublish,
  onShare,
  onReplay
}: {
  piece: EditorPiece;
  onClose: () => void;
  onDetails: () => void;
  onPublish: (at: number | null) => Promise<void>;
  onUnpublish: () => Promise<void>;
  onShare: (on: boolean) => Promise<void>;
  onReplay: (on: boolean) => void;
}) {
  const { demo } = useRoom();
  const live = piece.status === 'live';
  const ahead = live && piece.publishedAt! > Date.now();
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [date, setDate] = useState(() =>
    localStamp(piece.publishedAt && ahead ? piece.publishedAt : Date.now() + 86_400_000)
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [justOut, setJustOut] = useState(false);
  const run = async (work: () => Promise<void>, after?: () => void) => {
    setBusy(true);
    setProblem('');
    try {
      await work();
      after?.();
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  };
  const publish = () => {
    if (when === 'now') return run(() => onPublish(null), () => setJustOut(true));
    const at = fromLocalStamp(date);
    if (at === null) return setProblem('That date doesn’t work. Pick another one.');
    if (at <= Date.now())
      return setProblem('That time has passed. Pick a later one, or publish now.');
    return run(() => onPublish(at));
  };
  const link = piece.shareToken ? `${location.origin}/draft/${piece.shareToken}` : '';

  return (
    <Panel title={justOut ? 'It’s out' : ahead ? 'Scheduled' : live ? 'Published' : 'Publish'} onClose={onClose}>
      <div className='panel-body'>
        {justOut ? (
          <div className='grown' role='status'>
            <svg viewBox='0 0 480 90' aria-hidden='true'>
              <path d='M480 60H250' />
              <path className='new-track' d='M250 60H170L130 30H60' pathLength={1} />
              <circle cx='300' cy='60' r='11' />
              <circle cx='420' cy='60' r='11' />
              <circle className='new-stop' cx='60' cy='30' r='17' />
            </svg>
            <p>
              “{piece.title}” is the newest stop on the line.{' '}
              {demo ? 'In a real room, readers would see it now.' : null}
            </p>
            {demo ? null : (
              <div className='btn-row'>
                <a className='btn small' href={`/pieces/${piece.slug}`}>
                  See it
                </a>
                <a className='textlink' href='/line'>
                  See the line
                </a>
              </div>
            )}
          </div>
        ) : live ? (
          <div>
            <p>
              {ahead
                ? `This goes out on ${formatDate(piece.publishedAt!)} at ${formatTime(piece.publishedAt!)}, ${config.writer.city} time. Until then nobody can see it anywhere.`
                : `Out since ${formatDate(piece.publishedAt!)}, ${formatTime(piece.publishedAt!)}.`}
            </p>
            <div className='btn-row' style={{ marginTop: 16 }}>
              {ahead ? (
                <button type='button' className='btn small' disabled={busy} onClick={() => void run(() => onPublish(null), () => setJustOut(true))}>
                  Publish now instead
                </button>
              ) : demo ? null : (
                <a className='btn small' href={`/pieces/${piece.slug}`}>
                  See it
                </a>
              )}
              <button type='button' className='btn small plain' disabled={busy} onClick={() => void run(onUnpublish)}>
                Make it a draft again
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void publish();
            }}
          >
            <fieldset className='topics when-choice'>
              <legend className='sr'>When</legend>
              <label>
                <input type='radio' name='when' checked={when === 'now'} onChange={() => setWhen('now')} />
                <span>Now</span>
              </label>
              <label>
                <input type='radio' name='when' checked={when === 'later'} onChange={() => setWhen('later')} />
                <span>On a date</span>
              </label>
            </fieldset>
            {when === 'later' ? (
              <Field label='Date and time' hint={`${config.writer.city} time. Nobody can see it anywhere until then.`}>
                {(props) => (
                  <input {...props} type='datetime-local' required value={date} onChange={(e) => setDate(e.target.value)} />
                )}
              </Field>
            ) : null}
            <p className='hint' style={{ margin: '14px 0' }}>
              {piece.stop ? `Stop: ${piece.stop}. ` : 'It has no stop yet. '}
              <button type='button' className='textlink' onClick={onDetails}>
                Change the details
              </button>
            </p>
            <button className='btn' disabled={busy}>
              {busy ? 'Working' : when === 'now' ? 'Publish it' : 'Set the time'}
            </button>
          </form>
        )}
        {problem ? (
          <p className='problem' role='alert'>
            {problem}
          </p>
        ) : null}

        {config.parts.replay ? (
          <label className='check'>
            <input type='checkbox' checked={piece.showReplay} onChange={(e) => onReplay(e.target.checked)} />
            <span>
              <b>Show how it was written</b>
              <br />
              Readers can replay the saved versions of this piece, up to when it went
              out, in 20 seconds. That includes what you cut.
            </span>
          </label>
        ) : null}

        {config.parts.draftLinks && !justOut ? (
          <section>
            <h3>Show someone first</h3>
            <p className='hint' style={{ margin: '4px 0 12px' }}>
              A private link to this page as it is, with room for comments. Search
              engines are told to stay out, and you can turn it off.
            </p>
            {link ? (
              <div className='share'>
                <input className='box' readOnly value={link} aria-label='Draft link' onFocus={(e) => e.target.select()} />
                <CopyButton text={link} label='Copy the link' />
                <button type='button' className='textlink' disabled={busy} onClick={() => void run(() => onShare(false))}>
                  Turn it off
                </button>
              </div>
            ) : (
              <button type='button' className='btn small plain' disabled={busy} onClick={() => void run(() => onShare(true))}>
                Make a link
              </button>
            )}
          </section>
        ) : null}
      </div>
    </Panel>
  );
}

function CopyButton({ text, label, main = false }: { text: string; label: string; main?: boolean }) {
  const [said, setSaid] = useState('');
  return (
    <button
      type='button'
      className={main ? 'btn' : 'btn small plain'}
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setSaid('Copied'),
          () => setSaid('Couldn’t copy')
        );
        setTimeout(() => setSaid(''), 2200);
      }}
    >
      <span aria-live='polite'>{said || label}</span>
    </button>
  );
}

const KIND = {
  auto: '',
  kept: 'Kept before a change',
  tab: 'From another tab'
};

export function VersionsPanel({
  piece,
  before,
  onClose,
  onRestore
}: {
  piece: EditorPiece;
  before: () => Promise<void>;
  onClose: () => void;
  onRestore: (id: string) => Promise<void>;
}) {
  const { api } = useRoom();
  const { data, problem } = useLoad(async () => {
    await before();
    return api.listVersions({ id: piece.id });
  });
  const [picked, setPicked] = useState<string | null>(null);
  const [mode, setMode] = useState<'now' | 'previous'>('now');
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  // Start on the newest version that differs from the page.
  const start = data?.findIndex((v) => v.body !== piece.body || v.title !== piece.title) ?? 0;
  const index = data
    ? Math.max(0, picked ? data.findIndex((v) => v.id === picked) : start)
    : 0;
  const version: VersionInfo | undefined = data?.[index];
  const other = data?.[index + 1];
  const parts = useMemo(() => {
    if (!version) return [];
    return mode === 'now'
      ? diffWords(`${version.title}\n\n${version.body}`, `${piece.title}\n\n${piece.body}`)
      : diffWords(other ? `${other.title}\n\n${other.body}` : '', `${version.title}\n\n${version.body}`);
  }, [version, other, mode, piece.title, piece.body]);
  const changed = parts.some((part) => part.type !== 'same');

  return (
    <Panel title='Versions' onClose={onClose} wide>
      {problem ? (
        <p className='problem' role='alert'>
          {problem}
        </p>
      ) : !data ? (
        <p role='status'>Getting the versions</p>
      ) : !version ? (
        <p>
          Nothing is saved yet. Once you write, a version is kept for every{' '}
          {config.limits.versionSeconds} seconds of it.
        </p>
      ) : (
        <div className='versions'>
          <ol aria-label='Saved versions, newest first'>
            {data.map((v, i) => (
              <li key={v.id}>
                <button type='button' aria-pressed={i === index} onClick={() => setPicked(v.id)}>
                  <b>{formatTime(v.at)}</b>
                  <span>
                    {formatDay(v.at)}, {count(v.words, 'word')}
                  </span>
                  {KIND[v.kind] ? <em>{KIND[v.kind]}</em> : null}
                </button>
              </li>
            ))}
          </ol>
          <div>
            <div className='versions-bar'>
              <fieldset className='topics'>
                <legend className='sr'>Compare with</legend>
                <label>
                  <input type='radio' name='mode' checked={mode === 'now'} onChange={() => setMode('now')} />
                  <span>What changed since</span>
                </label>
                <label>
                  <input type='radio' name='mode' checked={mode === 'previous'} onChange={() => setMode('previous')} />
                  <span>What it changed</span>
                </label>
              </fieldset>
              <button
                type='button'
                className='btn small'
                disabled={busy || (version.body === piece.body && version.title === piece.title)}
                onClick={() => {
                  setBusy(true);
                  onRestore(version.id).catch((error: unknown) => {
                    setFailed(messageOf(error));
                    setBusy(false);
                  });
                }}
              >
                Go back to this one
              </button>
            </div>
            {failed ? (
              <p className='problem' role='alert'>
                {failed}
              </p>
            ) : null}
            {changed ? null : <p className='hint' style={{ marginBottom: 12 }}>These 2 are the same.</p>}
            <div className='compare replay' tabIndex={0}>
              {parts.map((part, i) =>
                part.type === 'add' ? (
                  <ins key={i}>{part.text}</ins>
                ) : part.type === 'cut' ? (
                  <del key={i}>{part.text}</del>
                ) : (
                  <span key={i}>{part.text}</span>
                )
              )}
            </div>
            <p className='hint'>
              Orange words were added, and struck words were cut. Going back keeps the
              page as it is now in this list.
            </p>
          </div>
        </div>
      )}
    </Panel>
  );
}

export function NotesPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { api } = useRoom();
  const { data, problem, reload } = useLoad(() => api.listNotes({ id }));
  return (
    <Panel title='Comments' onClose={onClose}>
      {problem ? (
        <p className='problem' role='alert'>
          {problem}
        </p>
      ) : !data ? (
        <p role='status'>Getting the comments</p>
      ) : data.length === 0 ? (
        <p>Nobody has written anything yet. Comments from the draft link land here.</p>
      ) : (
        <ul className='notes'>
          {data.map((note) => (
            <li key={note.id}>
              <p>
                <b>{note.name}</b>, {formatDay(note.at)}, {formatTime(note.at)}
              </p>
              <p className='note-text'>{note.body}</p>
              <button
                type='button'
                className='textlink'
                onClick={() => void api.deleteNote({ id: note.id }).then(reload, reload)}
              >
                Done with this one
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function EmailPanel({
  piece,
  lead,
  photos,
  onClose
}: {
  piece: EditorPiece;
  lead: Photo | null;
  photos: Photo[];
  onClose: () => void;
}) {
  const origin = config.url || location.origin;
  const at = piece.publishedAt ?? Date.now();
  const copy = useMemo(
    () => emailCopy({ ...piece, at, photo: lead, photos }, origin),
    [piece, at, lead, photos, origin]
  );
  const out = piece.status === 'live' && piece.publishedAt! <= Date.now();
  return (
    <Panel title='Copy for your email tool' onClose={onClose} wide>
      <div className='email-copy'>
        <div>
          <p>
            <b>This site doesn’t send this.</b> Copy the piece, paste it into the email
            tool you use, and send it from there to the readers you exported.
          </p>
          {out ? null : (
            <p className='hint'>
              This piece isn’t out yet, so its link and photos won’t open for readers
              until it is.
            </p>
          )}
          <div className='btn-row'>
            <CopyButton text={copy.html} label='Copy the HTML' main />
            <CopyButton text={copy.text} label='Copy the plain text' />
          </div>
          <h3>Plain text</h3>
          <pre tabIndex={0}>{copy.text}</pre>
        </div>
        <iframe title='The email at phone width' sandbox='' srcDoc={copy.html} />
      </div>
    </Panel>
  );
}
