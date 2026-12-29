#!/bin/bash
# Backup diário do banco dividendo_bot (só ele; não toca nos outros bancos).
# Roda como root pelo dividendo-bot-backup.timer. Guarda os KEEP mais recentes.
# Só apaga antigos DEPOIS que o novo foi conferido: se o backup falhar, nada some.
set -euo pipefail
umask 077

BANCO=dividendo_bot
DIR="${BACKUP_DIR:-/var/backups/dividendo-bot}"
KEEP="${BACKUP_KEEP:-14}"
TABELAS=(users posicoes dividendos_recebidos snapshots alertas watchlist)

erro() { echo "BACKUP FALHOU: $*" >&2; exit 1; }

[[ "$KEEP" =~ ^[1-9][0-9]*$ ]] || erro "BACKUP_KEEP invalido: $KEEP"
mkdir -p "$DIR"
cd "$DIR"
exec 9> .lock
flock -n 9 || erro "outro backup em andamento"

TMP="$(mktemp "$DIR/.parcial.XXXXXX")"
trap 'rm -f "$TMP"' EXIT

runuser -u postgres -- pg_dump -Fc "$BANCO" > "$TMP" || erro "pg_dump"

# Confere se o arquivo abre e traz os dados das tabelas principais.
LISTA="$(pg_restore -l "$TMP")" || erro "arquivo gerado nao abre"
for t in "${TABELAS[@]}"; do
  grep -qE "TABLE DATA public $t " <<< "$LISTA" || erro "tabela $t ausente no backup"
done

NOVO="${BANCO}_$(date +%F_%H%M%S).dump"
mv "$TMP" "$NOVO"
echo "backup ok: $DIR/$NOVO ($(stat -c %s "$NOVO") bytes)"

# O nome tem a data, então a ordem alfabética é a cronológica.
mapfile -t TODOS < <(find . -maxdepth 1 -type f -name "${BANCO}_????-??-??_??????.dump" -printf '%f\n' | sort -r)
for velho in "${TODOS[@]:$KEEP}"; do
  rm -f -- "$velho"
  echo "removido antigo: $velho"
done
