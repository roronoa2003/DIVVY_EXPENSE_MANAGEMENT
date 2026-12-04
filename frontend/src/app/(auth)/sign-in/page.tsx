import { Suspense } from 'react';

import { SignInView } from 'src/sections/auth';

export const metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <Suspense>
      <SignInView />
    </Suspense>
  );
}
