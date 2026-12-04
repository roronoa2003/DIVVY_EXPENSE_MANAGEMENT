from typing import Literal, Optional

from fastapi import APIRouter, Depends
from pydantic import StrictBool, StrictInt, StrictStr

from .. import dependencies as common
from ...core.validation import positive_id
from ...services import reminders as reminder_service

router = APIRouter()


class ReminderNoteRequest(common.RequestModel):
    text: Optional[StrictStr] = None
    remind_at: Optional[StrictStr] = None
    color: Optional[Literal['yellow', 'pink', 'mint', 'blue', 'orange', 'lavender']] = None
    done: Optional[StrictBool] = None


class DigestSettingsRequest(common.RequestModel):
    enabled: Optional[StrictBool] = None
    weekday: Optional[StrictInt] = None
    time: Optional[StrictStr] = None
    budget_alerts: Optional[StrictBool] = None


@router.get('/reminders')
def get_reminders(user_id: int = Depends(common.current_user)):
    return common.database_call(reminder_service.reminders_route, 'GET', [], user_id, None)


@router.get('/reminders/notes')
def get_reminder_notes(user_id: int = Depends(common.current_user)):
    return common.database_call(reminder_service.reminders_route, 'GET', ['notes'], user_id, None)


@router.get('/reminders/digest-preview')
def get_digest_preview(user_id: int = Depends(common.current_user)):
    return common.database_call(reminder_service.reminders_route, 'GET', ['digest-preview'], user_id, None)


@router.post('/reminders/groups/{gid}')
def save_group_reminder(
    gid: str,
    request: ReminderNoteRequest,
    user_id: int = Depends(common.current_user),
):
    group_id = positive_id(gid, 'Group')
    data = request.model_dump(exclude_unset=True)
    return common.database_call(
        reminder_service.reminders_route,
        'POST',
        ['groups', str(group_id)],
        user_id,
        data,
    )


@router.post('/reminders/digest')
def save_digest_settings(
    request: DigestSettingsRequest,
    user_id: int = Depends(common.current_user),
):
    data = request.model_dump(exclude_unset=True)
    return common.database_call(reminder_service.reminders_route, 'POST', ['digest'], user_id, data)


@router.post('/reminders/digest-send')
def send_digest(user_id: int = Depends(common.current_user)):
    return common.database_call(reminder_service.reminders_route, 'POST', ['digest-send'], user_id, {})
