import { createFileRoute } from '@tanstack/react-router';
import { sitemapPage } from '~/server/pages';

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: async () =>
        new Response(await sitemapPage(), {
          headers: { 'content-type': 'application/xml; charset=utf-8' }
        })
    }
  }
});
