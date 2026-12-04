from typing import List

from fastapi import APIRouter, Depends
from pydantic import StrictStr

from .. import fastapi_common as common, server as backend

router = APIRouter()
group_router = APIRouter()


class InviteEmailsRequest(common.RequestModel):
    emails: List[StrictStr]


@router.get('/invites/token/{token}')
def get_invite_preview(token: str):
    return common.database_call(backend.invite_preview, token)


@group_router.post('/{gid}/invites', status_code=201)
def invite_group_emails(
    gid: str,
    request: InviteEmailsRequest,
    user_id: int = Depends(common.current_user),
):
    group_id = backend.positive_id(gid, 'Group')
    return common.database_call(backend.invite_emails, group_id, user_id, request.emails)


@group_router.post('/{gid}/members/{member}/withdraw')
def withdraw_group_invite(gid: str, member: str, user_id: int = Depends(common.current_user)):
    group_id = backend.positive_id(gid, 'Group')
    member_id = backend.positive_id(member, 'Member')
    return common.database_call(backend.remove_pending_member, group_id, member_id, user_id)


@group_router.post('/{gid}/members/{member}/invite-link')
def create_member_invite_link(gid: str, member: str, user_id: int = Depends(common.current_user)):
    group_id = backend.positive_id(gid, 'Group')
    member_id = backend.positive_id(member, 'Member')
    return common.database_call(backend.invite_link, group_id, member_id, user_id)
