from fastapi import APIRouter, Depends
from pydantic import StrictInt, StrictStr

from .. import dependencies as common
from ...core.validation import positive_id
from ...services import payments as payment_service

router = APIRouter()


class PaymentRequest(common.RequestModel):
    payee_id: StrictInt
    amount: StrictStr


@router.post('/{gid}/payments', status_code=201)
def create_group_payment(
    gid: str,
    payment: PaymentRequest,
    user_id: int = Depends(common.current_user),
):
    group_id = positive_id(gid, 'Group')
    data = payment.model_dump()
    data['user_id'] = user_id
    return common.database_call(payment_service.create_payment, group_id, data)
