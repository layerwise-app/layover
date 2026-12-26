import { createServerFn } from '@tanstack/react-start';
import {
  getRequestHeaders,
  setResponseHeader
} from '@tanstack/react-start/server';
import { currentOwner } from '~/server/guard';
import * as pages from '~/server/pages';
import * as visitors from '~/server/visitors';

/** What public pages load. Nothing here needs, or shows, an account. */

const text = (max: number) => (value: string) => String(value).slice(0, max);

export const getHome = createServerFn({ method: 'GET' }).handler(() =>
  pages.homePage()
);
export const getStops = createServerFn({ method: 'GET' }).handler(() =>
  pages.allStops()
);
export const getPiecePage = createServerFn({ method: 'GET' })
  .validator(text(200))
  .handler(({ data }) => pages.piecePage(data));
export const getReplay = createServerFn({ method: 'GET' })
  .validator(text(200))
  .handler(({ data }) => pages.replayFor(data));
export const getSearch = createServerFn({ method: 'GET' })
  .validator(text(200))
  .handler(({ data }) => pages.searchPage(data));

export const getSharedDraft = createServerFn({ method: 'GET' })
  .validator(text(40))
  .handler(({ data }) => {
    setResponseHeader('x-robots-tag', 'noindex, nofollow');
    setResponseHeader('cache-control', 'private, no-store');
    setResponseHeader('referrer-policy', 'no-referrer');
    return visitors.sharedDraft(data);
  });

/** Whether the person looking is the owner, for the way into the room. */
export const getIsOwner = createServerFn({ method: 'GET' }).handler(async () =>
  Boolean(await currentOwner(getRequestHeaders()))
);

type Join = { email: string; website: string };
export const joinReaders = createServerFn({ method: 'POST' })
  .validator((data: Join) => data)
  .handler(({ data }) => visitors.joinReaders(getRequestHeaders(), data));

export const confirmReader = createServerFn({ method: 'POST' })
  .validator((data: { key: string }) => data)
  .handler(({ data }) => visitors.confirmReader(data));
export const leaveReaders = createServerFn({ method: 'POST' })
  .validator((data: { key: string }) => data)
  .handler(({ data }) => visitors.leaveReaders(data));

type LetterInput = {
  slug: string;
  name: string;
  email: string;
  body: string;
  website: string;
};
export const writeBack = createServerFn({ method: 'POST' })
  .validator((data: LetterInput) => data)
  .handler(({ data }) => visitors.writeBack(getRequestHeaders(), data));

type NoteInput = { key: string; name: string; body: string; website: string };
export const addNote = createServerFn({ method: 'POST' })
  .validator((data: NoteInput) => data)
  .handler(({ data }) => visitors.addNote(getRequestHeaders(), data));
