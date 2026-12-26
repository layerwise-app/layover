import { createFileRoute } from '@tanstack/react-router';
import { config } from '~/config';
import { KeyPage, keySearch } from '~/components/KeyPage';
import { leaveReaders } from '~/lib/pages.functions';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/readers/leave')({
  validateSearch: keySearch,
  head: () => seo({ title: 'Leave the reader list', noindex: true }),
  component: LeavePage
});

function LeavePage() {
  const { key } = Route.useSearch();
  return (
    <KeyPage
      heading='Getting off here?'
      text='Press the button and your address comes off the list. No questions.'
      button='Take me off the list'
      done={{
        heading: 'You’re off the list.',
        text: `Thanks for riding along. ${config.name} is always open, with no address needed.`
      }}
      send={() => leaveReaders({ data: { key } })}
    />
  );
}
