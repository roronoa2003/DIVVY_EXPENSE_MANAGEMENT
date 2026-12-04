"""Pooled direct MySQL connections for the application."""
import os
from threading import Lock
from typing import Optional

from mysql.connector.pooling import MySQLConnectionPool, PooledMySQLConnection

_pool: Optional[MySQLConnectionPool] = None
_pool_lock = Lock()


def _required_setting(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f'Missing required database setting: {name}')
    return value


def _get_pool() -> MySQLConnectionPool:
    global _pool
    if _pool is None:
        with _pool_lock:
            if _pool is None:
                pool_size = int(os.environ.get('MYSQL_POOL_SIZE', '5'))
                if not 1 <= pool_size <= 32:
                    raise RuntimeError('MYSQL_POOL_SIZE must be between 1 and 32.')

                config = {
                    'host': os.environ.get('MYSQL_HOST', '127.0.0.1'),
                    'port': int(os.environ.get('MYSQL_PORT', os.environ.get('MYSQL_HOST_PORT', '3306'))),
                    'database': _required_setting('MYSQL_DATABASE'),
                    'user': _required_setting('MYSQL_USER'),
                    'password': _required_setting('MYSQL_PASSWORD'),
                    'connection_timeout': int(os.environ.get('MYSQL_CONNECT_TIMEOUT', '5')),
                    # Preserve the MySQL CLI's autocommit behavior for existing single-statement writes.
                    'autocommit': True,
                }
                ssl_ca = os.environ.get('MYSQL_SSL_CA')
                if ssl_ca:
                    config.update(ssl_ca=ssl_ca, ssl_verify_cert=True, ssl_verify_identity=True)

                _pool = MySQLConnectionPool(
                    pool_name='divvy_mysql',
                    pool_size=pool_size,
                    pool_reset_session=True,
                    **config,
                )
    return _pool


def get_connection() -> PooledMySQLConnection:
    connection = _get_pool().get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SET SESSION time_zone = '+00:00'")
    except Exception:
        connection.close()
        raise
    return connection


def check_connection() -> None:
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute('SELECT 1')
            row = cursor.fetchone()
        if row != (1,):
            raise RuntimeError('MySQL connection check returned an unexpected result.')
    finally:
        connection.close()
