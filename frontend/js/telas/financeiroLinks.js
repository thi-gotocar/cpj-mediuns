// Financeiro → Links do ASAAS: os links de pagamento (/c/) cadastrados nas duas contas, só para consulta.
// Vai ao ASAAS só ao abrir o bloco e no Atualizar (api/_lib/asaas.js, linksAsaas); fechar e abrir usa o que já veio.

import { linksAsaas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { NOME_CONTA } from '/shared/formato.js';

const POR_VEZ = 20;
const TIPO = { DETACHED: 'Avulso', INSTALLMENT: 'Parcelado', RECURRENT: 'Assinatura' };

// vis: lista ('A|ativos') → quantos à mostra; desativados: contas com a lista de desativados aberta.
const vazio = () => ({ aberto: false, contas: null, lendo: false, erro: '', vis: new Map(), desativados: new Set() });
let ui = vazio();
export function limpar() { ui = vazio(); }

// Resposta que chega depois de limpar não escreve na tela nova.
async function ler() {
  const u = ui;
  u.lendo = true; u.erro = '';
  try { u.contas = (await linksAsaas()).contas; } catch (e) { u.erro = e.message; }
  u.lendo = false;
  if (u === ui) avisar();
}

const contar = (n) => `${n} ${n === 1 ? 'link' : 'links'}`;

function linha(l) {
  return `<li>
    <span class="as-l1"><b>${esc(l.nome || 'Sem nome')}</b></span>
    <span class="as-l2">${l.valor ? `<b>${reais(centavos(l.valor))}</b>` : 'Valor livre'}${TIPO[l.tipo] ? ` · <span class="muted">${TIPO[l.tipo]}</span>` : ''}</span>
    ${l.link ? `<span class="cp-bts"><button class="btn small" data-act="finlkcopiar" data-link="${esc(l.link)}">Copiar link</button><a class="btn small" href="${esc(l.link)}" target="_blank" rel="noopener">Abrir</a></span>` : ''}</li>`;
}

function lista(k, links) {
  const n = ui.vis.get(k) || POR_VEZ;
  const faltam = links.length - n;
  return `<ul class="as-lista">${links.slice(0, n).map(linha).join('')}</ul>
    ${faltam > 0 ? `<div class="cp-bts"><button class="btn small" data-act="finlkmais" data-k="${k}">Ver mais ${Math.min(faltam, POR_VEZ)} de ${faltam}</button></div>` : ''}`;
}

function blocoConta({ conta, links = [], cortado, erro }) {
  const ativos = links.filter((l) => l.ativo);
  const fora = links.filter((l) => !l.ativo);
  const aberto = ui.desativados.has(conta);
  const corpo = erro ? `<p class="erro">${esc(erro)}</p>`
    : `${ativos.length ? lista(conta + '|ativos', ativos) : '<p class="muted" style="margin:0">Nenhum link ativo.</p>'}
    ${fora.length ? `<div class="as-sub"><button class="as-sub-h" data-act="finlkdesativados" data-c="${conta}" aria-expanded="${aberto}"><b>Desativados</b>
      <span class="as-sub-x">${contar(fora.length)} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>
      ${aberto ? `<div class="as-sub-c">${lista(conta + '|fora', fora)}</div>` : ''}</div>` : ''}
    ${cortado ? '<p class="muted" style="margin:0">Não deu tempo de ler todos os links desta conta; a lista está incompleta.</p>' : ''}`;
  return `<div class="as-sit"><div class="as-sit-h"><h3>Conta ${esc(NOME_CONTA[conta])}</h3>${erro ? '' : `<span class="muted">${ativos.length} ${ativos.length === 1 ? 'ativo' : 'ativos'}</span>`}</div>${corpo}</div>`;
}

export function cardLinksAsaas() {
  const total = ui.contas ? ui.contas.reduce((s, c) => s + (c.links?.length || 0), 0) + ' ' : '';
  const cab = `<button class="grp-h dobra" data-act="finlkdobrar" aria-expanded="${ui.aberto}"><h2><span aria-hidden="true">🔗</span> Links do ASAAS</h2>
    <span class="count">${total}<span class="seta" aria-hidden="true">${ui.aberto ? '▾' : '▸'}</span></span></button>`;
  if (!ui.aberto) return `<div class="card adm adm-financeiro">${cab}</div>`;
  return `<div class="card adm adm-financeiro">${cab}${ui.erro ? `<p class="erro">${esc(ui.erro)}</p>` : ''}
    ${ui.contas ? ui.contas.map(blocoConta).join('') : ui.erro ? '' : '<p class="muted" style="margin:0">Carregando…</p>'}
    <div class="cp-bts"><button class="btn" data-act="finlkatualizar" ${ui.lendo ? 'disabled' : ''}><span aria-hidden="true">↻</span> ${ui.lendo ? 'Lendo…' : 'Atualizar'}</button></div></div>`;
}

export const cliques = {
  finlkdobrar() {
    ui.aberto = !ui.aberto;
    if (ui.aberto && !ui.contas && !ui.lendo) ler();
    avisar();
  },
  finlkdesativados(el) {
    const { c } = el.dataset;
    if (!ui.desativados.delete(c)) ui.desativados.add(c);
    avisar();
  },
  finlkmais(el) { const { k } = el.dataset; ui.vis.set(k, (ui.vis.get(k) || POR_VEZ) + POR_VEZ); avisar(); },
  finlkcopiar(el) {
    const falhou = () => toast('Não consegui copiar. Toque em Abrir e copie o endereço.');
    try { navigator.clipboard.writeText(el.dataset.link).then(() => toast('Link copiado.'), falhou); } catch { falhou(); }
  },
  // A lista antiga fica na tela até a nova chegar.
  finlkatualizar() { if (!ui.lendo) ler(); avisar(); },
};
