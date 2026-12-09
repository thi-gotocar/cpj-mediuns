// Perfil: ajudantes usados pela tela e pelas peças (quem é admin, sub-aba Corrente, cards que dobram, selos).

import { GUIAS } from '/shared/perfil.js';
import { estado, pode, visaoAtiva, vePessoas } from '../estado.js';

export const GUIA_LABEL = Object.fromEntries(GUIAS);

export const ROT_ORIXA = { frente: 'frente', ancestral: 'ancestral', adjunto: 'adjunto' };

export const U = () => estado.pfUi;

export const admin = () => pode('perfil:corrente') && Array.isArray(estado.perfil?.todos);

export const soAluno = () => visaoAtiva() === 'alunos';

// Sub-aba Corrente: quem administra o Perfil, quem vê Pessoas e quem pode ver o contato de alguém da corrente.
export const temCorrente = () => !soAluno() && (admin() || vePessoas() || (estado.perfil?.contatos || []).length > 1);

// Cabeçalho do card: toca para minimizar/expandir (os da corrente só para o admin; os meus, para todos).
export function cab(k, titulo, count, aberto, dobra) {
  if (!dobra) return `<div class="grp-h"><h2>${titulo}</h2><span class="count">${count}</span></div>`;
  return `<button class="grp-h dobra" data-act="pfdobra" data-k="${k}" aria-expanded="${aberto}" aria-label="${aberto ? 'Minimizar' : 'Expandir'}">
    <h2>${titulo}</h2><span class="count">${count} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;
}

// adm: o card fica dentro da moldura dourada "ADMIN" (no topo da aba), sem borda própria.
export function card(k, titulo, count, padrao, corpo, dobra = admin(), adm = false) {
  const ab = !dobra || (U().abertos[k] ?? padrao);
  return `<div class="card pf-c-${k}${adm ? ' pf-adm-card' : ''}">${cab(k, titulo, count, ab, dobra)}${ab ? corpo() : ''}</div>`;
}

// De quem são os dados do bloco Informações: a pessoa do combo (começa na própria).
// Quem não é admin só recebe o contato das outras pessoas (parcial).
export const naCorrente = () => U().sub === 'corrente' && temCorrente();

export const podeEditarInfo = (x) => !!x && (x.propria || admin());

// Selo ao lado do título: "não preenchido" (amarelo) ou "preenchido" (verde).
// ok: true/false, ou um estado: 'oferenda' (laranja) / 'andamento' (azul).
const SELOS = { true: ['ok', 'preenchido'], false: ['', 'não preenchido'], oferenda: ['oferenda', 'pendências'], andamento: ['andamento', 'em andamento'], apreencher: ['', 'a preencher'] };

export const selo = (ok) => { const [c, t] = SELOS[ok] || SELOS.false; return `<span class="selo-preench ${c}">${t}</span>`; };
