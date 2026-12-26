import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { config } from '~/config';
import { Mark } from '~/components/Bits';
import { formatDate, formatDay, formatTime, count } from '~/lib/time';
import type { DeskPiece } from '~/lib/types';
import { useRoom } from '~/room/api';
import { Tickets } from '~/room/Tickets';
import { useLoad } from '~/room/useLoad';
import { RoomLink, Trouble, waiting } from '~/room/WritersRoom';

export function Desk() {
  const { api, base, demo } = useRoom();
  const navigate = useNavigate();
  const { data, problem, reload } = useLoad(() => api.desk(null));
  const [starting, setStarting] = useState('');
  const [failed, setFailed] = useState('');

  const start = async (clock: boolean) => {
    setStarting(clock ? 'clock' : 'plain');
    setFailed('');
    try {
      const { id } = await api.createPiece(null);
      if (clock) sessionStorage.setItem('layover:start', id);
      await navigate({ to: `${base}/write/${id}` as '/' });
    } catch (error) {
      setFailed(error instanceof Error ? error.message : 'That didn’t work.');
      setStarting('');
    }
  };

  if (problem) return <Trouble text={problem} retry={() => void reload()} />;
  if (!data) return waiting;
  const now = Date.now();
  const drafts = data.pieces.filter((p) => p.status === 'draft');
  const waitingPieces = data.pieces
    .filter((p) => p.status === 'live' && p.publishedAt! > now)
    .sort((a, b) => a.publishedAt! - b.publishedAt!);
  const out = data.pieces
    .filter((p) => p.status === 'live' && p.publishedAt! <= now)
    .sort((a, b) => b.publishedAt! - a.publishedAt!);

  return (
    <div className='desk'>
      <div className='start'>
        <h1 className='sr'>{config.writer.firstName}’s desk</h1>
        <button
          type='button'
          className='start-clock'
          disabled={Boolean(starting)}
          onClick={() => void start(true)}
        >
          <b>{config.layoverMinutes}:00</b>
          <span>Start a layover</span>
          <small>A new page, 1 line, and the time that’s left</small>
        </button>
        <button
          type='button'
          className='start-plain'
          disabled={Boolean(starting)}
          onClick={() => void start(false)}
        >
          <span>New piece</span>
          <small>No clock</small>
        </button>
      </div>
      {failed ? (
        <p className='problem' role='alert' style={{ padding: '16px var(--gutter) 0' }}>
          {failed}
        </p>
      ) : null}

      <Tickets tickets={data.tickets} today={data.today} />

      <div className='room-page desk-lists'>
        {data.unreadLetters ? (
          <p className='desk-word'>
            <RoomLink to='letters'>
              {count(data.unreadLetters, 'new letter')}
            </RoomLink>
          </p>
        ) : null}
        {data.samplesShowing && !demo ? (
          <p className='desk-word plain-word'>
            The site is showing the sample pieces. They step aside when you publish
            your first one. To hide them now, set <code>showSamples</code> to{' '}
            <code>false</code> in <code>src/config.ts</code>.
          </p>
        ) : null}

        <PieceList title='Drafts' pieces={drafts} empty='No drafts. Start a layover and see what turns up.' when={(p) => `Changed ${formatDay(p.updatedAt)}, ${formatTime(p.updatedAt)}`} />
        {waitingPieces.length ? (
          <PieceList title='Waiting for their time' pieces={waitingPieces} when={(p) => `${formatDate(p.publishedAt!)}, ${formatTime(p.publishedAt!)}`} />
        ) : null}
        <PieceList title='Out on the line' pieces={out} empty='Nothing is out yet.' when={(p) => formatDate(p.publishedAt!)} />
      </div>
    </div>
  );
}

function PieceList({
  title,
  pieces,
  when,
  empty
}: {
  title: string;
  pieces: DeskPiece[];
  when: (piece: DeskPiece) => string;
  empty?: string;
}) {
  const { base } = useRoom();
  return (
    <section className='desk-list'>
      <h2>
        {title} <span>{pieces.length || ''}</span>
      </h2>
      {pieces.length ? (
        <ul>
          {pieces.map((piece) => (
            <li key={piece.id}>
              <Mark topic={piece.topicId} />
              <Link to={`${base}/write/${piece.id}` as '/'}>
                {piece.title || 'No title yet'}
              </Link>
              <span className='facts'>
                {piece.notes ? <b>{count(piece.notes, 'comment')}</b> : null}
                {piece.shared ? <span>Shared by link</span> : null}
                <span>{count(piece.words, 'word')}</span>
                <span>{when(piece)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className='hint'>{empty}</p>
      )}
    </section>
  );
}
