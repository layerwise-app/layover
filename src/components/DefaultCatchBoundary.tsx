import { Link, useRouter } from '@tanstack/react-router';
import type { ErrorComponentProps } from '@tanstack/react-router';
import { useEffect } from 'react';
import { Folder } from '~/components/Folder';

export function DefaultCatchBoundary({ error }: ErrorComponentProps) {
  const router = useRouter();
  useEffect(() => console.error(error), [error]);
  return (
    <Folder footer={false}>
      <div className='plain-page'>
        <h1 className='big'>This page didn’t load.</h1>
        <p className='lede'>
          Something went wrong on the way here. It’s usually the connection, and
          trying again usually works.
        </p>
        <div className='btn-row'>
          <button type='button' className='btn' onClick={() => void router.invalidate()}>
            Try again
          </button>
          <Link to='/' className='btn plain'>
            Front page
          </Link>
        </div>
      </div>
    </Folder>
  );
}
