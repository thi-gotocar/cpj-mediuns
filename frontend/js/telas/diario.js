// Aba Diário: o registro pessoal de cada dia (regras em shared/diario.js; servidor em api/_lib/diario.js). Uma tela só para
// o diário e a saúde (peças em saude.js), com um dia aberto que vale para tudo:
//   Hoje (a faixa da semana ou o mês, a lua e o Dia de gira) → Hora do remédio → o Registro em passos, um aberto por vez →
//   Cuidados e saúde (oito blocos de toque; os detalhes abrem embaixo) → remédios e linha do tempo do dia → Mensagens do dia
//   (carta, recado e pílula) → o bloco do root. Para quem mede glicemia, Cuidados e saúde vem antes do Registro.
// Meus remédios, Histórico (com o Seu acompanhamento) e Ciclo abrem no lugar do dia (ui.sec).
// O dia muda conforme a agenda (ou o interruptor "Dia de gira"): na gira, Chegada, Saída, Orientações do guia e Banho; no dia
// comum, Manhã e Fim do dia, com o banho (e o Orientador, que sugere um quando o estado é pesado) em Cuidados e saúde.
// Cada check-in tem a escala de rostos (1 a 5), a energia (barra de 1 a 5, do vermelho ao verde) e, opcionais e
// recolhidas num botão, as emoções em dois grupos (leve e densa; até 3).
// Toques salvam na hora; os textos salvam ao sair do campo. O root liga "Visível para todos"; desligado, só ele vê.

import { estado, avisar, carregarDiario, salvarDiaDiario, publicarDiario, orientadorDiario } from '../estado.js';
import { esc, toast, hoje, dLong, dDM, pd, quadroPrivado } from '../util.js';
import { LINHA_LABEL } from '/shared/regras.js';
import { MAX_TOMADOS, medicacaoEm, dosesParaLembrar, EMOCOES, GRUPOS_EMOCOES, HUMOR, MAX_EMOCOES, GRUPOS_SENSACOES, SONO, LINHAS_DIARIO, TEMPERATURAS, AVISO_QUENTE, ERVAS_SUGESTOES, MAX_CONSELHO, MAX_REFLEXAO, ORIXAS_BANHO, ERVAS_APOSTILA, MAX_ERVAS_BANHO, litros, temperaturaDaErva, sugestaoOrientador, faseDaLua, deltaAxe, resumoCiclo, analiseCiclo, banhosParaTomar, DIAS_BANHO_PENDENTE, LIMITE_HIPO } from '/shared/diario.js';
import { BANHO_ORIXA } from '/shared/banhos.js';
import { calendarioMes, mesMais } from '../calendario.js';
import { ui, copia, dadosDe, giraDaAgenda, amaciNaAgenda, agendaTemGira, ehGira, completo, linhaDoDia, salvar, corEnergia, maisDias, faixaSemana } from './diarioComum.js';
import { veCarta, resumoCarta, corpoCarta, cliquesCarta, mudancasCarta } from './diarioCarta.js';
import { veSino, resumoSino, corpoSino, cliquesSino, mudancasSino } from './diarioSino.js';
import { num, cicloDoDia, cardCiclo, cardAcompanhamento, cliquesAcompanhamento, mudancasAcompanhamento } from './diarioAcompanhamento.js';
import * as saude from './saude.js';

let reconhecimento = null;
const agora = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
// Troca o dia aberto (nunca depois de hoje): fecha o que estava aberto no anterior.
function irPara(data) { if (reconhecimento) reconhecimento.stop(); saude.fechar(); ui.dia = data > hoje() ? hoje() : data; ui.mes = ui.dia.slice(0, 7); ui.cuid = null; }
export function limpar() { irPara(hoje()); saude.limpar(); ui.sec = null; ui.msg = null; ui.mesAberto = false; ui.passo = {}; ui.emoEd.clear(); ui.txtAberto.clear(); }

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
// Olhinho dos sentimentos: esconde as descrições (o que é cada emoção e o subtítulo dos grupos); fica no aparelho.
const PREF_DESC = 'sm-diario-desc';
let descOcultaMem = false;
const descOculta = () => { try { const v = localStorage.getItem(PREF_DESC); return v === null ? descOcultaMem : v === '1'; } catch { return descOcultaMem; } };
const OLHO = (fechado) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>${fechado ? '<path d="M4 4l16 16"/>' : ''}</svg>`;

// ---------- peças ----------
function chips(campo, lista, valor) {
  return `<div class="di-chips">${lista.map(([k, t]) => `<button type="button" class="di-chip" data-act="dichip" data-campo="${campo}" data-v="${k}" aria-pressed="${valor === k}">${t}</button>`).join('')}</div>`;
}
// Escala de rostos: como a pessoa se sente, de 1 (muito mal) a 5 (muito bem).
function rostos(campo, valor) {
  return `<div class="di-rostos" role="group" aria-label="Como você se sente, de 1 a 5">${HUMOR.map(([n, ico, t]) => `<button type="button" class="di-rosto" data-act="dienergia" data-campo="${campo}" data-v="${n}" aria-pressed="${valor === n}" aria-label="${t}">
    <span class="di-rosto-i" aria-hidden="true">${ico}</span><span class="di-rosto-t">${t}</span></button>`).join('')}</div>`;
}
// Emoções em dois grupos; marcadas até MAX_EMOCOES; embaixo, o que é cada uma das marcadas.
function emocoes(campo, marcadas = []) {
  const chave = ui.dia + '|' + campo;
  const oculta = descOculta();
  const olho = `<button type="button" class="btn link small di-olho" data-act="diolho" aria-pressed="${oculta}" aria-label="${oculta ? 'Mostrar as descrições' : 'Ocultar as descrições'}" title="${oculta ? 'Mostrar as descrições' : 'Ocultar as descrições'}">${OLHO(oculta)}</button>`;
  if (marcadas.length && !ui.emoEd.has(chave)) {
    const sel = EMOCOES.filter(([k]) => marcadas.includes(k));
    return `<div class="di-emo-rec">${sel.map(([, t]) => `<span class="di-chip" aria-pressed="true">${t}</span>`).join('')}<button type="button" class="btn link small" data-act="diemotrocar" data-campo="${campo}">Trocar</button>${olho}</div>
      ${oculta ? '' : `<ul class="di-emo-sel">${sel.map(([, t, x]) => `<li><b>${t}</b> · ${x}</li>`).join('')}</ul>`}`;
  }
  const pronto = marcadas.length || ui.emoEd.has(chave) ? `<button type="button" class="btn small di-emo-pronto" data-act="diemopronto" data-campo="${campo}">Pronto</button>` : '';
  const grupos = GRUPOS_EMOCOES.map((g, i) => `<div class="di-grupo di-grupo-${g.k}"><p class="di-grupo-h"><b>${g.k === 'leve' ? '☀️' : '🌧️'} ${g.titulo}${i === 0 ? olho : ''}</b>${oculta ? '' : `<span>${g.sub}</span>`}</p>
    <div class="di-chips">${g.itens.map(([k, t]) => {
      const on = marcadas.includes(k);
      return `<button type="button" class="di-chip" data-act="diemo" data-campo="${campo}" data-v="${k}" aria-pressed="${on}" ${!on && marcadas.length >= MAX_EMOCOES ? 'aria-disabled="true"' : ''}>${on ? '✓ ' : ''}${t}</button>`;
    }).join('')}</div></div>`).join('');
  const sel = EMOCOES.filter(([k]) => marcadas.includes(k));
  return `${grupos}${sel.length && !oculta ? `<ul class="di-emo-sel">${sel.map(([, t, x]) => `<li><b>${t}</b> · ${x}</li>`).join('')}</ul>` : ''}${pronto}`;
}
// Sentimentos: opcionais. Sem nenhum escolhido, ficam recolhidos num botão (o check-in fica em rosto e energia).
function sentimentos(campo, marcadas = []) {
  if (!marcadas.length && !ui.emoEd.has(ui.dia + '|' + campo)) {
    return `<button type="button" class="btn small di-mais" data-act="diemotrocar" data-campo="${campo}">＋ O que você sente? <span class="muted">(opcional)</span></button>`;
  }
  return `<p class="di-rot">O que você sente? <span class="muted">(até ${MAX_EMOCOES})</span></p>${emocoes(campo, marcadas)}`;
}
// Energia: barra de 1 (vermelho) a 5 (verde). Sem marcação, o pino fica apagado no meio até a pessoa tocar.
const NIVEL_ENERGIA = ['', 'Muito baixa', 'Baixa', 'Média', 'Boa', 'Alta'];
const textoEnergia = (n) => (n ? `${n} · ${NIVEL_ENERGIA[n]}` : 'Toque ou arraste para marcar');
function energia(campo, valor) {
  return `<div class="di-slide${valor ? '' : ' vazio'}" style="--cor:${valor ? corEnergia(valor) : 'var(--line)'}">
    <div class="di-slide-h"><output>${textoEnergia(valor)}</output>${valor ? `<button type="button" class="btn link small" data-act="dienlimpar" data-campo="${campo}">Limpar</button>` : ''}</div>
    <input type="range" min="1" max="5" step="1" value="${valor || 3}" data-act="dienslide" data-campo="${campo}" aria-label="Energia de 1 a 5" aria-valuetext="${textoEnergia(valor)}">
    <div class="di-en-leg muted"><span>baixa</span><span>alta</span></div></div>`;
}
// fixo: o campo mostra até 4 linhas e rola o resto (o conselho do guia pode ter umas 20 linhas).
// recolher: vazio, o campo fica num botão até a pessoa tocar.
function campoTexto(campo, rotulo, valor, max, voz, fixo = false, recolher = false) {
  const v = ui.rasc[ui.dia]?.[campo] ?? valor ?? '';
  if (recolher && !v && ui.ouvindo !== campo && !ui.txtAberto.has(ui.dia + '|' + campo)) {
    return `<button type="button" class="btn small di-mais" data-act="ditxtabrir" data-campo="${campo}">＋ ${rotulo}</button>`;
  }
  const mic = voz && SR ? `<button type="button" class="btn small di-mic${ui.ouvindo === campo ? ' ouvindo' : ''}" data-act="divoz" data-campo="${campo}">${ui.ouvindo === campo ? '⏹ Parar' : '🎤 Falar'}</button>` : '';
  const linhas = fixo ? 4 : Math.min(8, Math.max(3, v.split('\n').length + 1));
  return `<label class="field di-txt${fixo ? ' di-txt-fixo' : ''}"><span class="di-txt-h">${rotulo}${mic}</span>
    <textarea id="di-${campo}" rows="${linhas}" maxlength="${max}" data-diario="${campo}" data-act="ditexto">${esc(v)}</textarea></label>`;
}
const ORIGEM = { guia: 'recomendado pelo guia', orientador: 'sugerido pelo Orientador', proprio: 'anotado por você' };

// ---------- cuidados do dia ----------
const ICONE_CUIDADO = {
  preceito: '<path d="M12 3c2 3 3 4.5 3 6.5a3 3 0 0 1-6 0C9 7.5 10 6 12 3z"/><path d="M9 14h6v7H9z"/>',
  atividade: '<circle cx="14" cy="4.5" r="1.8"/><path d="M7 21l3-6 3 2v4"/><path d="M9 11l3-3 3 3 3 1"/><path d="M10 15l2-7"/>',
  agua: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  banho: '<path d="M5 19c8 0 13-5 14-14-9 1-14 6-14 14z"/><path d="M5 19l7-7"/>',
  glicemia: '<rect x="6.5" y="3" width="11" height="18" rx="2.5"/><path d="M9.5 6.5h5v4h-5z"/><path d="M12 14v3.5M10.25 15.75h3.5"/>',
  pressao: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/><path d="M5.5 12.5H9l1.5-2.5 2.5 4.5 1.5-2h4"/>',
  tomei: '<rect x="2.8" y="8" width="18.4" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="M9.2 9.2l5.6 5.6"/>',
  comi: '<path d="M7 3v18M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3"/><path d="M17 21v-7M17 14c-2 0-3-2-3-5s1.3-6 3-6v11z"/>',
};

function cuidados(d, gira) {
  const H = d.habitos || {};
  const S = Object.fromEntries(saude.anotar.blocos().map(([k, ...x]) => [k, x]));
  const bloco = (k, t, act, feito, extra, aberto) => `<button type="button" class="di-cuid di-cuid-${k}${aberto ? ' aberto' : ''}" data-act="${act}" data-k="${k}" data-v="${k}" aria-pressed="${feito}"${aberto === undefined ? '' : ` aria-expanded="${aberto}"`}>
      <span class="di-cuid-i"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONE_CUIDADO[k]}</svg></span>
      <span class="di-cuid-t">${t}</span><small>${esc(extra)}</small></button>`;
  const habito = (k, t) => bloco(k, t, 'dihabt', !!H[k], !H[k] ? 'tocar' : k === 'agua' && H.litros ? `${num(H.litros)} L` : 'feito');
  const medida = (k) => bloco(k, S[k][0], 'sdabrir', !!S[k][1], S[k][1] || 'anotar', S[k][2]);
  let h = `<div class="card di-cs"><h3>🌿 Cuidados e saúde</h3>
    <div class="di-cuids">${habito('agua', 'Água')}${habito('atividade', 'Atividade')}${habito('preceito', 'Preceito')}${habito('banho', 'Banho')}${['glicemia', 'pressao', 'tomei', 'comi'].map(medida).join('')}</div>`;
  // Embaixo dos blocos, só os detalhes do último tocado: o formulário de saúde, os litros da Água ou o Banho.
  const form = saude.anotar.formulario();
  if (form) h += `<div class="sd-form">${form}</div>`;
  h += saude.anotar.avisos();   // pressão muito alta e hipoglicemia: logo embaixo do que se acabou de anotar
  if (ui.cuid === 'agua' && H.agua) {
    h += `<label class="field di-hab-sub">Quantos litros?<input type="text" inputmode="decimal" maxlength="5" data-act="dilitros" placeholder="Ex.: 1,5" value="${H.litros ? num(H.litros) : ''}"></label>`;
  }
  if (ui.cuid === 'banho' && H.banho) {
    h += `<div class="di-hab-sub"><label class="field">Banho de orixá<select data-act="dihaborixa"><option value="">—</option>
      ${ORIXAS_BANHO.map((o) => `<option value="${esc(o)}" ${o === H.orixa ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    if (H.orixa) {
      h += `<p class="muted di-hab-ervas">Ervas de ${esc(H.orixa)}: ${esc(BANHO_ORIXA[H.orixa].ervas.join(', '))}</p>`;
    } else {
      const E = H.ervas || [];
      h += `<p class="di-rot">ou as ervas <span class="muted">(até ${MAX_ERVAS_BANHO})</span></p>`;
      if (E.length) h += `<div class="di-ervas">${E.map((e, i) => `<span class="di-erva">${esc(e)}<button type="button" data-act="dirmhaberva" data-i="${i}" aria-label="Tirar ${esc(e)}">×</button></span>`).join('')}</div>`;
      if (E.length < MAX_ERVAS_BANHO) {
        h += `<select data-act="dihaberva" aria-label="Escolher erva"><option value="">＋ Escolher erva…</option>
          ${ERVAS_APOSTILA.filter((e) => !E.includes(e)).map((e) => `<option value="${esc(e)}">${esc(e)}</option>`).join('')}</select>`;
      }
    }
    h += '</div>';
  }
  if (!gira) h += banhoDoDiaComum(d);
  h += banhosPendentes(estado.diario);
  const R = resumoCiclo(estado.diario.dias, hoje());
  const nRem = medicacaoEm(estado.diario.dias, hoje()).length;
  const parte = (k, ico, t, sub) => `<button type="button" class="btn di-parte" data-act="sdsec" data-v="${k}"><span aria-hidden="true">${ico}</span><b>${t}</b><small>${sub}</small></button>`;
  return `${h}<div class="di-partes">${parte('remedios', '💊', 'Meus remédios', nRem ? `${nRem} na lista` : 'cadastrar')}${parte('historico', '📈', 'Histórico', 'seus números')}${parte('ciclo', '🩸', 'Ciclo', R.diaAtual && dadosDe(hoje()).ciclo?.menstruada ? `dia ${R.diaAtual}` : R.proximo ? `previsto ${dDM(R.proximo)}` : 'menstruação')}</div></div>`;
}

// Dia comum: a sugestão do Orientador e o banho que a pessoa quer tomar (na gira, ele é o passo Banho do Registro).
function banhoDoDiaComum(d) {
  const B = d.banho || { ervas: [] };
  const aberto = ui.cuid === 'plano';
  // Ainda por tomar, ele já está em Banhos para tomar, logo abaixo: aqui fica só o atalho para mudar.
  const resumo = banhosParaTomar(estado.diario.dias, hoje()).some((x) => x.data === ui.dia) ? 'Mudar o banho anotado' : B.ervas.length ? `Banho anotado: ${esc(B.ervas.join(', '))}${B.feito ? ' · tomado' : B.pulado ? ' · não vou tomar' : ''}` : 'Anotar banho para tomar';
  return `${orientador(d)}<button type="button" class="btn link small di-mais di-plano" data-act="diplano" aria-expanded="${aberto}">${B.ervas.length ? '🌿' : '＋'} ${resumo} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></button>
    ${aberto ? `<div class="di-hab-sub">${banho(d)}</div>` : ''}`;
}
// Os banhos dos últimos dias ainda não tomados; Tomei ou Não vou tomar tiram da lista.
function banhosPendentes(D) {
  const B = banhosParaTomar(D.dias, hoje());
  return B.length ? `<div class="di-pend"><p class="eyebrow">🌿 Banhos para tomar · ${B.length} <span class="muted">(últimos ${DIAS_BANHO_PENDENTE} dias)</span></p>
    <div class="di-pend-l" data-rolar="4">${B.map((x) => `<div class="di-pend-i"><div><b>${esc(x.dados.banho.ervas.join(', '))}</b>
      <span class="muted">${dDM(x.data)} · ${ORIGEM[x.dados.banho.origem] || ORIGEM.guia}</span></div>
      <span class="di-pend-bt"><button class="btn small" data-act="ditomei" data-d="${x.data}">Tomei</button>
        <button class="btn small link" data-act="dipular" data-d="${x.data}">Não vou tomar</button></span></div>`).join('')}</div></div>` : '';
}

// Marcas do calendário (faixa da semana e mês): gira, manhã e noite, banho, atividade física, amaci e ciclo e medição (glicemia ou pressão).
function marcasDosDias(D) {
  const porData = Object.fromEntries(D.dias.map((x) => [x.data, x.dados]));
  // Dias previstos da próxima menstruação (só os de amanhã em diante; é estimativa).
  const hj = hoje();
  const prev = new Set(analiseCiclo(D.dias, hj).previsoes.flatMap((p) => { const L = []; for (let d = p.inicio; d <= p.fim; d = maisDias(d, 1)) if (d > hj) L.push(d); return L; }));
  const marcas = (data) => {
    const x = porData[data];
    const M = [];
    if (x && ehGira(data, x)) M.push('<i class="di-p di-p-gira"></i>');
    else if (x && completo(x.antes) && completo(x.depois)) M.push('<i class="di-p di-p-dia"></i>');
    if (x?.banho?.feito || x?.habitos?.banho) M.push('<i class="di-folha">🌿</i>');
    if (x?.habitos?.atividade) M.push('<i class="di-folha">🏋️</i>');
    if (amaciNaAgenda(data)) M.push('<i class="di-folha">🕊️</i>');
    if (x?.ciclo?.menstruada) M.push('<i class="di-p di-p-ciclo"></i>');
    else if (x?.ciclo?.escape) M.push('<i class="di-p di-p-escape"></i>');
    else if (prev.has(data)) M.push('<i class="di-p di-p-prev"></i>');
    if (x?.glicemia?.length || x?.pressao?.length) M.push(`<i class="di-p ${(x.glicemia || []).some((g) => g.v < LIMITE_HIPO) ? 'di-p-hipo' : 'di-p-glic'}"></i>`);
    return M.join('');
  };
  return { porData, marcas };
}

// O dia escolhido: a faixa da semana (‹ ›, até hoje) ou, com Mês, o calendário inteiro com a legenda.
function seletorDia(D) {
  const { porData, marcas } = marcasDosDias(D);
  const hj = hoje();
  if (ui.mesAberto) {
    return `<div class="di-cal">${calendarioMes({ mes: ui.mes, sel: ui.dia, acaoDia: 'didia', acaoMes: 'dimes', ate: hj, marcas, classe: (data) => (!porData[data] && agendaTemGira(data) ? 'agenda' : '') })}
      <div class="di-leg muted"><span><i class="di-p di-p-gira"></i> gira</span><span><i class="di-p di-p-dia"></i> manhã e noite</span><span>🌿 banho tomado</span><span>🏋️ atividade física</span><span>🕊️ amaci</span><span><i class="di-p di-p-ciclo"></i> ciclo</span><span><i class="di-p di-p-escape"></i> escape</span><span><i class="di-p di-p-prev"></i> previsto</span><span><i class="di-p di-p-glic"></i> medição</span><span><i class="di-p di-p-hipo"></i> glicemia abaixo de ${LIMITE_HIPO}</span></div></div>`;
  }
  return faixaSemana(ui.dia, { marcas, classe: (d) => (!porData[d] && agendaTemGira(d) ? 'agenda' : '') });
}

const botaoMes = () => `<button type="button" class="btn small" data-act="dimesabrir" aria-expanded="${ui.mesAberto}">${ui.mesAberto ? 'Semana' : 'Mês'}</button>`;

function cabecalho(D, d, gira) {
  const auto = agendaTemGira(ui.dia);
  const nome = String(estado.me?.nome || '').split(' ')[0];
  const ehHoje = ui.dia === hoje();
  const [, nomeLua, iconeLua, textoLua] = faseDaLua(ui.dia);
  return `<div class="card di-cab"><p class="di-ola">${ehHoje ? `Olá${nome ? ', ' + esc(nome) : ''} 🤍` : 'Seu registro de'}</p>
    <h2>${ehHoje ? 'Hoje' : dLong(ui.dia)}</h2>
    <p class="muted di-data">${ehHoje ? `${dLong(ui.dia)} · ` : ''}<span title="${esc(textoLua)}"><span aria-hidden="true">${iconeLua}</span> ${nomeLua}</span></p>
    ${seletorDia(D)}
    <p class="di-priv"><span aria-hidden="true">🔒</span> <span><b>Só você vê.</b> Nem a administração lê.${estado.diario?.disputas?.some((x) => x.participo) ? ' A exceção é o que você mostra nas competições dos Treinos em que entrou: o seu número e as fotos que mandar.' : ''}</span></p>
    <div class="di-cab-l"><label class="of-sw"><input type="checkbox" role="switch" data-act="digira" ${gira ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>${ehHoje ? 'Hoje é dia de gira' : 'Dia de gira'}</b>
      <span class="muted">${auto ? (amaciNaAgenda(ui.dia) && !giraDaAgenda(ui.dia) ? '(amaci na agenda)' : '(pela agenda)') : ''}</span></label>
      ${botaoMes()}</div>
    <p class="muted di-lua-t">${esc(textoLua)}</p></div>`;
}

function cardRoot(D) {
  if (!D.root) return '';
  return `<div class="card adm ervas-pub"><label class="of-sw"><input type="checkbox" role="switch" data-act="dipub" ${D.publicada ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível para todos</b></label>
    <p class="muted" style="margin:0;font-size:.85rem">${D.publicada ? 'A corrente e os alunos veem a aba (cada um, só o próprio diário).' : 'Desligado: só o root vê esta aba.'}</p>
    <label class="of-sw"><input type="checkbox" role="switch" data-act="diori" ${D.orientador !== false ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Orientador visível para todos</b></label>
    <p class="muted" style="margin:0;font-size:.85rem">${D.orientador !== false ? 'Sugere um banho quando o estado do dia é pesado.' : 'Desligado: só o root vê a sugestão de banho.'}</p></div>`;
}

// Mensagens do dia (só em hoje): Carta do dia, Recado sincero e Pílula de sabedoria, uma linha cada; tocar abre uma por vez.
// A Pílula é um conselho do guia de um dia anterior e troca a cada dia.
function pilula(D) {
  const hj = hoje(), L = D.dias.filter((x) => x.dados.conselho && x.data < hj);
  if (!L.length) return null;
  const n = Math.floor(pd(hoje()).getTime() / 864e5);
  const c = L[((n % L.length) + L.length) % L.length];
  const quem = c.dados.linha && LINHA_LABEL[c.dados.linha] ? `seu ${LINHA_LABEL[c.dados.linha]}` : 'seu guia';
  const t = c.dados.conselho.length > 280 ? c.dados.conselho.slice(0, 280).trimEnd() + '…' : c.dados.conselho;
  return { resumo: `De ${quem}, em ${dDM(c.data)}`, corpo: () => `<div class="di-pilula"><p class="di-pilula-t">Em ${dDM(c.data)}, ${esc(quem)} aconselhou: <q>${esc(t)}</q></p></div>` };
}
function mensagens(D) {
  if (ui.dia !== hoje()) return '';
  const P = pilula(D);
  const L = [veCarta(D) && ['carta', '🃏', 'Carta do dia', resumoCarta(), () => corpoCarta(D)],
    veSino(D) && ['sino', '🔔', 'Recado sincero', resumoSino(), () => corpoSino(D)],
    P && ['pilula', '✨', 'Pílula de sabedoria', P.resumo, P.corpo]].filter(Boolean);
  if (!L.length) return '';
  return `<div class="card di-reg di-msgs"><h3>💌 Mensagens do dia</h3>${L.map(([k, ico, t, r, corpo]) => {
    const on = ui.msg === k;
    return `<div class="di-passo"><button type="button" class="di-passo-h" data-act="dimsg" data-v="${k}" aria-expanded="${on}"><span class="di-msg-i" aria-hidden="true">${ico}</span>
      <span class="di-passo-t"><b>${t}</b><small>${esc(r)}</small></span><span class="seta" aria-hidden="true">${on ? '▾' : '▸'}</span></button>${on ? `<div class="di-passo-c">${corpo()}</div>` : ''}</div>`;
  }).join('')}</div>`;
}

function termometro(d, gira) {
  const delta = deltaAxe(d);
  if (delta === null) return '';
  const face = (n) => HUMOR.find(([x]) => x === n)?.[1];
  const humor = face(d.antes.humor) && face(d.depois.humor) ? `<p class="di-termo-rostos" aria-label="Como se sentiu"><span>${face(d.antes.humor)}</span><span class="muted">→</span><span>${face(d.depois.humor)}</span></p>` : '';
  const a = d.antes.energia, b = d.depois.energia;
  const msg = delta > 0 ? (gira ? 'Você saiu da gira mais forte do que chegou.' : 'Você termina o dia com mais energia.')
    : delta < 0 ? (gira ? 'Você saiu com menos energia: descanse e cuide-se.' : 'O dia pesou: um banho de manutenção ajuda.')
    : 'Energia estável.';
  return `<div class="di-termo"><p class="eyebrow">🌡️ Termômetro de Axé</p>${humor}
    <div class="di-termo-b" style="background:linear-gradient(90deg, ${corEnergia(a)}, ${corEnergia(b)})">
      <span>${gira ? 'Chegada' : 'Manhã'} ${a}</span><span>${gira ? 'Saída' : 'Noite'} ${b}</span></div>
    <p class="di-termo-t"><b>Delta de Axé ${delta > 0 ? '+' : ''}${delta}</b> · ${msg}</p></div>`;
}

// O Orientador (dia comum): a sugestão de banho de manutenção, até a pessoa anotar.
function orientador(d) {
  const D = estado.diario;
  const sug = (D.orientador !== false || D.root) && sugestaoOrientador(d);
  if (!sug || (d.banho?.ervas || []).some((e) => e.toLowerCase() === sug.nome.toLowerCase())) return '';
  return `<div class="di-ori"><p class="eyebrow">🧭 Orientador</p>
      <p>Você registrou <b>${esc(EMOCOES.find(([k]) => k === sug.emo)[1])}</b>. Sugestão de banho de manutenção: <b>${sug.nome}</b>.</p>
      <p class="muted">${sug.fundamento}</p>
      <button class="btn small" data-act="disugestao">Quero esse banho</button></div>`;
}

// As ervas do banho, com a temperatura, e Banho tomado.
function banho(d) {
  const B = d.banho || { ervas: [] };
  const temps = B.ervas.map(temperaturaDaErva);
  const lista = B.ervas.map((e, i) => {
    const t = temps[i];
    return `<span class="di-erva di-t-${t || 'x'}">${esc(e)}${t ? ` <small>${TEMPERATURAS[t][0]}</small>` : ''}<button type="button" data-act="dirmerva" data-i="${i}" aria-label="Tirar ${esc(e)}">×</button></span>`;
  }).join('');
  const quente = temps.includes('quente') ? `<p class="di-aviso">⚠️ ${AVISO_QUENTE}</p>` : '';
  return `<div class="di-banho">
    ${lista ? `<div class="di-ervas">${lista}</div>` : '<p class="muted" style="margin:0">Nenhuma erva anotada.</p>'}${quente}
    <form id="f-di-erva" class="di-add"><input type="text" id="di-erva" list="di-ervas-lista" placeholder="Erva (ex.: alecrim)" maxlength="60" autocomplete="off">
      <button class="btn small">Adicionar</button></form>
    <datalist id="di-ervas-lista">${ERVAS_SUGESTOES.map((e) => `<option value="${esc(e)}">`).join('')}</datalist>
    ${B.ervas.length ? `<label class="of-sw"><input type="checkbox" role="switch" data-act="difeito" ${B.feito ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Banho tomado</b></label>` : ''}</div>`;
}

// Resumo de um check-in fechado: o rosto, os sentimentos e a energia.
function resumoCheck(b, vazio) {
  if (!completo(b)) return vazio;
  const h = HUMOR.find(([n]) => n === b.humor);
  const emo = EMOCOES.filter(([k]) => (b.emo || []).includes(k)).map(([, t]) => t.split(' / ')[0]);
  return [h ? `${h[1]} ${h[2]}` : '', emo.join(', '), b.energia ? `energia ${b.energia}` : ''].filter(Boolean).join(' · ');
}
function passo(n, num, titulo, resumo, feito, aberto, corpo) {
  return `<div class="di-passo${aberto ? ' aberto' : ''}"><button type="button" class="di-passo-h" data-act="dipasso" data-n="${n}" aria-expanded="${aberto}">
    <span class="di-num${feito ? ' ok' : ''}" aria-hidden="true">${feito ? '✓' : num}</span>
    <span class="di-passo-t"><b>${titulo}</b><small>${esc(resumo)}</small></span><span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></button>
    ${aberto ? `<div class="di-passo-c">${corpo}</div>` : ''}</div>`;
}

function dia(d, gira) {
  const linha = gira ? linhaDoDia(ui.dia, d) : '';
  const A = d.antes || {}, P = d.depois || {};
  const B = d.banho || { ervas: [] };
  const c1 = `<p class="di-rot">${gira ? 'Como você está chegando?' : 'Como você acordou?'}</p>${rostos('antes.humor', A.humor)}
    <p class="di-rot">Energia ${gira ? 'física e espiritual' : 'da manhã'}</p>${energia('antes.energia', A.energia)}
    ${gira ? '' : `<p class="di-rot">Sono e sonhos</p>${chips('antes.sono', SONO, A.sono)}`}
    ${sentimentos('antes.emo', A.emo)}`;
  const c2 = `<p class="di-rot">${gira ? 'Como você está saindo?' : 'Como você está encerrando o dia?'}</p>${rostos('depois.humor', P.humor)}
    <p class="di-rot">Energia ${gira ? 'depois do trabalho' : 'da noite'}</p>${energia('depois.energia', P.energia)}
    ${gira ? `<p class="di-rot">Sensação</p>${GRUPOS_SENSACOES.map((g) => `<div class="di-sens"><span class="muted">${g.titulo}</span>${chips('depois.sensacao', g.itens, P.sensacao)}</div>`).join('')}` : ''}
    ${sentimentos('depois.emo', P.emo)}
    ${gira ? '' : campoTexto('reflexao', 'Reflexão, gratidão ou sincronicidades (opcional)', d.reflexao, MAX_REFLEXAO, true, false, true)}
    ${termometro(d, gira)}`;
  const c3 = `<label class="field">Linha / falange<select data-act="dilinha"><option value="">—</option>${LINHAS_DIARIO.map(([k, t]) => `<option value="${k}" ${k === linha ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      ${campoTexto('conselho', 'Conselho do guia', d.conselho, MAX_CONSELHO, true, true)}`;
  const rBanho = B.ervas.length ? `${B.ervas.join(', ')}${B.feito ? ' · tomado' : B.pulado ? ' · não vou tomar' : ''}` : 'Nenhuma erva anotada';
  const lista = [[1, gira ? 'Antes · Chegada' : 'Manhã', resumoCheck(A, gira ? 'Emoção e energia' : 'Emoção, energia e sono'), completo(A), c1],
    [2, gira ? 'Depois · Saída' : 'Fim do dia', resumoCheck(P, gira ? 'Emoção, energia, sensação e Termômetro de Axé' : 'Emoção e energia'), completo(P), c2]];
  if (gira) lista.push([3, 'Orientações do guia', d.conselho ? `${linha && LINHA_LABEL[linha] ? LINHA_LABEL[linha] + ' · ' : ''}conselho anotado` : (linha && LINHA_LABEL[linha]) || 'Linha e conselho do guia', !!d.conselho, c3]);
  if (gira) lista.push([4, 'Banho recomendado pelo guia', rBanho, !!B.feito, banho(d)]);
  // Passo aberto: o que a pessoa escolheu ou, sem escolha, o primeiro que falta.
  if (!(ui.dia in ui.passo)) ui.passo[ui.dia] = (lista.find(([, , , ok]) => !ok) || lista.at(-1))[0];
  const aberto = ui.passo[ui.dia];
  return `<div class="card di-reg"><h3>${gira ? 'Registro da gira' : ui.dia === hoje() ? 'Como você está?' : 'Registro do dia'}</h3>
    ${lista.map(([n, t, r, ok, c], i) => passo(n, i + 1, t, r, ok, aberto === n, c)).join('')}</div>`;
}

// Hora do remédio, em qualquer dia aberto: as doses de hoje que já deram a hora e não foram marcadas.
function lembreteRemedios(L) {
  if (!L.length) return '';
  const bt = (x, h, t, cls) => `<button type="button" class="btn small ${cls}" data-act="diremedio" data-id="${x.id}" data-p="${x.p}" data-h="${h}" aria-label="${t}: ${esc(x.nome)} das ${x.p}">${t}</button>`;
  return `<div class="card sd-doses" role="status"><h3>💊 Hora do remédio</h3><ul class="sd-l">${L.map((x) => `<li class="${x.estado}"><b class="sd-h">${x.p}</b><span class="sd-n">${esc(x.nome)}${x.dose ? ` <small class="muted">${esc(x.dose)}</small>` : ''}${x.estado === 'atrasado' ? '<small><span class="sd-atr">atrasado</span></small>' : ''}</span>
      <span class="sd-bts">${bt(x, '', 'Tomei agora', 'primary')}${x.estado === 'atrasado' ? bt(x, x.p, `Tomei às ${x.p}`, '') : ''}</span></li>`).join('')}</ul></div>`;
}

// Meus remédios, Histórico e Ciclo abrem no lugar do dia, com o Voltar no topo.
function parte(D) {
  const corpo = ui.sec === 'remedios' ? saude.rem.render()
    : ui.sec === 'historico' ? `${cardAcompanhamento(D)}${saude.hist.render()}`
      : `<div class="card di-cab"><div class="di-cab-l"><h2>${ui.dia === hoje() ? 'Hoje' : dLong(ui.dia)}</h2>${botaoMes()}</div>${seletorDia(D)}${cicloDoDia()}</div>${cardCiclo(D)}`;
  return `<section class="panel di-tela"><button type="button" class="btn di-voltar" data-act="sdsec" data-v="">‹ Voltar ao dia</button>${corpo}</section>`;
}

// Outra conta no mesmo aparelho: nada da anterior (rascunhos, relatório pronto) pode aparecer.
let dono = null;
export function render() {
  if (dono !== estado.me?.id) { limpar(); ui.rasc = {}; dono = estado.me?.id; }
  const D = estado.diario;
  if (D === null) { carregarDiario(); return '<div class="loading">Carregando o diário…</div>'; }
  if (D.erro) return `<section class="panel"><div class="card"><p class="erro">${esc(D.erro)}</p><button class="btn" data-act="direcarregar">Tentar de novo</button></div></section>`;
  if (D.privado) return quadroPrivado(estado.me?.nome);
  if (ui.dia > hoje()) limpar();
  if (ui.sec) return parte(D);
  const d = dadosDe(ui.dia);
  const gira = ehGira(ui.dia, d);
  const lembrar = dosesParaLembrar(D.dias, hoje(), agora());
  const noTopo = new Set(ui.dia === hoje() ? lembrar.map((x) => `${x.id}|${x.p}`) : []);
  const cuid = cuidados(d, gira);
  // Quem mede glicemia anota várias vezes ao dia: Cuidados e saúde vem antes do Registro.
  const meio = saude.glic.ativo() ? cuid + dia(d, gira) : dia(d, gira) + cuid;
  return `<section class="panel di-tela">${cabecalho(D, d, gira)}${lembreteRemedios(lembrar)}${meio}${saude.anotar.doses(noTopo)}${saude.anotar.linhaDoTempo()}${mensagens(D)}${cardRoot(D)}</section>`;
}

// ---------- ações ----------
// Campo "antes.emo" → d.antes.emo (tocar de novo no mesmo valor tira).
function marcar(campo, v) {
  const [g, k] = campo.split('.');
  return salvar((d) => {
    d[g] = d[g] || {};
    if (d[g][k] === v) delete d[g][k]; else d[g][k] = v;
  });
}
function salvarTexto(campo) {
  const data = ui.dia;
  const v = ui.rasc[data]?.[campo];
  if (v === undefined) return;
  if ((dadosDe(data)[campo] || '') === v.trim()) { delete ui.rasc[data][campo]; return; }
  // O conselho leva junto a linha da agenda, se a pessoa não escolheu outra (a Pílula de sabedoria diz quem aconselhou).
  salvar((d) => { d[campo] = v; if (campo === 'conselho' && !d.linha && linhaDoDia(data, d)) d.linha = linhaDoDia(data, d); }).then((ok) => { if (ok && ui.rasc[data]) delete ui.rasc[data][campo]; });
}
export function digitando(t) {
  (ui.rasc[ui.dia] ||= {})[t.dataset.diario] = t.value;
}
// Barra de energia enquanto arrasta: só a cor e o texto (salva ao soltar).
export function arrastando(t) {
  const n = Number(t.value);
  const box = t.closest('.di-slide');
  box.classList.remove('vazio');
  box.style.setProperty('--cor', corEnergia(n));
  box.querySelector('output').textContent = textoEnergia(n);
}
function mudarHabitos(muda) {
  return salvar((d) => { d.habitos = { ...(d.habitos || {}) }; muda(d.habitos); });
}

export async function addErva(form) {
  const el = form.querySelector('#di-erva');
  const nome = el.value.replace(/\s+/g, ' ').trim();
  if (!nome) return;
  const d = dadosDe(ui.dia);
  if ((d.banho?.ervas || []).some((e) => e.toLowerCase() === nome.toLowerCase())) { el.value = ''; return; }
  if ((d.banho?.ervas || []).length >= 15) { toast('Máximo de 15 ervas no banho.'); return; }
  const gira = ehGira(ui.dia, d);
  if (await salvar((x) => { x.banho = { ervas: [...(x.banho?.ervas || []), nome], feito: !!x.banho?.feito, origem: x.banho?.origem || (gira ? 'guia' : 'proprio'), ...(x.banho?.pulado ? { pulado: true } : {}) }; })) {
    document.getElementById('di-erva')?.focus();
  }
}

function ouvir(campo) {
  if (reconhecimento) { reconhecimento.stop(); return; }
  const r = new SR();
  r.lang = 'pt-BR';
  r.continuous = true;
  r.interimResults = false;
  const data = ui.dia;
  r.onresult = (ev) => {
    const novo = [...ev.results].slice(ev.resultIndex).filter((x) => x.isFinal).map((x) => x[0].transcript.trim()).join(' ');
    if (!novo) return;
    const atual = ui.rasc[data]?.[campo] ?? dadosDe(data)[campo] ?? '';
    (ui.rasc[data] ||= {})[campo] = (atual ? atual.replace(/\s+$/, '') + ' ' : '') + novo;
    avisar();
  };
  r.onerror = (ev) => { if (ev.error === 'not-allowed') toast('Libere o microfone para falar o texto.'); else if (ev.error !== 'no-speech' && ev.error !== 'aborted') toast('Não foi possível ouvir agora.'); };
  r.onend = () => {
    reconhecimento = null;
    ui.ouvindo = null;
    if (ui.dia === data) salvarTexto(campo);
    avisar();
  };
  try { r.start(); } catch { toast('Não foi possível ligar o microfone.'); return; }
  reconhecimento = r;
  ui.ouvindo = campo;
  avisar();
}

export const enviar = saude.enviar;
export const cliques = {
  ...saude.cliquesSaude,
  ...cliquesCarta,
  ...cliquesSino,
  ...cliquesAcompanhamento,
  diremedio(el) {
    const { id, p } = el.dataset, h = el.dataset.h || agora(), r = medicacaoEm(estado.diario?.dias, hoje()).find((x) => x.id === id);
    if (!r) return;
    const d = copia(dadosDe(hoje()));
    if ((d.tomados || []).length >= MAX_TOMADOS) { toast(`Máximo de ${MAX_TOMADOS} doses por dia.`); return; }
    d.tomados = [...(d.tomados || []).filter((t) => !(t.id === id && t.p === p)), { id, nome: r.nome, ...(r.dose ? { dose: r.dose } : {}), p, h }].sort((a, b) => a.h.localeCompare(b.h));
    salvarDiaDiario(hoje(), d).then((ok) => { if (ok) toast('Remédio marcado.'); });
  },
  direcarregar() { estado.diario = null; avisar(); },
  didia(el) { irPara(el.dataset.d); avisar(); },
  // Faixa da semana: anda 7 dias (nunca depois de hoje).
  disemana(el) { irPara(maisDias(ui.dia, Number(el.dataset.v))); avisar(); },
  // Meus remédios, Histórico ou Ciclo; vazio volta ao dia, em Cuidados e saúde (de onde se saiu).
  sdsec(el) {
    saude.fechar();
    ui.cuid = null;
    ui.sec = el.dataset.v || null;
    avisar();
    if (ui.sec) window.scrollTo(0, 0); else document.querySelector('.di-partes')?.scrollIntoView({ block: 'center' });
  },
  // Blocos de saúde: o formulário abre embaixo dos blocos, no lugar do detalhe de outro cuidado.
  sdabrir(el, e) {
    ui.cuid = null;
    saude.cliquesSaude.sdabrir(el, e);
    document.querySelector('.sd-form')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },
  sdcorrigir(el, e) { ui.cuid = null; saude.cliquesSaude.sdcorrigir(el, e); },
  diplano() { saude.anotar.fechar(); ui.cuid = ui.cuid === 'plano' ? null : 'plano'; avisar(); },
  dimsg(el) { ui.msg = ui.msg === el.dataset.v ? null : el.dataset.v; avisar(); },
  dimesabrir() { ui.mesAberto = !ui.mesAberto; ui.mes = ui.dia.slice(0, 7); avisar(); },
  dipasso(el) { const n = Number(el.dataset.n); ui.passo[ui.dia] = ui.passo[ui.dia] === n ? 0 : n; avisar(); },
  diolho() { descOcultaMem = !descOculta(); try { localStorage.setItem(PREF_DESC, descOcultaMem ? '1' : '0'); } catch { /* fica na memória */ } avisar(); },
  diemotrocar(el) { ui.emoEd.add(ui.dia + '|' + el.dataset.campo); avisar(); },
  diemopronto(el) { ui.emoEd.delete(ui.dia + '|' + el.dataset.campo); avisar(); },
  // Bloco do cuidado: só os detalhes do bloco tocado ficam abertos. Preceito e Atividade marcam e desmarcam; Água e
  // Banho: desmarcado → marca e abre; marcado e fechado → só abre; marcado e aberto → desmarca (limpa os detalhes).
  dihabt(el) {
    const k = el.dataset.k;
    const marcado = !!(dadosDe(ui.dia).habitos || {})[k];
    const comDetalhe = k === 'agua' || k === 'banho';
    if (comDetalhe) saude.anotar.fechar();
    if (comDetalhe && marcado && ui.cuid !== k) { ui.cuid = k; avisar(); return; }
    const on = !marcado;
    if (comDetalhe) ui.cuid = on ? k : null;
    mudarHabitos((h) => {
      if (on) { h[k] = true; return; }
      delete h[k];
      if (k === 'agua') delete h.litros;
      if (k === 'banho') { delete h.orixa; delete h.ervas; }
    });
  },
  dimes(el) {
    const mes = mesMais(ui.mes, Number(el.dataset.v));
    if (mes <= hoje().slice(0, 7)) ui.mes = mes;
    avisar();
  },
  dichip(el) { marcar(el.dataset.campo, el.dataset.v); },
  // Emoção: tocar marca ou desmarca; com MAX_EMOCOES marcadas, avisa.
  diemo(el) {
    const [g, k] = el.dataset.campo.split('.');
    const atual = dadosDe(ui.dia)[g]?.[k] || [];
    const v = el.dataset.v;
    if (!atual.includes(v) && atual.length >= MAX_EMOCOES) { toast(`Escolha até ${MAX_EMOCOES}: desmarque uma para trocar.`); return; }
    ui.emoEd.add(ui.dia + '|' + el.dataset.campo);
    salvar((d) => {
      d[g] = d[g] || {};
      const L = (d[g][k] || []).includes(v) ? d[g][k].filter((x) => x !== v) : [...(d[g][k] || []), v];
      if (L.length) d[g][k] = L; else delete d[g][k];
    });
  },
  dienergia(el) { marcar(el.dataset.campo, Number(el.dataset.v)); },
  dienlimpar(el) {
    const [g, k] = el.dataset.campo.split('.');
    salvar((d) => { if (d[g]) delete d[g][k]; });
  },
  dirmhaberva(el) {
    const i = Number(el.dataset.i);
    mudarHabitos((h) => { h.ervas = (h.ervas || []).filter((_, j) => j !== i); });
  },
  dirmerva(el) {
    const i = Number(el.dataset.i);
    salvar((d) => {
      const ervas = (d.banho?.ervas || []).filter((_, j) => j !== i);
      if (ervas.length) d.banho.ervas = ervas; else delete d.banho;
    });
  },
  disugestao() {
    const sug = sugestaoOrientador(dadosDe(ui.dia));
    if (!sug) return;
    salvar((d) => { d.banho = { ervas: [...(d.banho?.ervas || []), sug.nome], feito: false, origem: d.banho?.origem || 'orientador' }; });
  },
  ditomei(el) {
    const d = copia(dadosDe(el.dataset.d));
    if (!d.banho) return;
    d.banho.feito = true;
    delete d.banho.pulado;
    salvarDiaDiario(el.dataset.d, d).then((ok) => { if (ok) toast('Banho marcado como tomado. 🌿'); });
  },
  dipular(el) {
    const d = copia(dadosDe(el.dataset.d));
    if (!d.banho) return;
    d.banho.pulado = true;
    salvarDiaDiario(el.dataset.d, d).then((ok) => { if (ok) toast('Banho tirado da lista.'); });
  },
  ditxtabrir(el) {
    const campo = el.dataset.campo;
    ui.txtAberto.add(ui.dia + '|' + campo);
    avisar();
    setTimeout(() => document.getElementById('di-' + campo)?.focus(), 0);
  },
  divoz(el) { if (SR) ouvir(el.dataset.campo); },
};

export const mudancas = {
  ...saude.mudancasSaude,
  ...mudancasCarta,
  ...mudancasSino,
  ...mudancasAcompanhamento,
  async dipub(t) {
    if (await publicarDiario(t.checked)) toast(t.checked ? 'Diário visível para todos.' : 'Diário: só o root vê.');
    else t.checked = !t.checked;
  },
  async diori(t) {
    if (await orientadorDiario(t.checked)) toast(t.checked ? 'Orientador visível para todos.' : 'Orientador: só o root vê.');
    else t.checked = !t.checked;
  },
  digira(t) {
    const auto = agendaTemGira(ui.dia);
    salvar((d) => { if (t.checked === auto) delete d.gira; else d.gira = t.checked; });
  },
  dilinha(t) { salvar((d) => { if (t.value) d.linha = t.value; else delete d.linha; }); },
  difeito(t) { salvar((d) => { if (d.banho) { d.banho.feito = t.checked; if (t.checked) delete d.banho.pulado; } }); },
  // Energia: salva o valor ao soltar (o toque sem arrastar também marca: ver main.js).
  dienslide(t) {
    const [g, k] = t.dataset.campo.split('.');
    const v = Number(t.value);
    if (dadosDe(ui.dia)[g]?.[k] === v) return;
    salvar((d) => { d[g] = d[g] || {}; d[g][k] = v; });
  },
  dilitros(t) {
    const v = t.value.trim();
    const n = litros(v);
    if (v && n === undefined) { toast('Litros: um número até 20 (ex.: 1,5).'); return; }
    mudarHabitos((h) => { if (n) h.litros = n; else delete h.litros; });
  },
  dihaborixa(t) { mudarHabitos((h) => { if (t.value) { h.orixa = t.value; delete h.ervas; } else delete h.orixa; }); },
  dihaberva(t) {
    const e = t.value;
    if (!e) return;
    mudarHabitos((h) => { h.ervas = [...new Set([...(h.ervas || []), e])].slice(0, MAX_ERVAS_BANHO); });
  },
  ditexto(t) { if (ui.ouvindo !== t.dataset.diario) salvarTexto(t.dataset.diario); },
};
