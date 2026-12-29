// Estado e chamadas da casa (abas Geral e Gira): eventos, ausência antecipada, orações, conduta, fila de senhas e pagamentos em atraso. O estado.js reexporta.

import { estado, avisar } from './estado.js';
import { api } from './api.js';
import { token } from './auth.js';
import { definirApelidosEntidade } from '/shared/regras.js';
import { toast } from './util.js';

// ---------- eventos da casa ----------
// ---------- ausência antecipada (aba Gira, admin: data de hoje em diante ainda sem gira) ----------
export async function carregarAusPrevias() {
  try { estado.ausPrevias = await api('GET', '/giras?lista=ausencias'); } catch (e) { toast(e.message); estado.ausPrevias = estado.ausPrevias || []; }
  avisar();
}

export async function acaoAusPrevia(data, pessoaId, ausente) {
  try {
    estado.ausPrevias = await api('POST', '/giras', { acao: 'ausenciaPrevia', data, pessoaId, ausente });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// ---------- orações (aba Gira) ----------
export async function acaoOracoes(acao, dados = {}) {
  try {
    estado.oracoes = await api('POST', '/giras', { acao, ...dados });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// ---------- Gestão de Conduta e Risco (aba Geral) ----------
// Pode ser chamada a cada desenho enquanto não há dados: só um pedido por vez; ignora a resposta de quem já saiu.
let carregandoConduta = null;

export function carregarConduta() {
  if (carregandoConduta) return carregandoConduta;
  const sessao = token();
  carregandoConduta = (async () => {
    try {
      const r = await api('GET', '/giras?lista=conduta');
      if (token() === sessao) estado.conduta = r;
    } catch (e) {
      if (token() === sessao) { toast(e.message); estado.conduta = estado.conduta || { ativa: false, relatos: [] }; }
    }
    carregandoConduta = null;
    avisar();
  })();
  return carregandoConduta;
}

// ---------- Fila de senhas (aba Gira, painel de quem controla) ----------
// estado.fila = { data, ...painel }. silencioso: a atualização de tempos em tempos só redesenha se algo mudou e se
// ninguém está digitando no painel (o redesenho tiraria o foco do campo do balcão).
let carregandoFila = null;

export function carregarFila(data, { silencioso = false } = {}) {
  if (carregandoFila) return carregandoFila;
  const sessao = token();
  carregandoFila = (async () => {
    try {
      const r = await api('GET', `/giras/${data}?lista=filaPainel`);
      if (token() !== sessao) return;
      const antes = JSON.stringify(estado.fila);
      estado.fila = { data, ...r };
      const digitando = document.activeElement?.closest?.('.fila-card') && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
      if (!silencioso || (antes !== JSON.stringify(estado.fila) && !digitando)) avisar();
    } catch (e) {
      if (token() !== sessao) return;
      if (!silencioso) toast(e.message);
      if (!estado.fila || estado.fila.data !== data) { estado.fila = { data, erro: e.message }; avisar(); }
    } finally {
      carregandoFila = null;
    }
  })();
  return carregandoFila;
}

// acao: filaChamar | filaMarcar | filaConfig | filaBalcao → o painel volta atualizado.
export async function acaoFila(data, acao, dados = {}) {
  try {
    estado.fila = { data, ...(await api('POST', `/giras/${data}`, { acao, ...dados })) };
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// ---------- Pagamentos em atraso (conta B do ASAAS, aba Geral) ----------
// Como o Conduta: um pedido por vez; atualizar = o root manda ler o ASAAS agora.
// A abertura pode trazer a última leitura já vencida (vencida: true): a tela mostra e chama aqui para buscar a nova por trás.
let carregandoAtrasos = null;

export function carregarAtrasos({ atualizar = false } = {}) {
  if (carregandoAtrasos) return carregandoAtrasos;
  const sessao = token();
  carregandoAtrasos = (async () => {
    try {
      const r = await api('GET', '/giras?lista=atrasos' + (atualizar ? '&atualizar=1' : ''));
      if (token() === sessao) estado.atrasos = r;
      if (atualizar && !r.erro) toast(r.lendo ? 'O ASAAS já está sendo consultado. Tente de novo em instantes.' : 'Pagamentos atualizados.');
    } catch (e) {
      if (token() === sessao) {
        if (atualizar) toast(e.message);
        // Tira o vencida também na falha: senão cada redesenho buscaria de novo.
        if (estado.atrasos?.vencida) estado.atrasos = { ...estado.atrasos, vencida: false, erro: 'Não foi possível atualizar agora; mostrando a última leitura.' };
        else estado.atrasos = estado.atrasos || { configurado: false, atrasos: [] };
      }
    }
    carregandoAtrasos = null;
    avisar();
  })();
  return carregandoAtrasos;
}

// redesenhar: false no rascunho da resposta (sair do campo): redesenhar ali trocaria o botão no meio do toque em Publicar.
export async function acaoConduta(acao, dados = {}, { redesenhar = true } = {}) {
  try {
    estado.conduta = await api('POST', '/giras', { acao, ...dados });
    if (redesenhar) avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Tipos de evento (só o root): { tipos, turmas, perfis, eventos }.
export async function carregarEventosTipos() {
  try {
    const r = await api('GET', '/giras?lista=eventosTipos');
    estado.eventosTipos = { tipos: r.tipos, turmas: r.turmas, perfis: r.perfis };
    estado.eventos = r.eventos;
  } catch (e) { toast(e.message); estado.eventosTipos = { tipos: [], turmas: [] }; }
  avisar();
}

export async function salvarEventoTipo(dados, acao = 'eventoTipo') {
  try {
    const r = await api('POST', '/giras', { acao, ...dados });
    estado.eventosTipos = { tipos: r.tipos, turmas: r.turmas, perfis: r.perfis };
    estado.eventos = r.eventos;
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Amaci que já passou, cadastrado pelo root na aba Amaci: devolve { ok } ou { erro } para a tela mostrar no formulário.
export async function cadastrarAmaciPassado(dados) {
  try {
    estado.eventos = await api('POST', '/giras', { acao: 'evento', ...dados, retroativo: true });
    return { ok: true };
  } catch (e) { return { erro: e.message }; }
}

export async function acaoEventos(acao, dados = {}) {
  try {
    estado.eventos = await api('POST', '/giras', { acao, ...dados });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

export async function salvarApelidosEntidade(apelidos) {
  try {
    estado.entidadesApelidos = await api('POST', '/giras', { acao: 'entidadesApelidos', apelidos });
    definirApelidosEntidade(estado.entidadesApelidos);
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}
