# Research Dossier publication gates

The repository is suitable for local development and fixture-backed demonstrations. It is not yet ready to operate as a public multi-user service.

## Choose the release target

Make this decision before deployment work starts:

- **Local V1:** distribute a single-user application that runs FastAPI, SQLite, and the artifact directory on the researcher's machine.
- **Hosted V1:** operate a shared web product with authentication, remote persistence, durable background work, and a separately deployed Python investigation worker.

The local path is the smaller and recommended V1. A public URL materially changes the security and operations requirements.

## Required for either release

- Replace the three demonstration fixtures with a documented Fink ingestion path. Add an explicit refresh command or scheduled sync, record the Fink query and retrieval time, deduplicate by stable source ID, and expose cache freshness in the API and UI.
- Run credentialed smoke investigations against SIMBAD, Gaia, ADS, and the configured OpenAI model. Keep recorded responses for repeatable CI and verify rate-limit and `Retry-After` behavior against the live services.
- Confirm data rights, attribution, and acceptable-use requirements for Fink, SIMBAD, Gaia, ADS, and generated report content. Include source releases and retrieval timestamps in exports.
- Complete manual keyboard and screen-reader review at desktop and tablet sizes, in both themes. Automated accessibility checks remain necessary but are not sufficient.
- Define versioning, migration, backup, restore, and retention procedures for the SQLite database and immutable artifact directory.
- Add release metadata, a changelog, support/contact information, a privacy statement, and an explicit warning that counterpart resolution is research assistance rather than an authoritative classification.
- Exercise clean-machine installation, first-run database migration, interrupted-run recovery, offline behavior, and export validation in a release candidate.

## Additional gates for a packaged local V1

- Build a launcher or installer that starts FastAPI and serves the compiled Vite assets from one loopback URL.
- Store secrets outside the repository with documented setup and rotation. Never write tokens to dossiers, traces, logs, or browser storage.
- Choose signed package formats for macOS, Windows, and/or Linux; test upgrades without overwriting investigations or artifacts.
- Add a first-run health screen for writable data paths, database migration state, optional credentials, and catalog connectivity.
- Bind to loopback by default and make non-loopback binding an explicit advanced option with a warning.

## Additional gates for a hosted V1

- Replace SQLite and the local filesystem adapters with managed Postgres and private object storage. The existing Supabase seam is appropriate here, not for the local V1.
- Add Supabase Auth, ownership columns, and row-level security to every exposed table and storage object. Test cross-user isolation with negative authorization tests.
- Keep Astropy and investigation execution in a separately deployed Python worker. Use a durable queue with idempotent stage execution, leases, retry limits, and restart recovery rather than an in-process local task.
- Put FastAPI behind HTTPS, restrict CORS to the production origin, add request size and rate limits, and review every download endpoint for authorization.
- Use a managed secret store and separate publishable browser configuration from worker-only ADS/OpenAI credentials.
- Add structured logs, error reporting, source-latency metrics, queue-depth alerts, database backups, artifact lifecycle rules, and an incident/rollback runbook.
- Perform dependency, container, and application security scans and commission a focused review of authentication, RLS, artifact access, and prompt/data leakage.

## Current cached-anomaly status

`GET /api/candidates` reads `data/fixtures/*.json` through `FinkFixtureLoader`. The repository currently ships three files marked as fixtures: one complete-flow example, one ambiguous-counterpart example, and one no-match/source-failure example. There is no Fink API adapter, scheduled refresh, cache-freshness field, or ingestion job yet.
