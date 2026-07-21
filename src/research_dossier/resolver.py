from math import hypot

import astropy.units as u
from astropy.coordinates import SkyCoord
from astropy.time import Time

from research_dossier.ids import content_id
from research_dossier.models import (
    Candidate,
    CounterpartHypothesis,
    CounterpartResolution,
    ResolutionStatus,
)


def merge_hypotheses(
    hypotheses: list[CounterpartHypothesis],
    maximum_separation_arcsec: float = 1.0,
) -> list[CounterpartHypothesis]:
    """Merge catalog rows that identify the same sky object.

    Shared identifiers take precedence. Otherwise rows from different catalogs are
    considered compatible when their catalog positions are within one arcsecond.
    """
    groups: list[list[CounterpartHypothesis]] = []
    for hypothesis in sorted(hypotheses, key=lambda item: item.id):
        identifiers = {hypothesis.identifier, *hypothesis.identifiers}
        matched_group = None
        for group in groups:
            group_identifiers = {
                identifier
                for member in group
                for identifier in {member.identifier, *member.identifiers}
            }
            shared_identifier = bool(identifiers & group_identifiers)
            different_catalog = not set(hypothesis.catalogs).intersection(
                catalog for member in group for catalog in member.catalogs
            )
            nearby = any(
                SkyCoord(hypothesis.ra_deg * u.deg, hypothesis.dec_deg * u.deg)
                .separation(SkyCoord(member.ra_deg * u.deg, member.dec_deg * u.deg))
                .arcsecond
                <= maximum_separation_arcsec
                for member in group
            )
            if shared_identifier or (different_catalog and nearby):
                matched_group = group
                break
        if matched_group is None:
            groups.append([hypothesis])
        else:
            matched_group.append(hypothesis)

    merged = []
    for group in groups:
        if len(group) == 1:
            merged.append(group[0])
            continue
        preferred = next(
            (item for item in group if any("Gaia" in catalog for catalog in item.catalogs)),
            group[0],
        )
        merged_identifiers = sorted(
            {
                identifier
                for member in group
                for identifier in {member.identifier, *member.identifiers}
            }
        )
        classifications = sorted(
            {
                value
                for member in group
                for value in [member.classification, *member.classifications]
                if value
            }
        )
        catalogs = sorted({catalog for member in group for catalog in member.catalogs})
        measurements = {
            catalog: member.measurements for member in group for catalog in member.catalogs
        }
        merged.append(
            preferred.model_copy(
                update={
                    "id": content_id(
                        "counterpart", {"components": sorted(item.id for item in group)}
                    ),
                    "identifier": next(
                        (
                            item.identifier
                            for item in group
                            if any("SIMBAD" in catalog for catalog in item.catalogs)
                        ),
                        preferred.identifier,
                    ),
                    "catalogs": catalogs,
                    "identifiers": merged_identifiers,
                    "classification": classifications[0] if len(classifications) == 1 else None,
                    "classifications": classifications,
                    "measurements": measurements,
                }
            )
        )
    return merged


def _propagated_position(match: CounterpartHypothesis, candidate: Candidate) -> SkyCoord:
    if (
        match.reference_epoch is None
        or match.pmra_mas_per_year is None
        or match.pmdec_mas_per_year is None
    ):
        return SkyCoord(match.ra_deg * u.deg, match.dec_deg * u.deg, frame="icrs")
    coordinate = SkyCoord(
        ra=match.ra_deg * u.deg,
        dec=match.dec_deg * u.deg,
        pm_ra_cosdec=match.pmra_mas_per_year * u.mas / u.yr,
        pm_dec=match.pmdec_mas_per_year * u.mas / u.yr,
        obstime=Time(match.reference_epoch, format="jyear"),
        frame="icrs",
    )
    return coordinate.apply_space_motion(new_obstime=Time(candidate.observed_at))


def resolve_counterparts(
    candidate: Candidate,
    hypotheses: list[CounterpartHypothesis],
    human_selected_id: str | None = None,
) -> CounterpartResolution:
    candidate_position = SkyCoord(candidate.ra_deg * u.deg, candidate.dec_deg * u.deg, frame="icrs")
    evaluated: list[CounterpartHypothesis] = []
    for hypothesis in hypotheses:
        propagated = _propagated_position(hypothesis, candidate)
        separation = float(candidate_position.separation(propagated).arcsecond)
        uncertainties = [
            value
            for value in (
                candidate.positional_uncertainty_arcsec,
                hypothesis.positional_uncertainty_arcsec,
            )
            if value is not None
        ]
        combined_sigma = hypot(*uncertainties) if uncertainties else None
        acceptance = min(5.0, max(2.0, 3.0 * combined_sigma if combined_sigma else 2.0))
        normalized = (
            separation / combined_sigma if combined_sigma and combined_sigma > 0 else separation / 2
        )
        evaluated.append(
            hypothesis.model_copy(
                update={
                    "propagated_ra_deg": float(propagated.ra.deg),
                    "propagated_dec_deg": float(propagated.dec.deg),
                    "separation_arcsec": separation,
                    "normalized_separation": normalized,
                    "acceptance_radius_arcsec": acceptance,
                    "viable": separation <= acceptance,
                }
            )
        )
    evaluated.sort(
        key=lambda item: (
            item.normalized_separation if item.normalized_separation is not None else float("inf"),
            item.separation_arcsec if item.separation_arcsec is not None else float("inf"),
            item.id,
        )
    )
    if human_selected_id:
        selected = next((item for item in evaluated if item.id == human_selected_id), None)
        if selected is None:
            raise ValueError(f"Unknown counterpart {human_selected_id}")
        return CounterpartResolution(
            status=ResolutionStatus.SELECTED,
            matches=evaluated,
            selected_id=selected.id,
            human_selected=True,
        )
    viable = [item for item in evaluated if item.viable]
    if len(viable) == 1:
        return CounterpartResolution(
            status=ResolutionStatus.SELECTED,
            matches=evaluated,
            selected_id=viable[0].id,
        )
    if len(viable) > 1:
        return CounterpartResolution(status=ResolutionStatus.AMBIGUOUS, matches=evaluated)
    return CounterpartResolution(status=ResolutionStatus.NONE, matches=evaluated)
