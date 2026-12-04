"""Shared configuration, database helpers, and request validation."""
import json
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
import subprocess
import threading

if __package__:
    from . import auth, database, receipts
else:
    import auth
    import database
    import receipts

WRITE_LOCK = threading.Lock()
DEMO_LOGIN = False
LOGIN_LIMITER = auth.RateLimiter()
COOKIE = 'divvy_session'
INVITED_MARK = '!invited'
CATEGORIES = receipts.CATEGORIES
DIVPAL_LIMITER = auth.RateLimiter(limit=40, window=300)
MAIL_LIMITER = auth.RateLimiter(limit=5, window=3600)
ANALYZE_LIMITER = auth.RateLimiter(limit=20, window=300)

class RequestError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


MYSQL_CONTAINER = 'divvy-synthetic-mysql'


USER_LIST_SQL = '''
SELECT
    u.user_id AS id,
    u.full_name AS name,
    COUNT(m.group_id) AS group_count,
    (SELECT COUNT(*) FROM Expenses e WHERE e.payer_id = u.user_id) AS expense_count
FROM Users u
LEFT JOIN GroupMembers m USING(user_id)
GROUP BY u.user_id, u.full_name
ORDER BY u.full_name, u.user_id;
'''


def _json_default(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    raise TypeError(f'Object of type {type(value).__name__} is not JSON serializable')


def positive_id(value, name='ID'):
    if isinstance(value, bool) or not str(value).isascii() or not str(value).isdigit() or not 0 < int(value) <= 2147483647:
        raise RequestError(f'{name} must be a positive integer.')
    return int(value)


def _run(sql):
    command = ('export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql --default-character-set=utf8mb4 '
               '--batch --raw --skip-column-names -u"$MYSQL_USER" -D"$MYSQL_DATABASE"')
    return subprocess.run(['docker', 'exec', '-i', MYSQL_CONTAINER, 'sh', '-c', command],
                          input="SET SESSION time_zone = '+00:00';\n" + sql,
                          capture_output=True, text=True, timeout=20, check=True).stdout


def mysql(sql):
    return [json.loads(line) for line in _run(sql).splitlines() if line.strip()]


def month_range(value):
    try:
        if len(value) != 7:
            raise ValueError()
        first = date.fromisoformat(value + '-01')
        last = date(first.year + (first.month == 12), first.month % 12 + 1, 1)
        return first.isoformat(), last.isoformat()
    except (ValueError, TypeError, OverflowError):
        raise RequestError('Choose a valid month in YYYY-MM format.')


def require_member(gid, uid):
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(
                'SELECT COUNT(*) AS member FROM GroupMembers WHERE group_id=%s AND user_id=%s',
                (gid, uid),
            )
            member = cursor.fetchone()['member']
    finally:
        connection.close()
    if not member:
        raise RequestError('You are not a member of that group.', 403)


def money_amount(value):
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or amount <= 0 or amount > Decimal('99999999.99') or amount != amount.quantize(Decimal('0.01')):
            raise InvalidOperation()
        return amount
    except (InvalidOperation, ValueError):
        raise RequestError('Enter a positive amount with no more than two decimal places.')
