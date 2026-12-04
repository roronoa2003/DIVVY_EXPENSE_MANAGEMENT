from typing import List, Optional

from fastapi import APIRouter, Depends
from pydantic import StrictInt, StrictStr

from .. import dependencies as common
from ...core.validation import positive_id
from ...services import expenses as expense_service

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
    group_id = positive_id(gid, 'Group')
    return common.database_call(
        expense_service.analyze_receipt,
        group_id,
        user_id,
        request.model_dump(exclude_unset=True),
    )
