import hashlib
import json
from typing import Any
from uuid import uuid4


def canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), default=str)


def content_id(namespace: str, value: Any) -> str:
    digest = hashlib.sha256(canonical_json(value).encode()).hexdigest()
    return f"{namespace}:{digest[:20]}"


def new_id(namespace: str) -> str:
    return f"{namespace}:{uuid4()}"
