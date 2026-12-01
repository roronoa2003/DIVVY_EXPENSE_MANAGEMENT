'use client';

import { useDivvy } from '../store';
import { GroupDialog } from './group-dialog';
import { InviteDialog } from './invite-dialog';
import { PaymentDialog } from './payment-dialog';
import { ExpenseDialog } from './expense-dialog';
import { ScanDialog } from './scan-dialog';
import { InviteResultsDialog } from './invite-results';

// ----------------------------------------------------------------------

/** Renders whichever dialog the store has open. Mounted once in the dashboard layout. */
export function DivvyDialogs() {
  const { dialog, openDialog, detail } = useDivvy();
  const close = () => openDialog(null);
  return (
    <>
      {dialog === 'group' && <GroupDialog onClose={close} />}
      {dialog === 'invite' && detail && <InviteDialog onClose={close} />}
      {dialog === 'expense' && detail && <ExpenseDialog onClose={close} />}
      {dialog === 'payment' && detail && <PaymentDialog onClose={close} />}
      {dialog === 'scan' && detail && <ScanDialog onClose={close} />}
      <InviteResultsDialog />
    </>
  );
}
