# Frontend Setup and Usage

Run from the repository folder:

```bash
python3 scripts/db.py up
python3 scripts/server.py
```

Open http://127.0.0.1:4110. Leave that terminal running; Ctrl+C stops the app. If 4110 is occupied, use `python3 scripts/server.py --port 4111` and open the printed address. A fresh database needs `python3 scripts/db.py load` once; do not regenerate or reload an existing database just to start the demo.

## What to try

1. Pick an existing sample user from the top-right selector. The selected account and last group are remembered in this browser's localStorage. There are no passwords, login requests, or authentication tokens.
2. Pick one of that user's groups, or click Create group. Enter a name and type, then select existing users with the searchable member list. The current user is automatically added as admin; other selected users are members. You can also start a group on your own. The new group opens immediately and is visible when viewing any of its members.
3. Browse expenses, search their descriptions/categories/payers, or change the month. The default view is All time. Choose Selected month to narrow the dates; its initial month comes from the seed snapshot. Up to 100 recent expenses appear per view, with a notice when the list is limited; summary totals include every matching expense.
4. Open Balances to see all-time net balances after completed payments. Positive balances mean the person is owed money; negative balances mean the person owes the group. Pending and rejected payments do not settle debts.
5. Open Budgets to compare spending against existing budget periods that overlap the chosen month. Budget totals cover each budget's full period.
6. Add an expense. The selected demo user is the payer. Choose the members who share it; they receive equal shares, with leftover cents assigned so the total is exact. The payer can be excluded if they paid entirely for others. Saving writes an Expenses row and its ExpenseSplits in one database transaction. The view returns to All time so both the new expense and older expenses remain visible.

7. Click Pay back to record a demo repayment. A member who owes money can choose a member who is owed money and repay up to the smaller of those balances. The API checks the current balances inside a transaction, so an excessive or stale repayment is rejected. The completed payment appears under Balances → Repayment history. No real money is transferred, and repayments settle the group balance rather than a specific expense. Members who are owed money see an explanation instead of a payment form.

Creating a group or adding an expense or repayment changes the local database. Counts will then differ from the original seed manifest, and the seed-only verifier may flag those differences. This is expected; the app never regenerates, clears, or reloads the data. A new expense entered here has no receipt or item assignments.

## How it connects

`frontend/index.html`, `styles.css`, and `app.js` are plain browser files with no build step or package installation. `scripts/server.py` serves them and exposes a small JSON API using Python's standard library. It calls the existing Docker-hosted MySQL command-line client through the shared Compose helper. This is a simple demo connection method, not a production connection pool.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/users` | Sample users, membership counts, and the default month. |
| GET | `/api/groups?user_id=99` | Groups containing the selected user. |
| GET | `/api/groups/1?user_id=99&month=2026-10` | Members, filtered expenses/summary, all-time balances, budgets, and latest 100 payments. Use `month=all` (the default) for all dates. |
| POST | `/api/groups` | Create a group and its memberships together. |
| POST | `/api/groups/1/expenses` | Add an expense and its equal splits. |
| POST | `/api/groups/1/payments` | Record a completed demo repayment. |

The expense POST body contains `user_id`, `description`, `amount` (a decimal string), `category`, `date` (`YYYY-MM-DD`), and `participants` (an array of user IDs). The server checks the amount, date, participant memberships, and join dates before writing. IDs are validated as integers, and user text is hex-encoded for SQL rather than interpolated as quoted SQL strings.

The group POST body contains `user_id`, `name` (1–100 characters), `type` (`friends`, `roommates`, `family`, `travel`, or `project`), and `members` (other existing user IDs). Group creation and its memberships are saved in one transaction. No invitations are sent; this is direct demo membership selection.

The payment POST body contains `user_id`, `payee_id`, and `amount` (a decimal string). Both users must belong to the group, must differ, and must have enough outstanding debt/credit for the requested amount. Expense and payment writes lock the group row within their transactions. Pending and rejected payments are excluded from net balances.

The only browser-side account state is the selected existing user ID. User records, memberships, and financial data remain in MySQL; there is no separate fake copy of the database in the browser. The user selector is deliberately not authentication: anyone using this local demo can choose another account. The server binds only to 127.0.0.1, restricts request hosts/origins, and keeps database credentials inside Docker. Do not expose it as an authenticated public application.

This version does not add account registration, member editing, receipt upload/OCR, real payment processing, or schema changes. Refresh the browser after editing frontend files. Restart the Python server after changing API code. Nothing is deployed or pushed automatically.

## Checks

```bash
python3 -m unittest discover -s tests
node --check frontend/app.js
```

The API tests cover exact money splits, invalid input, SQL text encoding, date boundaries, membership checks, transactional writes, all-time/month filters, rejected repayment requests, and group member validation. For a manual demo, switch users, select a group, change months, try all three tabs, and save one expense. Check that the chosen participants' shares add up to the expense amount.

Repayment checks also ran against local MySQL: a $1.23 browser test reduced both balances by exactly $1.23; its temporary payment was removed afterward. Full settlement was checked in a rolled-back transaction. Overpayment, self-payment, a recipient outside the group, and payment in the wrong balance direction were rejected. The existing user-added expense was preserved.
