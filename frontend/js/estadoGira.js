// Estado da gira: edição com fila de salvamento (presença, escala, encerrar…). O estado.js reexporta.

import { api } from './api.js';
import { toast } from './util.js';
import { estado, prefs, salvarPrefs, avisar, giraAtual } from './estado.js';

// ---------- gira: edição com fila de salvamento ----------
export const pendente = {};   // data -> campos ainda não enviados

const timers = {};

const fila = {};       // data -> promessa do último envio

export function enviar(data) {
  fila[data] = (fila[data] || Promise.resolve()).then(async () => {
    const patch = pendente[data];
    if (!patch) return;
    delete pendente[data];
    estado.salvando++;
    avisarSalvando();
    try {
      const g = await api('PUT', '/giras/' + data, patch);
      if (!pendente[data]) { estado.giras[data] = g; avisar(); }
    } catch (e) {
      toast(e.message);
      try {
        const g = await api('GET', '/giras/' + data);
        if (!pendente[data]) { estado.giras[data] = g; avisar(); }
      } catch { /* mantém o que está na tela */ }
    } finally {
      estado.salvando--;
      avisarSalvando();
    }
  });
  return fila[data];
}

function avisarSalvando() {
  const el = document.getElementById('sync');
  if (el) el.textContent = estado.salvando || Object.keys(pendente).length ? 'Salvando…' : '';   // só aparece enquanto salva
}

export function editarGira(patch, { atraso = 0 } = {}) {
  const data = prefs.data;
  estado.giras[data] = { ...giraAtual(), ...patch };
  pendente[data] = { ...(pendente[data] || {}), ...patch };
  avisarSalvando();
  clearTimeout(timers[data]);
  timers[data] = setTimeout(() => enviar(data), atraso);
}

async function descarregar(data) {
  clearTimeout(timers[data]);
  if (pendente[data]) enviar(data);
  await fila[data];
}

async function acaoDaGira(acao, mensagem = null) {
  const data = prefs.data;
  await descarregar(data);
  estado.salvando++;
  try {
    const r = await api('POST', '/giras/' + data, { acao });
    estado.giras[data] = r.gira;
    toast(mensagem || r.mensagem);
  } catch (e) {
    toast(e.message);
  } finally {
    estado.salvando--;
    avisar();
  }
}

// Encerrar / reabrir a gira (POST /api/giras/:data { acao }).
async function situacaoDaGira(acao, extra = {}) {
  const data = prefs.data;
  await descarregar(data);
  estado.salvando++;
  try {
    const r = await api('POST', '/giras/' + data, { acao, ...extra });
    estado.giras[data] = r.gira;
    estado.manual = null;
    toast(r.mensagem);
  } catch (e) {
    toast(e.message);
  } finally {
    estado.salvando--;
    avisar();
  }
}

export const encerrarGira = (dados) => situacaoDaGira('encerrar', dados);

export const reabrirGira = () => situacaoDaGira('reabrir');

// Troca a data programada da gira aberta na tela; a tela passa para a data nova.
export async function mudarDataGira(para) {
  const data = prefs.data;
  await descarregar(data);
  estado.salvando++;
  try {
    const r = await api('POST', '/giras/' + data, { acao: 'mudarData', para });
    delete estado.giras[data];
    estado.giras[r.gira.data] = r.gira;
    prefs.data = r.gira.data;
    salvarPrefs();
    estado.manual = null;
    toast(r.mensagem);
    return true;
  } catch (e) {
    toast(e.message);
    return false;
  } finally {
    estado.salvando--;
    avisar();
  }
}

// Cancela o sorteio: apaga as duplas (e despublica), volta ao botão Sortear.
export const cancelarSorteio = () => situacaoDaGira('cancelarSorteio');

// Acesso da corrente: a própria pessoa declara que não vai (Pendente → Ausente).
export const declararAusencia = () => situacaoDaGira('ausencia');

export const escolherEntidade = (linha) => situacaoDaGira('minhaEntidade', { linha });

export const publicarEscala = (publicada = true) => situacaoDaGira('publicar', { publicada });

export const travarEscala = (travada) => situacaoDaGira('travar', { travada });

export const salvarRecado = (recado) => situacaoDaGira('recado', { recado });

// Admin root: corrige a presença de uma pessoa em qualquer gira (Histórico → estatísticas).
export async function corrigirPresenca(data, pessoaId, status) {
  try {
    const r = await api('POST', '/giras/' + data, { acao: 'corrigirPresenca', pessoaId, status });
    estado.giras[data] = r.gira;
    toast(r.mensagem);
    return true;
  } catch (e) { toast(e.message); return false; } finally { avisar(); }
}

export const sortear = () => acaoDaGira('sortear');

export const remanejar = (mensagem) => acaoDaGira('remanejar', mensagem);

export async function excluirGira(data) {
  try {
    await api('DELETE', '/giras/' + data);
    delete estado.giras[data];
    toast('Gira excluída.');
  } catch (e) { toast(e.message); }
  avisar();
}
