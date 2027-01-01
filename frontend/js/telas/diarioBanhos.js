// Diário → Meus banhos: a lista de banhos da pessoa (título e até MAX_ERVAS_BANHO ervas), para escolher no bloco Banho ou anotar
// para tomar. Vale de hoje em diante, como os remédios: o dia guarda a cópia do banho, então editar ou excluir não muda o que passou.

import { estado, avisar } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { MAX_ERVAS_BANHO, MAX_BANHOS, MAX_NOME_BANHO, MAX_NOME_ERVA, MAX_NOTA_ERVA, lerErvas, ORIXAS_BANHO, AVISO_QUENTE, ERVAS_SUGESTOES, temperaturaDaErva, banhosEm, juntarErvas, escolherBanho } from '/shared/diario.js';
import { ui, dadosDe, salvar } from './diarioComum.js';
import * as ervas from './diarioErvas.js';

// id: banho aberto ('' = novo; null = nenhum); ervas: as do formulário; notas: nome em minúsculas → características escritas aqui; tirar: pedindo a confirmação.
const bn = { id: null, ervas: [], notas: {}, tirar: false };
let ervasEm = null;   // dia em que se escolheu "Escolher as ervas", ainda sem nenhuma
const CAMPOS = ['bnNome', 'bnErva'];
export const lista = () => banhosEm(estado.diario?.dias, hoje());
const rasc = (k) => ui.rasc[ui.dia]?.[k] ?? '';
const tirarRasc = (...L) => L.forEach((k) => { if (ui.rasc[ui.dia]) delete ui.rasc[ui.dia][k]; });
const igual = (a, b) => a.toLowerCase() === b.toLowerCase();
export function limpar() { Object.assign(bn, { id: null, ervas: [], notas: {}, tirar: false }); ervasEm = null; tirarRasc(...CAMPOS); ervas.limpar(); }

export const avisoQuente = (ervas) => (ervas.some((e) => temperaturaDaErva(e) === 'quente') ? `<p class="di-aviso">⚠️ ${AVISO_QUENTE}</p>` : '');

// As características de cada erva (do catálogo), para ler: fechado até a pessoa tocar.
function porques(b) {
  const C = ervas.catalogo(), L = b.ervas.map((e) => C.find((x) => igual(x.nome, e))).filter((e) => e?.nota);
  return L.length ? `<details class="di-bn-pq"><summary>Características das ervas</summary><ul>${L.map((e) => `<li><b>${esc(e.nome)}</b>: ${esc(e.nota)}</li>`).join('')}</ul></details>` : '';
}
// O que está escrito nos campos do formulário aberto, antes de redesenhar ou salvar.
function guardarNotas() {
  document.querySelectorAll(`#f-sd-banho[data-b="${bn.id}"] textarea[data-e]`).forEach((t) => { bn.notas[t.dataset.e] = t.value; });
}

function form(b) {
  guardarNotas();
  const cheio = bn.ervas.length >= MAX_ERVAS_BANHO;
  // A erva que já tem características no catálogo só as mostra; sem, dá para escrever aqui.
  const C = ervas.catalogo();
  const erva = (e, i) => {
    const k = e.toLowerCase(), nota = C.find((x) => igual(x.nome, e))?.nota;
    return `<div class="di-bn-e"><span class="di-erva di-t-${temperaturaDaErva(e) || 'x'}">${esc(e)}${ervas.temperatura(e)}<button type="button" data-act="dibntira" data-i="${i}" aria-label="Tirar ${esc(e)}">×</button></span>
      ${nota ? `<p class="muted di-bn-n">${esc(nota)}</p>` : `<textarea rows="${bn.notas[k] ? 4 : 1}" maxlength="${MAX_NOTA_ERVA}" data-e="${esc(k)}" placeholder="Características (opcional)" aria-label="Características de ${esc(e)}">${esc(bn.notas[k] || '')}</textarea>`}</div>`;
  };
  const doCatalogo = C.filter((e) => !bn.ervas.some((x) => igual(x, e.nome)));
  return `<form id="f-sd-banho" data-b="${bn.id}" class="card di-gl di-gl-form"><h3>${b ? 'Editar banho' : 'Novo banho'}</h3>
    <label class="field">Título<input type="text" id="di-bnNome" data-diario="bnNome" maxlength="${MAX_NOME_BANHO}" value="${esc(ui.rasc[ui.dia]?.bnNome ?? b?.nome ?? '')}" placeholder="Ex.: Banho de limpeza" autocomplete="off"></label>
    <p class="di-rot">Ervas <span class="muted">(${bn.ervas.length} de ${MAX_ERVAS_BANHO})</span></p>
    ${bn.ervas.length ? `<div class="di-bn-es">${bn.ervas.map(erva).join('')}</div>` : ''}${avisoQuente(bn.ervas)}
    ${!cheio && doCatalogo.length ? `<select data-act="dibnescolhe" aria-label="Escolher das minhas ervas"><option value="">＋ Escolher das minhas ervas…</option>${doCatalogo.map((e) => `<option value="${esc(e.nome)}">${esc(e.nome)}</option>`).join('')}</select>` : ''}
    ${cheio ? '' : `<div class="di-add"><input type="text" id="di-bnErva" data-diario="bnErva" list="di-bn-lista" maxlength="900" value="${esc(rasc('bnErva'))}" placeholder="Nova erva" aria-label="Nova erva" autocomplete="off"><button type="button" class="btn small" data-act="dibnpoe">Adicionar</button></div><datalist id="di-bn-lista">${ERVAS_SUGESTOES.map((e) => `<option value="${esc(e)}">`).join('')}</datalist>`}
    <div class="di-gl-bts"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="dibnfechar">Cancelar</button></div>
    ${!b ? '' : bn.tirar ? `<p class="di-aviso">Excluir <b>${esc(b.nome)}</b>? Os dias em que você já tomou ou anotou este banho não mudam.</p>
      <div class="di-gl-bts"><button type="button" class="btn danger" data-act="dibnexcluir" data-v="sim">Excluir</button><button type="button" class="btn" data-act="dibnexcluir" data-v="nao">Voltar</button></div>`
    : '<button type="button" class="btn link small di-gl-parar" data-act="dibnexcluir" data-v="pedir">Excluir banho</button>'}</form>`;
}

// O banho da lista que já está anotado para tomar no dia aberto.
const vaiTomar = (b, B) => !!B?.nome && !B.feito && !B.pulado && igual(B.nome, b.nome) && B.ervas.join() === b.ervas.join();

// B: o banho anotado no dia aberto. Na gira não há Vou tomar: o banho do dia é o do guia, no Registro.
export function render(gira, B) {
  const L = lista(), aberto = bn.id ? L.find((b) => b.id === bn.id) : null;
  const vou = (b) => { const on = vaiTomar(b, B); return `<button type="button" class="btn small di-bn-vou" data-act="dibnvou" data-v="${b.id}" aria-pressed="${on}" aria-label="${esc(b.nome)}: vou tomar">${on ? '✓ Anotado' : 'Vou tomar'}</button>`; };
  const itens = L.map((b) => `<li><button type="button" class="sd-lin" data-act="dibnabrir" data-v="${b.id}" aria-expanded="${bn.id === b.id}"><span class="sd-n">${esc(b.nome)}<small class="muted">${esc(b.ervas.join(', '))}</small></span><span class="sd-ed">Editar</span></button>${gira ? '' : vou(b)}${porques(b)}</li>`).join('');
  const nota = gira || !L.length ? 'Cadastre uma vez e escolha na lista ao tocar em Banho.' : `<b>Vou tomar</b> deixa o banho anotado ${ui.dia === hoje() ? 'no seu dia' : `em ${dDM(ui.dia)}`}, até você marcar <b>Tomei</b>.`;
  return `<div class="card di-gl"><div class="grp-h"><h2>🛁 Meus banhos</h2>${L.length ? `<span class="count">${L.length}</span>` : ''}</div>
    <p class="muted di-ac-nota">${nota}</p>
    ${L.length ? `<ul class="sd-l">${itens}</ul>` : ''}
    ${bn.id !== '' && !aberto && L.length < MAX_BANHOS ? '<button type="button" class="btn primary di-mais" data-act="dibnabrir" data-v="">＋ Cadastrar banho</button>' : ''}</div>
    ${bn.id === '' || aberto ? form(aberto) : ervas.render()}`;
}

export const comErvas = (H) => !H.meu && !H.orixa && (!!H.ervas?.length || ervasEm === ui.dia);
// No bloco Banho, uma lista só: os meus banhos, os de orixá ou as ervas avulsas. O banho do dia que foi editado ou
// excluído depois continua aparecendo.
export function escolha(H) {
  const L = lista(), M = H.meu, atual = M && L.find((b) => igual(b.nome, M.nome) && b.ervas.join() === M.ervas.join());
  const op = (v, t, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(t)}</option>`;
  const meus = `${M && !atual ? op('dia', `${M.nome} (como foi anotado)`, true) : ''}${L.map((b) => op(`m:${b.id}`, b.nome, b === atual)).join('')}`;
  return `<label class="field">Qual banho?<select data-act="dihabqual"><option value="">Escolher (opcional)</option>${meus ? `<optgroup label="Meus banhos">${meus}</optgroup>` : ''}
    <optgroup label="Banho de orixá">${ORIXAS_BANHO.map((o) => op(`o:${o}`, o, o === H.orixa)).join('')}</optgroup>
    <optgroup label="Outro">${op('e', 'Escolher as ervas', comErvas(H))}</optgroup></select></label>
    ${M ? `<p class="muted di-hab-ervas">Ervas: ${esc(M.ervas.join(', '))}</p>${avisoQuente(M.ervas)}${porques(M)}` : ''}
    ${meus ? '' : '<button type="button" class="btn link small di-mais" data-act="sdsec" data-v="banhos">＋ Cadastrar em Meus banhos</button>'}`;
}

// Colar uma erva com explicação, ou uma lista com uma por linha: em Meus banhos já entram com as características; no banho da gira, só os nomes.
document.addEventListener('paste', (e) => {
  const el = e.target, t = e.clipboardData?.getData('text');
  if (!t || !['di-bnErva', 'di-erva', 'di-ceNome'].includes(el?.id)) return;
  if (el.id === 'di-ceNome') { if (ervas.colar(t)) e.preventDefault(); return; }
  const E = lerErvas(t);
  if (el.id === 'di-bnErva') {
    if (!E.some((x) => x.nota) && E.length < 2) return;
    e.preventDefault();
    if (porErvas(t)) avisar();
    return;
  }
  e.preventDefault();
  el.setRangeText(E.map((x) => x.nome).join(', '), el.selectionStart, el.selectionEnd, 'end');
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
// Põe o texto (o do campo ou o colado) → false se não couber. Não troca as características já escritas.
function porErvas(t = document.getElementById('di-bnErva')?.value) {
  guardarNotas();
  const novas = lerErvas(t), L = [...bn.ervas];
  for (const { nome } of novas) if (!L.some((x) => igual(x, nome))) L.push(nome);
  if (L.some((e) => e.length > MAX_NOME_ERVA)) { toast(ervas.ERVA_LONGA); return false; }
  if (L.length > MAX_ERVAS_BANHO) { toast(`Máximo de ${MAX_ERVAS_BANHO} ervas por banho.`); return false; }
  bn.ervas = L;
  for (const { nome, nota } of novas) bn.notas[nome.toLowerCase()] ||= nota.slice(0, MAX_NOTA_ERVA);
  tirarRasc('bnErva');
  return true;
}
export async function enviar() {
  const nome = (document.getElementById('di-bnNome')?.value || '').replace(/\s+/g, ' ').trim(), L = lista();
  if (!porErvas()) return;
  const falta = !nome ? ['Escreva o título do banho.', 'di-bnNome'] : L.some((b) => b.id !== bn.id && igual(b.nome, nome)) ? ['Você já tem um banho com este título.', 'di-bnNome'] : !bn.ervas.length ? ['Coloque pelo menos uma erva.', 'di-bnErva'] : null;
  if (falta) { avisar(); toast(falta[0]); document.getElementById(falta[1])?.focus(); return; }
  document.activeElement?.blur();
  const b = { id: bn.id || Math.random().toString(36).slice(2, 10) || 'b1', nome, ervas: bn.ervas };
  // As ervas do banho entram no catálogo, com as características escritas aqui.
  const E = juntarErvas(ervas.catalogo(), bn.ervas.map((e) => ({ nome: e, nota: (bn.notas[e.toLowerCase()] || '').trim() })));
  if (!ervas.cabem(E)) return;
  await ervas.gravar((d) => { d.meusBanhos = bn.id ? L.map((x) => (x.id === bn.id ? b : x)) : [...L, b]; d.minhasErvas = E; }, 'Banho salvo.', limpar);
}

export const cliques = {
  ...ervas.cliques,
  dibnabrir(el) {
    const id = el.dataset.v, fechou = bn.id === id;
    limpar();
    if (!fechou) { bn.id = id; bn.ervas = [...(lista().find((b) => b.id === id)?.ervas || [])]; }
    avisar();
    document.getElementById('f-sd-banho')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },
  dibnfechar() { limpar(); avisar(); },
  dibnpoe() { if (porErvas()) { avisar(); document.getElementById('di-bnErva')?.focus(); } },
  dibntira(el) { guardarNotas(); delete bn.notas[bn.ervas[Number(el.dataset.i)]?.toLowerCase()]; bn.ervas = bn.ervas.filter((_, i) => i !== Number(el.dataset.i)); avisar(); },
  dibnexcluir(el) {
    if (el.dataset.v === 'sim') { const L = lista().filter((b) => b.id !== bn.id), E = ervas.catalogo(); ervas.gravar((d) => { d.meusBanhos = L; d.minhasErvas = E; }, 'Banho excluído.', limpar); return; }
    bn.tirar = el.dataset.v === 'pedir';
    avisar();
  },
  // Anota ou tira do dia. Só troca o banho que a própria pessoa anotou e ainda não tomou: o do guia, o do Orientador e o tomado ficam.
  dibnvou(el) {
    const b = lista().find((x) => x.id === el.dataset.v), B = dadosDe(ui.dia).banho;
    if (!b) return;
    if (vaiTomar(b, B)) { salvar((d) => { delete d.banho; }).then((ok) => { if (ok) toast(`${b.nome}: tirado do dia.`); }); return; }
    if (B?.feito) { toast('O banho deste dia já foi tomado.'); return; }
    if (B && !B.pulado && B.origem !== 'proprio') { toast('Este dia já tem um banho para tomar. Marque Tomei ou Não vou tomar antes.'); return; }
    salvar((d) => { d.banho = { nome: b.nome, ervas: b.ervas, feito: false, origem: 'proprio' }; }).then((ok) => { if (ok) toast(`${b.nome}: anotado para tomar. 🌿`); });
  },
};
export const mudancas = {
  dibnescolhe(t) { if (t.value && porErvas(t.value)) avisar(); },
  dihabqual(t) {
    const v = t.value, meu = v.startsWith('m:') ? lista().find((b) => b.id === v.slice(2)) : undefined;
    if (v === 'dia') return;
    ervasEm = v === 'e' ? ui.dia : null;
    salvar((d) => escolherBanho(d, { meu, orixa: v.startsWith('o:') ? v.slice(2) : undefined })).then((ok) => { if (ok) avisar(); });
  },
};
