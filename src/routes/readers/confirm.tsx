import { createFileRoute } from '@tanstack/react-router';
import { config } from '~/config';
import { KeyPage, keySearch } from '~/components/KeyPage';
import { confirmReader } from '~/lib/pages.functions';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/readers/confirm')({
  validateSearch: keySearch,
  head: () => seo({ title: 'Confirm your address', noindex: true }),
  component: ConfirmPage
});

function ConfirmPage() {
  const { key } = Route.useSearch();
  const { firstName } = config.writer;
  return (
    <KeyPage
      heading='1 press and you’re on.'
      text={`${firstName} will have your address and will write when there’s a new piece. That’s all it’s for.`}
      button='Add me to the list'
      done={{
        heading: 'You’re on the list.',
        text: `${firstName} will write when there’s a new stop. Every letter will have a link for leaving.`
      }}
      send={() => confirmReader({ data: { key } })}
    />
  );
}
