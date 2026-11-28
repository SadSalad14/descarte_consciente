-- =====================================================================
-- Descarte Consciente: inserção de dados iniciais
-- Rode DEPOIS do schema.sql. Pode ser executado várias vezes sem duplicar.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Pontos de coleta de exemplo (só insere se ainda não existir um com o mesmo nome).
--    Troque pelos pontos reais levantados pela equipe quando tiver.
-- ---------------------------------------------------------------------
INSERT INTO pontos_coleta (nome, lat, lng, tipo, criado_em)
SELECT v.nome, v.lat, v.lng, v.tipo, EXTRACT(EPOCH FROM now())
FROM (VALUES
    ('Ecoponto Boa Vista',         -8.0578, -34.8829, 'ecoponto'),
    ('Cooperativa Recife Recicla', -8.0631, -34.8711, 'cooperativa')
) AS v(nome, lat, lng, tipo)
WHERE NOT EXISTS (SELECT 1 FROM pontos_coleta p WHERE p.nome = v.nome);

-- ---------------------------------------------------------------------
-- 2) OPCIONAL: conta de demonstração (usuário: demo | senha: demo12345).
--    Para ativar, remova os "-- " das linhas abaixo.
--    Atenção: quem conhece a senha consegue entrar. Não deixe ativa em produção.
-- ---------------------------------------------------------------------
-- INSERT INTO usuarios (usuario, senha_hash, criado_em)
-- VALUES ('demo', 'scrypt:32768:8:1$ZPnYMHb05xjSpcIc$a25da6c732d84680af10da975f88b58ef2243c354282ebd82bb88ff0f3d4a0780c627e1ac2d6f8a1bbfed9cc984e96248134af1e4946cb2f232dc312100561a1', EXTRACT(EPOCH FROM now()))
-- ON CONFLICT (usuario) DO NOTHING;

-- ---------------------------------------------------------------------
-- 3) OPCIONAL, SÓ PARA BANCO DE TESTES: denúncias de exemplo sem foto, para ver o
--    mapa de calor funcionando (4 próximas formam uma mancha; 1 fica isolada).
--    NÃO rode no banco de produção: criaria denúncias falsas no mapa.
-- ---------------------------------------------------------------------
-- INSERT INTO denuncias (lat, lng, tipo_lixo, descricao, criado_em) VALUES
--     (-8.0560, -34.8820, 'entulho',    'exemplo', EXTRACT(EPOCH FROM now())),
--     (-8.0562, -34.8822, 'entulho',    'exemplo', EXTRACT(EPOCH FROM now())),
--     (-8.0565, -34.8818, 'domestico',  'exemplo', EXTRACT(EPOCH FROM now())),
--     (-8.0559, -34.8825, 'volumoso',   'exemplo', EXTRACT(EPOCH FROM now())),
--     (-8.0700, -34.8900, 'reciclavel', 'exemplo', EXTRACT(EPOCH FROM now()));
