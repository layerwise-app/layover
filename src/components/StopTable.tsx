import { Link } from '@tanstack/react-router';
import { Fragment } from 'react';
import { topicById } from '~/config';
import { Mark } from '~/components/Bits';
import { formatDate, formatTime, seasonOf } from '~/lib/time';
import type { Stop } from '~/lib/types';
import { useReaderMemory } from '~/lib/visit';

/** The printed timetable: 1 row for each stop. */
export function StopTable({
  stops,
  seasons = false,
  caption
}: {
  stops: Stop[];
  seasons?: boolean;
  caption: string;
}) {
  const { read, lastVisit } = useReaderMemory();
  let season = '';
  return (
    <table className='table'>
      <caption className='sr'>{caption}</caption>
      <thead>
        <tr>
          <th scope='col'>Time</th>
          <th scope='col'>Title</th>
          <th scope='col'>Stop</th>
          <th scope='col'>Branch</th>
          <th scope='col'>Date</th>
          <th scope='col'>Ride</th>
        </tr>
      </thead>
      <tbody>
        {stops.map((stop) => {
          const next = seasonOf(stop.at).key;
          const turned = seasons && next !== season;
          season = next;
          return (
            <Fragment key={stop.slug}>
              {turned ? (
                <tr className='season'>
                  <th scope='rowgroup' colSpan={6}>
                    {seasonLabel(stop.at)}
                  </th>
                </tr>
              ) : null}
              <tr>
                <td className='when'>{formatTime(stop.at)}</td>
                <td className='title'>
                  <Link to='/pieces/$slug' params={{ slug: stop.slug }}>
                    {stop.title}
                  </Link>
                  {read.includes(stop.slug) ? (
                    <span className='seen'> Read</span>
                  ) : lastVisit && stop.at > lastVisit ? (
                    <span className='new'>New</span>
                  ) : null}
                </td>
                <td>{stop.stop}</td>
                <td className='topic'>
                  <Mark topic={stop.topicId} /> {topicById(stop.topicId).name}
                </td>
                <td>{formatDate(stop.at)}</td>
                <td>{Math.max(1, Math.round(stop.seconds / 60))} min</td>
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

export function seasonLabel(at: number): string {
  const { season, year } = seasonOf(at);
  return season === 'Winter'
    ? `Winter ${year - 1}–${String(year).slice(2)}`
    : `${season} ${year}`;
}
