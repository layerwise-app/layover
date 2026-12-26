import { vi } from 'vitest';
import { config } from '~/config';
import { auth } from '~/lib/auth';
import type { ImportPiece, PieceFields, WriterApi } from '~/lib/types';
import { confirmOwner } from '~/server/guard';
import { runWriterAction } from '~/server/writer';

export const PASSWORD = 'end of the line 11';

export const post = (path: string, body: unknown, headers: HeadersInit = {}) =>
  auth.handler(
    new Request(`http://localhost/api/auth${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
        ...headers
      },
      body: JSON.stringify(body)
    })
  );

const cookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');

/** Reads the 6-digit code that `sendAuthEmail` logs without a mail service. */
export async function withCode(run: () => Promise<unknown>): Promise<string> {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  await run();
  await vi.waitFor(() => {
    if (!log.mock.calls.some(([line]) => /OTP for/.test(String(line))))
      throw new Error('No code yet');
  });
  const line = String(log.mock.calls.at(-1)![0]);
  log.mockRestore();
  return /(\d{6})$/.exec(line)![1]!;
}

export async function signInOwner(): Promise<Headers> {
  const code = await withCode(() =>
    post(
      '/sign-up/email',
      { name: 'x', email: config.owner, password: PASSWORD },
      // Browsers send cookies along, and that turns on more checks.
      { cookie: 'theme=light' }
    )
  );
  const result = await confirmOwner({ code, password: PASSWORD });
  if (!result.ok) throw new Error(result.message);
  const response = await post('/sign-in/email', {
    email: config.owner,
    password: PASSWORD
  });
  return new Headers({ cookie: cookies(response) });
}

export const writerFor = (headers: Headers) =>
  new Proxy({} as WriterApi, {
    get: (_, action: string) => (input: unknown) =>
      runWriterAction(headers, action, input)
  });

export const fields = (over: Partial<PieceFields> = {}): PieceFields => ({
  title: 'A test stop',
  stop: 'Test corner',
  summary: '',
  body: 'It rained.',
  slug: '',
  topicId: 'weather',
  photoId: null,
  showReplay: false,
  ...over
});

export const importable = (over: Partial<ImportPiece> = {}): ImportPiece => ({
  ...fields(over),
  status: 'draft',
  publishedAt: null,
  ...over
});

export const visitor = (ip: string) => new Headers({ 'cf-connecting-ip': ip });
