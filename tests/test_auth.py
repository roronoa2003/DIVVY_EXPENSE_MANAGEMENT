from pathlib import Path
import sys
import unittest
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import auth
import server
from server import RequestError

KEY = b'k' * 32


class AuthTests(unittest.TestCase):
    def test_password_hash_round_trip(self):
        stored = auth.hash_password('correct horse')
        self.assertTrue(stored.startswith('pbkdf2_sha256$'))
        self.assertNotIn('correct horse', stored)
        self.assertTrue(auth.verify_password('correct horse', stored))
        self.assertFalse(auth.verify_password('wrong', stored))
        self.assertNotEqual(stored, auth.hash_password('correct horse'))  # salted

    def test_disabled_and_invited_accounts_never_verify(self):
        for stored in ('!disabled-synthetic-account!', server.INVITED_MARK, '', 'garbage$x$y', None):
            self.assertFalse(auth.verify_password('anything', stored))

    def test_session_tokens_are_signed_and_expire(self):
        token = auth.make_session(42, key=KEY, now=1000)
        self.assertEqual(auth.read_session(token, key=KEY, now=1001), 42)
        self.assertIsNone(auth.read_session(token, key=b'x' * 32, now=1001))          # wrong key
        self.assertIsNone(auth.read_session(token, key=KEY, now=1000 + auth.SESSION_SECONDS + 1))
        body, sig = token.split('.')
        forged = auth._b64(b'{"uid": 1, "kind": "session", "exp": 99999999999}')
        self.assertIsNone(auth.read_session(f'{forged}.{sig}', key=KEY, now=1001))   # tampered payload
        for junk in ('', 'a.b', None, 'x' * 50):
            self.assertIsNone(auth.read_session(junk, key=KEY))

    def test_invite_and_session_tokens_are_not_interchangeable(self):
        invite = auth.make_invite('a@b.co', 7, key=KEY, now=1)
        self.assertIsNone(auth.read_session(invite, key=KEY, now=2))
        self.assertEqual(auth.read_invite(invite, key=KEY, now=2)['gid'], 7)
        self.assertIsNone(auth.read_invite(auth.make_session(1, key=KEY, now=1), key=KEY, now=2))

    def test_email_normalisation(self):
        self.assertEqual(auth.normalize_email('  Jane.Doe@Example.COM '), 'jane.doe@example.com')
        for bad in ('', 'no-at', 'a@b', 'a@@b.com', 'a b@c.com', 7, None, 'x' * 250 + '@a.com'):
            self.assertIsNone(auth.normalize_email(bad))
        self.assertEqual(auth.display_name('jane.doe+x@example.com'), 'Jane Doe X')

    def test_rate_limiter(self):
        limiter = auth.RateLimiter(limit=3, window=60)
        for _ in range(3):
            self.assertFalse(limiter.blocked('a', now=0))
            limiter.hit('a', now=0)
        self.assertTrue(limiter.blocked('a', now=1))
        self.assertFalse(limiter.blocked('a', now=61))


class AccountFlowTests(unittest.TestCase):
    @patch('server.database.transaction')
    def test_signup_validation_does_not_touch_database(self, transaction):
        for data in ({'email': 'bad', 'password': 'longenough', 'name': 'A'},
                     {'email': 'a@b.co', 'password': 'short', 'name': 'A'},
                     {'email': 'a@b.co', 'password': 'longenough', 'name': ''},
                     {'email': 'a@b.co', 'password': 'longenough', 'name': 'x' * 101}, []):
            with self.subTest(data=data), self.assertRaises(RequestError):
                server.signup(data)
        transaction.assert_not_called()

    @patch('server.database.transaction')
    def test_signup_claims_an_invited_email(self, transaction):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = {'id': 9, 'password_hash': server.INVITED_MARK}
        connection.cursor.return_value.__enter__.return_value = cursor
        transaction.return_value.__enter__.return_value = connection

        self.assertEqual(server.signup({'email': 'New@x.io', 'password': 'longenough', 'name': 'New'}), 9)
        update = cursor.execute.call_args
        self.assertIn('UPDATE Users SET password_hash=', update.args[0])
        self.assertIn('password_hash LIKE %s', update.args[0])
        self.assertEqual(update.args[1][-1], f'{server.INVITED_MARK}%')

    @patch('server.database.transaction')
    def test_signup_rejects_existing_real_account(self, transaction):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = {'id': 3, 'password_hash': 'pbkdf2_sha256$1$aa$bb'}
        connection.cursor.return_value.__enter__.return_value = cursor
        transaction.return_value.__enter__.return_value = connection
        with self.assertRaises(RequestError) as error:
            server.signup({'email': 'a@b.co', 'password': 'longenough', 'name': 'A'})
        self.assertEqual(error.exception.status, 409)

    @patch('server.database.get_connection')
    def test_login_is_generic_and_rate_limited(self, get_connection):
        server.LOGIN_LIMITER = auth.RateLimiter(limit=2, window=60)
        cursor = MagicMock()
        cursor.fetchone.return_value = None
        connection = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        get_connection.return_value = connection
        for _ in range(2):
            with self.assertRaises(RequestError) as error:
                server.login({'email': 'who@x.io', 'password': 'nope'})
            self.assertEqual(error.exception.status, 401)
        with self.assertRaises(RequestError) as error:
            server.login({'email': 'who@x.io', 'password': 'nope'})
        self.assertEqual(error.exception.status, 429)

    @patch('server.database.get_connection')
    def test_demo_login_is_off_by_default_and_limited_to_sample_accounts(self, get_connection):
        server.DEMO_LOGIN = False
        with self.assertRaises(RequestError):
            server.demo_login({'user_id': 1})
        server.DEMO_LOGIN = True
        try:
            cursor = MagicMock()
            cursor.fetchone.return_value = {'n': 0}
            connection = MagicMock()
            connection.cursor.return_value.__enter__.return_value = cursor
            get_connection.return_value = connection
            with self.assertRaises(RequestError) as error:
                server.demo_login({'user_id': 5})
            self.assertEqual(error.exception.status, 403)
        finally:
            server.DEMO_LOGIN = False

    @patch('server.database.get_connection')
    def test_invites_validate_emails_before_any_query(self, get_connection):
        for emails in (['nope'], 'a@b.co', [], ['a@b.co'] * 21):
            with self.subTest(emails=emails), self.assertRaises(RequestError):
                server.invite_emails(1, 1, emails)
        get_connection.assert_not_called()

    @patch('server.database.get_connection')
    def test_outsiders_cannot_invite(self, get_connection):
        cursor = MagicMock()
        cursor.fetchone.return_value = {'member': 0}
        connection = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        get_connection.return_value = connection
        with self.assertRaises(RequestError) as error:
            server.invite_emails(1, 1, ['a@b.co'])
        self.assertEqual(error.exception.status, 403)
        self.assertEqual(cursor.execute.call_count, 1)


if __name__ == '__main__':
    unittest.main()
