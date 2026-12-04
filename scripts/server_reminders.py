"""Reminder, group-note, and digest request operations."""
if __package__:
    from . import reminders
    from .server_common import (
        MAIL_LIMITER,
        RequestError,
        mysql,
        positive_id,
        require_member,
    )
else:
    import reminders
    from server_common import (
        MAIL_LIMITER,
        RequestError,
        mysql,
        positive_id,
        require_member,
    )


def reminder_call(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except reminders.ReminderError as error:
        raise RequestError(str(error), error.status)


def reminders_route(method, segments, uid, data):
    """segments = path after /api/reminders."""
    if method == 'GET':
        if not segments:
            return reminder_call(reminders.overview, mysql, uid)
        if segments == ['notes']:
            return reminder_call(reminders.notes_only, mysql, uid)
        if segments == ['digest-preview']:
            digest = reminder_call(reminders.build_digest, mysql, uid)
            return {k: digest[k] for k in ('to', 'subject', 'text', 'html', 'total', 'groups_owing')}
    else:
        if len(segments) == 2 and segments[0] == 'groups':
            gid = positive_id(segments[1], 'Group')
            require_member(gid, uid)
            return {'note': reminder_call(reminders.save_note, uid, gid, data)}
        if segments == ['digest']:
            return {'digest': reminder_call(reminders.save_digest, uid, data)}
        if segments == ['digest-send']:
            if MAIL_LIMITER.blocked(uid):
                raise RequestError('Too many test emails. Try again later.', 429)
            digest = reminder_call(reminders.build_digest, mysql, uid)
            MAIL_LIMITER.hit(uid)
            reminder_call(reminders.send_message, digest)
            return {'sent_to': digest['to'], 'subject': digest['subject']}
    raise RequestError('Endpoint not found.', 404)
