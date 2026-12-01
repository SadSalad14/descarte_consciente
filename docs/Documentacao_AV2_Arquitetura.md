# **Documentação do Projeto - Banco de Oportunidades (AV2)**

*Foco desta versão: Arquitetura da Solução. Novembro de 2026.*

## **1. Informações da Equipe**

<!-- sem-cabecalho -->
| | |
| :--- | :--- |
| **Nome da Equipe:** | EcoPoint |
| **Aplicativo:** | EcoPoint |
| **Disciplina:** | Machine Learning |
| **Turma:** | 4NA |
| **Desafio Escolhido:** | Gestão Digital de Resíduos Sólidos Urbanos (Banco de Oportunidades do Coreto, Prefeitura do Recife) |
| **Repositório:** | https://github.com/SadSalad14/descarte_consciente |
| **Protótipo (AV1):** | https://www.figma.com/proto/ntnpQZQPrrjCg3Hd0Xropg?node-id=0-1&t=NRV8jhKEieOvz9Xs-6 |

### **Integrantes (5 pessoas)**

| Integrante | Matrícula | Papel técnico |
| :--- | :--- | :--- |
| Silas Francisco | 01615296 | Front-end |
| Tiago da Silva | 01725922 | Front-end |
| Cayo Alexandre | 01813773 | Back-end |
| Lucas Matheus | 01831122 | Banco de dados |
| Maciel Henrique | 01859382 | Back-end e servidor |

## **2. Definição do Problema**

A gestão de resíduos sólidos no município enfrenta desafios de eficiência na coleta, tratamento inadequado dos materiais e, principalmente, falta de dados para otimizar o sistema como um todo. Sem informações centralizadas sobre onde a coleta falha, a população não tem um canal simples para avisar, e o poder público tem dificuldade de identificar pontos críticos a tempo de agir.

**Dores do usuário**

- **Cidadão:** não sabe a quem avisar quando o lixo deixa de ser coletado e não sabe onde ficam os pontos de coleta e reciclagem mais próximos.
- **Gestão pública:** não recebe dados georreferenciados nem evidências das ocorrências, e não enxerga onde os problemas se concentram.

**Impacto da falta de uma solução:** custos operacionais maiores, menor taxa de reciclagem, resposta lenta às solicitações da população e piora da limpeza urbana.

## **3. Proposta de Solução (Escopo AV2)**

O **EcoPoint** é um aplicativo de celular em que qualquer pessoa registra a falta de coleta de lixo no local onde está, com uma **foto tirada na hora** como prova, e vê em um **mapa de calor** onde as denúncias se concentram. Um algoritmo de Machine Learning (DBSCAN) agrupa as denúncias próximas e mede a gravidade de cada local. Pontos de coleta e reciclagem também aparecem no mapa.

**Público-alvo:** cidadãos do Recife, que denunciam e consultam, e o poder público, beneficiário dos dados gerados.

**Principais benefícios:** canal simples de denúncia, evidência fotográfica georreferenciada, visão da concentração dos problemas, informação sobre pontos de coleta e dados para a tomada de decisão.

**Funcionalidades implementadas na AV2**

| Funcionalidade | Descrição |
| :--- | :--- |
| Mapa e localização | Mapa com a posição do usuário, botão de ressincronizar e bússola. |
| Contas de usuário | Criar conta, entrar, sair e excluir conta. Ver o mapa é livre; denunciar exige login. |
| Denúncia com foto | Foto obrigatória tirada na hora (sem galeria). A localização é registrada no instante da foto. O usuário escolhe o tipo de lixo e o app sugere o caminhão ideal. Espera de 50 segundos entre denúncias. |
| Pontos de coleta | Consulta e cadastro de ecopontos e cooperativas. |
| Mapa de calor | Grupos com 3 ou mais denúncias próximas viram mancha de calor; abaixo disso, aparece um círculo branco. |
| Fotos por local | Ao tocar numa mancha, o usuário logado vê as fotos das denúncias daquele local. |
| Persistência | Banco PostgreSQL na nuvem, com painel para consultar, editar e apagar dados. |

**Fora do escopo desta entrega (evolução futura):** verificação automática do tipo de lixo por IA a partir da foto, previsão de áreas de risco, painel para a gestão pública, otimização de rotas de coleta, agendamento de coleta especial e notificações.

## **4. Protótipo Navegável e Aplicação Implementada**

> - **Ferramenta do protótipo:** Figma
> - **Link do protótipo:** https://www.figma.com/proto/ntnpQZQPrrjCg3Hd0Xropg?node-id=0-1&t=NRV8jhKEieOvz9Xs-6
> - **Aplicação:** React Native com Expo (desenvolvida no Expo Snack e executada no Expo Go). Código em `mobile/`.

### **Descrição do Fluxo (Jornada do Usuário)**

1. Ao abrir, o app pede a localização e centraliza o mapa. Qualquer pessoa vê as manchas de calor e os pontos de coleta, sem precisar de conta.
2. Para denunciar ou informar um ponto, a pessoa toca no sino vermelho. Se não estiver logada, abre a janela Entrar ou Criar conta (também acessível pelo ícone de perfil).
3. Na denúncia, toca em "Tirar foto do lixo" (câmera do app), escolhe o tipo de lixo, vê o caminhão ideal, descreve o problema (opcional) e envia.
4. O servidor valida e grava. O mapa é recarregado e mostra o resultado do agrupamento feito pelo DBSCAN.
5. Para informar um ponto de coleta, usa a segunda aba da janela, com nome e tipo, na localização atual.
6. Ao tocar numa mancha, vê as fotos do local.
7. No perfil, consulta suas contagens, sai da conta ou a exclui (a senha é pedida de novo).

## **5. Arquitetura da Solução**

### **5.1 Visão geral**

A solução segue uma arquitetura **cliente-servidor em três camadas**, com comunicação **REST sobre HTTPS** em JSON e autenticação **sem estado** por token JWT.

- **Apresentação:** aplicativo React Native, que também acessa o GPS e a câmera do aparelho e exibe o mapa (Google Maps, via react-native-maps).
- **Aplicação:** servidor Flask, que concentra as regras de negócio, a segurança e o algoritmo de Machine Learning.
- **Dados:** banco PostgreSQL, acessado apenas pelo servidor.

<!-- diagrama: arquitetura -->
```mermaid
flowchart LR
    subgraph Celular
        A["App React Native + Expo"] --> B["api.js"]
    end
    subgraph Nuvem
        C["Servidor Flask no Render"]
        D[("PostgreSQL no Supabase")]
    end
    B -->|"HTTPS + token JWT"| C
    C -->|"SQL parametrizado"| D
```

### **5.2 Tecnologias utilizadas**

| Camada | Tecnologia | Função |
| :--- | :--- | :--- |
| Aplicativo | JavaScript, React Native e Expo (SDK 54) | Linguagem e framework para gerar o app Android e iOS com um único código |
| Aplicativo | Expo Snack e Expo Go | Editor online e aplicativo de teste no celular |
| Aplicativo | react-native-maps | Mapa, mancha de calor, círculos, pinos e controle da câmera do mapa |
| Aplicativo | expo-location | GPS, permissão de localização e nome do bairro |
| Aplicativo | expo-camera e expo-image-manipulator | Câmera do app e redução da foto antes do envio |
| Aplicativo | AsyncStorage | Guardar a sessão de login e o horário do último envio |
| Servidor | Python e Flask | Rotas, regras de negócio e validações |
| Servidor | gunicorn | Servidor de produção do Flask |
| Servidor | PyJWT e Werkzeug | Token de login e hash de senha |
| Servidor | psycopg2-binary | Conexão com o PostgreSQL |
| Servidor | scikit-learn e NumPy | Algoritmo DBSCAN e cálculos |
| Dados | PostgreSQL (Supabase) | Armazenamento das contas, denúncias, fotos e pontos de coleta |
| Infraestrutura | Render, GitHub e Figma | Hospedagem do servidor, código-fonte e protótipo |

### **5.3 Estrutura do repositório**

```
descarte_consciente/
├── backend/      servidor Flask (app.py, requirements.txt, .env.example, tests/)
├── database/     schema.sql (criação das tabelas) e seed.sql (dados iniciais)
├── mobile/       código do aplicativo (App.js, api.js e telas)
└── docs/         documentação técnica
```

### **5.4 Aplicativo (front-end)**

| Arquivo | Responsabilidade |
| :--- | :--- |
| `App.js` | Mapa, localização, dados do servidor e decisão entre mancha de calor e círculo branco |
| `api.js` | Toda a comunicação com o servidor e a sessão de login |
| `Gui.js` | Camada visual por cima do mapa: barra de localização, bússola, perfil e botões |
| `DenunciaModal.js` | Janela de denúncia e de ponto de coleta |
| `CameraTela.js` | Câmera do app: foto e localização no instante do clique |
| `PerfilModal.js` | Entrar, criar conta, sair e excluir conta |
| `FotosModal.js` | Fotos das denúncias de um local |
| `tiposLixo.js` | Tipos de lixo e caminhão ideal (fonte única, com os mesmos ids do servidor) |

**Padrões adotados**

- **Separação de responsabilidades:** a lógica do mapa fica em `App.js`, a aparência em `Gui.js` e cada janela em seu próprio arquivo.
- **Camada de serviço única:** nenhuma tela chama o servidor diretamente. O `api.js` anexa o token, traduz erros em mensagens claras e aguarda até 70 segundos, porque o servidor gratuito pode demorar para acordar.
- **Componentes com props e callbacks:** as telas recebem dados e funções de quem as usa, sem depender umas das outras.
- **Estado local com hooks** (`useState`, `useEffect` e `useRef`).
- **Sessão persistida** no AsyncStorage; sessão vencida leva de volta ao login.
- **Câmera sem galeria:** só é possível enviar uma foto tirada naquele instante.

### **5.5 Servidor (back-end)**

| Rota | Login | Função |
| :--- | :--- | :--- |
| `POST /auth/registrar` | não | Cria a conta e devolve o token |
| `POST /auth/entrar` | não | Login |
| `GET /auth/eu` | sim | Valida o token e devolve as contagens da conta |
| `POST /auth/excluir-conta` | sim | Apaga a conta (pede a senha) |
| `POST /denuncias` | sim | Registra a denúncia (foto JPEG obrigatória) |
| `GET /denuncias/<id>/foto64` | sim | Foto em base64, usada pelo app |
| `GET /denuncias/<id>/foto` | sim | A mesma foto como arquivo JPEG |
| `GET /heatmap` | não | Grupos de denúncias (DBSCAN) com intensidade e fotos de cada local |
| `GET /pontos-coleta` | não | Lista os pontos de coleta |
| `POST /pontos-coleta` | sim | Cadastra um ponto de coleta |

**Regras de negócio e validações (no servidor)**

- Usuário com 3 a 20 caracteres (letras minúsculas, números e `_`) e senha de 8 a 128 caracteres.
- Coordenadas numéricas e dentro dos limites do planeta; tipo de lixo entre os cinco permitidos; descrição de até 500 caracteres; nome do ponto de até 80.
- Foto obrigatória na denúncia: JPEG (assinatura conferida), de até 800 KB. Pedidos acima de 3 MB são recusados.
- **Espera de 50 segundos entre denúncias**, aplicada por conta.
- Limite de tentativas: registro (10 por hora por IP), login (10 a cada 10 minutos por IP) e exclusão de conta (5 a cada 10 minutos por conta).
- Erros devolvidos em JSON (`{"erro": "..."}`) com os códigos 400, 401, 404, 409, 413 e 429.

**Autenticação:** a senha é guardada apenas como hash. O login devolve um token JWT (HS256) válido por 30 dias, enviado pelo app em cada pedido protegido. O servidor confere a assinatura, a validade e se a conta ainda existe.

### **5.6 Banco de dados (modelagem)**

<!-- diagrama: er -->
```mermaid
erDiagram
    USUARIOS ||--o{ DENUNCIAS : envia
    USUARIOS ||--o{ PONTOS_COLETA : cadastra
    USUARIOS {
        int id PK
        string usuario UK
        string senha_hash
        float criado_em
    }
    DENUNCIAS {
        int id PK
        float lat
        float lng
        string tipo_lixo
        string descricao
        float criado_em
        int usuario_id FK
        bytea foto
    }
    PONTOS_COLETA {
        int id PK
        string nome
        float lat
        float lng
        string tipo
        float criado_em
        int usuario_id FK
    }
```

**Tabela `usuarios`**

| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| id | SERIAL | PK | Identificador |
| usuario | TEXT | UNIQUE, NOT NULL | Nome de usuário (apelido) |
| senha_hash | TEXT | NOT NULL | Hash da senha |
| criado_em | DOUBLE PRECISION | NOT NULL | Momento do cadastro (segundos desde 1970) |

**Tabela `denuncias`**

| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| id | SERIAL | PK | Identificador |
| lat, lng | DOUBLE PRECISION | NOT NULL | Localização no momento da foto |
| tipo_lixo | TEXT | | domestico, entulho, reciclavel, volumoso ou perigoso |
| descricao | TEXT | | Texto opcional |
| criado_em | DOUBLE PRECISION | NOT NULL | Momento do registro |
| usuario_id | INTEGER | FK para usuarios, ON DELETE SET NULL | Quem enviou |
| foto | BYTEA | | JPEG reduzido pelo app (denúncias antigas não têm) |

**Tabela `pontos_coleta`**

| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| id | SERIAL | PK | Identificador |
| nome | TEXT | NOT NULL | Nome do ponto |
| lat, lng | DOUBLE PRECISION | NOT NULL | Localização |
| tipo | TEXT | | ecoponto, cooperativa ou outro |
| criado_em | DOUBLE PRECISION | NOT NULL | Momento do registro |
| usuario_id | INTEGER | FK para usuarios, ON DELETE SET NULL | Quem cadastrou (vazio nos pontos de exemplo) |

**Integridade e desempenho**

- **Chaves estrangeiras com `ON DELETE SET NULL`:** ao excluir uma conta, as denúncias e os pontos continuam no mapa, sem nenhuma ligação com a pessoa.
- **Índices:** `idx_denuncias_usuario` (usuario_id, criado_em), que acelera a espera de 50 segundos, e `idx_pontos_coleta_usuario` (usuario_id).
- **RLS ligado nas três tabelas:** a API pública do Supabase não acessa os dados; só o servidor.
- **Scripts:** `database/schema.sql` cria as tabelas e `database/seed.sql` insere os pontos de coleta de exemplo. Os dois podem ser executados várias vezes sem duplicar dados, e o `schema.sql` produz o mesmo esquema que o servidor cria ao iniciar.

**Decisões de modelagem:** `tipo_lixo` e `tipo` são texto validado pelo servidor (poderiam virar tabelas de domínio); a foto fica no próprio banco como BYTEA, por simplicidade (cerca de 150 KB cada).

### **5.7 Fluxos principais**

**Denúncia com foto e atualização do mapa**

<!-- diagrama: sequencia -->
```mermaid
sequenceDiagram
    actor U as Cidadão
    participant App as App
    participant API as api.js
    participant S as Servidor Flask
    participant DB as PostgreSQL
    U->>App: Toca no sino e tira a foto
    App->>App: Lê o GPS no clique e reduz a foto
    U->>App: Escolhe o tipo de lixo e envia
    App->>API: enviarDenuncia
    API->>S: POST /denuncias com token
    S->>S: Valida token, dados e foto
    S->>DB: INSERT em denuncias
    DB-->>S: ok
    S-->>API: 201
    App->>API: buscarHeatmap
    API->>S: GET /heatmap
    S->>DB: SELECT em denuncias
    S->>S: DBSCAN agrupa e calcula a intensidade
    S-->>App: pontos com peso e fotos
    App-->>U: Mancha de calor ou círculo branco
```

**Login**

1. O app envia usuário e senha pelo `api.js` (`POST /auth/entrar`).
2. O servidor aplica o limite de tentativas, busca o hash e compara com a senha.
3. Se conferir, assina um token JWT de 30 dias e o devolve.
4. O `api.js` guarda o token no AsyncStorage e o envia em cada pedido protegido.
5. A cada rota protegida, o servidor valida assinatura, validade e existência da conta. Se o token for inválido, responde 401 e o app volta para o login.

**Ver as fotos de um local:** ao tocar no mapa, o app encontra o local mais próximo (até 250 metros) e baixa as fotos mais recentes (até 8) por `GET /denuncias/<id>/foto64`.

### **5.8 Machine Learning: DBSCAN**

O DBSCAN é um algoritmo de **agrupamento não supervisionado** baseado em densidade. A cada pedido do mapa, o servidor roda o algoritmo sobre as coordenadas de todas as denúncias: denúncias próximas formam um grupo e denúncias isoladas são tratadas como ruído. Ele não exige informar o número de grupos e encontra formatos irregulares, como uma rua inteira com lixo.

| Parâmetro | Valor | Significado |
| :--- | :--- | :--- |
| Raio (`eps`) | 0.0027 graus | Cerca de 300 metros |
| Mínimo por grupo (`min_samples`) | 2 | Denúncias próximas para formar um grupo |
| Intensidade | `min(1, n / 10)` | Chega ao máximo com 10 denúncias ou mais |
| Limite de destaque (`LIMITE_DESTAQUE`) | 3 denúncias | Mancha de calor a partir de 3; abaixo disso, círculo branco |

> **Transparência:** o DBSCAN descreve onde as denúncias estão concentradas agora. Não é um modelo treinado com histórico e não faz previsões.

### **5.9 Segurança e privacidade**

| Risco | Mitigação |
| :--- | :--- |
| Vazamento de senhas | Senha guardada só como hash (scrypt, via Werkzeug) |
| Tentativas de adivinhar senha | Limite de 10 tentativas a cada 10 minutos por IP e mensagem única "Usuário ou senha incorretos" |
| Token adulterado ou vencido | JWT assinado, com segredo em variável de ambiente, validade de 30 dias e conferência da conta |
| Injeção de SQL | Consultas parametrizadas |
| Acesso direto ao banco pela API pública | RLS ligado nas três tabelas |
| Segredos no código | `DATABASE_URL` e `JWT_SECRET` só em variáveis de ambiente; `.env` fora do Git |
| Envio de arquivos inválidos ou enormes | Apenas JPEG (assinatura conferida), até 800 KB; corpo do pedido limitado a 3 MB |
| Spam de denúncias | Espera de 50 segundos por conta (servidor) e por aparelho (app) |
| Exposição de fotos (pessoas e placas) | Só usuários logados visualizam as fotos |
| Dados pessoais (LGPD) | Guarda apenas apelido, coordenadas, tipo, descrição e foto; sem nome, e-mail ou telefone; a exclusão da conta desvincula as denúncias |

### **5.10 Decisões arquiteturais**

| Decisão | Alternativas | Motivo |
| :--- | :--- | :--- |
| React Native com Expo Snack | Aplicativo web ou ambiente local | Um código para Android e iOS, e a turma testa no próprio celular pelo Expo Go |
| Servidor Flask separado do app | Lógica toda no aplicativo | Mantém o DBSCAN em Python (scikit-learn), centraliza regras e esconde segredos |
| PostgreSQL no Supabase | Banco gratuito do Render | O do Render expirou após um mês e dava pouco controle; o Supabase tem painel para ver, editar e apagar dados |
| Câmera dentro do app | Seletor de fotos da galeria | Garante que a foto foi tirada na hora, base do requisito de prova |
| Localização lida no clique da foto | Localização no envio | A coordenada corresponde ao lugar fotografado |
| Token JWT | Sessão guardada no servidor | Servidor sem estado, simples de hospedar no plano gratuito |
| Foto no próprio banco (BYTEA) | Armazenamento de objetos | Menos serviços e nenhuma credencial extra; limite de 500 MB do plano gratuito |
| Foto em base64 dentro de JSON | Arquivo binário com token no cabeçalho | Usa o mesmo caminho das demais chamadas, mais simples e compatível |
| Pontos de coleta no banco | Lista fixa no código | Dados ficam no banco e podem ser editados sem alterar o código |
| DBSCAN | K-Means ou contagem por bairro | Não exige número de grupos, ignora casos isolados e usa só a distância |
| SDK 54 do Expo | SDK 55 | A 55 apresentou erro com a biblioteca de mapas |

### **5.11 Implantação e configuração**

| Componente | Onde roda | Configuração |
| :--- | :--- | :--- |
| Aplicativo | Expo Snack e Expo Go | `API_URL` no topo de `mobile/api.js` |
| Servidor | Render (Web Service) | Root Directory `backend`; build `pip install -r requirements.txt`; start `gunicorn app:app`; variáveis `DATABASE_URL` e `JWT_SECRET` |
| Banco | Supabase (PostgreSQL) | Conexão pelo Session pooler; `database/schema.sql` e `database/seed.sql` |
| Código | GitHub | Repositório com `backend/`, `database/`, `mobile/` e `docs/` |

**Fluxo de publicação:** o código vai ao GitHub, o Render instala as dependências e inicia o servidor, e o servidor cria ou atualiza as tabelas ao iniciar (comandos idempotentes). **Limites dos planos gratuitos:** o servidor "dorme" sem uso e a primeira resposta pode levar cerca de 1 minuto; o banco pode ser pausado após cerca de uma semana sem atividade.

### **5.12 Qualidade e testes**

- **Testes de integração automatizados** (`backend/tests/test_integracao.py`, 52 verificações): contas e login, validações, foto, espera de 50 segundos, limite de tentativas, DBSCAN com fotos por local, exclusão de conta, `seed.sql` e RLS. Rodam em um banco local de teste, com trava de segurança que impede o uso em banco real.
- **Validação manual** do aplicativo em celular Android, pelo Expo Go.
- **Boas práticas:** código organizado em camadas, validação no servidor, mensagens de erro claras, nenhum segredo no repositório, scripts SQL idempotentes e README com instruções de execução.

## **6. Limitações e Evolução Futura**

| Limitação | Evolução prevista |
| :--- | :--- |
| A foto prova a existência do lixo só para quem usa o app normalmente | IA de visão no servidor para confirmar o tipo de lixo pela foto e corrigi-lo automaticamente |
| O DBSCAN descreve o presente, sem previsão | Modelo supervisionado com o histórico para prever áreas de risco |
| Denúncias não expiram nem podem ser marcadas como resolvidas | Status da denúncia (aberta ou resolvida) e peso menor para denúncias antigas |
| Sem recuperação de senha (o cadastro não usa e-mail) | Recuperação por e-mail |
| Token no armazenamento comum do aparelho | Armazenamento seguro do sistema |
| Fotos guardadas no banco | Armazenamento de objetos (por exemplo, Supabase Storage) |
| Planos gratuitos com limites | Planos pagos e monitoramento |
| Sem painel para a gestão pública | Painel com filtros por tipo de lixo, bairro e período |
| O DBSCAN roda a cada pedido do mapa | Guardar o resultado em cache ou recalcular periodicamente |
| Imagens dos caminhões ainda não incluídas (aparece um ícone) | Adicionar as fotos reais dos caminhões |
