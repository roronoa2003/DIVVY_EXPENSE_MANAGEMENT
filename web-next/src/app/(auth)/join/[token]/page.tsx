import { Suspense } from 'react';

import { JoinView } from 'src/sections/auth';

export const metadata = { title: 'Join a group' };

export default function Page() {
  return (
    <Suspense>
      <JoinView />
    </Suspense>
  );
}
