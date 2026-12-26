import { Link } from '@tanstack/react-router';
import { useTheme } from 'next-themes';
import type { ReactNode } from 'react';
import { config } from '~/config';
import { useMounted } from '~/components/Bits';

export function ServiceSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const night = mounted && resolvedTheme === 'dark';
  return (
    <button
      type='button'
      className='service'
      role='switch'
      aria-checked={night}
      aria-label='Night service'
      onClick={() => setTheme(night ? 'light' : 'dark')}
    >
      <i aria-hidden='true' />
      <span suppressHydrationWarning>{night ? 'Night' : 'Day'}</span>
    </button>
  );
}

/** The green frame, the name, and the sheet every public page is printed on. */
export function Folder({
  children,
  nav,
  footer = true,
  home = '/'
}: {
  children: ReactNode;
  nav?: ReactNode;
  footer?: boolean;
  home?: string;
}) {
  return (
    <div className='folder'>
      <a className='skip' href='#main'>
        Skip to the page
      </a>
      <header className='masthead on-frame'>
        <Link to={home} className='wordmark'>
          {config.name}
        </Link>
        {nav ?? (
          <nav aria-label='Site'>
            <Link to='/line/{-$topic}'>The line</Link>
            {config.parts.ride ? (
              <Link to='/' hash='ride' activeOptions={{ includeHash: true, exact: true }}>
                I have 6 minutes
              </Link>
            ) : null}
            {config.parts.search ? (
              <Link to='/search' search={{ q: '' }}>
                Search
              </Link>
            ) : null}
          </nav>
        )}
        <ServiceSwitch />
      </header>
      <main id='main' className='sheet' tabIndex={-1}>
        {children}
      </main>
      {footer ? <Colophon /> : null}
    </div>
  );
}

function Colophon() {
  return (
    <footer className='colophon on-frame'>
      <span>{config.writer.name}</span>
      <a href='/feed.xml'>RSS</a>
      <a href='/feed.json'>JSON Feed</a>
      <Link to='/dashboard'>Writer’s room</Link>
      <Link to='/demo'>Try the room</Link>
      <a
        className='badge'
        href='https://layerwise.app'
        target='_blank'
        rel='noopener'
      >
        {/* The frame is dark green by day and by night. */}
        <img
          src='https://layerwise.app/powered-by-dark.png'
          alt='Powered by Layerwise'
          width={174}
          height={28}
          loading='lazy'
        />
      </a>
    </footer>
  );
}
