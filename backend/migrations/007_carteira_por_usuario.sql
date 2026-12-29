-- 007_carteira_por_usuario.sql — cada posição/dividendo passa a ter dono.
-- O que já existe fica com o usuário 'isaac'. Idempotente e em transação: se
-- 'isaac' não existir, falha sem alterar nada.
-- Rodar ANTES de publicar o código que usa user_id.
BEGIN;

ALTER TABLE posicoes             ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id);
ALTER TABLE dividendos_recebidos ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id);
-- NULL em alertas = alerta do scan (NOVO_BUY/SAIU_BUY), visível a todos.
ALTER TABLE alertas ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;

DO $$
DECLARE dono INTEGER;
BEGIN
  SELECT id INTO dono FROM users WHERE username = 'isaac';
  IF dono IS NULL THEN
    RAISE EXCEPTION 'usuario isaac nao encontrado; nada foi alterado';
  END IF;
  UPDATE posicoes             SET user_id = dono WHERE user_id IS NULL;
  UPDATE dividendos_recebidos SET user_id = dono WHERE user_id IS NULL;
  UPDATE alertas              SET user_id = dono
   WHERE user_id IS NULL AND tipo IN ('STOP_LOSS', 'TAKE_PROFIT');
END $$;

ALTER TABLE posicoes             ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE dividendos_recebidos ALTER COLUMN user_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_posicoes_user   ON posicoes(user_id);
CREATE INDEX IF NOT EXISTS idx_dividendos_user ON dividendos_recebidos(user_id);
CREATE INDEX IF NOT EXISTS idx_alertas_user    ON alertas(user_id);

COMMIT;
