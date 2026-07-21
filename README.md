# Research Dossier

Research Dossier turns cached Fink anomaly candidates into auditable investigation dossiers. A Vite/React workbench exposes every claim's catalog, literature, or rule evidence; a local FastAPI process runs deterministic astronomy logic and optional model-assisted writing.

## Quick start

```bash
uv sync --all-extras
npm install
npm --prefix apps/web install
npm run dev
```

Open `http://localhost:5173`. The repository includes demonstration Fink fixtures, so the complete and ambiguous flows work without external credentials.

The candidate queue is not a live Fink feed yet: `GET /api/candidates` reads the versioned files in `data/fixtures/`. See the [publication gates](docs/PUBLISH_CHECKLIST.md) before treating the application as a release candidate.

Optional live integrations use `ADS_API_TOKEN` and `OPENAI_API_KEY`. Set `DOSSIER_OPENAI_MODEL` to choose the narrative model. Credentials remain in the FastAPI process.

For the packaged single-URL mode, build the web application and let FastAPI serve it:

```bash
npm run build
uv run uvicorn apps.api.main:app --port 8000
```

Open `http://localhost:8000`. SQLite uses WAL mode under `data/`, while immutable evidence and exports are written to `data/artifacts/`. Review the initial schema without touching the local database with `uv run alembic upgrade head --sql`.

## Commands

```bash
uv run dossier candidates
uv run dossier investigate ZTF23demo001
uv run dossier show <investigation-id>
uv run dossier export <investigation-id> --format markdown
```

## Verification

```bash
uv run pytest
uv run ruff check .
uv run mypy src apps/api
npm --prefix apps/web run test
npm --prefix apps/web run build
npm run test:e2e
```
