from __future__ import annotations

import base64
import io
import json
import os
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Protocol

import httpx
from astropy.io.votable import parse_single_table

from research_dossier.ids import content_id
from research_dossier.models import Candidate, CounterpartHypothesis, PaperEvidence, SourceSnapshot


class ExternalSourceError(RuntimeError):
    def __init__(self, source: str, message: str, retryable: bool = True) -> None:
        super().__init__(message)
        self.source = source
        self.retryable = retryable


class SourceAdapter(Protocol):
    source: str

    def fetch(self, candidate: Candidate) -> SourceSnapshot: ...


class SourceCache:
    def __init__(self, root: Path, ttl: timedelta = timedelta(days=7)) -> None:
        self.root = root
        self.ttl = ttl

    def _path(self, source: str, query: str) -> Path:
        key = content_id("cache", {"source": source, "query": query}).replace(":", "-")
        return self.root / f"{key}.json"

    def get(self, source: str, query: str) -> SourceSnapshot | None:
        path = self._path(source, query)
        if not path.exists():
            return None
        if datetime.now(UTC) - datetime.fromtimestamp(path.stat().st_mtime, UTC) > self.ttl:
            return None
        payload = json.loads(path.read_text())
        payload["raw_content"] = base64.b64decode(payload["raw_content"])
        return SourceSnapshot.model_validate(payload)

    def put(self, snapshot: SourceSnapshot) -> None:
        self.root.mkdir(parents=True, exist_ok=True)
        payload = snapshot.model_dump(mode="python")
        payload["retrieved_at"] = snapshot.retrieved_at.isoformat()
        payload["raw_content"] = base64.b64encode(snapshot.raw_content).decode()
        path = self._path(snapshot.source, snapshot.query)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(payload, sort_keys=True))
        temporary.replace(path)


class RetryingHttpClient:
    def __init__(self, timeout: float = 20) -> None:
        self.timeout = timeout

    def request(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        with httpx.Client(timeout=self.timeout, follow_redirects=True) as client:
            for attempt in range(3):
                response = client.request(method, url, **kwargs)
                if response.status_code not in {429, 500, 502, 503, 504}:
                    response.raise_for_status()
                    return response
                if attempt == 2:
                    response.raise_for_status()
                retry_after = response.headers.get("Retry-After")
                delay = (
                    float(retry_after)
                    if retry_after and retry_after.isdigit()
                    else 0.5 * (2**attempt)
                )
                time.sleep(min(delay, 5))
        raise RuntimeError("unreachable")


def _votable_records(payload: bytes) -> list[dict[str, Any]]:
    table = parse_single_table(io.BytesIO(payload)).to_table(use_names_over_ids=True)
    records: list[dict[str, Any]] = []
    for row in table:
        record: dict[str, Any] = {}
        for name in table.colnames:
            value = row[name]
            if hasattr(value, "item"):
                value = value.item()
            if isinstance(value, bytes):
                value = value.decode(errors="replace")
            record[name] = None if getattr(value, "mask", False) else value
        records.append(record)
    return records


class TapSource:
    source = "TAP"
    release = "unknown"
    endpoint = ""

    def __init__(
        self,
        radius_arcsec: float = 30,
        client: RetryingHttpClient | None = None,
        cache: SourceCache | None = None,
    ) -> None:
        self.radius_arcsec = radius_arcsec
        self.client = client or RetryingHttpClient()
        self.cache = cache

    def query_for(self, candidate: Candidate) -> str:
        raise NotImplementedError

    def fetch(self, candidate: Candidate) -> SourceSnapshot:
        query = self.query_for(candidate)
        if self.cache and (cached := self.cache.get(self.source, query)):
            return cached
        try:
            response = self.client.request(
                "POST",
                self.endpoint,
                data={"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "votable", "QUERY": query},
            )
            records = _votable_records(response.content)
        except (httpx.HTTPError, ValueError, OSError) as exc:
            raise ExternalSourceError(self.source, str(exc)) from exc
        snapshot = SourceSnapshot(
            source=self.source,
            query=query,
            release=self.release,
            records=records,
            raw_content=response.content,
            media_type="application/x-votable+xml",
            suffix="vot",
        )
        if self.cache:
            self.cache.put(snapshot)
        return snapshot


class SimbadSource(TapSource):
    source = "SIMBAD"
    release = "SIMBAD4"
    endpoint = "https://simbad.cds.unistra.fr/simbad/sim-tap/sync"

    def query_for(self, candidate: Candidate) -> str:
        radius = self.radius_arcsec / 3600
        return (
            "SELECT TOP 50 main_id, ra, dec, otype, pmra, pmdec "
            "FROM basic WHERE 1=CONTAINS(POINT('ICRS', ra, dec), "
            f"CIRCLE('ICRS', {candidate.ra_deg:.10f}, {candidate.dec_deg:.10f}, {radius:.10f}))"
        )

    @staticmethod
    def hypotheses(snapshot: SourceSnapshot) -> list[CounterpartHypothesis]:
        result = []
        for row in snapshot.records:
            identifier = str(row.get("main_id") or row.get("MAIN_ID"))
            ra = row.get("ra") or row.get("RA")
            dec = row.get("dec") or row.get("DEC")
            if ra is None or dec is None:
                raise ValueError(f"SIMBAD row {identifier} has no coordinates")
            result.append(
                CounterpartHypothesis(
                    id=content_id("counterpart", {"catalog": "SIMBAD", "identifier": identifier}),
                    identifier=identifier,
                    catalogs=["SIMBAD"],
                    ra_deg=float(ra),
                    dec_deg=float(dec),
                    pmra_mas_per_year=_optional_float(row.get("pmra") or row.get("PMRA")),
                    pmdec_mas_per_year=_optional_float(row.get("pmdec") or row.get("PMDEC")),
                    classification=_normalize_simbad_type(row.get("otype") or row.get("OTYPE")),
                    identifiers=[identifier],
                    measurements=row,
                )
            )
        return result


class GaiaSource(TapSource):
    source = "Gaia"
    release = "Gaia DR3"
    endpoint = "https://gea.esac.esa.int/tap-server/tap/sync"

    def query_for(self, candidate: Candidate) -> str:
        radius = self.radius_arcsec / 3600
        return (
            "SELECT TOP 50 source_id, ra, dec, ra_error, dec_error, ref_epoch, pmra, pmdec, "
            "parallax, phot_g_mean_mag, bp_rp, ruwe, classprob_dsc_combmod_star, "
            "classprob_dsc_combmod_galaxy, classprob_dsc_combmod_quasar "
            "FROM gaiadr3.gaia_source "
            "WHERE 1=CONTAINS(POINT('ICRS', ra, dec), "
            f"CIRCLE('ICRS', {candidate.ra_deg:.10f}, {candidate.dec_deg:.10f}, {radius:.10f}))"
        )

    @staticmethod
    def hypotheses(snapshot: SourceSnapshot) -> list[CounterpartHypothesis]:
        result = []
        for row in snapshot.records:
            identifier = f"Gaia DR3 {row['source_id']}"
            ra_error = _optional_float(row.get("ra_error")) or 0
            dec_error = _optional_float(row.get("dec_error")) or 0
            probabilities = {
                "star": _optional_float(row.get("classprob_dsc_combmod_star")),
                "galaxy": _optional_float(row.get("classprob_dsc_combmod_galaxy")),
                "quasar": _optional_float(row.get("classprob_dsc_combmod_quasar")),
            }
            classification = max(
                (item for item in probabilities.items() if item[1] is not None),
                key=lambda item: item[1] or 0,
                default=("unknown", 0),
            )
            nature = classification[0] if (classification[1] or 0) >= 0.8 else None
            result.append(
                CounterpartHypothesis(
                    id=content_id("counterpart", {"catalog": "Gaia DR3", "identifier": identifier}),
                    identifier=identifier,
                    catalogs=["Gaia DR3"],
                    ra_deg=float(row["ra"]),
                    dec_deg=float(row["dec"]),
                    reference_epoch=_optional_float(row.get("ref_epoch")),
                    pmra_mas_per_year=_optional_float(row.get("pmra")),
                    pmdec_mas_per_year=_optional_float(row.get("pmdec")),
                    positional_uncertainty_arcsec=((ra_error**2 + dec_error**2) ** 0.5) / 1000,
                    classification=nature,
                    identifiers=[identifier],
                    measurements=row,
                )
            )
        return result


class AdsSource:
    source = "ADS"
    endpoint = "https://api.adsabs.harvard.edu/v1/search/query"

    def __init__(
        self, client: RetryingHttpClient | None = None, cache: SourceCache | None = None
    ) -> None:
        self.client = client or RetryingHttpClient()
        self.cache = cache

    def fetch(self, identifier: str) -> SourceSnapshot:
        token = os.getenv("ADS_API_TOKEN")
        if not token:
            raise ExternalSourceError("ADS", "ADS_API_TOKEN is not configured", retryable=False)
        query = f'object:"{identifier}" OR full:"{identifier}"'
        if self.cache and (cached := self.cache.get(self.source, query)):
            return cached
        try:
            response = self.client.request(
                "GET",
                self.endpoint,
                headers={"Authorization": f"Bearer {token}"},
                params={
                    "q": query,
                    "fl": "bibcode,title,author,year,abstract,citation_count",
                    "rows": 50,
                },
            )
            records = list(response.json().get("response", {}).get("docs", []))
        except (httpx.HTTPError, ValueError) as exc:
            raise ExternalSourceError("ADS", str(exc)) from exc
        snapshot = SourceSnapshot(
            source="ADS",
            query=query,
            release="ADS metadata",
            records=records,
            raw_content=response.content,
            media_type="application/json",
            suffix="json",
        )
        if self.cache:
            self.cache.put(snapshot)
        return snapshot

    @staticmethod
    def papers(snapshot: SourceSnapshot, identifier: str) -> list[PaperEvidence]:
        ranked: list[PaperEvidence] = []
        needle = identifier.lower()
        for row in snapshot.records:
            title = (
                " ".join(row.get("title") or [])
                if isinstance(row.get("title"), list)
                else str(row.get("title") or "Untitled")
            )
            abstract = row.get("abstract")
            haystack = f"{title} {abstract or ''}".lower()
            exact = 2 if needle in haystack else 0
            citations = int(row.get("citation_count") or 0)
            score = exact + min(citations, 1000) / 1000
            bibcode = str(row.get("bibcode"))
            ranked.append(
                PaperEvidence(
                    id=f"paper:ads:{bibcode}",
                    bibcode=bibcode,
                    title=title,
                    authors=list(row.get("author") or []),
                    year=int(row["year"]) if row.get("year") else None,
                    abstract=abstract,
                    citation_count=citations,
                    relevance_score=score,
                    relevance_reasons=["exact identifier"] if exact else ["ADS object query"],
                )
            )
        ranked.sort(key=lambda paper: (-paper.relevance_score, -(paper.year or 0), paper.bibcode))
        return ranked[:10]


def _optional_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _normalize_simbad_type(value: Any) -> str | None:
    text = str(value or "").lower()
    if "gal" in text:
        return "galaxy"
    if "qso" in text or "quasar" in text:
        return "quasar"
    if "star" in text or text.endswith("*"):
        return "star"
    return None
