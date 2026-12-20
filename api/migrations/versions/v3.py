"""Add operations manager accounts, sessions, and login/update audit log."""

from alembic import op
from sqlalchemy import Column, ForeignKey, Integer, String, UniqueConstraint

revision = "003"
down_revision = "002"


def upgrade():
    op.create_table(
        "managers",
        Column("space", String, ForeignKey("spaces.id"), primary_key=True),
        Column("id", String, primary_key=True),
        Column("name", String, nullable=False),
        Column("email", String, nullable=False),
        Column("role", String, nullable=False),
        Column("password_hash", String, nullable=False),
        Column("created_at", String, nullable=False),
        UniqueConstraint("space", "email"),
    )
    op.create_table(
        "manager_sessions",
        Column("token_hash", String, primary_key=True),
        Column("space", String, ForeignKey("spaces.id"), nullable=False),
        Column("manager_id", String, nullable=False),
        Column("created_at", String, nullable=False),
    )
    op.create_table(
        "audit_log",
        Column("id", String, primary_key=True),
        Column("space", String, ForeignKey("spaces.id"), nullable=False),
        Column("kind", String, nullable=False),  # "login" | "logout" | "register" | "update"
        Column("actor_name", String, nullable=False),
        Column("actor_email", String, nullable=False),
        Column("action", String, nullable=False),
        Column("month", String, nullable=False),
        Column("revision", Integer, nullable=False),
        Column("detail", String, nullable=False),
        Column("created_at", String, nullable=False),
    )


def downgrade():
    op.drop_table("audit_log")
    op.drop_table("manager_sessions")
    op.drop_table("managers")
