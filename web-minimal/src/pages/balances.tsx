import { CONFIG } from 'src/config-global';

import { BalancesView } from 'src/sections/divvy/balances-view';

// ----------------------------------------------------------------------

export default function Page() {
  return (
    <>
      <title>{`Balances - ${CONFIG.appName}`}</title>
      <BalancesView />
    </>
  );
}
