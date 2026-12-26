import { env } from 'cloudflare:workers';
import { and, eq, sql } from 'drizzle-orm';
import { config } from '~/config';
import { db } from '~/db';
import { counter } from '~/db/schema';
import { escapeHtml } from '~/lib/markdown';
import { dayKey } from '~/lib/time';
import { takeFrom } from '~/server/limits';
import type { SendEmailInput } from '~/lib/email';

const MAIL = 'mail';
const mailDay = (now: number) => Date.parse(`${dayKey(now)}T00:00:00Z`);

/**
 * Takes 1 place in the day's email total. Mail that visitors cause stops a
 * little early, so the owner can always reset a password.
 */
export function takeMail(
  forOwnerSignIn: boolean,
  now = Date.now()
): Promise<boolean> {
  const { emailsPerDay, emailsKeptForOwner } = config.limits;
  return takeFrom(
    MAIL,
    forOwnerSignIn ? emailsPerDay : emailsPerDay - emailsKeptForOwner,
    mailDay(now),
    now
  );
}

export async function sendMail(
  message: SendEmailInput,
  now = Date.now()
): Promise<boolean> {
  if (!(await takeMail(false, now))) {
    console.warn('[email] The daily total is used up.');
    return false;
  }
  const { error } = await env.EMAIL.send(message);
  if (!error) return true;
  console.warn(`[email] ${error.code} ${error.message}`);
  // It never went out, so give the place back.
  await db
    .update(counter)
    .set({ count: sql`${counter.count} - 1` })
    .where(and(eq(counter.key, MAIL), eq(counter.window, mailDay(now))));
  return false;
}

/** The site's plain email layout: a green band, the text, and 1 button. */
export function mailLayout(options: {
  heading: string;
  /** Already safe HTML. */
  html: string;
  button?: { label: string; url: string };
  footer: string;
}): string {
  const c = config.colors.day;
  const sans = 'Arial, Helvetica, sans-serif';
  const button = options.button
    ? `<p style="margin:28px 0"><a href="${escapeHtml(options.button.url)}" style="display:inline-block;background:${c.line};color:${c.onLine};font-family:${sans};font-weight:bold;font-size:17px;line-height:1;padding:16px 22px;text-decoration:none">${escapeHtml(options.button.label)}</a></p>`
    : '';
  return `<!doctype html><html lang="en"><body style="margin:0;padding:0;background:#ffffff"><div style="max-width:560px;margin:0 auto"><div style="background:${c.frame};color:${c.onFrame};font-family:${sans};font-weight:bold;font-size:22px;line-height:1;padding:20px 24px;border-bottom:10px solid ${c.line}">${escapeHtml(config.name)}</div><div style="padding:32px 24px;color:${c.ink};font-family:Georgia,serif;font-size:18px;line-height:1.55"><h1 style="margin:0 0 18px;font-family:${sans};font-size:30px;line-height:1.1;letter-spacing:-0.5px">${escapeHtml(options.heading)}</h1>${options.html}${button}<p style="margin:36px 0 0;padding-top:14px;border-top:1px solid ${c.ink};font-family:${sans};font-size:13px;line-height:1.5;color:${c.quiet}">${escapeHtml(options.footer)}</p></div></div></body></html>`;
}
