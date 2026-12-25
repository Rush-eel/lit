import hmac

from fastapi import HTTPException, Request, Response
from itsdangerous import BadSignature, URLSafeTimedSerializer

from .config import get_config

COOKIE_NAME = "lit_session"
MAX_AGE = 30 * 24 * 3600
FAILED_LOGIN_DELAY = 0.5


def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(get_config().session_secret, salt="lit-session")


def check_password(password: str) -> bool:
    expected = get_config().app_password
    return bool(expected) and hmac.compare_digest(password.encode(), expected.encode())


def issue_cookie(response: Response) -> None:
    response.set_cookie(
        COOKIE_NAME, _serializer().dumps({"v": 1}), max_age=MAX_AGE, httponly=True,
        secure=get_config().secure_cookies, samesite="lax", path="/",
    )


def clear_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/")


def is_authenticated(request: Request) -> bool:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return False
    try:
        _serializer().loads(token, max_age=MAX_AGE)
    except BadSignature:  # includes SignatureExpired
        return False
    return True


def require_auth(request: Request) -> None:
    if not is_authenticated(request):
        raise HTTPException(status_code=401, detail="Not logged in")


def require_auth_or_cron(request: Request) -> None:
    if is_authenticated(request):
        return
    secret = get_config().cron_secret
    header = request.headers.get("authorization", "")
    if secret and hmac.compare_digest(header.encode(), f"Bearer {secret}".encode()):
        return
    raise HTTPException(status_code=401, detail="Not logged in")
