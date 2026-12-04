import { CONFIG } from 'src/config-global';

import { ExpensesView } from 'src/sections/divvy/expenses-view';

// ----------------------------------------------------------------------

export default function Page() {
  return (
    <>
      <title>{`Expenses - ${CONFIG.appName}`}</title>
      <ExpensesView />
    </>
  );
}
