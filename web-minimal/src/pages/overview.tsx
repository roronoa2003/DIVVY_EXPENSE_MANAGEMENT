import { CONFIG } from 'src/config-global';

import { OverviewView } from 'src/sections/divvy/overview-view';

// ----------------------------------------------------------------------

export default function Page() {
  return (
    <>
      <title>{`Overview - ${CONFIG.appName}`}</title>
      <OverviewView />
    </>
  );
}
