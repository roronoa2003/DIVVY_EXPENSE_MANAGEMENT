from datetime import date
from decimal import Decimal
from pathlib import Path
import json
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.integrations import budget_alerts as ba
from backend.integrations import reminders

TODAY = date(2026, 10, 20)
CFG = {'host': 'smtp.x', 'port': 587, 'user': None, 'password': None, 'sender': 'Divvy <d@x.co>', 'ssl': False, 'starttls': False}


def fake_db(spend=None):
    """Two budgets in group 10: Dining ($100 limit) and Travel ($200). Members: Ann (real), Bo (real), Cy (sample)."""
    spend = spend if spend is not None else {'Dining': '50.00', 'Travel': '10.00'}

    def run(sql):
        if 'FROM Budgets b JOIN' in sql:
            rows = []
            for bid, cat, limit in ((1, 'Dining', '100.00'), (2, 'Travel', '200.00')):
                rows.append({'budget_id': bid, 'group_id': 10, 'group_name': 'Flat 4B', 'category': cat, 'limit': limit,
                             'start': '2026-10-01', 'end': '2026-10-31', 'spent': spend[cat]})
            return rows
        if 'FROM GroupMembers m JOIN Users u' in sql:
            return [{'group_id': 10, 'user_id': 1, 'name': 'Ann Lee', 'email': 'ann@gmail.com'},
                    {'group_id': 10, 'user_id': 2, 'name': 'Bo Chan', 'email': 'bo@gmail.com'},
                    {'group_id': 10, 'user_id': 3, 'name': 'Cy Doe', 'email': 'synthetic0003@example.invalid'}]
        raise AssertionError('unexpected SQL ' + sql[:60])
    return run


class LevelTests(unittest.TestCase):
    def test_thresholds(self):
        L = Decimal('100')
        for spent, level in (('0', 0), ('49.99', 0), ('50', 50), ('79.99', 50), ('80', 80), ('99.99', 80), ('100', 100), ('250', 100)):
            with self.subTest(spent=spent):
                self.assertEqual(ba.level_for(Decimal(spent), L), level)
        self.assertEqual(ba.level_for(Decimal('5'), Decimal('0')), 0)

    def test_percent_text_never_rounds_up_to_the_next_level(self):
        b = {'pct': Decimal('99.6')}
        self.assertEqual(ba.pct_text(b), '99%')


class Case(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.state = Path(self.dir.name) / 'state.json'
        self.rem = Path(self.dir.name) / 'rem.json'
        self.previews = Path(self.dir.name) / 'previews'

    def tearDown(self):
        self.dir.cleanup()

    def run_it(self, db, **kw):
        kw.setdefault('as_of', TODAY)
        return ba.run(db, state_path=self.state, reminders_path=self.rem, config=CFG, **kw)


class RunTests(Case):
    def test_sends_only_to_real_addresses(self):
        with patch('backend.integrations.reminders.smtplib.SMTP') as smtp:
            report = self.run_it(fake_db())
            sent = smtp.return_value.send_message
        self.assertEqual([r['status'] for r in report], ['sent', 'sent'])
        recipients = sorted(c.args[0]['To'] for c in sent.call_args_list)
        self.assertEqual(recipients, ['ann@gmail.com', 'bo@gmail.com'])        # Cy has a fake address: skipped
        self.assertIn('Dining budget at 50% in Flat 4B', sent.call_args_list[0].args[0]['Subject'])

    def test_crossing_new_levels_sends_new_warnings_but_never_repeats(self):
        with patch('backend.integrations.reminders.smtplib.SMTP') as smtp:
            send = smtp.return_value.send_message
            self.assertEqual(len(self.run_it(fake_db())), 2)                                   # 50% -> Ann, Bo
            self.assertEqual(self.run_it(fake_db()), [])                                       # same spend: nothing
            self.assertEqual(self.run_it(fake_db({'Dining': '60.00', 'Travel': '10.00'})), [])  # still the 50% band
            r = self.run_it(fake_db({'Dining': '85.00', 'Travel': '10.00'}))                    # now 80%
            self.assertEqual({row['budgets'][0][2] for row in r}, {80})
            self.assertEqual(self.run_it(fake_db({'Dining': '85.00', 'Travel': '10.00'})), [])
            r = self.run_it(fake_db({'Dining': '130.00', 'Travel': '10.00'}))                   # over budget
            self.assertEqual({row['budgets'][0][2] for row in r}, {100})
            self.assertIn('over budget', send.call_args.args[0]['Subject'])
            self.assertEqual(send.call_count, 6)

    def test_jumping_straight_past_a_level_sends_one_email_for_the_highest(self):
        with patch('backend.integrations.reminders.smtplib.SMTP') as smtp:
            r = self.run_it(fake_db({'Dining': '95.00', 'Travel': '10.00'}))
            self.assertEqual([row['budgets'] for row in r], [[('Flat 4B', 'Dining', 80)]] * 2)
            self.assertEqual(smtp.return_value.send_message.call_count, 2)

    def test_several_budgets_in_one_email_per_person(self):
        with patch('backend.integrations.reminders.smtplib.SMTP') as smtp:
            r = self.run_it(fake_db({'Dining': '120.00', 'Travel': '170.00'}))
            self.assertEqual(len(r), 2)                                   # one mail each for Ann and Bo, not one per budget
            msg = smtp.return_value.send_message.call_args_list[0].args[0]
            self.assertIn('2 budgets need attention', msg['Subject'])
            body = msg.get_body(preferencelist=('plain',)).get_content()
            self.assertIn('Dining: over budget', body)
            self.assertIn('Travel: nearly used up (80%)', body)
            self.assertIn('$20.00 over the limit', body)
            self.assertIn('$30.00 left', body)

    def test_person_can_turn_alerts_off(self):
        reminders.save_digest(2, {'budget_alerts': False}, path=self.rem)
        with patch('backend.integrations.reminders.smtplib.SMTP') as smtp:
            r = self.run_it(fake_db())
            self.assertEqual([row['to'] for row in r], ['ann@gmail.com'])

    def test_failed_send_is_retried_next_run(self):
        import smtplib
        with patch('backend.integrations.reminders.smtplib.SMTP', side_effect=smtplib.SMTPConnectError(421, 'busy')):
            r = self.run_it(fake_db())
            self.assertTrue(all(row['status'].startswith('failed') for row in r))
        with patch('backend.integrations.reminders.smtplib.SMTP'):
            self.assertEqual(len(self.run_it(fake_db())), 2)             # nothing was remembered as sent

    def test_changed_limit_or_new_period_starts_fresh(self):
        db = fake_db({'Dining': '85.00', 'Travel': '0.00'})
        with patch('backend.integrations.reminders.smtplib.SMTP'):
            self.assertEqual(len(self.run_it(db)), 2)
            self.assertEqual(self.run_it(db), [])
            state = ba.read_state(self.state)
            state['budgets']['1']['signature'] = 'old-period'              # the budget moved to a new period
            self.state.write_text(json.dumps(state))
            self.assertEqual(len(self.run_it(db)), 2)

    def test_dry_run_previews_everyone_and_remembers_nothing(self):
        r = self.run_it(fake_db(), dry_run=True, preview_dir=self.previews)
        self.assertEqual(len(r), 3)                                         # includes the sample (.invalid) member
        self.assertEqual(len(list(self.previews.glob('*.eml'))), 3)
        self.assertFalse(self.state.exists())
        with patch('backend.integrations.reminders.smtplib.SMTP'):
            self.assertEqual(len(self.run_it(fake_db())), 2)                # a real run still sends

    def test_budgets_under_50_percent_send_nothing(self):
        with patch('backend.integrations.reminders.smtplib.SMTP') as smtp:
            self.assertEqual(self.run_it(fake_db({'Dining': '10.00', 'Travel': '10.00'})), [])
            smtp.return_value.send_message.assert_not_called()


class EmailTests(unittest.TestCase):
    def test_html_is_escaped_and_bar_is_capped(self):
        b = {'budget_id': 1, 'group_id': 1, 'group_name': 'A <b>&</b> B', 'category': 'Dining', 'limit': Decimal('100'),
             'spent': Decimal('250'), 'pct': Decimal('250'), 'level': 100, 'start': '2026-10-01', 'end': '2026-10-31'}
        m = ba.build_email({'name': 'Ann Lee', 'email': 'ann@x.io'}, [b], date(2026, 10, 20))
        self.assertIn('A &lt;b&gt;&amp;&lt;/b&gt; B', m['html'])
        self.assertNotIn('<b>&</b>', m['html'])
        self.assertIn('width:100%', m['html'])                                 # 250% is drawn as a full bar
        self.assertIn('11 days left', m['text'])


class WiringTests(unittest.TestCase):
    def test_saving_an_expense_triggers_the_check_only_when_mail_is_configured(self):
        with patch('backend.integrations.reminders.mail_config', return_value=None):
            self.assertIsNone(ba.notify_async(lambda s: [], 10))
        with patch('backend.integrations.reminders.mail_config', return_value=CFG), patch('backend.integrations.budget_alerts.run') as run:
            t = ba.notify_async(lambda s: [], 10)
            t.join(3)
            run.assert_called_once()
            self.assertEqual(run.call_args.kwargs['group_ids'], [10])

    def test_alert_failures_never_break_saving_an_expense(self):
        with patch('backend.integrations.reminders.mail_config', return_value=CFG), patch('backend.integrations.budget_alerts.run', side_effect=RuntimeError('boom')):
            ba.notify_async(lambda s: [], 10).join(3)                           # must not raise

    def test_settings_switch_is_validated_and_saved(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / 'r.json'
            self.assertEqual(reminders.save_digest(1, {'budget_alerts': False}, path=path)['budget_alerts'], False)
            self.assertFalse(ba.wants_alerts(1, path))
            self.assertTrue(ba.wants_alerts(2, path))                           # default on
            with self.assertRaises(reminders.ReminderError):
                reminders.validate_digest({'budget_alerts': 'no'})


if __name__ == '__main__':
    unittest.main()
