import { createFileRoute } from '@tanstack/react-router';
import { ogPng } from '~/server/og';
import { previewCard } from '~/server/pages';

/** Link preview images, like `/og/teeth.png`. */
export const Route = createFileRoute('/og/$name')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const card = await previewCard(params.name.replace(/\.png$/, ''));
        if (!card) return new Response('Not found', { status: 404 });
        const png = await ogPng(card);
        return new Response(png as Uint8Array<ArrayBuffer>, {
          headers: {
            'content-type': 'image/png',
            'cache-control': 'public, max-age=3600'
          }
        });
      }
    }
  }
});
