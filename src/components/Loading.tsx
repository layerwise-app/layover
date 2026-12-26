import { Folder } from '~/components/Folder';

/** Shown only when a page takes a moment: the line, coming in. */
export const Loading = () => (
  <Folder footer={false}>
    <span className='loading' aria-hidden='true' />
    <p className='sr' role='status'>
      Loading
    </p>
  </Folder>
);
