"""Payment validation and transactional repayment operations."""
if __package__:
    from . import database
    from .server_common import (
        RequestError,
        WRITE_LOCK,
        money_amount,
        positive_id,
        require_member,
    )
    from .server_groups import activity_sql
else:
    import database
    from server_common import (
        RequestError,
        WRITE_LOCK,
        money_amount,
        positive_id,
        require_member,
    )
    from server_groups import activity_sql


def create_payment(gid, data):
    if not isinstance(data, dict):
        raise RequestError('Expected a JSON object.')
    uid = positive_id(data.get('user_id'), 'Demo user')
    payee = positive_id(data.get('payee_id'), 'Recipient')
    amount = money_amount(data.get('amount'))
    if uid == payee:
        raise RequestError('Choose another member to repay.')
    with WRITE_LOCK:
        require_member(gid, uid)
        require_member(gid, payee)
        connection = database.get_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE')
            connection.start_transaction()
            try:
                with connection.cursor(dictionary=True) as cursor:
                    cursor.execute('SELECT group_id FROM `Groups` WHERE group_id=%s FOR UPDATE', (gid,))
                    cursor.fetchone()
                    cursor.execute(
                        f'''SELECT
                            COALESCE(SUM(CASE WHEN user_id=%s THEN amount ELSE 0 END),0) AS payer_balance,
                            COALESCE(SUM(CASE WHEN user_id=%s THEN amount ELSE 0 END),0) AS payee_balance
                            FROM ({activity_sql()}) activity''',
                        (uid, payee, gid, gid, gid, gid),
                    )
                    balances = cursor.fetchone()
                    if balances['payer_balance'] > -amount or balances['payee_balance'] < amount:
                        raise RequestError(
                            'Balances have changed or this amount is too high. Refresh and choose an amount within both balances.',
                            409,
                        )
                    cursor.execute(
                        '''INSERT INTO Payments(group_id,payer_id,payee_id,amount,status)
                           VALUES(%s,%s,%s,%s,'completed')''',
                        (gid, uid, payee, amount),
                    )
                    payment_id = cursor.lastrowid
                connection.commit()
            except Exception:
                connection.rollback()
                raise
        finally:
            connection.close()
    return {'id': payment_id}
