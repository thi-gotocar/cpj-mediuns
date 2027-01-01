// Diário → Meus banhos → Minhas ervas: o catálogo da pessoa (nome e características), escrito uma vez e usado em todos os banhos.
// Guardado como os banhos: a lista inteira no dia em que muda, valendo dali em diante (ervasEm em shared/diario.js).

import { estado, avisar, salvarDiaDiario } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { MAX_NOME_ERVA, MAX_NOTA_ERVA, MAX_MINHAS_ERVAS, TEMPERATURAS, temperaturaDaErva, lerErvas, juntarErvas, banhosEm, ervasEm } from '/shared/diario.js';
import { ui, copia, dadosDe } from './diarioComum.js';

// nome: erva aberta ('' = nova; null = nenhuma); tirar: pedindo a confirmação.
const ce = { nome: null, tirar: false };
const igual = (a, b) => a.toLowerCase() === b.toLowerCase();
export const catalogo = () => ervasEm(estado.diario?.dias, hoje());
const meusBanhos = () => banhosEm(estado.diario?.dias, hoje());
export function limpar() { Object.assign(ce, { nome: null, tirar: false }); ['ceNome', 'ceNota'].forEach((k) => { if (ui.rasc[ui.dia]) delete ui.rasc[ui.dia][k]; }); }
export const ERVA_LONGA = `O nome da erva pode ter até ${MAX_NOME_ERVA} letras. Escreva só o nome.`;
export const cabem = (L) => { if (L.length <= MAX_MINHAS_ERVAS) return true; toast(`Máximo de ${MAX_MINHAS_ERVAS} ervas no catálogo.`); return false; };
export const temperatura = (e) => { const t = temperaturaDaErva(e); return t ? ` <small class="di-bn-t di-t-${t}">${TEMPERATURAS[t][0]}</small>` : ''; };

// Um envio de cada vez: dois toques em Salvar cadastravam em dobro. muda(d) altera o dia de hoje, onde as listas ficam.
let enviando = false;
export async function gravar(muda, aviso, fechar) {
  if (enviando) return;
  enviando = true;
  try {
    const d = copia(dadosDe(hoje()));
    muda(d);
    if (await salvarDiaDiario(hoje(), d)) { fechar(); toast(aviso); avisar(); }
  } finally { enviando = false; }
}

function form(e) {
  const r = ui.rasc[ui.dia] || {}, usos = e ? meusBanhos().filter((b) => b.ervas.some((x) => igual(x, e.nome))).map((b) => b.nome) : [];
  const fim = !e ? '' : usos.length ? `<p class="muted di-ac-nota">Usada em: ${esc(usos.join(', '))}. Para excluir, tire a erva ${usos.length > 1 ? 'desses banhos' : 'desse banho'} antes.</p>`
    : ce.tirar ? `<p class="di-aviso">Excluir <b>${esc(e.nome)}</b> do catálogo?</p>
      <div class="di-gl-bts"><button type="button" class="btn danger" data-act="dicetirar" data-v="sim">Excluir</button><button type="button" class="btn" data-act="dicetirar" data-v="nao">Voltar</button></div>`
    : '<button type="button" class="btn link small di-gl-parar" data-act="dicetirar" data-v="pedir">Excluir erva</button>';
  return `<form id="f-sd-erva" class="card di-gl di-gl-form"><h3>${e ? 'Editar erva' : 'Nova erva'}</h3>
    <label class="field">Nome<input type="text" id="di-ceNome" data-diario="ceNome" maxlength="900" value="${esc(r.ceNome ?? e?.nome ?? '')}" placeholder="Ex.: Boldo-branco" autocomplete="off"></label>
    <label class="field">Características<textarea id="di-ceNota" data-diario="ceNota" rows="4" maxlength="${MAX_NOTA_ERVA}" placeholder="Para que serve, por que usar (opcional)">${esc(r.ceNota ?? e?.nota ?? '')}</textarea></label>
    ${e ? '' : '<p class="muted di-ac-nota">Tem um texto pronto? Cole no Nome, no formato “erva: características”. Com uma por linha, entram todas.</p>'}
    <div class="di-gl-bts"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="dicefechar">Cancelar</button></div>${fim}</form>`;
}

export function render() {
  const L = catalogo(), aberta = ce.nome ? L.find((e) => igual(e.nome, ce.nome)) : null;
  return `<div class="card di-gl"><div class="grp-h"><h2>🌿 Minhas ervas</h2>${L.length ? `<span class="count">${L.length}</span>` : ''}</div>
    <p class="muted di-ac-nota">Escreva as características uma vez: elas aparecem em todo banho que usar a erva.</p>
    ${L.length ? `<ul class="sd-l di-ce-l" data-rolar="6.4">${L.map((e) => `<li><button type="button" class="sd-lin" data-act="diceabrir" data-v="${esc(e.nome)}" aria-expanded="${aberta === e}"><span class="sd-n">${esc(e.nome)}${temperatura(e.nome)}<small class="muted di-ce-n">${esc(e.nota || 'Sem características')}</small></span><span class="sd-ed">Editar</span></button></li>`).join('')}</ul>` : ''}
    ${ce.nome !== '' && !aberta && L.length < MAX_MINHAS_ERVAS ? '<button type="button" class="btn di-mais" data-act="diceabrir" data-v="">＋ Cadastrar erva</button>' : ''}</div>
    ${ce.nome === '' || aberta ? form(aberta) : ''}`;
}

const guardar = (L, aviso, B) => cabem(L) && gravar((d) => { d.minhasErvas = L; if (B) d.meusBanhos = B; }, aviso, limpar);
export async function enviar() {
  const campo = document.getElementById('di-ceNome'), lidas = lerErvas(campo?.value), L = catalogo();
  const nome = lidas[0]?.nome || '', nota = document.getElementById('di-ceNota')?.value.trim() || lidas[0]?.nota || '';
  const falta = !nome ? 'Escreva o nome da erva.' : lidas.length > 1 ? 'Escreva uma erva por vez.' : nome.length > MAX_NOME_ERVA ? ERVA_LONGA
    : L.some((e) => igual(e.nome, nome) && !igual(e.nome, ce.nome)) ? 'Esta erva já está no catálogo.' : '';
  if (falta) { toast(falta); campo?.focus(); return; }
  document.activeElement?.blur();
  const nova = { nome, nota: nota.slice(0, MAX_NOTA_ERVA) };
  if (!ce.nome) { await guardar([...L, nova], 'Erva salva.'); return; }
  // Mudou o nome: muda também nos banhos da lista.
  const B = nome === ce.nome ? null : meusBanhos().map((b) => ({ ...b, ervas: b.ervas.map((e) => (igual(e, ce.nome) ? nome : e)) }));
  await guardar(L.map((e) => (igual(e.nome, ce.nome) ? nova : e)), 'Erva salva.', B);
}
// Colado no Nome: uma erva preenche os dois campos; várias entram direto no catálogo → true se tratou.
export function colar(t) {
  const E = lerErvas(t);
  if (E.length > 1 && !ce.nome) {
    if (E.some((e) => e.nome.length > MAX_NOME_ERVA)) { toast(ERVA_LONGA); return true; }
    guardar(juntarErvas(catalogo(), E), `${E.length} ervas no catálogo.`);
    return true;
  }
  if (E.length !== 1 || !E[0].nota) return false;
  Object.assign(ui.rasc[ui.dia] ||= {}, { ceNome: E[0].nome, ceNota: E[0].nota.slice(0, MAX_NOTA_ERVA) });
  avisar();
  return true;
}

export const cliques = {
  diceabrir(el) {
    const n = el.dataset.v, fechou = ce.nome === n;
    limpar();
    if (!fechou) ce.nome = n;
    avisar();
    document.getElementById('f-sd-erva')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },
  dicefechar() { limpar(); avisar(); },
  dicetirar(el) {
    if (el.dataset.v === 'sim') { guardar(catalogo().filter((e) => !igual(e.nome, ce.nome)), 'Erva excluída.'); return; }
    ce.tirar = el.dataset.v === 'pedir';
    avisar();
  },
};
