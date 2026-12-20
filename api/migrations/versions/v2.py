"""Track workspace last-seen timestamps for idle demo cleanup."""

from alembic import op
from sqlalchemy import Column, ForeignKey, Integer, String

revision = "002"
down_revision = "001"


def upgrade():
    op.create_table(
        "session_activity",
        Column("space", String, ForeignKey("spaces.id"), primary_key=True),
        Column("last_seen", Integer, nullable=False),
    )


def downgrade():
    op.drop_table("session_activity")
