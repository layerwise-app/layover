import { useState } from 'react';
import { config } from '~/config';
import { count, dayKey, formatDate } from '~/lib/time';
import { useRoom } from '~/room/api';
import { download } from '~/room/download';
import { useLoad } from '~/room/useLoad';
import { Trouble, waiting } from '~/room/WritersRoom';

const STATUS = {
  confirmed: 'On the list since',
  waiting: 'Hasn’t confirmed, asked',
  left: 'Left'
};

export function Readers() {
  const { api } = useRoom();
  const { data, problem, reload } = useLoad(() => api.listReaders(null));
  const [said, setSaid] = useState('');
  if (problem) return <Trouble text={problem} retry={() => void reload()} />;
  if (!data) return waiting;
  const confirmed = data.filter((r) => r.status === 'confirmed').length;
  const gone = data.filter((r) => r.leftSinceExport);

  const save = async () => {
    try {
      const { csv, total } = await api.exportReaders(null);
      if (total) download(`readers-${dayKey(Date.now())}.csv`, csv, 'text/csv;charset=utf-8');
      setSaid(total ? `Saved ${count(total, 'address', 'addresses')} to a CSV file.` : 'There’s nobody to export yet.');
      await reload();
    } catch (error) {
      setSaid(error instanceof Error ? error.message : 'The export didn’t work.');
    }
  };

  return (
    <div className='room-page'>
      <h1 className='big'>{count(confirmed, 'reader')}</h1>
      <div className='room-lede'>
        <p>
          <b>This site never emails your readers about a new piece.</b> It keeps the
          list, and you send the letter from an email tool you like.
        </p>
        <ol>
          <li>Export the readers and add the file to your email tool.</li>
          <li>Open a piece, press “Email copy,” and paste it in.</li>
          <li>
            Put each person’s <code>leave_link</code> from the file at the bottom of
            the letter, so they can leave this list too.
          </li>
        </ol>
      </div>
      <div className='btn-row'>
        <button type='button' className='btn' disabled={!confirmed} onClick={() => void save()}>
          Export readers as CSV
        </button>
        <p role='status'>{said}</p>
      </div>

      {gone.length ? (
        <section className='gone'>
          <h2>Take these out of your email tool</h2>
          <p>
            They left after an export, so your tool still has them. They won’t be in
            the next file.
          </p>
          <ul>
            {gone.map((reader) => (
              <li key={reader.id}>
                {reader.email}, left {formatDate(reader.at)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.length ? (
        <table className='table readers'>
          <caption className='sr'>Everyone who asked to be on the list</caption>
          <tbody>
            {data.map((reader) => (
              <tr key={reader.id} className={reader.status}>
                <td className='title'>{reader.email}</td>
                <td>
                  {STATUS[reader.status]} {formatDate(reader.at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className='empty'>
          Nobody yet. People can add their address at the bottom of the front page,
          and they show up here once they ask. A confirmation link works for{' '}
          {config.limits.confirmHours} hours.
        </p>
      )}
    </div>
  );
}
