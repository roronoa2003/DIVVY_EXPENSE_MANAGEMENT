import json
from pathlib import Path
import sys
import unittest
from decimal import Decimal
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from server import RequestError, create_group, validate_group, create_payment, group_details, create_expense, month_range, positive_id, sql_text, validate_expense


class ServerTests(unittest.TestCase):
    def expense(self, **overrides):
        return dict(user_id=1, description="Dinner at Sam's", amount='10.00', category='Dining',
                    date='2026-11-06', participants=[3, 1, 2], **overrides)

    def test_split_preserves_cents(self):
        result = validate_expense(self.expense())
        self.assertEqual(result[-1], [(1, Decimal('3.34')), (2, Decimal('3.33')), (3, Decimal('3.33'))])
        self.assertEqual(sum(share for _, share in result[-1]), Decimal('10.00'))

    def test_invalid_amounts_and_participants(self):
        for amount in ('0', '-2', 'nan', 'Infinity', '1.001', '100000000', 'not money', '0.01'):
            with self.subTest(amount=amount), self.assertRaises(RequestError):
                data = self.expense(); data['amount'] = amount
                validate_expense(data)
        for participants in ([], [1, 1], [True], ["1; DROP TABLE Users"]):
            with self.subTest(participants=participants), self.assertRaises(RequestError):
                data = self.expense(); data['participants'] = participants
                validate_expense(data)

    def test_sql_text_is_encoded(self):
        value = "Sam's \\ lunch; DROP TABLE Users; -- ☕"
        encoded = sql_text(value)
        self.assertNotIn('DROP', encoded)
        self.assertEqual(bytes.fromhex(encoded.split("'")[1]).decode('utf-8'), value)
        for value in ('1 OR 1=1', '-1', '0', True, None, '１', 1.5):
            with self.assertRaises(RequestError):
                positive_id(value)

    def test_month_boundaries(self):
        self.assertEqual(month_range('2026-12'), ('2026-12-01', '2027-01-01'))
        self.assertEqual(month_range('2024-02'), ('2024-02-01', '2024-03-01'))
        for value in ('2026-13', '2026-1', "2026-10'; DROP", ''):
            with self.assertRaises(RequestError):
                month_range(value)

    @patch('server.mysql')
    def test_outsider_cannot_create_expense(self, query):
        query.return_value = [{'member': 0}]
        with self.assertRaises(RequestError) as error:
            create_expense(1, self.expense())
        self.assertEqual(error.exception.status, 403)
        self.assertEqual(query.call_count, 1)

    @patch('server.mysql')
    def test_no_writes_for_nonmembers_or_early_dates(self, query):
        for members in ([{'id': 1, 'joined': '2026-01-01'}],
                        [{'id': i, 'joined': '2026-12-01'} for i in (1, 2, 3)]):
            query.reset_mock()
            query.side_effect = [[{'member': 1}], members]
            with self.assertRaises(RequestError):
                create_expense(1, self.expense())
            self.assertEqual(query.call_count, 2)

    @patch('server.mysql')
    def test_expense_and_splits_use_one_transaction(self, query):
        query.side_effect = [[{'member': 1}], [{'id': i, 'joined': '2026-01-01'} for i in (1, 2, 3)], [{'id': 1601}]]
        self.assertEqual(create_expense(1, self.expense()), {'id': 1601})
        sql = query.call_args.args[0]
        self.assertIn('START TRANSACTION;', sql)
        self.assertLess(sql.index('INSERT INTO Expenses'), sql.index('INSERT INTO ExpenseSplits'))
        self.assertLess(sql.index('INSERT INTO ExpenseSplits'), sql.index('COMMIT;'))
        self.assertIn('(@expense_id,1,3.34)', sql)

    @patch('server.mysql')
    def test_payment_rejects_invalid_input_without_writing(self, query):
        for body in ([], {}, {'user_id': 1, 'payee_id': 1, 'amount': '1'},
                     {'user_id': 1, 'payee_id': 2, 'amount': '0.001'},
                     {'user_id': 1, 'payee_id': 2, 'amount': '-1'}):
            with self.subTest(body=body), self.assertRaises(RequestError):
                create_payment(1, body)
        query.assert_not_called()

    @patch('server.mysql')
    def test_payment_requires_both_members(self, query):
        for responses in ([ [{'member': 0}] ], [[{'member': 1}], [{'member': 0}]]):
            query.reset_mock(); query.side_effect = responses
            with self.assertRaises(RequestError) as error:
                create_payment(1, {'user_id': 1, 'payee_id': 2, 'amount': '1'})
            self.assertEqual(error.exception.status, 403)
            self.assertFalse(any('INSERT INTO' in call.args[0] for call in query.call_args_list))

    @patch('server.mysql')
    def test_payment_handles_stale_or_insufficient_balances(self, query):
        query.side_effect = [[{'member': 1}], [{'member': 1}], [{'id': 0, 'inserted': 0}]]
        with self.assertRaises(RequestError) as error:
            create_payment(1, {'user_id': 1, 'payee_id': 2, 'amount': '100'})
        self.assertEqual(error.exception.status, 409)

    @patch('server.mysql_many')
    def test_all_time_and_month_filters(self, query):
        for period in ('all', '2026-11'):
            query.reset_mock(); query.return_value = [[{'member': 1}], [], [], [{'count': 0}], [], [], []]
            group_details(1, 1, period)
            self.assertEqual(query.call_count, 1)  # one database round trip
            expense_sql = query.call_args.args[0][2]
            budget_sql = query.call_args.args[0][5]
            if period == 'all':
                self.assertNotIn('e.expense_date>=', expense_sql)
                self.assertNotIn('b.start_date<', budget_sql)
            else:
                self.assertIn("e.expense_date>='2026-11-01'", expense_sql)
                self.assertIn("e.expense_date<'2026-12-01'", expense_sql)

    def test_group_creator_is_always_included_once(self):
        for members in ([], [1], [2, 1]):
            result = validate_group({'user_id': 1, 'name': '  Test group  ', 'type': 'friends', 'members': members})
            self.assertEqual(result[1], 'Test group')
            self.assertEqual(result[-1].count(1), 1)
            self.assertEqual(set(result[-1]), set(members) | {1})

    @patch('server.mysql')
    def test_invalid_group_does_not_write(self, query):
        base = {'user_id': 1, 'name': 'Study group', 'type': 'project', 'members': [2]}
        for change in ({'name': '  '}, {'name': 'x' * 101}, {'type': 'invalid'},
                       {'members': [2, 2]}, {'members': [True]}, {'members': '2'},
                       {'user_id': '1 OR 1=1'}):
            with self.subTest(change=change), self.assertRaises(RequestError):
                create_group(base | change)
        query.assert_not_called()

    @patch('server.mysql')
    def test_group_rejects_unknown_users(self, query):
        query.return_value = [{'count': 1}]
        with self.assertRaises(RequestError):
            create_group({'user_id': 1, 'name': 'Study group', 'type': 'project', 'members': [999999]})
        self.assertEqual(query.call_count, 1)


if __name__ == '__main__':
    unittest.main()
