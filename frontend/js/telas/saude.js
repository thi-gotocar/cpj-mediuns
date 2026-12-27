// Sub-aba Saúde (dentro do Diário): usa o mesmo registro do Diário (estado.diario; regras em shared/diario.js), só a
// própria pessoa vê. Três partes: Hoje (saudeHoje.js), Meus remédios (saudeRemedios.js) e Histórico (saudeHistorico.js,
// com o card Sua glicemia de diarioGlicemia.js). Pressão (saudePressao.js), remédios e refeições são para todos; a glicemia, para quem liga o acompanhamento.
// No Hoje, a escolha do dia é a faixa da semana ou, com Mês, o calendário (ponto azul: dia com medição; vermelho: abaixo
// de 70).

import { estado, avisar, carregarDiario } from '../estado.js';
import { esc, hoje, dLong, quadroPrivado } from '../util.js';
import { LIMITE_HIPO } from '/shared/diario.js';
import { calendarioMes, mesMais } from '../calendario.js';
import { dadosDe, maisDias, faixaSemana } from './diarioComum.js';
import { telaGlicemia } from './diarioGlicemia.js';
import { telaHoje } from './saudeHoje.js';
import { telaHistorico } from './saudeHistorico.js';
import { telaPressao } from './saudePressao.js';
import { telaRemedios } from './saudeRemedios.js';

// sec: parte aberta; dia: data aberta; mes/mesAberto: calendário do mês; rasc: campos ainda não salvos, por data;
// abre, ed, rem, ref, med, det: o formulário aberto no Hoje (saudeHoje.js).
const ui = { sec: 'hoje', dia: hoje(), mes: hoje().slice(0, 7), mesAberto: false, rasc: {}, abre: null, ed: null, rem: null, ref: null, med: null, det: false };
const glic = telaGlicemia(ui, () => hist.cartoes());
const pres = telaPressao(ui, glic);
const hist = telaHistorico(glic, pres);
const dia = telaHoje(ui, glic, pres);
const rem = telaRemedios(ui, glic);
const SECOES = [['hoje', 'Hoje'], ['remedios', 'Meus remédios'], ['historico', 'Histórico']];
function irPara(data) { dia.fechar(); rem.limpar(); pres.limpar(); ui.dia = data > hoje() ? hoje() : data; ui.mes = ui.dia.slice(0, 7); }
export function limpar() { irPara(hoje()); ui.sec = 'hoje'; ui.mesAberto = false; glic.limpar(); }

function marcas(data) {
  const { glicemia: G = [], pressao: P = [] } = dadosDe(data);
  return G.length || P.length ? `<i class="di-p ${G.some((g) => g.v < LIMITE_HIPO) ? 'di-p-hipo' : 'di-p-glic'}"></i>` : '';
}

function cabecalho() {
  const seletor = ui.mesAberto
    ? `<div class="di-cal">${calendarioMes({ mes: ui.mes, sel: ui.dia, acaoDia: 'gldia', acaoMes: 'glmes', ate: hoje(), marcas })}
      <div class="di-leg muted"><span><i class="di-p di-p-glic"></i> com medição</span><span><i class="di-p di-p-hipo"></i> glicemia abaixo de ${LIMITE_HIPO}</span></div></div>`
    : faixaSemana(ui.dia, { marcas, pre: 'gl' });
  return `<div class="card di-cab"><div class="di-cab-l"><h2>${ui.dia === hoje() ? 'Hoje' : dLong(ui.dia)}</h2>
      <button type="button" class="btn small" data-act="glmesabrir" aria-expanded="${ui.mesAberto}">${ui.mesAberto ? 'Semana' : 'Mês'}</button></div>
    ${ui.dia === hoje() ? `<p class="muted di-data">${dLong(ui.dia)}</p>` : ''}
    ${seletor}${dia.acoes()}</div>`;
}

// Outra conta no mesmo aparelho: nada da anterior (rascunhos, relatório pronto) pode aparecer.
let dono = null;
export function render() {
  if (dono !== estado.me?.id) { limpar(); ui.rasc = {}; dono = estado.me?.id; }
  const D = estado.diario;
  if (D === null) { carregarDiario(); return '<div class="loading">Carregando…</div>'; }
  if (D.erro) return `<section class="panel"><div class="card"><p class="erro">${esc(D.erro)}</p><button class="btn" data-act="glrecarregar">Tentar de novo</button></div></section>`;
  if (D.privado) return quadroPrivado(estado.me?.nome);
  if (ui.dia > hoje()) limpar();
  const partes = `<div class="subabas" role="tablist" aria-label="Saúde">${SECOES.map(([k, t]) => `<button type="button" class="subaba" role="tab" data-act="sdsec" data-v="${k}" aria-selected="${ui.sec === k}">${t}</button>`).join('')}</div>`;
  const form = ui.sec === 'hoje' ? dia.formulario() : '';
  const corpo = ui.sec === 'remedios' ? rem.render() : ui.sec === 'historico' ? hist.render()
    : `${cabecalho()}${form ? `<div class="sd-form">${form}</div>` : ''}${dia.dia()}`;
  return `<section class="panel di-tela">${partes}${corpo}
    <p class="di-priv"><span aria-hidden="true">🔒</span> <span><b>Só você vê.</b> Ninguém da Casa lê o que você registra aqui, nem a administração.</span></p></section>`;
}

export function digitando(t) { (ui.rasc[ui.dia] ||= {})[t.dataset.diario] = t.value; }
// Um envio por formulário de cada vez: dois toques em Salvar, com a internet lenta, anotavam em dobro.
const enviando = new Set();
export async function enviar(form) {
  const { id } = form;
  if (enviando.has(id)) return;
  enviando.add(id);
  try { await (id === 'f-sd-rem' ? rem : id === 'f-sd-meta' ? pres : id.startsWith('f-sd-') ? dia : glic).enviar(form); } finally { enviando.delete(id); }
}

export const cliques = {
  ...glic.cliques,
  ...dia.cliques,
  ...rem.cliques,
  ...pres.cliques,
  sdsec(el) { dia.fechar(); rem.limpar(); pres.limpar(); ui.sec = el.dataset.v; avisar(); },
  glrecarregar() { estado.diario = null; avisar(); },
  gldia(el) { irPara(el.dataset.d); avisar(); },
  glsemana(el) { irPara(maisDias(ui.dia, Number(el.dataset.v))); avisar(); },
  glmesabrir() { ui.mesAberto = !ui.mesAberto; ui.mes = ui.dia.slice(0, 7); avisar(); },
  glmes(el) { const mes = mesMais(ui.mes, Number(el.dataset.v)); if (mes <= hoje().slice(0, 7)) ui.mes = mes; avisar(); },
};
export const mudancas = { ...glic.mudancas, ...dia.mudancas, ...rem.mudancas };
