from typing import List

from fastapi import APIRouter, Depends
from pydantic import StrictStr

from .. import dependencies as common
from ...core.validation import positive_id
from ...services import invites as invite_service

router = APIRouter()
group_router = APIRouter()


class InviteEmailsRequest(common.RequestModel):
    emails: List[StrictStr]


@router.get('/invites/token/{token}')
def get_invite_preview(token: str):
    return common.database_call(invite_service.invite_preview, token)


@group_router.post('/{gid}/invites', status_code=201)
def invite_group_emails(
    gid: str,
    request: InviteEmailsRequest,
    user_id: int = Depends(common.current_user),
):
    group_id = positive_id(gid, 'Group')
    return common.database_call(invite_service.invite_emails, group_id, user_id, request.emails)


@group_router.post('/{gid}/members/{member}/withdraw')
def withdraw_group_invite(gid: str, member: str, user_id: int = Depends(common.current_user)):
    group_id = positive_id(gid, 'Group')
    member_id = positive_id(member, 'Member')
    return common.database_call(invite_service.remove_pending_member, group_id, member_id, user_id)


@group_router.post('/{gid}/members/{member}/invite-link')
def create_member_invite_link(gid: str, member: str, user_id: int = Depends(common.current_user)):
    group_id = positive_id(gid, 'Group')
    member_id = positive_id(member, 'Member')
    return common.database_call(invite_service.invite_link, group_id, member_id, user_id)
