"""Shared request configuration, authentication, and database-call helpers."""
import hmac
import os
from typing import Optional

from fastapi import Cookie, Header, Response
from pydantic import BaseModel, ConfigDict

from ..core import auth
from ..core.errors import RequestError
from ..core.settings import COOKIE

DEMO_LOGIN_ENABLED = os.environ.get('DIVVY_ALLOW_DEMO_LOGIN') == '1'


class RequestModel(BaseModel):
    model_config = ConfigDict(extra='forbid')


def database_call(operation, *args):
    try:
        return operation(*args)
    except OSError as error:
        raise RequestError(
            'Cannot reach the local database. Start it with: python3 database/scripts/db.py up',
            503,
        ) from error


def current_user(
    x_divvy_proxy_key: Optional[str] = Header(default=None),
    x_divvy_user: Optional[str] = Header(default=None),
    divvy_session: Optional[str] = Cookie(default=None, alias=COOKIE),
) -> int:
    if x_divvy_proxy_key:
        if not hmac.compare_digest(x_divvy_proxy_key, auth.proxy_secret()):
            raise RequestError('Please sign in.', 401)
        value = x_divvy_user or ''
        if value.isascii() and value.isdigit() and 0 < int(value) <= 2147483647:
            return int(value)
        raise RequestError('Please sign in.', 401)

    user_id = auth.read_session(divvy_session) if divvy_session else None
    if user_id is None:
        raise RequestError('Please sign in.', 401)
    return user_id


def set_session_cookie(response: Response, user_id: int):
    response.set_cookie(
        key=COOKIE,
        value=auth.make_session(user_id),
        path='/',
        httponly=True,
        samesite='strict',
        max_age=auth.SESSION_SECONDS,
    )
