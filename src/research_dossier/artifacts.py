import hashlib
import json
import os
from pathlib import Path
from typing import Any, Protocol

from research_dossier.ids import new_id
from research_dossier.models import ArtifactReference


class ArtifactStore(Protocol):
    def put_json(self, value: Any) -> ArtifactReference: ...

    def put_text(self, value: str, kind: str = "markdown") -> ArtifactReference: ...

    def put_bytes(
        self, value: bytes, suffix: str, kind: str, media_type: str
    ) -> ArtifactReference: ...

    def resolve(self, reference: ArtifactReference) -> Path: ...


class FileArtifactStore:
    def __init__(self, root: Path) -> None:
        self.root = root

    def _put(self, payload: bytes, suffix: str, kind: str, media_type: str) -> ArtifactReference:
        digest = hashlib.sha256(payload).hexdigest()
        directory = self.root / "sha256" / digest[:2]
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / f"{digest}.{suffix}"
        if not path.exists():
            temporary = path.with_suffix(path.suffix + ".tmp")
            temporary.write_bytes(payload)
            os.replace(temporary, path)
        return ArtifactReference(
            id=new_id("artifact"),
            kind=kind,
            media_type=media_type,
            sha256=digest,
            path=str(path),
        )

    def put_json(self, value: Any) -> ArtifactReference:
        payload = json.dumps(value, indent=2, sort_keys=True, default=str).encode()
        return self._put(payload, "json", "json", "application/json")

    def put_text(self, value: str, kind: str = "markdown") -> ArtifactReference:
        return self._put(value.encode(), "md", kind, "text/markdown; charset=utf-8")

    def put_bytes(self, value: bytes, suffix: str, kind: str, media_type: str) -> ArtifactReference:
        return self._put(value, suffix, kind, media_type)

    def resolve(self, reference: ArtifactReference) -> Path:
        return Path(reference.path)
