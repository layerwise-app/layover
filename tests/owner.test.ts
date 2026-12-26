import { beforeAll, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { config } from '~/config';
import { db } from '~/db';
import { session, user } from '~/db/schema';
import { auth } from '~/lib/auth';
import { confirmOwner, currentOwner } from '~/server/guard';
import { runWriterAction, writerActions } from '~/server/writer';
import { PASSWORD, post, signInOwner, withCode, writerFor } from './helpers';

let owner: Headers;

const count = async (table: string) =>
  (await env.DB.prepare(`select count(*) n from ${table}`).first<{ n: number }>())!.n;

describe('1 writer', () => {
  it('turns everyone else away politely and makes no account', async () => {
    const response = await post('/sign-up/email', {
      name: 'Someone',
      email: 'someone@example.com',
      password: PASSWORD
    });
    expect(response.status).toBe(403);
    expect(((await response.json()) as { message: string }).message).toContain(
      'This site has 1 writer'
    );
    expect(await count('user')).toBe(0);
  });

  it('gives no session before the address is confirmed', async () => {
    await withCode(() =>
      post('/sign-up/email', { name: 'x', email: config.owner, password: 'stranger-pass' })
    );
    const response = await post('/sign-in/email', {
      email: config.owner,
      password: 'stranger-pass'
    });
    expect(response.status).toBe(403);
    expect(await count('session')).toBe(0);
  });

  it('lets only the emailed code choose the password', async () => {
    // A stranger signed up first, above. The owner then signs up and confirms.
    owner = await signInOwner();
    expect(await currentOwner(owner)).toMatchObject({ email: config.owner });
    const stranger = await post('/sign-in/email', {
      email: config.owner,
      password: 'stranger-pass'
    });
    expect(stranger.status).toBe(401);
    expect(await confirmOwner({ code: '000000', password: 'another-pass' })).toMatchObject({
      ok: false
    });
  });

  it('refuses a second account through every route', async () => {
    const email = 'second@example.com';
    const tries: [string, unknown][] = [
      ['/sign-up/email', { name: 'x', email, password: PASSWORD }],
      ['/sign-up/email', { name: 'x', email: config.owner, password: PASSWORD }],
      ['/sign-up/email', { name: 'x', email: ` ${config.owner}.evil.com`, password: PASSWORD }],
      ['/email-otp/send-verification-otp', { email, type: 'sign-in' }],
      ['/sign-in/email-otp', { email, otp: '000000' }],
      ['/admin/create-user', { name: 'x', email, password: PASSWORD, role: 'admin' }],
      ['/admin/set-role', { userId: 'x', role: 'admin' }],
      ['/change-email', { newEmail: email }],
      ['/email-otp/change-email', { newEmail: email, otp: '000000' }],
      ['/update-user', { name: 'Someone else' }],
      ['/sign-in/social', { provider: 'google' }]
    ];
    for (const [path, body] of tries)
      await post(path, body, { cookie: owner.get('cookie')! });
    expect(await count('user')).toBe(1);

    // Even the server's own code can't.
    const context = await auth.$context;
    await expect(
      context.internalAdapter.createUser(
        { email, name: 'x', emailVerified: true },
        undefined as never
      )
    ).rejects.toThrow();
    await expect(
      context.internalAdapter.updateUser((await db.select().from(user))[0]!.id, { email })
    ).rejects.toThrow();
    expect(await count('user')).toBe(1);
  });
});

describe('the writer’s room', () => {
  beforeAll(async () => {
    const write = writerFor(owner);
    const { id } = await write.createPiece(null);
    await write.savePiece({
      id,
      rev: 1,
      fields: {
        title: 'Private',
        body: 'Not for you.',
        stop: '',
        summary: '',
        slug: '',
        topicId: 'left',
        photoId: null,
        showReplay: false
      }
    });
  });

  const tables = ['piece', 'version', 'photo', 'reader', 'reply', 'note', 'ticket'];
  const snapshot = async () =>
    JSON.stringify(
      await Promise.all(
        tables.map(async (table) => (await env.DB.prepare(`select * from ${table}`).all()).results)
      )
    );

  async function refusedEverywhere(headers: Headers) {
    const before = await snapshot();
    const pieceId = (await env.DB.prepare('select id from piece').first<{ id: string }>())!.id;
    expect(writerActions.length).toBeGreaterThan(20);
    for (const action of writerActions)
      await expect(
        runWriterAction(headers, action, {
          id: pieceId,
          rev: 2,
          on: true,
          at: null,
          pieces: [],
          words: 5,
          files: []
        }),
        action
      ).rejects.toThrow('Sign in again');
    expect(await snapshot()).toBe(before);
  }

  it('refuses every action without a session', () => refusedEverywhere(new Headers()));

  it('refuses every action with a made-up session', () =>
    refusedEverywhere(
      new Headers({ cookie: 'better-auth.session_token=made-up.signature' })
    ));

  it('refuses every action when the session belongs to anyone else', async () => {
    await env.DB.prepare("update user set email = 'other@example.com'").run();
    await refusedEverywhere(owner);
    await env.DB.prepare('update user set email = ?').bind(config.owner).run();
  });

  it('refuses every action while the address is unconfirmed', async () => {
    await env.DB.prepare('update user set email_verified = 0').run();
    await refusedEverywhere(owner);
    await env.DB.prepare('update user set email_verified = 1').run();
  });

  it('has no hidden actions', async () => {
    await expect(runWriterAction(owner, 'constructor', null)).rejects.toThrow('Unknown');
    await expect(runWriterAction(owner, '__proto__', null)).rejects.toThrow('Unknown');
  });

  it('opens for the owner, and closes after a password reset', async () => {
    expect((await writerFor(owner).desk(null)).pieces).toHaveLength(1);
    const code = await withCode(() =>
      post('/email-otp/request-password-reset', { email: config.owner })
    );
    const reset = await post('/email-otp/reset-password', {
      email: config.owner,
      otp: code,
      password: 'a new password 22'
    });
    expect(reset.status).toBe(200);
    expect(await db.select().from(session)).toHaveLength(0);
    await expect(writerFor(owner).desk(null)).rejects.toThrow('Sign in again');
  });
});
