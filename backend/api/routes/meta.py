from fastapi import APIRouter

from .. import dependencies as common
from ...core.errors import RequestError
from ...integrations import receipts
from ...services.users import sample_users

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
        raise RequestError('Sample accounts are disabled on this server.', 404)
    return {'users': common.database_call(sample_users)}
