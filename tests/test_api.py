from pathlib import Path
from time import sleep

from fastapi.testclient import TestClient

from apps.api.main import create_app
from research_dossier.settings import Settings


def client(tmp_path: Path) -> TestClient:
    settings = Settings(
        data_dir=tmp_path,
        fixture_dir=Path("data/fixtures"),
        database_path=tmp_path / "dossier.sqlite3",
        artifact_dir=tmp_path / "artifacts",
    )
    return TestClient(create_app(settings))


def wait_for_terminal(client: TestClient, investigation_id: str) -> dict:
    for _ in range(100):
        payload = client.get(f"/api/investigations/{investigation_id}").json()
        if payload["status"] not in {"queued", "running"}:
            return payload
        sleep(0.01)
    raise AssertionError("Investigation did not finish")


def test_start_poll_and_export_investigation(tmp_path: Path) -> None:
    with client(tmp_path) as api:
        candidates = api.get("/api/candidates")
        assert candidates.status_code == 200
        assert any(item["source_id"] == "ZTF23demo001" for item in candidates.json())

        started = api.post(
            "/api/investigations",
            json={"candidate_id": "ZTF23demo001", "options": {"offline": True, "use_llm": False}},
        )
        assert started.status_code == 202
        completed = wait_for_terminal(api, started.json()["id"])
        assert completed["status"] == "complete"

        exported = api.get(f"/api/investigations/{completed['id']}/export?format=markdown")
        assert exported.status_code == 200
        assert "# Research Dossier: ZTF23demo001" in exported.text

        artifact = completed["artifacts"][0]
        downloaded = api.get(f"/api/artifacts/{artifact['sha256']}")
        assert downloaded.status_code == 200
        assert downloaded.content

        retry = api.post(
            f"/api/investigations/{completed['id']}/retry",
            json={"refresh": False},
        )
        assert retry.status_code == 409


def test_feedback_and_resolution_create_a_child_revision(tmp_path: Path) -> None:
    with client(tmp_path) as api:
        started = api.post(
            "/api/investigations",
            json={"candidate_id": "ZTF23demo002", "options": {"offline": True, "use_llm": False}},
        ).json()
        blocked = wait_for_terminal(api, started["id"])
        assert blocked["status"] == "blocked"

        feedback = api.post(
            f"/api/investigations/{blocked['id']}/feedback",
            json={
                "target_id": "counterpart:ambiguous-a",
                "judgment": "support",
                "note": "Best positional fit",
            },
        )
        assert feedback.status_code == 201

        invalid_feedback = api.post(
            f"/api/investigations/{blocked['id']}/feedback",
            json={"target_id": "counterpart:not-present", "judgment": "reject"},
        )
        assert invalid_feedback.status_code == 422

        resolved = api.post(
            f"/api/investigations/{blocked['id']}/resolve",
            json={"counterpart_id": "counterpart:ambiguous-a"},
        )
        assert resolved.status_code == 202
        child = wait_for_terminal(api, resolved.json()["id"])
        assert child["parent_id"] == blocked["id"]
        assert child["revision"] == 2
        assert child["resolution"]["selected_id"] == "counterpart:ambiguous-a"
