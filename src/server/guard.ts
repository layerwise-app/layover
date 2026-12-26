import { eq } from 'drizzle-orm';
import { config } from '~/config';
import { db } from '~/db';
import { user } from '~/db/schema';
import { auth, isOwnerEmail } from '~/lib/auth';
import { Friendly } from '~/lib/friendly';
import { take } from '~/server/limits';


export async function currentOwner(headers: Headers) {
  const session = await auth.api.getSession({ headers });
  const found = session?.user;
  return found && isOwnerEmail(found.email) && found.emailVerified && !found.banned
    ? found
    : null;
}

/** Every writer's room request passes through here before anything else. */
export async function requireOwner(headers: Headers) {
  const owner = await currentOwner(headers);
  if (!owner) throw new Friendly('Sign in again to keep going.');
  return owner;
}

/**
 * Finishes making the owner's account. The password is set here, together with
 * the emailed code, so only the person who reads the owner's mail can choose
 * it, whoever filled in the form first.
 */
export async function confirmOwner(input: {
  code: string;
  password: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const email = config.owner.trim().toLowerCase();
  if (input.password.length < 8 || input.password.length > 128)
    return { ok: false, message: 'Use a password with 8 to 128 characters.' };
  if (!(await take('confirm-owner', 20, 3_600_000)))
    return { ok: false, message: 'Too many tries. Wait an hour and try again.' };
  try {
    await auth.api.verifyEmailOTP({ body: { email, otp: input.code } });
  } catch {
    return {
      ok: false,
      message: 'That code didn’t match, or it ran out. Ask for a new one.'
    };
  }
  const [found] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email));
  if (!found) return { ok: false, message: 'Start again with your email address.' };
  const context = await auth.$context;
  await context.internalAdapter.updatePassword(
    found.id,
    await context.password.hash(input.password)
  );
  await context.internalAdapter.deleteUserSessions(found.id);
  return { ok: true };
}
