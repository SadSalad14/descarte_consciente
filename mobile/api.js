// Camada de comunicação com o servidor (Render).
// Nenhuma tela chama o servidor diretamente: App.js, DenunciaModal.js e PerfilModal.js
// passam por aqui. Fluxo: tela -> api.js -> servidor (Render, com hash e token) -> banco (Supabase).
import AsyncStorage from '@react-native-async-storage/async-storage';

// --- Troque pela URL pública do seu serviço no Render (sem barra no final) ---
export const API_URL = 'https://SEU-SERVICO.onrender.com'; // substitua pelo endereço do seu servidor no Render

const CHAVE_SESSAO = 'sessaoDescarteConsciente';
const TIMEOUT_MS = 70000; // o servidor gratuito pode levar cerca de 1 minuto para acordar

let sessao = null; // { token, usuario }

// ---------------------------------------------------------------- sessão (login lembrado no celular)
export async function carregarSessao() {
  try {
    const bruto = await AsyncStorage.getItem(CHAVE_SESSAO);
    sessao = bruto ? JSON.parse(bruto) : null;
  } catch (erro) {
    sessao = null;
  }
  return sessao;
}

async function salvarSessao(token, usuario) {
  sessao = { token, usuario };
  await AsyncStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
}

export async function limparSessao() {
  sessao = null;
  await AsyncStorage.removeItem(CHAVE_SESSAO);
}

export function usuarioAtual() {
  return sessao ? sessao.usuario : null;
}

// ---------------------------------------------------------------- pedido genérico ao servidor
function criarErro(mensagem, status = 0, dados = {}) {
  const erro = new Error(mensagem);
  erro.status = status; // 0 = sem resposta do servidor (rede ou tempo esgotado)
  erro.dados = dados;
  return erro;
}

async function requisitar(metodo, caminho, corpo, comToken = false) {
  const controle = new AbortController();
  const temporizador = setTimeout(() => controle.abort(), TIMEOUT_MS);

  const cabecalhos = { 'Content-Type': 'application/json' };
  if (comToken && sessao) {
    cabecalhos.Authorization = `Bearer ${sessao.token}`;
  }

  try {
    const resposta = await fetch(`${API_URL}${caminho}`, {
      method: metodo,
      headers: cabecalhos,
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: controle.signal,
    });

    let dados = {};
    try {
      dados = await resposta.json();
    } catch (e) {
      // resposta sem corpo JSON: segue com objeto vazio
    }

    if (!resposta.ok) {
      // Token vencido ou conta inexistente: apaga a sessão local
      if (resposta.status === 401 && comToken) {
        await limparSessao();
      }
      throw criarErro(dados.erro || `Erro ${resposta.status} no servidor.`, resposta.status, dados);
    }
    return dados;
  } catch (erro) {
    if (typeof erro.status === 'number') throw erro; // já é um erro nosso
    if (erro.name === 'AbortError') {
      throw criarErro('O servidor demorou demais para responder. Tente de novo em instantes.');
    }
    throw criarErro('Sem conexão com o servidor. Confira sua internet e tente de novo.');
  } finally {
    clearTimeout(temporizador);
  }
}

// ---------------------------------------------------------------- contas
export async function registrar(usuario, senha) {
  const dados = await requisitar('POST', '/auth/registrar', { usuario, senha });
  await salvarSessao(dados.token, dados.usuario);
  return dados;
}

export async function entrar(usuario, senha) {
  const dados = await requisitar('POST', '/auth/entrar', { usuario, senha });
  await salvarSessao(dados.token, dados.usuario);
  return dados;
}

export async function sair() {
  await limparSessao();
}

// Confere o token no servidor e devolve { usuario, denuncias, pontos }
export function buscarPerfil() {
  return requisitar('GET', '/auth/eu', null, true);
}

export async function excluirConta(senha) {
  await requisitar('POST', '/auth/excluir-conta', { senha }, true);
  await limparSessao();
}

// ---------------------------------------------------------------- mapa (leitura é pública)
export function buscarHeatmap() {
  return requisitar('GET', '/heatmap');
}

export function buscarPontosColeta() {
  return requisitar('GET', '/pontos-coleta');
}

// ---------------------------------------------------------------- envio (exige login)
export function enviarDenuncia({ lat, lng, tipo_lixo, descricao, foto_base64 }) {
  return requisitar('POST', '/denuncias', { lat, lng, tipo_lixo, descricao, foto_base64 }, true);
}

export function enviarPontoColeta({ nome, lat, lng, tipo }) {
  return requisitar('POST', '/pontos-coleta', { nome, lat, lng, tipo }, true);
}

// ---------------------------------------------------------------- fotos (exigem login para ver)
// Busca a foto de uma denúncia como texto base64, pelo mesmo caminho (fetch + token) das demais
// chamadas. A tela monta a imagem com "data:image/jpeg;base64,..." (ver FotosModal.js).
export async function buscarFoto(denunciaId) {
  const dados = await requisitar('GET', `/denuncias/${denunciaId}/foto64`, null, true);
  return dados.foto_base64;
}