import { createFileRoute } from '@tanstack/react-router';
import { jsonPage } from '~/server/pages';

export const Route = createFileRoute('/feed.json')({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify(await jsonPage()), {
          headers: {
            'content-type': 'application/feed+json; charset=utf-8',
            'access-control-allow-origin': '*'
          }
        })
    }
  }
});
