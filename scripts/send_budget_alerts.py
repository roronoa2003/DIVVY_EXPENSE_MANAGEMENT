#!/usr/bin/env python3
"""Email group members when a budget category reaches 50%, 80% or goes over its limit.

Each person is warned once per level per budget period. The API also runs this check right after an expense
is saved (when email is configured); schedule this script as a backstop, e.g. hourly.

Examples
  python3 scripts/send_budget_alerts.py --list                      # show every active budget and where it stands
  python3 scripts/send_budget_alerts.py                             # send any new warnings now
  python3 scripts/send_budget_alerts.py --dry-run --as-of 2026-10-31 --include-ended
                                                                    # preview what October's budgets would have sent
  python3 scripts/send_budget_alerts.py --group-id 22               # only one group
  python3 scripts/send_budget_alerts.py --reset-state               # forget what was already sent
  python3 scripts/send_budget_alerts.py --print-schedule            # cron / launchd snippets

SMTP settings: copy .env.mail.example to .env.mail (git-ignored). Only members with a real address are mailed
(the seeded *.invalid sample accounts are skipped, except in --dry-run previews).
"""
import argparse
from datetime import date, datetime
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import budget_alerts  # noqa: E402
import reminders  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def database():
    import server  # lazy: --print-schedule and --reset-state work without Docker
    return server.mysql


def schedule_help():
    python, script = sys.executable, Path(__file__).resolve()
    return f"""\
# --- cron: check every hour ---
0 * * * * cd {ROOT} && {python} {script} >> {ROOT}/mail-preview/budget-cron.log 2>&1

# --- macOS launchd: ~/Library/LaunchAgents/com.divvy.budget-alerts.plist ---
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.divvy.budget-alerts</string>
  <key>ProgramArguments</key><array><string>{python}</string><string>{script}</string></array>
  <key>WorkingDirectory</key><string>{ROOT}</string>
  <key>StartCalendarInterval</key><dict><key>Minute</key><integer>5</integer></dict>
  <key>StandardOutPath</key><string>{ROOT}/mail-preview/budget-launchd.log</string>
  <key>StandardErrorPath</key><string>{ROOT}/mail-preview/budget-launchd.log</string>
</dict></plist>
"""


def print_table(rows):
    if not rows:
        print('No budgets are active for that date (use --include-ended to see finished periods).')
        return
    print(f"{'GROUP':<28}{'CATEGORY':<18}{'SPENT':>10}{'LIMIT':>10}{'USED':>7}  STATUS")
    marks = {0: '', 50: '🟡 halfway', 80: '🟠 80%+', 100: '🔴 over budget'}
    for b in rows:
        print(f"{b['group_name'][:27]:<28}{b['category'][:17]:<18}{b['spent']:>10,.2f}{b['limit']:>10,.2f}{int(b['pct']):>6}%  {marks[b['level']]}")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--list', action='store_true', help='show budgets and their status; send nothing')
    parser.add_argument('--dry-run', action='store_true', help='write .eml/.html previews to mail-preview/; send nothing, remember nothing')
    parser.add_argument('--group-id', type=int, action='append', help='limit to this group (repeatable)')
    parser.add_argument('--as-of', type=date.fromisoformat, default=None, metavar='YYYY-MM-DD', help='evaluate spending as of this date (default: today)')
    parser.add_argument('--include-ended', action='store_true', help='also check budgets whose period has already ended')
    parser.add_argument('--reset-state', action='store_true', help='forget which warnings were already sent')
    parser.add_argument('--print-schedule', action='store_true', help='print cron and launchd snippets, then exit')
    args = parser.parse_args(argv)

    if args.print_schedule:
        print(schedule_help())
        return 0
    if args.reset_state:
        budget_alerts.STATE.unlink(missing_ok=True)
        print('Cleared the record of sent budget warnings.')
        return 0

    as_of = args.as_of or date.today()
    mysql = database()
    if args.list:
        print_table(budget_alerts.statuses(mysql, as_of, args.group_id, args.include_ended))
        return 0
    config = None
    if not args.dry_run:
        config = reminders.mail_config()
        if config is None:
            print('Email is not configured: copy .env.mail.example to .env.mail (or use --dry-run / --list).', file=sys.stderr)
            return 2
    report = budget_alerts.run(mysql, as_of=as_of, group_ids=args.group_id, include_ended=args.include_ended,
                               dry_run=args.dry_run, config=config)
    if not report:
        print(f'{datetime.now():%Y-%m-%d %H:%M}  no new budget warnings to send.')
        return 0
    failed = 0
    for row in report:
        failed += row['status'].startswith('failed')
        what = '; '.join(f'{c} in {g} ({lvl}%)' for g, c, lvl in row['budgets'])
        print(f"[{row['status'].split(' ')[0].rstrip(':')}] {row['to']}: {what}\n         {row['subject']}")
    print(f'\nDone: {len(report) - failed} handled, {failed} failed.')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
