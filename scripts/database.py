"""Pooled direct MySQL connections."""
import os
from contextlib import contextmanager
from threading import Lock
from typing import Optional

from mysql.connector.pooling import MySQLConnectionPool, PooledMySQLConnection

_pool: Optional[MySQLConnectionPool] = None
_pool_lock = Lock()


def _get_pool() -> MySQLConnectionPool:
    global _pool
    if _pool is None:
        with _pool_lock:
            if _pool is None:
                _pool = MySQLConnectionPool(
                    pool_name='divvy_mysql',
                    pool_size=5,
                    host=os.environ.get('MYSQL_HOST', '127.0.0.1'),
                    port=int(os.environ.get('MYSQL_PORT', os.environ.get('MYSQL_HOST_PORT', '3306'))),
                    database=os.environ['MYSQL_DATABASE'],
                    user=os.environ['MYSQL_USER'],
                    password=os.environ['MYSQL_PASSWORD'],
                    autocommit=True,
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
            if cursor.fetchone() != (1,):
                raise RuntimeError('MySQL connection check failed.')
    finally:
        connection.close()


@contextmanager
def transaction():
    connection = get_connection()
    try:
        connection.start_transaction()
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
