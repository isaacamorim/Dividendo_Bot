#!/bin/bash
# Prova que o backup mais recente restaura: carrega num banco temporário, conta
# as linhas e apaga o temporário. Nunca escreve no banco dividendo_bot.
set -euo pipefail

DIR="${BACKUP_DIR:-/var/backups/dividendo-bot}"
TESTE="dividendo_teste_restore_$$"
ULTIMO="$(find "$DIR" -maxdepth 1 -type f -name 'dividendo_bot_*.dump' | sort | tail -1)"
[ -n "$ULTIMO" ] || { echo "nenhum backup em $DIR" >&2; exit 1; }
cd /

pg() { runuser -u postgres -- "$@"; }
pg createdb "$TESTE"
trap 'pg dropdb "$TESTE"' EXIT

echo "restaurando $ULTIMO em $TESTE"
pg pg_restore --no-owner --no-privileges --exit-on-error -d "$TESTE" < "$ULTIMO"
pg psql -v ON_ERROR_STOP=1 -d "$TESTE" -c "
  SELECT (SELECT count(*) FROM users)                AS usuarios,
         (SELECT count(*) FROM posicoes)             AS posicoes,
         (SELECT count(*) FROM dividendos_recebidos) AS dividendos,
         (SELECT count(*) FROM snapshots)            AS snapshots,
         (SELECT count(*) FROM alertas)              AS alertas"
echo "restauracao ok"
