#!/usr/bin/env python3
"""Email each Divvy user a weekly summary of every group they still owe money in.

The mail lists, per group: how much you owe, who to pay (largest creditor first), the recent expenses
you share, and any reminder note you wrote on your pinboard.

Examples
  python3 scripts/send_weekly_digest.py --due-now              # what cron runs (hourly): sends to whoever is due
  python3 scripts/send_weekly_digest.py --user-id 27 --force   # send one person their digest right now
  python3 scripts/send_weekly_digest.py --all --dry-run        # write previews to mail-preview/, send nothing
  python3 scripts/send_weekly_digest.py --print-schedule       # cron + macOS launchd snippets

SMTP settings: copy .env.mail.example to .env.mail (git-ignored) or export SMTP_* variables.
Accounts whose address is not real (the seeded *.invalid sample users) are skipped.
"""
import argparse
from datetime import datetime
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import reminders  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
PREVIEW_DIR = ROOT / 'mail-preview'


def database():
    """The same MySQL access path the API uses (docker exec into the Divvy container)."""
    import server  # imported lazily so --print-schedule works without Docker
    return server.mysql


def all_user_ids(mysql):
    rows = mysql("SELECT JSON_OBJECT('id',user_id,'email',email) FROM Users ORDER BY user_id;")
    return [r['id'] for r in rows if reminders.is_real_email(r['email'])]


def process(mysql, uid, args, config, now):
    digest = reminders.build_digest(mysql, uid, now=now)
    label = f"user {uid} <{digest['to']}>"
    if not reminders.is_real_email(digest['to']) and not args.dry_run:  # previews are fine for sample accounts
        return 'skipped', f'{label}: not a real email address'
    if digest['groups_owing'] == 0 and not args.even_if_settled:
        if not args.dry_run:
            reminders.mark_sent(uid, now=now)  # nothing to say this week; do not retry every hour
        return 'skipped', f'{label}: nothing owed this week'
    if args.dry_run:
        PREVIEW_DIR.mkdir(exist_ok=True, mode=0o700)
        stem = f'{uid}-{now:%Y%m%d-%H%M}'
        (PREVIEW_DIR / f'{stem}.eml').write_bytes(bytes(reminders.to_message(digest, 'divvy@localhost')))
        (PREVIEW_DIR / f'{stem}.html').write_text(digest['html'])
        return 'previewed', f"{label}: {digest['subject']}  ->  mail-preview/{stem}.eml"
    reminders.send_message(digest, config)
    reminders.mark_sent(uid, now=now)
    return 'sent', f"{label}: {digest['subject']}"


def schedule_help():
    python = sys.executable
    script = Path(__file__).resolve()
    return f"""\
# --- cron (runs hourly; --due-now only mails people whose weekly time has arrived) ---
0 * * * * cd {ROOT} && {python} {script} --due-now >> {ROOT}/mail-preview/cron.log 2>&1

# --- macOS launchd: save as ~/Library/LaunchAgents/com.divvy.weekly-digest.plist, then
#     launchctl load ~/Library/LaunchAgents/com.divvy.weekly-digest.plist ---
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.divvy.weekly-digest</string>
  <key>ProgramArguments</key><array>
    <string>{python}</string><string>{script}</string><string>--due-now</string></array>
  <key>WorkingDirectory</key><string>{ROOT}</string>
  <key>StartCalendarInterval</key><dict><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>{ROOT}/mail-preview/launchd.log</string>
  <key>StandardErrorPath</key><string>{ROOT}/mail-preview/launchd.log</string>
</dict></plist>
"""


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    who = parser.add_mutually_exclusive_group()
    who.add_argument('--user-id', type=int, action='append', help='send to this user (repeatable)')
    who.add_argument('--all', action='store_true', help='every account with a real email address')
    who.add_argument('--due-now', action='store_true', help="users whose weekly time has arrived and who haven't been mailed yet")
    parser.add_argument('--force', action='store_true', help='ignore the weekly schedule / enabled switch (with --user-id or --all)')
    parser.add_argument('--dry-run', action='store_true', help='write .eml/.html previews to mail-preview/ instead of sending')
    parser.add_argument('--even-if-settled', action='store_true', help='also mail people who owe nothing')
    parser.add_argument('--print-schedule', action='store_true', help='print cron and launchd snippets, then exit')
    args = parser.parse_args(argv)

    if args.print_schedule:
        print(schedule_help())
        return 0
    if not (args.user_id or args.all or args.due_now):
        parser.error('choose --user-id, --all or --due-now')

    now = datetime.now()
    mysql = database()
    config = None if args.dry_run else reminders.mail_config()
    if not args.dry_run and config is None:
        print('Email is not configured: copy .env.mail.example to .env.mail (or use --dry-run).', file=sys.stderr)
        return 2

    if args.due_now:
        ids = reminders.users_due(now=now)
    elif args.all:
        ids = all_user_ids(mysql)
    else:
        ids = args.user_id
    if not ids:
        print(f'{now:%Y-%m-%d %H:%M}  nobody is due.')
        return 0

    counts = {'sent': 0, 'previewed': 0, 'skipped': 0, 'failed': 0}
    for uid in ids:
        try:
            if args.all and not args.force:
                record = reminders.read_store()['users'].get(str(uid))
                if record and not record.get('digest', {}).get('enabled', True):
                    counts['skipped'] += 1
                    print(f'user {uid}: weekly email is switched off')
                    continue
            status, message = process(mysql, uid, args, config, now)
        except reminders.ReminderError as error:
            status, message = 'failed', f'user {uid}: {error}'
        counts[status] += 1
        print(f'[{status}] {message}')
    print(f"\nDone: {counts['sent']} sent, {counts['previewed']} previewed, {counts['skipped']} skipped, {counts['failed']} failed.")
    return 1 if counts['failed'] else 0


if __name__ == '__main__':
    sys.exit(main())
