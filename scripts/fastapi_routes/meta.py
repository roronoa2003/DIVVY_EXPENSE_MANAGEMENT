from fastapi import APIRouter

from .. import fastapi_common as common, receipts, server as backend

router = APIRouter()
health_router = APIRouter()


@health_router.get('/health')
def health():
    return {'status': 'ok'}


@router.get('/meta')
def get_meta():
    return {
        'categories': list(receipts.CATEGORIES),
        'ai_categorisation': bool(receipts.api_key()),
    }


@router.get('/demo-users')
def get_demo_users():
    if not common.DEMO_LOGIN_ENABLED:
        raise backend.RequestError('Sample accounts are disabled on this server.', 404)
    return {'users': common.database_call(backend.mysql, backend.SAMPLE_USERS_SQL)}
