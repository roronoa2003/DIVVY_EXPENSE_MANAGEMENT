from typing import List, Literal

from fastapi import APIRouter, Depends
from pydantic import Field, StrictStr

from .. import fastapi_common as common, server as backend

router = APIRouter()


class DivpalHistoryTurnRequest(common.RequestModel):
    role: Literal['user', 'assistant']
    text: StrictStr


class DivpalChatRequest(common.RequestModel):
    message: StrictStr
    history: List[DivpalHistoryTurnRequest] = Field(default_factory=list)


@router.post('/divpal/chat')
def chat_with_divpal(
    request: DivpalChatRequest,
    user_id: int = Depends(common.current_user),
):
    return common.database_call(backend.divpal_chat, user_id, request.model_dump())
