// Financeiro → Links do ASAAS: os links de pagamento (/c/) cadastrados nas duas contas, cada um com os quadradinhos de
// situação das cobranças criadas nos últimos 30 dias.
// Vai ao ASAAS só ao abrir o bloco e no Atualizar (api/_lib/asaas.js, linksAsaas): os links aparecem assim que chegam, as
// cobranças entram depois e os nomes só são lidos para as linhas à mostra. Fechar e abrir usa o que já veio.

import { linksAsaas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { NOME_CONTA } from '/shared/formato.js';

const POR_VEZ = 20;
const TIPO = { DETACHED: 'Avulso', INSTALLMENT: 'Parcelado', RECURRENT: 'Assinatura' };
const QUADROS = [['paga', 'Pago', 'as-q-ok'], ['pendente', 'Pendente', 'as-q-pend'], ['vencida', 'Atrasado', 'as-q-atr'], ['estornada', 'Estornado', 'as-q-est']];

// contas: conta → { links, cortado } ou { erro }; cobrancas: conta → { porLink: Map(link → lista), cortado } ou { erro } (null = não lidas);
// sel: 'A|link' → quadradinho aberto; vis: lista → quantos à mostra; abertas: listas fechadas que foram abertas;
// nomes: 'A|cliente' → nome, null (lendo) ou '' (não veio).
const vazio = () => ({ aberto: false, contas: null, cobrancas: null, lendo: false, erro: '', erroCob: '', sel: new Map(), vis: new Map(), abertas: new Set(), nomes: new Map() });
let ui = vazio();
export function limpar() { ui = vazio(); }

function porLink(cobrancas) {
  const m = new Map();
  cobrancas.forEach((c) => { if (!m.has(c.linkId)) m.set(c.linkId, []); m.get(c.linkId).push(c); });
  return m;
}

// Resposta que chega depois de limpar não escreve na tela nova.
async function ler() {
  const u = ui;
  u.lendo = true; u.erro = ''; u.erroCob = '';
  const pronto = () => { if (u === ui) avisar(); };
  await Promise.all([
    linksAsaas().then((r) => { u.contas = r.contas; }, (e) => { u.erro = e.message; }).then(pronto),
    linksAsaas({ ver: 'cobrancas' }).then((r) => {
      u.cobrancas = new Map(r.contas.map((c) => [c.conta, c.erro ? c : { cortado: c.cortado, porLink: porLink(c.cobrancas) }]));
    }, (e) => { u.erroCob = e.message; }),
  ]);
  u.lendo = false;
  // Quadradinho que ficou aberto num Atualizar: os nomes das cobranças novas.
  if (u === ui) u.sel.forEach((_, k) => lerNomes(k));
  pronto();
}

const mostra = (k) => ui.vis.get(k) || POR_VEZ;
const doQuadro = (k) => {
  const [conta, link] = k.split('|');
  return (ui.cobrancas?.get(conta)?.porLink?.get(link) || []).filter((c) => c.situacao === ui.sel.get(k));
};

// Nomes das linhas à mostra do quadradinho aberto, até 20 por pedido.
async function lerNomes(k) {
  const { nomes } = ui;
  const conta = k.split('|')[0];
  const ids = [...new Set(doQuadro(k).slice(0, mostra(k)).map((c) => c.cliente))].filter((id) => id && !nomes.has(`${conta}|${id}`));
  ids.forEach((id) => nomes.set(`${conta}|${id}`, null));
  for (let i = 0; i < ids.length; i += POR_VEZ) {
    const parte = ids.slice(i, i + POR_VEZ);
    let r = null;
    try { r = (await linksAsaas({ ver: 'nomes', conta, ids: parte })).nomes; } catch { /* fica sem o nome; abrir de novo tenta outra vez */ }
    parte.forEach((id) => { if (r) nomes.set(`${conta}|${id}`, r[id] || ''); else nomes.delete(`${conta}|${id}`); });
    if (nomes === ui.nomes) avisar();
  }
}

const contar = (n) => `${n} ${n === 1 ? 'link' : 'links'}`;
const dia = (d) => String(d).slice(0, 10).split('-').reverse().join('/');

function verMais(k, total) {
  const faltam = total - mostra(k);
  return faltam > 0 ? `<div class="cp-bts"><button class="btn small" data-act="finlkmais" data-k="${esc(k)}">Ver mais ${Math.min(faltam, POR_VEZ)} de ${faltam}</button></div>` : '';
}

function linhaCobranca(conta, c) {
  const nome = ui.nomes.get(`${conta}|${c.cliente}`);
  const datas = [c.criada && 'gerada ' + dia(c.criada), c.paga ? 'paga ' + dia(c.paga) : c.vencimento && ['pendente', 'vencida'].includes(c.situacao) && (c.situacao === 'vencida' ? 'venceu ' : 'vence ') + dia(c.vencimento)].filter(Boolean);
  return `<li><span class="as-l1"><b>${nome === null ? 'Carregando…' : esc(nome || 'Sem nome')}</b><b>${reais(centavos(c.valor))}</b></span>
    <span class="as-l2 muted">${datas.join(' · ')}${c.fatura ? ` · <a href="${esc(c.fatura)}" target="_blank" rel="noopener">fatura</a>` : ''}</span></li>`;
}

function quadros(conta, l, cs) {
  const k = `${conta}|${l.id}`;
  const sel = ui.sel.get(k);
  const lista = sel ? doQuadro(k) : [];
  return `<div class="pf-of-totais as-quadros">${QUADROS.map(([s, rot, cls]) => {
    const n = cs.filter((c) => c.situacao === s).length;
    return `<button type="button" class="pf-of-total ${cls}${sel === s ? ' selecionado' : ''}" data-act="finlkquadro" data-k="${esc(k)}" data-s="${s}" aria-expanded="${sel === s}" aria-label="${esc(l.nome)}: ${n} ${rot.toLowerCase()}" ${n ? '' : 'disabled'}><b>${n}</b><span>${rot}</span></button>`;
  }).join('')}</div>
    ${lista.length ? `<ul class="as-lista">${lista.slice(0, mostra(k)).map((c) => linhaCobranca(conta, c)).join('')}</ul>${verMais(k, lista.length)}` : ''}`;
}

function blocoLink(conta, l, cs) {
  const info = l.excluido ? '' : `${l.valor ? `<b>${reais(centavos(l.valor))}</b>` : 'Valor livre'}${TIPO[l.tipo] ? ` · <span class="muted">${TIPO[l.tipo]}</span>` : ''}${l.ativo ? '' : ' · <span class="muted">Desativado</span>'}`;
  return `<div class="as-grupo"><div class="as-grupo-h"><b>${esc(l.nome || 'Sem nome')}</b>${cs ? `<span class="muted">${cs.length} ${cs.length === 1 ? 'cobrança' : 'cobranças'}</span>` : ''}</div>
    ${info ? `<span class="as-l2">${info}</span>` : ''}
    ${cs ? quadros(conta, l, cs) : ''}
    ${l.link ? `<div class="cp-bts"><button class="btn small" data-act="finlkcopiar" data-link="${esc(l.link)}">Copiar link</button><a class="btn small" href="${esc(l.link)}" target="_blank" rel="noopener">Abrir</a></div>` : ''}</div>`;
}

const lista = (conta, k, links, mapa) => `<div class="as-grupos">${links.slice(0, mostra(k)).map((l) => blocoLink(conta, l, mapa?.get(l.id))).join('')}</div>${verMais(k, links.length)}`;

function fechada(conta, chave, titulo, links) {
  if (!links.length) return '';
  const k = `${conta}|${chave}`;
  const aberta = ui.abertas.has(k);
  return `<div class="as-sub"><button class="as-sub-h" data-act="finlkabrir" data-k="${k}" aria-expanded="${aberta}"><b>${titulo}</b>
    <span class="as-sub-x">${contar(links.length)} <span class="seta" aria-hidden="true">${aberta ? '▾' : '▸'}</span></span></button>
    ${aberta ? `<div class="as-sub-c" style="padding-top:10px">${lista(conta, k, links)}</div>` : ''}</div>`;
}

function blocoConta({ conta, links = [], cortado, erro }) {
  const topo = (n) => `<div class="as-sit-h"><h3>Conta ${esc(NOME_CONTA[conta])}</h3>${n == null ? '' : `<span class="muted">${contar(n)}</span>`}</div>`;
  if (erro) return `<div class="as-sit">${topo()}<p class="erro">${esc(erro)}</p></div>`;
  const cob = ui.cobrancas?.get(conta);
  const mapa = cob?.porLink;
  const ids = new Set(links.map((l) => l.id));
  // Com cobrança no período primeiro (mais cobranças antes); sem as cobranças lidas, todos os ativos na ordem do ASAAS.
  const com = mapa ? [...links.filter((l) => mapa.has(l.id)),
    ...(cortado ? [] : [...mapa.keys()].filter((id) => !ids.has(id)).map((id) => ({ id, nome: 'Link excluído', excluido: true })))]
    .sort((a, b) => mapa.get(b.id).length - mapa.get(a.id).length) : [];
  const sem = links.filter((l) => l.ativo && !mapa?.has(l.id));
  const erroCob = cob?.erro || (!cob && ui.erroCob);
  return `<div class="as-sit">${topo(links.length)}
    ${erroCob ? `<p class="erro">Cobranças: ${esc(erroCob)}</p>` : !cob ? '<p class="muted" style="margin:0">Lendo as cobranças…</p>' : ''}
    ${mapa ? (com.length ? lista(conta, conta + '|com', com, mapa) : '<p class="muted" style="margin:0">Nenhuma cobrança por link nos últimos 30 dias.</p>') : ''}
    ${mapa ? fechada(conta, 'sem', 'Sem cobranças em 30 dias', sem) : sem.length ? lista(conta, conta + '|sem', sem) : ''}
    ${fechada(conta, 'fora', 'Desativados', links.filter((l) => !l.ativo && !mapa?.has(l.id)))}
    ${cortado ? '<p class="muted" style="margin:0">Não deu tempo de ler todos os links desta conta; a lista está incompleta.</p>' : ''}
    ${cob?.cortado ? '<p class="muted" style="margin:0">Não deu tempo de ler todas as cobranças desta conta; os números estão incompletos.</p>' : ''}</div>`;
}

export function cardLinksAsaas() {
  const total = ui.contas ? ui.contas.reduce((s, c) => s + (c.links?.length || 0), 0) + ' ' : '';
  const cab = `<button class="grp-h dobra" data-act="finlkdobrar" aria-expanded="${ui.aberto}"><h2><span aria-hidden="true">🔗</span> Links do ASAAS</h2>
    <span class="count">${total}<span class="seta" aria-hidden="true">${ui.aberto ? '▾' : '▸'}</span></span></button>`;
  if (!ui.aberto) return `<div class="card adm adm-financeiro">${cab}</div>`;
  return `<div class="card adm adm-financeiro">${cab}
    <p class="muted" style="margin:0;font-size:.88rem">Cobranças geradas pelos links nos últimos 30 dias. Toque na situação para ver quem é.</p>
    ${ui.erro ? `<p class="erro">${esc(ui.erro)}</p>` : ''}
    ${ui.contas ? ui.contas.map(blocoConta).join('') : ui.erro ? '' : '<p class="muted" style="margin:0">Carregando…</p>'}
    <div class="cp-bts"><button class="btn" data-act="finlkatualizar" ${ui.lendo ? 'disabled' : ''}><span aria-hidden="true">↻</span> ${ui.lendo ? 'Lendo…' : 'Atualizar'}</button></div></div>`;
}

export const cliques = {
  finlkdobrar() {
    ui.aberto = !ui.aberto;
    if (ui.aberto && !ui.contas && !ui.lendo) ler();
    avisar();
  },
  finlkquadro(el) {
    const { k, s } = el.dataset;
    ui.vis.delete(k);
    if (ui.sel.get(k) === s) ui.sel.delete(k);
    else { ui.sel.set(k, s); lerNomes(k); }
    avisar();
  },
  finlkabrir(el) {
    const { k } = el.dataset;
    if (!ui.abertas.delete(k)) ui.abertas.add(k);
    avisar();
  },
  finlkmais(el) {
    const { k } = el.dataset;
    ui.vis.set(k, mostra(k) + POR_VEZ);
    if (ui.sel.has(k)) lerNomes(k);
    avisar();
  },
  finlkcopiar(el) {
    const falhou = () => toast('Não consegui copiar. Toque em Abrir e copie o endereço.');
    try { navigator.clipboard.writeText(el.dataset.link).then(() => toast('Link copiado.'), falhou); } catch { falhou(); }
  },
  // O que está na tela fica até a leitura nova chegar.
  finlkatualizar() { if (!ui.lendo) ler(); avisar(); },
};
