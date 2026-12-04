#!/usr/bin/env python3
"""Password hashing and signed session tokens for the Divvy API. Standard library only."""
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import time

SECRET_FILE = Path(__file__).resolve().parents[2] / '.divvy_secret'
PROXY_SECRET_FILE = Path(__file__).resolve().parents[2] / '.divvy_proxy_secret'
SESSION_SECONDS = 7 * 24 * 3600
EMAIL_RE = re.compile(r'^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$')
PBKDF2_ITERATIONS = 600_000  # OWASP 2023 guidance for PBKDF2-HMAC-SHA256


def secret_key():
    """A per-installation signing key, created on first use and readable only by this user."""
    if not SECRET_FILE.exists():
        fd = os.open(SECRET_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w') as out:
            out.write(secrets.token_hex(32))
    return bytes.fromhex(SECRET_FILE.read_text().strip())


def proxy_secret():
    """Shared secret that lets the Next.js server (Auth.js) assert the signed-in user to this API."""
    if not PROXY_SECRET_FILE.exists():
        fd = os.open(PROXY_SECRET_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w') as out:
            out.write(secrets.token_hex(32))
    return PROXY_SECRET_FILE.read_text().strip()


def hash_password(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode(), salt, PBKDF2_ITERATIONS)
    return f'pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}'


def verify_password(password, stored):
    try:
        scheme, iterations, salt, digest = stored.split('$')
        if scheme != 'pbkdf2_sha256':
            return False
        actual = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), int(iterations))
        return hmac.compare_digest(actual.hex(), digest)
    except (ValueError, AttributeError, TypeError):
        # Disabled sample accounts, invited placeholders and malformed hashes never verify.
        return False


def _b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()


def _unb64(text):
    return base64.urlsafe_b64decode(text + '=' * (-len(text) % 4))


def make_signed(payload, ttl, key=None, now=None):
    body = _b64(json.dumps({**payload, 'exp': int((time.time() if now is None else now) + ttl)}).encode())
    sig = _b64(hmac.new(key or secret_key(), body.encode(), hashlib.sha256).digest())
    return f'{body}.{sig}'


def read_signed(token, key=None, now=None):
    """Return the payload of a valid, unexpired token, else None."""
    try:
        body, sig = token.split('.')
        expected = _b64(hmac.new(key or secret_key(), body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        data = json.loads(_unb64(body))
        return data if data['exp'] >= (time.time() if now is None else now) else None
    except (ValueError, KeyError, TypeError, AttributeError):
        return None


def make_session(user_id, key=None, now=None):
    return make_signed({'uid': int(user_id), 'kind': 'session'}, SESSION_SECONDS, key, now)


def read_session(token, key=None, now=None):
    data = read_signed(token, key, now)
    try:
        uid = int(data['uid']) if data and data.get('kind') == 'session' else 0
    except (KeyError, TypeError, ValueError):
        return None
    return uid if uid > 0 else None


INVITE_SECONDS = 30 * 24 * 3600


def make_invite(email, group_id, key=None, now=None):
    return make_signed({'email': email, 'gid': int(group_id), 'kind': 'invite'}, INVITE_SECONDS, key, now)


def read_invite(token, key=None, now=None):
    data = read_signed(token, key, now)
    return data if data and data.get('kind') == 'invite' else None


def display_name(email):
    local = email.split('@')[0]
    return ' '.join(part.capitalize() for part in re.split(r'[._+-]+', local) if part)[:100] or email[:100]


def normalize_email(value):
    if not isinstance(value, str):
        return None
    email = value.strip().lower()
    return email if len(email) <= 255 and EMAIL_RE.match(email) else None


class RateLimiter:
    """In-memory sliding window, e.g. 10 failed logins per email per 15 minutes."""

    def __init__(self, limit=10, window=900):
        self.limit, self.window, self.hits = limit, window, {}

    def blocked(self, key, now=None):
        now = time.time() if now is None else now
        recent = [t for t in self.hits.get(key, []) if now - t < self.window]
        self.hits[key] = recent
        return len(recent) >= self.limit

    def hit(self, key, now=None):
        self.hits.setdefault(key, []).append(time.time() if now is None else now)

    def reset(self, key):
        self.hits.pop(key, None)
