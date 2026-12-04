#!/usr/bin/env python3
"""Manage only the isolated, local Divvy synthetic database. No Python packages needed."""
import argparse
from datetime import date
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
ENV = ROOT / '.env.synthetic'
COMPOSE = ['docker', 'compose', '--env-file', str(ENV), '-p', 'divvy-synthetic',
           '-f', str(ROOT / 'database' / 'compose.yaml'),
           '-f', str(ROOT / 'database' / 'compose.synthetic.yaml')]
TABLES = ['Users', 'Groups', 'GroupMembers', 'Expenses', 'ExpenseSplits', 'Receipts',
          'ReceiptItems', 'ItemAssignments', 'Payments', 'Budgets', 'RecurringExpenses']


def compose(*args, **kwargs):
    # Ensure inherited variables cannot override the isolated database credentials.
    env = {k: v for k, v in os.environ.items()
           if k not in ('MYSQL_ROOT_PASSWORD', 'MYSQL_DATABASE', 'MYSQL_USER', 'MYSQL_PASSWORD')}
    return subprocess.run(COMPOSE + list(args), cwd=ROOT, env=env, check=True, **kwargs)


def query(sql, table=False, interactive=False):
    command = 'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql --default-character-set=utf8mb4 -u"$MYSQL_USER" -D"$MYSQL_DATABASE"'
    if not interactive:
        command += ' --table' if table else ' --batch --skip-column-names'
    return compose('exec', *([] if interactive else ['-T']), 'mysql', 'sh', '-c', command,
                   **({} if interactive else {'input': sql, 'text': True, 'capture_output': True}))


def counts_sql():
    return '\nUNION ALL\n'.join(f"SELECT '{t}' AS table_name, COUNT(*) AS row_count FROM `{t}`" for t in TABLES) + ';'


def check(name, sql):
    value = int(query(sql).stdout.strip())
    print(f'{name}: {value} violations')
    if value:
        raise RuntimeError(f'Validation failed: {name}')


def verify():
    print(query('SELECT VERSION() AS mysql_version, DATABASE() AS database_name, CURRENT_USER() AS connected_user;', table=True).stdout)
    print(query(counts_sql(), table=True).stdout)
    manifest_path = ROOT / 'generated' / 'synthetic_seed.json'
    if manifest_path.exists():
        expected = json.loads(manifest_path.read_text())['rows']
        actual = dict((t, int(c)) for t, c in (line.split('\t') for line in query(counts_sql()).stdout.splitlines()))
        if actual != expected:
            raise RuntimeError('Database row counts differ from the generated manifest.')
        print('All 11 table counts match the generated manifest.')
    foreign_keys = query("SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL;").stdout
    for line in foreign_keys.splitlines():
        table, col, parent, key = line.split('\t')
        check(f'Foreign key {table}.{col}', f'SELECT COUNT(*) FROM `{table}` c LEFT JOIN `{parent}` p ON c.`{col}`=p.`{key}` WHERE c.`{col}` IS NOT NULL AND p.`{key}` IS NULL;')
    checks = {
        'Expense splits equal expense totals': '''SELECT COUNT(*) FROM Expenses e LEFT JOIN
            (SELECT expense_id, SUM(amount_owed) total FROM ExpenseSplits GROUP BY expense_id) s USING(expense_id)
            WHERE s.total IS NULL OR s.total <> e.total_amount''',
        'Receipt item totals equal expense totals': '''SELECT COUNT(*) FROM Receipts r JOIN Expenses e USING(expense_id)
            LEFT JOIN (SELECT receipt_id, SUM(quantity * unit_price) total FROM ReceiptItems GROUP BY receipt_id) i USING(receipt_id)
            WHERE i.total IS NULL OR i.total <> e.total_amount''',
        'Assignments equal item totals': '''SELECT COUNT(*) FROM ReceiptItems i LEFT JOIN
            (SELECT item_id, SUM(amount_assigned) total FROM ItemAssignments GROUP BY item_id) a USING(item_id)
            WHERE a.total IS NULL OR a.total <> i.quantity * i.unit_price''',
        'Item assignments agree with each user split': '''SELECT COUNT(*) FROM (
            SELECT r.expense_id, a.user_id, SUM(a.amount_assigned) total
            FROM ItemAssignments a JOIN ReceiptItems i USING(item_id) JOIN Receipts r USING(receipt_id)
            GROUP BY r.expense_id, a.user_id) a LEFT JOIN ExpenseSplits s
            ON s.expense_id=a.expense_id AND s.user_id=a.user_id
            WHERE s.split_id IS NULL OR s.amount_owed <> a.total''',
        'No extra splits on itemized receipts': '''SELECT COUNT(*) FROM ExpenseSplits s JOIN Receipts r USING(expense_id)
            WHERE NOT EXISTS (SELECT 1 FROM ReceiptItems i JOIN ItemAssignments a USING(item_id)
            WHERE i.receipt_id=r.receipt_id AND a.user_id=s.user_id)''',
        'No duplicate expense participants': '''SELECT COUNT(*) FROM
            (SELECT expense_id,user_id FROM ExpenseSplits GROUP BY expense_id,user_id HAVING COUNT(*)>1) d''',
        'Group creators belong to their groups': '''SELECT COUNT(*) FROM `Groups` g LEFT JOIN GroupMembers m
            ON g.group_id=m.group_id AND g.created_by_user_id=m.user_id WHERE m.user_id IS NULL''',
        'Expense payers belong to their groups': '''SELECT COUNT(*) FROM Expenses e LEFT JOIN GroupMembers m
            ON e.group_id=m.group_id AND e.payer_id=m.user_id WHERE m.user_id IS NULL''',
        'Split participants belong to their groups': '''SELECT COUNT(*) FROM ExpenseSplits s JOIN Expenses e USING(expense_id)
            LEFT JOIN GroupMembers m ON e.group_id=m.group_id AND s.user_id=m.user_id WHERE m.user_id IS NULL''',
        'Payment participants belong to their groups': '''SELECT COUNT(*) FROM Payments p
            LEFT JOIN GroupMembers a ON a.group_id=p.group_id AND a.user_id=p.payer_id
            LEFT JOIN GroupMembers b ON b.group_id=p.group_id AND b.user_id=p.payee_id
            WHERE a.user_id IS NULL OR b.user_id IS NULL OR p.payer_id=p.payee_id''',
        'Recurring expense creators belong to their groups': '''SELECT COUNT(*) FROM RecurringExpenses r
            LEFT JOIN GroupMembers m ON r.group_id=m.group_id AND r.created_by_user_id=m.user_id WHERE m.user_id IS NULL''',
        'Positive amounts and quantities': '''SELECT
            (SELECT COUNT(*) FROM Expenses WHERE total_amount<=0) +
            (SELECT COUNT(*) FROM ExpenseSplits WHERE amount_owed<=0) +
            (SELECT COUNT(*) FROM ReceiptItems WHERE quantity<=0 OR unit_price<=0) +
            (SELECT COUNT(*) FROM ItemAssignments WHERE amount_assigned<=0) +
            (SELECT COUNT(*) FROM Payments WHERE amount<=0) +
            (SELECT COUNT(*) FROM Budgets WHERE limit_amount<=0) +
            (SELECT COUNT(*) FROM RecurringExpenses WHERE amount<=0)''',
        'Valid date ranges': '''SELECT
            (SELECT COUNT(*) FROM Budgets WHERE end_date<start_date) +
            (SELECT COUNT(*) FROM RecurringExpenses WHERE end_date<start_date OR next_occurrence<start_date
                OR (end_date IS NOT NULL AND next_occurrence>end_date)) +
            (SELECT COUNT(*) FROM Expenses e JOIN `Groups` g USING(group_id) WHERE e.expense_date<g.created_at) +
            (SELECT COUNT(*) FROM Receipts r JOIN Expenses e USING(expense_id) WHERE r.parsed_at<e.expense_date)''',
    }
    for name, sql in checks.items():
        check(name, sql + ';')
    check('User names are unique', 'SELECT COUNT(*)-COUNT(DISTINCT full_name) FROM Users;')
    check('Sample includes inactive accounts', '''SELECT IF(COUNT(*)>0,0,1) FROM Users u
        WHERE NOT EXISTS (SELECT 1 FROM Expenses e WHERE e.payer_id=u.user_id)
        AND NOT EXISTS (SELECT 1 FROM ExpenseSplits s WHERE s.user_id=u.user_id);''')
    check('Membership counts vary between users', '''SELECT IF(COUNT(DISTINCT n)>1,0,1) FROM
        (SELECT u.user_id,COUNT(m.group_id) n FROM Users u LEFT JOIN GroupMembers m USING(user_id)
         GROUP BY u.user_id) m;''')
    check('Paid expense counts vary between users', '''SELECT IF(COUNT(DISTINCT n)>1,0,1) FROM
        (SELECT u.user_id,COUNT(e.expense_id) n FROM Users u LEFT JOIN Expenses e ON e.payer_id=u.user_id
         GROUP BY u.user_id) e;''')
    check('Membership follows account and group creation', '''SELECT COUNT(*) FROM GroupMembers m
        JOIN Users u USING(user_id) JOIN `Groups` g USING(group_id)
        WHERE m.joined_at<u.created_at OR m.joined_at<g.created_at;''')
    check('Expense participants had already joined', '''SELECT
        (SELECT COUNT(*) FROM Expenses e JOIN GroupMembers m ON m.group_id=e.group_id AND m.user_id=e.payer_id
         WHERE e.expense_date<m.joined_at) +
        (SELECT COUNT(*) FROM ExpenseSplits s JOIN Expenses e USING(expense_id)
         JOIN GroupMembers m ON m.group_id=e.group_id AND m.user_id=s.user_id WHERE e.expense_date<m.joined_at);''')
    # Check the balance immediately BEFORE each payment, including completed earlier payments.
    # Combine payer credit and their own split into one atomic expense event first.
    check('Payments repay existing debt without overpaying at that time', '''WITH expense_parts AS (
        SELECT expense_id event_id,expense_date moment,group_id,payer_id user_id,total_amount delta FROM Expenses
        UNION ALL SELECT e.expense_id,e.expense_date,e.group_id,s.user_id,-s.amount_owed
            FROM ExpenseSplits s JOIN Expenses e USING(expense_id)
    ), events AS (
        SELECT event_id,moment,group_id,user_id,SUM(delta) delta,0 kind,'expense' role,0 amount
            FROM expense_parts GROUP BY event_id,moment,group_id,user_id
        UNION ALL SELECT payment_id,created_at,group_id,payer_id,IF(status='completed',amount,0),1,'payer',amount FROM Payments
        UNION ALL SELECT payment_id,created_at,group_id,payee_id,IF(status='completed',-amount,0),1,'payee',amount FROM Payments
    ), history AS (
        SELECT *,COALESCE(SUM(delta) OVER (PARTITION BY group_id,user_id ORDER BY moment,kind,event_id
            ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior_balance FROM events
    ) SELECT COUNT(*) FROM history WHERE kind=1 AND
        ((role='payer' AND (prior_balance>=0 OR amount> -prior_balance))
         OR (role='payee' AND (prior_balance<=0 OR amount>prior_balance)));''')
    snapshot = date.fromisoformat(json.loads(manifest_path.read_text())['as_of'])
    check('No transactions or receipt processing after the snapshot', f'''SELECT
        (SELECT COUNT(*) FROM Expenses WHERE DATE(expense_date)>'{snapshot}') +
        (SELECT COUNT(*) FROM Payments WHERE DATE(created_at)>'{snapshot}') +
        (SELECT COUNT(*) FROM Receipts WHERE DATE(parsed_at)>'{snapshot}');''')
    from generate_synthetic import occurrence_date
    schedules = query('''SELECT r.recurring_expense_id,r.frequency,r.start_date,r.end_date,r.next_occurrence,r.active,
        COALESCE(GROUP_CONCAT(DATE(e.expense_date) ORDER BY e.expense_date SEPARATOR ','),'')
        FROM RecurringExpenses r LEFT JOIN Expenses e ON e.group_id=r.group_id AND e.payer_id=r.created_by_user_id
        AND e.description=r.description AND e.category_name=r.category_name AND e.total_amount=r.amount
        GROUP BY r.recurring_expense_id,r.frequency,r.start_date,r.end_date,r.next_occurrence,r.active;''').stdout
    for line in schedules.splitlines():
        rid, frequency, start, end, next_date, active, posted = line.split('\t')
        if frequency not in ('weekly', 'monthly', 'yearly'):
            raise RuntimeError(f'Unknown recurrence frequency on schedule {rid}.')
        start = date.fromisoformat(start)
        limit = min(snapshot, date.fromisoformat(end)) if end != 'NULL' else snapshot
        expected, index = [], 0
        while occurrence_date(start, frequency, index) <= snapshot:
            day = occurrence_date(start, frequency, index)
            if day <= limit:
                expected.append(day.isoformat())
            index += 1
        expected_next = occurrence_date(start, frequency, index).isoformat() if active == '1' else 'NULL'
        if posted != ','.join(expected) or next_date != expected_next:
            raise RuntimeError(f'Recurring schedule {rid} does not match posted bills or its next date.')
    print('Weekly, monthly, and yearly schedules match posted bills and next dates.')
    check('Active next occurrences are future dated', '''SELECT COUNT(*) FROM RecurringExpenses
        WHERE active=1 AND (next_occurrence IS NULL OR next_occurrence<=CURRENT_DATE());''')
    print('PASS: all foreign keys and synthetic-data consistency checks passed.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['up', 'stop', 'status', 'shell', 'load', 'verify', 'counts', 'examples'])
    args = parser.parse_args()
    if args.command == 'up':
        if not ENV.exists():
            fd = os.open(ENV, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, 'w') as out:
                out.write(f'MYSQL_ROOT_PASSWORD={secrets.token_hex(24)}\nMYSQL_DATABASE=divvy_synthetic\nMYSQL_USER=divvy_app\nMYSQL_PASSWORD={secrets.token_hex(24)}\n')
            print('Created private local credentials in .env.synthetic; values are not displayed.')
        compose('up', '-d', '--wait', '--wait-timeout', '180')
    else:
        if not ENV.exists():
            raise RuntimeError('Run python3 database/scripts/db.py up first.')
        if args.command == 'stop':
            compose('stop')
        elif args.command == 'status':
            compose('ps')
        elif args.command == 'shell':
            query('', interactive=True)
        elif args.command == 'counts':
            print(query(counts_sql(), table=True).stdout)
        elif args.command == 'examples':
            print(query((ROOT / 'database' / 'sql' / 'explore_sample_data.sql').read_text(), table=True).stdout)
        elif args.command == 'verify':
            verify()
        elif args.command == 'load':
            path = ROOT / 'generated' / 'synthetic_seed.sql'
            if not path.exists():
                raise RuntimeError('Run python3 database/scripts/generate_synthetic.py first.')
            manifest = json.loads(path.with_suffix('.json').read_text())
            if hashlib.sha256(path.read_bytes()).hexdigest() != manifest['sha256']:
                raise RuntimeError('Seed checksum differs from its manifest. Regenerate before loading.')
            current = query(counts_sql()).stdout.splitlines()
            if any(int(line.split('\t')[1]) for line in current):
                raise RuntimeError('Load refused: database already contains rows. Existing data was not changed.')
            query(path.read_text())
            print('Loaded synthetic rows in one transaction.')
            verify()


if __name__ == '__main__':
    try:
        main()
    except subprocess.CalledProcessError as error:
        # Do not print command environments or connection settings.
        print('Database command failed. Check Docker is running and port 3306 is available.', file=sys.stderr)
        if error.stderr:
            print(error.stderr, file=sys.stderr)
        sys.exit(1)
    except (RuntimeError, FileNotFoundError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
