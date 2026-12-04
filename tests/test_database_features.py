from pathlib import Path
import subprocess
import sys
import unittest
from decimal import Decimal
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.core import database
from backend.core.errors import RequestError
from backend.core.legacy_mysql import MYSQL_CONTAINER
from backend.services import expenses, payments


class ExpenseEditTests(unittest.TestCase):
    """Update, delete and search, with the database mocked."""

    @patch('backend.core.database.get_connection')
    def test_only_the_payer_can_edit(self, get_connection):
        cursor = MagicMock()
        cursor.fetchone.return_value = {'payer': 99, 'amount': Decimal('10.00'), 'has_receipt': 0}
        connection = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        get_connection.return_value = connection
        with patch('backend.services.expenses.require_member'):
            with self.assertRaises(RequestError) as caught:
                expenses.update_expense(1, 5, 7, {'description': 'x', 'category': 'Dining', 'amount': '10.00'})
        self.assertEqual(caught.exception.status, 403)

    @patch('backend.core.database.get_connection')
    def test_only_the_payer_can_delete(self, get_connection):
        cursor = MagicMock()
        cursor.fetchone.return_value = {'payer': 99, 'amount': Decimal('10.00'), 'has_receipt': 0}
        connection = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        get_connection.return_value = connection
        with patch('backend.services.expenses.require_member'):
            with self.assertRaises(RequestError) as caught:
                expenses.delete_expense(1, 5, 7)
        self.assertEqual(caught.exception.status, 403)
        self.assertEqual(cursor.execute.call_count, 1)  # looked it up, never ran a DELETE

    @patch('backend.core.database.get_connection')
    def test_edit_validates_before_touching_the_database(self, get_connection):
        for body in ({'description': '', 'category': 'Dining', 'amount': '5'},
                     {'description': 'ok', 'category': 'Nonsense', 'amount': '5'},
                     {'description': 'ok', 'category': 'Dining', 'amount': '-5'}):
            with self.assertRaises(RequestError):
                expenses.update_expense(1, 5, 7, body)
        get_connection.assert_not_called()

    @patch('backend.core.database.transaction')
    @patch('backend.core.database.get_connection')
    def test_new_amount_is_resplit_in_one_transaction(self, get_connection, transaction):
        own_cursor, split_cursor, write_cursor = MagicMock(), MagicMock(), MagicMock()
        own_cursor.fetchone.return_value = {
            'payer': 7, 'amount': Decimal('10.00'), 'has_receipt': 0,
        }
        split_cursor.fetchall.return_value = [{'uid': 7}, {'uid': 8}, {'uid': 9}]
        read_connections = []
        for cursor in (own_cursor, split_cursor):
            connection = MagicMock()
            connection.cursor.return_value.__enter__.return_value = cursor
            read_connections.append(connection)
        get_connection.side_effect = read_connections
        write_connection = MagicMock()
        write_connection.cursor.return_value.__enter__.return_value = write_cursor
        transaction.return_value.__enter__.return_value = write_connection
        with patch('backend.services.expenses.require_member'), patch('backend.services.expenses.after_expense_saved'):
            expenses.update_expense(1, 5, 7, {'description': 'Pizza', 'category': 'Dining', 'amount': '10.01'})
        self.assertIn('UPDATE Expenses', write_cursor.execute.call_args_list[1].args[0])
        self.assertIn('DELETE FROM ExpenseSplits', write_cursor.execute.call_args_list[2].args[0])
        write_cursor.executemany.assert_called_once_with(
            'INSERT INTO ExpenseSplits(expense_id,user_id,amount_owed) VALUES (%s,%s,%s)',
            [(5, 7, Decimal('3.34')), (5, 8, Decimal('3.34')), (5, 9, Decimal('3.33'))],
        )
        transaction.assert_called_once()

    @patch('backend.core.database.get_connection')
    def test_scanned_bill_amount_is_locked(self, get_connection):
        own_cursor, split_cursor = MagicMock(), MagicMock()
        own_cursor.fetchone.return_value = {
            'payer': 7, 'amount': Decimal('10.00'), 'has_receipt': 1,
        }
        split_cursor.fetchall.return_value = [{'uid': 7}]
        connections = []
        for cursor in (own_cursor, split_cursor):
            connection = MagicMock()
            connection.cursor.return_value.__enter__.return_value = cursor
            connections.append(connection)
        get_connection.side_effect = connections
        with patch('backend.services.expenses.require_member'):
            with self.assertRaises(RequestError):
                expenses.update_expense(1, 5, 7, {'description': 'Bill', 'category': 'Dining', 'amount': '12.00'})

    @patch('backend.core.database.get_connection')
    def test_search_escapes_wildcards_and_ignores_empty(self, get_connection):
        cursor = MagicMock()
        cursor.fetchall.return_value = []
        connection = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        get_connection.return_value = connection
        with patch('backend.services.expenses.require_member'):
            self.assertEqual(expenses.search_expenses(1, 7, '   '), [])
            expenses.search_expenses(1, 7, '100%_')
        self.assertIn('LIKE %s', cursor.execute.call_args.args[0])
        self.assertEqual(cursor.execute.call_args.args[1][-1], '%100\\%\\_%')

    def test_repayments_use_serializable_isolation(self):
        connection = MagicMock()
        setup_cursor, query_cursor = MagicMock(), MagicMock()
        connection.cursor.return_value.__enter__.side_effect = [setup_cursor, query_cursor]
        query_cursor.fetchone.side_effect = [
            {'group_id': 1},
            {'payer_balance': Decimal('-10.00'), 'payee_balance': Decimal('10.00')},
        ]
        query_cursor.lastrowid = 4
        with patch('backend.services.payments.require_member'), patch('backend.core.database.get_connection', return_value=connection):
            payments.create_payment(1, {'user_id': 2, 'payee_id': 3, 'amount': '5.00'})
        self.assertEqual(setup_cursor.execute.call_args.args[0], 'SET TRANSACTION ISOLATION LEVEL SERIALIZABLE')
        connection.start_transaction.assert_called_once()
        connection.commit.assert_called_once()


def live(sql):
    """Run SQL against the real database if its container is up; otherwise skip."""
    try:
        return subprocess.run(['docker', 'exec', '-i', MYSQL_CONTAINER, 'sh', '-c',
                               'export MYSQL_PWD="$MYSQL_PASSWORD"; mysql -u"$MYSQL_USER" -D"$MYSQL_DATABASE" -N'],
                              input=sql, capture_output=True, text=True, timeout=20)
    except (OSError, subprocess.TimeoutExpired):
        return None


class LiveDatabaseTests(unittest.TestCase):
    def setUp(self):
        probe = live('SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE();')
        if probe is None or probe.returncode != 0:
            self.skipTest('database container is not running')
        if int(probe.stdout.strip() or 0) < 5:
            self.skipTest('run sql/advanced.sql first')

    def test_triggers_reject_bad_rows(self):
        gid = live('SELECT group_id FROM `Groups` LIMIT 1;').stdout.strip()
        bad = live(f"INSERT INTO Expenses(group_id,description,total_amount,expense_date) VALUES({gid},'x',-1,NOW());")
        self.assertNotEqual(bad.returncode, 0)
        self.assertIn('greater than zero', bad.stderr)

    def test_missing_category_defaults_to_other_and_receipt_goes_with_expense(self):
        out = live('''START TRANSACTION;
          SELECT group_id INTO @g FROM `Groups` LIMIT 1;
          INSERT INTO Expenses(group_id,description,total_amount,expense_date) VALUES(@g,'t',1,NOW());
          SET @e=LAST_INSERT_ID();
          SELECT category_name FROM Expenses WHERE expense_id=@e;
          INSERT INTO Receipts(expense_id,merchant_name,layout_hash) VALUES(@e,'m',REPEAT('a',64));
          DELETE FROM Expenses WHERE expense_id=@e;
          SELECT COUNT(*) FROM Receipts WHERE merchant_name='m' AND layout_hash=REPEAT('a',64);
          ROLLBACK;''')
        self.assertEqual(out.stdout.split(), ['Other', '0'], out.stderr)

    def test_report_procedure_returns_categories_and_members(self):
        gid = live('SELECT group_id FROM Expenses GROUP BY group_id ORDER BY COUNT(*) DESC LIMIT 1;').stdout.strip()
        out = live(f'CALL sp_group_report({gid});')
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn('"kind": "category"', out.stdout)
        self.assertIn('"kind": "member"', out.stdout)
        self.assertNotEqual(live('CALL sp_group_report(0);').returncode, 0)


if __name__ == '__main__':
    unittest.main()
