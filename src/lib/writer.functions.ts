import { createServerFn } from '@tanstack/react-start';
import { getRequestHeaders } from '@tanstack/react-start/server';
import { Friendly } from '~/lib/friendly';
import type { WriterApi } from '~/lib/types';
import { confirmOwner as finishOwner } from '~/server/guard';
import { demoPieces } from '~/server/demo';
import { runWriterAction } from '~/server/writer';

type Reply = { ok: true; json: string } | { ok: false; message: string };

async function answer(action: string, input: unknown): Promise<Reply> {
  try {
    const result = await runWriterAction(getRequestHeaders(), action, input);
    return { ok: true, json: JSON.stringify(result) };
  } catch (error) {
    if (error instanceof Friendly) return { ok: false, message: error.message };
    console.error(`[room] ${action}`, error);
    return { ok: false, message: 'Something went wrong. Try that again.' };
  }
}

/** The room's 2 endpoints. `runWriterAction` checks for the owner every time. */
const roomAction = createServerFn({ method: 'POST' })
  .validator((data: { action: string; json: string }) => data)
  .handler(({ data }) => answer(data.action, JSON.parse(data.json)));

const roomPhoto = createServerFn({ method: 'POST' })
  .validator((data: FormData) => data)
  .handler(({ data }) => {
    const files = data
      .getAll('file')
      .filter((file): file is File => file instanceof File)
      .map((blob) => ({ width: Number.parseInt(blob.name, 10), blob }));
    return answer('addPhoto', {
      alt: String(data.get('alt') ?? ''),
      width: Number(data.get('width')),
      height: Number(data.get('height')),
      files
    });
  });

export const confirmOwner = createServerFn({ method: 'POST' })
  .validator((data: { code: string; password: string }) => ({
    code: String(data.code).slice(0, 12),
    password: String(data.password)
  }))
  .handler(({ data }) => finishOwner(data));

/** Public sample text for the demo of the room at /demo. */
export const getDemoPieces = createServerFn({ method: 'GET' }).handler(() =>
  demoPieces()
);

function open(reply: Reply): unknown {
  if (!reply.ok) throw new Friendly(reply.message);
  return JSON.parse(reply.json);
}

/** The real room: every call goes to the server. */
export const serverApi = new Proxy({} as WriterApi, {
  get: (_, action: keyof WriterApi) =>
    action === 'addPhoto'
      ? async (input: Parameters<WriterApi['addPhoto']>[0]) => {
          const form = new FormData();
          form.set('alt', input.alt);
          form.set('width', String(input.width));
          form.set('height', String(input.height));
          for (const { width, blob } of input.files)
            form.append('file', blob, `${width}`);
          return open(await roomPhoto({ data: form }));
        }
      : async (input: unknown) =>
          open(await roomAction({ data: { action, json: JSON.stringify(input) } }))
});
