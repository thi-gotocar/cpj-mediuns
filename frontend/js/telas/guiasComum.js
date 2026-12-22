// Compras (guias): estado da tela e ajudantes usados pela tela e pelas peças.

import { estado, pode, carregarGuias, acaoGuias, avisar } from '../estado.js';
import { esc } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { siglaOu } from '/shared/config.js';

export const R = (v) => reais(centavos(v));

const dataUrl = (b64) => 'data:image/jpeg;base64,' + b64;

// A foto do item salvo vem por link próprio (com cache; o ?v= muda quando a foto muda). A prévia do formulário
// (foto escolhida e ainda não salva) continua em base64.
export const fotoUrl = (i) => `/api/oferendas?lista=guiaFoto&id=${encodeURIComponent(i.id)}&v=${encodeURIComponent(i.fotoV)}`;

const fonteFoto = (i) => (i.foto ? dataUrl(i.foto) : i.fotoV && i.id ? fotoUrl(i) : '');

export const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR');

export const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

// Estado só desta tela (volta ao padrão ao trocar de aba, como o estado.guias).
export const ui = {
  abertos: new Set(),       // grupos expandidos (admin)
  feitos: new Set(),        // pedidos encerrados expandidos ('número:grupo')
  painelAberto: false,      // Pedidos e pagamentos (sub-aba Pedidos): começa minimizado
  meses: new Set(),         // meses trocados do padrão em Pedidos e pagamentos (o mais recente começa aberto, os outros minimizados)
  blocos: new Set(),        // blocos de admin minimizados ('grupos': a lista de grupos do Cadastro); começam abertos
  painelSel: {},            // 'mês|grupo' → 'todos' quando a lista completa por pessoa está aberta em Pedidos e pagamentos
  itemSel: {},              // 'mês|grupo' → { item, k: 'paga' | 'pend' }: o quadradinho de item aberto
  minimizados: new Set(['meus']), // blocos que a pessoa minimizou: id do grupo de itens ou 'meus' (Seus pedidos começa fechado)
  cat: '',                  // categoria filtrada na lojinha ('' = Todos, 'pdfs' = PDFs, ou id do grupo)
  menuCat: false,           // menu ☰ Categorias aberto ou fechado
  grupoRen: null,           // id do grupo com o ✎ aberto
  item: null,               // formulário de item: { grupoId, id?, descricao, quantidade, valor, visivel, cpj, doacao, geral, foto?: b64 | null }
  carPos: {},               // grupo → rolagem do carrossel (o redesenho recria a tela e voltaria ao primeiro item)
  pagar: null,              // janela de pagamento: { ids das cobranças, novo: aberta logo depois de pedir }
  pixDireto: null,          // janela de Pix direto (sem ASAAS): { descricao, valor, chave, favorecido, novo }
  doa: {},                  // valor digitado por item de doação (antes de Doar)
  pedir: null,              // janela de confirmação: { itemId, quantidade (sempre 1; doação: valor) }
  zoom: null,               // id do item com a foto aberta em tela cheia
  pix: null,                // pedido com o campo de CPF aberto (primeiro Pix da pessoa)
  gerando: false,           // link de pagamento sendo gerado (evita toque duplo)
  cpf: '',                  // CPF digitado (guardado para um redesenho não apagar)
  ocupado: null,            // ação enviada ao servidor e ainda sem resposta (trava o duplo clique)
};

export const admin = () => pode('guias:gerenciar') && estado.guias?.admin;

// Texto do botão: enquanto a ação dele está no servidor, mostra o "carregando" com a rodinha girando.
export const girando = (txt) => `<span class="gi-spin" aria-hidden="true"></span>${txt}`;

export const rot = (op, normal, carregando) => (ui.ocupado === op ? girando(carregando) : normal);

// O que a corrente vê (o admin recebe tudo, inclusive o oculto): só grupos e itens visíveis.
export const gruposVisiveis = (G) => G.grupos.filter((g) => g.visivel).map((g) => ({ ...g, itens: g.itens.filter((i) => i.visivel) })).filter((g) => g.itens.length);

// Item exclusivo da corrente: o servidor só manda para quem está cadastrado nela (e para quem administra).
export const seloCpj = (i) => (i.cpj ? ` <span class="badge rep" title="Só para a corrente">Exclusivo ${esc(siglaOu('da corrente'))}</span>` : '');

export const acharItem = (id) => estado.guias.grupos.flatMap((g) => g.itens).find((i) => i.id === id);

// Linhas de um pedido juntas por pessoa, em ordem alfabética.
export function porPessoa(linhas) {
  const m = new Map();
  linhas.forEach((l) => {
    if (!m.has(l.chave)) m.set(l.chave, { nome: l.nome, linhas: [], total: 0 });
    const p = m.get(l.chave);
    p.linhas.push(l);
    p.total += l.valor * l.quantidade;
  });
  return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export const totalDe = (linhas) => linhas.reduce((a, l) => a + l.valor * l.quantidade, 0);

export const itensDe = (linhas) => linhas.reduce((a, l) => a + l.quantidade, 0);

// ---------- pessoa ----------
// zoom: tocar na foto abre em tela cheia (só no item já salvo, não na prévia do formulário).
export function fotoItem(i, cls = 'gi-foto', zoom = false) {
  const src = fonteFoto(i);
  const abre = zoom && i.fotoV && i.id ? ` data-act="guiazoom" data-id="${i.id}" role="button" tabindex="0" aria-label="Ver foto de ${esc(i.descricao)}"` : '';
  return `<div class="${cls}${abre ? ' zoom' : ''}"${abre}>${src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">` : '<span aria-hidden="true">📿</span>'}</div>`;
}

// Foto do item em tela cheia (mesmo visual da aba Fotos); tocar em qualquer lugar fecha.
export function telaFoto() {
  const i = ui.zoom && acharItem(ui.zoom);
  if (!i?.fotoV) return '';
  return `<div class="ft-luz" role="dialog" aria-modal="true" aria-label="Foto de ${esc(i.descricao)}" data-act="guiazoomfechar">
    <div class="ft-luz-topo"><span class="ft-luz-tit">${esc(i.descricao)}</span><button class="btn small" data-act="guiazoomfechar" aria-label="Fechar">✕</button></div>
    <div class="ft-luz-img"><img src="${esc(fotoUrl(i))}" alt=""></div>
    <div class="ft-luz-rodape"><b>${R(i.valor)}</b><span class="muted">${plural(i.quantidade, 'disponível', 'disponíveis')}</span></div></div>`;
}

// Situação de pagamento da linha (só existe com o Pix): é o que avisa quem comprou.
const SELO = { pendente: ['Aguardando pagamento', 'new'], vencida: ['Link vencido', 're'], cancelada: ['Link cancelado', 're'], estornada: ['Estornado', 're'] };

export const selo = (l) => {
  if (l.pago) return ' <span class="badge pleno">Pago</span>';
  const s = SELO[l.pix];
  return s ? ` <span class="badge ${s[1]}">${s[0]}</span>` : '';
};

// ---------- blocos nas sub-abas Pedidos e ASAAS ----------
// Desenhados pelas outras telas com os dados das Compras (estado.guias, a mesma leitura da aba; entrando pela aba
// Compras já estão no aparelho). O data-tela leva os toques e as mudanças para esta tela (main.js).
export const TELA = 'data-tela="guias"';

let buscando = false;

export function dados() {
  if (estado.guias === null && !buscando) { buscando = true; carregarGuias().finally(() => { buscando = false; }); }
  return estado.guias;
}

export const carregando = (titulo) => `<div class="card adm"><div class="grp-h"><h2>${titulo}</h2></div><p class="muted" style="margin:0">Carregando…</p></div>`;

// ---------- eventos ----------
// Uma ação por vez: enquanto uma está no servidor, as outras são ignoradas (devolve false; o toggle volta)
// e a tela fica marcada como ocupada (sem clique nos botões, com o texto de carregando no botão da ação).
export async function fazer(op, dados) {
  if (ui.ocupado) return false;
  ui.ocupado = op;
  avisar();
  try {
    const r = await acaoGuias(op, dados);
    if (r) estado.doacoesGeral = null;   // o bloco de doação da Geral lê de novo (item, grupo ou "Na aba Geral" mudou)
    return r;
  } finally { ui.ocupado = null; avisar(); }
}

// Ação de um botão de confirmar: a confirmação fica na tela (com o carregando) até o servidor responder.
export async function confirmado(k, op, dados) {
  estado.confirm = k;
  const ok = await fazer(op, dados);
  if (estado.confirm === k) estado.confirm = null;
  avisar();
  return ok;
}

export const valorCampo = (v) => Number(v).toFixed(2).replace('.', ',');
// Balões de valor dos itens de doação (fixos).
