import { Extension, textInputRule, type NodeViewProps } from '@tiptap/core';
import Placeholder from '@tiptap/extension-placeholder';
import { Slice } from '@tiptap/pm/model';
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  useEditorState,
  type Editor
} from '@tiptap/react';
import { useNavigate } from '@tanstack/react-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { config } from '~/config';
import { ServiceSwitch } from '~/components/Folder';
import { curly, measure } from '~/lib/markdown';
import { formatDate, formatTime, count } from '~/lib/time';
import type { EditorPiece, Photo, PieceFields } from '~/lib/types';
import { useRoom } from '~/room/api';
import { DetailsPanel, EmailPanel, NotesPanel, PublishPanel, VersionsPanel } from '~/room/panels';
import { preparePhoto } from '~/room/photoFile';
import {
  baseExtensions,
  cleanPastedHtml,
  Footnote,
  fromMarkdown,
  looksLikeMarkdown,
  PhotoBlock,
  Pull,
  toMarkdown
} from '~/room/schema';
import { pickFields, readBackup, useAutosave, type SaveState } from '~/room/useAutosave';
import { useLoad } from '~/room/useLoad';
import { RoomLink, Trouble, waiting } from '~/room/WritersRoom';

/** Photos this page knows, for drawing them inside the editor. */
const Photos = createContext<{
  photos: Photo[];
  describe: (id: string, alt: string) => void;
}>({ photos: [], describe: () => {} });

export function WritingPage({ id }: { id: string }) {
  const { api } = useRoom();
  const { data, problem, reload, setData } = useLoad(() => api.getPiece({ id }));
  const [round, setRound] = useState(0);
  if (problem)
    return (
      <div className='folder'>
        <main className='sheet'>
          <Trouble text={problem} retry={() => void reload()} />
        </main>
      </div>
    );
  if (!data)
    return (
      <div className='folder'>
        <main className='sheet'>{waiting}</main>
      </div>
    );
  return (
    <Writing
      key={round}
      piece={data}
      replace={(next) => {
        setData(next);
        setRound(round + 1);
      }}
    />
  );
}

type PanelName = 'details' | 'publish' | 'versions' | 'notes' | 'email';

function Writing({
  piece: loaded,
  replace
}: {
  piece: EditorPiece;
  replace: (piece: EditorPiece) => void;
}) {
  const { api, base } = useRoom();
  const navigate = useNavigate();

  // Text that never reached the server last time comes first.
  const [start] = useState(() => {
    const backup = readBackup(base, loaded.id);
    const fields = pickFields(loaded);
    if (!backup || JSON.stringify(backup.fields) === JSON.stringify(fields))
      return { fields, rescued: false, rev: loaded.rev };
    // Saving with the old number lets the server notice a newer copy.
    return { fields: { ...fields, ...backup.fields }, rescued: true, rev: backup.rev };
  });
  const [piece, setPiece] = useState<EditorPiece>({ ...loaded, ...start.fields });
  const [photos, setPhotos] = useState<Photo[]>(loaded.photos);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [notice, setNotice] = useState(
    start.rescued ? 'Brought back what you wrote here before the connection dropped.' : ''
  );
  const [layover, setLayover] = useState(false);

  const autosave = useAutosave({
    api,
    base,
    piece: { ...loaded, rev: start.rev },
    onSlug: (slug) => setPiece((old) => ({ ...old, slug })),
    onOther: () => void api.getPiece({ id: loaded.id }).then(replace, () => {})
  });
  const { change, save, latest } = autosave;

  const update = useCallback(
    (fields: Partial<PieceFields>) => {
      setPiece((old) => ({ ...old, ...fields }));
      change(fields);
    },
    [change]
  );
  useEffect(() => {
    if (start.rescued) change(start.fields);
    // Only once, for what was found when the page opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const describe = useCallback(
    (photoId: string, alt: string) => {
      setPhotos((old) => old.map((p) => (p.id === photoId ? { ...p, alt } : p)));
      void api.describePhoto({ id: photoId, alt }).catch(() => {
        setNotice('The photo description didn’t save. Try it again.');
      });
    },
    [api]
  );
  const addPhoto = useCallback(
    async (file: Blob, alt = ''): Promise<Photo | null> => {
      setNotice('Adding the photo');
      try {
        const photo = await api.addPhoto({ alt, ...(await preparePhoto(file)) });
        setPhotos((old) => [...old, photo]);
        setNotice('');
        return photo;
      } catch (error) {
        setNotice(
          error instanceof Error && error.message
            ? error.message
            : 'The photo didn’t go through. Try again.'
        );
        return null;
      }
    },
    [api]
  );

  const addPhotoRef = useRef(addPhoto);
  addPhotoRef.current = addPhoto;
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    extensions: useMemo(() => editorExtensions(), []),
    content: useMemo(() => fromMarkdown(start.fields.body).toJSON(), [start]),
    editorProps: {
      attributes: {
        class: 'prose',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'The piece'
      },
      transformPastedHTML: cleanPastedHtml,
      clipboardTextParser: (text, $context, plain, view) => {
        if (plain || !looksLikeMarkdown(text)) {
          const { schema } = view.state;
          const lines = text.replace(/\r\n?/g, '\n').split(/\n{2,}/);
          const doc = schema.nodes.doc!.create(
            null,
            lines.map((line) =>
              schema.nodes.paragraph!.create(null, line.trim() ? schema.text(line.trim().replace(/\n/g, ' ')) : null)
            )
          );
          return Slice.maxOpen(doc.content);
        }
        // Read it with this editor's own schema.
        return Slice.maxOpen(
          view.state.schema.nodeFromJSON(fromMarkdown(text).toJSON()).content
        );
      },
      handlePaste: (view, event) => dropPhotos(event.clipboardData, (src, alt) => insertPhoto(view.state.selection.to, src, alt)),
      handleDrop: (view, event) => {
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        const took = dropPhotos(event.dataTransfer, (src, alt) => insertPhoto(at?.pos ?? view.state.selection.to, src, alt));
        if (took) event.preventDefault();
        return took;
      }
    },
    onUpdate: ({ editor: now }) => update({ body: toMarkdown(now.state.doc) })
  });
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;

  const insertPhoto = (at: number, src: string, alt: string) =>
    editorRef.current
      ?.chain()
      .focus()
      .insertContentAt(at, { type: 'photo', attrs: { src: `photo:${src}`, alt, caption: '' } })
      .run();
  const dropPhotos = (
    data: DataTransfer | null,
    place: (id: string, alt: string) => void
  ): boolean => {
    const files = [...(data?.files ?? [])].filter((file) => file.type.startsWith('image/'));
    // A document with pictures in it also carries HTML; its text matters more.
    if (!files.length || data?.getData('text/html')) return false;
    void (async () => {
      for (const file of files) {
        const photo = await addPhotoRef.current(file);
        if (photo) place(photo.id, photo.alt);
      }
    })();
    return true;
  };

  const { words } = useMemo(() => measure(piece.body), [piece.body]);
  const title = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = title.current;
    if (!el) return;
    const fit = () => {
      el.style.height = '0';
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    void document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [piece.title, layover]);

  // The desk's "Start a layover" opens the page with the clock running.
  useEffect(() => {
    if (sessionStorage.getItem('layover:start') === loaded.id) {
      sessionStorage.removeItem('layover:start');
      setLayover(true);
    }
    if (!loaded.title) title.current?.focus();
  }, [loaded]);

  /** Anything that changes the piece on the server waits for the text first. */
  const settled = async <T,>(run: () => Promise<T>): Promise<T> => {
    await save();
    return run();
  };
  const take = (next: EditorPiece) => {
    autosave.accept(next);
    setPiece(next);
    setPhotos(next.photos);
  };

  const live = piece.status === 'live';
  const ahead = live && piece.publishedAt! > Date.now();
  const lead = photos.find((p) => p.id === piece.photoId) ?? null;

  return (
    <Photos value={{ photos, describe }}>
      <div className={layover ? 'folder writing on-layover' : 'folder writing'}>
        {layover ? null : (
          <header className='masthead on-frame writing-bar'>
            <RoomLink to='' className='wordmark'>
              {config.name}
            </RoomLink>
            <Status words={words} state={autosave.state} live={live} ahead={ahead} at={piece.publishedAt} />
            <nav aria-label='This piece'>
              <button type='button' className='service' onClick={() => setLayover(true)}>
                Layover
              </button>
              <button type='button' className='service' onClick={() => setPanel('versions')}>
                Versions
              </button>
              <button type='button' className='service' onClick={() => setPanel('details')}>
                Details
              </button>
              {piece.shareToken ? (
                <button type='button' className='service' onClick={() => setPanel('notes')}>
                  Comments
                </button>
              ) : null}
              <button type='button' className='service' onClick={() => setPanel('email')}>
                Email copy
              </button>
            </nav>
            <button type='button' className='btn small' onClick={() => setPanel('publish')}>
              {ahead ? 'Scheduled' : live ? 'Published' : 'Publish'}
            </button>
            <ServiceSwitch />
          </header>
        )}
        <main className='sheet' id='main'>
          {autosave.state.kind === 'conflict' ? (
            <Conflict
              current={autosave.state.current}
              onMine={() => autosave.keepMine((autosave.state as { current: EditorPiece }).current)}
              onTheirs={() => {
                const { current } = autosave.state as { current: EditorPiece };
                autosave.accept(current);
                replace(current);
              }}
            />
          ) : null}
          {notice && !layover ? (
            <p className='writing-notice' role='status'>
              <span>{notice}</span>
              <button type='button' className='textlink' onClick={() => setNotice('')}>
                OK
              </button>
            </p>
          ) : null}
          <div className='writing-page'>
            <textarea
              ref={title}
              className='title-box'
              rows={1}
              placeholder='Title'
              aria-label='Title'
              value={piece.title}
              maxLength={200}
              onChange={(event) => update({ title: event.target.value.replace(/\n/g, ' ') })}
              onBlur={() => curly(piece.title) !== piece.title && update({ title: curly(piece.title) })}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || (event.key === 'ArrowDown' && event.currentTarget.selectionStart === event.currentTarget.value.length)) {
                  event.preventDefault();
                  // Right away, so the next letter typed lands in the text.
                  editor?.commands.setTextSelection(0);
                  editor?.view.focus();
                }
              }}
            />
            {layover ? null : !editor ? (
              <div className='tools' />
            ) : (
              <Toolbar
                editor={editor}
                onPhoto={async (file) => {
                  const at = editor?.state.selection.to ?? 0;
                  const photo = await addPhoto(file);
                  if (photo) insertPhoto(at, photo.id, photo.alt);
                }}
              />
            )}
            {lead && !layover ? (
              <figure className='writing-lead'>
                <img src={lead.sizes.at(-1)!.url} alt={lead.alt} width={lead.width} height={lead.height} />
              </figure>
            ) : null}
            <EditorContent editor={editor} />
          </div>
        </main>
        {layover ? (
          <LayoverClock
            words={words}
            text={piece.body}
            onDone={() => setLayover(false)}
          />
        ) : null}
      </div>

      {panel === 'details' ? (
        <DetailsPanel
          piece={piece}
          lead={lead}
          notice={notice}
          onClose={() => setPanel(null)}
          onChange={update}
          onDescribe={describe}
          onPhoto={async (file) => {
            const photo = await addPhoto(file);
            if (photo) update({ photoId: photo.id });
          }}
          onDelete={async () => {
            await api.deletePiece({ id: piece.id });
            autosave.accept({ ...piece, ...latest.current });
            await navigate({ to: base as '/' });
          }}
        />
      ) : null}
      {panel === 'publish' ? (
        <PublishPanel
          piece={piece}
          onClose={() => setPanel(null)}
          onDetails={() => setPanel('details')}
          onPublish={async (at) => take(await settled(() => api.publish({ id: piece.id, at })))}
          onUnpublish={async () => take(await settled(() => api.unpublish({ id: piece.id })))}
          onShare={async (on) => {
            const { token } = await settled(() => api.shareDraft({ id: piece.id, on }));
            setPiece((old) => ({ ...old, shareToken: token }));
          }}
          onReplay={(showReplay) => update({ showReplay })}
        />
      ) : null}
      {panel === 'versions' ? (
        <VersionsPanel
          piece={piece}
          before={save}
          onClose={() => setPanel(null)}
          onRestore={async (versionId) => {
            const next = await settled(() => api.restoreVersion({ id: piece.id, versionId }));
            autosave.accept(next);
            replace(next);
          }}
        />
      ) : null}
      {panel === 'notes' ? <NotesPanel id={piece.id} onClose={() => setPanel(null)} /> : null}
      {panel === 'email' ? (
        <EmailPanel piece={piece} lead={lead} photos={photos} onClose={() => setPanel(null)} />
      ) : null}
    </Photos>
  );
}

function Status({
  words,
  state,
  live,
  ahead,
  at
}: {
  words: number;
  state: SaveState;
  live: boolean;
  ahead: boolean;
  at: number | null;
}) {
  const place = ahead
    ? `Out on ${formatDate(at!)}, ${formatTime(at!)}. `
    : live
      ? 'Changes go live as you type. '
      : '';
  return (
    <p className='status' role='status'>
      {place}
      {state.kind === 'saving'
        ? 'Saving'
        : state.kind === 'saved'
          ? `Saved at ${formatTime(state.at)}`
          : state.kind === 'offline'
            ? 'No connection. Kept in this browser, and trying again.'
            : state.kind === 'problem'
              ? `Kept in this browser. ${state.message}`
              : 'Waiting for you to pick a copy'}
      <span className='word-count'>{count(words, 'word')}</span>
    </p>
  );
}

function Conflict({
  current,
  onMine,
  onTheirs
}: {
  current: EditorPiece;
  onMine: () => void;
  onTheirs: () => void;
}) {
  return (
    <section className='conflict' role='alert'>
      <h2>This piece was also changed somewhere else</h2>
      <p>
        Another tab saved it at {formatTime(current.updatedAt)}, with{' '}
        {count(measure(current.body).words, 'word')}. Both copies are safe. The one
        you don’t pick stays under Versions.
      </p>
      <div className='btn-row'>
        <button type='button' className='btn small' onClick={onMine}>
          Keep what’s on this page
        </button>
        <button type='button' className='btn small plain' onClick={onTheirs}>
          Use the other copy
        </button>
      </div>
    </section>
  );
}

function Toolbar({
  editor,
  onPhoto
}: {
  editor: Editor;
  onPhoto: (file: File) => Promise<void>;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState<string | null>(null);
  const on = useEditorState({
    editor,
    selector: ({ editor: now }) => ({
        h2: now.isActive('heading', { level: 2 }),
        h3: now.isActive('heading', { level: 3 }),
        bold: now.isActive('bold'),
        italic: now.isActive('italic'),
        quote: now.isActive('blockquote'),
        pull: now.isActive('pull'),
        bullets: now.isActive('bulletList'),
        numbers: now.isActive('orderedList'),
        link: now.isActive('link'),
        href: String(now.getAttributes('link').href ?? '')
    })
  });
  const tool = (label: string, active: boolean, run: () => void, title = label) => (
    <button type='button' aria-pressed={active} title={title} onClick={run}>
      {label}
    </button>
  );
  const chain = () => editor.chain().focus();
  const applyLink = () => {
    const href = link!.trim();
    if (!href) chain().extendMarkRange('link').unsetLink().run();
    else {
      const url = /^(https?:|mailto:|\/)/i.test(href) ? href : `https://${href}`;
      if (editor.state.selection.empty && !on.link)
        chain().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
      else chain().extendMarkRange('link').setLink({ href: url }).run();
    }
    setLink(null);
  };
  return (
    <div className='tools' role='toolbar' aria-label='Parts of the piece'>
      {tool('Heading', on.h2, () => chain().toggleHeading({ level: 2 }).run(), 'Heading, or type ## and a space')}
      {tool('Smaller', on.h3, () => chain().toggleHeading({ level: 3 }).run(), 'Smaller heading, or type ### and a space')}
      {tool('Bold', on.bold, () => chain().toggleBold().run(), 'Bold, or type **words**')}
      {tool('Italic', on.italic, () => chain().toggleItalic().run(), 'Italic, or type *words*')}
      {tool('Link', on.link, () => setLink(on.href), 'Link, or type [words](address)')}
      {tool('Quote', on.quote, () => chain().toggleBlockquote().run(), 'Quote, or type > and a space')}
      {tool('Pull line', on.pull, () => (on.pull ? chain().setNode('paragraph') : chain().setNode('pull')).run(), 'Pull line, or type >> and a space')}
      {tool('List', on.bullets, () => chain().toggleBulletList().run(), 'List, or type - and a space')}
      {tool('Numbers', on.numbers, () => chain().toggleOrderedList().run(), 'Numbered list, or type 1. and a space')}
      {tool('Footnote', false, () => chain().insertContent({ type: 'footnote', attrs: { text: '' } }).run(), 'Footnote, or type [^the note]')}
      {tool('Photo', false, () => file.current?.click())}
      <input
        ref={file}
        type='file'
        hidden
        accept='image/jpeg,image/png,image/webp'
        data-testid='photo-file'
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = '';
          if (picked) void onPhoto(picked);
        }}
      />
      {link !== null ? (
        <form
          className='link-form'
          onSubmit={(event) => {
            event.preventDefault();
            applyLink();
          }}
        >
          <input
            className='box'
            autoFocus
            aria-label='Link address'
            placeholder='https://'
            value={link}
            onChange={(event) => setLink(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && setLink(null)}
          />
          <button className='btn small' disabled={!link.trim() && !on.link}>
            {on.link && !link.trim() ? 'Remove the link' : 'Set the link'}
          </button>
          <button type='button' className='textlink' onClick={() => setLink(null)}>
            Cancel
          </button>
        </form>
      ) : null}
    </div>
  );
}

/** The page, 1 line, and the time that's left. */
function LayoverClock({
  words,
  text,
  onDone
}: {
  words: number;
  text: string;
  onDone: () => void;
}) {
  const { api } = useRoom();
  const total = config.layoverMinutes * 60_000;
  const [end, setEnd] = useState(() => Date.now() + total);
  const [now, setNow] = useState(() => Date.now());
  const first = useRef({ words, text });
  const [punched, setPunched] = useState(false);
  const left = Math.max(0, end - now);
  const over = left === 0;

  useEffect(() => {
    if (over) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [over]);
  useEffect(() => {
    if (!over) return;
    void api.finishLayover({ words: 0 }).then(
      () => setPunched(true),
      () => {}
    );
  }, [over, api]);
  useEffect(() => {
    const leave = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onDone();
    };
    window.addEventListener('keydown', leave);
    return () => window.removeEventListener('keydown', leave);
  }, [onDone]);

  const seconds = Math.ceil(left / 1000);
  const wrote = Math.max(0, words - first.current.words);
  return (
    <footer className='clock-bar'>
      {over ? (
        <div className='clock-over' role='status'>
          <p>
            That’s the {config.layoverMinutes} minutes.{' '}
            {wrote ? `${count(wrote, 'word')}, all saved.` : 'It’s all here when you want it.'}
            {punched ? ' Today’s ticket is punched.' : ''}
          </p>
          <button type='button' className='btn small' onClick={onDone}>
            Done for now
          </button>
          <button
            type='button'
            className='textlink'
            onClick={() => {
              const at = Date.now();
              setNow(at);
              setEnd(at + total);
              first.current = { words, text };
            }}
          >
            Take another {config.layoverMinutes}
          </button>
        </div>
      ) : null}
      <div className='clock-line'>
        <span className='clock-track' aria-hidden='true'>
          <i style={{ transform: `scaleX(${1 - left / total})` }} />
          <b style={{ left: `${(1 - left / total) * 100}%` }} />
        </span>
        <button
          type='button'
          title='Press to leave the layover early'
          aria-label={`${Math.ceil(seconds / 60)} minutes left. Press to leave early.`}
          onClick={onDone}
        >
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </button>
      </div>
    </footer>
  );
}

function PhotoView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const { photos, describe } = useContext(Photos);
  const { src, alt, caption } = node.attrs as Record<string, string>;
  const id = src!.replace(/^photo:/, '');
  const photo = photos.find((p) => p.id === id);
  return (
    <NodeViewWrapper as='figure' className={selected ? 'photo-block selected' : 'photo-block'} data-drag-handle=''>
      {photo ? (
        <img src={photo.sizes.at(-1)!.url} alt={alt} width={photo.width} height={photo.height} draggable={false} />
      ) : (
        <p className='hint'>This photo isn’t here any more.</p>
      )}
      <div className='photo-words' contentEditable={false}>
        <input
          aria-label='What the photo shows'
          placeholder='What does it show? For people who can’t see it.'
          className={alt ? '' : 'needed'}
          value={alt}
          onChange={(event) => updateAttributes({ alt: event.target.value })}
          onBlur={() => photo && photo.alt !== alt && describe(id, alt!)}
        />
        <input
          aria-label='Caption'
          placeholder='Caption, if it wants one'
          value={caption}
          onChange={(event) => updateAttributes({ caption: event.target.value })}
        />
        <button type='button' className='textlink' onClick={deleteNode}>
          Remove
        </button>
      </div>
    </NodeViewWrapper>
  );
}

function NoteView({ node, updateAttributes, editor, getPos, selected }: NodeViewProps) {
  const text = String(node.attrs.text);
  const [open, setOpen] = useState(!text);
  const box = useRef<HTMLTextAreaElement>(null);
  const number = useEditorState({
    editor,
    selector: ({ editor: now }) => {
      const at = getPos();
      let n = 1;
      if (typeof at === 'number')
        now.state.doc.nodesBetween(0, Math.min(at, now.state.doc.content.size), (child, pos) => {
          if (child.type.name === 'footnote' && pos < at) n += 1;
        });
      return n;
    }
  });
  useEffect(() => {
    if (open) requestAnimationFrame(() => box.current?.focus());
  }, [open]);
  const close = () => {
    setOpen(false);
    const at = getPos();
    if (typeof at === 'number') editor.chain().focus().setTextSelection(at + 1).run();
  };
  return (
    <NodeViewWrapper as='span' className='fn-edit'>
      <button
        type='button'
        className='fn-mark'
        contentEditable={false}
        aria-expanded={open || selected}
        aria-label={`Footnote ${number}${text ? '' : ', empty'}`}
        onClick={() => setOpen(!open)}
      >
        {number}
      </button>
      {open ? (
        <span className='fn-box' contentEditable={false}>
          <textarea
            ref={box}
            rows={3}
            aria-label={`Text of footnote ${number}`}
            placeholder='The note'
            value={text}
            onChange={(event) => updateAttributes({ text: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey)) {
                event.preventDefault();
                event.stopPropagation();
                close();
              }
            }}
          />
          <button type='button' className='textlink' onClick={close}>
            Done
          </button>
        </span>
      ) : null}
    </NodeViewWrapper>
  );
}

/** Printed quote marks as they're typed, and a shortcut for footnotes. */
const Typing = Extension.create({
  name: 'typing',
  addInputRules: () => [
    textInputRule({ find: /(?:^|[\s([–—-])(")$/, replace: '“' }),
    textInputRule({ find: /(")$/, replace: '”' }),
    textInputRule({ find: /(?:^|[\s([–—“-])(')$/, replace: '‘' }),
    textInputRule({ find: /(')$/, replace: '’' })
  ],
  addKeyboardShortcuts() {
    return {
      'Mod-Shift-f': () =>
        this.editor.commands.insertContent({ type: 'footnote', attrs: { text: '' } })
    };
  }
});

const editorExtensions = () => [
  ...baseExtensions.filter((e) => e !== Footnote && e !== PhotoBlock && e !== Pull),
  Pull,
  Footnote.extend({
    addNodeView: () => ReactNodeViewRenderer(NoteView, { as: 'span' })
  }),
  PhotoBlock.extend({ addNodeView: () => ReactNodeViewRenderer(PhotoView) }),
  Placeholder.configure({ placeholder: 'Start anywhere.' }),
  Typing
];
