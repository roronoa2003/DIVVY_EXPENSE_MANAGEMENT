import unittest
from unittest.mock import patch

from fastapi import Response
from pydantic import ValidationError

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend import app as fastapi_app
from backend.api import dependencies as fastapi_common
from backend.api.routes import (
    auth as auth_routes,
    divpal as divpal_routes,
    expenses as expense_routes,
    groups as group_routes,
    invites as invite_routes,
    meta as meta_routes,
    payments as payment_routes,
    receipts as receipt_routes,
    reminders as reminder_routes,
)
from backend.core import auth as auth_service
from backend.core.errors import RequestError
from backend.services import (
    divpal as divpal_service,
    expenses as expense_service,
    groups as group_service,
    invites as invite_service,
    payments as payment_service,
    reminders as reminder_service,
    users,
)


class FastAPIRouteTests(unittest.TestCase):
    def test_fastapi_routes_are_registered(self):
        routes = {
            (route.path, method)
            for route in fastapi_app.app.routes
            if hasattr(route, 'methods')
            for method in route.methods
        }
        expected = {
            ('/api/meta', 'GET'),
            ('/api/demo-users', 'GET'),
            ('/api/groups', 'GET'),
            ('/api/groups/{gid}', 'GET'),
            ('/api/groups/{gid}/search', 'GET'),
            ('/api/groups/{gid}/report', 'GET'),
            ('/api/auth/me', 'GET'),
            ('/api/invites/token/{token}', 'GET'),
            ('/api/reminders', 'GET'),
            ('/api/reminders/notes', 'GET'),
            ('/api/reminders/digest-preview', 'GET'),
            ('/api/auth/signup', 'POST'),
            ('/api/auth/login', 'POST'),
            ('/api/auth/demo', 'POST'),
            ('/api/auth/logout', 'POST'),
            ('/api/groups', 'POST'),
            ('/api/groups/{gid}/payments', 'POST'),
            ('/api/groups/{gid}/expenses', 'POST'),
            ('/api/groups/{gid}/expenses/{eid}/update', 'POST'),
            ('/api/groups/{gid}/expenses/{eid}/delete', 'POST'),
            ('/api/groups/{gid}/receipts/analyze', 'POST'),
            ('/api/groups/{gid}/invites', 'POST'),
            ('/api/groups/{gid}/members/{member}/withdraw', 'POST'),
            ('/api/groups/{gid}/members/{member}/invite-link', 'POST'),
            ('/api/reminders/groups/{gid}', 'POST'),
            ('/api/reminders/digest', 'POST'),
            ('/api/reminders/digest-send', 'POST'),
            ('/api/divpal/chat', 'POST'),
        }
        self.assertTrue(expected.issubset(routes))

    def test_proxy_identity_requires_the_shared_secret(self):
        with patch.object(auth_service, 'proxy_secret', return_value='shared'):
            self.assertEqual(fastapi_common.current_user('shared', '42', None), 42)
            with self.assertRaises(RequestError) as caught:
                fastapi_common.current_user('wrong', '42', None)
        self.assertEqual(caught.exception.status, 401)

    def test_group_read_route_delegates_to_existing_query_logic(self):
        with patch.object(group_service, 'group_details', return_value={'expenses': []}) as query:
            result = group_routes.get_group('12', '2026-10', 42)
        self.assertEqual(result, {'expenses': []})
        query.assert_called_once_with(12, 42, '2026-10')

    def test_account_and_reminder_reads_use_the_signed_in_user(self):
        with patch.object(users, 'me', return_value={'user': {'id': 7}}) as get_me, \
                patch.object(reminder_service, 'reminders_route', side_effect=[
                    {'groups': [], 'digest': {}},
                    {'notes': []},
                    {'to': 'alex@example.com'},
                ]) as reminders:
            account = auth_routes.get_current_user(7)
            overview = reminder_routes.get_reminders(7)
            notes = reminder_routes.get_reminder_notes(7)
            preview = reminder_routes.get_digest_preview(7)
        self.assertEqual(account, {'user': {'id': 7}})
        self.assertEqual(overview, {'groups': [], 'digest': {}})
        self.assertEqual(notes, {'notes': []})
        self.assertEqual(preview, {'to': 'alex@example.com'})
        get_me.assert_called_once_with(7)
        self.assertEqual(
            reminders.call_args_list,
            [
                unittest.mock.call('GET', [], 7, None),
                unittest.mock.call('GET', ['notes'], 7, None),
                unittest.mock.call('GET', ['digest-preview'], 7, None),
            ],
        )

    def test_invite_preview_is_public_and_delegates_token_validation(self):
        with patch.object(invite_service, 'invite_preview', return_value={'group_name': 'Trip'}) as preview:
            result = invite_routes.get_invite_preview('signed-invite-token')
        self.assertEqual(result, {'group_name': 'Trip'})
        preview.assert_called_once_with('signed-invite-token')

    def test_demo_user_list_uses_direct_backend_query_when_enabled(self):
        sample_users = [{'id': 7, 'name': 'Sample User', 'group_count': 1}]
        with patch.object(fastapi_common, 'DEMO_LOGIN_ENABLED', True), \
                patch.object(fastapi_common, 'database_call', return_value=sample_users) as database_call:
            result = meta_routes.get_demo_users()
        self.assertEqual(result, {'users': sample_users})
        database_call.assert_called_once_with(users.sample_users)

    def test_invalid_group_ids_keep_backend_validation(self):
        with self.assertRaises(RequestError) as caught:
            group_routes.get_group('0', 'all', 42)
        self.assertEqual(caught.exception.status, 400)

    def test_payment_route_uses_authenticated_user_not_body_identity(self):
        payment = payment_routes.PaymentRequest(payee_id=8, amount='12.50')
        with patch.object(payment_service, 'create_payment', return_value={'id': 5}) as create:
            result = payment_routes.create_group_payment('4', payment, 7)
        self.assertEqual(result, {'id': 5})
        create.assert_called_once_with(4, {'payee_id': 8, 'amount': '12.50', 'user_id': 7})

    def test_payment_request_rejects_boolean_payee_id(self):
        with self.assertRaises(ValidationError):
            payment_routes.PaymentRequest(payee_id=True, amount='12.50')
        with self.assertRaises(ValidationError):
            payment_routes.PaymentRequest(payee_id=8, amount='12.50', user_id=999)

    def test_expense_route_uses_authenticated_user_for_basic_expense(self):
        expense = expense_routes.BasicExpenseCreateRequest(
            description='Lunch',
            amount='12.50',
            category='Dining',
            date='2026-12-03',
            participants=[7, 8],
        )
        with patch.object(expense_service, 'create_expense', return_value={'id': 5}) as create:
            result = expense_routes.create_group_expense('4', expense, 7)
        self.assertEqual(result, {'id': 5})
        create.assert_called_once_with(
            4,
            {
                'description': 'Lunch',
                'amount': '12.50',
                'category': 'Dining',
                'date': '2026-12-03',
                'participants': [7, 8],
                'user_id': 7,
            },
        )

    def test_detailed_expense_route_passes_authenticated_user_separately(self):
        expense = expense_routes.DetailedExpenseCreateRequest(
            description='Dinner',
            amount='12.50',
            category='Dining',
            date='2026-12-03',
            payer_id=8,
            splits=[expense_routes.ExpenseSplitRequest(user_id=7, amount='12.50')],
        )
        with patch.object(expense_service, 'create_detailed_expense', return_value={'id': 5}) as create:
            result = expense_routes.create_group_expense('4', expense, 7)
        self.assertEqual(result, {'id': 5})
        create.assert_called_once_with(
            4,
            7,
            {
                'description': 'Dinner',
                'amount': '12.50',
                'category': 'Dining',
                'date': '2026-12-03',
                'payer_id': 8,
                'splits': [{'user_id': 7, 'amount': '12.50'}],
            },
        )

    def test_scanned_expense_model_keeps_nested_receipt_data(self):
        expense = expense_routes.DetailedExpenseCreateRequest(
            description='Coffee',
            amount='5.00',
            category='Coffee & Cafes',
            date='2026-12-03',
            payer_id=7,
            receipt=expense_routes.ExpenseReceiptRequest(
                merchant='Cafe',
                ocr_text='Coffee 5.00',
                items=[
                    expense_routes.ReceiptItemRequest(
                        name='Coffee',
                        unit_price='5.00',
                        assignments=[expense_routes.ReceiptAssignmentRequest(user_id=7, amount='5.00')],
                    )
                ],
            ),
        )
        with patch.object(expense_service, 'create_detailed_expense', return_value={'id': 5}) as create:
            result = expense_routes.create_group_expense('4', expense, 7)
        self.assertEqual(result, {'id': 5})
        data = create.call_args.args[2]
        self.assertEqual(data['receipt']['items'][0]['assignments'], [{'user_id': 7, 'amount': '5.00'}])

    def test_expense_update_and_delete_use_path_ids_and_authenticated_user(self):
        expense = expense_routes.ExpenseUpdateRequest(
            description='Dinner',
            category='Dining',
            amount='25.00',
        )
        with patch.object(expense_service, 'update_expense', return_value={'id': 9}) as update, \
                patch.object(expense_service, 'delete_expense', return_value={'deleted': 9}) as delete:
            updated = expense_routes.update_group_expense('4', '9', expense, 7)
            deleted = expense_routes.delete_group_expense('4', '9', 7)
        self.assertEqual(updated, {'id': 9})
        self.assertEqual(deleted, {'deleted': 9})
        update.assert_called_once_with(
            4,
            9,
            7,
            {'description': 'Dinner', 'category': 'Dining', 'amount': '25.00'},
        )
        delete.assert_called_once_with(4, 9, 7)

    def test_expense_update_request_rejects_wrong_types_and_unknown_fields(self):
        with self.assertRaises(ValidationError):
            expense_routes.ExpenseUpdateRequest(
                description='Dinner',
                category='Dining',
                amount=25.00,
            )
        with self.assertRaises(ValidationError):
            expense_routes.ExpenseUpdateRequest(
                description='Dinner',
                category='Dining',
                amount='25.00',
                user_id=999,
            )

    def test_group_creation_uses_authenticated_user_and_request_model(self):
        request = group_routes.GroupCreateRequest(name='Trip', type='travel', emails=['a@example.com'])
        with patch.object(invite_service, 'create_group_with_invites', return_value={'id': 4}) as create:
            result = group_routes.create_group(request, 7)
        self.assertEqual(result, {'id': 4})
        create.assert_called_once_with(7, {'name': 'Trip', 'type': 'travel', 'emails': ['a@example.com']})

    def test_receipt_analysis_passes_model_data_and_authenticated_user(self):
        request = receipt_routes.ReceiptAnalysisRequest(
            text='Cafe 12.50',
            payer_id=7,
            participants=[7, 8],
            hints='Sam had coffee',
        )
        with patch.object(expense_service, 'analyze_receipt', return_value={'total': '12.50'}) as analyze:
            result = receipt_routes.analyze_group_receipt('4', request, 7)
        self.assertEqual(result, {'total': '12.50'})
        analyze.assert_called_once_with(4, 7, request.model_dump())

    def test_invite_emails_route_passes_typed_email_list(self):
        request = invite_routes.InviteEmailsRequest(emails=['a@example.com'])
        with patch.object(invite_service, 'invite_emails', return_value={'results': []}) as invite:
            result = invite_routes.invite_group_emails('4', request, 7)
        self.assertEqual(result, {'results': []})
        invite.assert_called_once_with(4, 7, ['a@example.com'])

    def test_reminder_patch_preserves_only_supplied_fields(self):
        request = reminder_routes.ReminderNoteRequest(done=False)
        with patch.object(reminder_service, 'reminders_route', return_value={'note': {'done': False}}) as save:
            result = reminder_routes.save_group_reminder('4', request, 7)
        self.assertEqual(result, {'note': {'done': False}})
        save.assert_called_once_with('POST', ['groups', '4'], 7, {'done': False})

    def test_digest_patch_preserves_explicit_false(self):
        request = reminder_routes.DigestSettingsRequest(enabled=False)
        with patch.object(reminder_service, 'reminders_route', return_value={'digest': {'enabled': False}}) as save:
            result = reminder_routes.save_digest_settings(request, 7)
        self.assertEqual(result, {'digest': {'enabled': False}})
        save.assert_called_once_with('POST', ['digest'], 7, {'enabled': False})

    def test_group_member_actions_use_path_ids_and_authenticated_user(self):
        with patch.object(invite_service, 'remove_pending_member', return_value={'ok': True}) as withdraw, \
                patch.object(invite_service, 'invite_link', return_value={'token': 'invite'}) as invite:
            withdrawn = invite_routes.withdraw_group_invite('4', '8', 7)
            link = invite_routes.create_member_invite_link('4', '8', 7)
        self.assertEqual(withdrawn, {'ok': True})
        self.assertEqual(link, {'token': 'invite'})
        withdraw.assert_called_once_with(4, 8, 7)
        invite.assert_called_once_with(4, 8, 7)

    def test_divpal_chat_uses_typed_message_and_authenticated_user(self):
        request = divpal_routes.DivpalChatRequest(
            message='What do I owe?',
            history=[divpal_routes.DivpalHistoryTurnRequest(role='user', text='Hi')],
        )
        with patch.object(divpal_service, 'divpal_chat', return_value={'reply': 'You owe $5.'}) as chat:
            result = divpal_routes.chat_with_divpal(request, 7)
        self.assertEqual(result, {'reply': 'You owe $5.'})
        chat.assert_called_once_with(7, request.model_dump())

    def test_signup_sets_a_session_cookie_and_returns_the_user(self):
        request = auth_routes.SignupRequest(name='Alex', email='alex@example.com', password='password123')
        response = Response()
        with patch.object(users, 'signup', return_value=7), \
                patch.object(users, 'me', return_value={'user': {'id': 7}}), \
                patch.object(auth_service, 'make_session', return_value='session-token'):
            result = auth_routes.signup_account(request, response)
        self.assertEqual(result, {'user': {'id': 7}})
        self.assertIn('divvy_session=session-token', response.headers['set-cookie'])

    def test_demo_login_is_disabled_by_default(self):
        request = auth_routes.DemoLoginRequest(user_id=7)
        with patch.object(fastapi_common, 'DEMO_LOGIN_ENABLED', False):
            with self.assertRaises(RequestError) as caught:
                auth_routes.login_demo_account(request, Response())
        self.assertEqual(caught.exception.status, 404)

    def test_database_os_error_becomes_service_unavailable(self):
        def fail():
            raise OSError('docker executable unavailable')

        with self.assertRaises(RequestError) as caught:
            fastapi_common.database_call(fail)
        self.assertEqual(caught.exception.status, 503)


if __name__ == '__main__':
    unittest.main()
