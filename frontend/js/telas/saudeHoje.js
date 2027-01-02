// Diário, parte de saúde: os blocos Água, Glicemia, Pressão, Remédio e Comida (cada um abre um formulário curto, já com a hora), os
// remédios do dia (um toque marca) e a linha do tempo com tudo do dia (tocar corrige; × tira).
//   telaHoje(ui, glic, pres) → { blocos, formulario, avisos, doses, linhaDoTempo, fechar, enviar, cliques, mudancas }; ui vem de saude.js.
//   ui.abre: formulário aberto ('agua' | 'glicemia' | 'pressao' | 'tomei' | 'comi' | null); ui.ed: o registro sendo corrigido (como
//   está no dia) ou null; ui.rem: remédio escolhido no Tomei; ui.ref: tipo da refeição escolhido no Comi;
//   ui.det: campos extras abertos (na Comida, quantidade, proteína e calorias; na Água, outra quantidade ou hora).

import { estado, avisar } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { REFEICOES, PRINCIPAIS, CLASSIFICAVEIS, INSULINAS, MAX_REFEICOES, MAX_TOMADOS, MAX_ALIMENTOS, MAX_ALIMENTO, MAX_PRESSOES, MAX_QTD, MAX_PROTEINA, MAX_CALORIAS, lerProteina,
  lerCalorias, totaisRefeicoes, remediosDoDia, dosesDoDia, dosePrevistaPerto, refeicaoPelaHora,
  MAX_AGUAS, MIN_ML, MAX_ML, lerMl, aguaDoDia, textoMl, alimentosFrequentes, ultimaRefeicao, semRegistro } from '/shared/diario.js';
import { dadosDe, topo } from './diarioComum.js';

// Quantidades de água num toque (ml).
const ML_AGUA = [200, 300, 500, 1000];
// Hora sugerida para a refeição de um dia que já passou.
const HORA_REFEICAO = { cafe: '07:30', almoco: '12:30', lanche: '16:00', jantar: '19:30', ceia: '22:00', extra: '15:00' };
const nomeRefeicao = (t) => REFEICOES.find(([k]) => k === t)?.[1] || '';
export const agora = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
// "arroz, feijão" → ['arroz', 'feijão'] (a vírgula de "1,5" não separa).
const separar = (t) => String(t || '').split(/,(?!\d)|;|\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
const temItem = (L, nome) => L.some((x) => x.toLowerCase() === nome.toLowerCase());

export function telaHoje(ui, glic, pres) {
  const dias = () => estado.diario?.dias || [];
  const ehHoje = () => ui.dia === hoje();
  const rasc = (k) => ui.rasc[ui.dia]?.[k];
  const porRasc = (k, v) => { (ui.rasc[ui.dia] ||= {})[k] = v; };
  const tirarRasc = (data = ui.dia) => ['smH', 'smTxt', 'glV', 'glH', 'glU', 'prS', 'prD', 'prB', 'rfP', 'rfK', 'rfS', 'agM', ...Object.keys(ui.rasc[data] || {}).filter((k) => k.startsWith('qt:'))].forEach((k) => { if (ui.rasc[data]) delete ui.rasc[data][k]; });

  function fechar() { ui.abre = null; ui.ed = null; ui.rem = null; ui.ref = null; ui.det = false; tirarRasc(); glic.soltarMomento(); }
  function abrir(qual, ed = null) { fechar(); ui.abre = qual; ui.ed = ed; avisar(); }
  // Comida já no tipo certo (o Histórico chama para completar um dia).
  function anotarRefeicao(t) { abrir('comi'); ui.ref = t; avisar(); }
  // Grava e fecha o formulário (só se deu certo: com erro, o que foi digitado continua lá).
  async function gravar(muda, aviso, acao) {
    const { dia: data, abre, ed } = ui;
    document.activeElement?.blur();
    // Só fecha o formulário que foi salvo (a pessoa pode já ter aberto outro).
    if (await glic.gravar(data, muda)) { if (ui.dia === data && ui.abre === abre && ui.ed === ed) fechar(); toast(aviso, acao); avisar(); }
  }
  // Tira o registro que está sendo corrigido e põe o novo no lugar.
  const trocar = (L, novo) => [...semRegistro(L, ui.ed), novo];

  // ---------- blocos ----------
  // Os blocos de saúde, com o que já foi anotado no dia: [chave, nome, resumo ('' = nada anotado), aberto].
  function blocos() {
    const d = dadosDe(ui.dia);
    const doses = dosesDoDia(dias(), ui.dia, hoje(), agora()).filter((x) => x.p);
    const feitas = doses.filter((x) => x.estado === 'tomado').length;
    const p = d.pressao?.at(-1);
    const n = d.refeicoes?.length || 0;
    const ag = aguaDoDia(d);
    const vezes = (q) => (q ? `${q} ${q === 1 ? 'vez' : 'vezes'}` : '');
    const tomou = (d.tomados || []).length || (d.insulina || []).length || d.remedio;
    return [['agua', 'Água', ag.ml ? textoMl(ag.ml) : vezes(ag.n)],
      ['glicemia', 'Glicemia', String(d.glicemia?.at(-1)?.v ?? '')],
      ['pressao', 'Pressão', p ? `${p.s}/${p.d}` : ''],
      ['tomei', 'Remédio', feitas ? `${feitas} de ${doses.length}` : tomou ? 'feito' : ''],
      ['comi', 'Comida', vezes(n) || (d.puladas?.length ? 'não comi' : '')]].map((x) => [...x, ui.abre === x[0]]);
  }

  // ---------- formulários ----------
  const campoHora = (v) => `<label class="field">Hora<input type="time" id="di-smH" data-diario="smH" data-act="sdhora" value="${esc(v)}"></label>`;
  const botaoSalvar = '<button class="btn primary di-sal">Salvar</button>';
  const horaSalvar = (v) => `<div class="di-l2 fim">${campoHora(v)}${botaoSalvar}</div>`;
  const titulo = (ico, t) => topo(`${ico} ${ui.ed ? `Corrigir: ${t}` : t}${ehHoje() ? '' : ` <small class="muted">${dDM(ui.dia)}</small>`}`, 'sdfechar');

  function formTomei() {
    const d = dadosDe(ui.dia);
    if (ui.ed) {
      return `<div class="card di-gl">${titulo('💊', esc(ui.ed.nome))}<form id="f-sd-tomei" class="di-gl-form">${horaSalvar(rasc('smH') ?? ui.ed.h)}</form></div>`;
    }
    const L = remediosDoDia(dias(), ui.dia);
    const escolhido = ui.rem || (L.length === 1 ? L[0].id : null);
    const lista = L.length ? `<form id="f-sd-tomei" class="di-gl-form"><p class="di-rot">Qual remédio?</p>
        <div class="di-chips">${L.map((r) => `<button type="button" class="di-chip" data-act="sdrem" data-v="${r.id}" aria-pressed="${escolhido === r.id}">${esc(r.nome)}${r.dose ? ` <small>${esc(r.dose)}</small>` : ''}</button>`).join('')}</div>
        ${horaSalvar(rasc('smH') ?? (ehHoje() ? agora() : L.find((r) => r.id === escolhido)?.horas?.[0] || '08:00'))}</form>`
      : `<p class="muted di-ac-nota">${ehHoje() ? 'Cadastre os seus remédios uma vez e, depois, é só um toque para marcar.' : 'Nenhum remédio na lista neste dia.'}</p>
        <button type="button" class="btn primary di-sal" data-act="sdsec" data-v="remedios">Cadastrar meus remédios</button>
        <div class="di-chips"><button type="button" class="di-chip" data-act="diglicrem" aria-pressed="${!!d.remedio}">💊 Só marcar que tomei</button></div>`;
    return `<div class="card di-gl">${titulo('💊', 'O que você tomou?')}${lista}${glic.usaInsulina(d) ? glic.painelInsulina() : ''}</div>`;
  }

  // Tipo e hora da refeição: hoje, a hora sugere o tipo; num dia que passou, o tipo sugere a hora.
  function refeicaoAtual() {
    const h0 = rasc('smH') ?? ui.ed?.h;
    const t = ui.ref || ui.ed?.t || (h0 || ehHoje() ? refeicaoPelaHora(h0 || agora(), dadosDe(ui.dia).refeicoes) : 'almoco');
    return { t, h: h0 ?? (ehHoje() ? agora() : HORA_REFEICAO[t]) };
  }
  // Classificação da refeição, dada pela pessoa: true, false ou undefined (não classificou).
  const saudAtual = () => (rasc('rfS') === undefined ? ui.ed?.saud : rasc('rfS') ?? undefined);
  const textoItens = () => rasc('smTxt') ?? (ui.ed?.itens || []).join(', ');

  // Detalhe opcional: a quantidade fica guardada pelo nome do alimento (mudar a lista não troca a de lugar).
  const chaveQtd = (nome) => 'qt:' + nome.toLowerCase();
  const qtdDe = (nome) => rasc(chaveQtd(nome)) ?? ui.ed?.qtd?.[(ui.ed.itens || []).findIndex((x) => x.toLowerCase() === nome.toLowerCase())] ?? '';
  const temDetalhe = (r) => !!(r && (r.qtd || r.prot !== undefined || r.kcal !== undefined));
  const numero = (n) => (n === undefined ? '' : String(n).replace('.', ','));
  function detalhe(itens) {
    if (!ui.det && !temDetalhe(ui.ed)) return '<button type="button" class="btn link small di-mais" data-act="sddet">＋ Detalhar (quantidade, proteína, calorias)</button>';
    const macro = (k, rotulo, v, ex) => `<label class="field"><span>${rotulo}</span><input type="text" inputmode="decimal" id="di-${k}" data-diario="${k}" value="${esc(rasc(k) ?? numero(v))}" maxlength="6" placeholder="Ex.: ${ex}" autocomplete="off"></label>`;
    return `<div class="sd-det"><p class="di-rot">Detalhes <span class="muted">(tudo opcional)</span></p>
      ${itens.length ? itens.slice(0, MAX_ALIMENTOS).map((x, i) => `<label class="sd-qt"><span>${esc(x)}</span><input type="text" id="di-qt${i}" data-diario="${esc(chaveQtd(x))}" value="${esc(qtdDe(x))}" maxlength="${MAX_QTD}" placeholder="Ex.: 150 g" autocomplete="off"></label>`).join('') : '<p class="muted di-ac-nota">Escreva os alimentos para pôr a quantidade de cada um.</p>'}
      <div class="sd-pr">${macro('rfP', 'Proteína (g)', ui.ed?.prot, '32')}${macro('rfK', 'Calorias (kcal)', ui.ed?.kcal, '450')}</div>
      <p class="muted di-ac-nota">Da refeição inteira, como no rótulo ou na sua dieta. O app só soma, não calcula.</p></div>`;
  }

  // "Não comi" o café, o almoço ou o jantar: um toque grava; tocar de novo tira. Some se a refeição já foi anotada.
  function botaoNaoComi(t) {
    const d = dadosDe(ui.dia);
    if (ui.ed || !PRINCIPAIS.includes(t) || (d.refeicoes || []).some((r) => r.t === t)) return '';
    return `<div class="di-chips"><button type="button" class="di-chip" data-act="sdnaocomi" data-v="${t}" aria-pressed="${!!d.puladas?.includes(t)}">🚫 Não comi o ${nomeRefeicao(t).toLowerCase()}</button></div>`;
  }
  const semPulada = (d, t) => { const L = (d.puladas || []).filter((x) => x !== t); if (L.length) d.puladas = L; else delete d.puladas; };

  function formComi() {
    const { t, h } = refeicaoAtual();
    const extra = t === 'extra';
    const txt = textoItens();
    const itens = separar(txt);
    const ult = ui.ed || txt ? null : ultimaRefeicao(dias(), ui.dia, t);
    const F = alimentosFrequentes(dias(), hoje());
    return `<div class="card di-gl">${titulo('🍽️', 'O que você comeu?')}<form id="f-sd-comi" class="di-gl-form">
      <div class="di-chips di-g3" role="group" aria-label="Refeição">${REFEICOES.map(([k, n]) => `<button type="button" class="di-chip" data-act="sdref" data-v="${k}" aria-pressed="${t === k}">${n}</button>`).join('')}</div>
      ${botaoNaoComi(t)}
      <label class="field di-txt"><span>Alimentos <span class="muted">(separe por vírgula${extra ? '' : '; opcional'})</span></span>
        <textarea id="di-smTxt" rows="2" maxlength="700" data-diario="smTxt" data-act="sdtxt" placeholder="${extra ? 'Ex.: bolo, suco de laranja' : 'Ex.: arroz, feijão, frango, salada'}">${esc(txt)}</textarea></label>
      ${ult ? `<button type="button" class="btn small di-mais sd-rep" data-act="sdrepetir">↻ Repetir ${dDM(ult.data)}: ${esc(ult.itens.join(', '))}</button>` : ''}
      ${F.length ? `<p class="di-rot">Você costuma anotar</p><div class="di-chips">${F.map((x) => `<button type="button" class="di-chip" data-act="sditem" data-v="${esc(x.nome)}" aria-pressed="${temItem(itens, x.nome)}">${esc(x.nome)}</button>`).join('')}</div>` : ''}
      ${CLASSIFICAVEIS.includes(t) ? `<p class="di-rot">Foi saudável? <span class="muted">(opcional)</span></p>
      <div class="di-chips di-g2" role="group" aria-label="Foi saudável?">${[['1', '🥗 Saudável', true], ['0', '🍟 Não saudável', false]].map(([v, n, b]) => `<button type="button" class="di-chip" data-act="sdsaud" data-v="${v}" aria-pressed="${saudAtual() === b}">${n}</button>`).join('')}</div>` : ''}
      ${detalhe(itens)}${horaSalvar(h)}</form></div>`;
  }

  // Hoje, um toque na quantidade salva com a hora de agora. Com os campos abertos (outra quantidade ou hora, correção ou
  // dia que passou, em que a hora não dá para adivinhar), o toque só escolhe.
  const aguaAberta = () => ui.det || !!ui.ed || !ehHoje();
  function formAgua() {
    const aberta = aguaAberta();
    const ml = String(rasc('agM') ?? ui.ed?.ml ?? '');
    return `<div class="card di-gl">${titulo('💧', ui.ed ? 'água' : 'Quanto você bebeu?')}<form id="f-sd-agua" class="di-gl-form">
      <div class="di-chips di-g4" role="group" aria-label="Quantidade">${ML_AGUA.map((q) => `<button type="button" class="di-chip" data-act="sdml" data-v="${q}" ${aberta ? `aria-pressed="${ml.trim() === String(q)}"` : `aria-label="Salvar ${textoMl(q)} agora"`}>${textoMl(q)}</button>`).join('')}</div>
      ${!aberta ? '<button type="button" class="btn link small di-mais" data-act="sddet">Outra quantidade ou hora</button>' : `<div class="di-l2"><label class="field"><span>ml <span class="muted">(opcional)</span></span><input type="text" inputmode="numeric" id="di-agM" data-diario="agM" value="${esc(ml)}" maxlength="4" placeholder="Ex.: 250" autocomplete="off"></label>
      ${campoHora(rasc('smH') ?? ui.ed?.h ?? (ehHoje() ? agora() : '12:00'))}</div>${botaoSalvar}`}</form></div>`;
  }
  const aguaCheia = () => { const cheia = !ui.ed && (dadosDe(ui.dia).aguas || []).length >= MAX_AGUAS; if (cheia) toast(`Máximo de ${MAX_AGUAS} registros de água por dia.`); return cheia; };
  const porHora = (a, b) => a.h.localeCompare(b.h);
  let anotandoAgua = false;   // dois toques seguidos, com a internet lenta, anotavam em dobro
  async function aguaNumToque(ml) {
    if (anotandoAgua || aguaCheia()) return;
    anotandoAgua = true;
    const data = ui.dia, novo = { h: agora(), ml };
    const desfazer = () => glic.gravar(data, (d) => { d.aguas = semRegistro(d.aguas, novo); if (!d.aguas.length) delete d.aguas; });
    try { await gravar((d) => { d.aguas = [...(d.aguas || []), novo].sort(porHora); }, `${textoMl(ml)} de água às ${novo.h}.`, ['Desfazer', desfazer]); } finally { anotandoAgua = false; }
  }
  async function salvarAgua() {
    if (!aguaAberta()) return;
    const el = document.getElementById('di-agM'), v = el?.value.trim();
    const ml = v ? lerMl(v) : undefined;
    if (ml === null) { toast(`Quantidade em ml, de ${MIN_ML} a ${MAX_ML} (ex.: 250).`); el.focus(); return; }
    const h = horaDoForm();
    if (!h) return;
    if (aguaCheia()) return;
    await gravar((d) => { d.aguas = trocar(d.aguas, { h, ...(ml ? { ml } : {}) }).sort(porHora); }, ui.ed ? 'Corrigido.' : 'Água anotada.');
  }

  const formGlicemia = () => (glic.ativo() ? glic.formMedicao() : glic.formAtivar());
  function formPressao() {
    return `<div class="card di-gl">${titulo('🫀', ui.ed ? 'pressão' : 'Quanto deu a pressão?')}<form id="f-sd-pressao" class="di-gl-form">${pres.campos(campoHora(rasc('smH') ?? ui.ed?.h ?? (ehHoje() ? agora() : '08:00')))}
      ${botaoSalvar}</form></div>`;
  }
  async function salvarPressao() {
    const p = pres.ler();
    if (!p) return;
    const h = horaDoForm();
    if (!h) return;
    if (!ui.ed && (dadosDe(ui.dia).pressao || []).length >= MAX_PRESSOES) { toast(`Máximo de ${MAX_PRESSOES} medições por dia.`); return; }
    await gravar((d) => { d.pressao = trocar(d.pressao, { h, ...p }).sort((a, b) => a.h.localeCompare(b.h)); }, ui.ed ? 'Corrigido.' : 'Pressão anotada.');
  }

  function formulario() {
    if (ui.abre === 'agua') return formAgua();
    if (ui.abre === 'glicemia') return formGlicemia();
    if (ui.abre === 'pressao') return formPressao();
    if (ui.abre === 'tomei') return formTomei();
    return ui.abre ? formComi() : '';
  }

  // ---------- remédios do dia ----------
  // fora: as doses que já estão no Hora do remédio, no topo ('id|hora'), para não aparecerem duas vezes.
  function doses(fora = new Set()) {
    const D = dosesDoDia(dias(), ui.dia, hoje(), agora()).filter((x) => x.p);
    const L = D.filter((x) => !fora.has(`${x.id}|${x.p}`));
    if (!L.length) return '';
    const feitas = D.filter((x) => x.estado === 'tomado').length;
    // O botão só ganha destaque a partir de 1 h antes do horário (o da noite não chama o toque de manhã).
    const min = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
    const perto = (p) => min(p) - min(agora()) <= 60;
    const linha = (x) => {
      const bt = (h, t, cls = '') => `<button type="button" class="btn small ${cls}" data-act="sdtomar" data-id="${x.id}" data-p="${x.p}" data-h="${h}" aria-label="${t}: ${esc(x.nome)} das ${x.p}">${t}</button>`;
      const acao = x.estado === 'tomado' ? `<button type="button" class="btn small sd-ok" data-act="sddesfazer" data-id="${x.id}" data-p="${x.p}" aria-label="Desmarcar ${esc(x.nome)} das ${x.p}">✓ ${x.h}</button>`
        : x.estado === 'atrasado' ? `${bt('', 'Tomei agora', 'primary')}${bt(x.p, `Tomei às ${x.p}`)}`
          : ehHoje() ? bt('', 'Tomei', perto(x.p) ? 'primary' : '') : bt(x.p, 'Tomei');
      const aviso = x.estado === 'atrasado' ? '<span class="sd-atr">atrasado</span>' : x.estado === 'semRegistro' ? '<span class="muted">sem registro</span>' : '';
      return `<li class="${x.estado}"><b class="sd-h">${x.p}</b><span class="sd-n">${esc(x.nome)}${x.dose ? ` <small class="muted">${esc(x.dose)}</small>` : ''}${aviso ? `<small>${aviso}</small>` : ''}</span><span class="sd-bts">${acao}</span></li>`;
    };
    return `<div class="card sd-doses"><div class="grp-h"><h3>💊 Remédios do dia</h3><span class="count">${feitas} de ${D.length}</span></div><ul class="sd-l">${L.map(linha).join('')}</ul></div>`;
  }

  // ---------- linha do tempo ----------
  // "Arroz (150 g), feijão · 32 g de proteína · 450 kcal"
  const descrever = (r) => [(r.itens || []).map((x, i) => (r.qtd?.[i] ? `${x} (${r.qtd[i]})` : x)).join(', '),
    r.prot !== undefined && `${numero(r.prot)} g de proteína`, r.kcal !== undefined && `${r.kcal.toLocaleString('pt-BR')} kcal`,
    CLASSIFICAVEIS.includes(r.t) && r.saud !== undefined && (r.saud ? '🥗 saudável' : '🍟 não saudável')].filter(Boolean).join(' · ');
  // Total do que foi detalhado no dia; se só parte das refeições tem o valor, diz quantas.
  function totalDoDia(d) {
    const T = totaisRefeicoes(d.refeicoes);
    const um = (x, texto) => (x.n ? `<b>${x.soma.toLocaleString('pt-BR')}</b> ${texto}${x.n < T.n ? ` <span class="muted">(${x.n} de ${T.n} refeições)</span>` : ''}` : '');
    const partes = [um(T.prot, 'g de proteína'), um(T.kcal, 'kcal')].filter(Boolean);
    return partes.length ? `<p class="di-gl-res">Total do dia: ${partes.join(' · ')}</p>` : '';
  }

  // Os cuidados não têm hora gravada: entram juntos, numa linha no fim, e só se desmarcam no bloco.
  function cuidadosFeitos(H = {}) {
    return [H.atividade && 'atividade física', H.preceito && 'preceito', H.banho && (H.meu ? `banho (${H.meu.nome})` : 'banho de ervas')].filter(Boolean).join(', ');
  }
  function linhaDoTempo() {
    const d = dadosDe(ui.dia);
    const cuid = cuidadosFeitos(d.habitos);
    const itens = [
      ...(d.glicemia || []).map((x, i) => ({ k: 'glicemia', i, h: x.h, ico: '🩸', fixo: !glic.ativo(), ...glic.resumoMedicao(x) })),
      ...(d.pressao || []).map((x, i) => ({ k: 'pressao', i, h: x.h, ico: '🫀', ...pres.resumo(x) })),
      ...(d.tomados || []).map((x, i) => ({ k: 'tomados', i, h: x.h, ico: '💊', nome: esc(x.nome), sub: [x.dose, x.p && x.p !== x.h ? `das ${x.p}` : ''].filter(Boolean).map(esc).join(' · ') })),
      ...(d.insulina || []).map((x, i) => ({ k: 'insulina', i, h: x.h || '', ico: '💉', nome: 'Insulina', sub: esc(INSULINAS.find(([t]) => t === x.tipo)?.[1] || ''), valor: `${String(x.u).replace('.', ',')} un.`, fixo: true })),
      ...(d.refeicoes || []).map((x, i) => ({ k: 'refeicoes', i, h: x.h, ico: x.t === 'extra' ? '🍪' : '🍽️', nome: nomeRefeicao(x.t), sub: esc(descrever(x)) })),
      ...(d.puladas || []).map((t, i) => ({ k: 'puladas', i, h: '', ico: '🚫', nome: nomeRefeicao(t), sub: 'não comi', fixo: true })),
      ...(d.aguas || []).map((x, i) => ({ k: 'aguas', i, h: x.h, ico: '💧', nome: 'Água', valor: x.ml ? textoMl(x.ml) : '' })),
      // Dia antigo: a água era um "sim" do dia, sem hora.
      ...(d.habitos?.agua ? [{ k: 'agua', i: 0, h: '', ico: '💧', nome: 'Água', valor: d.habitos.litros ? textoMl(Math.round(d.habitos.litros * 1000)) : '', fixo: true }] : []),
      ...(d.remedio ? [{ k: 'remedio', i: 0, h: '', ico: '💊', nome: 'Tomei os remédios', sub: '', fixo: true }] : []),
      ...(cuid ? [{ h: '', ico: '🌿', nome: 'Cuidados', sub: esc(cuid), fixo: true, soVer: true }] : []),
    ].sort((a, b) => (a.h || '99').localeCompare(b.h || '99'));
    const corpo = itens.length ? `<ul class="sd-l sd-tl">${itens.map((x) => {
      const miolo = `<b class="sd-h">${x.h || '—'}</b><span class="sd-i" aria-hidden="true">${x.ico}</span><span class="sd-n">${x.nome}${x.sub ? `<small class="muted">${x.sub}</small>` : ''}</span>${x.valor ? `<span class="sd-v">${x.valor}</span>` : ''}`;
      return `<li>${x.fixo ? `<div class="sd-lin">${miolo}</div>` : `<button type="button" class="sd-lin" data-act="sdcorrigir" data-k="${x.k}" data-i="${x.i}" aria-label="Corrigir ${x.nome} das ${x.h}">${miolo}</button>`}
        ${x.soVer ? '' : `<button type="button" class="di-gl-x" data-act="sdtirar" data-k="${x.k}" data-i="${x.i}" aria-label="Tirar ${x.nome}${x.h ? ` das ${x.h}` : ''}">×</button>`}</li>`;
    }).join('')}</ul>${itens.some((x) => !x.fixo) ? '<p class="muted di-ac-nota">Toque num registro para corrigir.</p>' : ''}`
      : '<p class="muted di-ac-vazio">Nada anotado ainda. Comece por Cuidados e saúde.</p>';
    if (!itens.length) return '';
    return `<div class="card di-gl"><h3>🕐 ${ehHoje() ? 'Seu dia até agora' : `O dia ${dDM(ui.dia)}`}</h3>${corpo}${totalDoDia(d)}</div>`;
  }

  const hipo = () => { const h = glic.painelHipo(dadosDe(ui.dia)); return h ? `<div class="card di-gl">${h}</div>` : ''; };
  const avisos = () => `${pres.aviso()}${hipo()}`;

  // ---------- salvar ----------
  function horaDoForm() {
    const h = document.getElementById('di-smH')?.value;
    if (!h) toast('Informe a hora.');
    else if (ehHoje() && h > agora()) toast('Essa hora ainda não chegou.');
    else return h;
    return null;
  }
  async function salvarTomei() {
    const h = horaDoForm();
    if (!h) return;
    const ed = ui.ed;
    if (ed) { await gravar((d) => { d.tomados = trocar(d.tomados, { ...ed, h }); }, 'Corrigido.'); return; }
    const L = remediosDoDia(dias(), ui.dia);
    const r = L.find((x) => x.id === (ui.rem || (L.length === 1 ? L[0].id : null)));
    if (!r) { toast('Escolha o remédio.'); return; }
    if ((dadosDe(ui.dia).tomados || []).length >= MAX_TOMADOS) { toast(`Máximo de ${MAX_TOMADOS} doses por dia.`); return; }
    const p = dosePrevistaPerto(dias(), ui.dia, r.id, h);
    if (!p && (dadosDe(ui.dia).tomados || []).some((t) => t.id === r.id && !t.p && t.h === h)) { toast('Essa dose já está anotada.'); return; }
    await gravar((d) => { d.tomados = [...(d.tomados || []), dose(r, h, p)]; }, 'Remédio anotado.');
  }
  const dose = (r, h, p) => ({ id: r.id, nome: r.nome, ...(r.dose ? { dose: r.dose } : {}), ...(p ? { p } : {}), h });
  async function salvarComi() {
    // O tipo é o marcado na tela (a sugestão pela hora pode mudar entre o desenho e o toque em Salvar).
    const t = document.querySelector('[data-act=sdref][aria-pressed=true]')?.dataset.v || refeicaoAtual().t;
    const h = horaDoForm();
    if (!h) return;
    const itens = separar(document.getElementById('di-smTxt')?.value);
    if (t === 'extra' && !itens.length) { toast('Escreva o que você comeu.'); document.getElementById('di-smTxt')?.focus(); return; }
    if (itens.length > MAX_ALIMENTOS) { toast(`Máximo de ${MAX_ALIMENTOS} alimentos por refeição.`); return; }
    if (itens.some((x) => x.length > MAX_ALIMENTO)) { toast('Separe os alimentos por vírgula.'); return; }
    if (!ui.ed && (dadosDe(ui.dia).refeicoes || []).length >= MAX_REFEICOES) { toast(`Máximo de ${MAX_REFEICOES} refeições por dia.`); return; }
    const det = {};
    const qtd = itens.map((x) => qtdDe(x).trim());
    if (qtd.some(Boolean)) det.qtd = qtd;
    for (const [id, k, ler, recado] of [['rfP', 'prot', lerProteina, `Proteína em gramas, até ${MAX_PROTEINA}.`], ['rfK', 'kcal', lerCalorias, `Calorias da refeição, até ${MAX_CALORIAS}.`]]) {
      const v = document.getElementById('di-' + id)?.value.trim();
      if (!v) continue;
      const n = ler(v);
      if (n === null) { toast(recado); document.getElementById('di-' + id).focus(); return; }
      det[k] = n;
    }
    const saud = saudAtual();
    if (CLASSIFICAVEIS.includes(t) && saud !== undefined) det.saud = saud;
    await gravar((d) => { semPulada(d, t); d.refeicoes = trocar(d.refeicoes, { t, h, ...(itens.length ? { itens } : {}), ...det }).sort((a, b) => a.h.localeCompare(b.h)); }, ui.ed ? 'Corrigido.' : t === 'extra' ? 'Extra anotado.' : 'Refeição anotada.');
  }

  const ABRE = { glicemia: 'glicemia', pressao: 'pressao', tomados: 'tomei', aguas: 'agua' };
  const cliques = {
    sdabrir(el) { if (ui.abre === el.dataset.v && !ui.ed) { fechar(); avisar(); } else abrir(el.dataset.v); },
    sdfechar() { fechar(); avisar(); },
    sdrem(el) { ui.rem = el.dataset.v; avisar(); },
    sdref(el) { ui.ref = el.dataset.v; avisar(); },
    sditem(el) {
      const L = separar(textoItens());
      const v = el.dataset.v;
      porRasc('smTxt', (temItem(L, v) ? L.filter((x) => x.toLowerCase() !== v.toLowerCase()) : [...L, v]).join(', '));
      avisar();
    },
    // Com os campos abertos, tocar de novo na mesma quantidade tira.
    sdml(el) { const v = el.dataset.v; if (!aguaAberta()) { aguaNumToque(Number(v)); return; } porRasc('agM', String(rasc('agM') ?? ui.ed?.ml ?? '').trim() === v ? '' : v); avisar(); },
    sdnaocomi(el) {
      const t = el.dataset.v, tirar = !!dadosDe(ui.dia).puladas?.includes(t);
      gravar((d) => { if (tirar) semPulada(d, t); else d.puladas = [...(d.puladas || []), t]; }, tirar ? 'Desmarcado.' : 'Anotado: não comi.');
    },
    // null: a pessoa tirou a classificação (tocou de novo na marcada).
    sdsaud(el) { const v = el.dataset.v === '1'; porRasc('rfS', saudAtual() === v ? null : v); avisar(); },
    sddet() { ui.det = true; avisar(); },
    // Repete também a classificação e o detalhe, aberto para a pessoa conferir.
    sdrepetir() {
      const u = ultimaRefeicao(dias(), ui.dia, refeicaoAtual().t);
      if (u) {
        porRasc('smTxt', u.itens.join(', '));
        u.itens.forEach((x, i) => { if (u.qtd?.[i]) porRasc(chaveQtd(x), u.qtd[i]); });
        if (u.prot !== undefined) porRasc('rfP', numero(u.prot));
        if (u.kcal !== undefined) porRasc('rfK', String(u.kcal));
        if (u.saud !== undefined) porRasc('rfS', u.saud);
        ui.det = temDetalhe(u) || ui.det;
      }
      avisar();
    },
    sdtomar(el) {
      const r = remediosDoDia(dias(), ui.dia).find((x) => x.id === el.dataset.id);
      if (!r) return;
      const { p } = el.dataset, h = el.dataset.h || agora();
      if ((dadosDe(ui.dia).tomados || []).length >= MAX_TOMADOS) { toast(`Máximo de ${MAX_TOMADOS} doses por dia.`); return; }
      glic.gravar(ui.dia, (d) => { d.tomados = [...(d.tomados || []).filter((t) => !(t.id === r.id && t.p === p)), dose(r, h, p)].sort((a, b) => a.h.localeCompare(b.h)); });
    },
    sddesfazer(el) {
      const { id, p } = el.dataset;
      glic.gravar(ui.dia, (d) => { d.tomados = (d.tomados || []).filter((t) => !(t.id === id && t.p === p)); if (!d.tomados.length) delete d.tomados; });
    },
    sdcorrigir(el) {
      const { k, i } = el.dataset;
      const x = dadosDe(ui.dia)[k]?.[Number(i)];
      if (!x) return;
      abrir(ABRE[k] || 'comi', x);
      if (k === 'glicemia') glic.corrigir(x);
      document.querySelector('.sd-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
    sdtirar(el) {
      const { k } = el.dataset, i = Number(el.dataset.i);
      if (ui.ed) fechar();   // a correção aberta pode ser deste registro
      if (k === 'glicemia') { glic.tirarMedicao(i); return; }
      glic.gravar(ui.dia, (d) => {
        if (k === 'remedio') { delete d.remedio; return; }
        if (k === 'agua') { const { agua, litros, ...resto } = d.habitos || {}; d.habitos = resto; return; }
        d[k] = (d[k] || []).filter((_, j) => j !== i);
        if (!d[k].length) delete d[k];
      });
    },
  };
  const mudancas = { sdhora() { avisar(); }, sdtxt() { avisar(); } };
  const FORMS = { 'f-sd-tomei': salvarTomei, 'f-sd-comi': salvarComi, 'f-sd-pressao': salvarPressao, 'f-sd-agua': salvarAgua };
  const enviar = (form) => FORMS[form.id]?.();
  return { anotarRefeicao, blocos, formulario, avisos, doses, linhaDoTempo, fechar, enviar, cliques, mudancas };
}
