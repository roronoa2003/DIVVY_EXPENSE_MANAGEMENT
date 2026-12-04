#!/usr/bin/env python3
"""Budget spending warnings for Divvy. Standard library only.

A budget category (e.g. "Dining" in "Flat 4B") triggers an email to every group member the first time its
spending crosses 50%, 80% and 100% of the limit during the budget period. Each person is warned once per level,
so a budget that is already at 85% does not resend the 80% mail on every run.

State (which levels were already mailed) lives in a private file, `.divvy_budget_alerts.json`; the SQL schema
is untouched. All database access goes through a `mysql(sql) -> list[dict]` callable (see reminders.py).
"""
from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
import html
import json
import os
from pathlib import Path
import fcntl
import sys
import threading

if __package__:
    from . import reminders
else:
    import reminders

ROOT = Path(__file__).resolve().parents[2]
STATE = Path(os.environ.get('DIVVY_BUDGET_STATE_FILE', ROOT / '.divvy_budget_alerts.json'))
PREVIEW_DIR = ROOT / 'mail-preview'
LEVELS = (50, 80, 100)
CENT = Decimal('0.01')
STYLE = {  # level -> (emoji, label, colour)
    50: ('🟡', 'halfway used (50%)', '#f5a524'),
    80: ('🟠', 'nearly used up (80%)', '#f56a00'),
    100: ('🔴', 'over budget', '#d92d20'),
}


_LOCK = threading.Lock()  # separate from the reminders store lock: this one is held while mail is being sent


@contextmanager
def state_lock(path=None):
    path = Path(path or STATE)
    with _LOCK:
        fd = os.open(path.with_name(path.name + '.lock'), os.O_RDWR | os.O_CREAT, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
            os.close(fd)


def money(value):
    return Decimal(str(value if value is not None else 0)).quantize(CENT, rounding=ROUND_HALF_UP)


def pct_text(b):
    """Whole percent, rounded DOWN: 99.6% must never read as 100% while the budget is not yet used up."""
    return f"{int(b['pct'])}%"


def usd(value):
    return f'${Decimal(value):,.2f}'


def level_for(spent, limit):
    """Highest threshold reached (0, 50, 80 or 100)."""
    if limit <= 0:
        return 0
    pct = spent * 100 / limit
    return max((lvl for lvl in LEVELS if pct >= lvl), default=0)


# ---------------------------------------------------------------------- reading the database

def statuses(mysql, as_of=None, group_ids=None, include_ended=False):
    """Every budget with how much has been spent so far (up to `as_of`)."""
    as_of = as_of or date.today()
    day = as_of.isoformat()
    period = f"(b.start_date IS NULL OR b.start_date<='{day}')"
    if not include_ended:
        period += f" AND (b.end_date IS NULL OR b.end_date>='{day}')"
    scope = f" AND b.group_id IN ({','.join(str(int(g)) for g in group_ids)})" if group_ids else ''
    rows = mysql(f"""SELECT JSON_OBJECT('budget_id',b.budget_id,'group_id',b.group_id,'group_name',g.group_name,
        'category',b.category_name,'limit',b.limit_amount,'start',b.start_date,'end',b.end_date,
        'spent',COALESCE((SELECT SUM(e.total_amount) FROM Expenses e WHERE e.group_id=b.group_id
            AND e.category_name=b.category_name
            AND (b.start_date IS NULL OR e.expense_date>=b.start_date)
            AND (b.end_date IS NULL OR e.expense_date<DATE_ADD(b.end_date,INTERVAL 1 DAY))
            AND e.expense_date<DATE_ADD('{day}',INTERVAL 1 DAY)),0))
        FROM Budgets b JOIN `Groups` g USING(group_id)
        WHERE {period}{scope} ORDER BY g.group_name,b.category_name;""")
    out = []
    for r in rows:
        limit, spent = money(r['limit']), money(r['spent'])
        if limit <= 0:
            continue
        out.append({**r, 'limit': limit, 'spent': spent, 'pct': spent * 100 / limit, 'level': level_for(spent, limit)})
    return out


def recipients(mysql, group_ids):
    """Members of each group, with their name and email."""
    if not group_ids:
        return {}
    rows = mysql(f"""SELECT JSON_OBJECT('group_id',m.group_id,'user_id',u.user_id,'name',u.full_name,'email',u.email)
        FROM GroupMembers m JOIN Users u USING(user_id) WHERE m.group_id IN ({','.join(str(int(g)) for g in group_ids)})
        ORDER BY u.full_name;""")
    out = {}
    for r in rows:
        out.setdefault(r['group_id'], []).append(r)
    return out


# ---------------------------------------------------------------------- state: who was warned at which level

def _signature(b):
    return f"{b['start']}|{b['end']}|{b['limit']}"


def read_state(path=None):
    try:
        data = json.loads(Path(path or STATE).read_text())
        return data if isinstance(data.get('budgets'), dict) else {'version': 1, 'budgets': {}}
    except (FileNotFoundError, json.JSONDecodeError, AttributeError):
        return {'version': 1, 'budgets': {}}


def sent_level(state, budget, uid):
    entry = state['budgets'].get(str(budget['budget_id']))
    if not entry or entry.get('signature') != _signature(budget):  # new period or changed limit: start over
        return 0
    return entry['sent'].get(str(uid), 0)


def record_sent(state, budget, uid, level):
    key = str(budget['budget_id'])
    entry = state['budgets'].get(key)
    if not entry or entry.get('signature') != _signature(budget):
        entry = state['budgets'][key] = {'signature': _signature(budget), 'sent': {}}
    entry['sent'][str(uid)] = max(level, entry['sent'].get(str(uid), 0))


def wants_alerts(uid, reminders_path=None):
    """A person can switch budget emails off on their Reminders page (default: on)."""
    store = reminders.read_store(reminders_path)
    return store['users'].get(str(uid), {}).get('budget_alerts', True)


# ---------------------------------------------------------------------- planning and the email

def plan(budget_list, members, state, allow=lambda uid: True, only_real=True):
    """-> {user_id: {'person': {...}, 'alerts': [budget, ...]}} of what each person has not been told yet."""
    todo = {}
    for b in budget_list:
        if not b['level']:
            continue
        for person in members.get(b['group_id'], []):
            if only_real and not reminders.is_real_email(person['email']):
                continue
            if not allow(person['user_id']) or sent_level(state, b, person['user_id']) >= b['level']:
                continue
            todo.setdefault(person['user_id'], {'person': person, 'alerts': []})['alerts'].append(b)
    return todo


def build_email(person, alerts, as_of):
    alerts = sorted(alerts, key=lambda b: (-b['level'], -b['pct']))
    worst = alerts[0]
    emoji, label, _ = STYLE[worst['level']]
    first = (person['name'] or 'there').split()[0]
    if len(alerts) == 1:
        subject = (f"{emoji} {worst['category']} is over budget in {worst['group_name']}" if worst['level'] == 100
                   else f"{emoji} {worst['category']} budget at {pct_text(worst)} in {worst['group_name']}")
    else:
        subject = f"{emoji} {len(alerts)} budgets need attention (worst: {worst['category']} in {worst['group_name']})"

    def left_text(b):
        diff = b['limit'] - b['spent']
        return f"{usd(-diff)} over the limit" if diff < 0 else (f'exactly at the limit' if diff == 0 else f'{usd(diff)} left')

    def days_left(b):
        if not b['end']:
            return ''
        n = (date.fromisoformat(str(b['end'])) - as_of).days
        return f' · {n} day{"s" if n != 1 else ""} left in this period' if n >= 0 else ' · period ended'

    lines = [f'Hi {first},', '', 'Heads up — some of your group budgets crossed a spending threshold:', '']
    for b in alerts:
        e, lab, _ = STYLE[b['level']]
        lines += [f"{e} {b['group_name']} — {b['category']}: {lab}",
                  f"   Spent {usd(b['spent'])} of {usd(b['limit'])} ({pct_text(b)}) — {left_text(b)}{days_left(b)}", '']
    lines += ['Open Divvy → Budgets to see the details, or talk to your group about slowing down.', '— Divvy']
    text = '\n'.join(lines)

    esc = html.escape
    blocks = []
    for b in alerts:
        e, lab, colour = STYLE[b['level']]
        width = min(100, int(b['pct']))
        blocks.append(
            f"<div style='background:#fff;border:1px solid #e3e4ef;border-left:5px solid {colour};border-radius:10px;padding:14px 16px;margin:14px 0'>"
            f"<div style='display:flex;justify-content:space-between'><b style='font-size:16px'>{esc(b['category'])}</b>"
            f"<span style='color:{colour};font-weight:700'>{e} {esc(lab)}</span></div>"
            f"<div style='color:#667;font-size:12px'>{esc(b['group_name'])}{esc(days_left(b))}</div>"
            f"<div style='margin:12px 0 6px;background:#eceef6;border-radius:8px;height:12px;overflow:hidden'>"
            f"<div style='width:{width}%;height:12px;background:{colour}'></div></div>"
            f"<div style='font-size:14px'>Spent <b>{usd(b['spent'])}</b> of {usd(b['limit'])} "
            f"(<b style='color:{colour}'>{pct_text(b)}</b>) · {esc(left_text(b))}</div></div>")
    page = (
        "<!doctype html><html><body style=\"margin:0;background:#f4f4fb;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c2130\">"
        "<div style='max-width:620px;margin:0 auto;padding:24px'>"
        f"<div style='background:linear-gradient(135deg,{STYLE[worst['level']][2]},#5b6cff);color:#fff;border-radius:14px 14px 0 0;padding:22px 24px'>"
        "<div style='font-size:13px;opacity:.85'>DIVVY · BUDGET ALERT</div>"
        f"<div style='font-size:24px;font-weight:700;margin-top:4px'>{esc(subject[2:] if subject[1] == ' ' else subject)}</div></div>"
        f"<div style='background:#f9f9ff;border-radius:0 0 14px 14px;padding:8px 22px 22px'><p>Hi {esc(first)},</p>"
        f"<p>Some of your group budgets crossed a spending threshold:</p>{''.join(blocks)}"
        "<p style='color:#667;font-size:12px;margin-top:22px'>You get each warning once, at 50%, 80% and when a budget goes over. "
        "Turn budget emails off in Divvy → Reminders.</p></div></div></body></html>")
    return {'to': person['email'], 'name': person['name'], 'subject': subject, 'text': text, 'html': page}


# ---------------------------------------------------------------------- the run

def run(mysql, as_of=None, group_ids=None, include_ended=False, dry_run=False, state_path=None,
        reminders_path=None, config=None, preview_dir=None):
    """Find budgets that crossed a threshold, email each affected person once. Returns a report list."""
    as_of = as_of or date.today()
    budget_list = statuses(mysql, as_of, group_ids, include_ended)
    members = recipients(mysql, sorted({b['group_id'] for b in budget_list if b['level']}))
    report = []
    with state_lock(state_path):
        state = read_state(state_path)
        todo = plan(budget_list, members, state, allow=lambda uid: wants_alerts(uid, reminders_path), only_real=not dry_run)
        for uid, item in todo.items():
            message = build_email(item['person'], item['alerts'], as_of)
            row = {'user_id': uid, 'to': message['to'], 'subject': message['subject'],
                   'budgets': [(b['group_name'], b['category'], b['level']) for b in item['alerts']]}
            try:
                if dry_run:
                    folder = Path(preview_dir or PREVIEW_DIR)
                    folder.mkdir(exist_ok=True, mode=0o700)
                    stem = f"budget-{uid}-{datetime.now():%Y%m%d-%H%M%S}"
                    (folder / f'{stem}.eml').write_bytes(bytes(reminders.to_message(message, 'divvy@localhost')))
                    (folder / f'{stem}.html').write_text(message['html'])
                    row['status'] = f'previewed -> mail-preview/{stem}.eml'
                else:
                    reminders.send_message(message, config)
                    for b in item['alerts']:
                        record_sent(state, b, uid, b['level'])
                    row['status'] = 'sent'
            except reminders.ReminderError as error:
                row['status'] = f'failed: {error}'
            report.append(row)
        if not dry_run:
            reminders.write_store(state, state_path or STATE)
    return report


def notify_async(mysql, group_id):
    """Called by the API right after an expense is saved: warn people the moment a budget is crossed.
    Runs in a background thread and never raises into the request."""
    if reminders.mail_config() is None:
        return None

    def work():
        try:
            run(mysql, group_ids=[group_id])
        except Exception as error:  # noqa: BLE001 - alerts must never break saving an expense
            print(f'[budget alerts] {type(error).__name__}: {error}', file=sys.stderr, flush=True)

    thread = threading.Thread(target=work, daemon=True)
    thread.start()
    return thread
