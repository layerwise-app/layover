import { useState } from 'react';
import { config } from '~/config';
import { Field, Trap, useSend } from '~/components/Bits';
import { writeBack } from '~/lib/pages.functions';

/** A private letter to the writer, under each piece. */
export function LetterBox({ slug }: { slug: string }) {
  const [letter, setLetter] = useState({ name: '', email: '', body: '', website: '' });
  const form = useSend(() => writeBack({ data: { slug, ...letter } }));
  const set = (key: keyof typeof letter) => (value: string) =>
    setLetter((old) => ({ ...old, [key]: value }));
  const { firstName } = config.writer;
  return (
    <section aria-labelledby='letter-title'>
      <h2 id='letter-title'>Write back</h2>
      <p>
        This goes to {firstName} and is never shown here. Leave your email address if
        you’d like an answer.
      </p>
      {form.state === 'done' ? (
        <p className='sent' role='status'>
          It’s in {firstName}’s room now. Thanks for writing.
        </p>
      ) : (
        <form className='letter-form' onSubmit={(event) => void form.submit(event)}>
          <Field label='Your name'>
            {(props) => (
              <input {...props} autoComplete='name' required maxLength={80} value={letter.name} onChange={(e) => set('name')(e.target.value)} />
            )}
          </Field>
          <Field label='Email, if you want an answer'>
            {(props) => (
              <input {...props} type='email' autoComplete='email' value={letter.email} onChange={(e) => set('email')(e.target.value)} />
            )}
          </Field>
          <Field label='Your letter' wide>
            {(props) => (
              <textarea {...props} required maxLength={config.limits.letterMax} value={letter.body} onChange={(e) => set('body')(e.target.value)} />
            )}
          </Field>
          <Trap value={letter.website} onChange={set('website')} />
          <div className='wide btn-row'>
            <button className='btn' disabled={form.state === 'sending'}>
              {form.state === 'sending' ? 'Sending' : 'Send the letter'}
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
