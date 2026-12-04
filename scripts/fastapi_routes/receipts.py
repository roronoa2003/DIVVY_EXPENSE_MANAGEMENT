from typing import List, Optional

from fastapi import APIRouter, Depends
from pydantic import StrictInt, StrictStr

from .. import fastapi_common as common, server as backend

router = APIRouter()


class ReceiptAnalysisRequest(common.RequestModel):
    text: StrictStr
    payer_id: Optional[StrictInt] = None
    participants: List[StrictInt]
    hints: Optional[StrictStr] = None


@router.post('/{gid}/receipts/analyze')
def analyze_group_receipt(
    gid: str,
    request: ReceiptAnalysisRequest,
    user_id: int = Depends(common.current_user),
):
    group_id = backend.positive_id(gid, 'Group')
    return common.database_call(backend.analyze_receipt, group_id, user_id, request.model_dump(exclude_unset=True))
