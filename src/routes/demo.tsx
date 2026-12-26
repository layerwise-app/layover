import { createFileRoute } from '@tanstack/react-router';
import { roomName } from '~/components/Bits';
import { demoApi } from '~/room/demoApi';
import { WritersRoom } from '~/room/WritersRoom';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/demo')({
  head: () => seo({ title: `${roomName}, a demo`, noindex: true }),
  component: () => <WritersRoom api={demoApi} base='/demo' demo />
});
