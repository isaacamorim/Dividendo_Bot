-- 008_alertas_encerrado.sql — stop/take avisa só ao cruzar o limite.
-- encerrado_em NULL = situação ainda em aberto (não avisar de novo).
-- Dos repetidos antigos, o mais recente de cada (usuário, ticker, tipo) fica
-- aberto; os demais são encerrados e marcados como lidos. Nada é apagado.
-- Idempotente. Rodar ANTES de publicar o código que usa encerrado_em.
BEGIN;

ALTER TABLE alertas ADD COLUMN IF NOT EXISTS encerrado_em TIMESTAMPTZ;

UPDATE alertas a
   SET encerrado_em = NOW(), lido = TRUE
 WHERE a.tipo IN ('STOP_LOSS', 'TAKE_PROFIT')
   AND a.user_id IS NOT NULL
   AND a.encerrado_em IS NULL
   AND EXISTS (SELECT 1 FROM alertas b
                WHERE b.user_id = a.user_id AND b.ticker = a.ticker AND b.tipo = a.tipo
                  AND (b.created_at, b.id) > (a.created_at, a.id));

CREATE INDEX IF NOT EXISTS idx_alertas_abertos
    ON alertas(user_id, ticker, tipo) WHERE encerrado_em IS NULL;

COMMIT;
