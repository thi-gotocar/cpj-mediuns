// Tela "Compras" (pedidos de guias): a pessoa pede os itens à venda; o admin cadastra grupos e itens,
// encerra e começa pedidos (numerados), marca ok em cada linha e exporta a lista.
// Com o Pix ligado pelo root (aba ASAAS), a pessoa paga o que pediu; só o webhook do ASAAS marca como pago.

import { estado, pode, visaoAtiva, carregarGuias, avisar, veGuiasCompras } from '../estado.js';
import { cardCompras as cardPdfs, cardAdmin as cardPdfsAdmin } from './ebook.js';
import { esc, toast } from '../util.js';
import { VALORES_DOACAO } from '/shared/fila.js';
import { R, fotoUrl, plural, ui, admin, girando, rot, gruposVisiveis, seloCpj, acharItem, totalDe, itensDe, fotoItem, selo, TELA, dados, carregando, fazer, confirmado, valorCampo } from './guiasComum.js';
import { campoCpf, cardPagar, janelaPagar, pendentesIds, abrirPagamento, gerarPix, cliquesPix } from './guiasPix.js';
import { cardPainel, cardFeitos, cliquesPainel } from './guiasPainel.js';
import { cardGrupos, cliquesAdmin, mudancasAdmin } from './guiasAdmin.js';

export function limpar() {
  ui.abertos.clear(); ui.feitos.clear(); ui.minimizados.clear(); ui.meses.clear(); ui.painelAberto = false; ui.painelSel = {}; ui.blocos.clear(); ui.itemSel = {};
  Object.assign(ui, { grupoRen: null, item: null, carPos: {}, pagar: null, pedir: null, zoom: null, pix: null, gerando: false, cpf: '', ocupado: null });
}

// Um carrossel por grupo: um cartão por item (foto grande, valor e Pedir), arrastando para o lado; o próximo cartão
// aparece pela metade para mostrar que há mais. Quantidade sempre 1 (quem quer dois pede de novo).
function cartaoItem(i, fechado) {
  // Doação: três balões de valor (tocar já pede a confirmação) ou Outro valor, digitado com centavos (o valor do item
  // vem como sugestão no campo). Doação não tem estoque.
  if (i.doacao) {
    const balao = (v) => `<button type="button" class="gi-doa-b" data-act="guiadoarvalor" data-id="${i.id}" data-v="${v}" ${fechado ? 'disabled' : ''}>${R(v)}</button>`;
    return `<div class="gi-card gi-doa">${fotoItem(i, 'gi-foto gi-card-foto', true)}
      <div class="gi-info"><b>${esc(i.descricao)}${seloCpj(i)}</b><span class="muted gi-disp">Doação · você escolhe o valor</span></div>
      <div class="gi-doa-bs">${VALORES_DOACAO.map(balao).join('')}</div>
      <div class="gi-doa-outro"><label class="gi-doa-v"><span>Outro: R$</span><input type="text" inputmode="decimal" data-guia="doacao" data-id="${i.id}" maxlength="10" placeholder="${esc(Number(i.valor) > 0 ? valorCampo(i.valor) : '0,00')}" value="${esc(ui.doa[i.id] || '')}" aria-label="Outro valor de doação para ${esc(i.descricao)}" ${fechado ? 'disabled' : ''}></label>
        <button class="btn primary small" data-act="guiadoar" data-id="${i.id}" ${fechado ? 'disabled' : ''}>Doar</button></div></div>`;
  }
  // Link de pagamento (vem do Cadastro de pop up, no grupo Axé): o botão abre o link do ASAAS; não há pedido nem estoque.
  if (i.link) {
    return `<div class="gi-card">${fotoItem(i, 'gi-foto gi-card-foto', true)}
    <div class="gi-info"><b>${esc(i.descricao)}${seloCpj(i)}</b><span class="muted gi-disp">Pagamento pelo link do ASAAS</span></div>
    <a class="btn primary gi-pedir" href="${esc(i.link)}" target="_blank" rel="noopener" style="text-decoration:none;text-align:center">Quero participar${Number(i.valor) > 0 ? ' · ' + R(i.valor) : ''}</a></div>`;
  }
  const esgotado = i.quantidade < 1;
  return `<div class="gi-card">${fotoItem(i, 'gi-foto gi-card-foto', true)}
    <div class="gi-info"><b>${esc(i.descricao)}${seloCpj(i)}</b>
      <span class="muted gi-disp">${esgotado ? 'Sem estoque' : plural(i.quantidade, 'disponível', 'disponíveis')}</span></div>
    <button class="btn primary gi-pedir" data-act="guiapedir" data-id="${i.id}" ${fechado || esgotado ? 'disabled' : ''}>${esgotado ? 'Esgotado' : `Pedir · ${R(i.valor)}`}</button></div>`;
}

function cardItens(G) {
  const grupos = gruposVisiveis(G);
  // Cada grupo tem o seu pedido: o que está fechado mostra o aviso e não deixa pedir.
  const tudoFechado = grupos.length && grupos.every((g) => !g.aberto);
  let h = tudoFechado ? '<div class="card"><p class="gi-aviso">Os pedidos estão fechados no momento.</p></div>' : '';
  if (!grupos.length) return h + '<div class="card"><p class="muted" style="margin:0">Nenhum item à venda no momento.</p></div>';
  // Cada bloco pode ser minimizado (começa aberto).
  return h + grupos.map((g) => {
    const fechado = !g.aberto;
    const min = ui.minimizados.has(g.id);
    const n = g.itens.length;
    const cab = `<button class="grp-h dobra" data-act="guiaminimizar" data-id="${g.id}" aria-expanded="${!min}"><h2>${esc(g.descricao)}</h2>
      <span class="count">${plural(n, 'item', 'itens')} <span class="seta" aria-hidden="true">${min ? '▸' : '▾'}</span></span></button>`;
    if (min) return `<div class="card">${cab}</div>`;
    // Com mais de um item: setas e "1 de N" (arrastar também passa; a posição atualiza ao rolar).
    const nav = n > 1 ? `<div class="gi-car-nav"><button type="button" class="btn small" data-act="guiacar" data-g="${g.id}" data-d="-1" aria-label="Item anterior">‹</button>
      <span class="muted" data-car-n="${g.id}">1 de ${n}</span>
      <button type="button" class="btn small" data-act="guiacar" data-g="${g.id}" data-d="1" aria-label="Próximo item">›</button></div>` : '';
    return `<div class="card">${cab}${fechado && !tudoFechado ? '<p class="gi-aviso">Os pedidos deste grupo estão fechados no momento.</p>' : ''}
      <div class="gi-car${n === 1 ? ' gi-car-1' : ''}" data-car="${g.id}">${g.itens.map((i) => cartaoItem(i, fechado)).join('')}</div>${nav}</div>`;
  }).join('');
}

// O redesenho recria o carrossel no começo: devolve a rolagem de antes e acerta o "N de M".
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
  const M = G.meus || [];
  const lista = M.length
    ? `<ul class="gi-meus">${M.map((l) => `<li><span class="gi-meu-desc"><b>${esc(l.descricao)}</b><span class="muted">Pedido nº ${l.pedido}${selo(l)}</span></span>
        <span class="gi-meu-val">${l.quantidade}x · <b>${R(l.valor * l.quantidade)}</b></span></li>`).join('')}</ul>
       <div class="meu-tot"><span>Valor total</span><b>${R(totalDe(M))}</b></div>`
    : '<p class="muted" style="margin:0">Você ainda não fez nenhum pedido.</p>';
  // Pode ser minimizado (começa aberto, como os blocos de itens); minimizado, mostra quantos itens e o total.
  const min = ui.minimizados.has('meus');
  const cab = `<button class="grp-h dobra" data-act="guiaminimizar" data-id="meus" aria-expanded="${!min}"><h2>Seus pedidos</h2>
    <span class="count">${min && M.length ? `${plural(itensDe(M), 'item', 'itens')} · ${R(totalDe(M))} ` : ''}<span class="seta" aria-hidden="true">${min ? '▸' : '▾'}</span></span></button>`;
  if (min) return `<div class="card">${cab}</div>`;
  return `<div class="card">${cab}${lista}
    <p class="gi-suporte">* Para cancelar, entre em contato com o suporte.</p></div>`;
}

function janelaPedir() {
  const P = ui.pedir;
  const i = P && acharItem(P.itemId);
  if (!i) return '';
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="gp-t"><div class="modal">
    <h3 id="gp-t">${P.valor ? 'Confirmar doação?' : 'Confirmar pedido?'}</h3>
    <p style="margin:0"><b>${esc(i.descricao)}</b> · ${R(P.valor || i.valor)}</p>
    ${estado.guias.pix ? `<p class="muted" style="margin:0">Ao confirmar, geramos o link de pagamento Pix (ASAAS). O pedido aparece como pago quando o banco confirmar.</p>
      ${estado.guias.pixPrecisaCpf ? campoCpf('gp-cpf-pedir') : ''}` : ''}
    <p class="muted" style="margin:0">Para cancelar depois, só entrando em contato com o suporte.</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="guiapedircancel">Voltar</button><button class="btn primary" data-act="guiapedirok" ${ui.gerando ? 'disabled' : ''}>${ui.gerando ? girando(estado.guias.pix ? 'Gerando link…' : 'Enviando…') : P.valor ? 'Confirmar doação' : 'Confirmar pedido'}</button></div>
  </div></div>`;
}

// ---------- admin ----------
function cardTopo(G) {
  return `<div class="card adm ervas-pub" ${TELA}><label class="of-sw"><input type="checkbox" role="switch" data-act="guiapub" ${G.publicada ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Aba visível para todos</b></label></div>`;
}

// Foto do item em tela cheia (mesmo visual da aba Fotos); tocar em qualquer lugar fecha.
function telaFoto() {
  const i = ui.zoom && acharItem(ui.zoom);
  if (!i?.fotoV) return '';
  return `<div class="ft-luz" role="dialog" aria-modal="true" aria-label="Foto de ${esc(i.descricao)}" data-act="guiazoomfechar">
    <div class="ft-luz-topo"><span class="ft-luz-tit">${esc(i.descricao)}</span><button class="btn small" data-act="guiazoomfechar" aria-label="Fechar">✕</button></div>
    <div class="ft-luz-img"><img src="${esc(fotoUrl(i))}" alt=""></div>
    <div class="ft-luz-rodape"><b>${R(i.valor)}</b><span class="muted">${plural(i.quantidade, 'disponível', 'disponíveis')}</span></div></div>`;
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
  // Os PDFs à venda vêm depois dos itens, como mais um bloco de compra. O resto do admin fica nas sub-abas Pedidos
  // (Pedidos e pagamentos) e ASAAS (Aba visível, Pedidos encerrados e o cadastro dos PDFs).
  h += cardPagar(G) + cardItens(G) + cardPdfs() + cardMeus(G);
  if (admin()) h += cardGrupos(G);
  setTimeout(restaurarCarrosseis, 0);
  return h + janelaPedir() + janelaPagar() + telaFoto() + '</section>';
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

// Campos do formulário de item: guardados a cada letra, para um redesenho não apagar.
export function digitando(t) {
  if (t.dataset.guia === 'doacao') { ui.doa[t.dataset.id] = t.value; return; }
  if (t.dataset.guia === 'cpf') { ui.cpf = t.value; return; }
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
    const dados = { descricao: I.descricao, quantidade: I.doacao ? 0 : I.quantidade, valor: I.doacao ? (String(I.valor ?? '').trim() || '0') : I.valor, visivel: I.visivel, cpj: !!I.cpj, doacao: !!I.doacao, geral: !!I.geral };
    if (I.foto !== undefined) dados.foto = I.foto;
    if (I.id) dados.id = I.id; else dados.grupoId = I.grupoId;
    if (await fazer('item', dados)) { toast(I.id ? 'Item salvo.' : 'Item cadastrado.'); ui.item = null; avisar(); }
  }
}

export const cliques = {
  ...cliquesPix,
  ...cliquesPainel,
  ...cliquesAdmin,
  guiadobrar(el) { const id = el.dataset.id; if (ui.abertos.has(id)) ui.abertos.delete(id); else ui.abertos.add(id); avisar(); },
  guiaminimizar(el) { const id = el.dataset.id; if (ui.minimizados.has(id)) ui.minimizados.delete(id); else ui.minimizados.add(id); avisar(); },
  guiasemsenhafechar() { ui.semSenhaFechado = true; avisar(); },
  guiacriarsenha() { ui.semSenhaFechado = true; avisar(); document.querySelector('[data-conta="criarsenha"]')?.click(); },
  guiabloco(el) { const k = el.dataset.k; if (ui.blocos.has(k)) ui.blocos.delete(k); else ui.blocos.add(k); avisar(); },
  guiapedir(el) {
    const i = acharItem(el.dataset.id);
    if (!i) return;
    if (i.quantidade < 1) return;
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
  guiapedircancel() { ui.pedir = null; avisar(); },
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
      // Com o Pix, a janela de pagamento abre em seguida (o aviso só aparece quando o ASAAS falhou).
      if (G.aviso || !G.pix) toast(G.aviso || (P.valor ? 'Doação registrada.' : 'Pedido feito.'));
    }
    avisar();
    if (ok && estado.guias.pix) abrirPagamento(antes);
  },
  async guiacancelar(el) { if (await confirmado('gl:' + el.dataset.id, 'cancelar', { id: el.dataset.id })) toast('Pedido cancelado.'); },
};

export const mudancas = {
  ...mudancasAdmin,
  async guiapub(t) { if (!(await fazer('publicar', { publicada: t.checked }))) t.checked = !t.checked; },
};
