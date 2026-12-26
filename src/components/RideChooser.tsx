import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { config } from '~/config';
import { chooseRide, rideSeconds } from '~/lib/ride';
import { count, formatDuration } from '~/lib/time';
import type { Stop } from '~/lib/types';
import { forgetRead, startRide, useReaderMemory } from '~/lib/visit';

const MAX = 60;

/** "I have 6 minutes": 1 to 3 pieces that fit, and never a second over. */
export function RideChooser({ stops }: { stops: Stop[] }) {
  const { read } = useReaderMemory();
  const [text, setText] = useState('6');
  const [ride, setRide] = useState<{ stops: Stop[]; minutes: number; from: number } | null>(null);
  const plan = useRef<HTMLDivElement>(null);
  const minutes = Math.min(MAX, Math.max(0, Math.floor(Number(text) || 0)));
  const unread = stops.filter((stop) => !read.includes(stop.slug)).length;

  const choose = () => {
    const picked = chooseRide(stops, minutes, new Set(read));
    setRide({ stops: picked, minutes, from: Date.now() });
    startRide(
      picked.length ? { slugs: picked.map((stop) => stop.slug), minutes } : null
    );
    requestAnimationFrame(() => plan.current?.focus({ preventScroll: true }));
  };
  const change = (by: number) => {
    setText(String(Math.min(MAX, Math.max(1, minutes + by))));
    setRide(null);
  };

  const total = ride ? rideSeconds(ride.stops) : 0;
  let clock = ride?.from ?? 0;
  return (
    <section className='ride on-line' id='ride' aria-labelledby='ride-title'>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (minutes > 0) choose();
        }}
      >
        <div className='ride-ask'>
          <h2 id='ride-title'>
            <label htmlFor='minutes'>I have</label>
          </h2>
          <span className='ride-number'>
            <input
              id='minutes'
              type='number'
              inputMode='numeric'
              min={1}
              max={MAX}
              value={text}
              aria-label='Minutes you have'
              onFocus={(event) => event.target.select()}
              onChange={(event) => {
                setText(event.target.value.slice(0, 2));
                setRide(null);
              }}
            />
            <button type='button' aria-label='1 minute less' disabled={minutes <= 1} onClick={() => change(-1)}>
              −
            </button>
            <button type='button' aria-label='1 minute more' disabled={minutes >= MAX} onClick={() => change(1)}>
              +
            </button>
          </span>
          <span>{minutes === 1 ? 'minute' : 'minutes'}</span>
        </div>
        <div className='ride-foot'>
          <button className='btn dark-btn' disabled={minutes < 1}>
            {ride?.stops.length ? 'Pick a different ride' : 'Pick my ride'}
          </button>
          <p>
            You get 1 to 3 pieces that fit, and none you have read.{' '}
            {read.length > 0 ? `${count(unread, 'piece')} left to read.` : null}
          </p>
        </div>
      </form>

      <div ref={plan} tabIndex={-1} aria-live='polite' style={{ outline: 'none' }}>
        {ride && ride.stops.length > 0 ? (
          <>
            <ol className='ride-plan'>
              {ride.stops.map((stop) => {
                const at = clock;
                clock += stop.seconds * 1000;
                return (
                  <li key={stop.slug}>
                    <time dateTime={new Date(at).toISOString()}>{formatLocal(at)}</time>
                    <Link to='/pieces/$slug' params={{ slug: stop.slug }}>
                      {stop.title}
                    </Link>
                    <span>{formatDuration(stop.seconds)}</span>
                  </li>
                );
              })}
              <li>
                <time dateTime={new Date(clock).toISOString()}>{formatLocal(clock)}</time>
                <span>
                  {ride.minutes * 60 > total
                    ? `Off the bus, with ${formatDuration(ride.minutes * 60 - total)} to spare`
                    : 'Off the bus, right on time'}
                </span>
                <span>{formatDuration(total)}</span>
              </li>
            </ol>
            <div className='ride-foot'>
              <Link
                className='btn dark-btn'
                to='/pieces/$slug'
                params={{ slug: ride.stops[0]!.slug }}
              >
                Start the ride
              </Link>
              <p>
                How this was worked out: every word is counted, footnotes too, at{' '}
                {config.reading.wordsPerMinute} words a minute, plus{' '}
                {config.reading.secondsPerPhoto} seconds for each photo. You may be
                faster.
              </p>
            </div>
          </>
        ) : ride && unread === 0 ? (
          <div className='ride-foot'>
            <p>You have read every piece here. Thank you. Want to ride again?</p>
            <button
              type='button'
              className='btn dark-btn'
              onClick={() => {
                forgetRead();
                setRide(null);
              }}
            >
              Forget what I have read
            </button>
          </div>
        ) : ride ? (
          <p className='ride-foot'>
            Nothing you haven’t read fits in {count(ride.minutes, 'minute')}. The
            shortest one left takes{' '}
            {formatDuration(
              Math.min(
                ...stops
                  .filter((stop) => !read.includes(stop.slug))
                  .map((stop) => stop.seconds)
              )
            )}
            .
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** The reader's own clock, since it's their ride. */
const formatLocal = (at: number) =>
  new Date(at)
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    .replace(/\u202f/g, ' ');

