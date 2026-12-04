"""Account lookup, signup, password login, and sample-account operations."""
if __package__:
    from . import auth, database
    from .server_common import (
        DEMO_LOGIN,
        INVITED_MARK,
        LOGIN_LIMITER,
        RequestError,
        USER_LIST_SQL,
        WRITE_LOCK,
        positive_id,
    )
else:
    import auth
    import database
    from server_common import (
        DEMO_LOGIN,
        INVITED_MARK,
        LOGIN_LIMITER,
        RequestError,
        USER_LIST_SQL,
        WRITE_LOCK,
        positive_id,
    )


def users():
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(USER_LIST_SQL)
            user_rows = cursor.fetchall()
    finally:
        connection.close()
    return {'users': user_rows}


def account(uid):
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(
                '''SELECT user_id AS id,full_name AS name,email,
                    password_hash LIKE %s AS sample
                   FROM Users WHERE user_id=%s''',
                ('!disabled%', uid),
            )
            user = cursor.fetchone()
    finally:
        connection.close()
    return user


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
        with database.transaction() as connection:
            with connection.cursor(dictionary=True) as cursor:
                cursor.execute(
                    'SELECT user_id AS id,password_hash FROM Users WHERE email=%s',
                    (email,),
                )
                existing = cursor.fetchone()
                if existing and existing['password_hash'].startswith(INVITED_MARK):
                    # Claim the invited row so the new user keeps their existing group membership.
                    uid = existing['id']
                    cursor.execute(
                        '''UPDATE Users SET password_hash=%s,full_name=%s
                           WHERE user_id=%s AND password_hash LIKE %s''',
                        (auth.hash_password(password), name.strip(), uid, f'{INVITED_MARK}%'),
                    )
                elif existing:
                    raise RequestError('An account with this email already exists. Sign in instead.', 409)
                else:
                    cursor.execute(
                        'INSERT INTO Users(email,password_hash,full_name) VALUES(%s,%s,%s)',
                        (email, auth.hash_password(password), name.strip()),
                    )
                    uid = cursor.lastrowid
    return uid


def login(data):
    email, password = credentials(data)
    if LOGIN_LIMITER.blocked(email):
        raise RequestError('Too many attempts. Wait a few minutes and try again.', 429)
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute('SELECT user_id AS id,password_hash AS hash FROM Users WHERE email=%s', (email,))
            user = cursor.fetchone()
    finally:
        connection.close()
    # Hash even when the email is unknown so response time does not reveal which emails exist.
    if not auth.verify_password(password, user['hash'] if user else auth.hash_password('timing-equaliser')):
        LOGIN_LIMITER.hit(email)
        raise RequestError('Email or password is incorrect.', 401)
    LOGIN_LIMITER.reset(email)
    return user['id']


def sample_users():
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(
                '''SELECT u.user_id AS id,u.full_name AS name,COUNT(m.group_id) AS group_count
                   FROM Users u LEFT JOIN GroupMembers m USING(user_id)
                   WHERE u.password_hash LIKE %s
                   GROUP BY u.user_id,u.full_name
                   HAVING COUNT(m.group_id)>0 ORDER BY u.full_name''',
                ('!disabled%',),
            )
            users = cursor.fetchall()
    finally:
        connection.close()
    return users


def demo_users():
    if not DEMO_LOGIN:
        raise RequestError('Sample accounts are disabled on this server.', 404)
    return {'users': sample_users()}


def demo_login(data):
    if not DEMO_LOGIN:
        raise RequestError('Sample accounts are disabled on this server.', 404)
    uid = positive_id((data or {}).get('user_id'), 'Sample account')
    connection = database.get_connection()
    try:
        with connection.cursor(dictionary=True) as cursor:
            cursor.execute(
                'SELECT COUNT(*) AS n FROM Users WHERE user_id=%s AND password_hash LIKE %s',
                (uid, '!disabled%'),
            )
            ok = cursor.fetchone()['n']
    finally:
        connection.close()
    if not ok:
        raise RequestError('Only sample accounts can be opened without a password.', 403)
    return uid
