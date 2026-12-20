"""Add manager session expiry, idle tracking, and composite FK to managers."""

import sqlalchemy as sa
from alembic import op

revision = "004"
down_revision = "003"


def upgrade():
    # Remove any orphaned sessions before enforcing the composite FK.
    op.execute(
        sa.text(
            "DELETE FROM manager_sessions WHERE NOT EXISTS ("
            "SELECT 1 FROM managers "
            "WHERE managers.space = manager_sessions.space "
            "AND managers.id = manager_sessions.manager_id)"
        )
    )
    with op.batch_alter_table("manager_sessions") as batch_op:
        batch_op.add_column(
            sa.Column("expires_at", sa.Integer(), nullable=False, server_default="0")
        )
        batch_op.add_column(
            sa.Column("last_seen", sa.Integer(), nullable=False, server_default="0")
        )
        batch_op.create_foreign_key(
            "fk_manager_sessions_manager",
            "managers",
            ["space", "manager_id"],
            ["space", "id"],
        )


def downgrade():
    with op.batch_alter_table("manager_sessions") as batch_op:
        batch_op.drop_constraint("fk_manager_sessions_manager", type_="foreignkey")
        batch_op.drop_column("last_seen")
        batch_op.drop_column("expires_at")
