"""Group membership, group views, balances, reports, and creation."""
import json

if __package__:
    from . import database
    from .server_common import (
        INVITED_MARK,
        RequestError,
        WRITE_LOCK,
        month_range,
        positive_id,
    )
else:
    import database
    from server_common import (
        INVITED_MARK,
        RequestError,
        WRITE_LOCK,
        month_range,
        positive_id,
    )


def groups(uid):
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute('''SELECT g.group_id AS id,g.group_name AS name,g.group_type AS type,
                (SELECT COUNT(*) FROM GroupMembers all_m WHERE all_m.group_id=g.group_id) AS members
                FROM `Groups` g JOIN GroupMembers m USING(group_id)
                WHERE m.user_id=%s ORDER BY g.group_name,g.group_id''', (uid,))
            group_rows = cursor.fetchall()
    finally:
        connection.close()
    return {'groups': group_rows}


def group_details(gid, uid, month):
    start, end = month_range(month) if month != 'all' else (None, None)
    period = 'e.group_id=%s'
    period_params = [gid]
    if start:
        period += ' AND e.expense_date>=%s AND e.expense_date<%s'
        period_params.extend((start, end))
    budget_period = ' AND b.start_date<%s AND b.end_date>=%s' if start else ''
    budget_params = (end, start) if start else ()
    queries = [
        ('SELECT COUNT(*) AS member FROM GroupMembers WHERE group_id=%s AND user_id=%s', (gid, uid)),
        ('''SELECT u.user_id AS id,u.full_name AS name,m.role,
                u.password_hash LIKE %s AS invited,u.email
            FROM GroupMembers m JOIN Users u USING(user_id)
            WHERE m.group_id=%s ORDER BY u.full_name''', (f'{INVITED_MARK}%', gid)),
        (f'''SELECT e.expense_id AS id,e.description,e.total_amount AS amount,e.category_name AS category,
                DATE_FORMAT(e.expense_date,'%Y-%m-%d') AS date,u.full_name AS payer,e.payer_id,
                (SELECT COUNT(*) FROM ExpenseSplits s WHERE s.expense_id=e.expense_id) AS participants,
                COALESCE((SELECT SUM(s.amount_owed) FROM ExpenseSplits s
                    WHERE s.expense_id=e.expense_id AND s.user_id=%s),0) AS your_share
            FROM Expenses e LEFT JOIN Users u ON u.user_id=e.payer_id WHERE {period}
            ORDER BY e.expense_date DESC,e.expense_id DESC LIMIT 100''',
         (uid, *period_params)),
        (f'''SELECT COALESCE(SUM(e.total_amount),0) AS total,COUNT(*) AS count,
                COALESCE(SUM((SELECT SUM(s.amount_owed) FROM ExpenseSplits s
                    WHERE s.expense_id=e.expense_id AND s.user_id=%s)),0) AS your_share
            FROM Expenses e WHERE {period}''', (uid, *period_params)),
        (balances_sql(), (*([gid] * 4), gid)),
        (f'''SELECT b.category_name AS category,b.limit_amount AS `limit`,
                COALESCE(SUM(e.total_amount),0) AS spent,
                DATE_FORMAT(b.start_date,'%Y-%m-%d') AS start,
                DATE_FORMAT(b.end_date,'%Y-%m-%d') AS end
            FROM Budgets b LEFT JOIN Expenses e ON e.group_id=b.group_id AND e.category_name=b.category_name
            AND e.expense_date>=b.start_date AND e.expense_date<DATE_ADD(b.end_date,INTERVAL 1 DAY)
            WHERE b.group_id=%s{budget_period}
            GROUP BY b.budget_id,b.category_name,b.limit_amount,b.start_date,b.end_date ORDER BY b.category_name''',
         (gid, *budget_params)),
        ('''SELECT p.payment_id AS id,a.full_name AS payer,b.full_name AS payee,
                p.amount,p.status,DATE_FORMAT(p.created_at,'%Y-%m-%d') AS date
            FROM Payments p LEFT JOIN Users a ON a.user_id=p.payer_id LEFT JOIN Users b ON b.user_id=p.payee_id
            WHERE p.group_id=%s ORDER BY p.created_at DESC,p.payment_id DESC LIMIT 100''', (gid,)),
    ]
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            results = []
            for sql, params in queries:
                cursor.execute(sql, params)
                results.append(cursor.fetchall())
    finally:
        connection.close()
    member, members, expenses, summary, balances, budgets, payments = results
    if not member[0]['member']:
        raise RequestError('You are not a member of that group.', 403)
    for m in members:
        m['invited'] = bool(m['invited'])
        if not m['invited']:
            m.pop('email', None)  # only show emails for pending invitations
    return {'members': members, 'expenses': expenses, 'summary': summary[0], 'balances': balances,
            'budgets': budgets, 'payments': payments}


def activity_sql():
    return '''        SELECT payer_id user_id,total_amount amount FROM Expenses WHERE group_id=%s
        UNION ALL SELECT s.user_id,-s.amount_owed FROM ExpenseSplits s JOIN Expenses e USING(expense_id) WHERE e.group_id=%s
        UNION ALL SELECT payer_id,amount FROM Payments WHERE group_id=%s AND status='completed'
        UNION ALL SELECT payee_id,-amount FROM Payments WHERE group_id=%s AND status='completed'
'''


def balances_sql():
    return f'''WITH activity AS ({activity_sql()})
        SELECT u.user_id AS id,u.full_name AS name,COALESCE(SUM(a.amount),0) AS balance
        FROM GroupMembers m JOIN Users u USING(user_id) LEFT JOIN activity a ON a.user_id=u.user_id
        WHERE m.group_id=%s GROUP BY u.user_id,u.full_name ORDER BY u.full_name'''


def group_balances(gid):
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(balances_sql(), (*([gid] * 4), gid))
            rows = cursor.fetchall()
    finally:
        connection.close()
    return rows


def group_report(gid, uid):
    """Calls the sp_group_report stored procedure (see sql/advanced.sql)."""
    require_member(gid, uid)
    connection = database.get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute('CALL sp_group_report(%s)', (gid,))
            rows = [json.loads(row[0]) for row in cursor.fetchall()]
            while cursor.nextset():
                if cursor.with_rows:
                    rows.extend(json.loads(row[0]) for row in cursor.fetchall())
    finally:
        connection.close()
    return {'categories': [r for r in rows if r['kind'] == 'category'],
            'members': [r for r in rows if r['kind'] == 'member']}


def validate_group(data):
    if not isinstance(data, dict):
        raise RequestError('Expected a JSON object.')
    uid = positive_id(data.get('user_id'), 'Demo user')
    name = data.get('name')
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
        raise RequestError('Enter a group name between 1 and 100 characters.')
    kind = data.get('type')
    if kind not in ('friends', 'roommates', 'family', 'travel', 'project'):
        raise RequestError('Choose one of the available group types.')
    members = data.get('members', [])
    if not isinstance(members, list) or len(members) > 499:
        raise RequestError('Choose up to 499 other members.')
    members = [positive_id(person, 'Member') for person in members]
    if len(set(members)) != len(members):
        raise RequestError('Choose each member only once.')
    return uid, name.strip(), kind, sorted(set(members) | {uid})


def create_group(data):
    uid, name, kind, members = validate_group(data)
    with WRITE_LOCK:
        placeholders = ','.join(['%s'] * len(members))
        with database.transaction() as connection:
            with connection.cursor(dictionary=True) as cursor:
                cursor.execute(
                    f'SELECT COUNT(*) AS count FROM Users WHERE user_id IN ({placeholders})',
                    tuple(members),
                )
                if cursor.fetchone()['count'] != len(members):
                    raise RequestError('Choose existing demo users for every group member.')

                cursor.execute(
                    'INSERT INTO `Groups`(group_name,group_type,created_by_user_id) VALUES (%s,%s,%s)',
                    (name, kind, uid),
                )
                group_id = cursor.lastrowid
                cursor.executemany(
                    'INSERT INTO GroupMembers(group_id,user_id,role) VALUES (%s,%s,%s)',
                    [
                        (group_id, person, 'admin' if person == uid else 'member')
                        for person in members
                    ],
                )
    return {'id': group_id}
