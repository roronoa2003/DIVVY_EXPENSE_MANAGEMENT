from fastapi import APIRouter, Depends
from pydantic import StrictInt, StrictStr

from .. import fastapi_common as common, server as backend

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
    group_id = backend.positive_id(gid, 'Group')
    data = payment.model_dump()
    data['user_id'] = user_id
    return common.database_call(backend.create_payment, group_id, data)
