# Descarte Consciente

Aplicativo de celular para denunciar **falta de coleta de lixo** e mostrar, em um mapa de calor, onde os problemas se concentram. Projeto da equipe **Descarte Consciente** (turma 4NA, Machine Learning, Uninassau) para o desafio **Gestão digital de resíduos sólidos urbanos**, do Banco de Oportunidades da Prefeitura do Recife.

## O que o app faz

* Mapa com a localização do usuário, botão de ressincronizar e bússola.

* **Denúncia com foto tirada na hora** (a câmera é do próprio app, sem galeria). A localização é registrada no instante da foto. O usuário escolhe o tipo de lixo e o app sugere o caminhão ideal.

* Registro de pontos de coleta (ecopontos e cooperativas).

* **Mancha de calor** onde há 3 ou mais denúncias próximas; abaixo disso, um círculo branco. Tocar numa mancha mostra as fotos daquele local.

* Contas de usuário: criar conta, entrar, sair e excluir conta. Ver o mapa é livre; denunciar exige login.

O agrupamento das denúncias usa **DBSCAN** (aprendizado de máquina não supervisionado, scikit-learn).

## Arquitetura

```
 Aplicativo (React Native / Expo)
        |  api.js (única porta de saída; envia foto, comentário e token de login)
        v
 Servidor (Python + Flask, no Render)
        |  hash de senha, token JWT, validações, DBSCAN
        +---> Gemini API (google-genai / gemini-3.5-flash-lite: valida foto e comentário antes de gravar)
        v
 Banco de dados (PostgreSQL, no Supabase)

```

## Estrutura do repositório

```
descarte_consciente/
├── backend/      servidor Flask (app.py, requirements.txt, .env.example, tests/)
├── database/     schema.sql (criação das tabelas) e seed.sql (dados iniciais)
├── mobile/       código do aplicativo (App.js, api.js e telas)
└── docs/         documentação técnica (arquitetura da solução)

```

| Arquivo (mobile/) | Responsabilidade | 
| ----- | ----- | 
| `App.js` | Mapa, localização, dados do servidor e decisão mancha de calor x círculo branco | 
| `api.js` | Toda a comunicação com o servidor e a sessão de login | 
| `Gui.js` | Camada visual por cima do mapa (barra de localização, bússola, perfil, botões) | 
| `DenunciaModal.js` | Janela de denúncia e de ponto de coleta | 
| `CameraTela.js` | Câmera do app: foto + localização no instante do clique | 
| `PerfilModal.js` | Entrar, criar conta, sair e excluir conta | 
| `FotosModal.js` | Fotos das denúncias de um local | 
| `tiposLixo.js` | Tipos de lixo e caminhão ideal | 

## Como executar

### 1. Banco de dados

No SQL Editor do Supabase (ou em qualquer PostgreSQL), rode nesta ordem:

1. `database/schema.sql` (cria as tabelas; pode rodar mais de uma vez)

2. `database/seed.sql` (cadastra os pontos de coleta de exemplo; também é seguro rodar mais de uma vez)

### 2. Servidor

```
cd backend
pip install -r requirements.txt
cp .env.example .env        # preencha DATABASE_URL, JWT_SECRET e GEMINI_API_KEY
export $(grep -v '^#' .env | xargs)
python app.py               # ou, em produção: gunicorn app:app

```

No Render: Web Service apontando para a pasta `backend` (Root Directory), Build Command `pip install -r requirements.txt`, Start Command `gunicorn app:app` e as variáveis `DATABASE_URL`, `JWT_SECRET` e `GEMINI_API_KEY` configuradas.

### 3. Aplicativo

O desenvolvimento foi feito no **Expo Snack** (SDK 54). Crie um Snack, copie os arquivos de `mobile/`, aceite as dependências e abra no celular com o **Expo Go**. Antes, ajuste o endereço do servidor em `mobile/api.js`.

Dependências: `react-native-maps`, `expo-location`, `expo-camera`, `expo-image-manipulator`, `@react-native-async-storage/async-storage` e `@expo/vector-icons`.

### 4. Testes

Os testes de integração do servidor (52 verificações) rodam em um PostgreSQL **local** de teste:

```
createdb descarte_test
pip install -r backend/requirements.txt -r backend/requirements-dev.txt
export TEST_DATABASE_URL="postgresql://USUARIO:SENHA@localhost:5432/descarte_test"
python backend/tests/test_integracao.py

```

O teste apaga as tabelas do banco informado, por isso só roda se o nome terminar em `_test` e o endereço não for do Supabase nem do Render.

## Documentação

A arquitetura da solução está em `docs/Documentacao_AV2_Arquitetura.pdf`, com diagramas, modelo do banco, fluxos e decisões.

## Rotas do servidor

| Rota | Login | Função | 
| ----- | ----- | ----- | 
| `POST /auth/registrar` | não | Cria conta e devolve o token | 
| `POST /auth/entrar` | não | Login (limite de 10 tentativas em 10 min) | 
| `GET /auth/eu` | sim | Valida o token e devolve as contagens da conta | 
| `POST /auth/excluir-conta` | sim | Apaga a conta (pede a senha) | 
| `POST /denuncias` | sim | Valida foto e comentário na IA e registra denúncia (foto JPEG obrigatória; espera de 50 s entre envios válidos) | 
| `GET /denuncias/<id>/foto64` | sim | Foto da denúncia em base64 (usada pelo app) | 
| `GET /denuncias/<id>/foto` | sim | A mesma foto como arquivo JPEG | 
| `GET /heatmap` | não | Grupos de denúncias (DBSCAN) com intensidade e fotos de cada local | 
| `GET /pontos-coleta` | não | Pontos de coleta | 
| `POST /pontos-coleta` | sim | Cadastra um ponto de coleta | 

## Segurança

* Senhas guardadas apenas como **hash**; login com **token JWT** de 30 dias.

* Segredos (`DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`) só em variáveis de ambiente, nunca no código.

* Consultas ao banco parametrizadas (proteção contra injeção de SQL).

* **RLS** ligado nas tabelas: a API pública do Supabase não acessa os dados; só o servidor.

* Fotos só podem ser vistas por usuários logados.

## Limitações conhecidas

* Não há recuperação de senha (o cadastro não usa e-mail).

* O token fica no armazenamento comum do aparelho, não no armazenamento seguro do sistema.

* No plano gratuito, o servidor "dorme" e a primeira resposta pode levar cerca de 1 minuto; o banco pode ser pausado após cerca de uma semana sem uso.

* A validação automática por IA (`google-genai` / `gemini-3.5-flash-lite`) analisa a imagem e o comentário antes de gravar, podendo apresentar variações em fotos ambíguas e contando com exceção configurada no prompt para palavra-chave de teste em apresentações.

## Equipe

| Integrante | Papel técnico | Github | 
| ----- | ----- | ----- | 
| Silas Francisco | Front-end | \- | 
| Tiago da Silva | Front-end | \- | 
| Cayo Alexandre | Back-end | \- | 
| Lucas Matheus | Banco de dados | \- | 
| Maciel Henrique | Back-end e servidor | [SadSalad](https://github.com/SadSalad14) | 
