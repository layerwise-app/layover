import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, type CSSProperties } from 'react';
import { config } from '~/config';
import { Picture } from '~/components/Bits';
import { Folder } from '~/components/Folder';
import { JoinReaders } from '~/components/JoinReaders';
import { RideChooser } from '~/components/RideChooser';
import { RouteLine } from '~/components/RouteLine';
import { StopTable } from '~/components/StopTable';
import { getHome } from '~/lib/pages.functions';
import { siteUrl } from '~/lib/site';
import {
  count,
  formatDate,
  formatDuration,
  formatTime,
  minuteOfDay
} from '~/lib/time';
import type { Stop } from '~/lib/types';
import { noteVisit, useReaderMemory } from '~/lib/visit';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/')({
  loader: () => getHome(),
  head: () =>
    seo({
      title: `${config.name}, by ${config.writer.name}`,
      description: config.description,
      path: '/',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Blog',
        name: config.name,
        description: config.description,
        url: siteUrl('/'),
        author: { '@type': 'Person', name: config.writer.name }
      }
    }),
  component: Home
});

/** A corner of the route. The type size carries the line's width. */
function Via({ style }: { style: CSSProperties }) {
  return (
    <span
      className='via'
      aria-hidden='true'
      style={{ fontSize: 'var(--line-width)', ...style }}
    />
  );
}

const LEFT = 'var(--lane)';
const RIGHT = 'calc(100% - var(--lane))';

function Home() {
  const { now, stops, opening } = Route.useLoaderData();
  useEffect(() => noteVisit(), []);
  const first = stops[0];
  if (!first)
    return (
      <Folder>
        <div className='plain-page'>
          <h1 className='big'>The first stop isn’t written yet.</h1>
          <p className='lede'>
            {config.writer.firstName} has {config.layoverMinutes} minutes at the end
            of the line. Come back soon.
          </p>
          <div style={{ marginTop: 56 }}>
            <JoinReaders heading='Hear about the first one' />
          </div>
        </div>
      </Folder>
    );
  return (
    <Folder>
      <div className='home'>
        <RouteLine deps={stops} />
        <section className='newest' aria-label='The newest piece'>
          <Via style={{ left: LEFT, top: 0 }} />
          <p className='strip'>
            <span>Newest stop</span>
            <span>{formatTime(first.at)}</span>
            <span>{first.stop}</span>
            <time dateTime={new Date(first.at).toISOString()}>
              {formatDate(first.at)}
            </time>
          </p>
          <h1>
            <HeadDot />
            <Link to='/pieces/$slug' params={{ slug: first.slug }}>
              {first.title}
            </Link>
          </h1>
          <div className={first.photo ? 'newest-body' : 'newest-body no-photo'}>
            {first.photo ? (
              <Picture
                photo={first.photo}
                eager
                sizes='(min-width: 760px) 56vw, 100vw'
              />
            ) : null}
            <div className='opening'>
              <div dangerouslySetInnerHTML={{ __html: opening }} />
              <Link className='btn' to='/pieces/$slug' params={{ slug: first.slug }}>
                Keep reading, {formatDuration(first.seconds)}
              </Link>
            </div>
          </div>
          <Via style={{ left: LEFT, bottom: 40 }} />
        </section>

        {stops.length > 2 ? <ThisHour now={now} stops={stops} /> : null}

        {config.parts.ride ? <RideChooser stops={stops} /> : null}

        <section className='timetable' aria-labelledby='timetable-title'>
          <Via style={{ left: LEFT, top: -2 }} />
          <div className='timetable-head'>
            <h2 className='big' id='timetable-title'>
              Timetable
            </h2>
            <SinceLastTime stops={stops} />
          </div>
          <StopTable stops={stops.slice(0, 9)} caption='The 9 newest pieces' />
          <Link to='/line/{-$topic}' className='more'>
            Ride the whole line, {count(stops.length, 'stop')}
          </Link>
        </section>

        <section className='terminus'>
          {config.parts.readers ? (
            <JoinReaders heading='Know when there’s a new stop' />
          ) : null}
          <p className='about'>{config.writer.about}</p>
          <Via style={{ left: LEFT, bottom: 'calc(var(--line-width) * 3)' }} />
          <span
            className='dot'
            aria-hidden='true'
            style={{ left: LEFT, bottom: 0, top: 'auto', marginBottom: 'calc(var(--line-width) * 0.9)' }}
          />
        </section>
      </div>
    </Folder>
  );
}

const HeadDot = () => (
  <span
    className='dot'
    aria-hidden='true'
    style={{ left: 'calc(var(--lane) * -1 + 0.05em)', top: '0.46em' }}
  />
);

/** The piece whose clock time is nearest to now, where the bus is. */
function ThisHour({ now, stops }: { now: number; stops: Stop[] }) {
  const minute = minuteOfDay(now);
  const apart = (stop: Stop) => {
    const gap = Math.abs(minuteOfDay(stop.at) - minute);
    return Math.min(gap, 1440 - gap);
  };
  const near = stops
    .slice(1)
    .reduce((best, stop) => (apart(stop) < apart(best) ? stop : best));
  const [clock, half] = formatTime(now).split(' ');
  return (
    <section className='hour' aria-labelledby='hour-title'>
      <Via style={{ left: RIGHT, top: 60 }} />
      <p className='clock'>
        {clock}
        <small>{half}</small>
      </p>
      <div className='near'>
        <h2 id='hour-title'>
          That’s the time in {config.writer.city}. The nearest one on the timetable
          is the {formatTime(near.at)}.
        </h2>
        <Link to='/pieces/$slug' params={{ slug: near.slug }}>
          {near.title}
        </Link>
        <p>{near.summary}</p>
      </div>
      <Via style={{ left: RIGHT, bottom: -2 }} />
    </section>
  );
}

function SinceLastTime({ stops }: { stops: Stop[] }) {
  const { lastVisit } = useReaderMemory();
  if (!lastVisit) return null;
  const fresh = stops.filter((stop) => stop.at > lastVisit).length;
  return (
    <p className='strip' style={{ border: 0, padding: 0 }}>
      {fresh
        ? `${count(fresh, 'new stop')} since you were here on ${formatDate(lastVisit)}`
        : `Nothing new since you were here on ${formatDate(lastVisit)}`}
    </p>
  );
}
