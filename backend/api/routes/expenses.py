from typing import List, Optional, Union

from fastapi import APIRouter, Depends
from pydantic import StrictFloat, StrictInt, StrictStr

from .. import dependencies as common
from ...core.validation import positive_id
from ...services import expenses as expense_service

router = APIRouter()
MoneyAmount = Union[StrictStr, StrictInt, StrictFloat]


class ExpenseUpdateRequest(common.RequestModel):
    description: StrictStr
    category: StrictStr
    amount: StrictStr


class BasicExpenseCreateRequest(common.RequestModel):
    description: StrictStr
    amount: MoneyAmount
    category: StrictStr
    date: StrictStr
    participants: List[StrictInt]


class ExpenseSplitRequest(common.RequestModel):
    user_id: StrictInt
    amount: MoneyAmount


class ReceiptAssignmentRequest(common.RequestModel):
    user_id: StrictInt
    amount: MoneyAmount


class ReceiptItemRequest(common.RequestModel):
    name: StrictStr
    quantity: StrictInt = 1
    unit_price: MoneyAmount
    category: Optional[StrictStr] = None
    assignments: List[ReceiptAssignmentRequest]


class ExpenseReceiptRequest(common.RequestModel):
    merchant: StrictStr = ''
    ocr_text: StrictStr = ''
    items: List[ReceiptItemRequest]


class DetailedExpenseCreateRequest(common.RequestModel):
    description: StrictStr
    amount: MoneyAmount
    category: StrictStr
    date: StrictStr
    payer_id: Optional[StrictInt] = None
    splits: Optional[List[ExpenseSplitRequest]] = None
    receipt: Optional[ExpenseReceiptRequest] = None


@router.post('/{gid}/expenses', status_code=201)
def create_group_expense(
    gid: str,
    expense: Union[BasicExpenseCreateRequest, DetailedExpenseCreateRequest],
    user_id: int = Depends(common.current_user),
):
    group_id = positive_id(gid, 'Group')
    if isinstance(expense, DetailedExpenseCreateRequest):
        data = expense.model_dump(exclude_unset=True)
        return common.database_call(expense_service.create_detailed_expense, group_id, user_id, data)
    data = expense.model_dump()
    data['user_id'] = user_id
    return common.database_call(expense_service.create_expense, group_id, data)


@router.post('/{gid}/expenses/{eid}/update')
def update_group_expense(
    gid: str,
    eid: str,
    expense: ExpenseUpdateRequest,
    user_id: int = Depends(common.current_user),
):
    group_id = positive_id(gid, 'Group')
    expense_id = positive_id(eid, 'Expense')
    return common.database_call(
        expense_service.update_expense,
        group_id,
        expense_id,
        user_id,
        expense.model_dump(),
    )


@router.post('/{gid}/expenses/{eid}/delete')
def delete_group_expense(gid: str, eid: str, user_id: int = Depends(common.current_user)):
    group_id = positive_id(gid, 'Group')
    expense_id = positive_id(eid, 'Expense')
    return common.database_call(expense_service.delete_expense, group_id, expense_id, user_id)
