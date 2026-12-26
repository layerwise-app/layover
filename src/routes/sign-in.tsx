import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { config } from '~/config';
import { Field, useSend } from '~/components/Bits';
import { Folder } from '~/components/Folder';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/sign-in')({
  head: () => seo({ title: 'Sign in', noindex: true }),
  component: SignIn
});

function SignIn() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { state, problem, submit } = useSend(async () => {
    const { error } = await authClient.signIn.email({ email, password });
    if (!error) return { ok: true };
    return {
      ok: false,
      message:
        error.status === 403
          ? 'This address isn’t confirmed yet. Set up the room again and use the code we email you.'
          : error.status === 401
            ? 'That email and password don’t go together.'
            : error.message
    };
  });
  return (
    <Folder footer={false}>
      <div className='door'>
        <h1>Writer’s room</h1>
        <p className='door-lede'>
          This site has 1 writer, {config.writer.firstName}. If that isn’t you, you
          don’t need an account: <Link to='/'>everything here is open to read</Link>.
        </p>
        <form
          onSubmit={async (event) => {
            if (!(await submit(event))) return;
            track('login_completed', { method: 'password' });
            await navigate({ to: '/dashboard' });
          }}
        >
          <Field label='Email'>
            {(props) => (
              <input {...props} type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
            )}
          </Field>
          <Field label='Password'>
            {(props) => (
              <input {...props} type='password' autoComplete='current-password' required value={password} onChange={(e) => setPassword(e.target.value)} />
            )}
          </Field>
          {problem ? (
            <p className='problem' role='alert'>
              {problem}
            </p>
          ) : null}
          <button className='btn' disabled={state !== 'idle'}>
            {state === 'idle' ? 'Sign in' : 'Signing in'}
          </button>
        </form>
        <p className='door-links'>
          <Link to='/forgot-password'>Forgot the password</Link>
          <Link to='/sign-up'>Set up the room</Link>
          <Link to='/demo'>Try the demo</Link>
        </p>
      </div>
    </Folder>
  );
}
