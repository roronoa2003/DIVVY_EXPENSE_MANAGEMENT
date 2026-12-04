import os
import unittest
from unittest.mock import patch

from backend.core import database


class FakeCursor:
    def __init__(self, connection):
        self.connection = connection

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, query):
        self.connection.queries.append(query)

    def fetchone(self):
        return (1,)


class FakeConnection:
    def __init__(self):
        self.queries = []
        self.closed = False
        self.started = False
        self.committed = False
        self.rolled_back = False

    def cursor(self):
        return FakeCursor(self)

    def close(self):
        self.closed = True

    def start_transaction(self):
        self.started = True

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True


class DatabaseConnectionTests(unittest.TestCase):
    def setUp(self):
        self.original_pool = database._pool
        database._pool = None

    def tearDown(self):
        database._pool = self.original_pool

    def test_pool_uses_environment_and_sets_session_timezone(self):
        connection = FakeConnection()
        captured = {}

        class FakePool:
            def __init__(self, **config):
                captured.update(config)

            def get_connection(self):
                return connection

        settings = {
            'MYSQL_DATABASE': 'divvy_test',
            'MYSQL_USER': 'divvy_app',
            'MYSQL_PASSWORD': 'not-a-real-password',
            'MYSQL_HOST': 'db.example.test',
            'MYSQL_PORT': '3307',
        }
        with patch.dict(os.environ, settings, clear=True):
            with patch.object(database, 'MySQLConnectionPool', FakePool):
                borrowed = database.get_connection()

        self.assertIs(borrowed, connection)
        self.assertEqual(captured['host'], 'db.example.test')
        self.assertEqual(captured['port'], 3307)
        self.assertEqual(captured['database'], 'divvy_test')
        self.assertEqual(captured['user'], 'divvy_app')
        self.assertEqual(captured['pool_size'], 5)
        self.assertTrue(captured['autocommit'])
        self.assertEqual(connection.queries, ["SET SESSION time_zone = '+00:00'"])

    def test_check_connection_executes_select_and_returns_connection(self):
        connection = FakeConnection()
        with patch.object(database, 'get_connection', return_value=connection):
            database.check_connection()

        self.assertEqual(connection.queries, ["SELECT 1"])
        self.assertTrue(connection.closed)

    def test_transaction_commits_and_returns_connection_on_success(self):
        connection = FakeConnection()
        with patch.object(database, 'get_connection', return_value=connection):
            with database.transaction() as borrowed:
                self.assertIs(borrowed, connection)

        self.assertTrue(connection.started)
        self.assertTrue(connection.committed)
        self.assertFalse(connection.rolled_back)
        self.assertTrue(connection.closed)

    def test_transaction_rolls_back_and_returns_connection_on_error(self):
        connection = FakeConnection()
        with patch.object(database, 'get_connection', return_value=connection):
            with self.assertRaisesRegex(ValueError, 'failed'):
                with database.transaction():
                    raise ValueError('failed')

        self.assertTrue(connection.started)
        self.assertFalse(connection.committed)
        self.assertTrue(connection.rolled_back)
        self.assertTrue(connection.closed)


if __name__ == '__main__':
    unittest.main()
