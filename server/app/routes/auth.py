import time

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel

from .. import auth

router = APIRouter(prefix="/api")


class LoginBody(BaseModel):
    password: str


@router.post("/login")
def login(body: LoginBody, response: Response) -> dict:
    if not auth.check_password(body.password):
        time.sleep(auth.FAILED_LOGIN_DELAY)
        raise HTTPException(status_code=401, detail="Wrong password")
    auth.issue_cookie(response)
    return {"authenticated": True}


@router.post("/logout")
def logout(response: Response) -> dict:
    auth.clear_cookie(response)
    return {"authenticated": False}


@router.get("/session")
def session_status(request: Request) -> dict:
    return {"authenticated": auth.is_authenticated(request)}
