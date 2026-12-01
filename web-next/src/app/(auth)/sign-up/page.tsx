import { Suspense } from 'react';

import { SignUpView } from 'src/sections/auth';

export const metadata = { title: 'Create account' };

export default function Page() {
  return (
    <Suspense>
      <SignUpView />
    </Suspense>
  );
}
