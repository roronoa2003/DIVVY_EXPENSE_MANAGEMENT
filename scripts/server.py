#!/usr/bin/env python3
"""Local Divvy demo: static frontend and a small MySQL-backed JSON API."""
import argparse
import hmac
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import subprocess
import threading
from urllib.parse import parse_qs, urlparse

if __package__:
    from . import auth, budget_alerts, db, divpal, receipts, reminders
else:
    import auth
    import budget_alerts
    import db
    import divpal
    import receipts
    import reminders
from http.cookies import SimpleCookie

FRONTEND = db.ROOT / 'frontend'
WRITE_LOCK = threading.Lock()
DEMO_LOGIN = False  # enabled with --allow-demo-login; only for disabled sample accounts
LOGIN_LIMITER = auth.RateLimiter()
COOKIE = 'divvy_session'
INVITED_MARK = '!invited'  # password_hash of a user added by email who has not signed up yet
CATEGORIES = receipts.CATEGORIES  # 20 categories; stored in the existing VARCHAR(50) category_name columns
DIVPAL_LIMITER = auth.RateLimiter(limit=40, window=300)  # questions per user per 5 minutes (protects Cohere credits)
MAIL_LIMITER = auth.RateLimiter(limit=5, window=3600)  # test emails per user per hour
ANALYZE_LIMITER = auth.RateLimiter(limit=20, window=300)  # protects Cohere credits per user


class RequestError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def positive_id(value, name='ID'):
    if isinstance(value, bool) or not str(value).isascii() or not str(value).isdigit() or not 0 < int(value) <= 2147483647:
        raise RequestError(f'{name} must be a positive integer.')
    return int(value)


def sql_text(value):
    # Hex encoding makes quotes, backslashes, and Unicode safe regardless of SQL mode.
    return "CONVERT(X'" + value.encode('utf-8').hex() + "' USING utf8mb4)"


MYSQL_CONTAINER = 'divvy-synthetic-mysql'
BATCH_MARK = '__divvy_next__'


def _run(sql):
    # Plain `docker exec` into the running container is ~3x faster than `docker compose exec`.
    # Credentials stay inside the container's environment.
    command = ('export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql --default-character-set=utf8mb4 '
               '--batch --raw --skip-column-names -u"$MYSQL_USER" -D"$MYSQL_DATABASE"')
    return subprocess.run(['docker', 'exec', '-i', MYSQL_CONTAINER, 'sh', '-c', command],
                          input="SET SESSION time_zone = '+00:00';\n" + sql,
                          capture_output=True, text=True, timeout=20, check=True).stdout


def mysql(sql):
    return [json.loads(line) for line in _run(sql).splitlines() if line.strip()]


def mysql_many(queries):
    """Run several read queries in ONE round trip; returns one row list per query."""
    out = _run(f"\nSELECT '{BATCH_MARK}';\n".join(q.rstrip().rstrip(';') + ';' for q in queries))
    groups, current = [], []
    for line in out.splitlines():
        if line == BATCH_MARK:
            groups.append(current)
            current = []
        elif line.strip():
            current.append(json.loads(line))
    groups.append(current)
    return groups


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
    records = mysql(f'SELECT JSON_OBJECT("member",COUNT(*)) FROM GroupMembers WHERE group_id={gid} AND user_id={uid};')
    if not records[0]['member']:
        raise RequestError('You are not a member of that group.', 403)


def users():
    data = mysql('''SELECT JSON_OBJECT('id',u.user_id,'name',u.full_name,'group_count',COUNT(m.group_id),
        'expense_count',(SELECT COUNT(*) FROM Expenses e WHERE e.payer_id=u.user_id))
        FROM Users u LEFT JOIN GroupMembers m USING(user_id)
        GROUP BY u.user_id,u.full_name ORDER BY u.full_name,u.user_id;''')
    manifest = db.ROOT / 'generated/synthetic_seed.json'
    month = json.loads(manifest.read_text())['as_of'][:7] if manifest.exists() else date.today().strftime('%Y-%m')
    return {'users': data, 'default_month': month}


def groups(uid):
    return {'groups': mysql(f'''SELECT JSON_OBJECT('id',g.group_id,'name',g.group_name,'type',g.group_type,
        'members',(SELECT COUNT(*) FROM GroupMembers all_m WHERE all_m.group_id=g.group_id))
        FROM `Groups` g JOIN GroupMembers m USING(group_id)
        WHERE m.user_id={uid} ORDER BY g.group_name,g.group_id;''')}


def group_details(gid, uid, month):
    start, end = month_range(month) if month != 'all' else (None, None)
    period = f"e.group_id={gid}"
    if start:
        period += f" AND e.expense_date>='{start}' AND e.expense_date<'{end}'"
    budget_period = f" AND b.start_date<'{end}' AND b.end_date>='{start}'" if start else ''
    queries = [
        f'SELECT JSON_OBJECT("member",COUNT(*)) FROM GroupMembers WHERE group_id={gid} AND user_id={uid};',
        f'''SELECT JSON_OBJECT('id',u.user_id,'name',u.full_name,'role',m.role,
            'invited',u.password_hash LIKE '{INVITED_MARK}%','email',u.email)
            FROM GroupMembers m JOIN Users u USING(user_id) WHERE m.group_id={gid} ORDER BY u.full_name;''',
        f'''SELECT JSON_OBJECT('id',e.expense_id,'description',e.description,'amount',e.total_amount,
            'category',e.category_name,'date',DATE_FORMAT(e.expense_date,'%Y-%m-%d'),'payer',u.full_name,
            'payer_id',e.payer_id,'participants',(SELECT COUNT(*) FROM ExpenseSplits s WHERE s.expense_id=e.expense_id),
            'your_share',COALESCE((SELECT SUM(s.amount_owed) FROM ExpenseSplits s WHERE s.expense_id=e.expense_id AND s.user_id={uid}),0))
            FROM Expenses e LEFT JOIN Users u ON u.user_id=e.payer_id WHERE {period}
            ORDER BY e.expense_date DESC,e.expense_id DESC LIMIT 100;''',
        f'''SELECT JSON_OBJECT('total',COALESCE(SUM(e.total_amount),0),'count',COUNT(*),
            'your_share',COALESCE(SUM((SELECT SUM(s.amount_owed) FROM ExpenseSplits s WHERE s.expense_id=e.expense_id AND s.user_id={uid})),0))
            FROM Expenses e WHERE {period};''',
        balances_sql(gid),
        f'''SELECT JSON_OBJECT('category',b.category_name,'limit',b.limit_amount,
            'spent',COALESCE(SUM(e.total_amount),0),'start',b.start_date,'end',b.end_date)
            FROM Budgets b LEFT JOIN Expenses e ON e.group_id=b.group_id AND e.category_name=b.category_name
            AND e.expense_date>=b.start_date AND e.expense_date<DATE_ADD(b.end_date,INTERVAL 1 DAY)
            WHERE b.group_id={gid}{budget_period}
            GROUP BY b.budget_id,b.category_name,b.limit_amount,b.start_date,b.end_date ORDER BY b.category_name;''',
        f'''SELECT JSON_OBJECT('id',p.payment_id,'payer',a.full_name,'payee',b.full_name,
            'amount',p.amount,'status',p.status,'date',DATE_FORMAT(p.created_at,'%Y-%m-%d'))
            FROM Payments p LEFT JOIN Users a ON a.user_id=p.payer_id LEFT JOIN Users b ON b.user_id=p.payee_id
            WHERE p.group_id={gid} ORDER BY p.created_at DESC,p.payment_id DESC LIMIT 100;''',
    ]
    member, members, expenses, summary, balances, budgets, payments = mysql_many(queries)
    # All reads ran in one round trip; nothing is returned unless the caller is a member.
    if not member or not member[0]['member']:
        raise RequestError('You are not a member of that group.', 403)
    for m in members:
        m['invited'] = bool(m['invited'])
        if not m['invited']:
            m.pop('email', None)  # only show emails for pending invitations
    return {'members': members, 'expenses': expenses, 'summary': summary[0], 'balances': balances,
            'budgets': budgets, 'payments': payments}


def activity_sql(gid):
    return f'''        SELECT payer_id user_id,total_amount amount FROM Expenses WHERE group_id={gid}
        UNION ALL SELECT s.user_id,-s.amount_owed FROM ExpenseSplits s JOIN Expenses e USING(expense_id) WHERE e.group_id={gid}
        UNION ALL SELECT payer_id,amount FROM Payments WHERE group_id={gid} AND status='completed'
        UNION ALL SELECT payee_id,-amount FROM Payments WHERE group_id={gid} AND status='completed'
'''


def balances_sql(gid):
    return f'''WITH activity AS ({activity_sql(gid)})
        SELECT JSON_OBJECT('id',u.user_id,'name',u.full_name,'balance',COALESCE(SUM(a.amount),0))
        FROM GroupMembers m JOIN Users u USING(user_id) LEFT JOIN activity a ON a.user_id=u.user_id
        WHERE m.group_id={gid} GROUP BY u.user_id,u.full_name ORDER BY u.full_name;'''


def group_balances(gid):
    return mysql(balances_sql(gid))


def money_amount(value):
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or amount <= 0 or amount > Decimal('99999999.99') or amount != amount.quantize(Decimal('0.01')):
            raise InvalidOperation()
        return amount
    except (InvalidOperation, ValueError):
        raise RequestError('Enter a positive amount with no more than two decimal places.')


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
        # Both write routes lock the group before reading or changing its balances.
        # SERIALIZABLE: the balance check and the insert must see the same data, with no new rows slipping in.
        result = mysql(f'''SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
            START TRANSACTION;
            SELECT group_id INTO @locked_group FROM `Groups` WHERE group_id={gid} FOR UPDATE;
            SELECT COALESCE(SUM(CASE WHEN user_id={uid} THEN amount ELSE 0 END),0),
                   COALESCE(SUM(CASE WHEN user_id={payee} THEN amount ELSE 0 END),0)
            INTO @payer_balance,@payee_balance FROM ({activity_sql(gid)}) activity;
            INSERT INTO Payments(group_id,payer_id,payee_id,amount,status)
            SELECT {gid},{uid},{payee},{amount:.2f},'completed'
            WHERE @payer_balance <= -{amount:.2f} AND @payee_balance >= {amount:.2f};
            SET @inserted=ROW_COUNT();
            SET @payment_id=LAST_INSERT_ID();
            COMMIT;
            SELECT JSON_OBJECT('id',@payment_id,'inserted',@inserted);''')[0]
    if not result['inserted']:
        raise RequestError('Balances have changed or this amount is too high. Refresh and choose an amount within both balances.', 409)
    return {'id': result['id']}



def validate_expense(data):
    if not isinstance(data, dict):
        raise RequestError('Expected a JSON object.')
    uid = positive_id(data.get('user_id'), 'Demo user')
    description = data.get('description')
    if not isinstance(description, str) or not 1 <= len(description.strip()) <= 255:
        raise RequestError('Enter a description between 1 and 255 characters.')
    amount = money_amount(data.get('amount'))
    category = data.get('category')
    if category not in CATEGORIES:
        raise RequestError('Choose one of the available categories.')
    try:
        day = date.fromisoformat(data.get('date', ''))
    except (ValueError, TypeError):
        raise RequestError('Choose a valid expense date.')
    if not date(1970, 1, 2) <= day <= date(2038, 1, 18):
        raise RequestError('Choose a date supported by the database (1970-2038).')
    participants = data.get('participants')
    if not isinstance(participants, list) or not 1 <= len(participants) <= 500:
        raise RequestError('Choose at least one person to split this expense with.')
    participants = [positive_id(p, 'Participant') for p in participants]
    if len(set(participants)) != len(participants):
        raise RequestError('Each participant can be selected only once.')
    cents = int(amount * 100)
    if cents < len(participants):
        raise RequestError('The amount must cover at least one cent per participant.')
    base, extra = divmod(cents, len(participants))
    shares = [(person, Decimal(base + (i < extra)) / 100) for i, person in enumerate(sorted(participants))]
    return uid, description.strip(), amount, category, day.isoformat(), shares


def after_expense_saved(gid):
    """Warn group members the moment a budget crosses 50% / 80% / 100% (background thread, never raises)."""
    budget_alerts.notify_async(mysql, gid)


def create_expense(gid, data):
    uid, description, amount, category, day, shares = validate_expense(data)
    with WRITE_LOCK:
        require_member(gid, uid)
        members = mysql(f"SELECT JSON_OBJECT('id',user_id,'joined',DATE_FORMAT(joined_at,'%Y-%m-%d')) FROM GroupMembers WHERE group_id={gid};")
        joined = {m['id']: m['joined'] for m in members}
        if any(person not in joined for person, _ in shares):
            raise RequestError('All participants must belong to this group.')
        if any(day < joined[person] for person in {uid} | {p for p, _ in shares}):
            raise RequestError('The expense date must be on or after everyone joined the group.')
        split_sql = ','.join(f'(@expense_id,{person},{share:.2f})' for person, share in shares)
        result = mysql(f'''START TRANSACTION;
            SELECT group_id INTO @locked_group FROM `Groups` WHERE group_id={gid} FOR UPDATE;
            INSERT INTO Expenses(group_id,payer_id,description,total_amount,category_name,expense_date)
            VALUES({gid},{uid},{sql_text(description)},{amount:.2f},{sql_text(category)},{sql_text(day + ' 23:59:59')});
            SET @expense_id=LAST_INSERT_ID();
            INSERT INTO ExpenseSplits(expense_id,user_id,amount_owed) VALUES {split_sql};
            COMMIT;
            SELECT JSON_OBJECT('id',@expense_id);''')
    after_expense_saved(gid)
    return result[0]


def expense_json(where):
    return f"""SELECT JSON_OBJECT('id',e.expense_id,'description',e.description,'amount',e.total_amount,
        'category',e.category_name,'date',DATE_FORMAT(e.expense_date,'%Y-%m-%d'),'payer',u.full_name,
        'payer_id',e.payer_id,'participants',(SELECT COUNT(*) FROM ExpenseSplits s WHERE s.expense_id=e.expense_id),
        'your_share',0)
        FROM Expenses e LEFT JOIN Users u ON u.user_id=e.payer_id WHERE {where}"""


def search_expenses(gid, uid, term):
    """Keyword search done in SQL: description, category, who paid, or an item on a scanned receipt."""
    require_member(gid, uid)
    term = (term or '').strip()[:60]
    if not term:
        return []
    like = term.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
    pattern = sql_text(f'%{like}%')
    rows = mysql(expense_json(f"""e.group_id={gid} AND (e.description LIKE {pattern} OR e.category_name LIKE {pattern}
        OR u.full_name LIKE {pattern}
        OR EXISTS (SELECT 1 FROM Receipts r JOIN ReceiptItems i ON i.receipt_id=r.receipt_id
                   WHERE r.expense_id=e.expense_id AND i.item_name LIKE {pattern}))
        ORDER BY e.expense_date DESC,e.expense_id DESC LIMIT 100;"""))
    shares = {r['expense_id']: r['share'] for r in mysql(
        f"""SELECT JSON_OBJECT('expense_id',s.expense_id,'share',s.amount_owed) FROM ExpenseSplits s
            JOIN Expenses e ON e.expense_id=s.expense_id WHERE e.group_id={gid} AND s.user_id={uid};""")}
    for r in rows:
        r['your_share'] = shares.get(r['id'], 0)
    return rows


def group_report(gid, uid):
    """Calls the sp_group_report stored procedure (see sql/advanced.sql)."""
    require_member(gid, uid)
    rows = mysql(f'CALL sp_group_report({gid});')
    return {'categories': [r for r in rows if r['kind'] == 'category'],
            'members': [r for r in rows if r['kind'] == 'member']}


def own_expense(gid, eid, uid):
    """Only the person who paid can change or remove an expense."""
    require_member(gid, uid)
    found = mysql(f"""SELECT JSON_OBJECT('payer',payer_id,'amount',total_amount,
        'has_receipt',EXISTS(SELECT 1 FROM Receipts r WHERE r.expense_id=e.expense_id))
        FROM Expenses e WHERE expense_id={eid} AND group_id={gid};""")
    if not found:
        raise RequestError('That expense no longer exists.', 404)
    if found[0]['payer'] != uid:
        raise RequestError('Only the person who paid can change this expense.', 403)
    return found[0]


def update_expense(gid, eid, uid, data):
    description = data.get('description')
    if not isinstance(description, str) or not 1 <= len(description.strip()) <= 255:
        raise RequestError('Enter a description between 1 and 255 characters.')
    if data.get('category') not in CATEGORIES:
        raise RequestError('Choose one of the available categories.')
    amount = money_amount(data.get('amount'))
    with WRITE_LOCK:
        current = own_expense(gid, eid, uid)
        people = sorted(r['uid'] for r in mysql(f"SELECT JSON_OBJECT('uid',user_id) FROM ExpenseSplits WHERE expense_id={eid};"))
        resplit = ''
        if amount != Decimal(str(current['amount'])):
            if current['has_receipt']:
                raise RequestError('The amount of a scanned bill cannot be changed. Delete it and add it again.')
            cents = int(amount * 100)
            if not people or cents < len(people):
                raise RequestError('The amount must cover at least one cent per person.')
            base, extra = divmod(cents, len(people))
            rows = ','.join(f'({eid},{p},{Decimal(base + (i < extra)) / 100:.2f})' for i, p in enumerate(people))
            resplit = f'DELETE FROM ExpenseSplits WHERE expense_id={eid}; INSERT INTO ExpenseSplits(expense_id,user_id,amount_owed) VALUES {rows};'
        mysql(f"""START TRANSACTION;
            SELECT group_id INTO @locked_group FROM `Groups` WHERE group_id={gid} FOR UPDATE;
            UPDATE Expenses SET description={sql_text(description.strip())},category_name={sql_text(data['category'])},
                total_amount={amount:.2f} WHERE expense_id={eid};
            {resplit}
            COMMIT;""")
    after_expense_saved(gid)
    return {'id': eid}


def delete_expense(gid, eid, uid):
    with WRITE_LOCK:
        own_expense(gid, eid, uid)
        # The splits go by the foreign key cascade, a scanned receipt by trg_expenses_before_delete.
        mysql(f"""START TRANSACTION;
            SELECT group_id INTO @locked_group FROM `Groups` WHERE group_id={gid} FOR UPDATE;
            DELETE FROM Expenses WHERE expense_id={eid};
            COMMIT;""")
    return {'deleted': eid}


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
        ids = ','.join(str(person) for person in members)
        existing = mysql(f"SELECT JSON_OBJECT('count',COUNT(*)) FROM Users WHERE user_id IN ({ids});")[0]['count']
        if existing != len(members):
            raise RequestError('Choose existing demo users for every group member.')
        rows = ','.join(f"(@group_id,{person},'{ 'admin' if person == uid else 'member' }')" for person in members)
        result = mysql(f"""START TRANSACTION;
            INSERT INTO `Groups`(group_name,group_type,created_by_user_id)
            VALUES({sql_text(name)},{sql_text(kind)},{uid});
            SET @group_id=LAST_INSERT_ID();
            INSERT INTO GroupMembers(group_id,user_id,role) VALUES {rows};
            COMMIT;
            SELECT JSON_OBJECT('id',@group_id);""")
    return result[0]


# ---------------------------------------------------------------------- accounts

def account(uid):
    rows = mysql(f"SELECT JSON_OBJECT('id',user_id,'name',full_name,'email',email,"
                 f"'sample',password_hash LIKE '!disabled%') FROM Users WHERE user_id={uid};")
    return rows[0] if rows else None


def me(uid):
    user = account(uid)
    if not user:
        raise RequestError('Please sign in.', 401)
    user['sample'] = bool(user['sample'])
    return {'user': user}


def credentials(data, signup=False):
    if not isinstance(data, dict):
        raise RequestError('Expected a JSON object.')
    email = auth.normalize_email(data.get('email'))
    if not email:
        raise RequestError('Enter a valid email address.')
    password = data.get('password')
    if not isinstance(password, str) or not password:
        raise RequestError('Enter your password.')
    if signup and not 8 <= len(password) <= 128:
        raise RequestError('Use a password between 8 and 128 characters.')
    return email, password


def signup(data):
    email, password = credentials(data, signup=True)
    name = data.get('name')
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
        raise RequestError('Enter your name (up to 100 characters).')
    with WRITE_LOCK:
        rows = mysql(f"SELECT JSON_OBJECT('id',user_id,'hash',password_hash) FROM Users WHERE email={sql_text(email)};")
        if rows and rows[0]['hash'].startswith(INVITED_MARK):
            # Someone added this email to a group before it had an account: claim that row,
            # so the new user lands in those groups immediately.
            uid = rows[0]['id']
            mysql(f"""UPDATE Users SET password_hash={sql_text(auth.hash_password(password))},
                full_name={sql_text(name.strip())} WHERE user_id={uid} AND password_hash LIKE '{INVITED_MARK}%';""")
            return uid
        if rows:
            raise RequestError('An account with this email already exists. Sign in instead.', 409)
        return mysql(f"""INSERT INTO Users(email,password_hash,full_name)
            VALUES({sql_text(email)},{sql_text(auth.hash_password(password))},{sql_text(name.strip())});
            SELECT JSON_OBJECT('id',LAST_INSERT_ID());""")[0]['id']


def login(data):
    email, password = credentials(data)
    if LOGIN_LIMITER.blocked(email):
        raise RequestError('Too many attempts. Wait a few minutes and try again.', 429)
    rows = mysql(f"SELECT JSON_OBJECT('id',user_id,'hash',password_hash) FROM Users WHERE email={sql_text(email)};")
    # Hash even when the email is unknown so response time does not reveal which emails exist.
    if not auth.verify_password(password, rows[0]['hash'] if rows else auth.hash_password('timing-equaliser')):
        LOGIN_LIMITER.hit(email)
        raise RequestError('Email or password is incorrect.', 401)
    LOGIN_LIMITER.reset(email)
    return rows[0]['id']


SAMPLE_USERS_SQL = """SELECT JSON_OBJECT('id',u.user_id,'name',u.full_name,'group_count',COUNT(m.group_id))
    FROM Users u LEFT JOIN GroupMembers m USING(user_id) WHERE u.password_hash LIKE '!disabled%'
    GROUP BY u.user_id,u.full_name HAVING COUNT(m.group_id)>0 ORDER BY u.full_name;"""


def demo_users():
    if not DEMO_LOGIN:
        raise RequestError('Sample accounts are disabled on this server.', 404)
    return {'users': mysql(SAMPLE_USERS_SQL)}


def demo_login(data):
    if not DEMO_LOGIN:
        raise RequestError('Sample accounts are disabled on this server.', 404)
    uid = positive_id((data or {}).get('user_id'), 'Sample account')
    ok = mysql(f"SELECT JSON_OBJECT('n',COUNT(*)) FROM Users WHERE user_id={uid} AND password_hash LIKE '!disabled%';")[0]['n']
    if not ok:
        raise RequestError('Only sample accounts can be opened without a password.', 403)
    return uid


# ---------------------------------------------------------------------- adding people by email
# Uses only the existing Users and GroupMembers tables. An email without an account becomes a Users row
# whose password_hash is INVITED_MARK (it can never sign in); signing up with that email claims the row.

def clean_emails(emails):
    if not isinstance(emails, list) or len(emails) > 20:
        raise RequestError('Add up to 20 email addresses at a time.')
    clean = []
    for value in emails:
        email = auth.normalize_email(value)
        if not email:
            raise RequestError(f'"{str(value)[:60]}" is not a valid email address.')
        if email not in clean:
            clean.append(email)
    return clean


def invite_emails(gid, uid, emails):
    clean = clean_emails(emails)
    if not clean:
        raise RequestError('Enter at least one email address.')
    require_member(gid, uid)
    results = []
    with WRITE_LOCK:
        for email in clean:
            rows = mysql(f"""SELECT JSON_OBJECT('id',u.user_id,'name',u.full_name,
                'invited',u.password_hash LIKE '{INVITED_MARK}%',
                'member',EXISTS(SELECT 1 FROM GroupMembers m WHERE m.group_id={gid} AND m.user_id=u.user_id))
                FROM Users u WHERE u.email={sql_text(email)};""")
            if rows and rows[0]['member']:
                result = {'email': email, 'name': rows[0]['name'], 'status': 'already_member'}
            elif rows:
                mysql(f"INSERT INTO GroupMembers(group_id,user_id,role) VALUES({gid},{rows[0]['id']},'member');")
                result = {'email': email, 'name': rows[0]['name'], 'status': 'added'}
            else:
                name = auth.display_name(email)
                mysql(f"""START TRANSACTION;
                    INSERT INTO Users(email,password_hash,full_name)
                    VALUES({sql_text(email)},'{INVITED_MARK}',{sql_text(name)});
                    INSERT INTO GroupMembers(group_id,user_id,role) VALUES({gid},LAST_INSERT_ID(),'member');
                    COMMIT;""")
                result = {'email': email, 'name': name, 'status': 'invited'}
            pending = not rows or rows[0]['invited']
            result['pending_signup'] = bool(pending)
            if pending:
                result['token'] = auth.make_invite(email, gid)
            results.append(result)
    return {'results': results}


def remove_pending_member(gid, member_id, uid):
    """Withdraw an email invitation: only for people who never signed up and have no activity in the group."""
    require_member(gid, uid)
    with WRITE_LOCK:
        changed = mysql(f"""DELETE m FROM GroupMembers m JOIN Users u USING(user_id)
            WHERE m.group_id={gid} AND m.user_id={member_id} AND u.password_hash LIKE '{INVITED_MARK}%'
            AND NOT EXISTS (SELECT 1 FROM ExpenseSplits s JOIN Expenses e USING(expense_id)
                            WHERE e.group_id={gid} AND s.user_id={member_id})
            AND NOT EXISTS (SELECT 1 FROM Payments p WHERE p.group_id={gid} AND {member_id} IN (p.payer_id,p.payee_id));
            SELECT JSON_OBJECT('n',ROW_COUNT());""")[0]['n']
    if not changed:
        raise RequestError('Only pending invitations without any expenses can be withdrawn.', 409)
    return {'ok': True}


def invite_link(gid, member_id, uid):
    require_member(gid, uid)
    rows = mysql(f"""SELECT JSON_OBJECT('email',u.email) FROM GroupMembers m JOIN Users u USING(user_id)
        WHERE m.group_id={gid} AND m.user_id={member_id} AND u.password_hash LIKE '{INVITED_MARK}%';""")
    if not rows:
        raise RequestError('That person has already joined.', 404)
    return {'token': auth.make_invite(rows[0]['email'], gid)}


def invite_preview(token):
    data = auth.read_invite(token) if isinstance(token, str) and len(token) < 600 else None
    if not data:
        raise RequestError('This invitation link is not valid or has expired.', 404)
    gid = positive_id(data['gid'], 'Group')
    rows = mysql(f"""SELECT JSON_OBJECT('group_name',g.group_name,'group_type',g.group_type,
        'members',(SELECT COUNT(*) FROM GroupMembers m WHERE m.group_id=g.group_id),
        'pending_signup',EXISTS(SELECT 1 FROM Users u JOIN GroupMembers m USING(user_id)
            WHERE m.group_id=g.group_id AND u.email={sql_text(data['email'])} AND u.password_hash LIKE '{INVITED_MARK}%'))
        FROM `Groups` g WHERE g.group_id={gid};""")
    if not rows:
        raise RequestError('This group no longer exists.', 404)
    return {'email': data['email'], **rows[0], 'pending_signup': bool(rows[0]['pending_signup'])}


def create_group_with_invites(uid, data):
    if not isinstance(data, dict):
        raise RequestError('Expected a JSON object.')
    emails = clean_emails(data.get('emails', []))
    result = create_group({'user_id': uid, 'name': data.get('name'), 'type': data.get('type'), 'members': []})
    added = invite_emails(result['id'], uid, emails)['results'] if emails else []
    return {'id': result['id'], 'invites': added}

# ---------------------------------------------------------------------- scanned bills & custom splits

def _text(value, name, lo, hi):
    if not isinstance(value, str) or not lo <= len(value.strip()) <= hi:
        raise RequestError(f'{name} must be between {lo} and {hi} characters.')
    return value.strip()


def validate_detailed_expense(data, uid):
    """Expense with an explicit payer, custom splits and/or an itemised receipt. Amounts must add up exactly."""
    if not isinstance(data, dict):
        raise RequestError('Expected a JSON object.')
    description = _text(data.get('description'), 'Description', 1, 255)
    amount = money_amount(data.get('amount'))
    category = data.get('category')
    if category not in CATEGORIES:
        raise RequestError('Choose one of the available categories.')
    try:
        day = date.fromisoformat(data.get('date', ''))
    except (ValueError, TypeError):
        raise RequestError('Choose a valid expense date.')
    if not date(1970, 1, 2) <= day <= date.today():
        raise RequestError('The expense date cannot be in the future.')
    payer = positive_id(data.get('payer_id', uid), 'Payer')
    receipt = data.get('receipt')
    items = []
    if receipt is not None:
        if not isinstance(receipt, dict):
            raise RequestError('Invalid receipt.')
        merchant = str(receipt.get('merchant') or '').strip()[:100]
        ocr_text = receipt.get('ocr_text') or ''
        if not isinstance(ocr_text, str) or len(ocr_text) > 60000:
            raise RequestError('Receipt text is too long.')
        raw_items = receipt.get('items')
        if not isinstance(raw_items, list) or not 1 <= len(raw_items) <= 60:
            raise RequestError('A receipt needs between 1 and 60 items.')
        for raw in raw_items:
            if not isinstance(raw, dict):
                raise RequestError('Invalid receipt item.')
            name = _text(raw.get('name'), 'Item name', 1, 100)
            qty = raw.get('quantity', 1)
            if isinstance(qty, bool) or not isinstance(qty, int) or not 1 <= qty <= 1000:
                raise RequestError(f'Quantity for "{name}" must be a whole number from 1 to 1000.')
            price = money_amount(raw.get('unit_price'))
            item_category = raw.get('category') or category
            if item_category not in CATEGORIES:
                raise RequestError(f'Choose a valid category for "{name}".')
            assignments = raw.get('assignments')
            if not isinstance(assignments, list) or not 1 <= len(assignments) <= 500:
                raise RequestError(f'Choose who shares "{name}".')
            seen, alloc = set(), []
            for a in assignments:
                person = positive_id((a or {}).get('user_id'), 'Participant')
                if person in seen:
                    raise RequestError(f'Each person can appear once on "{name}".')
                seen.add(person)
                alloc.append((person, money_amount(a.get('amount'))))
            if sum(x for _, x in alloc) != qty * price:
                raise RequestError(f'The shares for "{name}" must add up to {qty * price:.2f}.')
            items.append({'name': name, 'qty': qty, 'price': price, 'category': item_category, 'alloc': alloc})
        if sum(i['qty'] * i['price'] for i in items) != amount:
            raise RequestError('Receipt items must add up to the expense amount.')
        shares = {}
        for i in items:
            for person, x in i['alloc']:
                shares[person] = shares.get(person, Decimal('0')) + x
        splits = sorted(shares.items())
        receipt = {'merchant': merchant, 'ocr_text': ocr_text, 'hash': receipts.layout_hash(ocr_text)}
    else:
        raw_splits = data.get('splits')
        if not isinstance(raw_splits, list) or not 1 <= len(raw_splits) <= 500:
            raise RequestError('Choose at least one person to split this expense with.')
        seen, splits = set(), []
        for sp in raw_splits:
            person = positive_id((sp or {}).get('user_id'), 'Participant')
            if person in seen:
                raise RequestError('Each participant can be selected only once.')
            seen.add(person)
            splits.append((person, money_amount(sp.get('amount'))))
        if sum(x for _, x in splits) != amount:
            raise RequestError(f'The shares must add up to {amount:.2f}.')
        splits.sort()
    return {'description': description, 'amount': amount, 'category': category, 'day': day.isoformat(),
            'payer': payer, 'splits': splits, 'receipt': receipt, 'items': items}


def create_detailed_expense(gid, uid, data):
    e = validate_detailed_expense(data, uid)
    with WRITE_LOCK:
        require_member(gid, uid)
        members = mysql(f"SELECT JSON_OBJECT('id',user_id,'joined',DATE_FORMAT(joined_at,'%Y-%m-%d')) FROM GroupMembers WHERE group_id={gid};")
        joined = {m['id']: m['joined'] for m in members}
        people = {e['payer']} | {p for p, _ in e['splits']}
        if any(p not in joined for p in people):
            raise RequestError('The payer and everyone sharing must belong to this group.')
        if any(e['day'] < joined[p] for p in people):
            raise RequestError('The expense date must be on or after everyone joined the group.')
        # A bill dated today is stamped "now" so receipt processing (parsed_at) is never before the purchase.
        when = f"LEAST({sql_text(e['day'] + ' 23:59:59')}, CURRENT_TIMESTAMP)"
        split_sql = ','.join(f'(@expense_id,{p},{x:.2f})' for p, x in e['splits'])
        sql = [f"""START TRANSACTION;
            SELECT group_id INTO @locked_group FROM `Groups` WHERE group_id={gid} FOR UPDATE;
            SET @receipt_id=NULL;
            INSERT INTO Expenses(group_id,payer_id,description,total_amount,category_name,expense_date)
            VALUES({gid},{e['payer']},{sql_text(e['description'])},{e['amount']:.2f},{sql_text(e['category'])},{when});
            SET @expense_id=LAST_INSERT_ID();
            INSERT INTO ExpenseSplits(expense_id,user_id,amount_owed) VALUES {split_sql};"""]
        if e['receipt']:
            r = e['receipt']
            sql.append(f"""INSERT INTO Receipts(expense_id,merchant_name,image_url,layout_hash,ocr_raw_text,parsed_at)
            VALUES(@expense_id,{sql_text(r['merchant']) if r['merchant'] else 'NULL'},NULL,'{r['hash']}',
                   {sql_text(r['ocr_text']) if r['ocr_text'] else 'NULL'},CURRENT_TIMESTAMP);
            SET @receipt_id=LAST_INSERT_ID();""")
            for item in e['items']:
                alloc = ','.join(f'(@item_id,{p},{x:.2f})' for p, x in item['alloc'])
                sql.append(f"""INSERT INTO ReceiptItems(receipt_id,item_name,quantity,unit_price,category_name)
                VALUES(@receipt_id,{sql_text(item['name'])},{item['qty']},{item['price']:.2f},{sql_text(item['category'])});
                SET @item_id=LAST_INSERT_ID();
                INSERT INTO ItemAssignments(item_id,user_id,amount_assigned) VALUES {alloc};""")
        sql.append("COMMIT;\nSELECT JSON_OBJECT('id',@expense_id,'receipt_id',@receipt_id);")
        saved = mysql('\n'.join(sql))[0]
    after_expense_saved(gid)
    return saved


def analyze_receipt(gid, uid, data):
    if not isinstance(data, dict):
        raise RequestError('Expected a JSON object.')
    text = data.get('text')
    if not isinstance(text, str) or len(text.strip()) < 3:
        raise RequestError('No text was read from the bill. Try a clearer photo or type the amount manually.')
    if len(text) > 20000:
        raise RequestError('The extracted text is too long for one bill.')
    hints = data.get('hints') or ''
    if not isinstance(hints, str) or len(hints) > 500:
        raise RequestError('Hints must be under 500 characters.')
    payer = positive_id(data.get('payer_id', uid), 'Payer')
    participant_ids = data.get('participants')
    if not isinstance(participant_ids, list) or not 1 <= len(participant_ids) <= 50:
        raise RequestError('Choose who shares this bill.')
    participant_ids = sorted({positive_id(p, 'Participant') for p in participant_ids})
    require_member(gid, uid)
    members = {m['id']: m for m in mysql(f"""SELECT JSON_OBJECT('id',u.user_id,'name',u.full_name)
        FROM GroupMembers m JOIN Users u USING(user_id) WHERE m.group_id={gid};""")}
    if payer not in members or any(p not in members for p in participant_ids):
        raise RequestError('The payer and everyone sharing must belong to this group.')
    key = receipts.api_key()
    if not key:
        raise RequestError('Automatic categorisation is not configured on this server (missing COHERE_API_KEY).', 503)
    if ANALYZE_LIMITER.blocked(uid):
        raise RequestError('Too many receipts analysed in a short time. Try again in a few minutes.', 429)
    ANALYZE_LIMITER.hit(uid)
    people = [members[p] for p in participant_ids]
    try:
        ai, model = receipts.call_cohere(receipts.build_messages(text, members[payer], people, hints),
                                         receipts.response_schema(participant_ids), key)
        result = receipts.reconcile(ai, people)
    except receipts.ReceiptError as error:
        raise RequestError(str(error), error.status)
    duplicate = mysql(f"""SELECT JSON_OBJECT('expense_id',e.expense_id,'description',e.description,
        'date',DATE_FORMAT(e.expense_date,'%Y-%m-%d'),'amount',e.total_amount)
        FROM Receipts r JOIN Expenses e USING(expense_id)
        WHERE e.group_id={gid} AND r.layout_hash='{receipts.layout_hash(text)}' LIMIT 1;""")
    return {**result, 'payer_id': payer, 'model': model, 'duplicate_of': duplicate[0] if duplicate else None,
            'categories': list(CATEGORIES)}


# ---------------------------------------------------------------------- reminders

def reminder_call(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except reminders.ReminderError as error:
        raise RequestError(str(error), error.status)


def reminders_route(method, segments, uid, data):
    """segments = path after /api/reminders."""
    if method == 'GET':
        if not segments:
            return reminder_call(reminders.overview, mysql, uid)
        if segments == ['notes']:
            return reminder_call(reminders.notes_only, mysql, uid)
        if segments == ['digest-preview']:
            digest = reminder_call(reminders.build_digest, mysql, uid)
            return {k: digest[k] for k in ('to', 'subject', 'text', 'html', 'total', 'groups_owing')}
    else:
        if len(segments) == 2 and segments[0] == 'groups':
            gid = positive_id(segments[1], 'Group')
            require_member(gid, uid)
            return {'note': reminder_call(reminders.save_note, uid, gid, data)}
        if segments == ['digest']:
            return {'digest': reminder_call(reminders.save_digest, uid, data)}
        if segments == ['digest-send']:
            if MAIL_LIMITER.blocked(uid):
                raise RequestError('Too many test emails. Try again later.', 429)
            digest = reminder_call(reminders.build_digest, mysql, uid)
            MAIL_LIMITER.hit(uid)
            reminder_call(reminders.send_message, digest)
            return {'sent_to': digest['to'], 'subject': digest['subject']}
    raise RequestError('Endpoint not found.', 404)


# ---------------------------------------------------------------------- DIVPAL (read-only assistant)

def divpal_chat(uid, data):
    """Answer one question about the signed-in user's own spending. Reads only; never writes."""
    if not isinstance(data, dict):
        raise RequestError('Expected a JSON object.')
    question = data.get('message')
    if not isinstance(question, str) or not question.strip():
        raise RequestError('Ask me something about your spending.')
    if len(question) > divpal.MAX_QUESTION:
        raise RequestError(f'Please keep questions under {divpal.MAX_QUESTION} characters.')
    history = []
    for turn in (data.get('history') or [])[-divpal.HISTORY_TURNS * 2:]:
        if isinstance(turn, dict) and turn.get('role') in ('user', 'assistant') and isinstance(turn.get('text'), str):
            history.append({'role': turn['role'], 'text': turn['text'][:500]})
    if DIVPAL_LIMITER.blocked(uid):
        raise RequestError('You are asking very quickly. Give me a minute and try again.', 429)
    DIVPAL_LIMITER.hit(uid)
    try:
        return divpal.chat(mysql, uid, question, history)
    except reminders.ReminderError as error:
        raise RequestError(str(error), error.status)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        # No request bodies or database connection settings in logs.
        pass

    def send_json(self, status, data, cookie=None):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        if cookie is not None:
            self.send_header('Set-Cookie', cookie)
        self.end_headers()
        self.wfile.write(body)

    def session_user(self):
        # Next.js (Auth.js) asserts the signed-in user with a server-only shared secret.
        proxy_key = self.headers.get('X-Divvy-Proxy-Key')
        if proxy_key:
            if not hmac.compare_digest(proxy_key, auth.proxy_secret()):
                return None
            value = self.headers.get('X-Divvy-User', '')
            return int(value) if value.isascii() and value.isdigit() and 0 < int(value) <= 2147483647 else None
        jar = SimpleCookie()
        try:
            jar.load(self.headers.get('Cookie', ''))
        except Exception:
            return None
        morsel = jar.get(COOKIE)
        return auth.read_session(morsel.value) if morsel else None

    @staticmethod
    def session_cookie(uid):
        if uid is None:
            return f'{COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'
        return f'{COOKIE}={auth.make_session(uid)}; Path=/; HttpOnly; SameSite=Strict; Max-Age={auth.SESSION_SECONDS}'

    def read_json(self):
        if self.headers.get_content_type() != 'application/json':
            raise RequestError('Send JSON data.', 415)
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            raise RequestError('Invalid request size.')
        if not 0 <= length <= 131072:  # receipts carry OCR text
            raise RequestError('The request is too large.', 413)
        return json.loads(self.rfile.read(length)) if length else {}

    def route_post(self, segments, uid):
        """Returns (status, body, cookie)."""
        if segments[:2] == ['api', 'auth'] and len(segments) == 3:
            action = segments[2]
            if action == 'logout':
                return 200, {'ok': True}, self.session_cookie(None)
            data = self.read_json()
            if action == 'signup':
                new_uid = signup(data)
            elif action == 'login':
                new_uid = login(data)
            elif action == 'demo':
                new_uid = demo_login(data)
            else:
                raise RequestError('Endpoint not found.', 404)
            return (201 if action == 'signup' else 200), me(new_uid), self.session_cookie(new_uid)
        if uid is None:
            raise RequestError('Please sign in.', 401)
        data = self.read_json()
        if not isinstance(data, dict):
            raise RequestError('Expected a JSON object.')
        if segments == ['api', 'divpal', 'chat']:
            return 200, divpal_chat(uid, data), None
        if segments[:2] == ['api', 'reminders']:
            return 200, reminders_route('POST', segments[2:], uid, data), None
        if segments == ['api', 'groups']:
            return 201, create_group_with_invites(uid, data), None
        if len(segments) >= 4 and segments[:2] == ['api', 'groups']:
            gid = positive_id(segments[2], 'Group')
            if len(segments) == 4 and segments[3] == 'expenses' and any(k in data for k in ('splits', 'receipt', 'payer_id')):
                return 201, create_detailed_expense(gid, uid, data), None
            if len(segments) == 4 and segments[3] in ('expenses', 'payments'):
                data['user_id'] = uid  # identity always comes from the session, never the request body
                create = create_expense if segments[3] == 'expenses' else create_payment
                return 201, create(gid, data), None
            if len(segments) == 6 and segments[3] == 'expenses' and segments[5] in ('update', 'delete'):
                eid = positive_id(segments[4], 'Expense')
                if segments[5] == 'update':
                    return 200, update_expense(gid, eid, uid, data), None
                return 200, delete_expense(gid, eid, uid), None
            if len(segments) == 5 and segments[3] == 'receipts' and segments[4] == 'analyze':
                return 200, analyze_receipt(gid, uid, data), None
            if len(segments) == 4 and segments[3] == 'invites':
                return 201, invite_emails(gid, uid, data.get('emails')), None
            if len(segments) == 6 and segments[3] == 'members' and segments[5] in ('withdraw', 'invite-link'):
                member = positive_id(segments[4], 'Member')
                if segments[5] == 'withdraw':
                    return 200, remove_pending_member(gid, member, uid), None
                return 200, invite_link(gid, member, uid), None
        raise RequestError('Endpoint not found.', 404)

    def route_get(self, segments, params, uid):
        if segments == ['api', 'auth', 'me']:
            if uid is None:
                raise RequestError('Please sign in.', 401)
            return me(uid)
        if segments == ['api', 'demo-users']:
            return demo_users()
        if segments == ['api', 'meta']:
            return {'categories': list(CATEGORIES), 'ai_categorisation': bool(receipts.api_key())}
        if len(segments) == 4 and segments[:3] == ['api', 'invites', 'token']:
            return invite_preview(segments[3])
        if uid is None:
            raise RequestError('Please sign in.', 401)
        if segments[:2] == ['api', 'reminders']:
            return reminders_route('GET', segments[2:], uid, None)
        if segments == ['api', 'groups']:
            return groups(uid)
        if len(segments) == 4 and segments[:2] == ['api', 'groups'] and segments[3] == 'search':
            return search_expenses(positive_id(segments[2], 'Group'), uid, params.get('q', [''])[0])
        if len(segments) == 4 and segments[:2] == ['api', 'groups'] and segments[3] == 'report':
            return group_report(positive_id(segments[2], 'Group'), uid)
        if len(segments) == 3 and segments[:2] == ['api', 'groups']:
            return group_details(positive_id(segments[2], 'Group'), uid, params.get('month', ['all'])[0])
        raise RequestError('Endpoint not found.', 404)

    def handle_request(self, write=False):
        cookie = None
        try:
            port = self.server.server_port
            allowed = {f'127.0.0.1:{port}', f'localhost:{port}'}
            if self.headers.get('Host') not in allowed:
                raise RequestError('Use the local address.', 403)
            if write and self.headers.get('Origin') not in (None, *(f'http://{host}' for host in allowed)):
                raise RequestError('Requests must come from the Divvy app.', 403)
            url = urlparse(self.path)
            segments = url.path.strip('/').split('/')
            if not write and url.path in ('/', '/app.js', '/styles.css'):
                return self.send_legacy(url.path)
            if segments[0] != 'api':
                raise RequestError('Page not found.', 404)
            uid = self.session_user()
            if write:
                status, response, cookie = self.route_post(segments, uid)
            else:
                status, response = 200, self.route_get(segments, parse_qs(url.query), uid)
            self.send_json(status, response, cookie)
        except RequestError as error:
            # An invalid or expired session clears the cookie so the app returns to sign-in cleanly.
            self.send_json(error.status, {'error': str(error)}, self.session_cookie(None) if error.status == 401 else None)
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.send_json(400, {'error': 'Invalid JSON request.'})
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired, OSError):
            self.send_json(503, {'error': 'Cannot reach the local database. Start it with: python3 scripts/db.py up'})

    def send_legacy(self, path_name):
        """The original plain-JS demo page, kept for reference (it predates sign-in)."""
        path = FRONTEND / ('index.html' if path_name == '/' else path_name[1:])
        body = path.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', (mimetypes.guess_type(path.name)[0] or 'text/plain') + '; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.handle_request()

    def do_POST(self):
        self.handle_request(write=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=4110)
    parser.add_argument('--allow-demo-login', action='store_true',
                        help='Let the sign-in page open the disabled sample accounts (local demos only).')
    args = parser.parse_args()
    global DEMO_LOGIN
    DEMO_LOGIN = args.allow_demo_login
    auth.secret_key()
    auth.proxy_secret()
    print('Cohere categorisation: ' + ('ON' if receipts.api_key() else 'OFF (no COHERE_API_KEY)'), flush=True)
    if not 1024 <= args.port <= 65535:
        parser.error('Choose a port between 1024 and 65535.')
    server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    print(f'Divvy demo: http://127.0.0.1:{args.port}', flush=True)
    print('Password sign-in enabled.' + (' Sample-account login is ON.' if DEMO_LOGIN else '') + ' Ctrl+C stops the server.', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
