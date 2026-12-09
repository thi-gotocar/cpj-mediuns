// Aba Gira: troca de data (combo das giras, calendário do mês com o que há em cada dia) e mudar a data da gira.

import { tituloGira } from '/shared/regras.js';
import { estado, prefs, salvarPrefs, avisar } from '../estado.js';
import { esc, dLong } from '../util.js';
import { calendarioMes, mesMais } from '../calendario.js';
import { aniversariantesDoDia, rotuloTipo } from '/shared/eventos.js';
import { atualizarJanela } from './giraJanelas.js';

// Calendário do mês (o mesmo do Diário) com as giras e os eventos marcados (os cadastrados na gira e os da agenda do
// Admin root); tocar num dia abre esse dia.
// Embaixo, o que há no dia escolhido, em linhas: o dia, a gira/evento cadastrado e os eventos da agenda e, se houver,
// os aniversariantes (🎈 no dia do calendário, pelo dia/mês do Perfil). Para todos, em qualquer estado.
// O mês mostrado segue o dia aberto até a pessoa trocar de mês nas setas do calendário.
const cal = { mes: '', ref: '' };

const mesDoCalendario = () => (cal.ref === prefs.data && cal.mes) || prefs.data.slice(0, 7);

function descricaoDoDia(g) {
  const itens = [];
  if (estado.giras[g.data]) itens.push(esc(tituloGira(g)));
  for (const e of (estado.eventos || []).filter((x) => x.data === g.data)) {
    if (!itens.includes(esc(e.nome))) itens.push(`${esc(e.nome)} <span class="muted">(${esc(rotuloTipo(e))})</span>`);
  }
  const dia = esc(dLong(g.data).replace(/^./, (c) => c.toUpperCase()));
  const niver = aniversariantesDoDia(estado.pessoas, g.data);
  return `<div class="gira-cal-desc"><p class="di-lua"><span aria-hidden="true">📅</span> <b>${dia}</b></p>
    <p class="di-lua">${itens.length ? itens.join(' · ') : '<span class="muted">Nenhuma gira ou evento</span>'}</p>
    ${niver.length ? `<p class="di-lua"><span aria-hidden="true">🎈</span> Aniversário: ${niver.map((p) => esc(p.nome)).join(', ')}</p>` : ''}</div>`;
}

// Até dois pontos por dia: dourado se há gira (cadastrada ou na agenda) e azul se há evento; 🎈 se alguém faz aniversário.
export function marcasDosDias() {
  const porDia = {};
  for (const e of estado.eventos || []) (porDia[e.data] ||= []).push(e);
  const niver = new Set((estado.pessoas || []).filter((p) => !p.saida && p.aniversario).map((p) => p.aniversario));
  return (data) => {
    const x = estado.giras[data];
    const ag = porDia[data] || [];
    const gira = (x && !x.evento) || ag.some((e) => e.tipo === 'gira');
    const evento = !!x?.evento || ag.some((e) => e.tipo !== 'gira');
    return `${gira ? '<i class="di-p di-p-gira"></i>' : ''}${evento ? '<i class="di-p di-p-evento"></i>' : ''}${niver.has(data.slice(5)) ? '<i class="di-niver" aria-hidden="true">🎈</i>' : ''}`;
  };
}

export function seletorData(g) {
  const marcas = marcasDosDias();
  return `<div class="gira-cal">
    ${calendarioMes({ mes: mesDoCalendario(), sel: g.data, acaoDia: 'giradia', acaoMes: 'girames', marcas })}
    <div class="di-leg muted"><span><i class="di-p di-p-gira"></i> gira</span><span><i class="di-p di-p-evento"></i> evento</span><span><i class="di-niver" aria-hidden="true">🎈</i> aniversário</span></div>
    ${descricaoDoDia(g)}
  </div>`;
}

export const cliquesData = {
  giradia(el) { prefs.data = el.dataset.d; salvarPrefs(); avisar(); },
  girames(el) { cal.mes = mesMais(mesDoCalendario(), Number(el.dataset.v)); cal.ref = prefs.data; avisar(); },
  // Tocar na data da gira: pergunta se quer alterar; "Sim" abre o calendário; escolher a data salva.
  mudardata() { estado.mudaData = 'pergunta'; atualizarJanela(); },
  mdsim() {
    estado.mudaData = 'calendario';
    atualizarJanela();
    const inp = document.getElementById('md-data');
    try { inp?.showPicker(); } catch { inp?.focus(); }
  },
  mdcancel() { estado.mudaData = null; atualizarJanela(); },
};

export const mudancasData = {
  data(t) { if (t.value) { prefs.data = t.value; salvarPrefs(); avisar(); } },
};
