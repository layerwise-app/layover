import { useState } from 'react';
import { config } from '~/config';
import { formatDate, formatTime } from '~/lib/time';
import type { Letter } from '~/lib/types';
import { useRoom } from '~/room/api';
import { useLoad } from '~/room/useLoad';
import { Trouble, waiting } from '~/room/WritersRoom';

export function Letters() {
  const { api } = useRoom();
  const { data, problem, reload, setData } = useLoad(() => api.listLetters(null));
  const [open, setOpen] = useState<string | null>(null);
  const [failed, setFailed] = useState('');
  if (problem) return <Trouble text={problem} retry={() => void reload()} />;
  if (!data) return waiting;

  const change = async (next: Letter[], run: () => Promise<unknown>) => {
    const before = data;
    setData(next);
    setFailed('');
    try {
      await run();
    } catch (error) {
      setData(before);
      setFailed(error instanceof Error ? error.message : 'That didn’t work.');
    }
  };
  const toggle = (letter: Letter) => {
    setOpen(open === letter.id ? null : letter.id);
    if (!letter.read)
      void change(
        data.map((l) => (l.id === letter.id ? { ...l, read: true } : l)),
        () => api.markLetter({ id: letter.id, read: true })
      );
  };

  return (
    <div className='room-page'>
      <h1 className='big'>Letters</h1>
      <p className='room-lede'>
        Only you can see these. Letters that come within{' '}
        {config.limits.letterBatchMinutes} minutes of each other reach your email as 1
        message.
      </p>
      {failed ? (
        <p className='problem' role='alert'>
          {failed}
        </p>
      ) : null}
      {data.length === 0 ? (
        <p className='empty'>
          No letters yet. There’s a letter box under every piece, and what people
          write lands here.
        </p>
      ) : (
        <ul className='letters'>
          {data.map((letter) => (
            <li key={letter.id} className={letter.read ? '' : 'unread'}>
              <button
                type='button'
                aria-expanded={open === letter.id}
                onClick={() => toggle(letter)}
              >
                <b>{letter.name}</b>
                <span>about “{letter.pieceTitle}”</span>
                <span className='facts'>
                  {letter.read ? null : <em>New</em>}
                  {formatDate(letter.at)}, {formatTime(letter.at)}
                </span>
              </button>
              {open === letter.id ? (
                <div className='letter'>
                  <p>{letter.body}</p>
                  <div className='btn-row'>
                    {letter.email ? (
                      <a
                        className='btn small'
                        href={`mailto:${letter.email}?subject=${encodeURIComponent(`Your letter about “${letter.pieceTitle}”`)}`}
                      >
                        Answer {letter.email}
                      </a>
                    ) : (
                      <span className='hint'>They left no address.</span>
                    )}
                    <button
                      type='button'
                      className='textlink'
                      onClick={() => {
                        setOpen(null);
                        void change(
                          data.map((l) => (l.id === letter.id ? { ...l, read: false } : l)),
                          () => api.markLetter({ id: letter.id, read: false })
                        );
                      }}
                    >
                      Mark as new
                    </button>
                    <button
                      type='button'
                      className='textlink'
                      onClick={() => {
                        if (!window.confirm(`Delete the letter from ${letter.name}? It can’t be brought back.`)) return;
                        void change(
                          data.filter((l) => l.id !== letter.id),
                          () => api.deleteLetter({ id: letter.id })
                        );
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
