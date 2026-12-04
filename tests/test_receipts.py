from decimal import Decimal
from pathlib import Path
import sys
import unittest
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import receipts
import server
import server_expenses
from server import RequestError

PEOPLE = [{'id': 1, 'name': 'Ann'}, {'id': 2, 'name': 'Bo'}, {'id': 3, 'name': 'Cy'}]


def check_invariants(test, r):
    total = Decimal(r['total'])
    items_sum = sum(Decimal(i['unit_price']) * i['quantity'] for i in r['items'])
    test.assertEqual(items_sum, total)
    for item in r['items']:
        test.assertEqual(sum(Decimal(a['amount']) for a in item['assignments']), Decimal(item['unit_price']) * item['quantity'])
    by_user = {}
    for item in r['items']:
        for a in item['assignments']:
            by_user[a['user_id']] = by_user.get(a['user_id'], Decimal(0)) + Decimal(a['amount'])
    test.assertEqual({s['user_id']: Decimal(s['amount']) for s in r['splits']}, by_user)
    test.assertEqual(sum(by_user.values()), total)


class ReconcileTests(unittest.TestCase):
    def test_twenty_categories(self):
        self.assertEqual(len(receipts.CATEGORIES), 20)
        self.assertEqual(len(set(receipts.CATEGORIES)), 20)
        for legacy in ('Groceries', 'Dining', 'Utilities', 'Travel', 'Supplies', 'Other'):
            self.assertIn(legacy, receipts.CATEGORIES)

    def test_items_tax_tip_shared_proportionally(self):
        ai = {'merchant': 'Cafe', 'total': 16.62, 'category': 'Coffee & Cafes', 'date': '2026-11-02', 'notes': 'x',
              'items': [{'name': 'Latte', 'quantity': 2, 'unit_price': 5.5, 'assigned_to': [1]},
                        {'name': 'Croissant', 'quantity': 1, 'unit_price': 4.25, 'assigned_to': [2, 3]}]}
        r = receipts.reconcile(ai, PEOPLE)
        check_invariants(self, r)
        self.assertEqual(r['items'][-1]['name'], 'Tax, tip & fees')
        self.assertEqual(r['items'][-1]['unit_price'], '1.37')
        tax = {a['user_id']: Decimal(a['amount']) for a in r['items'][-1]['assignments']}
        self.assertGreater(tax[1], tax[2])  # Ann ordered 11.00 of the 15.25 subtotal
        self.assertEqual(r['category'], 'Coffee & Cafes')
        self.assertEqual(r['date'], '2026-11-02')

    def test_discounts_and_garbage_fall_back_to_one_line(self):
        ai = {'total': '10.00', 'category': 'Made up', 'items': [
            {'name': 'Thing', 'quantity': 1, 'unit_price': 12}, {'name': '', 'unit_price': 3}, {'name': 'Neg', 'unit_price': -2}]}
        r = receipts.reconcile(ai, PEOPLE)
        check_invariants(self, r)
        self.assertEqual([i['name'] for i in r['items']], ['Bill total'])
        self.assertEqual(r['category'], 'Other')
        self.assertTrue(r['adjusted_items'])

    def test_unknown_participants_are_ignored_and_cents_are_exact(self):
        ai = {'total': 10, 'category': 'Dining', 'items': [{'name': 'Pizza', 'quantity': 1, 'unit_price': 10, 'assigned_to': [99, 2, 1, 3]}]}
        r = receipts.reconcile(ai, PEOPLE)
        check_invariants(self, r)
        self.assertEqual([s['amount'] for s in r['splits']], ['3.34', '3.33', '3.33'])

    def test_missing_total_raises(self):
        with self.assertRaises(receipts.ReceiptError):
            receipts.reconcile({'total': None, 'items': []}, PEOPLE)

    def test_extract_json_tolerates_prose_before_the_answer(self):
        self.assertEqual(receipts.extract_json('{"total": 5}'), {'total': 5})
        text = 'We need to parse the bill. Items {like this}. Answer:\n{"merchant": "X", "total": 9.5, "items": []}'
        self.assertEqual(receipts.extract_json(text)['total'], 9.5)
        with self.assertRaises(ValueError):
            receipts.extract_json('no json here')

    def test_layout_hash_ignores_whitespace_and_case(self):
        self.assertEqual(receipts.layout_hash('TOTAL  16.62\n'), receipts.layout_hash('total 16.62'))

    def test_prompt_contains_people_and_text_but_is_bounded(self):
        msgs = receipts.build_messages('X' * 10000, PEOPLE[0], PEOPLE, 'Bo had the croissant')
        self.assertIn('id 2: Bo', msgs[1]['content'])
        self.assertIn('croissant', msgs[1]['content'])
        self.assertLess(len(msgs[1]['content']), receipts.MAX_TEXT + 600)


class DetailedExpenseTests(unittest.TestCase):
    def base(self, **kw):
        d = {'description': 'Cafe', 'amount': '16.62', 'category': 'Coffee & Cafes', 'date': '2026-11-02', 'payer_id': 2}
        d.update(kw)
        return d

    def test_custom_splits_must_add_up(self):
        e = server.validate_detailed_expense(self.base(splits=[{'user_id': 1, 'amount': '10.00'}, {'user_id': 2, 'amount': '6.62'}]), 1)
        self.assertEqual(e['payer'], 2)
        with self.assertRaises(RequestError):
            server.validate_detailed_expense(self.base(splits=[{'user_id': 1, 'amount': '10.00'}]), 1)
        with self.assertRaises(RequestError):
            server.validate_detailed_expense(self.base(splits=[{'user_id': 1, 'amount': '8.31'}, {'user_id': 1, 'amount': '8.31'}]), 1)

    def test_receipt_items_must_reconcile(self):
        ok = {'merchant': 'Cafe', 'ocr_text': 'TOTAL 16.62', 'items': [
            {'name': 'Latte', 'quantity': 2, 'unit_price': '5.50', 'assignments': [{'user_id': 1, 'amount': '11.00'}]},
            {'name': 'Rest', 'quantity': 1, 'unit_price': '5.62', 'assignments': [{'user_id': 2, 'amount': '2.81'}, {'user_id': 3, 'amount': '2.81'}]}]}
        e = server.validate_detailed_expense(self.base(receipt=ok), 1)
        self.assertEqual(e['splits'], [(1, Decimal('11.00')), (2, Decimal('2.81')), (3, Decimal('2.81'))])
        bad_item = {**ok, 'items': [{**ok['items'][0], 'assignments': [{'user_id': 1, 'amount': '10.00'}]}, ok['items'][1]]}
        with self.assertRaises(RequestError):
            server.validate_detailed_expense(self.base(receipt=bad_item), 1)
        with self.assertRaises(RequestError):
            server.validate_detailed_expense(self.base(amount='20.00', receipt=ok), 1)
        with self.assertRaises(RequestError):
            server.validate_detailed_expense(self.base(category='Made up', receipt=ok), 1)
        with self.assertRaises(RequestError):
            server.validate_detailed_expense(self.base(date='2999-01-01', receipt=ok), 1)

    @patch('server.database.get_connection')
    def test_outsiders_cannot_save_or_analyse(self, get_connection):
        cursor = MagicMock()
        cursor.fetchone.side_effect = [{'member': 0}, {'member': 0}]
        connection = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        get_connection.return_value = connection
        with self.assertRaises(RequestError) as error:
            server.create_detailed_expense(1, 5, self.base(splits=[{'user_id': 1, 'amount': '16.62'}]))
        self.assertEqual(error.exception.status, 403)
        with self.assertRaises(RequestError) as error:
            server.analyze_receipt(1, 5, {'text': 'TOTAL 5.00', 'participants': [1]})
        self.assertEqual(error.exception.status, 403)

    @patch('server.database.transaction')
    @patch('server.database.get_connection')
    def test_saving_a_receipt_writes_every_table_in_one_transaction(self, get_connection, transaction):
        member_cursor, group_cursor = MagicMock(), MagicMock()
        member_cursor.fetchone.return_value = {'member': 1}
        group_cursor.fetchall.return_value = [
            {'id': 1, 'joined': '2026-01-01'}, {'id': 2, 'joined': '2026-01-01'},
        ]
        read_connections = []
        for cursor in (member_cursor, group_cursor):
            connection = MagicMock()
            connection.cursor.return_value.__enter__.return_value = cursor
            read_connections.append(connection)
        get_connection.side_effect = read_connections
        write_connection = MagicMock()
        write_cursor = MagicMock()
        write_cursor.lastrowid = 7
        write_connection.cursor.return_value.__enter__.return_value = write_cursor
        transaction.return_value.__enter__.return_value = write_connection
        receipt = {'merchant': 'Cafe', 'ocr_text': "Sam's TOTAL 4.00", 'items': [
            {'name': 'Tea', 'quantity': 1, 'unit_price': '4.00', 'assignments': [{'user_id': 1, 'amount': '2.00'}, {'user_id': 2, 'amount': '2.00'}]}]}
        with patch('server_expenses.after_expense_saved'):
            result = server.create_detailed_expense(
                1, 1, self.base(amount='4.00', payer_id=1, receipt=receipt),
            )
        self.assertEqual(result, {'id': 7, 'receipt_id': 7})
        statements = [call.args[0] for call in write_cursor.execute.call_args_list]
        for table in ('INSERT INTO Expenses', 'INSERT INTO Receipts', 'INSERT INTO ReceiptItems'):
            self.assertTrue(any(table in sql for sql in statements))
        receipt_call = next(
            call for call in write_cursor.execute.call_args_list
            if 'INSERT INTO Receipts' in call.args[0]
        )
        self.assertNotIn("Sam's", receipt_call.args[0])
        self.assertEqual(receipt_call.args[1][3], "Sam's TOTAL 4.00")
        self.assertEqual(write_cursor.executemany.call_count, 2)
        transaction.assert_called_once()


class ProxyIdentityTests(unittest.TestCase):
    def handler(self, headers):
        h = server.Handler.__new__(server.Handler)
        h.headers = headers
        return h

    def test_proxy_header_requires_the_shared_secret(self):
        secret = server.auth.proxy_secret()
        self.assertEqual(self.handler({'X-Divvy-Proxy-Key': secret, 'X-Divvy-User': '42'}).session_user(), 42)
        self.assertIsNone(self.handler({'X-Divvy-Proxy-Key': 'wrong', 'X-Divvy-User': '42'}).session_user())
        self.assertIsNone(self.handler({'X-Divvy-Proxy-Key': secret, 'X-Divvy-User': '1 OR 1=1'}).session_user())
        self.assertIsNone(self.handler({'X-Divvy-Proxy-Key': secret}).session_user())


if __name__ == '__main__':
    unittest.main()
