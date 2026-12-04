from datetime import datetime
from decimal import Decimal
from pathlib import Path
import json
import os
import stat
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.core import auth
from backend.core.errors import RequestError
from backend.integrations import reminders
from backend.services import reminders as reminder_service

SUNDAY_EVE = datetime(2026, 12, 6, 18, 5)   # Sunday 2026-12-06 18:05
MONDAY = datetime(2026, 11, 30, 9, 0)


def fake_mysql(uid=1, email='ann@example.com', balances=None):
    """A tiny stand-in for the database: Ann is in two groups, owes in one."""
    balances = balances or {10: {1: '-24.50', 2: '20.00', 3: '4.50'}, 11: {1: '3.00', 2: '-3.00'}}

    def run(sql):
        if 'FROM Users WHERE user_id=' in sql:
            return [{'id': uid, 'name': 'Ann Lee', 'email': email}]
        if 'FROM `Groups` g JOIN GroupMembers m' in sql:
            return [{'id': 10, 'name': 'Flat 4B', 'type': 'roommates', 'members': 3},
                    {'id': 11, 'name': 'Road trip', 'type': 'travel', 'members': 2}]
        if 'WITH activity' in sql:
            names = {1: 'Ann Lee', 2: 'Bo Chan', 3: 'Cy Doe'}
            return [{'group_id': g, 'user_id': u, 'name': names[u], 'balance': float(b)} for g, rows in balances.items() for u, b in rows.items()]
        if 'FROM ExpenseSplits s JOIN Expenses e' in sql:
            return [{'group_id': 10, 'description': 'Electric <bill>', 'category': 'Utilities', 'date': '2026-12-01', 'amount': 80, 'payer': 'Bo Chan', 'share': 26.67}]
        if 'FROM `Groups` g' in sql and 'g.group_id IN' in sql:
            return [{'id': 10, 'name': 'Flat 4B'}]
        raise AssertionError('unexpected SQL: ' + sql[:80])
    return run


class StoreCase(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / 'reminders.json'

    def tearDown(self):
        self.dir.cleanup()


class ValidationTests(unittest.TestCase):
    def test_note_validation(self):
        ok = reminders.validate_note({'text': '  pay Bo  ', 'remind_at': '2026-12-06T18:00', 'color': 'pink', 'done': True})
        self.assertEqual(ok, {'text': 'pay Bo', 'remind_at': '2026-12-06T18:00', 'color': 'pink', 'done': True})
        self.assertIsNone(reminders.validate_note({'remind_at': ''})['remind_at'])
        for bad in ({}, [], {'text': 'x' * 281}, {'text': 5}, {'remind_at': '2026-13-40T99:99'}, {'remind_at': 'tomorrow'},
                    {'remind_at': '1999-01-01T00:00'}, {'color': 'neon'}, {'done': 'yes'}):
            with self.subTest(bad=bad), self.assertRaises(reminders.ReminderError):
                reminders.validate_note(bad)

    def test_digest_validation(self):
        self.assertEqual(reminders.validate_digest({'weekday': 4, 'time': '17:30', 'enabled': False}),
                         {'weekday': 4, 'time': '17:30', 'enabled': False})
        for bad in ({}, {'weekday': 7}, {'weekday': True}, {'weekday': '1'}, {'time': '6pm'}, {'time': '24:00'}, {'enabled': 1}):
            with self.subTest(bad=bad), self.assertRaises(reminders.ReminderError):
                reminders.validate_digest(bad)


class MoneyTests(unittest.TestCase):
    def test_pay_plan_covers_the_debt_largest_creditor_first(self):
        plan = reminders.pay_plan(Decimal('-181.09'), [('Quinn', Decimal('14.82')), ('Sam', Decimal('166.27')), ('Zed', Decimal('5'))])
        self.assertEqual([(p['name'], p['amount']) for p in plan], [('Sam', Decimal('166.27')), ('Quinn', Decimal('14.82'))])
        self.assertEqual(sum(p['amount'] for p in plan), Decimal('181.09'))
        self.assertEqual(reminders.pay_plan(Decimal('5.00'), [('Sam', Decimal('9'))]), [])
        self.assertEqual(reminders.pay_plan(Decimal('-3'), [('Sam', Decimal('9'))])[0]['amount'], Decimal('3'))

    def test_real_email_detection(self):
        self.assertTrue(reminders.is_real_email('ann@gmail.com'))
        for fake in ('synthetic0001@example.invalid', 'x@y.test', '', 'nope'):
            self.assertFalse(reminders.is_real_email(fake))


class StorageTests(StoreCase):
    def test_notes_persist_privately_and_atomically(self):
        reminders.save_note(1, 10, {'text': 'pay Bo', 'color': 'mint'}, path=self.path, now=MONDAY)
        reminders.save_note(1, 10, {'done': True}, path=self.path, now=MONDAY)  # merges, keeps the text
        data = json.loads(self.path.read_text())
        self.assertEqual(data['users']['1']['notes']['10'], {'text': 'pay Bo', 'color': 'mint', 'done': True})
        self.assertEqual(stat.S_IMODE(os.stat(self.path).st_mode), 0o600)
        self.assertEqual([p.name for p in self.path.parent.iterdir() if p.suffix == '' and 'reminders' in p.name and '.lock' not in p.name], [])

    def test_corrupt_store_is_treated_as_empty(self):
        self.path.write_text('{not json')
        self.assertEqual(reminders.read_store(self.path), {'version': 1, 'users': {}})


class OverviewTests(StoreCase):
    def test_one_card_per_group_with_dues_and_notes(self):
        reminders.save_note(1, 10, {'text': 'pay Bo by Fri', 'remind_at': '2026-12-04T09:00', 'color': 'blue'}, path=self.path, now=MONDAY)
        o = reminders.overview(fake_mysql(), 1, path=self.path, now=MONDAY)
        by = {g['group_id']: g for g in o['groups']}
        self.assertEqual(by[10]['owe'], '24.50')
        self.assertEqual([(p['name'], p['amount']) for p in by[10]['pay_to']], [('Bo Chan', '20.00'), ('Cy Doe', '4.50')])
        self.assertEqual(by[10]['note']['text'], 'pay Bo by Fri')
        self.assertEqual(by[11]['owe'], '0.00')
        self.assertEqual(by[11]['owed_to_you'], '3.00')
        self.assertEqual(o['total_owe'], '24.50')
        self.assertTrue(o['digest']['can_email'])
        self.assertEqual((o['digest']['weekday'], o['digest']['time']), (6, '18:00'))

    def test_sample_accounts_cannot_be_emailed(self):
        o = reminders.overview(fake_mysql(email='synthetic0001@example.invalid'), 1, path=self.path, now=MONDAY)
        self.assertFalse(o['digest']['can_email'])


class ScheduleTests(StoreCase):
    def digest(self, **kw):
        return {'enabled': True, 'weekday': 6, 'time': '18:00', 'since': '2026-11-30T08:00', 'last_sent': None, **kw}

    def test_due_only_after_the_scheduled_moment_and_once_per_week(self):
        d = self.digest()
        self.assertFalse(reminders.digest_due(d, datetime(2026, 12, 6, 17, 59)))   # before Sunday 18:00
        self.assertTrue(reminders.digest_due(d, SUNDAY_EVE))                      # after
        self.assertTrue(reminders.digest_due(d, datetime(2026, 12, 6, 23, 0)))     # catch-up later the same day
        sent = self.digest(last_sent='2026-12-06T18:05')
        self.assertFalse(reminders.digest_due(sent, datetime(2026, 12, 6, 23, 0)))  # already mailed
        self.assertTrue(reminders.digest_due(sent, datetime(2026, 12, 13, 18, 0)))  # next week
        self.assertFalse(reminders.digest_due(self.digest(enabled=False), SUNDAY_EVE))

    def test_changing_the_schedule_never_triggers_a_mail_for_a_past_time(self):
        # user switches it on Monday after the earlier Sunday slot: must wait for the *next* slot
        d = self.digest(since='2026-12-07T10:00')
        self.assertFalse(reminders.digest_due(d, datetime(2026, 12, 7, 12, 0)))
        self.assertTrue(reminders.digest_due(d, datetime(2026, 12, 13, 18, 1)))
        # picking "today at a time already passed" is also not retroactive
        reminders.save_digest(1, {'weekday': 0, 'time': '08:00'}, path=self.path, now=MONDAY)
        rec = reminders.read_store(self.path)['users']['1']['digest']
        self.assertFalse(reminders.digest_due(rec, MONDAY))

    def test_users_due_lists_only_the_due_ones(self):
        reminders.save_digest(1, {'weekday': 6, 'time': '18:00'}, path=self.path, now=datetime(2026, 11, 30, 9, 0))
        reminders.save_digest(2, {'weekday': 6, 'time': '18:00', 'enabled': False}, path=self.path, now=datetime(2026, 11, 30, 9, 0))
        reminders.save_digest(3, {'weekday': 2, 'time': '09:00'}, path=self.path, now=datetime(2026, 11, 30, 9, 0))
        self.assertEqual(reminders.users_due(self.path, SUNDAY_EVE), [1, 3])
        reminders.mark_sent(1, path=self.path, now=SUNDAY_EVE)
        self.assertEqual(reminders.users_due(self.path, datetime(2026, 12, 6, 19, 0)), [3])


class DigestEmailTests(StoreCase):
    def test_email_lists_every_group_owed_with_who_to_pay(self):
        reminders.save_note(1, 10, {'text': 'pay Bo <soon>', 'remind_at': '2026-12-07T09:00'}, path=self.path, now=MONDAY)
        d = reminders.build_digest(fake_mysql(), 1, path=self.path, now=SUNDAY_EVE)
        self.assertEqual(d['to'], 'ann@example.com')
        self.assertEqual(d['groups_owing'], 1)
        self.assertEqual(d['total'], '24.50')
        self.assertIn('you owe $24.50 across 1 group', d['subject'])
        for needle in ('Flat 4B', 'Pay Bo Chan: $20.00', 'Pay Cy Doe: $4.50', 'Electric <bill>', 'your share $26.67', 'pay Bo <soon>', 'Money owed to you', 'Road trip: $3.00'):
            self.assertIn(needle, d['text'])
        self.assertIn('Electric &lt;bill&gt;', d['html'])            # user text is escaped in HTML
        self.assertNotIn('Electric <bill>', d['html'])
        self.assertIn('pay Bo &lt;soon&gt;', d['html'])
        self.assertIn('Your reminders this week', d['html'])

    def test_settled_user_gets_a_friendly_digest_with_no_groups_owing(self):
        d = reminders.build_digest(fake_mysql(balances={10: {1: '0', 2: '0'}}), 1, path=self.path, now=SUNDAY_EVE)
        self.assertEqual(d['groups_owing'], 0)
        self.assertIn('all settled up', d['subject'])

    def test_mime_message_has_text_and_html(self):
        d = reminders.build_digest(fake_mysql(), 1, path=self.path, now=SUNDAY_EVE)
        msg = reminders.to_message(d, 'Divvy <divvy@example.com>')
        self.assertEqual(msg['To'], 'ann@example.com')
        self.assertEqual([p.get_content_type() for p in msg.iter_parts()], ['text/plain', 'text/html'])


class SmtpTests(StoreCase):
    def digest(self, **kw):
        d = reminders.build_digest(fake_mysql(), 1, path=self.path, now=SUNDAY_EVE)
        d.update(kw)
        return d

    def test_refuses_without_config_or_for_fake_addresses(self):
        with patch('backend.integrations.reminders.mail_config', return_value=None), self.assertRaises(reminders.ReminderError) as e:
            reminders.send_message(self.digest())
        self.assertEqual(e.exception.status, 503)
        cfg = {'host': 'h', 'port': 25, 'user': None, 'password': None, 'sender': 'a@b.co', 'ssl': False, 'starttls': False}
        with self.assertRaises(reminders.ReminderError) as e:
            reminders.send_message(self.digest(to='synthetic0001@example.invalid'), cfg)
        self.assertEqual(e.exception.status, 422)

    def test_sends_with_starttls_and_login(self):
        cfg = {'host': 'smtp.x', 'port': 587, 'user': 'u', 'password': 'p', 'sender': 'Divvy <d@x.co>', 'ssl': False, 'starttls': True}
        with patch('backend.integrations.reminders.smtplib.SMTP') as smtp:
            client = smtp.return_value
            reminders.send_message(self.digest(), cfg)
        smtp.assert_called_once_with('smtp.x', 587, timeout=30)
        client.starttls.assert_called_once()
        client.login.assert_called_once_with('u', 'p')
        sent = client.send_message.call_args.args[0]
        self.assertEqual(sent['To'], 'ann@example.com')

    def test_mail_server_failure_is_reported_not_crashed(self):
        import smtplib
        cfg = {'host': 'h', 'port': 25, 'user': None, 'password': None, 'sender': 'a@b.co', 'ssl': False, 'starttls': False}
        with patch('backend.integrations.reminders.smtplib.SMTP', side_effect=smtplib.SMTPConnectError(421, 'busy')), self.assertRaises(reminders.ReminderError) as e:
            reminders.send_message(self.digest(), cfg)
        self.assertEqual(e.exception.status, 502)

    def test_config_parsing(self):
        with tempfile.TemporaryDirectory() as d:
            env = Path(d) / '.env.mail'
            env.write_text('SMTP_HOST=smtp.gmail.com\nSMTP_USER=me@gmail.com\nSMTP_PASSWORD="app pw"\n# comment\n')
            with patch('backend.integrations.reminders.MAIL_ENV', env), patch.dict(os.environ, {}, clear=False):
                cfg = reminders.mail_config()
        self.assertEqual((cfg['host'], cfg['port'], cfg['user'], cfg['password'], cfg['starttls']), ('smtp.gmail.com', 587, 'me@gmail.com', 'app pw', True))
        self.assertEqual(cfg['sender'], 'me@gmail.com')


class ApiTests(StoreCase):
    @patch('backend.services.reminders.require_member')
    def test_note_route_requires_membership_and_valid_input(self, require):
        with patch('backend.integrations.reminders.STORE', self.path):
            note = reminder_service.reminders_route('POST', ['groups', '10'], 1, {'text': 'hi', 'color': 'blue'})
            self.assertEqual(note['note']['text'], 'hi')
            require.assert_called_with(10, 1)
            with self.assertRaises(RequestError):
                reminder_service.reminders_route('POST', ['groups', '10'], 1, {'color': 'neon'})
            with self.assertRaises(RequestError):
                reminder_service.reminders_route('POST', ['groups', 'abc'], 1, {'text': 'x'})
        require.side_effect = RequestError('You are not a member of that group.', 403)
        with self.assertRaises(RequestError) as e:
            reminder_service.reminders_route('POST', ['groups', '99'], 1, {'text': 'x'})
        self.assertEqual(e.exception.status, 403)

    def test_unknown_route_and_send_rate_limit(self):
        with self.assertRaises(RequestError) as e:
            reminder_service.reminders_route('GET', ['nope'], 1, None)
        self.assertEqual(e.exception.status, 404)
        reminder_service.MAIL_LIMITER = auth.RateLimiter(limit=1, window=60)
        reminder_service.MAIL_LIMITER.hit(1)
        with self.assertRaises(RequestError) as e:
            reminder_service.reminders_route('POST', ['digest-send'], 1, {})
        self.assertEqual(e.exception.status, 429)


if __name__ == '__main__':
    unittest.main()
