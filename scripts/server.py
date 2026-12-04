#!/usr/bin/env python3
"""Local Divvy demo: static frontend and a small MySQL-backed JSON API."""
import argparse
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import subprocess
from urllib.parse import parse_qs, urlparse
from http.cookies import SimpleCookie

from mysql.connector import Error as MySQLDatabaseError

if __package__:
    from . import auth, budget_alerts, database, db, divpal, receipts, reminders
    from . import server_common as shared
    from . import server_divpal as divpal_service
    from . import server_expenses as expense_service
    from . import server_reminders as reminder_service
    from . import server_users as user_service
    from .server_common import (
        ANALYZE_LIMITER,
        CATEGORIES,
        COOKIE,
        DEMO_LOGIN,
        DIVPAL_LIMITER,
        INVITED_MARK,
        LOGIN_LIMITER,
        MAIL_LIMITER,
        MYSQL_CONTAINER,
        RequestError,
        USER_LIST_SQL,
        WRITE_LOCK,
        _json_default,
        _run,
        month_range,
        money_amount,
        mysql,
        positive_id,
        require_member,
    )
    from .server_users import account, credentials, me, sample_users, signup, users
    from .server_groups import (
        activity_sql,
        balances_sql,
        create_group,
        group_balances,
        group_details,
        group_report,
        groups,
        validate_group,
    )
    from .server_payments import create_payment
    from .server_expenses import (
        _text,
        after_expense_saved,
        create_detailed_expense,
        create_expense,
        delete_expense,
        own_expense,
        search_expenses,
        update_expense,
        validate_detailed_expense,
        validate_expense,
    )
    from .server_invites import (
        clean_emails,
        create_group_with_invites,
        invite_emails,
        invite_link,
        invite_preview,
        remove_pending_member,
    )
    from .server_reminders import reminder_call
else:
    import auth
    import budget_alerts
    import database
    import db
    import divpal
    import receipts
    import reminders
    import server_common as shared
    import server_divpal as divpal_service
    import server_expenses as expense_service
    import server_reminders as reminder_service
    import server_users as user_service
    from server_common import (
        ANALYZE_LIMITER,
        CATEGORIES,
        COOKIE,
        DEMO_LOGIN,
        DIVPAL_LIMITER,
        INVITED_MARK,
        LOGIN_LIMITER,
        MAIL_LIMITER,
        MYSQL_CONTAINER,
        RequestError,
        USER_LIST_SQL,
        WRITE_LOCK,
        _json_default,
        _run,
        month_range,
        money_amount,
        mysql,
        positive_id,
        require_member,
    )
    from server_users import account, credentials, me, sample_users, signup, users
    from server_groups import (
        activity_sql,
        balances_sql,
        create_group,
        group_balances,
        group_details,
        group_report,
        groups,
        validate_group,
    )
    from server_payments import create_payment
    from server_expenses import (
        _text,
        after_expense_saved,
        create_detailed_expense,
        create_expense,
        delete_expense,
        own_expense,
        search_expenses,
        update_expense,
        validate_detailed_expense,
        validate_expense,
    )
    from server_invites import (
        clean_emails,
        create_group_with_invites,
        invite_emails,
        invite_link,
        invite_preview,
        remove_pending_member,
    )
    from server_reminders import reminder_call

FRONTEND = db.ROOT / 'frontend'


def login(data):
    user_service.LOGIN_LIMITER = LOGIN_LIMITER
    return user_service.login(data)


def demo_users():
    user_service.DEMO_LOGIN = DEMO_LOGIN
    return user_service.demo_users()


def demo_login(data):
    user_service.DEMO_LOGIN = DEMO_LOGIN
    return user_service.demo_login(data)


def analyze_receipt(gid, uid, data):
    expense_service.ANALYZE_LIMITER = ANALYZE_LIMITER
    return expense_service.analyze_receipt(gid, uid, data)


def reminders_route(method, segments, uid, data):
    reminder_service.MAIL_LIMITER = MAIL_LIMITER
    return reminder_service.reminders_route(method, segments, uid, data)


def divpal_chat(uid, data):
    divpal_service.DIVPAL_LIMITER = DIVPAL_LIMITER
    return divpal_service.divpal_chat(uid, data)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        # No request bodies or database connection settings in logs.
        pass

    def send_json(self, status, data, cookie=None):
        body = json.dumps(data, default=_json_default).encode()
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
        except (MySQLDatabaseError, subprocess.CalledProcessError, subprocess.TimeoutExpired, OSError):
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
    shared.DEMO_LOGIN = DEMO_LOGIN
    user_service.DEMO_LOGIN = DEMO_LOGIN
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
