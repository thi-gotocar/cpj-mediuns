// Diário, glicemia (montada por saude.js; só para quem liga o acompanhamento): a ativação e a configuração, os registros
// do dia (medições, remédios, insulina e hipoglicemia), o card 📈 Sua glicemia e o relatório em imagem para a consulta.
// As regras e as contas ficam em shared/diario.js. O app só registra: nunca calcula nem sugere dose.
//   telaGlicemia(ui, cartoesExtras) → as peças e ações usadas por saude.js, saudeHoje.js, saudeRemedios.js e saudeHistorico.js (gravar grava um dia);
//   ui vem de saude.js (dia, rasc e, na correção de uma medição, ed); cartoesExtras() são os
//   cartões do relatório que vêm depois dos da glicemia (remédios e refeições: saudeHistorico.js).

import { estado, avisar, salvarDiaDiario } from '../estado.js';
import { esc, toast, hoje, dDM, dShort, baixar, podeCompartilharImagem, compartilharImagem } from '../util.js';
import {
  MOMENTOS_GLICEMIA, GLICEMIA_MIN, GLICEMIA_MAX, MAX_GLICEMIAS, LIMITE_HIPO, INSULINAS, MAX_INSULINAS, MAX_UNIDADES, SINTOMAS_HIPO, FIZ_HIPO,
  MAX_OBS_HIPO, TIPOS_DIABETES, FAIXA_PADRAO, FAIXA_JEJUM, DIAS_ESTIMATIVA, momentoPelaHora, sugerirMomento, classificarGlicemia, configDiabetesEm,
  analiseGlicemia, semRegistro,
} from '/shared/diario.js';

const SITUACAO = { hipo: 'hipo', baixa: 'baixa', alvo: 'na faixa', alta: 'alta' };
const TENDENCIA = { subindo: '↗ subindo', descendo: '↘ descendo', estavel: '→ estável' };
// Hora típica de cada momento: sugerida ao anotar uma medição de um dia que já passou.
const HORA_DO_MOMENTO = { jejum: '07:00', antesCafe: '07:30', depoisCafe: '09:30', antesAlmoco: '12:00', depoisAlmoco: '14:00',
  antesJantar: '19:00', depoisJantar: '21:00', deitar: '22:30', madrugada: '03:00' };
const AVISO_PRIVACIDADE = 'O diário é privado: ninguém da Casa lê, nem a administração. Mas os dados ficam no banco de dados do app <b>sem criptografia</b>.';

const copia = (o) => JSON.parse(JSON.stringify(o || {}));
const dias = () => estado.diario?.dias || [];
const dadosDe = (data) => dias().find((x) => x.data === data)?.dados || {};
const nomeMomento = (m) => MOMENTOS_GLICEMIA.find(([k]) => k === m)?.[1] || '';
const num = (n) => String(n).replace('.', ',');
const decimal = (v) => Number(String(v ?? '').replace(',', '.').trim() || NaN);
const agora = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const menosDias = (data, n) => { const [y, m, d] = data.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10); };
const config = () => configDiabetesEm(dias(), hoje());
const ativo = () => !!config()?.ativo;

export function telaGlicemia(ui, cartoesExtras) {
  // form: 'ativar' | 'config' | 'peso' | 'hba1c' aberto; m: momento escolhido por dia; ins: tipo de insulina; rel: relatório.
  const gl = { form: null, m: {}, ins: 'rapida', rel: null, gerando: false, versao: 0 };

  function soltarRelatorio() {
    gl.versao++;
    if (gl.rel) URL.revokeObjectURL(gl.rel.url);
    gl.rel = null;
  }
  function limpar() { gl.form = null; gl.m = {}; soltarRelatorio(); }

  // Rascunhos dos campos: os mesmos da aba (ui.rasc, por data), para um redesenho não apagar o que está sendo digitado.
  const rasc = (k, data = ui.dia) => ui.rasc[data]?.[k];
  const tirarRasc = (data, ...chaves) => chaves.forEach((k) => { if (ui.rasc[data]) delete ui.rasc[data][k]; });
  const campo = (k, rotulo, valor, extra = '') => `<label class="field">${rotulo}<input type="text" id="di-${k}" data-diario="${k}" value="${esc(rasc(k) ?? valor ?? '')}" autocomplete="off" ${extra}></label>`;

  // Grava um dia a partir do que está nele (o relatório pronto deixa de valer).
  function gravar(data, muda) {
    const d = copia(dadosDe(data));
    muda(d);
    soltarRelatorio();
    return salvarDiaDiario(data, d);
  }

  // ---------- ativação e configuração ----------
  function formConfig(novo) {
    const C = config() || { tipo: null, insulina: false, alvo: FAIXA_PADRAO, jejum: FAIXA_JEJUM, altura: null };
    // Os campos da configuração valem por hoje, qualquer que seja o dia aberto.
    const val = (k, v) => esc(ui.rasc[ui.dia]?.[k] ?? v ?? '');
    const sel = (k, rotulo, opcoes, v) => `<label class="field">${rotulo}<select id="di-${k}" data-diario="${k}">${opcoes.map(([o, t]) => `<option value="${o}" ${String(rasc(k) ?? v) === o ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    const faixa = (k, rotulo, f) => `<fieldset class="di-gl-faixa"><legend>${rotulo} <span class="muted">(mg/dL)</span></legend>
      <label class="field">De<input type="text" inputmode="numeric" maxlength="3" id="di-${k}Min" data-diario="${k}Min" value="${val(k + 'Min', f.min)}"></label>
      <label class="field">Até<input type="text" inputmode="numeric" maxlength="3" id="di-${k}Max" data-diario="${k}Max" value="${val(k + 'Max', f.max)}"></label></fieldset>`;
    return `<form id="f-di-glic-cfg" class="di-gl-form">
      ${sel('glTipo', 'Tipo', [['', 'Escolher…'], ...TIPOS_DIABETES], C.tipo || '')}
      ${sel('glIns', 'Usa insulina?', [['nao', 'Não'], ['sim', 'Sim']], C.insulina ? 'sim' : 'nao')}
      ${faixa('glAlvo', 'Faixa alvo', C.alvo)}
      ${faixa('glJejum', 'Em jejum e antes das refeições', C.jejum)}
      <p class="muted di-ac-nota">Já vêm as faixas usuais de adultos. Se o seu médico indicou outras (na gestação costumam ser mais baixas), troque.</p>
      ${campo('glAltura', 'Altura em cm (opcional, para o IMC)', C.altura, 'inputmode="numeric" maxlength="3" placeholder="Ex.: 170"')}
      <p class="di-priv"><span aria-hidden="true">🔒</span> <span>${AVISO_PRIVACIDADE}</span></p>
      <div class="di-gl-bts"><button class="btn primary small">${novo ? 'Começar a acompanhar' : 'Salvar'}</button>
        <button type="button" class="btn small" data-act="diglicform" data-v="">Cancelar</button></div>
      ${novo ? '' : '<button type="button" class="btn link small di-gl-parar" data-act="diglicparar">Parar de acompanhar (os registros ficam)</button>'}</form>`;
  }

  // Para quem não usa: a apresentação e, ao tocar em Começar, a ativação.
  function formAtivar() {
    return `<div class="card di-gl"><h2>🩸 Acompanhar glicemia</h2>
      <p class="muted di-ac-nota">Para anotar o que você mede e toma. O app não calcula dose nem faz diagnóstico.</p>
      ${gl.form === 'ativar' ? formConfig(true) : '<button type="button" class="btn primary di-mais" data-act="diglicform" data-v="ativar">Começar a acompanhar</button>'}</div>`;
  }

  async function salvarConfig() {
    const v = (k) => document.getElementById('di-' + k)?.value.trim() ?? '';
    const faixa = (k, nome) => {
      const min = decimal(v(k + 'Min')), max = decimal(v(k + 'Max'));
      if (!(min >= 40 && min <= 200 && max >= 80 && max <= 400 && min < max)) { toast(`${nome}: o "de" vai de 40 a 200, o "até" de 80 a 400, e o "de" é menor.`); return null; }
      return { min: Math.round(min), max: Math.round(max) };
    };
    const alvo = faixa('glAlvo', 'Faixa alvo');
    if (!alvo) return;
    const jejum = faixa('glJejum', 'Faixa de jejum');
    if (!jejum) return;
    const altura = v('glAltura') ? decimal(v('glAltura')) : null;
    if (altura !== null && !(altura >= 100 && altura <= 230)) { toast('Altura em centímetros, de 100 a 230.'); return; }
    const novo = gl.form === 'ativar';
    if (!v('glTipo')) { toast('Escolha o tipo.'); return; }
    const mudou = { ativo: true, tipo: v('glTipo'), insulina: v('glIns') === 'sim', alvo, jejum, altura: altura ? Math.round(altura) : 0 };   // 0: sem altura (apagada)
    const data = ui.dia;
    gl.form = null;
    if (await gravar(hoje(), (d) => { d.diabetes = { ...(d.diabetes || {}), ...mudou }; })) {
      tirarRasc(data, 'glTipo', 'glIns', 'glAlvoMin', 'glAlvoMax', 'glJejumMin', 'glJejumMax', 'glAltura');
      toast(novo ? 'Acompanhamento ligado.' : 'Configuração salva.');
    }
  }

  // ---------- registros do dia ----------
  // Momento e hora da nova medição. Hoje: a hora de agora sugere o momento; num dia que passou, o momento sugere a hora.
  function nova() {
    const G = dadosDe(ui.dia).glicemia || [];
    const ehHoje = ui.dia === hoje();
    const escolhido = gl.m[ui.dia];
    const h = rasc('glH') || (ehHoje ? agora() : HORA_DO_MOMENTO[escolhido || 'jejum']);
    return { h, m: escolhido || (ehHoje || rasc('glH') ? sugerirMomento(h, G) : 'jejum') };
  }

  const classeDe = (g) => classificarGlicemia(g.v, g.m, configDiabetesEm(dias(), ui.dia));

  // Medição na linha do tempo: o momento e o valor pintado pela faixa que valia no dia.
  function resumoMedicao(g) {
    const c = classeDe(g);
    return { nome: 'Glicemia', sub: nomeMomento(g.m), valor: `<b class="di-gl-v ${c}">${g.v}</b> <small class="${c}">${SITUACAO[c]}</small>` };
  }

  function painelHipo(d) {
    if (!(d.glicemia || []).some((g) => g.v < LIMITE_HIPO)) return '';
    const H = d.hipo || {};
    const chips = (k, lista) => `<div class="di-chips">${lista.map(([v, t]) => `<button type="button" class="di-chip" data-act="diglichipo" data-k="${k}" data-v="${v}" aria-pressed="${(H[k] || []).includes(v)}">${t}</button>`).join('')}</div>`;
    return `<div class="di-gl-hipo"><p class="di-rot">⚠️ Hipoglicemia <span class="muted">(abaixo de ${LIMITE_HIPO})</span></p>
      <p class="di-rot">O que sentiu?</p>${chips('sintomas', SINTOMAS_HIPO)}
      <p class="di-rot">O que fez?</p>${chips('fiz', FIZ_HIPO)}
      <label class="field di-txt"><span>Observação <span class="muted">(opcional)</span></span><textarea id="di-glObs" rows="2" maxlength="${MAX_OBS_HIPO}" data-diario="glObs" data-act="diglicobs">${esc(rasc('glObs') ?? H.obs ?? '')}</textarea></label></div>`;
  }

  const usaInsulina = (d) => ativo() && !!(config()?.insulina || d.insulina);
  function painelInsulina() {
    return `<p class="di-rot">Insulina aplicada</p>
      <div class="di-chips">${INSULINAS.map(([k, t]) => `<button type="button" class="di-chip" data-act="diglictipo" data-v="${k}" aria-pressed="${gl.ins === k}">${t}</button>`).join('')}</div>
      <form id="f-di-glic-ins" class="di-add"><input type="text" inputmode="decimal" id="di-glU" data-diario="glU" value="${esc(rasc('glU') ?? '')}" maxlength="5" placeholder="Unidades" aria-label="Unidades de insulina" autocomplete="off">
        <button class="btn small">Anotar</button></form>`;
  }

  function formMedicao() {
    const n = nova();
    return `<div class="card di-gl"><h2>🩸 ${ui.ed ? 'Corrigir medição' : 'Quanto deu?'}${ui.dia === hoje() ? '' : ` <small class="muted">${dDM(ui.dia)}</small>`}</h2>
      <form id="f-di-glic" class="di-gl-form">
        <div class="di-gl-nova sd-medi">
          <label class="field">Glicemia (mg/dL)<input type="text" inputmode="numeric" id="di-glV" data-diario="glV" value="${esc(rasc('glV') ?? '')}" maxlength="3" placeholder="Ex.: 110" autocomplete="off"></label>
          <label class="field">Hora<input type="time" id="di-glH" data-diario="glH" data-act="diglich" value="${esc(n.h)}"></label></div>
        <div class="di-chips" role="group" aria-label="Momento da medição">${MOMENTOS_GLICEMIA.map(([k, t]) => `<button type="button" class="di-chip" data-act="diglicm" data-v="${k}" aria-pressed="${n.m === k}">${t}</button>`).join('')}</div>
        <div class="di-gl-bts"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="sdfechar">Cancelar</button></div>
      </form></div>`;
  }
  const soltarMomento = () => { delete gl.m[ui.dia]; };
  // Põe no formulário a medição que vai ser corrigida (ui.ed).
  function corrigir(g) {
    Object.assign(ui.rasc[ui.dia] ||= {}, { glV: String(g.v), glH: g.h });
    gl.m[ui.dia] = g.m;
    avisar();
  }

  async function salvarMedicao() {
    const data = ui.dia;
    const v = decimal(document.getElementById('di-glV')?.value);
    const h = document.getElementById('di-glH')?.value;
    if (!(v >= GLICEMIA_MIN && v <= GLICEMIA_MAX)) { toast(`Digite a glicemia, de ${GLICEMIA_MIN} a ${GLICEMIA_MAX} mg/dL.`); document.getElementById('di-glV')?.focus(); return; }
    if (!h) { toast('Informe a hora da medição.'); return; }
    if (data === hoje() && h > agora()) { toast('Essa hora ainda não chegou.'); return; }
    const { ed, abre } = ui;
    if (!ed && (dadosDe(data).glicemia || []).length >= MAX_GLICEMIAS) { toast(`Máximo de ${MAX_GLICEMIAS} medições por dia.`); return; }
    // O momento é o que está marcado na tela (nova() de novo pode virar de faixa de hora entre o desenho e o toque em Salvar).
    const m = gl.m[data] || document.querySelector('[data-act=diglicm][aria-pressed=true]')?.dataset.v || nova().m;
    document.activeElement?.blur();   // fecha o teclado para a medição aparecer
    const ok = await gravar(data, (d) => {
      d.glicemia = [...semRegistro(d.glicemia, ed), { h, v: Math.round(v), m: m || momentoPelaHora(h) }].sort((a, b) => a.h.localeCompare(b.h));
      if (!d.glicemia.some((g) => g.v < LIMITE_HIPO)) delete d.hipo;
    });
    if (!ok) return;
    // Só fecha o formulário que foi salvo (a pessoa pode já ter aberto outro).
    if (ui.dia === data && ui.abre === abre && ui.ed === ed) {
      delete gl.m[data];
      tirarRasc(data, 'glV', 'glH');
      ui.abre = null;
      ui.ed = null;
    }
    toast(ed ? 'Corrigido.' : 'Medição anotada.');
    avisar();
  }

  async function salvarInsulina() {
    const data = ui.dia;
    const u = decimal(document.getElementById('di-glU')?.value);
    if (!(u >= 0.5 && u <= MAX_UNIDADES)) { toast(`Unidades: de 0,5 a ${MAX_UNIDADES}.`); return; }
    if ((dadosDe(data).insulina || []).length >= MAX_INSULINAS) { toast(`Máximo de ${MAX_INSULINAS} aplicações por dia.`); return; }
    document.activeElement?.blur();
    if (!await gravar(data, (d) => { d.insulina = [...(d.insulina || []), { tipo: gl.ins, u: Math.round(u * 10) / 10, ...(data === hoje() ? { h: agora() } : {}) }]; })) return;
    tirarRasc(data, 'glU');
    toast('Insulina anotada.');
    avisar();
  }

  // ---------- card 📈 Sua glicemia ----------
  const quadro = (rotulo, valor, sub = '') => `<div class="di-gl-q"><small>${rotulo}</small><b>${valor}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;

  // Os 14 dias até hoje: cada medição é um ponto (redondo na faixa, triângulo para cima acima, para baixo abaixo), sobre a
  // faixa alvo pintada. A forma repete a cor: dá para ler sem distinguir as cores.
  function grafico(A) {
    const de = menosDias(hoje(), 13);
    const datas = Array.from({ length: 14 }, (_, i) => menosDias(hoje(), 13 - i));
    const med = dias().filter((x) => x.data >= de && x.data <= hoje()).flatMap((x) => (x.dados.glicemia || []).map((g) => ({ data: x.data, ...g })));
    if (!med.length) return '<p class="muted di-ac-vazio">Sem medições nos últimos 14 dias.</p>';
    const alvo = A.config.alvo;
    const W = 326, H = 170, E = 30, D = 6, T = 8, B = 20;
    const min = Math.floor(Math.min(40, ...med.map((g) => g.v)) / 20) * 20;
    const max = Math.ceil(Math.max(alvo.max + 40, ...med.map((g) => g.v + 10)) / 50) * 50;
    const larg = (W - E - D) / 14;
    const x = (g) => { const [h, mi] = g.h.split(':').map(Number); return E + larg * (datas.indexOf(g.data) + 0.15 + 0.7 * ((h * 60 + mi) / 1440)); };
    const y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min));
    const marca = (g) => {
      const c = classificarGlicemia(g.v, g.m, configDiabetesEm(dias(), g.data));
      const px = x(g), py = y(g.v);
      const forma = c === 'alvo' ? `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.5"/>`
        : c === 'alta' ? `<path d="M${px.toFixed(1)} ${(py - 4.5).toFixed(1)}l4.5 8h-9z"/>`
          : `<path d="M${px.toFixed(1)} ${(py + 4.5).toFixed(1)}l4.5 -8h-9z"/>`;
      return `<g class="di-gl-p ${c}">${forma}<title>${dDM(g.data)} ${g.h} · ${nomeMomento(g.m)} · ${g.v} mg/dL (${SITUACAO[c]})</title></g>`;
    };
    // Rótulos do eixo: a faixa alvo primeiro; o que ficaria a menos de 10 px de outro rótulo fica só com a linha.
    const comRotulo = [];
    for (const v of [alvo.min, alvo.max, min, max]) if (comRotulo.every((u) => Math.abs(y(u) - y(v)) >= 10)) comRotulo.push(v);
    const eixo = [...new Set([min, alvo.min, alvo.max, max])].map((v) => `<line class="di-gl-grade" x1="${E}" x2="${W - D}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>${comRotulo.includes(v) ? `<text x="${E - 4}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${v}</text>` : ''}`).join('');
    const rotulos = [0, 4, 9, 13].map((i) => `<text x="${(E + larg * (i + 0.5)).toFixed(1)}" y="${H - 5}" text-anchor="middle">${dDM(datas[i])}</text>`).join('');
    return `<svg class="di-gl-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Glicemia nos últimos 14 dias: ${med.length} medições; faixa alvo de ${alvo.min} a ${alvo.max} mg/dL">
      <rect class="di-gl-banda" x="${E}" y="${y(alvo.max).toFixed(1)}" width="${W - E - D}" height="${(y(alvo.min) - y(alvo.max)).toFixed(1)}"/>
      ${eixo}${rotulos}${med.map(marca).join('')}</svg>
      <p class="di-gl-leg muted"><span><i class="banda"></i> faixa ${alvo.min}–${alvo.max}</span><span><i class="alvo">●</i> na faixa</span><span><i class="alta">▲</i> acima</span><span><i class="baixa">▼</i> abaixo</span></p>`;
  }

  function secaoPeso(A) {
    const P = A.peso;
    const deHoje = dadosDe(hoje()).peso;
    let h = '';
    if (P) {
      const tend = P.tendencia ? `${TENDENCIA[P.tendencia]} (${P.variacao > 0 ? '+' : ''}${num(P.variacao)} kg desde ${dDM(P.ref.data)})` : 'tendência a partir de 7 dias de registro';
      h = `<div class="di-gl-qs dois">${quadro('Peso', `${num(P.atual)} kg`, `em ${dDM(P.data)}`)}${quadro('IMC', P.imc ? num(P.imc) : '—', P.imc ? '' : 'informe a altura na configuração')}</div>
        <p class="muted di-ac-nota">${tend}</p>`;
    }
    h += gl.form === 'peso'
      ? `<form id="f-di-glic-peso" class="di-add">
          <input type="text" inputmode="decimal" id="di-glPeso" data-diario="glPeso" value="${esc(rasc('glPeso') ?? (deHoje ? num(deHoje) : ''))}" maxlength="6" placeholder="Peso de hoje em kg" aria-label="Peso de hoje em kg" autocomplete="off">
          <button class="btn small">Salvar</button></form>
        ${deHoje ? '<button type="button" class="btn link small di-mais" data-act="diglicpesorm">Tirar o peso de hoje</button>' : ''}`
      : '<button type="button" class="btn small di-mais" data-act="diglicform" data-v="peso">＋ Registrar peso</button>';
    return `<div class="di-ac-sec"><h3>⚖️ Peso</h3>${h}</div>`;
  }

  function secaoHba1c(A) {
    const E = A.hba1cEstimada;
    const ult = A.exames[0];
    const quadros = `<div class="di-gl-qs dois">${quadro('HbA1c de exame', ult ? `${num(ult.v)}%` : '—', ult ? `em ${dShort(ult.data)}` : 'nenhum anotado')}
      ${quadro('Estimativa', E ? `≈ ${num(E.v)}%` : '—', E ? `média ${E.media} em ${E.dias} dias` : `com ${DIAS_ESTIMATIVA} dias de medição`)}</div>
      <p class="muted di-ac-nota">A estimativa é calculada pelas suas medições e <b>não substitui o exame</b>.</p>`;
    const hist = A.exames.length ? `<ul class="di-gl-l">${A.exames.slice(0, 6).map((x) => `<li><span class="di-gl-m">${dShort(x.data)}</span><b class="di-gl-v">${num(x.v)}%</b>
      <button type="button" class="di-gl-x" data-act="diglicexrm" data-d="${x.data}" aria-label="Tirar o exame de ${dShort(x.data)}">×</button></li>`).join('')}</ul>` : '';
    const form = gl.form === 'hba1c'
      ? `<form id="f-di-glic-hba1c" class="di-gl-nova exame">
          ${campo('glA1c', 'HbA1c (%)', '', 'inputmode="decimal" maxlength="4" placeholder="Ex.: 7,1"')}
          <label class="field">Data do exame<input type="date" id="di-glA1cData" data-diario="glA1cData" value="${esc(rasc('glA1cData') ?? hoje())}" max="${hoje()}"></label>
          <button class="btn small">Salvar</button></form>`
      : '<button type="button" class="btn small di-mais" data-act="diglicform" data-v="hba1c">＋ Anotar exame</button>';
    return `<div class="di-ac-sec"><h3>🧪 HbA1c</h3>${quadros}${hist}${form}</div>`;
  }

  // Relatório: com qualquer registro de saúde nos últimos 30 dias (ou a lista de remédios).
  function secaoRelatorio() {
    if (!cartoesGlicemia().length && !cartoesExtras().length) return '';
    const corpo = !gl.rel ? `<p class="muted di-ac-nota">Uma imagem com o resumo dos últimos 30 dias, para mostrar ou mandar ao seu médico.</p>
        <button type="button" class="btn primary di-mais" data-act="diglicrel" ${gl.gerando ? 'disabled' : ''}>${gl.gerando ? 'Gerando…' : 'Gerar relatório em imagem'}</button>`
      : `<img class="di-gl-rel" src="${gl.rel.url}" alt="Relatório de saúde dos últimos 30 dias">
      <div class="di-gl-bts">${podeCompartilharImagem(gl.rel.blob, gl.rel.nome) ? '<button type="button" class="btn primary small" data-act="diglicenviar">Compartilhar</button>' : ''}
        <button type="button" class="btn small" data-act="diglicbaixar">Salvar imagem</button></div>`;
    return `<div class="card di-acomp"><h2>🩺 Para a consulta</h2>${corpo}</div>`;
  }

  function card() {
    if (!ativo()) return '';
    const A = analiseGlicemia(dias(), hoje());
    const [semana, , mes] = A.periodos;
    const avisos = A.avisos.map((a) => `<p class="di-aviso">🔎 ${esc(a.texto)}</p>`).join('');
    const medias = `<div class="di-gl-qs">${A.periodos.map((p) => quadro(`${p.dias} dias`, p.media ?? '—', p.n ? `${p.noAlvo}% na faixa` : 'sem medição')).join('')}</div>
      <p class="muted di-ac-nota">Média em mg/dL e quanto ficou na faixa.${mes.n ? ` Em 30 dias: ${mes.abaixo}% abaixo e ${mes.acima}% acima.` : ''}</p>`;
    const momentos = A.porMomento.length ? `<div class="di-ac-sec"><h3>Por momento <small class="muted">(30 dias)</small></h3>
      <div class="di-gl-tab"><div class="cab"><span>Momento</span><span>Média</span><span>Na faixa</span></div>
      ${A.porMomento.map((x) => `<div><span>${x.nome} <small class="muted">(${x.n})</small></span><b>${x.media}</b><span>${x.noAlvo}%</span></div>`).join('')}</div></div>` : '';
    const vezes = (n) => `${n} ${n === 1 ? 'vez' : 'vezes'}`;
    const outros = `<p class="di-gl-res">Hipoglicemias: <b>${vezes(A.hipos.semana)}</b> em 7 dias · <b>${vezes(A.hipos.mes)}</b> em 30 dias.</p>`;
    const conf = gl.form === 'config' ? `<div class="di-ac-sec"><h3>⚙️ Configuração</h3>${formConfig(false)}</div>`
      : '<button type="button" class="btn link small di-mais" data-act="diglicform" data-v="config">⚙️ Configuração</button>';
    return `<div class="card di-acomp di-gl-card"><h2>📈 Sua glicemia</h2>${avisos}${medias}${outros}
      <div class="di-ac-sec"><h3>Últimos 14 dias</h3>${grafico(A)}</div>${momentos}${secaoPeso(A)}${secaoHba1c(A)}${conf}
      <p class="muted di-ac-nota">Só você vê. São os seus registros, não um diagnóstico.</p></div>`;
  }

  async function salvarPeso() {
    const data = ui.dia;
    const p = decimal(document.getElementById('di-glPeso')?.value);
    if (!(p >= 20 && p <= 350)) { toast('Peso em kg, de 20 a 350 (ex.: 72,5).'); return; }
    gl.form = null;
    if (await gravar(hoje(), (d) => { d.peso = Math.round(p * 10) / 10; })) { tirarRasc(data, 'glPeso'); toast('Peso salvo.'); }
  }

  // O exame fica guardado no dia da data dele (um por data).
  async function salvarExame() {
    const aberto = ui.dia;
    const v = decimal(document.getElementById('di-glA1c')?.value);
    const data = document.getElementById('di-glA1cData')?.value;
    if (!(v >= 3 && v <= 20)) { toast('HbA1c em %, de 3 a 20 (ex.: 7,1).'); return; }
    if (!data || data > hoje()) { toast('Informe a data do exame (até hoje).'); return; }
    gl.form = null;
    if (await gravar(data, (d) => { d.hba1c = { v: Math.round(v * 10) / 10, data }; })) { tirarRasc(aberto, 'glA1c', 'glA1cData'); toast('Exame anotado.'); }
  }

  // ---------- relatório em imagem (para a consulta) ----------
  function cartoesGlicemia() {
    if (!ativo()) return [];
    const hj = hoje();
    const de = menosDias(hj, 29);
    const A = analiseGlicemia(dias(), hj);
    const C = A.config;
    const COR = { azul: '#2c4ea3', verde: '#24785a', vermelho: '#a2423a', ouro: '#a8771c' };
    const pc = (v) => (v === null ? '—' : `${v}%`);
    const hipos = dias().filter((x) => x.data >= de && x.data <= hj)
      .flatMap((x) => (x.dados.glicemia || []).filter((g) => g.v < LIMITE_HIPO).map((g) => `${dDM(x.data)} ${g.h} · ${g.v} mg/dL · ${nomeMomento(g.m)}`));
    const quadros = (f, cor) => A.periodos.map((p) => [`${p.dias} dias`, f(p), cor]);
    const grupo = (titulo, cor, linhas) => ({ titulo, cor, linhas });
    const peso = A.peso ? [`${num(A.peso.atual)} kg em ${dShort(A.peso.data)}`,
      ...(A.peso.tendencia ? [`Variação: ${A.peso.variacao > 0 ? '+' : ''}${num(A.peso.variacao)} kg desde ${dShort(A.peso.ref.data)}`] : []),
      ...(A.peso.imc ? [`IMC ${num(A.peso.imc)} (altura ${C.altura} cm)`] : [])] : ['Não registrado'];
    const exame = [A.exames[0] ? `Último exame: ${num(A.exames[0].v)}% em ${dShort(A.exames[0].data)}` : 'Nenhum exame anotado',
      ...(A.hba1cEstimada ? [`Estimativa pelas medições: ${num(A.hba1cEstimada.v)}% (não substitui o exame)`] : [])];
    const medidas = !A.periodos[2].n ? [] : [
        { titulo: 'Média (mg/dL)', cor: COR.azul, quadros: quadros((p) => p.media ?? '—', COR.azul), grupos: [grupo('Acompanhamento', COR.azul, [
          [TIPOS_DIABETES.find(([k]) => k === C.tipo)?.[1], C.insulina ? 'usa insulina' : 'sem insulina'].filter(Boolean).join(' · '),
          `Faixa alvo ${C.alvo.min}–${C.alvo.max}; jejum e antes das refeições ${C.jejum.min}–${C.jejum.max}`,
          `Medições em 30 dias: ${A.periodos[2].n}, em ${A.periodos[2].diasCom} dias`])] },
        { titulo: 'Na faixa', cor: COR.verde, quadros: quadros((p) => pc(p.noAlvo), COR.verde), grupos: [grupo('Fora da faixa', COR.ouro,
          A.periodos.filter((p) => p.n).map((p) => `${p.dias} dias: ${p.abaixo}% abaixo · ${p.acima}% acima`))] },
        { titulo: 'Por momento', direita: '30 dias', cor: COR.azul, grupos: [grupo('Média · na faixa · medições', COR.azul,
          A.porMomento.map((x) => `${x.nome}: ${x.media} mg/dL · ${x.noAlvo}% · ${x.n}`))] },
        { titulo: 'Hipoglicemias', direita: `abaixo de ${LIMITE_HIPO}`, cor: COR.vermelho,
          quadros: [['7 dias', A.hipos.semana, COR.vermelho], ['30 dias', A.hipos.mes, COR.vermelho]],
          grupos: [grupo(`Medições abaixo de ${LIMITE_HIPO}`, COR.vermelho, [...hipos.slice(-10), ...(hipos.length > 10 ? [`e mais ${hipos.length - 10}`] : [])])].filter((g) => g.linhas.length) },
    ];
    const corpo = A.peso || A.exames.length || A.hba1cEstimada ? [
        { titulo: 'Peso e HbA1c', cor: COR.ouro, grupos: [grupo('Peso', COR.ouro, peso), grupo('HbA1c', COR.azul, exame)] },
    ] : [];
    return [...medidas, ...corpo];
  }

  const dadosRelatorio = () => ({
    rotulo: 'RELATÓRIO DE SAÚDE',
    titulo: estado.me?.nome || 'Minha saúde',
    subtitulo: `${dShort(menosDias(hoje(), 29))} a ${dShort(hoje())} · anotado pela própria pessoa; não é diagnóstico`,
    cartoes: [...cartoesGlicemia(), ...cartoesExtras()],
  });

  async function gerarRelatorio() {
    if (gl.gerando) return;
    gl.gerando = true;
    avisar();
    try {
      const { gerarImagemResumo } = await import('../imagemResumo.js');
      const { versao } = gl;
      const blob = await gerarImagemResumo(dadosRelatorio());
      // Um registro gravado enquanto a imagem era feita: ela já nasceu velha.
      if (versao === gl.versao) gl.rel = { blob, url: URL.createObjectURL(blob), nome: `saude-${hoje()}.png` };
    } catch (e) { toast(e.message); }
    gl.gerando = false;
    avisar();
  }

  function tirarMedicao(i) {
    gravar(ui.dia, (d) => {
      d.glicemia = (d.glicemia || []).filter((_, j) => j !== i);
      if (!d.glicemia.some((g) => g.v < LIMITE_HIPO)) delete d.hipo;
      if (!d.glicemia.length) delete d.glicemia;
    });
  }

  // ---------- ações ----------
  const cliques = {
    diglicform(el) {
      // Cancelar a ativação ou a configuração esquece o que foi escolhido.
      if (!el.dataset.v) {
        tirarRasc(ui.dia, 'glTipo', 'glIns', 'glAlvoMin', 'glAlvoMax', 'glJejumMin', 'glJejumMax', 'glAltura');
      }
      gl.form = el.dataset.v || null;
      avisar();
    },
    diglicparar() {
      gl.form = null;
      gravar(hoje(), (d) => { d.diabetes = { ...(d.diabetes || {}), ativo: false }; }).then((ok) => { if (ok) toast('Acompanhamento desligado.'); });
    },
    diglicm(el) { gl.m[ui.dia] = el.dataset.v; avisar(); },
    diglichipo(el) {
      const { k, v } = el.dataset;
      gravar(ui.dia, (d) => {
        const L = d.hipo?.[k] || [];
        d.hipo = { ...(d.hipo || {}), [k]: L.includes(v) ? L.filter((x) => x !== v) : [...L, v] };
        if (!d.hipo[k].length) delete d.hipo[k];
        if (!Object.keys(d.hipo).length) delete d.hipo;
      });
    },
    diglicrem() { gravar(ui.dia, (d) => { if (d.remedio) delete d.remedio; else d.remedio = true; }); },
    diglictipo(el) { gl.ins = el.dataset.v; avisar(); },
    diglicpesorm() { gl.form = null; tirarRasc(ui.dia, 'glPeso'); gravar(hoje(), (d) => { delete d.peso; }); },
    // Tira o exame daquela data de todos os dias em que ele foi anotado.
    diglicexrm(el) {
      const data = el.dataset.d;
      dias().filter((x) => x.dados.hba1c && (x.dados.hba1c.data || x.data) === data).forEach((x) => gravar(x.data, (d) => { delete d.hba1c; }));
    },
    diglicrel() { gerarRelatorio(); },
    async diglicenviar() {
      if (gl.rel && !(await compartilharImagem(gl.rel.blob, gl.rel.nome, 'Relatório de saúde'))) toast('Não deu para compartilhar daqui. Use Salvar imagem.');
    },
    diglicbaixar() { if (gl.rel) baixar(gl.rel.blob, gl.rel.nome); },
  };

  const mudancas = {
    // Outra hora: o momento sugerido acompanha (se a pessoa ainda não escolheu um).
    diglich() { avisar(); },
    diglicobs(t) {
      const data = ui.dia;
      const v = t.value.trim();
      if ((dadosDe(data).hipo?.obs || '') === v) return;
      gravar(data, (d) => { d.hipo = { ...(d.hipo || {}), obs: v }; if (!v) delete d.hipo.obs; if (!Object.keys(d.hipo).length) delete d.hipo; })
        .then((ok) => { if (ok) tirarRasc(data, 'glObs'); });
    },
  };

  const FORMS = { 'f-di-glic': salvarMedicao, 'f-di-glic-cfg': salvarConfig, 'f-di-glic-ins': salvarInsulina, 'f-di-glic-peso': salvarPeso, 'f-di-glic-hba1c': salvarExame };
  const enviar = (form) => FORMS[form.id]?.();

  return { ativo, formAtivar, formMedicao, painelHipo, painelInsulina, usaInsulina, resumoMedicao, corrigir, tirarMedicao, soltarMomento, gravar, card, secaoRelatorio, limpar, enviar, cliques, mudancas };
}
