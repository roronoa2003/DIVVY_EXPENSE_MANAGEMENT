from typing import List, Literal

from fastapi import APIRouter, Depends
from pydantic import Field, StrictStr

from .. import dependencies as common
from ...core.validation import positive_id
from ...services import expenses as expense_service
from ...services import groups as group_service
from ...services import invites as invite_service
from . import expenses, invites, payments, receipts

router = APIRouter(prefix='/groups')


class GroupCreateRequest(common.RequestModel):
    name: StrictStr
    type: Literal['friends', 'roommates', 'family', 'travel', 'project']
    emails: List[StrictStr] = Field(default_factory=list)


@router.get('')
def get_groups(user_id: int = Depends(common.current_user)):
    return common.database_call(group_service.groups, user_id)


@router.get('/{gid}')
def get_group(gid: str, month: str = 'all', user_id: int = Depends(common.current_user)):
    group_id = positive_id(gid, 'Group')
    return common.database_call(group_service.group_details, group_id, user_id, month)


@router.get('/{gid}/search')
def search_group(gid: str, q: str = '', user_id: int = Depends(common.current_user)):
    group_id = positive_id(gid, 'Group')
    return common.database_call(expense_service.search_expenses, group_id, user_id, q)


@router.get('/{gid}/report')
def get_group_report(gid: str, user_id: int = Depends(common.current_user)):
    group_id = positive_id(gid, 'Group')
    return common.database_call(group_service.group_report, group_id, user_id)


@router.post('', status_code=201)
def create_group(request: GroupCreateRequest, user_id: int = Depends(common.current_user)):
    return common.database_call(invite_service.create_group_with_invites, user_id, request.model_dump())


router.include_router(expenses.router)
router.include_router(invites.group_router)
router.include_router(payments.router)
router.include_router(receipts.router)
