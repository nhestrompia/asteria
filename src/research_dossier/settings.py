from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="DOSSIER_", env_file=".env", extra="ignore")

    data_dir: Path = Path("data")
    fixture_dir: Path = Path("data/fixtures")
    database_path: Path = Path("data/research-dossier.sqlite3")
    artifact_dir: Path = Path("data/artifacts")
    web_dist_dir: Path = Path("apps/web/dist")
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
