from datetime import date
from decimal import Decimal, InvalidOperation

from . import database
from .errors import RequestError


def positive_id(value, name='ID'):
    if isinstance(value, bool) or not str(value).isascii() or not str(value).isdigit() or not 0 < int(value) <= 2147483647:
        raise RequestError(f'{name} must be a positive integer.')
    return int(value)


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
