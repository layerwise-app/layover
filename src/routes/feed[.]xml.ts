import { createFileRoute } from '@tanstack/react-router';
import { rssPage } from '~/server/pages';

export const Route = createFileRoute('/feed.xml')({
  server: {
    handlers: {
      GET: async () =>
        new Response(await rssPage(), {
          headers: { 'content-type': 'application/rss+xml; charset=utf-8' }
        })
    }
  }
});
