import os
import unittest
from unittest.mock import patch

from scripts import database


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

    def cursor(self):
        return FakeCursor(self)

    def close(self):
        self.closed = True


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
            'MYSQL_POOL_SIZE': '3',
        }
        with patch.dict(os.environ, settings, clear=True):
            with patch.object(database, 'MySQLConnectionPool', FakePool):
                borrowed = database.get_connection()

        self.assertIs(borrowed, connection)
        self.assertEqual(captured['host'], 'db.example.test')
        self.assertEqual(captured['port'], 3307)
        self.assertEqual(captured['database'], 'divvy_test')
        self.assertEqual(captured['user'], 'divvy_app')
        self.assertEqual(captured['pool_size'], 3)
        self.assertTrue(captured['autocommit'])
        self.assertEqual(connection.queries, ["SET SESSION time_zone = '+00:00'"])

    def test_missing_database_credentials_are_reported(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, 'MYSQL_DATABASE'):
                database._get_pool()

    def test_check_connection_returns_connection_to_pool(self):
        connection = FakeConnection()

        class FakePool:
            def __init__(self, **_):
                pass

            def get_connection(self):
                return connection

        settings = {
            'MYSQL_DATABASE': 'divvy_test',
            'MYSQL_USER': 'divvy_app',
            'MYSQL_PASSWORD': 'not-a-real-password',
        }
        with patch.dict(os.environ, settings, clear=True):
            with patch.object(database, 'MySQLConnectionPool', FakePool):
                database.check_connection()

        self.assertIn('SELECT 1', connection.queries)
        self.assertTrue(connection.closed)


if __name__ == '__main__':
    unittest.main()
