import { env } from 'cloudflare:workers';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { admin } from 'better-auth/plugins';
import { emailOTP } from 'better-auth/plugins/email-otp';
import { tanstackStartCookies } from 'better-auth/tanstack-start';
import { eq } from 'drizzle-orm';
import { config } from '~/config';
import { db } from '~/db';
import * as schema from '~/db/schema';
import { sendAuthEmail } from '~/lib/auth-email';
import { verifyImportedPassword } from '~/lib/imported-password';
import { take, visitorKey } from '~/server/limits';

export const ONE_WRITER =
  'This site has 1 writer, so there are no more accounts to give out. You can read everything without one, and there is a letter box under every piece.';

export const isOwnerEmail = (email: unknown): boolean =>
  typeof email === 'string' &&
  email.trim().toLowerCase() === config.owner.trim().toLowerCase();

/**
 * The only sign-in requests the site answers. Everything else Better Auth can
 * do (codes instead of passwords, admin tools, changing the address) is off.
 */
const OPEN_PATHS = new Set([
  '/sign-up/email',
  '/sign-in/email',
  '/sign-out',
  '/get-session',
  '/email-otp/send-verification-otp',
  '/email-otp/request-password-reset',
  '/email-otp/reset-password',
  '/error',
  '/ok'
]);

const guard = createAuthMiddleware(async (ctx) => {
  // Calls from the server's own code have no request.
  if (!ctx.request) return;
  if (!OPEN_PATHS.has(ctx.path))
    throw new APIError('NOT_FOUND', { message: 'Not found' });

  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  if (ctx.path === '/sign-in/email') {
    const visitor = await visitorKey(ctx.request.headers);
    const allowed = await take(
      `sign-in:${visitor}`,
      config.limits.signInTriesPer15Minutes,
      15 * 60_000
    );
    if (!allowed)
      throw new APIError('TOO_MANY_REQUESTS', {
        message: 'Too many tries. Wait 15 minutes and try again.'
      });
  }
  if (ctx.path === '/sign-up/email') {
    if (!isOwnerEmail(email))
      throw new APIError('FORBIDDEN', { message: ONE_WRITER });
    const [existing] = await db
      .select({ id: schema.user.id, emailVerified: schema.user.emailVerified })
      .from(schema.user)
      .where(eq(schema.user.email, config.owner.trim().toLowerCase()));
    if (existing?.emailVerified)
      throw new APIError('CONFLICT', {
        message: 'This site already has its writer. Sign in instead.'
      });
    // An unconfirmed account proves nothing, so a new try replaces it.
    if (existing)
      await db.delete(schema.user).where(eq(schema.user.id, existing.id));
  }
});

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL || undefined,
  secret: env.BETTER_AUTH_SECRET || undefined,
  advanced: {
    defaultCookieAttributes: {
      sameSite: 'none',
      secure: true,
      partitioned: true
    }
  },
  database: drizzleAdapter(db, { provider: 'sqlite', schema }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    password: { verify: verifyImportedPassword }
  },
  hooks: { before: guard },
  databaseHooks: {
    user: {
      create: {
        // The last word: no path at all can add an account for anyone else.
        before: async (user) => {
          if (!isOwnerEmail(user.email))
            throw new APIError('FORBIDDEN', { message: ONE_WRITER });
          return { data: { ...user, name: config.writer.name } };
        }
      },
      update: {
        before: async (user) => {
          if (user.email !== undefined && !isOwnerEmail(user.email))
            throw new APIError('FORBIDDEN', { message: ONE_WRITER });
        }
      }
    }
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 600,
      allowedAttempts: 5,
      disableSignUp: true,
      // Not `overrideDefaultEmailVerification`: its emails fail Better Auth's own
      // origin check when no base URL is set.
      sendVerificationOnSignUp: true,
      async sendVerificationOTP({ email, otp, type }) {
        await sendAuthEmail({
          email,
          otp,
          type: type === 'change-email' ? 'email-verification' : type
        });
      }
    }),
    admin(),
    // Must be the last plugin so it can attach Set-Cookie to responses.
    tanstackStartCookies()
  ]
});
