from datetime import datetime

from .content import Content, get_content
from .leetcode import LeetCodeClient
from .timeutil import utcnow


def get_content_dep() -> Content:
    return get_content()


def get_leetcode() -> LeetCodeClient:
    return LeetCodeClient()


def get_now() -> datetime:
    return utcnow()
