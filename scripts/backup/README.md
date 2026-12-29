# Backup do banco

`dividendo-bot-backup.timer` roda todo dia às 03:30 e guarda os 14 mais recentes
em `/var/backups/dividendo-bot` (só o root lê).

```bash
# instalar (uma vez, como root)
cp /opt/dividendo-bot/scripts/backup/dividendo-bot-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now dividendo-bot-backup.timer

systemctl start dividendo-bot-backup                               # fazer um agora
journalctl -u dividendo-bot-backup -n 20                           # ver o resultado
bash /opt/dividendo-bot/scripts/backup/testar_restauracao.sh       # provar que restaura
```

A cópia fica no mesmo servidor: protege contra erro, não contra perder a máquina.
