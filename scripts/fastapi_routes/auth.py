from fastapi import APIRouter, Depends, Response
from pydantic import StrictInt, StrictStr

from .. import fastapi_common as common, server as backend

router = APIRouter()


class CredentialsRequest(common.RequestModel):
    email: StrictStr
    password: StrictStr


class SignupRequest(CredentialsRequest):
    name: StrictStr


class DemoLoginRequest(common.RequestModel):
    user_id: StrictInt


@router.get('/auth/me')
def get_current_user(user_id: int = Depends(common.current_user)):
    return common.database_call(backend.me, user_id)


@router.post('/auth/signup', status_code=201)
def signup_account(request: SignupRequest, response: Response):
    user_id = common.database_call(backend.signup, request.model_dump())
    user = common.database_call(backend.me, user_id)
    common.set_session_cookie(response, user_id)
    return user


@router.post('/auth/login')
def login_account(request: CredentialsRequest, response: Response):
    user_id = common.database_call(backend.login, request.model_dump())
    user = common.database_call(backend.me, user_id)
    common.set_session_cookie(response, user_id)
    return user


@router.post('/auth/demo')
def login_demo_account(request: DemoLoginRequest, response: Response):
    if not common.DEMO_LOGIN_ENABLED:
        raise backend.RequestError('Sample accounts are disabled on this server.', 404)
    user_id = backend.positive_id(request.user_id, 'Sample account')
    rows = common.database_call(
        backend.mysql,
        f"SELECT JSON_OBJECT('n',COUNT(*)) FROM Users WHERE user_id={user_id} AND password_hash LIKE '!disabled%';",
    )
    if not rows[0]['n']:
        raise backend.RequestError('Only sample accounts can be opened without a password.', 403)
    user = common.database_call(backend.me, user_id)
    common.set_session_cookie(response, user_id)
    return user


@router.post('/auth/logout')
def logout_account(response: Response):
    response.delete_cookie(
        key=backend.COOKIE,
        path='/',
        httponly=True,
        samesite='strict',
    )
    return {'ok': True}
