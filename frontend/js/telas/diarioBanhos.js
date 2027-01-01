// Diário → Meus banhos: a lista de banhos da pessoa (título e até MAX_ERVAS_BANHO ervas), para escolher no bloco Banho ou anotar
// para tomar. Vale de hoje em diante, como os remédios: o dia guarda a cópia do banho, então editar ou excluir não muda o que passou.

import { estado, avisar, salvarDiaDiario } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { MAX_ERVAS_BANHO, MAX_BANHOS, MAX_NOME_BANHO, MAX_NOME_ERVA, AVISO_QUENTE, TEMPERATURAS, ERVAS_SUGESTOES, temperaturaDaErva, banhosEm } from '/shared/diario.js';
import { ui, copia, dadosDe, salvar } from './diarioComum.js';

// id: banho aberto ('' = novo; null = nenhum); ervas: as do formulário; tirar: pedindo a confirmação.
const bn = { id: null, ervas: [], tirar: false };
const CAMPOS = ['bnNome', 'bnErva'];
export const lista = () => banhosEm(estado.diario?.dias, hoje());
const rasc = (k) => ui.rasc[ui.dia]?.[k] ?? '';
const tirarRasc = (...L) => L.forEach((k) => { if (ui.rasc[ui.dia]) delete ui.rasc[ui.dia][k]; });
const igual = (a, b) => a.toLowerCase() === b.toLowerCase();
export function limpar() { Object.assign(bn, { id: null, ervas: [], tirar: false }); tirarRasc(...CAMPOS); }

export const avisoQuente = (ervas) => (ervas.some((e) => temperaturaDaErva(e) === 'quente') ? `<p class="di-aviso">⚠️ ${AVISO_QUENTE}</p>` : '');

function form(b) {
  const cheio = bn.ervas.length >= MAX_ERVAS_BANHO;
  const chip = (e, i) => { const t = temperaturaDaErva(e); return `<span class="di-erva di-t-${t || 'x'}">${esc(e)}${t ? ` <small>${TEMPERATURAS[t][0]}</small>` : ''}<button type="button" data-act="dibntira" data-i="${i}" aria-label="Tirar ${esc(e)}">×</button></span>`; };
  return `<form id="f-sd-banho" class="card di-gl di-gl-form"><h3>${b ? 'Editar banho' : 'Novo banho'}</h3>
    <label class="field">Título<input type="text" id="di-bnNome" data-diario="bnNome" maxlength="${MAX_NOME_BANHO}" value="${esc(ui.rasc[ui.dia]?.bnNome ?? b?.nome ?? '')}" placeholder="Ex.: Banho de limpeza" autocomplete="off"></label>
    <p class="di-rot">Ervas <span class="muted">(${bn.ervas.length} de ${MAX_ERVAS_BANHO})</span></p>
    ${bn.ervas.length ? `<div class="di-ervas">${bn.ervas.map(chip).join('')}</div>` : ''}${avisoQuente(bn.ervas)}
    ${cheio ? '' : `<div class="di-add"><input type="text" id="di-bnErva" data-diario="bnErva" list="di-bn-lista" maxlength="200" value="${esc(rasc('bnErva'))}" placeholder="Ex.: alecrim, arruda" aria-label="Erva" autocomplete="off"><button type="button" class="btn small" data-act="dibnpoe">Adicionar</button></div><datalist id="di-bn-lista">${ERVAS_SUGESTOES.map((e) => `<option value="${esc(e)}">`).join('')}</datalist>`}
    <div class="di-gl-bts"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="dibnfechar">Cancelar</button></div>
    ${!b ? '' : bn.tirar ? `<p class="di-aviso">Excluir <b>${esc(b.nome)}</b>? Os dias em que você já tomou ou anotou este banho não mudam.</p>
      <div class="di-gl-bts"><button type="button" class="btn danger" data-act="dibnexcluir" data-v="sim">Excluir</button><button type="button" class="btn" data-act="dibnexcluir" data-v="nao">Voltar</button></div>`
    : '<button type="button" class="btn link small di-gl-parar" data-act="dibnexcluir" data-v="pedir">Excluir banho</button>'}</form>`;
}

// painel: o banho anotado para o dia (as ervas avulsas e Banho tomado), só em dia comum; na gira, ele é o passo do Registro.
export function render(gira, painel) {
  const L = lista(), aberto = bn.id ? L.find((b) => b.id === bn.id) : null, quando = ui.dia === hoje() ? 'hoje' : `em ${dDM(ui.dia)}`;
  const itens = L.map((b) => `<li><button type="button" class="sd-lin" data-act="dibnabrir" data-v="${b.id}" aria-expanded="${bn.id === b.id}"><span class="sd-n">${esc(b.nome)}<small class="muted">${esc(b.ervas.join(', '))}</small></span><span class="sd-ed">Editar</span></button>
    ${gira ? '' : `<button type="button" class="btn small di-bn-vou" data-act="dibnvou" data-v="${b.id}" aria-label="Anotar ${esc(b.nome)} para tomar">Vou tomar</button>`}</li>`).join('');
  return `<div class="card di-gl"><div class="grp-h"><h2>🛁 Meus banhos</h2>${L.length ? `<span class="count">${L.length}</span>` : ''}</div>
    <p class="muted di-ac-nota">Cadastre os seus banhos e escolha na lista quando tocar em Banho, no seu dia.${gira || !L.length ? '' : ' <b>Vou tomar</b> deixa anotado até você tomar.'}</p>
    ${L.length ? `<ul class="sd-l">${itens}</ul>` : '<p class="muted di-ac-vazio">Nenhum banho cadastrado.</p>'}
    ${bn.id !== '' && !aberto && L.length < MAX_BANHOS ? '<button type="button" class="btn primary di-mais" data-act="dibnabrir" data-v="">＋ Cadastrar banho</button>' : ''}</div>
    ${bn.id === '' || aberto ? form(aberto) : ''}
    ${gira ? '' : `<div class="card di-gl"><h3>🌿 Banho para tomar ${quando}</h3>${painel}</div>`}`;
}

// No bloco Banho: a lista para escolher. O banho do dia que foi editado ou excluído depois continua aparecendo.
export function escolha(H) {
  const L = lista(), M = H.meu, atual = M && L.find((b) => igual(b.nome, M.nome) && b.ervas.join() === M.ervas.join());
  if (!L.length && !M) return '<button type="button" class="btn link small di-mais" data-act="sdsec" data-v="banhos">＋ Cadastrar em Meus banhos</button>';
  return `<label class="field">Meus banhos<select data-act="dihabmeu"><option value="">—</option>${M && !atual ? `<option value="dia" selected>${esc(M.nome)} (como foi anotado)</option>` : ''}
    ${L.map((b) => `<option value="${b.id}" ${b === atual ? 'selected' : ''}>${esc(b.nome)}</option>`).join('')}</select></label>
    ${M ? `<p class="muted di-hab-ervas">Ervas: ${esc(M.ervas.join(', '))}</p>${avisoQuente(M.ervas)}` : ''}`;
}

// Põe o que está no campo (dá para escrever várias, separadas por vírgula) → false se não couber.
function porErvas() {
  const novas = (document.getElementById('di-bnErva')?.value || '').split(/[,;]/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean), L = [...bn.ervas];
  for (const e of novas) if (!L.some((x) => igual(x, e))) L.push(e);
  if (L.some((e) => e.length > MAX_NOME_ERVA)) { toast('Separe as ervas por vírgula.'); return false; }
  if (L.length > MAX_ERVAS_BANHO) { toast(`Máximo de ${MAX_ERVAS_BANHO} ervas por banho.`); return false; }
  bn.ervas = L;
  tirarRasc('bnErva');
  return true;
}
// Um envio de cada vez: dois toques em Salvar cadastravam em dobro.
let enviando = false;
async function gravar(L, aviso) {
  if (enviando) return;
  enviando = true;
  try {
    const d = copia(dadosDe(hoje()));
    d.meusBanhos = L;
    if (await salvarDiaDiario(hoje(), d)) { limpar(); toast(aviso); avisar(); }
  } finally { enviando = false; }
}
export async function enviar() {
  const nome = (document.getElementById('di-bnNome')?.value || '').replace(/\s+/g, ' ').trim(), L = lista();
  if (!porErvas()) return;
  const falta = !nome ? ['Escreva o título do banho.', 'di-bnNome'] : L.some((b) => b.id !== bn.id && igual(b.nome, nome)) ? ['Você já tem um banho com este título.', 'di-bnNome'] : !bn.ervas.length ? ['Coloque pelo menos uma erva.', 'di-bnErva'] : null;
  if (falta) { avisar(); toast(falta[0]); document.getElementById(falta[1])?.focus(); return; }
  document.activeElement?.blur();
  const b = { id: bn.id || Math.random().toString(36).slice(2, 10) || 'b1', nome, ervas: bn.ervas };
  await gravar(bn.id ? L.map((x) => (x.id === bn.id ? b : x)) : [...L, b], 'Banho salvo.');
}

export const cliques = {
  dibnabrir(el) {
    const id = el.dataset.v, fechou = bn.id === id;
    limpar();
    if (!fechou) { bn.id = id; bn.ervas = [...(lista().find((b) => b.id === id)?.ervas || [])]; }
    avisar();
    document.getElementById('f-sd-banho')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },
  dibnfechar() { limpar(); avisar(); },
  dibnpoe() { if (porErvas()) { avisar(); document.getElementById('di-bnErva')?.focus(); } },
  dibntira(el) { bn.ervas = bn.ervas.filter((_, i) => i !== Number(el.dataset.i)); avisar(); },
  dibnexcluir(el) {
    if (el.dataset.v === 'sim') { gravar(lista().filter((b) => b.id !== bn.id), 'Banho excluído.'); return; }
    bn.tirar = el.dataset.v === 'pedir';
    avisar();
  },
  // Só troca o banho que a própria pessoa anotou e ainda não tomou: o do guia, o do Orientador e o já tomado ficam.
  dibnvou(el) {
    const b = lista().find((x) => x.id === el.dataset.v), B = dadosDe(ui.dia).banho;
    if (!b) return;
    if (B && (B.feito || B.origem !== 'proprio')) { toast('Este dia já tem um banho anotado. Veja aqui embaixo.'); return; }
    salvar((d) => { d.banho = { nome: b.nome, ervas: b.ervas, feito: false, origem: 'proprio' }; }).then((ok) => { if (ok) toast(`${b.nome}: anotado para tomar. 🌿`); });
  },
};
export const mudancas = {
  // Meus banhos, orixá ou ervas avulsas: um só.
  dihabmeu(t) {
    if (t.value === 'dia') return;
    const b = lista().find((x) => x.id === t.value);
    salvar((d) => {
      const h = d.habitos = { ...(d.habitos || {}) };
      if (!b) { delete h.meu; return; }
      h.meu = { nome: b.nome, ervas: b.ervas };
      delete h.orixa; delete h.ervas;
    });
  },
};
