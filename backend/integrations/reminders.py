#!/usr/bin/env python3
"""Reminders and the weekly "what you owe" digest for Divvy. Standard library only.

Storage: the SQL schema is fixed, so reminder notes and digest settings live in a private JSON file
(`.divvy_reminders.json`, mode 600, git-ignored). Dues are always computed live from the existing tables.

All database access goes through a `mysql(sql) -> list[dict]` callable that is passed in, so this module is
usable from the API server, the digest script and unit tests (with a fake).
"""
from contextlib import contextmanager
from datetime import datetime, time as dtime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
import fcntl
import html
import json
import os
from pathlib import Path
import re
import smtplib
import ssl
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[2]
STORE = Path(os.environ.get('DIVVY_REMINDERS_FILE', ROOT / '.divvy_reminders.json'))
MAIL_ENV = ROOT / '.env.mail'
COLORS = ('yellow', 'pink', 'mint', 'blue', 'orange', 'lavender')
WEEKDAYS = ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')
CENT = Decimal('0.01')
DEFAULT_DIGEST = {'enabled': True, 'weekday': 6, 'time': '18:00'}  # end of the week: Sunday 18:00
_THREAD_LOCK = threading.Lock()


class ReminderError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


# ---------------------------------------------------------------------- storage

@contextmanager
def locked(path=None):
    """Thread lock + OS file lock, so the API server and the cron script never corrupt each other."""
    path = Path(path or STORE)
    with _THREAD_LOCK:
        lock_path = path.with_name(path.name + '.lock')
        fd = os.open(lock_path, os.O_RDWR | os.O_CREAT, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
            os.close(fd)


def read_store(path=None):
    path = Path(path or STORE)
    try:
        data = json.loads(path.read_text())
        return data if isinstance(data, dict) and isinstance(data.get('users'), dict) else {'version': 1, 'users': {}}
    except (FileNotFoundError, json.JSONDecodeError):
        return {'version': 1, 'users': {}}


def write_store(data, path=None):
    path = Path(path or STORE)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name + '.')
    try:
        with os.fdopen(fd, 'w') as out:
            json.dump(data, out, indent=1, sort_keys=True)
        os.chmod(tmp, 0o600)
        os.replace(tmp, path)  # atomic
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def now_iso(now=None):
    return (now or datetime.now()).replace(microsecond=0).isoformat(timespec='minutes')


def user_record(data, uid, now=None):
    record = data['users'].setdefault(str(uid), {})
    record.setdefault('notes', {})
    if 'digest' not in record:
        record['digest'] = {**DEFAULT_DIGEST, 'since': now_iso(now), 'last_sent': None}
    return record


# ---------------------------------------------------------------------- validation

def _bool(value, name):
    if not isinstance(value, bool):
        raise ReminderError(f'{name} must be true or false.')
    return value


def clean_time(value):
    if not isinstance(value, str) or not re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d', value):
        raise ReminderError('Time must look like 18:00.')
    return value


def validate_note(data):
    if not isinstance(data, dict):
        raise ReminderError('Expected a JSON object.')
    note = {}
    if 'text' in data:
        text = data['text']
        if not isinstance(text, str) or len(text) > 280:
            raise ReminderError('A reminder can be up to 280 characters.')
        note['text'] = text.strip()
    if 'remind_at' in data:
        value = data['remind_at']
        if value in (None, ''):
            note['remind_at'] = None
        else:
            try:
                parsed = datetime.strptime(value, '%Y-%m-%dT%H:%M')
            except (TypeError, ValueError):
                raise ReminderError('Choose a valid reminder date and time.')
            if not 2000 <= parsed.year <= 2100:
                raise ReminderError('Choose a reminder date between 2000 and 2100.')
            note['remind_at'] = value
    if 'color' in data:
        if data['color'] not in COLORS:
            raise ReminderError('Choose one of the sticky-note colours.')
        note['color'] = data['color']
    if 'done' in data:
        note['done'] = _bool(data['done'], 'done')
    if not note:
        raise ReminderError('Nothing to save.')
    return note


def validate_digest(data):
    if not isinstance(data, dict):
        raise ReminderError('Expected a JSON object.')
    out = {}
    if 'enabled' in data:
        out['enabled'] = _bool(data['enabled'], 'enabled')
    if 'weekday' in data:
        day = data['weekday']
        if isinstance(day, bool) or not isinstance(day, int) or not 0 <= day <= 6:
            raise ReminderError('Choose a day of the week.')
        out['weekday'] = day
    if 'time' in data:
        out['time'] = clean_time(data['time'])
    if 'budget_alerts' in data:
        out['budget_alerts'] = _bool(data['budget_alerts'], 'budget_alerts')
    if not out:
        raise ReminderError('Nothing to save.')
    return out


# ---------------------------------------------------------------------- queries

def money(value):
    return Decimal(str(value if value is not None else 0)).quantize(CENT, rounding=ROUND_HALF_UP)


def collect(mysql, uid):
    """Everything about this person's dues, per group, computed from the existing tables."""
    uid = int(uid)
    person = mysql(f"SELECT JSON_OBJECT('id',user_id,'name',full_name,'email',email) FROM Users WHERE user_id={uid};")
    if not person:
        raise ReminderError('Unknown user.', 404)
    groups = mysql(f"""SELECT JSON_OBJECT('id',g.group_id,'name',g.group_name,'type',g.group_type,
        'members',(SELECT COUNT(*) FROM GroupMembers x WHERE x.group_id=g.group_id))
        FROM `Groups` g JOIN GroupMembers m USING(group_id) WHERE m.user_id={uid} ORDER BY g.group_name,g.group_id;""")
    result = {'user': person[0], 'groups': []}
    if not groups:
        return result
    ids = ','.join(str(int(g['id'])) for g in groups)
    balances = mysql(f"""WITH activity AS (
          SELECT e.group_id,e.payer_id user_id,e.total_amount amount FROM Expenses e WHERE e.group_id IN ({ids})
          UNION ALL SELECT e.group_id,s.user_id,-s.amount_owed FROM ExpenseSplits s JOIN Expenses e USING(expense_id) WHERE e.group_id IN ({ids})
          UNION ALL SELECT group_id,payer_id,amount FROM Payments WHERE status='completed' AND group_id IN ({ids})
          UNION ALL SELECT group_id,payee_id,-amount FROM Payments WHERE status='completed' AND group_id IN ({ids})
        ) SELECT JSON_OBJECT('group_id',m.group_id,'user_id',u.user_id,'name',u.full_name,'balance',COALESCE(SUM(a.amount),0))
        FROM GroupMembers m JOIN Users u USING(user_id)
        LEFT JOIN activity a ON a.group_id=m.group_id AND a.user_id=m.user_id
        WHERE m.group_id IN ({ids}) GROUP BY m.group_id,u.user_id,u.full_name;""")
    expenses = mysql(f"""SELECT JSON_OBJECT('group_id',e.group_id,'description',e.description,'category',e.category_name,
        'date',DATE_FORMAT(e.expense_date,'%Y-%m-%d'),'amount',e.total_amount,'payer',p.full_name,'share',s.amount_owed)
        FROM ExpenseSplits s JOIN Expenses e USING(expense_id) LEFT JOIN Users p ON p.user_id=e.payer_id
        WHERE s.user_id={uid} AND (e.payer_id IS NULL OR e.payer_id<>{uid}) AND e.group_id IN ({ids})
        ORDER BY e.expense_date DESC,e.expense_id DESC LIMIT 400;""")
    by_group = {}
    for row in balances:
        by_group.setdefault(row['group_id'], []).append(row)
    recent = {}
    for row in expenses:
        recent.setdefault(row['group_id'], []).append(row)
    for g in groups:
        rows = by_group.get(g['id'], [])
        mine = next((money(r['balance']) for r in rows if r['user_id'] == uid), Decimal('0.00'))
        creditors = [(r['name'], money(r['balance'])) for r in rows if r['user_id'] != uid and money(r['balance']) > 0]
        g['balance'] = mine
        g['owe'] = -mine if mine < 0 else Decimal('0.00')
        g['owed_to_you'] = mine if mine > 0 else Decimal('0.00')
        g['pay_to'] = pay_plan(mine, creditors)
        g['expenses'] = recent.get(g['id'], [])[:8] if mine < 0 else []
        result['groups'].append(g)
    return result


def pay_plan(my_balance, creditors):
    """Who to pay and how much, largest creditor first, until the debt is covered."""
    owe = -my_balance if my_balance < 0 else Decimal('0.00')
    plan = []
    for name, credit in sorted(creditors, key=lambda c: -c[1]):
        if owe <= 0:
            break
        amount = min(owe, credit)
        plan.append({'name': name, 'amount': amount})
        owe -= amount
    return plan


def is_real_email(email):
    return bool(email) and not email.lower().endswith(('.invalid', '.test', '.example')) and '@' in email


def overview(mysql, uid, path=None, now=None):
    """Data for the Reminders page: one sticky note per group, plus the weekly-email settings."""
    data = collect(mysql, uid)
    with locked(path):
        store = read_store(path)
        existed = str(uid) in store['users']
        record = user_record(store, uid, now)
        if not existed:
            write_store(store, path)
        notes, digest = record['notes'], {**record['digest'], 'budget_alerts': record.get('budget_alerts', True)}
    cards = []
    for g in data['groups']:
        note = {'text': '', 'remind_at': None, 'color': None, 'done': False, **notes.get(str(g['id']), {})}
        cards.append({
            'group_id': g['id'], 'name': g['name'], 'type': g['type'], 'members': g['members'],
            'owe': f"{g['owe']:.2f}", 'owed_to_you': f"{g['owed_to_you']:.2f}",
            'pay_to': [{'name': p['name'], 'amount': f"{p['amount']:.2f}"} for p in g['pay_to']],
            'note': note,
        })
    email = data['user'].get('email', '')
    return {'groups': cards, 'digest': {**digest, 'email': email, 'can_email': is_real_email(email),
                                        'weekdays': list(WEEKDAYS), 'mail_configured': mail_config() is not None},
            'total_owe': f"{sum((g['owe'] for g in data['groups']), Decimal('0.00')):.2f}"}


def notes_only(mysql, uid, path=None):
    """Cheap endpoint used by the in-app reminder watcher (no balance maths)."""
    with locked(path):
        store = read_store(path)
    notes = store['users'].get(str(uid), {}).get('notes', {})
    ids = [int(k) for k in notes if k.isdigit()]
    names = {}
    if ids:
        rows = mysql(f"""SELECT JSON_OBJECT('id',g.group_id,'name',g.group_name) FROM `Groups` g
            JOIN GroupMembers m USING(group_id) WHERE m.user_id={int(uid)} AND g.group_id IN ({','.join(map(str, ids))});""")
        names = {r['id']: r['name'] for r in rows}
    return {'notes': [{'group_id': int(k), 'group_name': names[int(k)], **v}
                      for k, v in notes.items() if k.isdigit() and int(k) in names]}


def save_note(uid, gid, data, path=None, now=None):
    note = validate_note(data)
    with locked(path):
        store = read_store(path)
        record = user_record(store, uid, now)
        record['notes'].setdefault(str(gid), {}).update(note)
        write_store(store, path)
        return record['notes'][str(gid)]


def save_digest(uid, data, path=None, now=None):
    change = validate_digest(data)
    with locked(path):
        store = read_store(path)
        record = user_record(store, uid, now)
        if 'budget_alerts' in change:  # a personal switch, not part of the weekly schedule
            record['budget_alerts'] = change.pop('budget_alerts')
        if change:
            record['digest'].update(change)
            # a schedule only counts from the moment it was set: never mail for a time that already passed
            record['digest']['since'] = now_iso(now)
        write_store(store, path)
        return {**record['digest'], 'budget_alerts': record.get('budget_alerts', True)}


# ---------------------------------------------------------------------- weekly schedule

def scheduled_moment(digest, now):
    """This week's scheduled send time (Monday-based week)."""
    hh, mm = map(int, digest['time'].split(':'))
    monday = now.date() - timedelta(days=now.weekday())
    return datetime.combine(monday + timedelta(days=int(digest['weekday'])), dtime(hh, mm))


def digest_due(digest, now=None):
    """True when this week's scheduled moment has passed and has not been served yet
    (works for a cron that runs hourly and also catches up after the computer was asleep)."""
    now = now or datetime.now()
    if not digest.get('enabled'):
        return False
    moment = scheduled_moment(digest, now)
    if now < moment:
        return False
    baseline = [datetime.fromisoformat(v) for v in (digest.get('since'), digest.get('last_sent')) if v]
    return not baseline or moment > max(baseline)


def mark_sent(uid, path=None, now=None):
    with locked(path):
        store = read_store(path)
        user_record(store, uid, now)['digest']['last_sent'] = now_iso(now)
        write_store(store, path)


def users_due(path=None, now=None):
    now = now or datetime.now()
    with locked(path):
        store = read_store(path)
    return [int(uid) for uid, rec in store['users'].items() if uid.isdigit() and digest_due(rec.get('digest', {}), now)]


# ---------------------------------------------------------------------- the email

def usd(value):
    return f'${Decimal(value):,.2f}'


def build_digest(mysql, uid, path=None, now=None):
    now = now or datetime.now()
    data = collect(mysql, uid)
    with locked(path):
        record = read_store(path)['users'].get(str(uid), {})
    notes = record.get('notes', {})
    owing = [g for g in data['groups'] if g['owe'] > 0]
    total = sum((g['owe'] for g in owing), Decimal('0.00'))
    first = (data['user'].get('name') or 'there').split()[0]
    week_end = (now.date() + timedelta(days=(6 - now.weekday())))
    soon = []
    for g in data['groups']:
        n = notes.get(str(g['id']), {})
        if n.get('remind_at') and not n.get('done'):
            at = datetime.strptime(n['remind_at'], '%Y-%m-%dT%H:%M')
            if now - timedelta(days=1) <= at <= now + timedelta(days=7):
                soon.append((at, g['name'], n.get('text', '')))
    soon.sort()

    if owing:
        subject = f"Divvy weekly: you owe {usd(total)} across {len(owing)} group{'s' if len(owing) != 1 else ''}"
    else:
        subject = 'Divvy weekly: you are all settled up ✓'

    # ---- plain text
    lines = [f'Hi {first},', '', f'Your Divvy summary for the week ending {week_end:%A, %B %-d}.', '']
    if owing:
        lines += [f'You owe {usd(total)} in total across {len(owing)} group{"s" if len(owing) != 1 else ""}:', '']
        for g in sorted(owing, key=lambda g: -g['owe']):
            lines.append(f"* {g['name']} ({g['type']}) — you owe {usd(g['owe'])}")
            for p in g['pay_to']:
                lines.append(f"    Pay {p['name']}: {usd(p['amount'])}")
            if g['expenses']:
                lines.append('    Recent expenses you share:')
                for e in g['expenses']:
                    lines.append(f"      - {e['date']}  {e['description']}  (paid by {e['payer'] or 'a former member'}; your share {usd(money(e['share']))})")
            note = notes.get(str(g['id']), {}).get('text')
            if note:
                lines.append(f'    Your note: "{note}"')
            lines.append('')
    else:
        lines += ['You do not owe anything in any of your groups. Nice!', '']
    owed = [g for g in data['groups'] if g['owed_to_you'] > 0]
    if owed:
        lines.append('Money owed to you:')
        lines += [f"* {g['name']}: {usd(g['owed_to_you'])}" for g in owed]
        lines.append('')
    if soon:
        lines.append('Your reminders this week:')
        lines += [f'* {at:%a %b %-d, %-I:%M %p} — {name}' + (f': {text}' if text else '') for at, name, text in soon]
        lines.append('')
    lines += ['Settle up in Divvy, then mark the note done on your Reminders board.', '— Divvy']
    text = '\n'.join(lines)

    # ---- HTML
    esc = html.escape

    def group_block(g):
        pay = ''.join(f"<li>Pay <b>{esc(p['name'])}</b> <span style='color:#b3261e'>{usd(p['amount'])}</span></li>" for p in g['pay_to'])
        exp = ''.join(
            f"<tr><td style='padding:3px 8px 3px 0;color:#667;white-space:nowrap'>{esc(e['date'])}</td><td style='padding:3px 8px 3px 0'>{esc(e['description'] or 'Expense')}</td>"
            f"<td style='padding:3px 8px 3px 0;color:#667'>paid by {esc(e['payer'] or 'a former member')}</td>"
            f"<td style='padding:3px 0;text-align:right'>{usd(money(e['share']))}</td></tr>" for e in g['expenses'])
        note = notes.get(str(g['id']), {}).get('text')
        return (
            "<div style='border:1px solid #e3e4ef;border-left:5px solid #5b6cff;border-radius:10px;padding:14px 16px;margin:14px 0;background:#fff'>"
            f"<div style='display:flex;justify-content:space-between'><b style='font-size:16px'>{esc(g['name'])}</b>"
            f"<b style='font-size:16px;color:#b3261e'>{usd(g['owe'])}</b></div>"
            f"<div style='color:#667;font-size:12px;text-transform:capitalize'>{esc(g['type'] or 'group')}</div>"
            + (f"<ul style='margin:10px 0 4px 18px;padding:0'>{pay}</ul>" if pay else '')
            + (f"<div style='margin-top:10px;font-size:12px;color:#667'>Recent expenses you share</div><table style='font-size:13px;border-collapse:collapse;width:100%'>{exp}</table>" if exp else '')
            + (f"<div style='margin-top:10px;padding:8px 10px;background:#fff8c5;border-radius:6px;font-style:italic'>“{esc(note)}”</div>" if note else '')
            + '</div>')

    body = ''.join(group_block(g) for g in sorted(owing, key=lambda g: -g['owe'])) if owing else \
        "<p style='font-size:16px'>You do not owe anything in any of your groups. Nice! 🎉</p>"
    owed_html = ('<h3 style="margin:22px 0 6px">Owed to you</h3><ul>' + ''.join(
        f"<li>{esc(g['name'])}: <b style='color:#1b7f3b'>{usd(g['owed_to_you'])}</b></li>" for g in owed) + '</ul>') if owed else ''
    soon_html = ('<h3 style="margin:22px 0 6px">Your reminders this week</h3><ul>' + ''.join(
        f"<li><b>{at:%a %b %-d, %-I:%M %p}</b> — {esc(name)}" + (f': {esc(t)}' if t else '') + '</li>' for at, name, t in soon) + '</ul>') if soon else ''
    page = (
        "<!doctype html><html><body style=\"margin:0;background:#f4f4fb;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c2130\">"
        "<div style='max-width:620px;margin:0 auto;padding:24px'>"
        "<div style='background:linear-gradient(135deg,#5b6cff,#d946ef);color:#fff;border-radius:14px 14px 0 0;padding:22px 24px'>"
        "<div style='font-size:13px;opacity:.85'>DIVVY · WEEKLY SUMMARY</div>"
        f"<div style='font-size:26px;font-weight:700;margin-top:4px'>{'You owe ' + usd(total) if owing else 'All settled up ✓'}</div>"
        f"<div style='opacity:.9'>{'across ' + str(len(owing)) + ' group' + ('s' if len(owing) != 1 else '') + ' · ' if owing else ''}week ending {week_end:%A, %B %-d}</div></div>"
        f"<div style='background:#f9f9ff;border-radius:0 0 14px 14px;padding:8px 22px 22px'><p>Hi {esc(first)},</p>{body}{owed_html}{soon_html}"
        "<p style='color:#667;font-size:12px;margin-top:24px'>Settle up in Divvy, then mark the note done on your Reminders board. "
        "Turn this email off or change the day in Reminders → Weekly email.</p></div></div></body></html>")
    return {'to': data['user'].get('email', ''), 'name': data['user'].get('name', ''), 'subject': subject, 'text': text,
            'html': page, 'total': f'{total:.2f}', 'groups_owing': len(owing)}


def to_message(digest, sender):
    msg = EmailMessage()
    msg['Subject'] = digest['subject']
    msg['From'] = sender
    msg['To'] = digest['to']
    msg['Date'] = formatdate(localtime=True)
    msg['Message-ID'] = make_msgid(domain='divvy.local')
    msg.set_content(digest['text'])
    msg.add_alternative(digest['html'], subtype='html')
    return msg


# ---------------------------------------------------------------------- SMTP

def mail_config():
    """SMTP settings from the environment or .env.mail (git-ignored). None when not configured."""
    values = {}
    if MAIL_ENV.exists():
        for line in MAIL_ENV.read_text().splitlines():
            if '=' in line and not line.lstrip().startswith('#'):
                key, value = line.split('=', 1)
                values[key.strip()] = value.strip().strip('"\'')
    for key in ('SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM', 'SMTP_SSL', 'SMTP_STARTTLS'):
        if os.environ.get(key):
            values[key] = os.environ[key]
    if not values.get('SMTP_HOST'):
        return None
    ssl_mode = values.get('SMTP_SSL', '').lower() in ('1', 'true', 'yes')
    local = values['SMTP_HOST'] in ('localhost', '127.0.0.1')
    return {
        'host': values['SMTP_HOST'],
        'port': int(values.get('SMTP_PORT') or (465 if ssl_mode else 587 if not local else 25)),
        'user': values.get('SMTP_USER') or None,
        'password': values.get('SMTP_PASSWORD') or None,
        'sender': values.get('SMTP_FROM') or values.get('SMTP_USER') or 'divvy@localhost',
        'ssl': ssl_mode,
        'starttls': values.get('SMTP_STARTTLS', 'false' if local else 'true').lower() in ('1', 'true', 'yes') and not ssl_mode,
    }


def send_message(digest, config=None):
    config = config or mail_config()
    if not config:
        raise ReminderError('Email is not configured on this server. Copy .env.mail.example to .env.mail and fill it in.', 503)
    if not is_real_email(digest['to']):
        raise ReminderError(f"{digest['to'] or 'This account'} is not a real email address, so nothing was sent.", 422)
    message = to_message(digest, config['sender'])
    context = ssl.create_default_context()
    try:
        client = smtplib.SMTP_SSL(config['host'], config['port'], timeout=30, context=context) if config['ssl'] \
            else smtplib.SMTP(config['host'], config['port'], timeout=30)
        with client:
            if config['starttls']:
                client.starttls(context=context)
            if config['user']:
                client.login(config['user'], config['password'] or '')
            client.send_message(message)
    except (smtplib.SMTPException, OSError) as error:
        raise ReminderError(f'The mail server refused or could not be reached ({type(error).__name__}).', 502)
    return message
