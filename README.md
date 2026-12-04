# Descarte Consciente

Aplicativo mobile e API backend para registrar denúncias de descarte irregular de lixo, consultar pontos de coleta e visualizar a concentração de ocorrências em mapa e mapa de calor (*heatmap*).

## Novidades desta versão

- **Validação de imagens e comentários com IA (`POST /denuncias`)**: antes de aplicar o *cooldown* de 50 segundos ou gravar no banco, o backend envia a imagem JPEG decodificada e o comentário/complemento (`descricao`) para a API do Gemini (`google-genai`, modelo `gemini-3.5-flash-lite`), exigindo retorno estruturado em JSON (`eh_lixo` e `motivo`).
- **Bloqueio de envios inválidos e suporte a teste em apresentação**: imagens que não correspondem a lixo são rejeitadas com status `400` sem salvar no banco nem ativar o *cooldown*, mantendo a exceção configurada no *prompt* para palavra-chave de teste no comentário durante demonstrações.
- **Novas dependências e variável de ambiente**: inclusão de `google-genai` e `Pillow` em `backend/requirements.txt` e configuração de `GEMINI_API_KEY` no servidor.

## Estrutura do projeto

- **`mobile/` (React Native)**: interface do aplicativo (`App.js`, `CameraTela.js`, `DenunciaModal.js`, `FotosModal.js`, `Gui.js`, `PerfilModal.js`, `api.js`, `index.js`, `tiposLixo.js`) para autenticação, captura de foto, geolocalização, envio de denúncias/pontos de coleta e renderização do mapa e *heatmap*.
- **`backend/` (Python / Flask / Gunicorn)**: servidor publicado no Render (`backend/app.py` e `backend/requirements.txt`). Gerencia contas com hash de senha (`werkzeug.security`) e tokens JWT (`PyJWT`), aplica *rate limit* e *cooldown* de 50s por usuário, valida imagens com Gemini e agrupa coordenadas com `DBSCAN` (`scikit-learn` e `numpy`) na rota `GET /heatmap`.
- **`database/` (PostgreSQL / Supabase)**: scripts estruturais e iniciais (`database/schema.sql` e `database/seed.sql`) para `usuarios`, `denuncias` (`criado_em` em timestamp Unix `DOUBLE PRECISION` e `foto` em `BYTEA`) e `pontos_coleta`, com `Row Level Security` (RLS) habilitado para restringir o acesso direto à API pública.

## Variáveis de ambiente (Render)

Defina estas variáveis no painel do Render (nunca comite segredos no repositório):

- `DATABASE_URL`: string de conexão do PostgreSQL no Supabase (*Session pooler*).
- `JWT_SECRET`: chave secreta aleatória (mínimo de 32 caracteres) usada para assinar os tokens JWT.
- `GEMINI_API_KEY`: chave da API do Google AI Studio usada na validação de imagens.

## Como executar e dar manutenção

1. Configure `DATABASE_URL`, `JWT_SECRET` e `GEMINI_API_KEY` no ambiente local ou no Render.
2. Instale as dependências do backend com `pip install -r backend/requirements.txt`.
3. Inicie o servidor com `gunicorn backend.app:app` (ou `python backend/app.py` em desenvolvimento).
4. Confira a URL base configurada em `mobile/api.js` e execute o aplicativo React Native.