from pathlib import Path
import sys
import unittest
from decimal import Decimal
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.core import database, validation
from backend.core.errors import RequestError
from backend.services import expenses, groups, payments, users


class ServerTests(unittest.TestCase):
    def expense(self, **overrides):
        return dict(user_id=1, description="Dinner at Sam's", amount='10.00', category='Dining',
                    date='2026-11-06', participants=[3, 1, 2], **overrides)

    def test_split_preserves_cents(self):
        result = expenses.validate_expense(self.expense())
        self.assertEqual(result[-1], [(1, Decimal('3.34')), (2, Decimal('3.33')), (3, Decimal('3.33'))])
        self.assertEqual(sum(share for _, share in result[-1]), Decimal('10.00'))

    def test_invalid_amounts_and_participants(self):
        for amount in ('0', '-2', 'nan', 'Infinity', '1.001', '100000000', 'not money', '0.01'):
            with self.subTest(amount=amount), self.assertRaises(RequestError):
                data = self.expense(); data['amount'] = amount
                expenses.validate_expense(data)
        for participants in ([], [1, 1], [True], ["1; DROP TABLE Users"]):
            with self.subTest(participants=participants), self.assertRaises(RequestError):
                data = self.expense(); data['participants'] = participants
                expenses.validate_expense(data)

    def test_positive_id_rejects_malformed_values(self):
        for value in ('1 OR 1=1', '-1', '0', True, None, '１', 1.5):
            with self.assertRaises(RequestError):
                validation.positive_id(value)

    def test_month_boundaries(self):
        self.assertEqual(validation.month_range('2026-12'), ('2026-12-01', '2027-01-01'))
        self.assertEqual(validation.month_range('2024-02'), ('2024-02-01', '2024-03-01'))
        for value in ('2026-13', '2026-1', "2026-10'; DROP", ''):
            with self.assertRaises(RequestError):
                validation.month_range(value)

    def test_users_uses_direct_database_connection(self):
        rows = [{'id': 1, 'name': 'Alex', 'group_count': 2, 'expense_count': 3}]
        cursor = MagicMock()
        cursor.fetchall.return_value = rows
        connection = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor

        with patch('backend.core.database.get_connection', return_value=connection):
            result = users.users()

        self.assertEqual(result['users'], rows)
        self.assertEqual(set(result), {'users'})
        connection.cursor.assert_called_once_with(dictionary=True)
        cursor.execute.assert_called_once()
        self.assertIn('LEFT JOIN GroupMembers', cursor.execute.call_args.args[0])
        connection.close.assert_called_once()

    def test_outsider_cannot_create_expense(self):
        with patch('backend.services.expenses.require_member', side_effect=RequestError('not a member', 403)):
            with self.assertRaises(RequestError) as error:
                expenses.create_expense(1, self.expense())
        self.assertEqual(error.exception.status, 403)

    @patch('backend.core.database.transaction')
    @patch('backend.core.database.get_connection')
    @patch('backend.services.expenses.require_member')
    def test_no_writes_for_nonmembers_or_early_dates(self, require_member, get_connection, transaction):
        for members in ([{'id': 1, 'joined': '2026-01-01'}],
                        [{'id': i, 'joined': '2026-12-01'} for i in (1, 2, 3)]):
            cursor = MagicMock()
            cursor.fetchall.return_value = members
            connection = MagicMock()
            connection.cursor.return_value.__enter__.return_value = cursor
            get_connection.return_value = connection
            with self.assertRaises(RequestError):
                expenses.create_expense(1, self.expense())
            connection.close.assert_called_once()
            get_connection.reset_mock()
        transaction.assert_not_called()

    @patch('backend.core.database.transaction')
    @patch('backend.core.database.get_connection')
    @patch('backend.services.expenses.require_member')
    def test_expense_and_splits_use_one_transaction(self, require_member, get_connection, transaction):
        read_cursor = MagicMock()
        read_cursor.fetchall.return_value = [
            {'id': i, 'joined': '2026-01-01'} for i in (1, 2, 3)
        ]
        read_connection = MagicMock()
        read_connection.cursor.return_value.__enter__.return_value = read_cursor
        get_connection.return_value = read_connection

        write_connection = MagicMock()
        write_cursor = MagicMock()
        write_cursor.lastrowid = 1601
        write_connection.cursor.return_value.__enter__.return_value = write_cursor
        transaction.return_value.__enter__.return_value = write_connection

        self.assertEqual(expenses.create_expense(1, self.expense()), {'id': 1601})
        self.assertEqual(write_cursor.execute.call_count, 2)
        self.assertIn('INSERT INTO Expenses', write_cursor.execute.call_args_list[1].args[0])
        write_cursor.executemany.assert_called_once_with(
            'INSERT INTO ExpenseSplits(expense_id,user_id,amount_owed) VALUES (%s,%s,%s)',
            [(1601, 1, Decimal('3.34')), (1601, 2, Decimal('3.33')), (1601, 3, Decimal('3.33'))],
        )
        transaction.assert_called_once()

    @patch('backend.core.database.get_connection')
    def test_payment_rejects_invalid_input_without_writing(self, get_connection):
        for body in ([], {}, {'user_id': 1, 'payee_id': 1, 'amount': '1'},
                     {'user_id': 1, 'payee_id': 2, 'amount': '0.001'},
                     {'user_id': 1, 'payee_id': 2, 'amount': '-1'}):
            with self.subTest(body=body), self.assertRaises(RequestError):
                payments.create_payment(1, body)
        get_connection.assert_not_called()

    @patch('backend.core.database.get_connection')
    @patch('backend.services.payments.require_member')
    def test_payment_requires_both_members(self, require_member, get_connection):
        for responses in ([RequestError('not a member', 403)],
                          [None, RequestError('not a member', 403)]):
            require_member.reset_mock()
            require_member.side_effect = responses
            with self.assertRaises(RequestError) as error:
                payments.create_payment(1, {'user_id': 1, 'payee_id': 2, 'amount': '1'})
            self.assertEqual(error.exception.status, 403)
            get_connection.assert_not_called()

    @patch('backend.core.database.get_connection')
    @patch('backend.services.payments.require_member')
    def test_payment_handles_stale_or_insufficient_balances(self, require_member, get_connection):
        connection = MagicMock()
        setup_cursor, tx_cursor = MagicMock(), MagicMock()
        connection.cursor.return_value.__enter__.side_effect = [setup_cursor, tx_cursor]
        tx_cursor.fetchone.side_effect = [
            {'group_id': 1},
            {'payer_balance': Decimal('0'), 'payee_balance': Decimal('0')},
        ]
        get_connection.return_value = connection
        with self.assertRaises(RequestError) as error:
            payments.create_payment(1, {'user_id': 1, 'payee_id': 2, 'amount': '100'})
        self.assertEqual(error.exception.status, 409)
        connection.rollback.assert_called_once()
        connection.close.assert_called_once()

    @patch('backend.core.database.get_connection')
    def test_all_time_and_month_filters(self, get_connection):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchall.side_effect = [
            [{'member': 1}], [], [], [{'count': 0}], [], [], [],
        ] * 2
        connection.cursor.return_value.__enter__.return_value = cursor
        get_connection.return_value = connection
        for period in ('all', '2026-11'):
            groups.group_details(1, 1, period)
        self.assertEqual(get_connection.call_count, 2)
        self.assertEqual(cursor.execute.call_count, 14)
        expense_sql = cursor.execute.call_args_list[9].args[0]
        budget_sql = cursor.execute.call_args_list[12].args[0]
        budget_params = cursor.execute.call_args_list[12].args[1]
        self.assertNotIn('expense_date>=%s', cursor.execute.call_args_list[2].args[0])
        self.assertNotIn('b.start_date<%s', cursor.execute.call_args_list[5].args[0])
        self.assertIn('expense_date>=%s', expense_sql)
        self.assertIn('b.start_date<%s', budget_sql)
        self.assertEqual(budget_params, (1, '2026-12-01', '2026-11-01'))

    def test_group_creator_is_always_included_once(self):
        for members in ([], [1], [2, 1]):
            result = groups.validate_group({'user_id': 1, 'name': '  Test group  ', 'type': 'friends', 'members': members})
            self.assertEqual(result[1], 'Test group')
            self.assertEqual(result[-1].count(1), 1)
            self.assertEqual(set(result[-1]), set(members) | {1})

    @patch('backend.core.database.transaction')
    def test_invalid_group_does_not_start_transaction(self, transaction):
        base = {'user_id': 1, 'name': 'Study group', 'type': 'project', 'members': [2]}
        for change in ({'name': '  '}, {'name': 'x' * 101}, {'type': 'invalid'},
                       {'members': [2, 2]}, {'members': [True]}, {'members': '2'},
                       {'user_id': '1 OR 1=1'}):
            with self.subTest(change=change), self.assertRaises(RequestError):
                groups.create_group(base | change)
        transaction.assert_not_called()

    @patch('backend.core.database.transaction')
    def test_group_rejects_unknown_users(self, transaction):
        connection = MagicMock()
        cursor = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        cursor.fetchone.return_value = {'count': 1}
        transaction.return_value.__enter__.return_value = connection

        with self.assertRaises(RequestError):
            groups.create_group({'user_id': 1, 'name': 'Study group', 'type': 'project', 'members': [999999]})
        cursor.execute.assert_called_once()
        cursor.executemany.assert_not_called()

    @patch('backend.core.database.transaction')
    def test_group_creation_inserts_group_and_members_in_one_transaction(self, transaction):
        connection = MagicMock()
        cursor = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        cursor.fetchone.return_value = {'count': 2}
        cursor.lastrowid = 42
        transaction.return_value.__enter__.return_value = connection

        result = groups.create_group({'user_id': 1, 'name': 'Study group', 'type': 'project', 'members': [2]})

        self.assertEqual(result, {'id': 42})
        transaction.assert_called_once()
        self.assertEqual(cursor.execute.call_count, 2)
        self.assertEqual(cursor.execute.call_args_list[0].args[1], (1, 2))
        self.assertEqual(cursor.execute.call_args_list[1].args[1], ('Study group', 'project', 1))
        cursor.executemany.assert_called_once_with(
            'INSERT INTO GroupMembers(group_id,user_id,role) VALUES (%s,%s,%s)',
            [(42, 1, 'admin'), (42, 2, 'member')],
        )


if __name__ == '__main__':
    unittest.main()
