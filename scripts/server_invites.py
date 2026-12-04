"""Email invitations and pending-member management."""
if __package__:
    from . import auth, database
    from .server_common import (
        INVITED_MARK,
        RequestError,
        WRITE_LOCK,
        positive_id,
        require_member,
    )
    from .server_groups import create_group
else:
    import auth
    import database
    from server_common import (
        INVITED_MARK,
        RequestError,
        WRITE_LOCK,
        positive_id,
        require_member,
    )
    from server_groups import create_group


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
            name = auth.display_name(email)
            with database.transaction() as connection:
                with connection.cursor(dictionary=True) as cursor:
                    cursor.execute(
                        '''SELECT u.user_id AS id,u.full_name AS name,
                            u.password_hash LIKE %s AS invited,
                            EXISTS(SELECT 1 FROM GroupMembers m
                                WHERE m.group_id=%s AND m.user_id=u.user_id) AS member
                           FROM Users u WHERE u.email=%s''',
                        (f'{INVITED_MARK}%', gid, email),
                    )
                    existing = cursor.fetchone()
                    if existing and existing['member']:
                        result = {'email': email, 'name': existing['name'], 'status': 'already_member'}
                    elif existing:
                        cursor.execute(
                            'INSERT INTO GroupMembers(group_id,user_id,role) VALUES(%s,%s,%s)',
                            (gid, existing['id'], 'member'),
                        )
                        result = {'email': email, 'name': existing['name'], 'status': 'added'}
                    else:
                        cursor.execute(
                            'INSERT INTO Users(email,password_hash,full_name) VALUES(%s,%s,%s)',
                            (email, INVITED_MARK, name),
                        )
                        invited_id = cursor.lastrowid
                        cursor.execute(
                            'INSERT INTO GroupMembers(group_id,user_id,role) VALUES(%s,%s,%s)',
                            (gid, invited_id, 'member'),
                        )
                        result = {'email': email, 'name': name, 'status': 'invited'}
            pending = not existing or bool(existing['invited'])
            result['pending_signup'] = bool(pending)
            if pending:
                result['token'] = auth.make_invite(email, gid)
            results.append(result)
    return {'results': results}


def remove_pending_member(gid, member_id, uid):
    """Withdraw an email invitation: only for people who never signed up and have no activity in the group."""
    require_member(gid, uid)
    with WRITE_LOCK:
        with database.transaction() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    f'''DELETE m FROM GroupMembers m JOIN Users u USING(user_id)
                        WHERE m.group_id=%s AND m.user_id=%s AND u.password_hash LIKE %s
                        AND NOT EXISTS (SELECT 1 FROM ExpenseSplits s JOIN Expenses e USING(expense_id)
                                        WHERE e.group_id=%s AND s.user_id=%s)
                        AND NOT EXISTS (SELECT 1 FROM Payments p
                                        WHERE p.group_id=%s AND %s IN (p.payer_id,p.payee_id))''',
                    (gid, member_id, f'{INVITED_MARK}%', gid, member_id, gid, member_id),
                )
                changed = cursor.rowcount
    if not changed:
        raise RequestError('Only pending invitations without any expenses can be withdrawn.', 409)
    return {'ok': True}


def invite_link(gid, member_id, uid):
    require_member(gid, uid)
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(
                '''SELECT u.email FROM GroupMembers m JOIN Users u USING(user_id)
                   WHERE m.group_id=%s AND m.user_id=%s AND u.password_hash LIKE %s''',
                (gid, member_id, f'{INVITED_MARK}%'),
            )
            invite = cursor.fetchone()
    finally:
        connection.close()
    if not invite:
        raise RequestError('That person has already joined.', 404)
    return {'token': auth.make_invite(invite['email'], gid)}


def invite_preview(token):
    data = auth.read_invite(token) if isinstance(token, str) and len(token) < 600 else None
    if not data:
        raise RequestError('This invitation link is not valid or has expired.', 404)
    gid = positive_id(data['gid'], 'Group')
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(
                '''SELECT g.group_name,g.group_type,
                    (SELECT COUNT(*) FROM GroupMembers m WHERE m.group_id=g.group_id) AS members,
                    EXISTS(SELECT 1 FROM Users u JOIN GroupMembers m USING(user_id)
                        WHERE m.group_id=g.group_id AND u.email=%s AND u.password_hash LIKE %s) AS pending_signup
                   FROM `Groups` g WHERE g.group_id=%s''',
                (data['email'], f'{INVITED_MARK}%', gid),
            )
            group = cursor.fetchone()
    finally:
        connection.close()
    if not group:
        raise RequestError('This group no longer exists.', 404)
    return {'email': data['email'], **group, 'pending_signup': bool(group['pending_signup'])}


def create_group_with_invites(uid, data):
    if not isinstance(data, dict):
        raise RequestError('Expected a JSON object.')
    emails = clean_emails(data.get('emails', []))
    result = create_group({'user_id': uid, 'name': data.get('name'), 'type': data.get('type'), 'members': []})
    added = invite_emails(result['id'], uid, emails)['results'] if emails else []
    return {'id': result['id'], 'invites': added}
