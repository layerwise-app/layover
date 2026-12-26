import { createFileRoute, redirect } from '@tanstack/react-router';
import { roomName } from '~/components/Bits';
import { getIsOwner } from '~/lib/pages.functions';
import { serverApi } from '~/lib/writer.functions';
import { WritersRoom } from '~/room/WritersRoom';
import { seo } from '~/utils/seo';

// This check only picks the page. The server checks again on every request
// the room makes; see `runWriterAction`.
export const Route = createFileRoute('/dashboard')({
  beforeLoad: async () => {
    if (!(await getIsOwner())) throw redirect({ to: '/sign-in' });
  },
  head: () => seo({ title: roomName, noindex: true }),
  component: () => <WritersRoom api={serverApi} base='/dashboard' demo={false} />
});
