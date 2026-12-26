import { getPlatformProxy } from 'wrangler';
import type { SendEmailInput, SendEmailResult } from '~/lib/email';

// Stands in for `cloudflare:workers`: a real, empty D1 database for each test
// file, and mail and storage that only remember what they were given.
const platform = await getPlatformProxy<{ DB: D1Database }>({
  configPath: 'tests/wrangler.jsonc',
  persist: false,
  remoteBindings: false
});

export const sent: SendEmailInput[] = [];
export const codes: { email: string; otp: string; type: string }[] = [];
export const stored = new Map<string, { bytes: ArrayBuffer; contentType: string }>();
export const mail = { fail: false };

export const env = {
  DB: platform.env.DB,
  BETTER_AUTH_URL: 'http://localhost',
  BETTER_AUTH_SECRET: 'a-secret-only-for-tests-0123456789abcdef',
  AUTH_EMAIL_URL: '',
  EMAIL: {
    async send(message: SendEmailInput): Promise<SendEmailResult> {
      if (mail.fail)
        return { data: null, error: { code: 'send_failed', message: 'Down' } };
      sent.push(message);
      return { data: { id: String(sent.length) }, error: null };
    }
  },
  STORAGE: {
    async put(key: string, bytes: ArrayBuffer, options: { contentType: string }) {
      stored.set(key, { bytes, contentType: options.contentType });
    },
    async get(key: string) {
      const found = stored.get(key);
      return found
        ? { body: new Uint8Array(found.bytes), contentType: found.contentType }
        : null;
    },
    async delete(keys: string | string[]) {
      for (const key of [keys].flat()) stored.delete(key);
    }
  }
};

export const waitUntil = (promise: Promise<unknown>) => void promise;
export const close = () => platform.dispose();
