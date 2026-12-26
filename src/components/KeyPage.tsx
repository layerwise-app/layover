import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { config } from '~/config';
import { useSend } from '~/components/Bits';
import { Folder } from '~/components/Folder';

/**
 * The page behind a link in an email. It waits for a press, because some mail
 * programs open every link by themselves.
 */
export function KeyPage({
  heading,
  text,
  button,
  done,
  send
}: {
  heading: string;
  text: string;
  button: string;
  done: { heading: string; text: string };
  send: () => Promise<{ ok: true } | { ok: false; message: string }>;
}) {
  const form = useSend(send);
  const [finished, setFinished] = useState(false);
  return (
    <Folder>
      <div className='rail' style={{ bottom: 'auto', height: '58%' }} aria-hidden='true' />
      <div className='plain-page' aria-live='polite'>
        <h1 className='big'>{finished ? done.heading : heading}</h1>
        <p className='lede'>{finished ? done.text : text}</p>
        {form.problem ? (
          <p className='problem' role='alert' style={{ marginTop: 20, maxWidth: '34rem' }}>
            {form.problem}
          </p>
        ) : null}
        <div className='btn-row'>
          {finished ? (
            <Link to='/' className='btn'>
              Go to {config.name}
            </Link>
          ) : (
            <button
              type='button'
              className='btn'
              disabled={form.state === 'sending'}
              onClick={() => void form.submit().then((ok) => ok && setFinished(true))}
            >
              {button}
            </button>
          )}
        </div>
      </div>
    </Folder>
  );
}

export const keySearch = (search: Record<string, unknown>) => ({
  key: typeof search.key === 'string' ? search.key.slice(0, 40) : ''
});
