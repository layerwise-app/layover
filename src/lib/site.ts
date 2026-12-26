import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequestUrl } from '@tanstack/react-start/server';
import { config } from '~/config';

/** What search engines and link previews read about this site. */
export const site = {
  name: config.name,
  description: config.description,
  url: config.url,
  /** Drawn by the site itself; see `src/server/og.ts`. */
  image: '/og/home.png',
  imageAlt: `${config.name}. ${config.tagline}`,
  /** The `content` of Google Search Console's HTML tag, if it's used. */
  googleSiteVerification: ''
};

/** Public pages in `/sitemap.xml`. Published pieces are added to these. */
export const sitemapPaths: string[] = [
  '/',
  '/line',
  ...config.topics.map((topic) => `/line/${topic.id}`)
];

const requestOrigin = createIsomorphicFn()
  .server(() => getRequestUrl().origin)
  .client(() => window.location.origin);

/** Absolute URL for a path or a `public/` file on this site. */
export function siteUrl(path = '/'): string {
  return new URL(path, site.url || requestOrigin()).toString();
}
