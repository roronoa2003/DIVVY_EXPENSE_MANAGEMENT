import { CONFIG } from 'src/config-global';

import { JoinView } from 'src/sections/auth';

// ----------------------------------------------------------------------

export default function Page() {
  return (
    <>
      <title>{`Join a group - ${CONFIG.appName}`}</title>
      <JoinView />
    </>
  );
}
