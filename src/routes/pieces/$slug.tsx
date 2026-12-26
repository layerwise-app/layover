import { createFileRoute, Link, notFound } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { config, topicById } from '~/config';
import { Mark, Picture } from '~/components/Bits';
import { Folder } from '~/components/Folder';
import { LetterBox } from '~/components/LetterBox';
import { Prose } from '~/components/Prose';
import { Replay } from '~/components/Replay';
import { getPiecePage } from '~/lib/pages.functions';
import { siteUrl } from '~/lib/site';
import { formatDate, formatDuration, formatTime } from '~/lib/time';
import type { Stop } from '~/lib/types';
import { markRead, noteVisit, useReaderMemory } from '~/lib/visit';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/pieces/$slug')({
  loader: async ({ params }) => {
    const page = await getPiecePage({ data: params.slug });
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return seo({ title: 'Not a stop', noindex: true });
    const { stop } = loaderData;
    const url = siteUrl(`/pieces/${params.slug}`);
    const image = `/og/${params.slug}.png`;
    return seo({
      title: `${stop.title}, ${config.name}`,
      description: stop.summary,
      path: `/pieces/${params.slug}`,
      type: 'article',
      image,
      imageAlt: `${stop.title}. ${stop.stop}, ${formatDate(stop.at)}.`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: stop.title,
        description: stop.summary,
        datePublished: new Date(stop.at).toISOString(),
        wordCount: stop.words,
        articleSection: topicById(stop.topicId).name,
        inLanguage: 'en-US',
        url,
        mainEntityOfPage: url,
        image: [
          siteUrl(image),
          ...(stop.photo ? [siteUrl(stop.photo.sizes.at(-1)!.url)] : [])
        ],
        author: { '@type': 'Person', name: config.writer.name, url: siteUrl('/') },
        publisher: { '@type': 'Person', name: config.writer.name }
      }
    });
  },
  component: PiecePage
});

function PiecePage() {
  const { stop, html, number, total, next, previous, now } = Route.useLoaderData();
  const end = useRef<HTMLSpanElement>(null);
  const memory = useReaderMemory();

  useEffect(() => noteVisit(), []);
  // Read means the end came into view, not that the page was opened.
  useEffect(() => {
    if (!end.current) return;
    const opened = Date.now();
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && Date.now() - opened > 3000) {
        markRead(stop.slug);
        observer.disconnect();
      }
    });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [stop.slug]);

  return (
    <Folder>
      <article className='piece'>
        <div className='rail' aria-hidden='true'>
          <i />
        </div>
        <header className='piece-head'>
          <p className='strip'>
            <span>
              Stop {number} of {total}
            </span>
            <span>{formatTime(stop.at)}</span>
            {stop.stop ? <span>{stop.stop}</span> : null}
            <time dateTime={new Date(stop.at).toISOString()}>
              {formatDate(stop.at)}
            </time>
            <Link to='/line/{-$topic}' params={{ topic: stop.topicId }}>
              <Mark topic={stop.topicId} /> {topicById(stop.topicId).name}
            </Link>
            <span>{formatDuration(stop.seconds)}</span>
          </p>
          <h1>
            <span
              className='dot'
              aria-hidden='true'
              style={{ left: 'calc(var(--lane) * -1 + 0.05em)', top: '0.46em' }}
            />
            {stop.title}
          </h1>
          {stop.photo ? (
            <Picture photo={stop.photo} eager sizes='(min-width: 760px) 86vw, 100vw' />
          ) : null}
        </header>
        <div className='piece-body'>
          <Prose html={html} />
          <span ref={end} aria-hidden='true' />
          <p className='print-only' style={{ marginTop: 24 }}>
            {config.writer.name}, {formatDate(stop.at)}. {siteUrl(`/pieces/${stop.slug}`)}
          </p>
          <div className='after'>
            {stop.replay ? <Replay slug={stop.slug} /> : null}
            {config.parts.letters ? <LetterBox slug={stop.slug} /> : null}
          </div>
        </div>
      </article>
      <Onward
        next={next}
        previous={previous}
        now={now}
        current={stop.slug}
        ride={memory.ride?.slugs ?? []}
      />
    </Folder>
  );
}

/** The line turns and runs on to the next stop. */
function Onward({
  next,
  previous,
  current,
  ride
}: {
  next: Stop | null;
  previous: Stop | null;
  now: number;
  current: string;
  ride: string[];
}) {
  const { read } = useReaderMemory();
  const place = ride.indexOf(current);
  const upNext = place >= 0 ? ride[place + 1] : undefined;
  const lastOfRide = place >= 0 && !upNext;
  const turn = (
    <svg aria-hidden='true' style={{ marginInline: 'calc(var(--gutter) * -1)', width: 'calc(100% + var(--gutter) * 2)', overflow: 'hidden' }}>
      <g className='turn'>
        <path d='M0 0V60L50 110H4000' />
      </g>
    </svg>
  );
  if (upNext)
    return (
      <Link className='onward' to='/pieces/$slug' params={{ slug: upNext }}>
        {turn}
        <span className='end'>
          <span className='strip' style={{ border: 0, padding: 0 }}>
            <span>
              Next on your ride, {place + 2} of {ride.length}
            </span>
          </span>
          <b>
            <NextTitle slug={upNext} fallback={next} />
          </b>
        </span>
      </Link>
    );
  if (!next)
    return (
      <div className='onward'>
        {turn}
        <div className='end'>
          <p>This was the first stop, so it’s the end of the line.</p>
          <b>
            <Link to='/'>Back to the newest</Link>
          </b>
        </div>
      </div>
    );
  return (
    <>
      <Link className='onward' to='/pieces/$slug' params={{ slug: next.slug }}>
        {turn}
        <span className='end'>
          <span className='strip' style={{ border: 0, padding: 0 }}>
            <span>
              {lastOfRide ? 'That was your ride. The line goes on to' : 'Next stop'}
              {read.includes(next.slug) ? ', which you have read' : ''}
            </span>
            <span>{formatTime(next.at)}</span>
            <span>{next.stop}</span>
            <span>{formatDuration(next.seconds)}</span>
          </span>
          <b>{next.title}</b>
        </span>
      </Link>
      {previous ? (
        <p className='onward-back'>
          <Link to='/pieces/$slug' params={{ slug: previous.slug }}>
            Or go back up the line to “{previous.title}”
          </Link>
        </p>
      ) : null}
    </>
  );
}

function NextTitle({ slug, fallback }: { slug: string; fallback: Stop | null }) {
  const titles = Route.useLoaderData({ select: (page) => page.titles });
  return <>{titles[slug] ?? fallback?.title}</>;
}
