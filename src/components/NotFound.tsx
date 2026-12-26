import { Link } from '@tanstack/react-router';
import { config } from '~/config';
import { Folder } from '~/components/Folder';

export function NotFound() {
  return (
    <Folder>
      <span className='rail' style={{ bottom: 'auto', height: '58%' }} aria-hidden='true' />
      <div className='plain-page'>
        <h1 className='big'>This isn’t a stop.</h1>
        <p className='lede'>
          Nothing is at this address. The piece may have moved, or it may not be
          out yet.
        </p>
        <div className='btn-row'>
          <Link to='/line/{-$topic}' className='btn'>
            See the whole line
          </Link>
          <Link to='/' className='btn plain'>
            Back to {config.name}
          </Link>
        </div>
      </div>
    </Folder>
  );
}
