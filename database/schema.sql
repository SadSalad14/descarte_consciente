-- =====================================================================
-- Descarte Consciente: criação do banco de dados (DDL)
-- SGBD: PostgreSQL (hospedado no Supabase)
--
-- Pode ser executado quantas vezes quiser: só cria o que ainda não existe.
-- O servidor (backend/app.py) aplica este mesmo esquema ao iniciar, então
-- este arquivo serve como documentação da modelagem e para montar um banco
-- novo do zero (por exemplo, no SQL Editor do Supabase).
-- =====================================================================

-- ---------------------------------------------------------------------
-- usuarios: contas de quem denuncia e informa pontos de coleta.
-- A senha nunca é guardada: só o hash (gerado pelo servidor).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
    id          SERIAL PRIMARY KEY,
    usuario     TEXT UNIQUE NOT NULL,            -- 3 a 20 caracteres: a-z, 0-9 e _
    senha_hash  TEXT NOT NULL,
    criado_em   DOUBLE PRECISION NOT NULL        -- segundos desde 1970 (epoch)
);

-- ---------------------------------------------------------------------
-- denuncias: cada denúncia de falta de coleta, com a foto tirada na hora.
-- usuario_id vira NULL se a conta for excluída (a denúncia permanece
-- no mapa, mas sem nenhuma ligação com a pessoa).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS denuncias (
    id          SERIAL PRIMARY KEY,
    lat         DOUBLE PRECISION NOT NULL,       -- latitude no momento da foto
    lng         DOUBLE PRECISION NOT NULL,       -- longitude no momento da foto
    tipo_lixo   TEXT,                            -- domestico | entulho | reciclavel | volumoso | perigoso
    descricao   TEXT,                            -- opcional, até 500 caracteres
    criado_em   DOUBLE PRECISION NOT NULL,
    usuario_id  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    foto        BYTEA                            -- JPEG reduzido pelo app (denúncias antigas não têm)
);

-- ---------------------------------------------------------------------
-- pontos_coleta: ecopontos e cooperativas de reciclagem.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pontos_coleta (
    id          SERIAL PRIMARY KEY,
    nome        TEXT NOT NULL,
    lat         DOUBLE PRECISION NOT NULL,
    lng         DOUBLE PRECISION NOT NULL,
    tipo        TEXT,                            -- ecoponto | cooperativa | outro
    criado_em   DOUBLE PRECISION NOT NULL,
    usuario_id  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL
);

-- Índices: aceleram a espera de 50 s entre denúncias e as contagens do perfil
CREATE INDEX IF NOT EXISTS idx_denuncias_usuario     ON denuncias (usuario_id, criado_em);
CREATE INDEX IF NOT EXISTS idx_pontos_coleta_usuario ON pontos_coleta (usuario_id);

-- ---------------------------------------------------------------------
-- Segurança (RLS): bloqueia o acesso pela API pública do Supabase.
-- Só o nosso servidor, que conecta como dono das tabelas, lê e grava.
-- ---------------------------------------------------------------------
ALTER TABLE usuarios      ENABLE ROW LEVEL SECURITY;
ALTER TABLE denuncias     ENABLE ROW LEVEL SECURITY;
ALTER TABLE pontos_coleta ENABLE ROW LEVEL SECURITY;
