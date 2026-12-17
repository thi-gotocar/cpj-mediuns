// Diário: estado da tela e ajudantes usados pela tela e pelas peças (dados do dia, se é dia de gira, salvar).

import { estado, ehConsulente, salvarDiaDiario } from '../estado.js';
import { hoje } from '../util.js';
import { linhaDaEntidade } from '/shared/regras.js';
import { LINHAS_DIARIO } from '/shared/diario.js';

// dia: data aberta; mes: mês do calendário; rasc: textos ainda não salvos por data; ouvindo: campo com o microfone ligado;
// mesAberto: calendário do mês aberto no lugar da faixa da semana; passo: passo aberto do Registro por dia (0 = nenhum);
// emoEd: sentimentos em edição ('data|campo'; fora disso, os escolhidos aparecem recolhidos com Trocar).
// txtAberto: textos opcionais abertos ('data|campo'; vazios, ficam recolhidos num botão).
// acomp: card Seu acompanhamento aberto; periodo: dias olhados para trás (PERIODOS).
// cartaVirou: a carta acabou de ser tirada (a animação de virar só roda nessa hora).
// sinoTocou: o sino acabou de tocar (a animação da carta só roda nessa hora).
export const ui = { dia: hoje(), mes: hoje().slice(0, 7), rasc: {}, ouvindo: null, mesAberto: false, passo: {}, emoEd: new Set(), txtAberto: new Set(), cuid: null, acomp: false, periodo: 90, cartaVirou: false, sinoTocou: false };

const LINHAS_OK = new Set(LINHAS_DIARIO.map(([k]) => k));

export const copia = (o) => JSON.parse(JSON.stringify(o || {}));

export const dadosDe = (data) => estado.diario?.dias?.find((x) => x.data === data)?.dados || {};

// Gira na agenda: gira cadastrada nesse dia ou evento do tipo gira. O amaci conta como gira (também tem preceito e banho)
// e só vale para a corrente e os alunos: o servidor só manda o amaci às turmas marcadas (ex-alunos nem entram no app),
// e o consulente fica de fora aqui também.
export const giraDaAgenda = (data) => estado.giras[data] || null;

export const amaciNaAgenda = (data) => !ehConsulente() && (estado.eventos || []).some((e) => e.data === data && e.tipo === 'amaci');

export const agendaTemGira = (data) => !!giraDaAgenda(data) || amaciNaAgenda(data) || (estado.eventos || []).some((e) => e.data === data && e.tipo === 'gira');

export const ehGira = (data, d = dadosDe(data)) => (typeof d.gira === 'boolean' ? d.gira : agendaTemGira(data));

export const completo = (b) => !!(b?.humor || b?.emo?.length || b?.energia);

// Linha do dia de gira: a escolhida ou, sem escolha, a da gira da agenda.
export function linhaDoDia(data, d = dadosDe(data)) {
  if (d.linha) return d.linha;
  const l = linhaDaEntidade(giraDaAgenda(data)?.entidade);
  return LINHAS_OK.has(l) ? l : '';
}

export function salvar(muda) {
  const d = copia(dadosDe(ui.dia));
  muda(d);
  return salvarDiaDiario(ui.dia, d);
}

export const corEnergia = (n) => `var(--di-en-${n})`;
