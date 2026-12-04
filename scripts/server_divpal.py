"""DivPal request validation and read-only spending assistant operations."""
if __package__:
    from . import divpal, reminders
    from .server_common import DIVPAL_LIMITER, RequestError, mysql
else:
    import divpal
    import reminders
    from server_common import DIVPAL_LIMITER, RequestError, mysql


def divpal_chat(uid, data):
    """Answer one question about the signed-in user's own spending. Reads only; never writes."""
    if not isinstance(data, dict):
        raise RequestError('Expected a JSON object.')
    question = data.get('message')
    if not isinstance(question, str) or not question.strip():
        raise RequestError('Ask me something about your spending.')
    if len(question) > divpal.MAX_QUESTION:
        raise RequestError(f'Please keep questions under {divpal.MAX_QUESTION} characters.')
    history = []
    for turn in (data.get('history') or [])[-divpal.HISTORY_TURNS * 2:]:
        if isinstance(turn, dict) and turn.get('role') in ('user', 'assistant') and isinstance(turn.get('text'), str):
            history.append({'role': turn['role'], 'text': turn['text'][:500]})
    if DIVPAL_LIMITER.blocked(uid):
        raise RequestError('You are asking very quickly. Give me a minute and try again.', 429)
    DIVPAL_LIMITER.hit(uid)
    try:
        return divpal.chat(mysql, uid, question, history)
    except reminders.ReminderError as error:
        raise RequestError(str(error), error.status)
