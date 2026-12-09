// Aba Gira: atendimentos (fila de senhas e campos), Encerrar / Reabrir e o quadro da gira encerrada.

import { pendentesDaGira } from '/shared/regras.js';
import { estado, pode, giraAtual, editarGira, encerrarGira, reabrirGira, carregarFila, avisar } from '../estado.js';
import { toast, hoje } from '../util.js';
import { painelResumo } from '../compartilharResumo.js';
import { dadosResumo } from '/shared/resumoGira.js';
import { ICONE_WHATS } from './giraComum.js';
import { contagemPresentes } from './giraInformacoes.js';

// Atendimentos da gira: o admin preenche na gira aberta (salva sozinho); na encerrada, todos veem.
const ATEND = [['normal', 'Atendimento'], ['passe', 'Passe'], ['preferencial', 'Preferencial']];

// Atendidos pela fila de senhas: as senhas com OK de hoje (atendimento → Atendimento, preferencial e passe). Só na gira de
// hoje, em aberto; sem a fila carregada, busca o painel (aparece sozinho quando chega). null = nada a sugerir.
function atendDaFila(g) {
  if (!pode('giras:editar') || g.encerrada || g.evento || g.data !== hoje()) return null;
  if (estado.fila?.data !== g.data) { carregarFila(g.data, { silencioso: true }); return null; }
  const L = estado.fila.senhas || [];
  const n = (tipo) => L.filter((s) => s.status === 'atendida' && s.tipo === tipo).length;
  const r = { normal: n('atendimento'), passe: n('passe'), preferencial: n('preferencial') };
  return r.normal + r.passe + r.preferencial ? r : null;
}

// Campos de atendidos do passo Encerrar. Sem nada digitado ainda, vêm preenchidos com a fila de senhas (para conferir).
export function camposAtend(g) {
  const digitados = ATEND.some(([k]) => Number(g.atendimentos?.[k]));
  const fila = digitados ? null : atendDaFila(g);
  const valor = (k) => (fila ? fila[k] : Number(g.atendimentos?.[k]) || 0);
  return `<div class="atend-nums atend-editar">${ATEND.map(([k, t]) => `<label class="at-${k}"><input type="number" inputmode="numeric" min="0" step="1" id="at-${k}" data-act="atend" data-k="${k}" aria-label="${t}" value="${valor(k)}"><span>${t}</span></label>`).join('')}</div>
    ${fila ? '<p class="muted atend-fila">Preenchido com a fila de senhas (as senhas com OK). Confira antes de encerrar.</p>' : ''}`;
}

const numerosAtend = (a) => `<div class="atend-nums">${ATEND.map(([k, t]) => `<div class="at-${k}"><b>${Number(a?.[k]) || 0}</b><span>${t}</span></div>`).join('')}</div>`;

export const campoParticipantes = (g) => `<div class="ev-participantes-bloco">
  <span class="ev-participantes-titulo">Total de participantes</span>
  <input class="ev-participantes-input" type="number" inputmode="numeric" min="0" max="100000" step="1" id="ev-participantes" data-act="participantes" aria-label="Total de participantes do evento" value="${Number(g.participantes) || 0}">
</div>`;

// Quadro "Gira encerrada" (para todos, só informa): atendimentos e presença.
const numeroParticipantes = (g) => `<div class="atend-nums participantes"><div class="at-participantes"><b>${Number(g.participantes) || 0}</b><span>Participantes</span></div></div>`;

// Na mesma linha do ✓ Encerrado: o WhatsApp do resumo e, para o admin, o Reabrir (só o ícone, pouco usado).
// O Resumo abre pelo Compartilhar; aqui só fica o Fechar com o painel aberto.
export function blocoEncerrada(ps, g, { resumo: verResumo = false, reabrir = false } = {}) {
  const resumo = dadosResumo(estado.pessoas, g);
  const aberto = estado.resumo?.data === g.data;
  const btResumo = verResumo && aberto ? `<button class="btn small wa-bt enc-rs" data-act="rsabrir" data-d="${g.data}">${aberto ? '<span aria-hidden="true">✕</span> Fechar' : `<span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> Resumo`}</button>` : '';
  const btReabrir = reabrir ? '<button class="btn small enc-reabrir" data-act="reabrir" title="Reabrir a gira" aria-label="Reabrir a gira">↺</button>' : '';
  return `<div class="enc-quadro"><div class="enc-titulo"><span aria-hidden="true">✓</span><h3>Encerrado</h3>${btResumo || btReabrir ? `<div class="enc-acoes">${btResumo}${btReabrir}</div>` : ''}</div>
    ${verResumo ? painelResumo(g) : ''}
    ${g.evento ? numeroParticipantes(g) : numerosAtend(g.atendimentos)}
    ${contagemPresentes(ps, g, resumo)}</div>`;
}

// Encerrar gira (admin): com alguém pendente só avisa; senão pede confirmação.
export function botaoEncerrar(g) {
  if (estado.confirm === 'enc:' + g.data) return `<button class="btn" data-act="cancelenc"><span aria-hidden="true">✕</span> Cancelar</button>`;
  const pend = pendentesDaGira(estado.pessoas, g).length;
  return pend
    ? `<button class="btn enc-bt" data-act="encpend" data-n="${pend}" title="Confirme a presença de todos antes de encerrar"><span aria-hidden="true">🔒</span> Encerrar gira</button>`
    : `<button class="btn enc-bt" data-act="askdel" data-k="enc:${g.data}"><span aria-hidden="true">🔒</span> Encerrar gira</button>`;
}

// Encerrar: só confirma — os atendimentos já estão nos campos da própria aba.
export function caixaEncerrar() {
  return `<div class="infobox enc"><span><b>Encerrar a gira?</b> Confira os atendimentos (em branco conta 0).</span>
    <span class="muted" style="font-size:.85rem">Quem estava para cambonar e não ficou com nenhum médium, e médium de passe sem médium, vão para o <b>Suporte</b>. Depois disso a escala não muda até ser reaberta; ao reabrir, essas pessoas voltam para a lista.</span>
    <span class="row"><button class="btn small primary" data-act="encerrar">Encerrar</button><button class="btn small" data-act="cancelenc">Cancelar</button></span></div>`;
}

export const cliquesEncerrar = {
  encpend(el) {
    const n = Number(el.dataset.n);
    toast(`Não dá para encerrar: ${n} pessoa${n > 1 ? 's' : ''} ainda com presença pendente. Marque Presente, Falta ou Ausente.`);
    document.querySelector('.pres.pend')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  },
  encerrar() {
    const g = giraAtual();
    if (g.evento) {
      const input = document.getElementById('ev-participantes');
      const v = (input?.value || '').trim() || '0';
      if (!/^\d+$/.test(v) || Number(v) > 100000) { toast('Informe um total válido de participantes.'); input?.focus(); return; }
      estado.confirm = null;
      encerrarGira({ participantes: Number(v) });
      return;
    }
    const at = {};
    for (const [k, t] of ATEND) {
      const v = (document.getElementById('at-' + k)?.value || '').trim() || '0';   // em branco = 0
      if (!/^\d+$/.test(v)) { toast(`Número inválido em ${t}.`); document.getElementById('at-' + k)?.focus(); return; }
      at[k] = Number(v);
    }
    estado.confirm = null;
    encerrarGira({ atendimentos: at });
  },
  reabrir: () => reabrirGira(),
  cancelenc() { estado.confirm = null; avisar(); },
  cancelrei() { estado.confirm = null; avisar(); },
};

export const mudancasEncerrar = {
  // Atendimentos (gira aberta): salva sozinho; em branco = 0.
  atend(t) {
    const g = giraAtual();
    const v = t.value.trim() || '0';
    if (!/^\d+$/.test(v)) { toast('Número inválido.'); t.value = Number(g.atendimentos?.[t.dataset.k]) || 0; return; }
    // Grava os três como estão na tela (os que vieram da fila também), não só o que mudou.
    const naTela = Object.fromEntries(ATEND.map(([k]) => [k, Number(document.getElementById('at-' + k)?.value) || 0]));
    editarGira({ atendimentos: { ...naTela, [t.dataset.k]: Number(v) } });
  },
  // Eventos registram participantes, sem contagem de atendimentos.
  participantes(t) {
    const g = giraAtual();
    const v = t.value.trim() || '0';
    if (!/^\d+$/.test(v) || Number(v) > 100000) {
      toast('Informe um total válido de participantes.');
      t.value = Number(g.participantes) || 0;
      return;
    }
    editarGira({ participantes: Number(v) });
  },
};
