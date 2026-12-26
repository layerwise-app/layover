import { useEffect, useRef } from 'react';
import { count } from '~/lib/time';
import type { TicketInfo } from '~/lib/types';

const DAYS = 21;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The last 3 weeks as tickets. A day with writing in it is punched. */
export function Tickets({ tickets, today }: { tickets: TicketInfo[]; today: string }) {
  const row = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (row.current) row.current.scrollLeft = row.current.scrollWidth;
  }, []);
  const end = Date.parse(`${today}T12:00:00Z`);
  const days = Array.from({ length: DAYS }, (_, i) => {
    const date = new Date(end - (DAYS - 1 - i) * 86_400_000);
    const day = date.toISOString().slice(0, 10);
    return { day, date, ticket: tickets.find((t) => t.day === day) };
  });
  const punched = days.filter((d) => d.ticket).length;
  return (
    <section className='tickets' aria-labelledby='tickets-title'>
      <h2 id='tickets-title'>
        {punched
          ? `${count(punched, 'ticket')} punched in 3 weeks`
          : 'A day you write in gets punched'}
      </h2>
      <ol ref={row} tabIndex={0} aria-label='Writing days, oldest first'>
        {days.map(({ day, date, ticket }) => (
          <li
            key={day}
            className={`ticket${ticket ? ' punched' : ''}${day === today ? ' today' : ''}`}
          >
            <span>{WEEK[date.getUTCDay()]}</span>
            <b>{date.getUTCDate()}</b>
            <span>{MONTHS[date.getUTCMonth()]}</span>
            <small>
              {ticket ? count(ticket.words, 'word') : day === today ? 'Today' : ''}
            </small>
          </li>
        ))}
      </ol>
    </section>
  );
}
