#!/usr/bin/env bash
# Restores the demo database snapshot (deploy/dev-data/telecom_support_dev.sql.gz) into the local MySQL container.
# DEV / DEMO ONLY: it replaces every table of the dev database. Run from the repo root in Git Bash (Windows) or a shell:
#   bash scripts/restore-dev-data.sh
# Needs: .env (copied from .env.example) and `docker compose up -d` already running (service "mysql").
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

DUMP="deploy/dev-data/telecom_support_dev.sql.gz"
[ -f .env ] || { echo "Missing .env: copy .env.example to .env first"; exit 1; }
[ -f "$DUMP" ] || { echo "Missing $DUMP"; exit 1; }
set -a; . ./.env; set +a

echo "Waiting for MySQL to be healthy..."
for _ in $(seq 1 60); do
  if docker compose exec -T mysql mysqladmin ping -h 127.0.0.1 -uroot -p"$MYSQL_ROOT_PASSWORD" --silent >/dev/null 2>&1; then break; fi
  sleep 2
done

echo "Restoring $DUMP into database $DB_NAME (replaces existing tables)..."
gunzip -c "$DUMP" | docker compose exec -T -e MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql mysql -uroot --default-character-set=utf8mb4 "$DB_NAME"

docker compose exec -T -e MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql mysql -uroot -N "$DB_NAME" -e "
  SELECT CONCAT('users=', (SELECT COUNT(*) FROM users), '  customers=', (SELECT COUNT(*) FROM customers),
                '  cases=', (SELECT COUNT(*) FROM cases), '  audit_events=', (SELECT COUNT(*) FROM audit_events),
                '  migrations=', (SELECT COUNT(*) FROM flyway_schema_history WHERE success = 1));"
echo "Done. Start the app (README step 5)."
