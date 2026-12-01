#!/usr/bin/env python3
"""Generate reproducible, fictional Divvy rows using only Python's standard library."""
import argparse
import calendar
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
import hashlib
import json
from pathlib import Path
import random
import secrets
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
COLUMNS = {
    'Users': 'user_id,email,password_hash,full_name,created_at',
    'Groups': 'group_id,group_name,group_type,created_by_user_id,created_at',
    'GroupMembers': 'group_id,user_id,role,joined_at',
    'Expenses': 'expense_id,group_id,payer_id,description,total_amount,category_name,expense_date,location_address,latitude,longitude',
    'ExpenseSplits': 'split_id,expense_id,user_id,amount_owed',
    'Receipts': 'receipt_id,expense_id,merchant_name,image_url,layout_hash,ocr_raw_text,parsed_at',
    'ReceiptItems': 'item_id,receipt_id,item_name,quantity,unit_price,category_name',
    'ItemAssignments': 'item_id,user_id,amount_assigned',
    'Payments': 'payment_id,group_id,payer_id,payee_id,amount,status,created_at',
    'Budgets': 'budget_id,group_id,category_name,limit_amount,start_date,end_date',
    'RecurringExpenses': 'recurring_expense_id,group_id,created_by_user_id,description,amount,category_name,frequency,start_date,end_date,next_occurrence,active',
}
CATEGORIES = ['Groceries', 'Dining', 'Utilities', 'Travel', 'Supplies']
ITEMS = {
    'Groceries': ['Apples', 'Pasta', 'Coffee'],
    'Dining': ['Sandwich', 'Salad', 'Shared appetizer'],
    'Utilities': ['Internet service', 'Electricity', 'Water service'],
    'Travel': ['Train ticket', 'Bus ticket', 'Parking'],
    'Supplies': ['Notebook', 'Printer paper', 'Markers'],
}


def money(cents):
    return Decimal(cents) / 100


def divide(cents, people):
    """Distribute leftover cents explicitly, avoiding floating-point rounding."""
    base, extra = divmod(cents, len(people))
    return {person: base + (i < extra) for i, person in enumerate(people)}


def sql_value(value):
    if value is None:
        return 'NULL'
    if isinstance(value, (int, Decimal)):
        return str(value)
    # Standard SQL escaping; generated script explicitly disables backslash escapes.
    return "'" + str(value).replace("'", "''") + "'"


def month_start(day, offset=0):
    index = day.year * 12 + day.month - 1 + offset
    return date(index // 12, index % 12 + 1, 1)


def occurrence_date(start, frequency, index):
    if frequency == 'weekly':
        return start + timedelta(weeks=index)
    months = index * (12 if frequency == 'yearly' else 1)
    first = month_start(start, months)
    return first.replace(day=min(start.day, calendar.monthrange(first.year, first.month)[1]))


def make_payments(rows, members, habits, as_of, rng):
    """Replay purchases and repayment opportunities in timestamp order."""
    splits = defaultdict(list)
    for _, eid, uid, amount in rows['ExpenseSplits']:
        splits[eid].append((uid, int(amount * 100)))
    timeline = []
    for expense in rows['Expenses']:
        timeline.append((datetime.fromisoformat(expense[6]), 0, expense[0], expense))
    first_day = min(event[0].date() for event in timeline)
    day = first_day
    while day <= as_of:
        for gid in members:
            moment = datetime.combine(day, datetime.min.time()) + timedelta(hours=rng.randint(8, 23), minutes=rng.randrange(60), seconds=rng.randrange(60))
            timeline.append((moment, 1, gid, gid))
        day += timedelta(days=1)
    balances = defaultdict(int)
    debt_since, retry_after = {}, {}
    for moment, kind, _, payload in sorted(timeline):
        if kind == 0:
            eid, gid, payer, _, amount, *_ = payload
            changes = defaultdict(int)
            changes[payer] += int(amount * 100)
            for uid, cents in splits[eid]:
                changes[uid] -= cents
            for uid, cents in changes.items():
                key = (gid, uid)
                balances[key] += cents
                if balances[key] < 0:
                    debt_since.setdefault(key, moment.date())
                else:
                    debt_since.pop(key, None)
            continue
        gid = payload
        debtors = [uid for uid in members[gid] if balances[gid, uid] < 0]
        rng.shuffle(debtors)
        for debtor in debtors:
            key = (gid, debtor)
            delay = habits[debtor]['repay_days']
            if delay is None or (moment.date() - debt_since[key]).days < delay:
                continue
            if moment.date() < retry_after.get(key, first_day) or rng.random() > habits[debtor]['reliability']:
                continue
            creditors = [uid for uid in members[gid] if balances[gid, uid] > 0]
            if not creditors:
                continue
            creditor = rng.choices(creditors, weights=[balances[gid, uid] for uid in creditors])[0]
            amount = min(-balances[key], balances[gid, creditor])
            if amount > 1000 and rng.random() < 0.35:
                amount = max(1, int(amount * rng.uniform(0.35, 0.8)))
            recent = (as_of - moment.date()).days <= 7
            chance = rng.random()
            status = 'rejected' if chance < 0.04 else 'pending' if recent and chance < 0.14 else 'completed'
            rows['Payments'].append((len(rows['Payments']) + 1, gid, debtor, creditor, money(amount), status, str(moment)))
            if status == 'completed':
                balances[key] += amount
                balances[gid, creditor] -= amount
                if balances[key] == 0:
                    debt_since.pop(key, None)
                retry_after[key] = moment.date() + timedelta(days=rng.randint(1, max(2, delay // 2)))
            elif status == 'pending':
                retry_after[key] = as_of + timedelta(days=1)
            else:
                retry_after[key] = moment.date() + timedelta(days=rng.randint(3, 10))
    assert all(sum(balances[gid, uid] for uid in people) == 0 for gid, people in members.items())


def generate(user_count, seed, as_of, expense_count=1600, group_count=40):
    rng = random.Random(seed)
    rows = {table: [] for table in COLUMNS}
    first = 'Alex Jordan Morgan Taylor Casey Riley Avery Sam Cameron Jamie Quinn Parker Rowan Reese Blake Devon Emery Finley Harper Logan'.split()
    last = 'Anderson Bennett Brooks Carter Chen Davis Ellis Flores Garcia Hayes Ibrahim Jensen Kim Lewis Martin Nguyen Owens Patel Reed Rivera Singh Thomas Walker Young Zhang'.split()
    names = rng.sample([f'{a} {b}' for a in first for b in last], user_count)
    cutoff = as_of - timedelta(days=1)
    beginning = cutoff - timedelta(days=180)
    inactive = set(rng.sample(range(1, user_count + 1), max(1, round(user_count * rng.uniform(0.06, 0.12)))))
    active = sorted(set(range(1, user_count + 1)) - inactive)
    newcomers = set(rng.sample(active, max(1, user_count // 10)))
    established = sorted(set(active) - newcomers)
    habits, account_dates = {}, {}
    stamp = lambda day: f'{day.isoformat()} 09:00:00'
    for uid, name in enumerate(names, 1):
        style = rng.choices(['organizer', 'regular', 'occasional'], weights=[20, 55, 25])[0]
        repayment = rng.choices(['prompt', 'regular', 'late', 'unpaid'], weights=[40, 35, 18, 7])[0]
        delay = {'prompt': rng.randint(0, 3), 'regular': rng.randint(4, 12), 'late': rng.randint(20, 45), 'unpaid': None}[repayment]
        habits[uid] = {'activity': {'organizer': 5, 'regular': 1, 'occasional': 0.15}[style] * rng.uniform(0.7, 1.5),
                       'repay_days': delay, 'reliability': rng.uniform(0.5, 0.95), 'organized': style == 'organizer' or rng.random() < 0.35}
        created = (cutoff - timedelta(days=rng.randint(3, 20)) if uid in inactive
                   else cutoff - timedelta(days=rng.randint(35, 45)) if uid in newcomers
                   else beginning - timedelta(days=rng.randint(40, 100)))
        account_dates[uid] = created
        rows['Users'].append((uid, f'synthetic{uid:04d}@example.invalid', '!disabled-synthetic-account!', name, stamp(created)))
    profiles = {
        'roommates': ('Apartment', ['Groceries', 'Supplies', 'Dining'], 'Home internet'),
        'friends': ('Weekend Crew', ['Dining', 'Travel', 'Groceries'], 'Streaming plan'),
        'family': ('Family Circle', ['Groceries', 'Supplies', 'Dining'], 'Family phone plan'),
        'travel': ('Trip Crew', ['Travel', 'Dining', 'Supplies'], 'Travel club'),
        'project': ('Project Team', ['Supplies', 'Travel', 'Dining'], 'Team software'),
    }
    merchants = {
        'Groceries': ['Acorn Pantry', 'Cedar Market', 'Willow Foods', 'Meadow Grocer'],
        'Dining': ['Maple Kitchen', 'Juniper Cafe', 'Elm Bistro', 'Orchard Deli'],
        'Travel': ['Lake Transit', 'Pine Rail', 'Summit Shuttle', 'River Rentals'],
        'Supplies': ['Birch Stationery', 'Oak Workshop', 'Aspen Office', 'Fern Supply'],
        'Utilities': ['Cloud Services', 'Metro Network', 'Valley Mobile', 'Cedar Energy'],
    }
    purposes = {
        'Groceries': ['weekly shopping', 'game-night snacks', 'breakfast restock', 'cookout supplies', 'baking ingredients', 'picnic food'],
        'Dining': ['birthday dinner', 'study lunch', 'team breakfast', 'weekend brunch', 'takeout night', 'coffee catch-up'],
        'Travel': ['airport transfer', 'museum outing', 'weekend trip', 'conference travel', 'day-trip tickets', 'station parking'],
        'Supplies': ['presentation materials', 'kitchen restock', 'project supplies', 'desk setup', 'club event', 'workshop equipment'],
    }
    members = {gid: rng.sample(established, rng.randint(3, min(8, len(established))))
               for gid in range(1, group_count + 1)}
    joined = {uid for people in members.values() for uid in people}
    for uid in sorted(set(active) - joined):
        for gid in rng.sample(list(members), rng.randint(1, min(3, group_count))):
            members[gid].append(uid)
    # Some inactive users accepted an invitation; others have no groups yet.
    for uid in rng.sample(sorted(inactive), len(inactive) // 2):
        members[rng.randint(1, group_count)].append(uid)
    group_activity = {gid: rng.lognormvariate(0, 0.65) for gid in members}
    metadata, joined_dates, events, group_names = {}, {}, [], set()
    for gid, people in members.items():
        kind = rng.choice(list(profiles))
        label, categories, subscription = profiles[kind]
        owner = rng.choice([u for u in people if u in established])
        familiar = {
            'roommates': ["roommates", "household", "flatmates"],
            'friends': ["dinner crew", "game night", "weekend plans"],
            'family': ["family", "cousins", "family outings"],
            'travel': ["coast trip", "weekend getaway", "road trip"],
            'project': ["capstone team", "study group", "club committee"],
        }
        group_name = f"{names[owner - 1].split()[0]}'s {rng.choice(familiar[kind])}"
        if group_name in group_names:
            group_name = f"{names[owner - 1]}'s {label.lower()}"
        if group_name in group_names:
            group_name += ' - ' + rng.choice(['spring', 'summer', 'fall'])
        group_names.add(group_name)
        created = beginning - timedelta(days=rng.randint(10, 25))
        metadata[gid] = (kind, categories, group_name)
        rows['Groups'].append((gid, group_name, kind, owner, stamp(created)))
        for uid in people:
            joined_on = (cutoff - timedelta(days=rng.randint(7, 25)) if uid in newcomers
                         else max(account_dates[uid], cutoff - timedelta(days=2)) if uid in inactive
                         else created + timedelta(days=rng.randint(0, 4)))
            if uid == owner:
                joined_on = created
            joined_dates[gid, uid] = joined_on
            rows['GroupMembers'].append((gid, uid, 'admin' if uid == owner else 'member', stamp(joined_on)))
        for schedule_index in range(rng.randint(1, 2)):
            rid = len(rows['RecurringExpenses']) + 1
            amount = rng.randint(1500, 18000)
            creator = rng.choice([u for u in people if u in established])
            frequency = rng.choices(['monthly', 'weekly', 'yearly'], weights=[75, 15, 10])[0]
            description = f'{subscription if schedule_index == 0 else "Shared membership"} - {group_name}'
            if frequency == 'monthly':
                start = month_start(cutoff, -rng.randint(1, 4)).replace(day=rng.randint(1, 28))
            elif frequency == 'weekly':
                start = cutoff - timedelta(weeks=rng.randint(4, 12), days=rng.randint(0, 6))
            else:
                start = beginning + timedelta(days=rng.randint(0, 60))
            enabled = int(rng.random() < 0.75)
            end = None if enabled else cutoff - timedelta(days=rng.randint(1, min(25, (cutoff - start).days)))
            limit = min(as_of, end) if end else as_of
            index = 0
            while occurrence_date(start, frequency, index) <= limit:
                events.append({'group': gid, 'payer': creator, 'date': occurrence_date(start, frequency, index),
                               'description': description, 'amount': amount, 'category': 'Utilities', 'recurring': True})
                index += 1
            while occurrence_date(start, frequency, index) <= as_of:
                index += 1
            next_day = occurrence_date(start, frequency, index) if enabled else None
            rows['RecurringExpenses'].append((rid, gid, creator, description, money(amount), 'Utilities', frequency,
                start.isoformat(), end.isoformat() if end else None, next_day.isoformat() if next_day else None, enabled))

    def add_purchase(gid, payer=None, when=None):
        if payer in newcomers and when is None:
            when = cutoff - timedelta(days=rng.randint(0, 5))
        when = when or cutoff - timedelta(days=int(rng.triangular(0, 179, 20)))
        people = [u for u in members[gid] if u not in inactive and joined_dates[gid, u] < when]
        payer = payer or rng.choices(people, weights=[habits[u]['activity'] for u in people])[0]
        assert payer in people
        category = rng.choices(metadata[gid][1], weights=[5, 3, 2])[0]
        merchant = rng.choice(merchants[category])
        detail = rng.choice(ITEMS[category])
        description = f'{rng.choice(purposes[category])}: {detail.lower()} at {merchant} ({when:%b %d})'
        events.append({'group': gid, 'payer': payer, 'date': when, 'category': category,
                       'description': description, 'merchant': merchant, 'recurring': False})

    for uid in active:
        add_purchase(rng.choice([gid for gid in members if uid in members[gid]]), uid)
    for gid in members:
        for _ in range(rng.randint(2, 5)):
            add_purchase(gid)
        add_purchase(gid, when=cutoff - timedelta(days=rng.randint(0, min(5, cutoff.day - 1))))
    if len(events) > expense_count:
        raise ValueError('Increase --expenses for the requested users, groups, and recurring bills.')
    group_ids = list(members)
    while len(events) < expense_count:
        add_purchase(rng.choices(group_ids, weights=[group_activity[g] for g in group_ids])[0])
    events.sort(key=lambda e: (e['date'], rng.random()))
    eligible = [index for index, event in enumerate(events) if not event['recurring']]
    receipt_events = set(rng.sample(eligible, round(len(eligible) * rng.uniform(0.88, 0.94))))
    spending = defaultdict(int)
    snapshot_end = datetime.combine(as_of, datetime.max.time()).replace(microsecond=0)
    for index, event in enumerate(events):
        eid = index + 1
        gid, payer, category = event['group'], event['payer'], event['category']
        people = [u for u in members[gid] if u not in inactive and joined_dates[gid, u] < event['date']]
        participants = ([payer] if not event['recurring'] and rng.random() < 0.04 else
                        [payer] + rng.sample([u for u in people if u != payer], rng.randint(1, len(people) - 1)))
        owed, total = defaultdict(int), 0
        hours = {'Dining': [6, 8, 12, 13, 18, 19, 20, 22, 23], 'Travel': [0, 5, 7, 9, 12, 16, 19, 22],
                 'Groceries': list(range(7, 23)), 'Supplies': list(range(8, 20)), 'Utilities': list(range(24))}
        timestamp = datetime.combine(event['date'], datetime.min.time()) + timedelta(hours=rng.choice(hours[category]), minutes=rng.randrange(60), seconds=rng.randrange(60))
        if index in receipt_events:
            rid = len(rows['Receipts']) + 1
            lines = []
            for item_index in range(rng.randint(2, 6)):
                iid = len(rows['ReceiptItems']) + 1
                item_name = rng.choice(ITEMS[category])
                quantity = rng.choices([1, 2, 3], weights=[7, 2, 1])[0]
                unit = max(100, min(20000, int(rng.lognormvariate(7.2, 0.65))))
                cost = quantity * unit
                total += cost
                rows['ReceiptItems'].append((iid, rid, item_name, quantity, money(unit), category))
                claimants = participants if item_index == 0 else rng.sample(participants, rng.randint(1, len(participants)))
                for uid, cents in divide(cost, claimants).items():
                    owed[uid] += cents
                    rows['ItemAssignments'].append((iid, uid, money(cents)))
                lines.append(f'{quantity} x {item_name} @ {money(unit):.2f} = {money(cost):.2f}')
            raw = f'SYNTHETIC RECEIPT | {timestamp} | ' + ' | '.join(lines) + f' | TOTAL {money(total):.2f}'
            lag = (timedelta(minutes=rng.randint(2, 120)) if habits[payer]['organized'] and rng.random() < 0.85
                   else timedelta(hours=rng.randint(4, 240), minutes=rng.randrange(60)))
            parsed = timestamp + lag
            awaiting = parsed > snapshot_end or (event['date'] >= as_of - timedelta(days=7) and rng.random() < 0.2)
            rows['Receipts'].append((rid, eid, 'Synthetic ' + event['merchant'], None,
                hashlib.sha256(f'{seed}:{rid}:{raw}'.encode()).hexdigest(), None if awaiting else raw,
                None if awaiting else str(parsed)))
        else:
            total = event.get('amount') or max(1000, min(150000, int(rng.lognormvariate(9, 0.8))))
            if event['recurring']:
                participants = people
            owed.update(divide(total, participants))
        assert sum(owed.values()) == total
        has_location = not event['recurring'] and rng.random() < 0.96
        rows['Expenses'].append((eid, gid, payer, event['description'], money(total), category, str(timestamp),
            f'{rng.randint(10, 999)} {rng.choice(["Cedar", "Maple", "Willow", "Oak"])} Street, Fictional City' if has_location else None,
            Decimal(rng.randint(40050000, 40150000)) / 1000000 if has_location else None,
            -Decimal(rng.randint(88150000, 88250000)) / 1000000 if has_location else None))
        if event['date'] >= month_start(as_of):
            spending[gid, category] += total
        for uid, cents in sorted(owed.items()):
            rows['ExpenseSplits'].append((len(rows['ExpenseSplits']) + 1, eid, uid, money(cents)))
    make_payments(rows, members, habits, as_of, rng)
    for gid in members:
        for category in rng.sample(CATEGORIES, rng.randint(2, 4)):
            actual = spending[gid, category]
            limit = max(1000, int(actual * rng.uniform(0.6, 1.7))) if actual else rng.randint(5000, 30000)
            rows['Budgets'].append((len(rows['Budgets']) + 1, gid, category, money(limit),
                                   month_start(as_of).isoformat(), (month_start(as_of, 1) - timedelta(days=1)).isoformat()))
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--users', '--size', dest='users', type=int, default=100)
    parser.add_argument('--groups', type=int, default=40)
    parser.add_argument('--expenses', type=int, default=1600)
    parser.add_argument('--seed', type=int, help='Omit for fresh randomness; reuse the manifest seed to reproduce.')
    parser.add_argument('--as-of', type=date.fromisoformat, default=datetime.now(ZoneInfo('America/Chicago')).date())
    parser.add_argument('--output', type=Path, default=ROOT / 'generated' / 'synthetic_seed.sql')
    args = parser.parse_args()
    if not 10 <= args.users <= 500 or not 2 <= args.groups <= 100 or not 100 <= args.expenses <= 20000:
        parser.error('Use 10-500 users, 2-100 groups, and 100-20000 expenses.')
    seed = args.seed if args.seed is not None else secrets.randbits(63)
    try:
        rows = generate(args.users, seed, args.as_of, args.expenses, args.groups)
    except ValueError as error:
        parser.error(str(error))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('w', encoding='utf-8', newline='\n') as out:
        out.write('-- Fictional data only. Load once into an EMPTY schema. No deletes or schema changes.\n')
        out.write("SET NAMES utf8mb4;\nSET SESSION time_zone = '+00:00';\nSET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_BACKSLASH_ESCAPES,NO_ENGINE_SUBSTITUTION';\nSTART TRANSACTION;\n")
        for table, data in rows.items():
            columns = ', '.join(f'`{c}`' for c in COLUMNS[table].split(','))
            for start in range(0, len(data), 250):
                values = ',\n'.join('(' + ', '.join(map(sql_value, row)) + ')' for row in data[start:start + 250])
                out.write(f'INSERT INTO `{table}` ({columns}) VALUES\n{values};\n')
        out.write('COMMIT;\n')
    manifest = {'seed': seed, 'users': args.users, 'groups': args.groups, 'expenses': args.expenses, 'as_of': args.as_of.isoformat(), 'rows': {t: len(r) for t, r in rows.items()},
                'sha256': hashlib.sha256(args.output.read_bytes()).hexdigest(),
                'source': 'Entirely synthetic; no real people, receipts, or merchants.'}
    args.output.with_suffix('.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(json.dumps(manifest, indent=2))


if __name__ == '__main__':
    main()
