import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Field, useSend } from '~/components/Bits';
import { Folder } from '~/components/Folder';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/forgot-password')({
  head: () => seo({ title: 'New password', noindex: true }),
  component: ForgotPassword
});

function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [asked, setAsked] = useState(false);
  const ask = useSend(async () => {
    const { error } = await authClient.emailOtp.requestPasswordReset({ email });
    return error ? { ok: false, message: error.message } : { ok: true };
  });
  const reset = useSend(async () => {
    const { error } = await authClient.emailOtp.resetPassword({
      email,
      otp: code.trim(),
      password
    });
    return error
      ? { ok: false, message: 'That code didn’t match, or it ran out. Ask for a new one.' }
      : { ok: true };
  });
  const done = reset.state === 'done';

  return (
    <Folder footer={false}>
      <div className='door'>
        <h1>{done ? 'Password changed' : asked ? 'Check your email' : 'New password'}</h1>
        {done ? (
          <p className='door-lede'>
            You’re signed out everywhere else. <Link to='/sign-in'>Sign in</Link> with
            the new one.
          </p>
        ) : asked ? (
          <>
            <p className='door-lede'>
              If {email} is the writer’s address, a 6-digit code is on its way. It works
              for 10 minutes.
            </p>
            <form
              onSubmit={async (event) => {
                if (await reset.submit(event)) track('password_reset_completed');
              }}
            >
              <Field label='Code'>
                {(props) => (
                  <input {...props} key='code' className='code' inputMode='numeric' autoComplete='one-time-code' autoFocus required maxLength={6} pattern='[0-9]{6}' title='The 6 digits from the email' value={code} onChange={(e) => setCode(e.target.value)} />
                )}
              </Field>
              <Field label='New password' hint='At least 8 characters.'>
                {(props) => (
                  <input {...props} type='password' autoComplete='new-password' minLength={8} maxLength={128} required value={password} onChange={(e) => setPassword(e.target.value)} />
                )}
              </Field>
              {reset.problem ? (
                <p className='problem' role='alert'>
                  {reset.problem}
                </p>
              ) : null}
              <button className='btn' disabled={reset.state !== 'idle'}>
                {reset.state === 'idle' ? 'Change the password' : 'Changing it'}
              </button>
              <button type='button' className='textlink' onClick={() => setAsked(false)}>
                Ask for a new code
              </button>
            </form>
          </>
        ) : (
          <form
            onSubmit={async (event) => {
              if (await ask.submit(event)) setAsked(true);
            }}
          >
            <Field label='Email' hint='We’ll send a code to it if it belongs to the writer.'>
              {(props) => (
                <input {...props} type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
              )}
            </Field>
            {ask.problem ? (
              <p className='problem' role='alert'>
                {ask.problem}
              </p>
            ) : null}
            <button className='btn' disabled={ask.state === 'sending'}>
              {ask.state === 'sending' ? 'Sending' : 'Send me a code'}
            </button>
          </form>
        )}
        {done ? null : (
          <p className='door-links'>
            <Link to='/sign-in'>Back to sign in</Link>
          </p>
        )}
      </div>
    </Folder>
  );
}
