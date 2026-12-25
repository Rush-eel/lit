from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine
from sqlmodel import Session, create_engine

from .config import get_config


@lru_cache
def get_engine() -> Engine:
    url = get_config().database_url
    kwargs: dict = {"pool_pre_ping": True}  # reconnects after Neon cold starts
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
    return create_engine(url, **kwargs)


def get_session() -> Iterator[Session]:
    with Session(get_engine()) as session:
        yield session
