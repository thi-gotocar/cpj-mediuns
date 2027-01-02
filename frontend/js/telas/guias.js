// Tela "Compras" (pedidos de guias): a pessoa pede os itens à venda; o admin cadastra grupos e itens,
// encerra e começa pedidos (numerados), marca ok em cada linha e exporta a lista.
// Com o Pix ligado pelo root (aba ASAAS), a pessoa paga o que pediu; só o webhook do ASAAS marca como pago.

import { estado, pode, visaoAtiva, carregarGuias, avisar, veGuiasCompras } from '../estado.js';
import { cardCompras as cardPdfs, cardAdmin as cardPdfsAdmin } from './ebook.js';
import { esc, toast } from '../util.js';
import { VALORES_DOACAO } from '/shared/fila.js';
import { R, dia, plural, ui, admin, girando, rot, gruposVisiveis, seloCpj, acharItem, totalDe, itensDe, fotoItem, telaFoto, selo, TELA, dados, carregando, fazer, confirmado, valorCampo } from './guiasComum.js';
import { campoCpf, cardPagar, janelaPagar, janelaPixDireto, pendentesIds, abrirPagamento, gerarPix, pararConferencia, cliquesPix } from './guiasPix.js';
import { cardPainel, cardFeitos, cliquesPainel } from './guiasPainel.js';

export function limpar() {
  pararConferencia();
  ui.abertos.clear(); ui.feitos.clear(); ui.minimizados.clear(); ui.minimizados.add('meus'); ui.meses.clear(); ui.painelAberto = false; ui.painelSel = {}; ui.blocos.clear(); ui.itemSel = {};
  Object.assign(ui, { grupoRen: null, item: null, carPos: {}, pagar: null, pixDireto: null, pedir: null, zoom: null, pix: null, gerando: false, cpf: '', ocupado: null, cat: '', menuCat: false });
}

// Só os pedidos dos últimos 2 meses entram em Seus pedidos.
function meusRecentes(G) {
  const corte = new Date();
  corte.setMonth(corte.getMonth() - 2);
  const min = corte.getTime();
  return (G.meus || []).filter((l) => !l.criadoEm || new Date(l.criadoEm).getTime() >= min);
}

// Menu ☰ Categorias da lojinha: filtra a vitrine por grupo (ou Todos / PDFs).
function barraLoja(G) {
  const grupos = gruposVisiveis(G);
  const pdfs = (estado.ebook?.produtos || []).filter((p) => (p.tipo || 'pdf') === 'pdf');
  const totalCats = grupos.length + (pdfs.length ? 1 : 0);
  if (totalCats < 2) { ui.cat = ''; ui.menuCat = false; return ''; }
  const ativoValido = !ui.cat || (ui.cat === 'pdfs' && pdfs.length) || grupos.some((g) => g.id === ui.cat);
  if (!ativoValido) ui.cat = '';
  const nomeAtivo = !ui.cat ? 'Todos' : ui.cat === 'pdfs' ? '📚 PDFs' : (grupos.find((g) => g.id === ui.cat)?.descricao || 'Todos');
  const totalItens = grupos.reduce((s, g) => s + g.itens.length, 0) + pdfs.length;
  const opcoes = [
    `<button type="button" class="gi-menu-i${!ui.cat ? ' ativo' : ''}" data-act="guiacat" data-cat=""><span>Todos</span><span class="muted">${totalItens}</span></button>`,
    ...grupos.map((g) => `<button type="button" class="gi-menu-i${ui.cat === g.id ? ' ativo' : ''}" data-act="guiacat" data-cat="${g.id}"><span>${esc(g.descricao)}</span><span class="muted">${g.itens.length}</span></button>`),
    ...(pdfs.length ? [`<button type="button" class="gi-menu-i${ui.cat === 'pdfs' ? ' ativo' : ''}" data-act="guiacat" data-cat="pdfs"><span>📚 PDFs</span><span class="muted">${pdfs.length}</span></button>`] : []),
  ];
  return `<nav class="gi-nav" aria-label="Categorias da loja">
    <div class="gi-nav-topo">
      <button type="button" class="gi-menu-bt" data-act="guiamenu" aria-expanded="${ui.menuCat}">
        <span class="gi-hamb" aria-hidden="true">☰</span>
        <span class="gi-menu-rot">Categorias</span>
        <b class="gi-menu-atual">${esc(nomeAtivo)}</b>
        <span class="seta" aria-hidden="true">${ui.menuCat ? '▾' : '▸'}</span>
      </button>
      ${ui.cat ? '<button type="button" class="btn small" data-act="guiacat" data-cat="">Ver todos</button>' : ''}
    </div>
    ${ui.menuCat ? `<div class="gi-menu" role="menu">${opcoes.join('')}</div>` : ''}
  </nav>`;
}

// Dois por linha em cada grupo: cartão estilo lojinha (foto em destaque com selo, título, preço e botão Pedir).
function cartaoItem(i, fechado) {
  // Doação: três balões de valor (tocar já pede a confirmação) ou Outro valor, digitado com centavos (o valor do item
  // vem como sugestão no campo). Doação não tem estoque.
  if (i.doacao) {
    const balao = (v) => `<button type="button" class="gi-doa-b" data-act="guiadoarvalor" data-id="${i.id}" data-v="${v}" ${fechado ? 'disabled' : ''}>${R(v)}</button>`;
    return `<div class="gi-card gi-doa"><div class="gi-card-midia">${fotoItem(i, 'gi-foto gi-card-foto', true)}<span class="gi-tag gi-tag-doa">Doação</span></div>
      <div class="gi-info"><b class="gi-card-nome">${esc(i.descricao)}${seloCpj(i)}</b><span class="muted gi-disp">Você escolhe o valor</span></div>
      <div class="gi-doa-bs">${VALORES_DOACAO.map(balao).join('')}</div>
      <div class="gi-doa-outro"><label class="gi-doa-v"><span>Outro: R$</span><input type="text" inputmode="decimal" data-guia="doacao" data-id="${i.id}" maxlength="10" placeholder="${esc(Number(i.valor) > 0 ? valorCampo(i.valor) : '0,00')}" value="${esc(ui.doa[i.id] || '')}" aria-label="Outro valor de doação para ${esc(i.descricao)}" ${fechado ? 'disabled' : ''}></label>
        <button class="btn primary small" data-act="guiadoar" data-id="${i.id}" ${fechado ? 'disabled' : ''}>Doar</button></div></div>`;
  }
  // Link de pagamento (vem do Cadastro de pop up, no grupo Axé): o botão abre o link do ASAAS; não há pedido nem estoque.
  if (i.link) {
    return `<div class="gi-card"><div class="gi-card-midia">${fotoItem(i, 'gi-foto gi-card-foto', true)}</div>
      <div class="gi-info"><b class="gi-card-nome">${esc(i.descricao)}${seloCpj(i)}</b>
        ${Number(i.valor) > 0 ? `<span class="gi-card-preco">${R(i.valor)}</span>` : ''}
        <span class="muted gi-disp">Pagamento pelo link do ASAAS</span></div>
      <a class="btn primary gi-pedir" href="${esc(i.link)}" target="_blank" rel="noopener" style="text-decoration:none;text-align:center">Quero participar</a></div>`;
  }
  const esgotado = i.quantidade < 1;
  const tag = esgotado ? '<span class="gi-tag gi-tag-esg">Esgotado</span>'
    : i.quantidade <= 3 ? `<span class="gi-tag gi-tag-ult">${i.quantidade === 1 ? 'Última unidade' : `Últimas ${i.quantidade}`}</span>` : '';
  return `<div class="gi-card${esgotado ? ' gi-card-esg' : ''}"><div class="gi-card-midia">${fotoItem(i, 'gi-foto gi-card-foto', true)}${tag}</div>
    <div class="gi-info"><b class="gi-card-nome">${esc(i.descricao)}${seloCpj(i)}</b>
      <span class="gi-card-preco">${R(i.valor)}</span>
      <span class="muted gi-disp">${esgotado ? 'Sem estoque' : plural(i.quantidade, 'disponível', 'disponíveis')}</span></div>
    <button class="btn primary gi-pedir" data-act="guiapedir" data-id="${i.id}" ${fechado || esgotado ? 'disabled' : ''}>${esgotado ? 'Esgotado' : 'Pedir'}</button></div>`;
}

// O grupo Axé (doações e links de pagamento) passa de lado: a doação ocupa a linha toda e, na grade, só empilharia.
const ehAxe = (g) => String(g.descricao || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() === 'axe';

function cardItens(G) {
  if (ui.cat === 'pdfs') return '';
  const todos = gruposVisiveis(G);
  const grupos = ui.cat ? todos.filter((g) => g.id === ui.cat) : todos;
  // Cada grupo tem o seu pedido: o que está fechado mostra o aviso e não deixa pedir.
  const tudoFechado = todos.length && todos.every((g) => !g.aberto);
  let h = tudoFechado ? '<div class="card"><p class="gi-aviso">Os pedidos estão fechados no momento.</p></div>' : '';
  if (!grupos.length) return h + '<div class="card"><p class="muted" style="margin:0">Nenhum item à venda no momento.</p></div>';
  // Cada bloco pode ser minimizado (começa aberto).
  return h + grupos.map((g) => {
    const fechado = !g.aberto;
    const min = ui.minimizados.has(g.id);
    const n = g.itens.length;
    const cab = `<button class="grp-h dobra" data-act="guiaminimizar" data-id="${g.id}" aria-expanded="${!min}"><h2>${esc(g.descricao)}</h2>
      <span class="count">${plural(n, 'item', 'itens')} <span class="seta" aria-hidden="true">${min ? '▸' : '▾'}</span></span></button>`;
    if (min) return `<div class="card" id="gi-g-${g.id}">${cab}</div>`;
    const carrossel = n > 1 && ehAxe(g);
    const nav = carrossel ? `<div class="gi-car-nav"><button type="button" class="btn small" data-act="guiacar" data-g="${g.id}" data-d="-1" aria-label="Item anterior">‹</button>
      <span class="muted" data-car-n="${g.id}">1 de ${n}</span>
      <button type="button" class="btn small" data-act="guiacar" data-g="${g.id}" data-d="1" aria-label="Próximo item">›</button></div>` : '';
    const classe = carrossel ? 'gi-car' : `gi-grade${n === 1 ? ' gi-grade-1' : ''}`;
    return `<div class="card" id="gi-g-${g.id}">${cab}${fechado && !tudoFechado ? '<p class="gi-aviso">Os pedidos deste grupo estão fechados no momento.</p>' : ''}
      <div class="${classe}"${carrossel ? ` data-car="${g.id}"` : ''}>${g.itens.map((i) => cartaoItem(i, fechado)).join('')}</div>${nav}</div>`;
  }).join('');
}

// Carrosséis (grupo Axé e PDFs, do ebook.js): o redesenho os recria no começo: devolve a rolagem de antes e acerta o "N de M".
function contarCarrossel(el) {
  const cards = el.children;
  if (!cards.length) return;
  const passo = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : el.clientWidth;
  const k = Math.min(cards.length, Math.round(el.scrollLeft / Math.max(passo, 1)) + 1);
  const rot = document.querySelector(`[data-car-n="${el.dataset.car}"]`);
  if (rot) rot.textContent = `${k} de ${cards.length}`;
}
function restaurarCarrosseis() {
  document.querySelectorAll('.gi-car[data-car]').forEach((el) => {
    const pos = ui.carPos[el.dataset.car];
    if (pos) el.scrollLeft = pos;
    contarCarrossel(el);
  });
}
// A rolagem não sobe pelo DOM: escuta na fase de captura, uma vez só.
document.addEventListener('scroll', (e) => {
  const el = e.target;
  if (!(el instanceof Element) || !el.matches('.gi-car[data-car]')) return;
  ui.carPos[el.dataset.car] = el.scrollLeft;
  contarCarrossel(el);
}, { capture: true, passive: true });

function cardMeus(G) {
  const M = meusRecentes(G);
  const pendentes = (G.cobrancas || []).filter((c) => c.status === 'pendente');
  const cobPorPedido = new Map(pendentes.map((c) => [c.pedido, c]));
  const lista = M.length
    ? `<ul class="gi-meus">${M.map((l) => {
        const data = l.criadoEm ? ` · ${dia(l.criadoEm).slice(0, 5)}` : '';
        let btPagar = '';
        if (!l.pago && l.pixDireto && l.pixChave) {
          btPagar = `<button class="btn primary small gi-meu-pagar" data-act="guiapixdireto" data-id="${l.id}">Ver Pix</button>`;
        } else if (G.pix && !l.pago && !l.pixDireto) {
          const cob = cobPorPedido.get(l.pedido);
          btPagar = cob
            ? `<button class="btn primary small gi-meu-pagar" data-act="guiapagarabrir" data-id="${cob.id}">Pagar</button>`
            : `<button class="btn primary small gi-meu-pagar" data-act="guiapix" data-n="${l.pedido}" ${ui.gerando ? 'disabled' : ''}>Gerar Pix</button>`;
        }
        const podeCancelar = !l.pago && (l.pixDireto || !l.pix);
        const btCancelar = !podeCancelar ? '' : (estado.confirm === 'meu:' + l.id
          ? `<button class="btn small danger gi-meu-pagar" data-act="guiacancelarmeu" data-id="${l.id}">${rot('cancelarMeu', 'Confirmar cancelamento', 'Cancelando…')}</button>`
          : `<button class="btn small gi-meu-pagar" data-act="askdel" data-k="meu:${l.id}">Cancelar</button>`);
        return `<li><span class="gi-meu-desc"><b>${esc(l.descricao)}</b><span class="muted">Pedido nº ${l.pedido}${data}${selo(l)}</span></span>
        <span class="gi-meu-dir"><span class="gi-meu-val">${l.quantidade}x · <b>${R(l.valor * l.quantidade)}</b></span>${btPagar}${btCancelar}</span></li>`;
      }).join('')}</ul>`
    : '<p class="muted" style="margin:0">Nenhum pedido nos últimos 2 meses.</p>';
  // Começa minimizado; mostra só a quantidade de itens dos últimos 2 meses (sem valor total).
  const min = ui.minimizados.has('meus');
  const cab = `<button class="grp-h dobra" data-act="guiaminimizar" data-id="meus" aria-expanded="${!min}"><h2>Seus pedidos</h2>
    <span class="count">${M.length ? `${plural(itensDe(M), 'item', 'itens')} ` : ''}<span class="seta" aria-hidden="true">${min ? '▸' : '▾'}</span></span></button>`;
  if (min) return `<div class="card" id="gi-meus">${cab}</div>`;
  return `<div class="card" id="gi-meus">${cab}${lista}
    <p class="gi-suporte">* Pedidos dos últimos 2 meses. Para cancelar com link de pagamento, fale com o suporte.</p></div>`;
}

function janelaPedir() {
  const P = ui.pedir;
  const i = P && acharItem(P.itemId);
  if (!i) return '';
  const qtd = P.valor ? 1 : Math.min(Math.max(1, P.quantidade || 1), Math.max(1, i.quantidade));
  const total = P.valor ? P.valor : i.valor * qtd;
  const selQtd = !P.valor && i.quantidade > 1
    ? `<div class="gi-qtd-row"><span>Quantidade <small class="muted">(até ${i.quantidade})</small></span>
      <div class="gi-qtd-ctrl">
        <button type="button" class="btn small" data-act="guiaqtd" data-d="-1" ${qtd <= 1 ? 'disabled' : ''} aria-label="Diminuir quantidade">−</button>
        <b>${qtd}</b>
        <button type="button" class="btn small" data-act="guiaqtd" data-d="1" ${qtd >= i.quantidade ? 'disabled' : ''} aria-label="Aumentar quantidade">+</button>
      </div></div>` : '';
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="gp-t"><div class="modal">
    <h3 id="gp-t">${P.valor ? 'Confirmar doação?' : 'Confirmar pedido?'}</h3>
    <p style="margin:0"><b>${esc(i.descricao)}</b> · ${qtd > 1 ? `${qtd}x ${R(i.valor)} = <b>${R(total)}</b>` : R(total)}</p>
    ${selQtd}
    ${i.pixDireto ? '<p class="muted" style="margin:0">Ao confirmar, mostramos a chave e o código Pix para pagamento direto (fora do ASAAS).</p>'
      : estado.guias.pix ? `<p class="muted" style="margin:0">Ao confirmar, geramos o link de pagamento Pix (ASAAS). O pedido aparece como pago quando o banco confirmar.</p>
      ${estado.guias.pixPrecisaCpf ? campoCpf('gp-cpf-pedir') : ''}` : ''}
    <p class="muted" style="margin:0">Para cancelar depois, só entrando em contato com o suporte.</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="guiapedircancel">Voltar</button><button class="btn primary" data-act="guiapedirok" ${ui.gerando ? 'disabled' : ''}>${ui.gerando ? girando(estado.guias.pix ? 'Gerando link…' : 'Enviando…') : P.valor ? 'Confirmar doação' : 'Confirmar pedido'}</button></div>
  </div></div>`;
}

// ---------- admin ----------
function cardTopo(G) {
  return `<div class="card adm ervas-pub" ${TELA}><label class="of-sw"><input type="checkbox" role="switch" data-act="guiapub" ${G.publicada ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Aba visível para todos</b></label></div>`;
}

// Como no Perfil: quem entra pela corrente (acesso cpj) ou como aluno, sem senha, vê o aviso para criar a senha
// (com a janela Agora não / Criar senha) e não usa a aba. O servidor também recusa.
function renderSemSenha() {
  const aviso = ui.semSenhaFechado ? '' : `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="gi-ss-t"><div class="modal"><h3 id="gi-ss-t">🔒 Crie uma senha</h3>
    <p style="margin:0">Para usar a aba Compras, você precisa criar uma senha.</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="guiasemsenhafechar">Agora não</button><button class="btn primary" data-act="guiacriarsenha">Criar senha</button></div></div></div>`;
  return `<section class="panel gi-tela"><div class="card"><div class="grp-h"><h2><span aria-hidden="true">🔒</span> Compras</h2></div><p class="muted" style="margin:0">Para usar a aba Compras, crie a sua senha no botão <b>🔒 Criar senha</b>, no topo da tela.</p></div>${aviso}</section>`;
}

export function render() {
  const me = estado.me || {};
  // Quem não tem as compras de guias (aba fechada) e comprou um PDF vê só os PDFs comprados, para baixar.
  if (!veGuiasCompras()) return `<section class="panel gi-tela">${me.ebook?.comprou ? cardPdfs({ soComprados: true }) : ''}</section>`;
  if ((me.corrente || me.grupo === 'alunos') && !me.temSenha && visaoAtiva() !== 'root') return renderSemSenha();
  if (estado.guias === null) { carregarGuias(); return '<div class="loading">Carregando as compras…</div>'; }
  const G = estado.guias;
  // Veio do Comprar da vitrine (aba Geral): abre a confirmação do item; a doação rola até o cartão, para escolher o valor.
  if (estado.guiaAbrir) {
    const i = acharItem(estado.guiaAbrir);
    estado.guiaAbrir = null;
    if (i && !i.doacao && i.quantidade > 0) ui.pedir = { itemId: i.id, quantidade: 1 };
    else if (i) setTimeout(() => document.querySelector(`[data-act="guiadoar"][data-id="${i.id}"]`)?.closest('.gi-card')?.scrollIntoView({ block: 'center', inline: 'start' }), 0);
  }
  let h = `<section class="panel gi-tela${ui.ocupado ? ' gi-ocupado' : ''}" aria-busy="${!!ui.ocupado}">`;
  // Primeiro o que falta pagar (se houver), depois o que dá para comprar; os pedidos feitos ficam no fim, como histórico.
  // Os PDFs à venda vêm depois dos itens, como mais um bloco de compra. Todo o admin fica nas sub-abas Cadastro,
  // Pedidos (Pedidos em andamento + Pedidos e pagamentos) e ASAAS (Aba visível, Pedidos encerrados e cadastro de pop up).
  h += barraLoja(G) + cardPagar(G) + cardItens(G) + (!ui.cat || ui.cat === 'pdfs' ? cardPdfs() : '') + cardMeus(G);
  setTimeout(restaurarCarrosseis, 0);
  return h + janelaPedir() + janelaPagar() + janelaPixDireto() + telaFoto() + '</section>';
}

// Sub-aba Pedidos: Pedidos e pagamentos.
export function blocoPedidos() {
  if (!pode('guias:gerenciar')) return '';
  const G = dados();
  if (!G) return carregando('Pedidos e pagamentos');
  return admin() ? cardPainel(G) : '';
}

// Sub-aba ASAAS: Aba visível (no topo); Pedidos encerrados e o cadastro dos PDFs (no fim).
export function blocosAsaas() {
  const pdfs = cardPdfsAdmin();
  if (!pode('guias:gerenciar') || !pode('usuarios:gerenciar')) return { topo: '', fim: pdfs };
  const G = dados();
  if (!G) return { topo: '', fim: carregando('Pedidos encerrados') + pdfs };
  return admin() ? { topo: cardTopo(G), fim: cardFeitos(G) + pdfs } : { topo: '', fim: pdfs };
}

function formatarCpf(v) {
  const d = String(v || '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

// Campos do formulário de item: guardados a cada letra, para um redesenho não apagar.
export function digitando(t) {
  if (t.dataset.guia === 'doacao') { ui.doa[t.dataset.id] = t.value; return; }
  if (t.dataset.guia === 'cpf') { t.value = formatarCpf(t.value); ui.cpf = t.value; return; }
  if (ui.item && t.dataset.guia) ui.item[t.dataset.guia] = t.value;
}

export async function enviar(form) {
  if (form.id === 'f-guia-pix') {
    await gerarPix(Number(form.dataset.pedido), document.getElementById('gp-cpf').value);
  } else if (form.id === 'f-guia-grupo') {
    const campo = document.getElementById('gg-nova');
    if (await fazer('grupo', { descricao: campo.value })) toast('Grupo cadastrado.');
  } else if (form.id === 'f-guia-ren') {
    if (await fazer('grupo', { id: form.dataset.id, descricao: document.getElementById('gg-ren').value })) { ui.grupoRen = null; avisar(); }
  } else if (form.id === 'f-guia-item') {
    const I = ui.item;
    if (!I) return;
    // Doação: sem quantidade (fica 0) e o valor é só a sugestão (vazio = sem sugestão).
    const dados = { descricao: I.descricao, quantidade: I.doacao ? 0 : I.quantidade, valor: I.doacao ? (String(I.valor ?? '').trim() || '0') : I.valor, visivel: I.visivel, cpj: !!I.cpj, doacao: !!I.doacao, pixDireto: !!I.pixDireto, pixChave: I.pixDireto ? (I.pixChave || '') : '', pixFavorecido: I.pixDireto ? (I.pixFavorecido || '') : '', geral: !!I.geral };
    if (I.foto !== undefined) dados.foto = I.foto;
    if (I.id) dados.id = I.id; else dados.grupoId = I.grupoId;
    if (await fazer('item', dados)) { toast(I.id ? 'Item salvo.' : 'Item cadastrado.'); ui.item = null; avisar(); }
  }
}

export const cliques = {
  ...cliquesPix,
  ...cliquesPainel,
  guiaminimizar(el) { const id = el.dataset.id; if (ui.minimizados.has(id)) ui.minimizados.delete(id); else ui.minimizados.add(id); avisar(); },
  guiasemsenhafechar() { ui.semSenhaFechado = true; avisar(); },
  guiacriarsenha() { ui.semSenhaFechado = true; avisar(); document.querySelector('[data-conta="criarsenha"]')?.click(); },
  guiabloco(el) { const k = el.dataset.k; if (ui.blocos.has(k)) ui.blocos.delete(k); else ui.blocos.add(k); avisar(); },
  async guiapedir(el) {
    const i = acharItem(el.dataset.id);
    if (!i || i.quantidade < 1) return;
    if (i.pixDireto) {
      if (ui.gerando) return;
      ui.gerando = true;
      avisar();
      const ok = await fazer('pedir', { itemId: i.id, quantidade: 1 });
      ui.gerando = false;
      if (ok && i.pixChave) {
        ui.pixDireto = { descricao: i.descricao, valor: i.valor, chave: i.pixChave, favorecido: i.pixFavorecido || '', novo: true };
      }
      avisar();
      return;
    }
    ui.pedir = { itemId: i.id, quantidade: 1 };
    avisar();
  },
  // Doar: o valor digitado (aceita 25, 25,50 ou 1.250,00); vazio, a sugestão do item (se houver).
  guiadoar(el) {
    const i = acharItem(el.dataset.id);
    if (!i) return;
    let t = String(ui.doa[i.id] ?? '').replace(/\s|R\$/g, '');
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    const n = t ? Math.round(Number(t) * 100) / 100 : Number(i.valor) || 0;
    if (!Number.isFinite(n) || n <= 0 || n > 100000) { toast('Digite o valor da doação (ex.: 25,50).'); return; }
    ui.pedir = { itemId: i.id, quantidade: 1, valor: n };
    avisar();
  },
  // Balão de valor: já abre a confirmação com aquele valor.
  guiadoarvalor(el) {
    const i = acharItem(el.dataset.id);
    if (!i) return;
    ui.pedir = { itemId: i.id, quantidade: 1, valor: Number(el.dataset.v) };
    avisar();
  },
  async guiacancelarmeu(el) {
    if (await confirmado('meu:' + el.dataset.id, 'cancelarMeu', { id: el.dataset.id })) toast('Pedido cancelado.');
  },
  guiapedircancel() { ui.pedir = null; avisar(); },
  guiaqtd(el) {
    const P = ui.pedir;
    const i = P && acharItem(P.itemId);
    if (!P || !i) return;
    P.quantidade = Math.min(Math.max(1, (P.quantidade || 1) + Number(el.dataset.d)), Math.max(1, i.quantidade));
    avisar();
  },
  guiamenu() { ui.menuCat = !ui.menuCat; avisar(); },
  guiacat(el) {
    ui.cat = el.dataset.cat || '';
    ui.menuCat = false;
    if (ui.cat && ui.cat !== 'pdfs') ui.minimizados.delete(ui.cat);
    avisar();
  },
  guiair(el) {
    if (el.dataset.abrir) ui.minimizados.delete(el.dataset.abrir);
    avisar();
    setTimeout(() => document.getElementById(el.dataset.alvo)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  },
  // Setas do carrossel: passa um cartão.
  guiacar(el) {
    const car = document.querySelector(`.gi-car[data-car="${el.dataset.g}"]`);
    const c = car?.children;
    if (!c?.length) return;
    const passo = c.length > 1 ? c[1].offsetLeft - c[0].offsetLeft : car.clientWidth;
    car.scrollBy({ left: Number(el.dataset.d) * passo, behavior: 'smooth' });
  },
  guiazoom(el) { ui.zoom = el.dataset.id; avisar(); },
  guiazoomfechar() { ui.zoom = null; avisar(); },
  async guiapedirok() {
    const P = ui.pedir;
    if (!P || ui.gerando) return;
    const item = acharItem(P.itemId);
    const cpf = document.getElementById('gp-cpf-pedir')?.value;
    ui.gerando = true;
    avisar();
    const antes = pendentesIds();
    const ok = await fazer('pedir', cpf ? { ...P, cpf } : P);
    ui.gerando = false;
    if (ok) {
      ui.pedir = null;
      ui.cpf = '';
      delete ui.doa[P.itemId];
      const G = estado.guias;
      if (item?.pixDireto && item.pixChave) {
        ui.pixDireto = { descricao: item.descricao, valor: item.valor * (P.quantidade || 1), chave: item.pixChave, favorecido: item.pixFavorecido || '', novo: true };
      } else if (G.aviso || !G.pix) {
        toast(G.aviso || (P.valor ? 'Doação registrada.' : 'Pedido feito.'));
      }
    }
    avisar();
    if (ok && !item?.pixDireto && estado.guias.pix) abrirPagamento(antes);
  },
  async guiacancelar(el) { if (await confirmado('gl:' + el.dataset.id, 'cancelar', { id: el.dataset.id })) toast('Pedido cancelado.'); },
};

export const mudancas = {
  async guiapub(t) { if (!(await fazer('publicar', { publicada: t.checked }))) t.checked = !t.checked; },
};
