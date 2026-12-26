import { createFileRoute, notFound } from '@tanstack/react-router';
import { config } from '~/config';
import { Folder } from '~/components/Folder';
import { LineMap } from '~/components/LineMap';
import { StopTable } from '~/components/StopTable';
import { getStops } from '~/lib/pages.functions';
import { count } from '~/lib/time';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/line/{-$topic}')({
  beforeLoad: ({ params }) => {
    if (params.topic && !config.topics.some((t) => t.id === params.topic))
      throw notFound();
  },
  loader: () => getStops(),
  staleTime: 60_000,
  head: ({ params }) => {
    const topic = config.topics.find((t) => t.id === params.topic);
    return seo(
      topic
        ? {
            title: `${topic.name}, a branch of ${config.name}`,
            description: `${topic.note} Pieces by ${config.writer.name}, each one a stop on the line.`,
            path: `/line/${topic.id}`
          }
        : {
            title: `The line: every piece on ${config.name}`,
            description: `Every piece by ${config.writer.name} as a stop on 1 route that bends at each season, with 4 branches.`,
            path: '/line'
          }
    );
  },
  component: LinePage
});

function LinePage() {
  const { stops } = Route.useLoaderData();
  const { topic: id } = Route.useParams();
  const topic = config.topics.find((t) => t.id === id) ?? null;
  if (stops.length === 0)
    return (
      <Folder>
        <div className='plain-page'>
          <h1 className='big'>No stops yet.</h1>
          <p className='lede'>
            The line starts with the first piece. {config.writer.firstName} is
            working on it.
          </p>
        </div>
      </Folder>
    );
  const shown = topic ? stops.filter((stop) => stop.topicId === topic.id) : stops;
  return (
    <Folder>
      <div className='line-page'>
        <LineMap stops={stops} topic={topic} />
        <section className='full-table' id='full-table' aria-labelledby='all-title'>
          <h2 className='big' id='all-title' style={{ marginBottom: 24 }}>
            {topic ? topic.name : 'Every stop'}, {count(shown.length, 'piece')}
          </h2>
          <StopTable stops={shown} seasons caption='Every piece, newest first' />
        </section>
      </div>
    </Folder>
  );
}
