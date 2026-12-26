import { createFileRoute, notFound } from '@tanstack/react-router';
import { useState } from 'react';
import { config } from '~/config';
import { Field, Picture, Trap, useSend } from '~/components/Bits';
import { Folder } from '~/components/Folder';
import { Prose } from '~/components/Prose';
import { addNote, getSharedDraft } from '~/lib/pages.functions';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/draft/$key')({
  loader: async ({ params }) => {
    const draft = await getSharedDraft({ data: params.key });
    if (!draft) throw notFound();
    return draft;
  },
  headers: () => ({
    'x-robots-tag': 'noindex, nofollow',
    'cache-control': 'private, no-store',
    'referrer-policy': 'no-referrer'
  }),
  head: () => {
    const tags = seo({ title: `A draft from ${config.writer.firstName}`, noindex: true });
    return { ...tags, meta: [...tags.meta, { name: 'referrer', content: 'no-referrer' }] };
  },
  component: DraftPage
});

function DraftPage() {
  const draft = Route.useLoaderData();
  return (
    <Folder>
      <article className='piece' style={{ paddingBottom: 80 }}>
        <header className='piece-head'>
          <p className='strip'>
            <span>A draft, shared with you</span>
            {draft.stop ? <span>{draft.stop}</span> : null}
          </p>
          <h1>{draft.title || 'No title yet'}</h1>
          {draft.photo ? <Picture photo={draft.photo} eager sizes='86vw' /> : null}
        </header>
        <div className='piece-body'>
          <Prose html={draft.html} />
          <div className='after'>
            <Comment />
          </div>
        </div>
      </article>
    </Folder>
  );
}

function Comment() {
  const { key } = Route.useParams();
  const [note, setNote] = useState({ name: '', body: '', website: '' });
  const form = useSend(() => addNote({ data: { key, ...note } }));
  return (
    <section aria-labelledby='note-title'>
      <h2 id='note-title'>What do you think?</h2>
      <p>
        Only {config.writer.firstName} sees your comment. This page isn’t listed
        anywhere, so please keep the link to yourself.
      </p>
      {form.state === 'done' ? (
        <p className='sent' role='status'>
          {config.writer.firstName} has it. Thank you for reading an unfinished thing.
        </p>
      ) : (
        <form className='letter-form' onSubmit={(event) => void form.submit(event)}>
          <Field label='Your name' wide>
            {(props) => (
              <input {...props} required maxLength={80} autoComplete='name' value={note.name} onChange={(e) => setNote({ ...note, name: e.target.value })} />
            )}
          </Field>
          <Field label='Comment' wide>
            {(props) => (
              <textarea {...props} required maxLength={config.limits.letterMax} value={note.body} onChange={(e) => setNote({ ...note, body: e.target.value })} />
            )}
          </Field>
          <Trap value={note.website} onChange={(website) => setNote({ ...note, website })} />
          <div className='wide btn-row'>
            <button className='btn' disabled={form.state === 'sending'}>
              {form.state === 'sending' ? 'Sending' : 'Send the comment'}
            </button>
            {form.problem ? (
              <p className='problem' role='alert'>
                {form.problem}
              </p>
            ) : null}
          </div>
        </form>
      )}
    </section>
  );
}
