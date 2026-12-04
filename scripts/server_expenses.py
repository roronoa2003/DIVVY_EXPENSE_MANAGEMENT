"""Expense CRUD, splits, receipt analysis, and expense validation."""
from datetime import date
from decimal import Decimal

if __package__:
    from . import budget_alerts, database, divpal, receipts, reminders
    from .server_common import (
        ANALYZE_LIMITER,
        CATEGORIES,
        RequestError,
        WRITE_LOCK,
        money_amount,
        mysql,
        positive_id,
        require_member,
    )
else:
    import budget_alerts
    import database
    import divpal
    import receipts
    import reminders
    from server_common import (
        ANALYZE_LIMITER,
        CATEGORIES,
        RequestError,
        WRITE_LOCK,
        money_amount,
        mysql,
        positive_id,
        require_member,
    )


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
        connection = database.get_connection()
        try:
            with connection.cursor(dictionary=True) as cursor:
                cursor.execute(
                    '''SELECT user_id AS id,DATE_FORMAT(joined_at,'%Y-%m-%d') AS joined
                       FROM GroupMembers WHERE group_id=%s''',
                    (gid,),
                )
                members = cursor.fetchall()
        finally:
            connection.close()
        joined = {m['id']: m['joined'] for m in members}
        if any(person not in joined for person, _ in shares):
            raise RequestError('All participants must belong to this group.')
        if any(day < joined[person] for person in {uid} | {p for p, _ in shares}):
            raise RequestError('The expense date must be on or after everyone joined the group.')
        with database.transaction() as connection:
            with connection.cursor() as cursor:
                cursor.execute('SELECT group_id FROM `Groups` WHERE group_id=%s FOR UPDATE', (gid,))
                cursor.fetchone()
                cursor.execute(
                    '''INSERT INTO Expenses(group_id,payer_id,description,total_amount,category_name,expense_date)
                       VALUES(%s,%s,%s,%s,%s,%s)''',
                    (gid, uid, description, amount, category, day + ' 23:59:59'),
                )
                expense_id = cursor.lastrowid
                cursor.executemany(
                    'INSERT INTO ExpenseSplits(expense_id,user_id,amount_owed) VALUES (%s,%s,%s)',
                    [(expense_id, person, share) for person, share in shares],
                )
    after_expense_saved(gid)
    return {'id': expense_id}


def search_expenses(gid, uid, term):
    """Keyword search done in SQL: description, category, who paid, or an item on a scanned receipt."""
    require_member(gid, uid)
    term = (term or '').strip()[:60]
    if not term:
        return []
    like = term.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
    pattern = f'%{like}%'
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(
                '''SELECT e.expense_id AS id,e.description,e.total_amount AS amount,
                    e.category_name AS category,DATE_FORMAT(e.expense_date,'%Y-%m-%d') AS date,
                    u.full_name AS payer,e.payer_id,
                    (SELECT COUNT(*) FROM ExpenseSplits s WHERE s.expense_id=e.expense_id) AS participants,
                    COALESCE((SELECT SUM(s.amount_owed) FROM ExpenseSplits s
                        WHERE s.expense_id=e.expense_id AND s.user_id=%s),0) AS your_share
                FROM Expenses e LEFT JOIN Users u ON u.user_id=e.payer_id
                WHERE e.group_id=%s AND (e.description LIKE %s OR e.category_name LIKE %s
                    OR u.full_name LIKE %s
                    OR EXISTS (SELECT 1 FROM Receipts r JOIN ReceiptItems i ON i.receipt_id=r.receipt_id
                               WHERE r.expense_id=e.expense_id AND i.item_name LIKE %s))
                ORDER BY e.expense_date DESC,e.expense_id DESC LIMIT 100''',
                (uid, gid, pattern, pattern, pattern, pattern),
            )
            rows = cursor.fetchall()
    finally:
        connection.close()
    return rows


def own_expense(gid, eid, uid):
    """Only the person who paid can change or remove an expense."""
    require_member(gid, uid)
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(
                '''SELECT payer_id AS payer,total_amount AS amount,
                    EXISTS(SELECT 1 FROM Receipts r WHERE r.expense_id=e.expense_id) AS has_receipt
                FROM Expenses e WHERE expense_id=%s AND group_id=%s''',
                (eid, gid),
            )
            found = cursor.fetchone()
    finally:
        connection.close()
    if not found:
        raise RequestError('That expense no longer exists.', 404)
    if found['payer'] != uid:
        raise RequestError('Only the person who paid can change this expense.', 403)
    return found


def update_expense(gid, eid, uid, data):
    description = data.get('description')
    if not isinstance(description, str) or not 1 <= len(description.strip()) <= 255:
        raise RequestError('Enter a description between 1 and 255 characters.')
    if data.get('category') not in CATEGORIES:
        raise RequestError('Choose one of the available categories.')
    amount = money_amount(data.get('amount'))
    with WRITE_LOCK:
        current = own_expense(gid, eid, uid)
        connection = database.get_connection()
        try:
            with connection.cursor(dictionary=True) as cursor:
                cursor.execute('SELECT user_id AS uid FROM ExpenseSplits WHERE expense_id=%s', (eid,))
                people = sorted(row['uid'] for row in cursor.fetchall())
        finally:
            connection.close()
        new_shares = None
        if amount != Decimal(str(current['amount'])):
            if current['has_receipt']:
                raise RequestError('The amount of a scanned bill cannot be changed. Delete it and add it again.')
            cents = int(amount * 100)
            if not people or cents < len(people):
                raise RequestError('The amount must cover at least one cent per person.')
            base, extra = divmod(cents, len(people))
            new_shares = [
                (eid, person, Decimal(base + (index < extra)) / 100)
                for index, person in enumerate(people)
            ]
        with database.transaction() as connection:
            with connection.cursor() as cursor:
                cursor.execute('SELECT group_id FROM `Groups` WHERE group_id=%s FOR UPDATE', (gid,))
                cursor.fetchone()
                cursor.execute(
                    '''UPDATE Expenses SET description=%s,category_name=%s,total_amount=%s
                       WHERE expense_id=%s''',
                    (description.strip(), data['category'], amount, eid),
                )
                if new_shares is not None:
                    cursor.execute('DELETE FROM ExpenseSplits WHERE expense_id=%s', (eid,))
                    cursor.executemany(
                        'INSERT INTO ExpenseSplits(expense_id,user_id,amount_owed) VALUES (%s,%s,%s)',
                        new_shares,
                    )
    after_expense_saved(gid)
    return {'id': eid}


def delete_expense(gid, eid, uid):
    with WRITE_LOCK:
        own_expense(gid, eid, uid)
        # The splits go by the foreign key cascade, a scanned receipt by trg_expenses_before_delete.
        with database.transaction() as connection:
            with connection.cursor() as cursor:
                cursor.execute('SELECT group_id FROM `Groups` WHERE group_id=%s FOR UPDATE', (gid,))
                cursor.fetchone()
                cursor.execute('DELETE FROM Expenses WHERE expense_id=%s', (eid,))
    return {'deleted': eid}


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
        connection = database.get_connection()
        try:
            with connection.cursor(dictionary=True) as cursor:
                cursor.execute(
                    '''SELECT user_id AS id,DATE_FORMAT(joined_at,'%Y-%m-%d') AS joined
                       FROM GroupMembers WHERE group_id=%s''',
                    (gid,),
                )
                members = cursor.fetchall()
        finally:
            connection.close()
        joined = {m['id']: m['joined'] for m in members}
        people = {e['payer']} | {p for p, _ in e['splits']}
        if any(p not in joined for p in people):
            raise RequestError('The payer and everyone sharing must belong to this group.')
        if any(e['day'] < joined[p] for p in people):
            raise RequestError('The expense date must be on or after everyone joined the group.')
        # A bill dated today is stamped "now" so parsed_at is never before the purchase.
        with database.transaction() as connection:
            with connection.cursor() as cursor:
                cursor.execute('SELECT group_id FROM `Groups` WHERE group_id=%s FOR UPDATE', (gid,))
                cursor.fetchone()
                cursor.execute(
                    '''INSERT INTO Expenses(group_id,payer_id,description,total_amount,category_name,expense_date)
                       VALUES(%s,%s,%s,%s,%s,LEAST(%s,CURRENT_TIMESTAMP))''',
                    (gid, e['payer'], e['description'], e['amount'], e['category'], e['day'] + ' 23:59:59'),
                )
                expense_id = cursor.lastrowid
                cursor.executemany(
                    'INSERT INTO ExpenseSplits(expense_id,user_id,amount_owed) VALUES (%s,%s,%s)',
                    [(expense_id, person, amount) for person, amount in e['splits']],
                )
                receipt_id = None
                if e['receipt']:
                    receipt = e['receipt']
                    cursor.execute(
                        '''INSERT INTO Receipts(expense_id,merchant_name,image_url,layout_hash,ocr_raw_text,parsed_at)
                           VALUES(%s,%s,NULL,%s,%s,CURRENT_TIMESTAMP)''',
                        (expense_id, receipt['merchant'] or None, receipt['hash'], receipt['ocr_text'] or None),
                    )
                    receipt_id = cursor.lastrowid
                    for item in e['items']:
                        cursor.execute(
                            '''INSERT INTO ReceiptItems(receipt_id,item_name,quantity,unit_price,category_name)
                               VALUES(%s,%s,%s,%s,%s)''',
                            (receipt_id, item['name'], item['qty'], item['price'], item['category']),
                        )
                        item_id = cursor.lastrowid
                        cursor.executemany(
                            'INSERT INTO ItemAssignments(item_id,user_id,amount_assigned) VALUES (%s,%s,%s)',
                            [(item_id, person, amount) for person, amount in item['alloc']],
                        )
    after_expense_saved(gid)
    return {'id': expense_id, 'receipt_id': receipt_id}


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
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(
                '''SELECT u.user_id AS id,u.full_name AS name
                   FROM GroupMembers m JOIN Users u USING(user_id) WHERE m.group_id=%s''',
                (gid,),
            )
            members = {member['id']: member for member in cursor.fetchall()}
    finally:
        connection.close()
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
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(
                '''SELECT e.expense_id AS expense_id,e.description,
                    DATE_FORMAT(e.expense_date,'%Y-%m-%d') AS date,e.total_amount AS amount
                   FROM Receipts r JOIN Expenses e USING(expense_id)
                   WHERE e.group_id=%s AND r.layout_hash=%s LIMIT 1''',
                (gid, receipts.layout_hash(text)),
            )
            duplicate = cursor.fetchone()
    finally:
        connection.close()
    return {**result, 'payer_id': payer, 'model': model, 'duplicate_of': duplicate,
            'categories': list(CATEGORIES)}
