from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import server


class ExpenseEditTests(unittest.TestCase):
    """Update, delete and search, with the database mocked."""

    @patch('server.mysql')
    def test_only_the_payer_can_edit(self, query):
        query.return_value = [{'payer': 99, 'amount': '10.00', 'has_receipt': 0}]
        with patch('server.require_member'):
            with self.assertRaises(server.RequestError) as caught:
                server.update_expense(1, 5, 7, {'description': 'x', 'category': 'Dining', 'amount': '10.00'})
        self.assertEqual(caught.exception.status, 403)

    @patch('server.mysql')
    def test_only_the_payer_can_delete(self, query):
        query.return_value = [{'payer': 99, 'amount': '10.00', 'has_receipt': 0}]
        with patch('server.require_member'):
            with self.assertRaises(server.RequestError) as caught:
                server.delete_expense(1, 5, 7)
        self.assertEqual(caught.exception.status, 403)
        self.assertEqual(query.call_count, 1)  # looked it up, never ran a DELETE

    @patch('server.mysql')
    def test_edit_validates_before_touching_the_database(self, query):
        for body in ({'description': '', 'category': 'Dining', 'amount': '5'},
                     {'description': 'ok', 'category': 'Nonsense', 'amount': '5'},
                     {'description': 'ok', 'category': 'Dining', 'amount': '-5'}):
            with self.assertRaises(server.RequestError):
                server.update_expense(1, 5, 7, body)
        query.assert_not_called()

    @patch('server.mysql')
    def test_new_amount_is_resplit_in_one_transaction(self, query):
        query.side_effect = [[{'payer': 7, 'amount': '10.00', 'has_receipt': 0}],
                             [{'uid': 7}, {'uid': 8}, {'uid': 9}], []]
        with patch('server.require_member'), patch('server.after_expense_saved'):
            server.update_expense(1, 5, 7, {'description': 'Pizza', 'category': 'Dining', 'amount': '10.01'})
        sql = query.call_args[0][0]
        self.assertIn('START TRANSACTION', sql)
        self.assertIn('DELETE FROM ExpenseSplits', sql)
        self.assertIn('(5,7,3.34),(5,8,3.34),(5,9,3.33)', sql)  # 10.01 split three ways, cents preserved

    @patch('server.mysql')
    def test_scanned_bill_amount_is_locked(self, query):
        query.side_effect = [[{'payer': 7, 'amount': '10.00', 'has_receipt': 1}], [{'uid': 7}]]
        with patch('server.require_member'):
            with self.assertRaises(server.RequestError):
                server.update_expense(1, 5, 7, {'description': 'Bill', 'category': 'Dining', 'amount': '12.00'})

    @patch('server.mysql')
    def test_search_escapes_wildcards_and_ignores_empty(self, query):
        query.side_effect = [[], []]
        with patch('server.require_member'):
            self.assertEqual(server.search_expenses(1, 7, '   '), [])
            server.search_expenses(1, 7, '100%_')
        self.assertIn('LIKE', query.call_args_list[0][0][0])
        self.assertIn(b'100\\%\\_'.hex(), query.call_args_list[0][0][0])

    def test_repayments_use_serializable_isolation(self):
        with patch('server.require_member'), patch('server.mysql') as query:
            query.return_value = [{'id': 1, 'inserted': 1}]
            server.create_payment(1, {'user_id': 2, 'payee_id': 3, 'amount': '5.00'})
        self.assertIn('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE', query.call_args[0][0])


def live(sql):
    """Run SQL against the real database if its container is up; otherwise skip."""
    try:
        return subprocess.run(['docker', 'exec', '-i', server.MYSQL_CONTAINER, 'sh', '-c',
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
