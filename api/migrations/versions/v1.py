"""Initial workspace-scoped schema. Keep schema_v1 immutable in future revisions."""

from alembic import op

from api.schema_v1 import metadata

revision = "001"
down_revision = None


def upgrade():
    metadata.create_all(op.get_bind())


def downgrade():
    metadata.drop_all(op.get_bind())
