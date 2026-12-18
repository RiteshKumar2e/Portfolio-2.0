"""Apply the analytics migrations to the configured Turso database.

    cd backend
    python -m app.analytics.migrate
"""

import sys

from ..config import get_settings
from ..turso import TursoClient
from .migrations import MIGRATIONS, apply_migrations


def main() -> int:
    settings = get_settings()
    turso = TursoClient(settings.turso_url, settings.turso_token)
    if not turso.enabled:
        print("TURSO_DATABASE_URL and TURSO_AUTH_TOKEN must be set.", file=sys.stderr)
        return 1
    applied = apply_migrations(turso)
    latest = max(version for version, _, _ in MIGRATIONS)
    print(f"Applied: {applied or 'nothing new'} (schema is at version {latest})")
    turso.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
