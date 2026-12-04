from fastapi import APIRouter, Depends, Response
from pydantic import StrictInt, StrictStr

from .. import dependencies as common
from ...core.errors import RequestError
from ...core.settings import COOKIE
from ...core.validation import positive_id
from ...services import users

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
    return common.database_call(users.me, user_id)


@router.post('/auth/signup', status_code=201)
def signup_account(request: SignupRequest, response: Response):
    user_id = common.database_call(users.signup, request.model_dump())
    user = common.database_call(users.me, user_id)
    common.set_session_cookie(response, user_id)
    return user


@router.post('/auth/login')
def login_account(request: CredentialsRequest, response: Response):
    user_id = common.database_call(users.login, request.model_dump())
    user = common.database_call(users.me, user_id)
    common.set_session_cookie(response, user_id)
    return user


@router.post('/auth/demo')
def login_demo_account(request: DemoLoginRequest, response: Response):
    if not common.DEMO_LOGIN_ENABLED:
        raise RequestError('Sample accounts are disabled on this server.', 404)
    user_id = positive_id(request.user_id, 'Sample account')
    user_id = common.database_call(users.demo_login, user_id, True)
    user = common.database_call(users.me, user_id)
    common.set_session_cookie(response, user_id)
    return user


@router.post('/auth/logout')
def logout_account(response: Response):
    response.delete_cookie(
        key=COOKIE,
        path='/',
        httponly=True,
        samesite='strict',
    )
    return {'ok': True}
