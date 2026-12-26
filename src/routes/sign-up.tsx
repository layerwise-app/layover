import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Field, useSend } from '~/components/Bits';
import { Folder } from '~/components/Folder';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { confirmOwner } from '~/lib/writer.functions';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/sign-up')({
  head: () => seo({ title: 'Set up the writer’s room', noindex: true }),
  component: SignUp
});

function SignUp() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [asked, setAsked] = useState(false);

  const start = useSend(async () => {
    const { error } = await authClient.signUp.email({ email, password, name: 'Writer' });
    return error ? { ok: false, message: error.message } : { ok: true };
  });
  const confirm = useSend(async () => {
    const result = await confirmOwner({ data: { code: code.trim(), password } });
    if (!result.ok) return result;
    const { error } = await authClient.signIn.email({ email, password });
    return error ? { ok: false, message: error.message } : { ok: true };
  });

  return (
    <Folder footer={false}>
      <div className='door'>
        <h1>{asked ? 'Check your email' : 'Set up the room'}</h1>
        {asked ? (
          <>
            <p className='door-lede'>
              We sent a 6-digit code to {email}. It works for 10 minutes.
            </p>
            <form
              onSubmit={async (event) => {
                if (!(await confirm.submit(event))) return;
                track('signup_completed', { method: 'password' });
                await navigate({ to: '/dashboard' });
              }}
            >
              <Field label='Code'>
                {(props) => (
                  <input {...props} key='code' className='code' inputMode='numeric' autoComplete='one-time-code' autoFocus required maxLength={6} pattern='[0-9]{6}' title='The 6 digits from the email' value={code} onChange={(e) => setCode(e.target.value)} />
                )}
              </Field>
              {confirm.problem ? (
                <p className='problem' role='alert'>
                  {confirm.problem}
                </p>
              ) : null}
              <button className='btn' disabled={confirm.state !== 'idle'}>
                {confirm.state === 'idle' ? 'Open the room' : 'Checking'}
              </button>
              <button type='button' className='textlink' onClick={() => setAsked(false)}>
                Start again for a new code
              </button>
            </form>
          </>
        ) : (
          <>
            <p className='door-lede'>
              This is for the 1 person who writes here. Use the address set as the
              owner in the site’s config file, and confirm it with a code.
            </p>
            <form
              onSubmit={async (event) => {
                if (await start.submit(event)) setAsked(true);
              }}
            >
              <Field label='Email'>
                {(props) => (
                  <input {...props} type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
                )}
              </Field>
              <Field label='Password' hint='At least 8 characters.'>
                {(props) => (
                  <input {...props} type='password' autoComplete='new-password' minLength={8} maxLength={128} required value={password} onChange={(e) => setPassword(e.target.value)} />
                )}
              </Field>
              {start.problem ? (
                <p className='problem' role='alert'>
                  {start.problem}
                </p>
              ) : null}
              <button className='btn' disabled={start.state === 'sending'}>
                {start.state === 'sending' ? 'Sending' : 'Send me a code'}
              </button>
            </form>
          </>
        )}
        <p className='door-links'>
          <Link to='/sign-in'>Sign in instead</Link>
        </p>
      </div>
    </Folder>
  );
}
