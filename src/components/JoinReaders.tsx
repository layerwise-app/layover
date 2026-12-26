import { useState } from 'react';
import { config } from '~/config';
import { Trap, useSend } from '~/components/Bits';
import { joinReaders } from '~/lib/pages.functions';

export function JoinReaders({ heading }: { heading: string }) {
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const form = useSend(() => joinReaders({ data: { email, website } }));
  const { firstName } = config.writer;
  return (
    <section className='join' aria-labelledby='join-title'>
      <h2 className='big' id='join-title'>
        {heading}
      </h2>
      <p>
        Leave your address and {firstName} will write when there’s a new piece.
        Your address goes to {firstName} and nobody else, and you can leave with
        1 click.
      </p>
      {form.state === 'done' ? (
        <p className='sent' role='status'>
          Look for an email from {config.name} and press the button in it. The
          link works for {config.limits.confirmHours} hours. If you’re already on
          the list, nothing will come.
        </p>
      ) : (
        <form className='join-form' onSubmit={(event) => void form.submit(event)}>
          <input
            className='box'
            type='email'
            name='email'
            aria-label='Email address'
            placeholder='you@example.com'
            autoComplete='email'
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Trap value={website} onChange={setWebsite} />
          <button className='btn' disabled={form.state === 'sending'}>
            {form.state === 'sending' ? 'Adding you' : 'Add me'}
          </button>
          {form.problem ? (
            <p className='problem' role='alert' style={{ width: '100%', margin: 0 }}>
              {form.problem}
            </p>
          ) : null}
        </form>
      )}
    </section>
  );
}
