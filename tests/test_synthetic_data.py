import calendar
import sys
import unittest
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from generate_synthetic import generate, occurrence_date


class SyntheticDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.snapshot = date(2026, 10, 28)
        cls.samples = [generate(100, seed, cls.snapshot) for seed in (411, 42, 2026)]

    def test_variety_and_course_minimums(self):
        for rows in self.samples:
            self.assertEqual(len({r[3] for r in rows['Users']}), 100)
            self.assertTrue(all(not any(c.isdigit() for c in r[3]) for r in rows['Users']))
            paid = Counter(r[2] for r in rows['Expenses'])
            memberships = Counter(r[1] for r in rows['GroupMembers'])
            self.assertLess(len(paid), 100)
            self.assertLess(len(memberships), 100)
            self.assertGreater(len(set(paid.values())), 5)
            self.assertGreater(max(paid.values()), 50)
            self.assertGreater(len(set(memberships.values())), 1)
            self.assertGreaterEqual(sum(len(r) >= 1000 for r in rows.values()), 3)
            self.assertGreater(len({r[3] for r in rows['Expenses']}), 1000)
            self.assertGreater(len({p[6][:10] for p in rows['Payments']}), 60)
            self.assertGreater(len({p[6][:7] for p in rows['Payments']}), 3)
            self.assertEqual({p[5] for p in rows['Payments']}, {'pending', 'completed', 'rejected'})
            self.assertEqual({r[6] for r in rows['RecurringExpenses']}, {'weekly', 'monthly', 'yearly'})
            self.assertGreater(len({r[7][-2:] for r in rows['RecurringExpenses']}), 5)
            self.assertTrue(any(r[6] is None for r in rows['Receipts']))
            self.assertTrue(any(r[6] is not None for r in rows['Receipts']))
            participants = Counter(s[1] for s in rows['ExpenseSplits'])
            self.assertIn(1, participants.values())
            self.assertTrue(any(n > 2 for n in participants.values()))

    def test_money_and_payment_history(self):
        for rows in self.samples:
            expenses = {r[0]: r for r in rows['Expenses']}
            members = {(r[0], r[1]) for r in rows['GroupMembers']}
            splits = defaultdict(dict)
            for _, eid, uid, amount in rows['ExpenseSplits']:
                self.assertNotIn(uid, splits[eid])
                self.assertIn((expenses[eid][1], uid), members)
                splits[eid][uid] = amount
            events = []
            for e in expenses.values():
                self.assertEqual(sum(splits[e[0]].values()), e[4])
                self.assertIn((e[1], e[2]), members)
                events.append((e[6], 0, e[0], e))
            events.extend((p[6], 1, p[0], p) for p in rows['Payments'])
            balance = defaultdict(Decimal)
            for _, kind, _, row in sorted(events):
                if kind == 0:
                    eid, gid, payer, _, amount, *_ = row
                    balance[gid, payer] += amount
                    for uid, share in splits[eid].items():
                        balance[gid, uid] -= share
                else:
                    _, gid, payer, payee, amount, status, _ = row
                    self.assertIn((gid, payer), members)
                    self.assertIn((gid, payee), members)
                    self.assertNotEqual(payer, payee)
                    self.assertGreater(amount, 0)
                    self.assertLessEqual(amount, -balance[gid, payer])
                    self.assertLessEqual(amount, balance[gid, payee])
                    if status == 'completed':
                        balance[gid, payer] += amount
                        balance[gid, payee] -= amount
            self.assertEqual(sum(balance.values()), 0)
            self.assertTrue(any(value < 0 for value in balance.values()))
            receipt_expenses = {r[0]: r[1] for r in rows['Receipts']}
            item_totals, assigned, expense_shares = defaultdict(Decimal), defaultdict(Decimal), defaultdict(Decimal)
            items = {r[0]: r for r in rows['ReceiptItems']}
            for iid, rid, _, quantity, price, _ in items.values():
                item_totals[rid] += quantity * price
            for iid, uid, amount in rows['ItemAssignments']:
                assigned[iid] += amount
                expense_shares[receipt_expenses[items[iid][1]], uid] += amount
            for iid, row in items.items():
                self.assertEqual(assigned[iid], row[3] * row[4])
            for rid, eid in receipt_expenses.items():
                self.assertEqual(item_totals[rid], expenses[eid][4])
                self.assertEqual({uid: amount for (expense, uid), amount in expense_shares.items() if expense == eid}, splits[eid])

    def test_account_membership_and_receipt_dates(self):
        for rows in self.samples:
            accounts = {u[0]: u[4] for u in rows['Users']}
            groups = {g[0]: g for g in rows['Groups']}
            joined = {(m[0], m[1]): m[3] for m in rows['GroupMembers']}
            for (gid, uid), moment in joined.items():
                self.assertGreaterEqual(moment, accounts[uid])
                self.assertGreaterEqual(moment, groups[gid][4])
            expenses = {e[0]: e for e in rows['Expenses']}
            for e in expenses.values():
                self.assertGreaterEqual(e[6], joined[e[1], e[2]])
                self.assertLessEqual(e[6][:10], str(self.snapshot))
            for _, eid, uid, _ in rows['ExpenseSplits']:
                self.assertGreaterEqual(expenses[eid][6], joined[expenses[eid][1], uid])
            for receipt in rows['Receipts']:
                if receipt[6] is None:
                    self.assertIsNone(receipt[5])
                else:
                    self.assertGreaterEqual(receipt[6], expenses[receipt[1]][6])
                    self.assertLessEqual(receipt[6][:10], str(self.snapshot))
            payers = {e[2] for e in rows['Expenses']}
            participants = {s[2] for s in rows['ExpenseSplits']}
            self.assertEqual(payers, participants)

    def test_saved_inputs_reproduce_dataset(self):
        self.assertEqual(self.samples[0], generate(100, 411, self.snapshot))
        self.assertNotEqual(self.samples[0]['Expenses'], self.samples[1]['Expenses'])

    def test_recurring_dates_and_posted_bills(self):
        for rows in self.samples:
            for recurring in rows['RecurringExpenses']:
                _, group, creator, description, amount, category, frequency, start, end, next_date, active = recurring
                matching = [e[6][:10] for e in rows['Expenses'] if e[1] == group and e[2] == creator
                            and e[3] == description and e[4] == amount and e[5] == category]
                start = date.fromisoformat(start)
                limit = min(self.snapshot, date.fromisoformat(end)) if end else self.snapshot
                expected, day, index = [], start, 0
                while day <= self.snapshot:
                    if day <= limit:
                        expected.append(str(day))
                    index += 1
                    if frequency == 'weekly':
                        day = start + timedelta(days=index * 7)
                    else:
                        month = start.month - 1 + index * (12 if frequency == 'yearly' else 1)
                        year, month = start.year + month // 12, month % 12 + 1
                        day = date(year, month, min(start.day, calendar.monthrange(year, month)[1]))
                self.assertEqual(sorted(matching), expected)
                self.assertEqual(next_date, str(day) if active else None)

    def test_calendar_anchors(self):
        self.assertEqual(occurrence_date(date(2026, 1, 31), 'monthly', 1), date(2026, 2, 28))
        self.assertEqual(occurrence_date(date(2026, 1, 31), 'monthly', 2), date(2026, 3, 31))
        self.assertEqual(occurrence_date(date(2024, 2, 29), 'yearly', 1), date(2025, 2, 28))


if __name__ == '__main__':
    unittest.main()
