"""
Backend do EcoPoint: Flask + DBSCAN + contas de usuário.

Estrutura (a mesma do app FINDRISC):
  app (React Native) -> api.js -> este servidor (Render) -> banco (Supabase)

Contas:
  - A senha nunca é guardada: só o hash dela (werkzeug.security).
  - O login devolve um token (JWT) válido por 30 dias, que o app envia em cada pedido.
  - Há limite de tentativas contra quem tenta adivinhar senhas.
  - Quem denuncia precisa estar logado; ver o mapa continua público.
  - A espera de 50 s entre denúncias agora também é aplicada aqui, por usuário.

Rotas:
  POST /auth/registrar        cria conta e já devolve o token
  POST /auth/entrar           login
  GET  /auth/eu               valida o token e devolve contagens da conta
  POST /auth/excluir-conta    apaga a conta (pede a senha de novo)
  POST /denuncias             (login) registra uma denúncia (a foto do lixo é obrigatória)
  GET  /denuncias/<id>/foto64 (login) foto em base64 (usada pelo app)
  GET  /denuncias/<id>/foto   (login) a mesma foto como arquivo JPEG
  GET  /heatmap               clusters (DBSCAN) com peso e as fotos de cada local
  GET  /pontos-coleta         pontos de coleta (os de exemplo vêm do database/seed.sql)
  POST /pontos-coleta         (login) informa um novo ponto de coleta

Variáveis de ambiente OBRIGATÓRIAS (no Render, aba Environment):
  DATABASE_URL    string de conexão do Supabase (Session pooler)
  JWT_SECRET      texto longo e aleatório (mínimo 32 caracteres), usado para assinar os tokens
  GEMINI_API_KEY  chave gratuita da API do Google AI Studio para validar as fotos de lixo

Start Command no Render:
  gunicorn app:app
"""

import base64
import binascii
import json
import math
import os
import re
import time
from collections import defaultdict
from functools import wraps

import jwt
import numpy as np
import psycopg2
from flask import Flask, Response, g, jsonify, request
from google import genai
from google.genai import types
from psycopg2 import errors
from sklearn.cluster import DBSCAN
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 3 * 1024 * 1024  # recusa pedidos acima de 3 MB


@app.errorhandler(413)
def pedido_grande_demais(_erro):
    return jsonify({"erro": "A foto é grande demais. Tire outra."}), 413


DATABASE_URL = os.environ.get("DATABASE_URL")
if not DATABASE_URL:
    # Falha cedo e com mensagem clara, em vez do erro confuso de "socket local"
    raise RuntimeError(
        "Variável de ambiente DATABASE_URL não definida. Configure-a no painel do host "
        "com a string de conexão do Supabase (Session pooler)."
    )

JWT_SECRET = os.environ.get("JWT_SECRET")
if not JWT_SECRET or len(JWT_SECRET) < 32:
    raise RuntimeError(
        "Variável de ambiente JWT_SECRET ausente ou curta demais. Defina no painel do host "
        "um texto aleatório de pelo menos 32 caracteres (ele assina os tokens de login)."
    )

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
gemini_client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None

# --- Contas e segurança ---
TOKEN_VALIDADE_SEGUNDOS = 30 * 24 * 3600  # 30 dias
COOLDOWN_DENUNCIA_SEGUNDOS = 50
REGEX_USUARIO = re.compile(r"^[a-z0-9_]{3,20}$")
SENHA_MIN, SENHA_MAX = 8, 128
TIPOS_PONTO_VALIDOS = {"ecoponto", "cooperativa", "outro"}
FOTO_MAX_BYTES = 800 * 1024  # o app já reduz a foto para ~150 KB; isto é só um teto de segurança
MAX_FOTOS_POR_LOCAL = 8      # quantas fotos o mapa mostra por mancha

# --- Machine Learning ---
# distância aproximada: 1 grau de lat/lng ~ 111km. 300 metros ~ 0.0027 graus
EPS_GRAUS = 0.0027   # raio de agrupamento (~300m) — ajuste conforme necessidade
MIN_DENUNCIAS_POR_CLUSTER = 2
CAP_DENUNCIAS = 10   # nº de denúncias que já satura o peso em 1.0 (vermelho máximo)

TIPOS_LIXO_VALIDOS = {"domestico", "entulho", "reciclavel", "volumoso", "perigoso"}

CODIGO_TESTE_LIXO = "teste"

PROMPT_VALIDACAO_LIXO = """
Analise esta imagem enviada por um usuário em um aplicativo de denúncia de lixo e falta de coleta.
Você também receberá o comentário/complemento enviado junto com a denúncia.

Regra de exceção para apresentação/teste:
Se o comentário/complemento contiver o código/palavra de teste "{codigo_teste}" (independentemente de maiúsculas/minúsculas ou de estar junto de outras palavras), considere "eh_lixo": true mesmo que a foto não mostre lixo.

Regra padrão (quando NÃO houver o código de teste no comentário):
- Considere "eh_lixo": true apenas quando houver lixo, resíduos sólidos, entulho, sacos de lixo acumulados,
  lixo jogado em via pública/terreno ou caçamba/ponto de coleta transbordando.
- Considere "eh_lixo": false para selfies, rostos, animais de estimação, paisagens limpas, telas,
  documentos, objetos domésticos sem contexto de descarte/lixo, ou imagens irreconhecíveis.

Responda APENAS com um JSON válido no formato:
{{"eh_lixo": true ou false, "motivo": "explicação curta em português"}}
"""


def verificar_imagem_e_lixo(image_bytes: bytes, mime_type: str = "image/jpeg", comentario: str = "") -> dict:
    if not gemini_client:
        raise RuntimeError("Variável de ambiente GEMINI_API_KEY não configurada no servidor.")

    texto_comentario = (comentario or "").strip()
    instrucao = PROMPT_VALIDACAO_LIXO.format(codigo_teste=CODIGO_TESTE_LIXO)
    contexto_usuario = f"Comentário/complemento da denúncia: {texto_comentario or '(vazio)'}"

    response = gemini_client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
            instrucao,
            contexto_usuario,
        ],
        config=types.GenerateContentConfig(
            temperature=0,
            response_mime_type="application/json",
            response_schema={
                "type": "OBJECT",
                "properties": {
                    "eh_lixo": {"type": "BOOLEAN"},
                    "motivo": {"type": "STRING"},
                },
                "required": ["eh_lixo", "motivo"],
            },
        ),
    )
    return json.loads(response.text)


# ---------------------------------------------------------------- banco
def get_conn():
    return psycopg2.connect(DATABASE_URL)


def init_db():
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("""
        CREATE TABLE IF NOT EXISTS usuarios (
            id SERIAL PRIMARY KEY,
            usuario TEXT UNIQUE NOT NULL,
            senha_hash TEXT NOT NULL,
            criado_em DOUBLE PRECISION NOT NULL
        )
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS denuncias (
            id SERIAL PRIMARY KEY,
            lat DOUBLE PRECISION NOT NULL,
            lng DOUBLE PRECISION NOT NULL,
            tipo_lixo TEXT,
            descricao TEXT,
            criado_em DOUBLE PRECISION NOT NULL
        )
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS pontos_coleta (
            id SERIAL PRIMARY KEY,
            nome TEXT NOT NULL,
            lat DOUBLE PRECISION NOT NULL,
            lng DOUBLE PRECISION NOT NULL,
            tipo TEXT,
            criado_em DOUBLE PRECISION NOT NULL
        )
    """)
    # Liga denúncias e pontos a quem enviou. Se a conta for apagada, o registro
    # continua no mapa, mas sem nenhuma ligação com a pessoa (SET NULL).
    cur.execute("ALTER TABLE denuncias ADD COLUMN IF NOT EXISTS usuario_id INTEGER "
                "REFERENCES usuarios(id) ON DELETE SET NULL")
    cur.execute("ALTER TABLE pontos_coleta ADD COLUMN IF NOT EXISTS usuario_id INTEGER "
                "REFERENCES usuarios(id) ON DELETE SET NULL")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_denuncias_usuario ON denuncias (usuario_id, criado_em)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_pontos_coleta_usuario ON pontos_coleta (usuario_id)")
    # A foto do lixo fica no próprio banco (JPEG já reduzido pelo app)
    cur.execute("ALTER TABLE denuncias ADD COLUMN IF NOT EXISTS foto BYTEA")
    # RLS ligado: bloqueia o acesso pela API pública do Supabase. Só este servidor
    # (que conecta com o usuário dono das tabelas) consegue ler e gravar.
    for tabela in ("usuarios", "denuncias", "pontos_coleta"):
        cur.execute("ALTER TABLE %s ENABLE ROW LEVEL SECURITY" % tabela)
    conn.commit()
    cur.close()
    conn.close()


# ---------------------------------------------------------------- utilidades
_tentativas = defaultdict(list)


def limite_excedido(chave, maximo, janela_segundos):
    """Devolve 0 se pode prosseguir; senão, quantos segundos faltam para tentar de novo."""
    agora = time.time()
    recentes = [t for t in _tentativas[chave] if agora - t < janela_segundos]
    if len(recentes) >= maximo:
        _tentativas[chave] = recentes
        return int(janela_segundos - (agora - recentes[0])) + 1
    recentes.append(agora)
    _tentativas[chave] = recentes
    return 0


def resposta_429(espere):
    return jsonify({"erro": "Muitas tentativas. Tente de novo em %ds." % espere, "espere": espere}), 429


def ip_cliente():
    encaminhado = request.headers.get("X-Forwarded-For", "")
    return encaminhado.split(",")[0].strip() or request.remote_addr or "desconhecido"


def emitir_token(usuario_id, usuario):
    agora = int(time.time())
    return jwt.encode(
        # "sub" precisa ser texto nas versões recentes do PyJWT
        {"sub": str(usuario_id), "usr": usuario, "iat": agora, "exp": agora + TOKEN_VALIDADE_SEGUNDOS},
        JWT_SECRET,
        algorithm="HS256",
    )


def exige_login(f):
    @wraps(f)
    def interno(*args, **kwargs):
        cabecalho = request.headers.get("Authorization", "")
        if not cabecalho.startswith("Bearer "):
            return jsonify({"erro": "Faça login para continuar."}), 401
        try:
            dados = jwt.decode(cabecalho[7:], JWT_SECRET, algorithms=["HS256"])
            usuario_id = int(dados["sub"])
        except (jwt.InvalidTokenError, KeyError, ValueError):
            return jsonify({"erro": "Sua sessão expirou. Entre novamente."}), 401

        # Confere se a conta ainda existe (token de conta já excluída deixa de valer)
        conn = get_conn()
        cur = conn.cursor()
        cur.execute("SELECT usuario FROM usuarios WHERE id = %s", (usuario_id,))
        linha = cur.fetchone()
        cur.close()
        conn.close()
        if not linha:
            return jsonify({"erro": "Conta não encontrada. Entre novamente."}), 401

        g.usuario_id = usuario_id
        g.usuario = linha[0]
        return f(*args, **kwargs)
    return interno


def decodificar_foto(texto):
    """Converte a foto recebida (base64) em bytes, conferindo se é mesmo um JPEG de tamanho razoável."""
    if not isinstance(texto, str) or not texto:
        raise ValueError("Tire uma foto do lixo para enviar a denúncia.")
    try:
        bruto = base64.b64decode(texto, validate=True)
    except (binascii.Error, ValueError):
        raise ValueError("Foto inválida. Tire outra.")
    if len(bruto) > FOTO_MAX_BYTES:
        raise ValueError("A foto é grande demais. Tire outra.")
    if not bruto.startswith(b"\xff\xd8\xff"):  # assinatura de um arquivo JPEG
        raise ValueError("A foto precisa estar em formato JPEG.")
    return bruto


def numero_valido(valor):
    return isinstance(valor, (int, float)) and not isinstance(valor, bool) and math.isfinite(valor)


def coordenadas_validas(lat, lng):
    return numero_valido(lat) and numero_valido(lng) and -90 <= lat <= 90 and -180 <= lng <= 180


# ---------------------------------------------------------------- contas
@app.route("/auth/registrar", methods=["POST"])
def registrar():
    espere = limite_excedido("registrar:" + ip_cliente(), 10, 3600)
    if espere:
        return resposta_429(espere)

    dados = request.get_json(silent=True) or {}
    usuario = str(dados.get("usuario", "")).strip().lower()
    senha = str(dados.get("senha", ""))

    if not REGEX_USUARIO.match(usuario):
        return jsonify({"erro": "Usuário: 3 a 20 caracteres, só letras minúsculas, números ou _."}), 400
    if not (SENHA_MIN <= len(senha) <= SENHA_MAX):
        return jsonify({"erro": "A senha precisa ter entre %d e %d caracteres." % (SENHA_MIN, SENHA_MAX)}), 400

    senha_hash = generate_password_hash(senha)

    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute(
            "INSERT INTO usuarios (usuario, senha_hash, criado_em) VALUES (%s, %s, %s) RETURNING id",
            (usuario, senha_hash, time.time()),
        )
        usuario_id = cur.fetchone()[0]
        conn.commit()
    except errors.UniqueViolation:
        conn.rollback()
        return jsonify({"erro": "Esse nome de usuário já existe. Escolha outro."}), 409
    finally:
        cur.close()
        conn.close()

    return jsonify({"token": emitir_token(usuario_id, usuario), "usuario": usuario}), 201


@app.route("/auth/entrar", methods=["POST"])
def entrar():
    espere = limite_excedido("entrar:" + ip_cliente(), 10, 600)
    if espere:
        return resposta_429(espere)

    dados = request.get_json(silent=True) or {}
    usuario = str(dados.get("usuario", "")).strip().lower()
    senha = str(dados.get("senha", ""))

    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT id, senha_hash FROM usuarios WHERE usuario = %s", (usuario,))
    linha = cur.fetchone()
    cur.close()
    conn.close()

    # Mesma mensagem para "usuário inexistente" e "senha errada": não revela quais contas existem
    if not linha or not check_password_hash(linha[1], senha):
        return jsonify({"erro": "Usuário ou senha incorretos."}), 401

    return jsonify({"token": emitir_token(linha[0], usuario), "usuario": usuario})


@app.route("/auth/eu", methods=["GET"])
@exige_login
def eu():
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM denuncias WHERE usuario_id = %s", (g.usuario_id,))
    denuncias = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM pontos_coleta WHERE usuario_id = %s", (g.usuario_id,))
    pontos = cur.fetchone()[0]
    cur.close()
    conn.close()
    return jsonify({"usuario": g.usuario, "denuncias": denuncias, "pontos": pontos})


@app.route("/auth/excluir-conta", methods=["POST"])
@exige_login
def excluir_conta():
    espere = limite_excedido("excluir:%d" % g.usuario_id, 5, 600)
    if espere:
        return resposta_429(espere)

    dados = request.get_json(silent=True) or {}
    senha = str(dados.get("senha", ""))

    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT senha_hash FROM usuarios WHERE id = %s", (g.usuario_id,))
    linha = cur.fetchone()
    if not linha or not check_password_hash(linha[0], senha):
        cur.close()
        conn.close()
        return jsonify({"erro": "Senha incorreta."}), 401

    cur.execute("DELETE FROM usuarios WHERE id = %s", (g.usuario_id,))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"status": "ok"})


# ---------------------------------------------------------------- denúncias e mapa
@app.route("/denuncias", methods=["POST"])
@exige_login
def criar_denuncia():
    data = request.get_json(silent=True) or {}
    lat = data.get("lat")
    lng = data.get("lng")
    tipo_lixo = data.get("tipo_lixo")
    descricao = str(data.get("descricao") or "")[:500]

    if not coordenadas_validas(lat, lng):
        return jsonify({"erro": "lat e lng são obrigatórios e precisam ser coordenadas válidas"}), 400

    if tipo_lixo is not None and tipo_lixo not in TIPOS_LIXO_VALIDOS:
        return jsonify({"erro": "tipo_lixo deve ser um de %s" % sorted(TIPOS_LIXO_VALIDOS)}), 400

    # A foto é a prova de que o lixo existe: sem ela, a denúncia não é aceita
    try:
        foto = decodificar_foto(data.get("foto_base64"))
    except ValueError as erro:
        return jsonify({"erro": str(erro)}), 400

    # Validação por IA antes de aplicar cooldown e salvar no banco
    try:
        resultado_ia = verificar_imagem_e_lixo(foto, "image/jpeg", descricao)
    except Exception as erro:
        return jsonify({"erro": f"Não foi possível validar a foto agora: {erro}"}), 503

    if not resultado_ia.get("eh_lixo"):
        motivo = resultado_ia.get("motivo") or "A imagem não corresponde a lixo ou descarte irregular."
        return jsonify({
            "erro": f"Denúncia inválida ou cancelada: {motivo}",
            "motivo": motivo,
        }), 400

    conn = get_conn()
    cur = conn.cursor()
    try:
        # Espera entre denúncias, aplicada no servidor (vale por conta, não por aparelho)
        cur.execute("SELECT MAX(criado_em) FROM denuncias WHERE usuario_id = %s", (g.usuario_id,))
        ultimo = cur.fetchone()[0]
        if ultimo is not None:
            decorrido = time.time() - ultimo
            if decorrido < COOLDOWN_DENUNCIA_SEGUNDOS:
                espere = math.ceil(COOLDOWN_DENUNCIA_SEGUNDOS - decorrido)
                return jsonify({"erro": "Aguarde %ds para enviar outra denúncia." % espere, "espere": espere}), 429

        cur.execute(
            "INSERT INTO denuncias (lat, lng, tipo_lixo, descricao, criado_em, usuario_id, foto) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s)",
            (lat, lng, tipo_lixo, descricao, time.time(), g.usuario_id, psycopg2.Binary(foto)),
        )
        conn.commit()
    finally:
        cur.close()
        conn.close()
    return jsonify({"status": "ok", "mensagem": "Denúncia feita com sucesso!"}), 201


def calcular_peso(num_denuncias):
    return min(1.0, num_denuncias / CAP_DENUNCIAS)


@app.route("/heatmap", methods=["GET"])
def heatmap():
    conn = get_conn()
    cur = conn.cursor()
    # Não traz os bytes da foto (pesados): só informa se existe. As fotos são pedidas uma a uma.
    cur.execute("SELECT id, lat, lng, tipo_lixo, (foto IS NOT NULL) FROM denuncias")
    rows = cur.fetchall()
    cur.close()
    conn.close()

    if not rows:
        return jsonify({"pontos": []})

    ids = [r[0] for r in rows]
    tipos = [r[3] for r in rows]
    tem_foto = [r[4] for r in rows]
    coords = np.array([[r[1], r[2]] for r in rows])  # shape (n, 2) -> [lat, lng]

    # DBSCAN agrupa denúncias próximas; pontos isolados viram ruído (label -1)
    clustering = DBSCAN(eps=EPS_GRAUS, min_samples=MIN_DENUNCIAS_POR_CLUSTER).fit(coords)
    labels = clustering.labels_

    def fotos_de(indices):
        # as fotos mais recentes do local, no máximo MAX_FOTOS_POR_LOCAL
        com_foto = sorted((i for i in indices if tem_foto[i]), key=lambda i: ids[i], reverse=True)
        return [{"id": ids[i], "tipo_lixo": tipos[i]} for i in com_foto[:MAX_FOTOS_POR_LOCAL]]

    pontos = []

    # Denúncia isolada = cluster de tamanho 1. Mesma fórmula de peso dos clusters;
    # o app decide se mostra como círculo branco ou entra no heatmap colorido,
    # com base no campo num_denuncias (LIMITE_DESTAQUE no App.js).
    for i, label in enumerate(labels):
        if label == -1:
            pontos.append({
                "lat": float(coords[i][0]),
                "lng": float(coords[i][1]),
                "weight": calcular_peso(1),
                "num_denuncias": 1,
                "fotos": fotos_de([i]),
            })

    for label in set(labels):
        if label == -1:
            continue
        indices = [i for i, rotulo in enumerate(labels) if rotulo == label]
        centro_lat, centro_lng = coords[indices].mean(axis=0)
        pontos.append({
            "lat": float(centro_lat),
            "lng": float(centro_lng),
            "weight": calcular_peso(len(indices)),
            "num_denuncias": len(indices),
            "fotos": fotos_de(indices),
        })

    return jsonify({"pontos": pontos})


# ---------------------------------------------------------------- fotos das denúncias
def _buscar_foto(denuncia_id):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT foto FROM denuncias WHERE id = %s", (denuncia_id,))
    linha = cur.fetchone()
    cur.close()
    conn.close()
    if not linha or linha[0] is None:
        return None
    return bytes(linha[0])


@app.route("/denuncias/<int:denuncia_id>/foto64", methods=["GET"])
@exige_login
def foto_base64(denuncia_id):
    foto = _buscar_foto(denuncia_id)
    if foto is None:
        return jsonify({"erro": "Foto não encontrada."}), 404
    return jsonify({"id": denuncia_id, "foto_base64": base64.b64encode(foto).decode("ascii")})


@app.route("/denuncias/<int:denuncia_id>/foto", methods=["GET"])
@exige_login
def foto_jpeg(denuncia_id):
    foto = _buscar_foto(denuncia_id)
    if foto is None:
        return jsonify({"erro": "Foto não encontrada."}), 404
    return Response(foto, mimetype="image/jpeg")


# ---------------------------------------------------------------- pontos de coleta
@app.route("/pontos-coleta", methods=["GET"])
def listar_pontos_coleta():
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT id, nome, lat, lng, tipo FROM pontos_coleta ORDER BY id")
    rows = cur.fetchall()
    cur.close()
    conn.close()
    pontos = [{"id": r[0], "nome": r[1], "lat": r[2], "lng": r[3], "tipo": r[4]} for r in rows]
    return jsonify({"pontos": pontos})


@app.route("/pontos-coleta", methods=["POST"])
@exige_login
def criar_ponto_coleta():
    espere = limite_excedido("ponto:%d" % g.usuario_id, 10, 3600)
    if espere:
        return resposta_429(espere)

    data = request.get_json(silent=True) or {}
    nome = str(data.get("nome") or "").strip()[:100]
    lat = data.get("lat")
    lng = data.get("lng")
    tipo = data.get("tipo") or "outro"

    if not nome:
        return jsonify({"erro": "Dê um nome ao ponto de coleta."}), 400
    if not coordenadas_validas(lat, lng):
        return jsonify({"erro": "lat e lng são obrigatórios e precisam ser coordenadas válidas"}), 400
    if tipo not in TIPOS_PONTO_VALIDOS:
        return jsonify({"erro": "tipo deve ser um de %s" % sorted(TIPOS_PONTO_VALIDOS)}), 400

    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute(
            "INSERT INTO pontos_coleta (nome, lat, lng, tipo, criado_em, usuario_id) "
            "VALUES (%s, %s, %s, %s, %s, %s) RETURNING id",
            (nome, lat, lng, tipo, time.time(), g.usuario_id),
        )
        novo_id = cur.fetchone()[0]
        conn.commit()
    finally:
        cur.close()
        conn.close()
    return jsonify({"status": "ok", "id": novo_id, "mensagem": "Ponto de coleta cadastrado!"}), 201


@app.route("/", methods=["GET"])
def saude():
    # Rota simples para conferir se o servidor está no ar (abre no navegador)
    return jsonify({"status": "ok", "servico": "descarte-consciente"})


# Cria as tabelas ao subir (também com gunicorn, que importa o módulo sem rodar o __main__)
init_db()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
