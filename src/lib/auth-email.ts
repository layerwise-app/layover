import { env } from 'cloudflare:workers';
import { config } from '~/config';
import { take } from '~/server/limits';
import { takeMail } from '~/server/mail';

export type AuthEmailType =
  'sign-in' | 'email-verification' | 'forget-password';

/**
 * Sends the owner a 6-digit code. Nobody else has an account, so no other
 * address is ever sent one. Codes count toward the site's daily email total.
 */
export async function sendAuthEmail(params: {
  email: string;
  otp: string;
  type: AuthEmailType;
}): Promise<void> {
  if (params.email.toLowerCase() !== config.owner.toLowerCase()) return;
  if (!(await take('owner-code', config.limits.ownerCodesPerHour, 3_600_000)))
    throw new Error('Too many codes were sent. Wait an hour and try again.');
  if (!(await takeMail(true)))
    throw new Error('The site has sent all its email for today.');

  const authEmailUrl = env.AUTH_EMAIL_URL;
  if (!authEmailUrl) {
    console.log(
      `[auth] OTP for ${params.email} (${params.type}): ${params.otp}`
    );
    return;
  }

  const response = await fetch(authEmailUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params)
  });
  if (!response.ok) {
    throw new Error(
      `Authentication email service responded with ${response.status}`
    );
  }
}
