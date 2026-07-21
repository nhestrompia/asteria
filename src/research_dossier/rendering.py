from research_dossier.models import Investigation


def render_markdown(investigation: Investigation) -> str:
    if not investigation.candidate or not investigation.dossier:
        raise ValueError("Investigation has no dossier")
    candidate = investigation.candidate
    lines = [
        f"# Research Dossier: {candidate.source_id}",
        "",
        f"**Status:** {investigation.status.value}",
        f"**Coordinates:** {candidate.ra_deg:.6f}°, {candidate.dec_deg:.6f}° (ICRS)",
        f"**Observed:** {candidate.observed_at.isoformat()}",
        "",
        "## Summary",
        "",
    ]
    for sentence in investigation.dossier.summary:
        markers = " ".join(f"[^{ref}]" for ref in sentence.evidence_refs)
        lines.append(f"{sentence.text} {markers}")
        lines.append("")
    lines.extend(["## Counterparts", ""])
    if investigation.resolution:
        lines.append(f"Resolution: **{investigation.resolution.status.value}**")
        lines.append("")
        lines.append("| Identifier | Catalogs | Separation | Viable |")
        lines.append("|---|---|---:|:---:|")
        for match in investigation.resolution.matches:
            separation = (
                f"{match.separation_arcsec:.3f} arcsec"
                if match.separation_arcsec is not None
                else "—"
            )
            viability = "yes" if match.viable else "no"
            catalogs = ", ".join(match.catalogs)
            lines.append(f"| {match.identifier} | {catalogs} | {separation} | {viability} |")
    lines.extend(["", "## Literature", ""])
    if investigation.papers:
        for paper in investigation.papers:
            lines.append(
                f"- **{paper.title}** ({paper.year or 'n.d.'}), `{paper.bibcode}` [^{paper.id}]"
            )
    else:
        lines.append("No ranked literature evidence is available.")
    lines.extend(["", "## Deterministic Findings", ""])
    for finding in investigation.findings:
        refs = " ".join(f"[^{ref}]" for ref in [finding.id, *finding.evidence_refs])
        lines.append(f"- **{finding.title}** — {finding.explanation} {refs}")
    lines.extend(["", "## Open Questions", ""])
    for sentence in investigation.dossier.open_questions:
        lines.append(f"- {sentence.text} {' '.join(f'[^{ref}]' for ref in sentence.evidence_refs)}")
    lines.extend(["", "## Suggested Follow-up", ""])
    for sentence in investigation.dossier.suggested_followup:
        lines.append(f"- {sentence.text} {' '.join(f'[^{ref}]' for ref in sentence.evidence_refs)}")
    if investigation.source_failures:
        lines.extend(["", "## Source Failures", ""])
        for failure in investigation.source_failures:
            lines.append(f"- **{failure.source}:** {failure.message}")
    lines.extend(["", "## Evidence Index", ""])
    for evidence in investigation.evidence:
        retrieved = evidence.retrieved_at.isoformat()
        lines.append(
            f"[^{evidence.id}]: {evidence.source} — {evidence.title}; retrieved {retrieved}."
        )
    for paper in investigation.papers:
        lines.append(f"[^{paper.id}]: ADS `{paper.bibcode}` — {paper.title}.")
    for finding in investigation.findings:
        lines.append(f"[^{finding.id}]: Deterministic rule `{finding.rule_id}`.")
    return "\n".join(lines).strip() + "\n"
