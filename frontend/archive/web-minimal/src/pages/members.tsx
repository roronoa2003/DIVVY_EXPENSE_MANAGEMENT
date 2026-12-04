import { CONFIG } from 'src/config-global';

import { MembersView } from 'src/sections/divvy/members-view';

// ----------------------------------------------------------------------

export default function Page() {
  return (
    <>
      <title>{`Members - ${CONFIG.appName}`}</title>
      <MembersView />
    </>
  );
}
