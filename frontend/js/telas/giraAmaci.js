// Amaci no card 📅 Eventos da Geral (caixa de destaque, até 3 de hoje em diante) e o controle embaixo do amaci da agenda (aba Gira).
// Corrente: ✓ (vou) / ✕ (não vou) até o dia e os totais, que abrem a lista de quem vai (começa fechada). Lido do
// servidor quando aparece. Alunos: os amacis da turma, com a presença por localização no dia (a mesma da aba Amaci).

import { estado, avisar, visaoAtiva, pedirNaGeral } from '../estado.js';
import { esc, hoje, pd, toast } from '../util.js';
import { api } from '../api.js';
import { emDemo } from '../auth.js';
import { ehAmaci, dataCurta } from '/shared/eventos.js';
import { config, temLocal } from '/shared/config.js';
import { terreiro, MSG_SEM_LOCAL, noTerreiro, distanciaM } from '/shared/amaci.js';

const MAX = 3;
const lendo = new Set();
const guardar = (id, r) => { estado.amaciVou = { ...(estado.amaciVou || {}), [id]: r }; };
function ler(id) {
  if (lendo.has(id)) return;
  lendo.add(id);
  pedirNaGeral('amaci:' + id)
    .then((r) => guardar(id, r), () => guardar(id, { pessoas: [], nao: [], resposta: null, podeMarcar: false, erro: true }))
    .finally(() => { lendo.delete(id); avisar(); });
}

const respostas = (e, v) => {
  if (!v.podeMarcar || e.data < hoje()) return '';
  const bt = (val, rot, ic) => `<button type="button" class="am-ck-${val}" data-act="amacivou" data-id="${esc(e.id)}" data-v="${val}" aria-pressed="${v.resposta === val}" aria-label="${rot}" title="${rot}">${ic}</button>`;
  return `<div class="am-ck" role="group" aria-label="Você vai ao ${esc(e.nome)}?">${bt('vou', 'Vou', '✓')}${bt('nao', 'Não vou', '✕')}</div>`;
};
const totais = (e, v) => {
  const nv = v.pessoas.length, nn = v.nao?.length || 0;
  if (!nv && !nn) return '<span class="muted am-vou-tg">Ninguém respondeu</span>';
  return `<button type="button" class="am-vou-tg" data-act="amacilista" data-id="${esc(e.id)}" aria-expanded="${!!estado.amaciLista?.[e.id]}"><b>${nv}</b> ${nv === 1 ? 'vai' : 'vão'}${nn ? ` · ${nn} não` : ''}<span class="am-vou-seta" aria-hidden="true">▾</span></button>`;
};
const lista = (e, v) => {
  if (!estado.amaciLista?.[e.id] || (!v.pessoas.length && !v.nao?.length)) return '';
  const vao = v.pessoas.length ? `<div class="gn-amaci-lista" aria-label="Quem vai ao amaci: ${v.pessoas.length}">${v.pessoas.map((p) => `<span class="gn-nome pres"><span class="gn-ok" aria-hidden="true">✓</span>${esc(p.nome)}</span>`).join('')}</div>` : '';
  const nao = v.nao?.length ? `<p class="muted am-vou-nao">Não vão: ${v.nao.map((p) => esc(p.nome)).join(', ')}</p>` : '';
  return `<div class="am-vou-lista">${vao}${nao}</div>`;
};
const dadosVou = (e) => { const v = estado.amaciVou?.[e.id]; if (!v) ler(e.id); return v; };

// Aba Gira, embaixo do amaci da agenda: ✓ ✕ e os totais numa linha.
export function amaciVou(e) {
  const v = dadosVou(e);
  if (!v) return '<div class="am-vou"><span class="muted">Carregando quem vai…</span></div>';
  if (v.erro) return '';
  return `<div class="am-vou"><div class="am-vou-l">${respostas(e, v)}${totais(e, v)}</div>${lista(e, v)}</div>`;
}

// Presença dos alunos (os amacis da turma), lida à parte da aba Amaci: vale mesmo com a aba fechada.
let lendoPres = false;
function presenca() {
  if (estado.amaciPres === undefined && !lendoPres) {
    lendoPres = true;
    api('GET', '/pessoas?lista=amaciPresenca')
      .then((r) => { estado.amaciPres = r.presenca || null; }, () => { estado.amaciPres = null; })
      .finally(() => { lendoPres = false; avisar(); });
  }
  return estado.amaciPres;
}

const quando = (d, hj) => {
  const n = Math.round((pd(d) - pd(hj)) / 864e5);
  return n === 1 ? 'Amanhã' : `Em ${n} dias`;
};
const sem = (d) => pd(d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').replace(/^./, (c) => c.toUpperCase());
const topo = (e, hj, extra = '', dir = '') => `<div class="am-d-top"><span class="evs-data"><span class="evs-sem">${e.data === hj ? 'Hoje' : sem(e.data)}</span><b>${dataCurta(e.data)}</b></span>
    <span class="am-d-nome"><b>${esc(e.nome)}</b>${e.data === hj ? '' : `<small class="muted">${quando(e.data, hj)}</small>`}${extra}</span>${dir}</div>`;
const caixa = (e, hj, corpo) => `<div class="am-dest${e.data === hj ? ' hoje' : ''}"><span class="am-d-rot"><span aria-hidden="true">🕊️</span> Amaci</span>${corpo}</div>`;

// Card 📅 Eventos da Geral: os amacis que viram caixa de destaque (até 3, de hoje em diante), na ordem das datas.
// Corrente: os amacis da agenda. Alunos: só os da turma (os que vêm na presença); sem a presença, nenhum.
export function amacisEmDestaque(eventos, hj) {
  const futuros = eventos.filter((e) => ehAmaci(e) && e.data >= hj);
  if (visaoAtiva() === 'alunos') {
    const daTurma = new Set((presenca()?.amacis || []).map((a) => a.id));
    return new Set(futuros.filter((e) => daTurma.has(e.id)).slice(0, MAX).map((e) => e.id));
  }
  return new Set(futuros.slice(0, MAX).map((e) => e.id));
}

function caixaAluno(e, hj) {
  const a = (presenca()?.amacis || []).find((x) => x.id === e.id) || e;
  if (a.data !== hj) return caixa(e, hj, topo(a, hj, '', '<span class="am-pres-dia muted">Presença no dia</span>'));
  if (a.status === 'p') return caixa(e, hj, topo(a, hj, '', '<span class="am-pres-ok"><span aria-hidden="true">✓</span> Presente</span>'));
  const ind = !!estado.amaciConfirmando;
  return caixa(e, hj, `${topo(a, hj)}
      <button class="btn primary am-pres-bt" data-act="amacipres" data-id="${esc(a.id)}"${ind ? ' disabled' : ''}>${ind ? 'Conferindo a localização…' : '📍 Estou no terreiro: confirmar presença'}</button>`);
}

// A caixa de um amaci dentro da lista de eventos: corrente com ✓ ✕, os totais e a lista; alunos com a presença.
export function caixaAmaci(e, hj) {
  if (visaoAtiva() === 'alunos') return caixaAluno(e, hj);
  const v = dadosVou(e);
  if (!v) return caixa(e, hj, topo(e, hj, '<small class="muted">Carregando…</small>'));
  if (v.erro) return caixa(e, hj, topo(e, hj));
  return caixa(e, hj, `${topo(e, hj, totais(e, v), respostas(e, v))}${lista(e, v)}`);
}

const localizacao = () => new Promise((ok, erro) => {
  if (!navigator.geolocation) { erro({ code: 0 }); return; }
  navigator.geolocation.getCurrentPosition(ok, erro, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
});

export const cliquesAmaci = {
  async amacivou(el) {
    const id = el.dataset.id;
    const atual = estado.amaciVou?.[id]?.resposta || null;
    const vou = el.dataset.v === atual ? null : el.dataset.v === 'vou';
    el.disabled = true;
    try {
      guardar(id, await api('POST', '/giras', { acao: 'amaciVou', eventoId: id, vou }));
      toast(vou === null ? 'Resposta apagada.' : vou ? 'Marcado: você vai ao amaci.' : 'Marcado: você não vai.');
    } catch (e) { toast(e.message); }
    el.disabled = false;
    avisar();
  },
  amacilista(el) { estado.amaciLista = { ...(estado.amaciLista || {}), [el.dataset.id]: !estado.amaciLista?.[el.dataset.id] }; avisar(); },
  async amacipres(el) {
    if (estado.amaciConfirmando) return;
    estado.amaciConfirmando = true;
    avisar();
    try {
      let lat, lon, prec;
      if (emDemo()) ({ lat, lon } = terreiro());
      else {
        ({ latitude: lat, longitude: lon, accuracy: prec } = (await localizacao()).coords);
        if (!temLocal()) { toast(MSG_SEM_LOCAL); return; }
        if (!noTerreiro(lat, lon, prec)) {
          toast(`Você precisa estar no terreiro (${config().casa.nome}) para confirmar a presença (o celular indicou ${Math.round(distanciaM(terreiro(), { lat, lon }))} m do terreiro, precisão ±${Math.round(prec || 0)} m). Se estiver lá, ligue o GPS e tente de novo.`);
          return;
        }
      }
      const r = await api('POST', '/pessoas', { acao: 'amaciPresenca', eventoId: el.dataset.id, lat, lon, prec });
      estado.amaciPres = r.presenca;
      if (estado.amaci && !estado.amaci.erro) estado.amaci = { ...estado.amaci, presenca: r.presenca };
      toast('Presença confirmada. Bom amaci!');
    } catch (e) {
      toast(e?.code === 1 ? 'Permita a localização para confirmar a presença.' : e instanceof Error ? e.message : 'Não deu para pegar a localização. Tente de novo.');
    } finally {
      estado.amaciConfirmando = false;
      avisar();
    }
  },
};
