import { createFileRoute } from '@tanstack/react-router';
import { env } from 'cloudflare:workers';
import { currentOwner } from '~/server/guard';
import { photoIsOpen, photoKey } from '~/server/photos';

/** Photos from the writer's room, checked on every request. */
export const Route = createFileRoute('/photo/$id/$width')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const missing = () => new Response('Not found', { status: 404 });
        const key = new URL(request.url).searchParams.get('key');
        const open = await photoIsOpen(params.id, key);
        if (!open && !(await currentOwner(request.headers))) return missing();
        const file = await photoKey(params.id, Number(params.width));
        const object = file ? await env.STORAGE.get(file) : null;
        if (!object) return missing();
        return new Response(object.body, {
          headers: {
            'content-type': object.contentType,
            'content-disposition': 'inline',
            'x-content-type-options': 'nosniff',
            // Public only while it's in a published piece.
            'cache-control':
              open && !key ? 'public, max-age=3600' : 'private, no-store'
          }
        });
      }
    }
  }
});
