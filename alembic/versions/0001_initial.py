"""Initial investigation and feedback ledger."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0001_initial"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "investigations",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("candidate_id", sa.String(length=160), nullable=False),
        sa.Column("parent_id", sa.String(length=64), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(["parent_id"], ["investigations.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_investigations_candidate_id", "investigations", ["candidate_id"])
    op.create_index("ix_investigations_created_at", "investigations", ["created_at"])
    op.create_index("ix_investigations_status", "investigations", ["status"])
    op.create_index("ix_investigations_updated_at", "investigations", ["updated_at"])
    op.create_table(
        "feedback",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("investigation_id", sa.String(length=64), nullable=False),
        sa.Column("target_id", sa.String(length=160), nullable=False),
        sa.Column("judgment", sa.String(length=24), nullable=False),
        sa.Column("note", sa.String(length=2000), nullable=True),
        sa.Column("reviewer", sa.String(length=160), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["investigation_id"], ["investigations.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_feedback_investigation_id", "feedback", ["investigation_id"])
    op.create_index("ix_feedback_target_id", "feedback", ["target_id"])
    op.create_table(
        "stage_runs",
        sa.Column("id", sa.String(length=160), primary_key=True),
        sa.Column("investigation_id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(["investigation_id"], ["investigations.id"]),
    )
    op.create_index("ix_stage_runs_investigation_id", "stage_runs", ["investigation_id"])
    op.create_index("ix_stage_runs_status", "stage_runs", ["status"])
    op.create_table(
        "artifact_refs",
        sa.Column("id", sa.String(length=160), primary_key=True),
        sa.Column("investigation_id", sa.String(length=64), nullable=False),
        sa.Column("kind", sa.String(length=80), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(["investigation_id"], ["investigations.id"]),
    )
    op.create_index("ix_artifact_refs_investigation_id", "artifact_refs", ["investigation_id"])
    op.create_index("ix_artifact_refs_kind", "artifact_refs", ["kind"])
    op.create_index("ix_artifact_refs_sha256", "artifact_refs", ["sha256"])
    op.create_table(
        "source_queries",
        sa.Column("id", sa.String(length=160), primary_key=True),
        sa.Column("investigation_id", sa.String(length=64), nullable=False),
        sa.Column("source", sa.String(length=80), nullable=False),
        sa.Column("query", sa.String(length=8000), nullable=False),
        sa.Column("retrieved_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(["investigation_id"], ["investigations.id"]),
    )
    op.create_index("ix_source_queries_investigation_id", "source_queries", ["investigation_id"])
    op.create_index("ix_source_queries_source", "source_queries", ["source"])
    op.create_table(
        "events",
        sa.Column("id", sa.String(length=160), primary_key=True),
        sa.Column("investigation_id", sa.String(length=64), nullable=False),
        sa.Column("event_type", sa.String(length=80), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(["investigation_id"], ["investigations.id"]),
    )
    op.create_index("ix_events_investigation_id", "events", ["investigation_id"])
    op.create_index("ix_events_event_type", "events", ["event_type"])
    op.create_index("ix_events_created_at", "events", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_events_created_at", table_name="events")
    op.drop_index("ix_events_event_type", table_name="events")
    op.drop_index("ix_events_investigation_id", table_name="events")
    op.drop_table("events")
    op.drop_index("ix_source_queries_source", table_name="source_queries")
    op.drop_index("ix_source_queries_investigation_id", table_name="source_queries")
    op.drop_table("source_queries")
    op.drop_index("ix_artifact_refs_sha256", table_name="artifact_refs")
    op.drop_index("ix_artifact_refs_kind", table_name="artifact_refs")
    op.drop_index("ix_artifact_refs_investigation_id", table_name="artifact_refs")
    op.drop_table("artifact_refs")
    op.drop_index("ix_stage_runs_status", table_name="stage_runs")
    op.drop_index("ix_stage_runs_investigation_id", table_name="stage_runs")
    op.drop_table("stage_runs")
    op.drop_index("ix_feedback_target_id", table_name="feedback")
    op.drop_index("ix_feedback_investigation_id", table_name="feedback")
    op.drop_table("feedback")
    op.drop_index("ix_investigations_updated_at", table_name="investigations")
    op.drop_index("ix_investigations_status", table_name="investigations")
    op.drop_index("ix_investigations_created_at", table_name="investigations")
    op.drop_index("ix_investigations_candidate_id", table_name="investigations")
    op.drop_table("investigations")
