// Diário: o ciclo (painel e sintomas) e o card Seu acompanhamento (axé, cuidados, ciclo e emoções no período).

import { estado, avisar, salvarDiaDiario } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { LINHA_LABEL } from '/shared/regras.js';
import { FLUXOS, GRUPOS_SINTOMAS, DORES_CICLO, resumoCiclo, ESCAPE, FATORES_CICLO, analiseCiclo, acompanhamento, MIN_COMPARAR } from '/shared/diario.js';
import { ui, copia, dadosDe, ehGira, linhaDoDia, salvar, corEnergia } from './diarioComum.js';

// Sintomas do ciclo (em grupos), a intensidade da dor e o remédio: no dia menstruada e, para quem usa o ciclo, em
// qualquer dia (a TPM vem antes da menstruação).
export function sintomasCiclo(C) {
  const sint = C.sintomas || [];
  return `<p class="di-rot">Sintomas <span class="muted">(opcional)</span></p>
    ${GRUPOS_SINTOMAS.map((g) => `<div class="di-sens"><span class="muted">${g.titulo}</span><div class="di-chips">${g.itens.map(([k, t]) => `<button type="button" class="di-chip" data-act="dicicloval" data-k="sintomas" data-v="${k}" aria-pressed="${sint.includes(k)}">${t}</button>`).join('')}</div></div>`).join('')}
    <p class="di-rot">Intensidade da dor</p><div class="di-chips">${DORES_CICLO.map(([k, t]) => `<button type="button" class="di-chip" data-act="dicicloval" data-k="dor" data-v="${k}" aria-pressed="${C.dor === k}">${t}</button>`).join('')}
      <button type="button" class="di-chip" data-act="dicicloval" data-k="remedio" data-v="1" aria-pressed="${!!C.remedio}">💊 Tomei remédio</button></div>`;
}

// Usa o ciclo: já registrou algo do ciclo (menstruada, escape, sintomas) ou a situação.
export const usaCiclo = () => (estado.diario?.dias || []).some((x) => x.dados?.ciclo || x.dados?.cicloFator);

// Menstruada: fluxo (ou Escape, sangramento fora da menstruação), os sintomas e o resumo do ciclo.
export function painelCiclo(C) {
  const R = resumoCiclo(estado.diario?.dias, hoje());
  const info = [ui.dia === hoje() && R.diaAtual ? `Dia ${R.diaAtual} do ciclo` : '', R.proximo ? `próximo previsto por volta de ${dDM(R.proximo)} (média de ${R.media} dias)` : ''].filter(Boolean).join(' · ');
  return `<div class="di-hab-sub di-ciclo">
    <p class="di-rot">Fluxo</p><div class="di-chips">${[ESCAPE, ...FLUXOS].map(([k, t]) => `<button type="button" class="di-chip" data-act="dicicloval" data-k="fluxo" data-v="${k}" aria-pressed="${k === 'escape' ? !!C.escape : C.fluxo === k}">${t}</button>`).join('')}</div>
    ${C.escape ? '<p class="muted di-ciclo-i">Escape: sangramento fora da menstruação. Não conta como início de ciclo.</p>' : ''}
    ${sintomasCiclo(C)}
    ${info ? `<p class="muted di-ciclo-i">${esc(info)}</p>` : ''}
    ${R.energiaCiclo !== null ? `<p class="muted di-ciclo-i">Nos dias do ciclo, sua energia média foi ${String(R.energiaCiclo).replace('.', ',')}${R.energiaOutros !== null ? ` (nos outros, ${String(R.energiaOutros).replace('.', ',')})` : ''}.</p>` : ''}
  </div>`;
}

// ---------- Seu acompanhamento ----------
// Três painéis dos próprios registros, no período escolhido: o Termômetro das giras (quanto a energia muda da chegada
// para a saída, por gira e por linha), Cuidados e energia (a energia média nos dias com e sem cada cuidado, só com
// MIN_COMPARAR dias de cada lado) e as Emoções (as mais marcadas, leve × densa e o aviso de dias seguidos em vibração
// densa). Tudo calculado no aparelho, com os dias que já vieram (shared/diario.js acompanhamento).
const PERIODOS = [[30, '30 dias'], [91, '3 meses'], [365, '1 ano']];

export const num = (n) => String(n).replace('.', ',');

const sinal = (n) => (n > 0 ? '+' : '') + num(n);

const cor = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');   // 0: neutro

const menosDias = (data, n) => { const [y, m, d] = data.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10); };

const barra = (pct, cls, rotulo = '') => `<span class="di-ac-trilho"${rotulo ? ` aria-label="${esc(rotulo)}"` : ''}><span class="di-ac-barra ${cls}" style="width:${Math.max(3, Math.min(100, pct))}%"></span></span>`;

function painelAxe(R) {
  if (!R.giras.length) return '<p class="muted di-ac-vazio">Registre a chegada e a saída das giras (a energia) para ver aqui como você sai de cada uma.</p>';
  const linhas = R.axe.porLinha.map((x) => `<div class="di-ac-l"><span class="di-ac-nome">${esc(LINHA_LABEL[x.linha] || x.linha)} <small class="muted">${x.n} ${x.n === 1 ? 'gira' : 'giras'}</small></span>
    ${barra(Math.abs(x.media) / 4 * 100, cor(x.media), `média ${sinal(x.media)}`)}<b class="di-ac-v ${cor(x.media)}">${sinal(x.media)}</b></div>`).join('');
  const ultimas = R.giras.slice(0, 6).map((g) => `<div class="di-ac-gira"><span>${dDM(g.data)}${g.linha && LINHA_LABEL[g.linha] ? ` · ${esc(LINHA_LABEL[g.linha])}` : ''}</span>
    <span class="di-ac-en"><i style="background:${corEnergia(g.antes)}">${g.antes}</i>→<i style="background:${corEnergia(g.depois)}">${g.depois}</i></span><b class="di-ac-v ${cor(g.delta)}">${sinal(g.delta)}</b></div>`).join('');
  const m = R.axe.media;
  return `<p class="di-ac-dest">Em média, você sai das giras <b class="${cor(m)}">${sinal(m)}</b> de energia <small class="muted">(${R.giras.length} ${R.giras.length === 1 ? 'gira' : 'giras'})</small>.</p>
    ${linhas ? `<p class="di-rot">Por linha</p>${linhas}` : ''}<p class="di-rot">Últimas giras</p>${ultimas}`;
}

function painelCuidados(R) {
  return R.cuidados.map((c) => {
    if (!c.ok) {
      const falta = c.nCom < MIN_COMPARAR ? `com ${c.nome.toLowerCase()}: ${c.nCom} de ${MIN_COMPARAR}` : `sem: ${c.nSem} de ${MIN_COMPARAR}`;
      return `<div class="di-ac-cuid"><p class="di-ac-cuid-h"><b>${c.nome}</b> <small class="muted">faltam registros (${falta})</small></p></div>`;
    }
    const dif = Math.round((c.com - c.sem) * 10) / 10;
    return `<div class="di-ac-cuid"><p class="di-ac-cuid-h"><b>${c.nome}</b> <span class="di-ac-v ${cor(dif)}">${sinal(dif)}</span></p>
      <div class="di-ac-l"><span class="di-ac-nome">Com <small class="muted">${c.nCom} dias</small></span>${barra(c.com / 5 * 100, 'en')}<b class="di-ac-v">${num(c.com)}</b></div>
      <div class="di-ac-l"><span class="di-ac-nome">Sem <small class="muted">${c.nSem} dias</small></span>${barra(c.sem / 5 * 100, 'en sem')}<b class="di-ac-v">${num(c.sem)}</b></div></div>`;
  }).join('') + '<p class="muted di-ac-nota">Energia média do dia (manhã e noite, ou chegada e saída), de 1 a 5.</p>';
}

// Ciclo (acompanhamento): situação, avisos de padrão, próximas menstruações e o histórico dos ciclos (como os apps de
// ciclo). Tudo calculado no aparelho com os dias que já vieram; não é diagnóstico.
function painelCicloHist(D) {
  const A = analiseCiclo(D.dias, hoje());
  const sel = `<label class="field di-cic-fator">Situação do ciclo<select data-act="dicicfator">${FATORES_CICLO.map(([k, t]) => `<option value="${k}" ${A.fator === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  if (!A.ciclos.length) return `${sel}<p class="muted di-ac-vazio">Marque <b>Menstruada</b> nos cuidados do dia para ver aqui seus ciclos, a variação e as próximas datas.</p>`;
  const avisos = A.avisos.map((a) => `<p class="di-aviso">🔎 ${esc(a.texto)} Vale conversar com um profissional de saúde.</p>`).join('');
  const nota = A.fator !== 'nenhum' ? `<p class="muted di-ac-nota">Com a situação "${esc(FATORES_CICLO.find(([k]) => k === A.fator)[1])}", os avisos de padrão ficam desligados${A.previsoes.length ? '' : ' e não há previsão'}.</p>` : '';
  const atraso = A.atraso ? `<p class="di-aviso">⏳ A menstruação prevista está ${A.atraso === 1 ? '1 dia' : `${A.atraso} dias`} atrasada (ou não foi registrada).</p>` : '';
  const prev = A.previsoes.length ? `<div class="di-cic-prev"><p class="di-rot">Próximas menstruações <span class="muted">(estimativa)</span></p>
    <div class="di-chips">${A.previsoes.map((p) => `<span class="di-chip di-cic-d">${dDM(p.inicio)}</span>`).join('')}</div></div>` : '';
  const resumo = `<p class="di-cic-res">${A.media ? `Ciclo médio de <b>${A.media} dias</b>` : 'Ainda sem ciclos completos para a média'}${A.mediaMenstruacao ? ` · menstruação de <b>${A.mediaMenstruacao} dias</b>` : ''}${A.variacao !== null ? ` · variação de <b>${A.variacao} dias</b> nos últimos 6 meses` : ''}.</p>`;
  const hist = `<div class="di-cic-hist"><div class="di-cic-l cab"><span>Início</span><span>Ciclo</span><span>Menstruação</span></div>
    ${A.ciclos.slice(0, 6).map((c) => `<div class="di-cic-l${c.duracao !== null && !c.conta ? ' fora' : ''}"><span>${dDM(c.inicio)}</span>
      <span>${c.duracao === null ? '<i class="muted">em andamento</i>' : `${c.duracao} dias${c.conta ? '' : ' <i class="muted">fora da média</i>'}`}</span><span>${c.menstruacao} ${c.menstruacao === 1 ? 'dia' : 'dias'}</span></div>`).join('')}</div>`;
  return `${sel}${nota}${atraso}${avisos}${resumo}${prev}${hist}
    <p class="muted di-ac-nota">Ciclos com menos de 15 ou mais de 45 dias ficam fora da média (pode ter faltado registro).</p>`;
}

function painelEmocoes(R) {
  const E = R.emocoes;
  if (!E.total) return '<p class="muted di-ac-vazio">Marque o que você sente nos registros para ver aqui as emoções mais frequentes.</p>';
  const pLeve = Math.round(E.leve / E.total * 100);
  const maior = E.lista[0].n;
  const aviso = E.seguidos >= 3 ? `<p class="di-aviso">🌧️ ${E.seguidos} dias seguidos em vibração densa. Um banho de manutenção (veja o Orientador no Banho do dia) e um momento de firmeza podem ajudar; se pesar, converse com alguém da Casa.</p>` : '';
  return `${aviso}<div class="di-ac-mix" role="img" aria-label="Vibração leve ${pLeve}%, densa ${100 - pLeve}%"><span class="leve" style="flex:${E.leve}"></span><span class="densa" style="flex:${E.densa}"></span></div>
    <p class="di-ac-mix-t"><span class="leve">☀️ Leve ${pLeve}%</span><span class="densa">🌧️ Densa ${100 - pLeve}%</span></p>
    ${E.lista.slice(0, 6).map((x) => `<div class="di-ac-l"><span class="di-ac-nome">${esc(x.nome.split(' / ')[0])}</span>${barra(x.n / maior * 100, x.grupo)}<b class="di-ac-v">${x.n}</b></div>`).join('')}
    <p class="muted di-ac-nota">Quantos dias cada emoção apareceu (manhã ou noite).</p>`;
}

// 🩸 Seu ciclo: card próprio, sempre aberto, só para quem já registrou algo do ciclo (menstruada, escape ou situação).
export function cardCiclo(D) {
  if (!D.dias.some((x) => x.dados?.ciclo || x.dados?.cicloFator)) return '';
  return `<div class="card di-acomp di-ciclo-card"><h2>🩸 Seu ciclo</h2>${painelCicloHist(D)}
    <p class="muted di-ac-nota">Só você vê. São observações dos seus registros, não um diagnóstico.</p></div>`;
}

export function cardAcompanhamento(D) {
  const cab = `<button type="button" class="grp-h dobra" data-act="diacomp" aria-expanded="${ui.acomp}"><h2>📈 Seu acompanhamento</h2><span class="seta" aria-hidden="true">${ui.acomp ? '▾' : '▸'}</span></button>`;
  if (!ui.acomp) return `<div class="card di-acomp">${cab}<p class="muted di-ac-nota">Como você sai das giras, o efeito dos cuidados e as emoções mais frequentes.</p></div>`;
  const hj = hoje();
  const R = acompanhamento(D.dias, { desde: menosDias(hj, ui.periodo - 1), ate: hj, ehGira, linhaDe: linhaDoDia });
  const per = `<div class="di-chips di-ac-per">${PERIODOS.map(([n, t]) => `<button type="button" class="di-chip" data-act="diperiodo" data-v="${n}" aria-pressed="${ui.periodo === n}">${t}</button>`).join('')}</div>`;
  return `<div class="card di-acomp">${cab}${per}
    <div class="di-ac-sec"><h3>🌡️ Termômetro das giras</h3>${painelAxe(R)}</div>
    <div class="di-ac-sec"><h3>🌿 Cuidados e energia</h3>${painelCuidados(R)}</div>
    <div class="di-ac-sec"><h3>💭 Emoções</h3>${painelEmocoes(R)}</div>
    <p class="muted di-ac-nota">Só você vê. São observações dos seus registros, não um diagnóstico.</p></div>`;
}

export const cliquesAcompanhamento = {
  // Ciclo: Menstruada liga e desliga (desligar tira fluxo e sintomas); fluxo é um só, sintomas vários.
  // Menstruada: desmarcado → marca e abre; marcado e fechado → só abre; marcado e aberto → desmarca.
  diciclo() {
    const c = dadosDe(ui.dia).ciclo;
    const on = !!(c?.menstruada || c?.escape);
    if (on && ui.cuid !== 'ciclo') { ui.cuid = 'ciclo'; avisar(); return; }
    ui.cuid = on ? null : 'ciclo';
    // Desmarcar tira só a menstruação (os sintomas do dia ficam); marcar mantém os sintomas que já estavam.
    salvar((d) => {
      if (on) { const { menstruada, escape, fluxo, ...resto } = d.ciclo || {}; d.ciclo = resto; if (!Object.keys(resto).length) delete d.ciclo; }
      else d.ciclo = { ...(d.ciclo || {}), menstruada: true };
    });
  },
  dicicsint() { ui.cuid = ui.cuid === 'sint' ? null : 'sint'; avisar(); },
  dicicloval(el) {
    const { k, v } = el.dataset;
    salvar((d) => {
      const { menstruada, escape, fluxo: _f, ...extra } = d.ciclo || {};
      // Escape troca o dia para "sangramento fora da menstruação" (tocar de novo volta a menstruada); fluxo volta a menstruada.
      if (k === 'fluxo' && v === 'escape') { d.ciclo = escape ? { menstruada: true, ...extra } : { escape: true, ...extra }; return; }
      if (k === 'fluxo') {
        const fluxo = menstruada && _f === v ? undefined : v;
        d.ciclo = { menstruada: true, ...extra, fluxo };
        return;
      }
      // Sintomas, dor e remédio: não mudam se o dia é de menstruação, escape ou nenhum dos dois.
      d.ciclo = { ...(d.ciclo || {}) };
      if (k === 'dor') { if (d.ciclo.dor === v) delete d.ciclo.dor; else d.ciclo.dor = v; return; }
      if (k === 'remedio') { if (d.ciclo.remedio) delete d.ciclo.remedio; else d.ciclo.remedio = true; return; }
      const L = d.ciclo.sintomas || [];
      d.ciclo.sintomas = L.includes(v) ? L.filter((x) => x !== v) : [...L, v];
      if (!d.ciclo.sintomas.length) delete d.ciclo.sintomas;
    });
  },
  diacomp() { ui.acomp = !ui.acomp; avisar(); },
  diperiodo(el) { ui.periodo = Number(el.dataset.v); avisar(); },
};

export const mudancasAcompanhamento = {
  // Situação do ciclo: gravada no dia de hoje e vale dali em diante.
  dicicfator(t) {
    const d = copia(dadosDe(hoje()));
    d.cicloFator = t.value;
    salvarDiaDiario(hoje(), d);
    toast('Situação do ciclo salva.');
  },
};
