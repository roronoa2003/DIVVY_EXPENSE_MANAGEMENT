import threading

from .auth import RateLimiter
from ..integrations.receipts import CATEGORIES

WRITE_LOCK = threading.Lock()
COOKIE = 'divvy_session'
INVITED_MARK = '!invited'
LOGIN_LIMITER = RateLimiter()
DIVPAL_LIMITER = RateLimiter(limit=40, window=300)
MAIL_LIMITER = RateLimiter(limit=5, window=3600)
ANALYZE_LIMITER = RateLimiter(limit=20, window=300)
