import { Link, useLocation } from '@tanstack/react-router';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { config } from '~/config';
import { Folder } from '~/components/Folder';
import { signOut } from '~/lib/auth-client';
import { Room, useRoom, type RoomContext } from '~/room/api';
import { Desk } from '~/room/Desk';
import { resetDemo } from '~/room/demoApi';
import { Files } from '~/room/Files';
import { Letters } from '~/room/Letters';
import { Readers } from '~/room/Readers';

// The editor is the heavy part, so the rest of the room opens without it.
const WritingPage = lazy(() =>
  import('~/room/WritingPage').then((m) => ({ default: m.WritingPage }))
);

/** The writer's room. The same screens serve the owner and the demo. */
export function WritersRoom(room: RoomContext) {
  const { pathname } = useLocation();
  const [section = '', id = ''] = pathname
    .slice(room.base.length)
    .split('/')
    .filter(Boolean);
  return (
    <Room value={room}>
      {section === 'write' && id ? (
        <Suspense fallback={<RoomFolder>{waiting}</RoomFolder>}>
          <WritingPage key={id} id={id} />
        </Suspense>
      ) : (
        <RoomFolder>
          {section === '' ? (
            <Desk />
          ) : section === 'letters' ? (
            <Letters />
          ) : section === 'readers' ? (
            <Readers />
          ) : section === 'files' ? (
            <Files />
          ) : (
            <div className='room-page'>
              <h1 className='big'>There’s no such page in here.</h1>
              <RoomLink to='' className='more'>
                Back to the desk
              </RoomLink>
            </div>
          )}
        </RoomFolder>
      )}
    </Room>
  );
}

export const waiting = (
  <>
    <span className='loading' aria-hidden='true' />
    <p className='sr' role='status'>
      Loading
    </p>
  </>
);

/** A link inside the room, wherever the room is. */
export function RoomLink({
  to,
  children,
  className
}: {
  to: string;
  children: ReactNode;
  className?: string;
}) {
  const { base } = useRoom();
  const path = to ? `${base}/${to}` : base;
  return (
    <Link to={path as '/'} className={className} activeOptions={{ exact: true }}>
      {children}
    </Link>
  );
}

function RoomFolder({ children }: { children: ReactNode }) {
  const { demo, base } = useRoom();
  const [key, setKey] = useState(0);
  return (
    <Folder
      home={base}
      footer={false}
      nav={
        <nav aria-label='Writer’s room'>
          <RoomLink to=''>Desk</RoomLink>
          {config.parts.letters ? <RoomLink to='letters'>Letters</RoomLink> : null}
          {config.parts.readers ? <RoomLink to='readers'>Readers</RoomLink> : null}
          <RoomLink to='files'>Files</RoomLink>
          <Link to='/'>Site</Link>
          {demo ? null : (
            <button
              type='button'
              className='service'
              onClick={() =>
                void signOut().finally(() => window.location.assign('/'))
              }
            >
              Sign out
            </button>
          )}
        </nav>
      }
    >
      {demo ? (
        <p className='demo-note'>
          <span>
            This is a demo of {config.writer.firstName}’s room. Try anything. It
            stays in this browser and nobody else sees it.
          </span>
          <button
            type='button'
            className='textlink'
            onClick={() => void resetDemo().then(() => setKey(key + 1))}
          >
            Start the demo over
          </button>
        </p>
      ) : null}
      <div key={key}>{children}</div>
      <p className='room-foot'>
        <a href='https://layerwise.app' target='_blank' rel='noopener'>
          Powered by Layerwise
        </a>
      </p>
    </Folder>
  );
}

export const Trouble = ({ text, retry }: { text: string; retry: () => void }) => (
  <div className='room-page'>
    <h1 className='big'>That didn’t load.</h1>
    <p style={{ margin: '14px 0 22px' }} role='alert'>
      {text}
    </p>
    <button type='button' className='btn' onClick={retry}>
      Try again
    </button>
  </div>
);
