"""
Testes de integração do servidor (rotas, regras de negócio e banco de dados).

Como rodar (precisa de um PostgreSQL LOCAL e de um banco de teste vazio):
    createdb descarte_test
    pip install -r requirements.txt -r requirements-dev.txt
    export TEST_DATABASE_URL="postgresql://USUARIO:SENHA@localhost:5432/descarte_test"
    python tests/test_integracao.py

ATENÇÃO: o teste APAGA e recria as tabelas do banco informado. Por segurança, ele só roda se o
nome do banco terminar em "_test" e se o endereço não for do Supabase nem do Render.
"""
import os
import sys
import time

URL = os.environ.get("TEST_DATABASE_URL")
if not URL:
    sys.exit("Defina TEST_DATABASE_URL apontando para um banco de TESTE (veja as instruções no topo do arquivo).")
nome_banco = URL.rsplit("/", 1)[-1].split("?")[0]
if not nome_banco.endswith("_test") or "supabase" in URL or "render.com" in URL:
    sys.exit("Recusado: o banco de teste precisa se chamar algo_test e ser local. Este teste apaga as tabelas.")

os.environ["DATABASE_URL"] = URL
os.environ.setdefault("JWT_SECRET", "x" * 40)
PASTA_BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARQUIVO_SEED = os.path.join(PASTA_BACKEND, "..", "database", "seed.sql")
sys.path.insert(0, PASTA_BACKEND)

import base64, io
import psycopg2
from PIL import Image

def gerar_jpeg(cor=(120, 160, 90), lado=96):
    buf = io.BytesIO(); Image.new("RGB", (lado, lado), cor).save(buf, "JPEG", quality=60); return buf.getvalue()
JPEG = gerar_jpeg()
FOTO_B64 = base64.b64encode(JPEG).decode()
# --- Simula o banco ANTIGO (sem usuarios e sem usuario_id) para testar a migração automática ---
conn = psycopg2.connect(os.environ["DATABASE_URL"]); cur = conn.cursor()
cur.execute("DROP TABLE IF EXISTS denuncias, pontos_coleta, usuarios CASCADE")
cur.execute("CREATE TABLE denuncias (id SERIAL PRIMARY KEY, lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL, tipo_lixo TEXT, descricao TEXT, criado_em DOUBLE PRECISION NOT NULL)")
cur.execute("CREATE TABLE pontos_coleta (id SERIAL PRIMARY KEY, nome TEXT NOT NULL, lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL, tipo TEXT, criado_em DOUBLE PRECISION NOT NULL)")
cur.execute("INSERT INTO denuncias (lat,lng,tipo_lixo,descricao,criado_em) VALUES (-8.05,-34.88,'entulho','antiga',%s)", (time.time(),))
conn.commit(); cur.close(); conn.close()

import app as servidor
c = servidor.app.test_client()

# Os pontos de coleta de exemplo vivem no banco: roda o seed.sql do repositório (e confere que repetir não duplica)
conn = psycopg2.connect(os.environ["DATABASE_URL"]); cur = conn.cursor()
for _ in range(2):
    cur.execute(open(ARQUIVO_SEED, encoding="utf-8").read())
conn.commit(); cur.close(); conn.close()
ok = 0
def check(nome, condicao, extra=""):
    global ok
    print(("PASSOU  " if condicao else "FALHOU  ") + nome + (("  -> " + str(extra)) if not condicao else ""))
    ok += 1 if condicao else 0
    return condicao

def h(ip, token=None):
    cab = {"X-Forwarded-For": ip}
    if token: cab["Authorization"] = "Bearer " + token
    return cab

# 1. migração e leitura pública
r = c.get("/heatmap"); check("heatmap público lê denúncia antiga (migração ok)", r.status_code == 200 and len(r.json["pontos"]) == 1, r.json)
r = c.get("/pontos-coleta"); check("pontos-coleta público", r.status_code == 200 and len(r.json["pontos"]) == 2)

# 2. proteção por login
r = c.post("/denuncias", json={"lat": -8.05, "lng": -34.88, "tipo_lixo": "entulho", "foto_base64": FOTO_B64}, headers=h("1.1.1.1"))
check("denunciar sem token -> 401", r.status_code == 401)
r = c.post("/pontos-coleta", json={"nome": "x", "lat": 1, "lng": 1}, headers=h("1.1.1.1"))
check("informar ponto sem token -> 401", r.status_code == 401)

# 3. registro
r = c.post("/auth/registrar", json={"usuario": "AB", "senha": "senha1234"}, headers=h("2.2.2.2")); check("usuário curto -> 400", r.status_code == 400)
r = c.post("/auth/registrar", json={"usuario": "maria_01", "senha": "curta"}, headers=h("2.2.2.2")); check("senha curta -> 400", r.status_code == 400)
r = c.post("/auth/registrar", json={"usuario": "mar ia", "senha": "senha1234"}, headers=h("2.2.2.2")); check("usuário com espaço -> 400", r.status_code == 400)
r = c.post("/auth/registrar", json={"usuario": "Maria_01", "senha": "senha1234"}, headers=h("2.2.2.2"))
check("registro válido -> 201 com token (usuário normalizado)", r.status_code == 201 and "token" in r.json and r.json["usuario"] == "maria_01", r.json)
token = r.json.get("token")
r = c.post("/auth/registrar", json={"usuario": "maria_01", "senha": "outrasenha1"}, headers=h("2.2.2.2")); check("usuário duplicado -> 409", r.status_code == 409)

# senha não pode estar em texto puro no banco
conn = psycopg2.connect(os.environ["DATABASE_URL"]); cur = conn.cursor()
cur.execute("SELECT senha_hash FROM usuarios WHERE usuario='maria_01'"); hash_salvo = cur.fetchone()[0]
check("senha guardada só como hash", "senha1234" not in hash_salvo and len(hash_salvo) > 40, hash_salvo[:20])

# 4. login
r = c.post("/auth/entrar", json={"usuario": "maria_01", "senha": "errada123"}, headers=h("3.3.3.3")); check("senha errada -> 401", r.status_code == 401)
r = c.post("/auth/entrar", json={"usuario": "ninguem", "senha": "errada123"}, headers=h("3.3.3.3")); check("usuário inexistente -> mesma msg 401", r.status_code == 401 and r.json["erro"] == "Usuário ou senha incorretos.")
r = c.post("/auth/entrar", json={"usuario": "MARIA_01", "senha": "senha1234"}, headers=h("3.3.3.3")); check("login correto -> 200 e token", r.status_code == 200 and "token" in r.json)
token = r.json["token"]

# 5. perfil
r = c.get("/auth/eu", headers=h("4.4.4.4", token)); check("/auth/eu com token", r.status_code == 200 and r.json == {"usuario": "maria_01", "denuncias": 0, "pontos": 0}, r.json)
r = c.get("/auth/eu", headers=h("4.4.4.4", token + "x")); check("token adulterado -> 401", r.status_code == 401)
r = c.get("/auth/eu", headers=h("4.4.4.4")); check("/auth/eu sem token -> 401", r.status_code == 401)

# 6. denúncia + espera de 50 s no servidor
corpo = {"lat": -8.0578, "lng": -34.8829, "tipo_lixo": "entulho", "descricao": "teste", "foto_base64": FOTO_B64}
r = c.post("/denuncias", json=corpo, headers=h("4.4.4.4", token)); check("denúncia com token -> 201", r.status_code == 201, r.json)
r = c.post("/denuncias", json=corpo, headers=h("4.4.4.4", token)); check("2ª denúncia imediata -> 429 com 'espere'", r.status_code == 429 and 1 <= r.json["espere"] <= 50, r.json)
cur.execute("UPDATE denuncias SET criado_em = criado_em - 60 WHERE usuario_id IS NOT NULL"); conn.commit()
r = c.post("/denuncias", json=corpo, headers=h("4.4.4.4", token)); check("após 60 s volta a aceitar -> 201", r.status_code == 201, r.json)
r = c.post("/denuncias", json={**corpo, "lat": 999}, headers=h("4.4.4.4", token)); check("latitude inválida -> 400", r.status_code == 400)
r = c.post("/denuncias", json={**corpo, "lat": "abc"}, headers=h("4.4.4.4", token)); check("latitude texto -> 400", r.status_code == 400)
r = c.post("/denuncias", json={**corpo, "tipo_lixo": "radioativo"}, headers=h("4.4.4.4", token)); check("tipo de lixo inválido -> 400", r.status_code == 400)

# 7. ponto de coleta
r = c.post("/pontos-coleta", json={"nome": "Ecoponto da Maria", "lat": -8.06, "lng": -34.87, "tipo": "ecoponto"}, headers=h("4.4.4.4", token)); check("ponto de coleta com token -> 201", r.status_code == 201, r.json)
r = c.post("/pontos-coleta", json={"nome": "x", "lat": -8.06, "lng": -34.87, "tipo": "lixao"}, headers=h("4.4.4.4", token)); check("tipo de ponto inválido -> 400", r.status_code == 400)
r = c.get("/pontos-coleta"); check("ponto novo aparece na lista pública", any(p["nome"] == "Ecoponto da Maria" for p in r.json["pontos"]))
r = c.get("/auth/eu", headers=h("4.4.4.4", token)); check("contagens do perfil (2 denúncias, 1 ponto)", r.json == {"usuario": "maria_01", "denuncias": 2, "pontos": 1}, r.json)


# 7b. foto obrigatória e validada
cur.execute("UPDATE denuncias SET criado_em = criado_em - 60 WHERE usuario_id IS NOT NULL"); conn.commit()
sem_foto = {k: v for k, v in corpo.items() if k != "foto_base64"}
r = c.post("/denuncias", json=sem_foto, headers=h("4.4.4.4", token)); check("denúncia sem foto -> 400", r.status_code == 400 and "foto" in r.json["erro"].lower(), r.json)
r = c.post("/denuncias", json={**corpo, "foto_base64": "isso nao e base64!!"}, headers=h("4.4.4.4", token)); check("foto com base64 inválido -> 400", r.status_code == 400, r.json)
png = io.BytesIO(); Image.new("RGB", (20, 20)).save(png, "PNG")
r = c.post("/denuncias", json={**corpo, "foto_base64": base64.b64encode(png.getvalue()).decode()}, headers=h("4.4.4.4", token)); check("foto PNG (não JPEG) -> 400", r.status_code == 400 and "JPEG" in r.json["erro"], r.json)
r = c.post("/denuncias", json={**corpo, "foto_base64": base64.b64encode(b"\xff\xd8\xff" + b"0" * 900_000).decode()}, headers=h("4.4.4.4", token)); check("foto acima de 800 KB -> 400", r.status_code == 400, r.json)
r = c.post("/denuncias", json={**corpo, "foto_base64": "A" * (4 * 1024 * 1024)}, headers=h("4.4.4.4", token)); check("pedido acima de 3 MB -> 413 em JSON", r.status_code == 413 and "erro" in r.json, r.status_code)
cur.execute("SELECT COUNT(*) FROM denuncias WHERE descricao='teste'"); antes = cur.fetchone()[0]
r = c.post("/denuncias", json=corpo, headers=h("4.4.4.4", token)); check("denúncia com foto JPEG válida -> 201", r.status_code == 201, r.json)
cur.execute("SELECT id, foto FROM denuncias WHERE descricao='teste' ORDER BY id DESC LIMIT 1"); id_foto, foto_db = cur.fetchone()
check("foto gravada no banco, byte a byte", bytes(foto_db) == JPEG)
r = c.get("/denuncias/%d/foto" % id_foto, headers=h("6.6.6.6")); check("ver foto sem login -> 401", r.status_code == 401)
r = c.get("/denuncias/%d/foto" % id_foto, headers=h("6.6.6.6", token)); check("ver foto com login -> 200 image/jpeg idêntica", r.status_code == 200 and r.mimetype == "image/jpeg" and r.data == JPEG)
r = c.get("/denuncias/999999/foto", headers=h("6.6.6.6", token)); check("foto inexistente -> 404", r.status_code == 404)
r = c.get("/denuncias/%d/foto64" % id_foto, headers=h("6.6.6.6")); check("foto64 sem login -> 401", r.status_code == 401)
r = c.get("/denuncias/%d/foto64" % id_foto, headers=h("6.6.6.6", token))
check("foto64 com login -> JSON cujo base64 decodifica no JPEG original", r.status_code == 200 and base64.b64decode(r.json["foto_base64"]) == JPEG)
r = c.get("/denuncias/999999/foto64", headers=h("6.6.6.6", token)); check("foto64 inexistente -> 404 em JSON", r.status_code == 404 and "erro" in r.json)
cur.execute("SELECT id FROM denuncias WHERE descricao='antiga'"); id_antiga = cur.fetchone()[0]
r = c.get("/denuncias/%d/foto" % id_antiga, headers=h("6.6.6.6", token)); check("denúncia antiga (sem foto) -> 404", r.status_code == 404)

# 8. DBSCAN continua funcionando (3 denúncias coladas -> cluster)
for i in range(3):
    cur.execute("INSERT INTO denuncias (lat,lng,tipo_lixo,descricao,criado_em,foto) VALUES (-8.1,-34.9,'domestico','anon',%s,%s)",
                (time.time(), psycopg2.Binary(JPEG) if i < 2 else None))
conn.commit()
r = c.get("/heatmap"); grupos = [p for p in r.json["pontos"] if p["num_denuncias"] >= 3 and abs(p["lat"] + 8.1) < 0.01]
check("heatmap gera cluster com 3+ denúncias", len(grupos) == 1 and abs(grupos[0]["weight"] - 0.3) < 1e-9, r.json)
check("cluster informa só as denúncias que têm foto (2 de 3)", len(grupos[0]["fotos"]) == 2 and all(f["tipo_lixo"] == "domestico" for f in grupos[0]["fotos"]), grupos[0])
check("fotos do cluster vêm da mais recente para a mais antiga", grupos[0]["fotos"][0]["id"] > grupos[0]["fotos"][1]["id"])
antiga = [p for p in r.json["pontos"] if abs(p["lat"] + 8.05) < 0.0001 and abs(p["lng"] + 34.88) < 0.0001]
check("denúncia antiga sem foto aparece com lista de fotos vazia", antiga and antiga[0]["fotos"] == [], antiga)
check("local da denúncia com foto lista o id dela", any(f["id"] == id_foto for p in r.json["pontos"] for f in p["fotos"]))

# 9. exclusão de conta
r = c.post("/auth/excluir-conta", json={"senha": "errada123"}, headers=h("5.5.5.5", token)); check("excluir com senha errada -> 401", r.status_code == 401)
r = c.post("/auth/excluir-conta", json={"senha": "senha1234"}, headers=h("5.5.5.5", token)); check("excluir com senha certa -> 200", r.status_code == 200, r.json)
r = c.get("/auth/eu", headers=h("5.5.5.5", token)); check("token da conta excluída deixa de valer -> 401", r.status_code == 401)
cur.execute("SELECT COUNT(*) FROM denuncias WHERE descricao='teste' AND usuario_id IS NULL"); n = cur.fetchone()[0]
check("denúncias da conta excluída ficam no mapa, anonimizadas", n == 3, n)
cur.execute("SELECT COUNT(*) FROM usuarios WHERE usuario='maria_01'"); check("usuário removido do banco", cur.fetchone()[0] == 0)

# 10. limite de tentativas de login
codigos = [c.post("/auth/entrar", json={"usuario": "x", "senha": "y"}, headers=h("9.9.9.9")).status_code for _ in range(12)]
check("limite de tentativas: 11ª em diante -> 429", codigos[:10] == [401] * 10 and codigos[10] == 429, codigos)

# 11. RLS ligado nas 3 tabelas
cur.execute("SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('usuarios','denuncias','pontos_coleta')")
rls = dict(cur.fetchall()); check("RLS ligado nas 3 tabelas", rls == {"usuarios": True, "denuncias": True, "pontos_coleta": True}, rls)

cur.close(); conn.close()
print("\n%d verificações passaram" % ok)
