// Compras (guias): pagamento pelo Pix (cobrança, CPF, janela de pagar) — só com o Pix ligado pelo root.

import { estado, carregarGuias, avisar } from '../estado.js';
import { esc, toast, conferirPagamentoAos } from '../util.js';
import { R, dia, ui, girando, rot, fazer } from './guiasComum.js';

// Gera o código Pix copia e cola (EMVCo / BR Code) para itens de Pix direto (sem ASAAS).
const tlv = (id, v) => `${id}${String(v.length).padStart(2, '0')}${v}`;
function crc16(s) {
  let c = 0xffff;
  for (let i = 0; i < s.length; i++) {
    c ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
function pixBrCode(chave, favorecido, valor) {
  if (!chave) return '';
  const limpo = (s, max) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, max);
  const corpo = tlv('00', '01')
    + tlv('26', tlv('00', 'br.gov.bcb.pix') + tlv('01', String(chave).trim()))
    + tlv('52', '0000') + tlv('53', '986')
    + (Number(valor) > 0 ? tlv('54', Number(valor).toFixed(2)) : '')
    + tlv('58', 'BR') + tlv('59', limpo(favorecido, 25) || 'CPJ')
    + tlv('60', 'SAO PAULO') + tlv('62', tlv('05', '***')) + '6304';
  return corpo + crc16(corpo);
}

// Conferência automática do Pix enquanto a janela de pagamento está aberta (e na volta do app do banco).
let conferindo = null;
export function pararConferencia() {
  if (conferindo) { conferindo.parar(); conferindo = null; }
}
function conferir(ligar) {
  if (!ligar) { pararConferencia(); return; }
  if (conferindo) return;
  conferindo = { parar: conferirPagamentoAos(() => carregarGuias(true), '.gi-pagar-modal .gi-pix', () => { conferindo = null; }) };
}

// Uma cobrança pendente, na janela de pagamento: copia e cola primeiro (mais usado no celular), link, QR e vencimento.
function cobrancaPix(c) {
  const cc = 'gp-cc-' + c.id;
  return `<div class="gi-pix">
    <div class="gi-pix-h"><b>Pagamento · pedido nº ${c.pedido}</b><b>${R(c.valor)}</b></div>
    ${c.itens?.length ? `<span class="muted">${esc(c.itens.join(', '))}</span>` : ''}
    ${c.pixPayload ? `<button class="btn primary" data-act="guiapixcopiar" data-cc="${cc}"><span aria-hidden="true">📋</span> Copiar código Pix</button>
      <label class="field">Pix copia e cola<textarea id="${cc}" readonly rows="2">${esc(c.pixPayload)}</textarea></label>` : ''}
    ${c.link ? `<a class="btn ${c.pixPayload ? '' : 'primary'}" href="${esc(c.link)}" target="_blank" rel="noopener">${c.forma === 'UNDEFINED' ? 'Pagar pelo link (Pix ou cartão de crédito)' : 'Pagar pelo link (Pix)'}</a>` : ''}
    ${c.pixImagem ? `<img class="gi-pix-qr" src="data:image/png;base64,${c.pixImagem}" alt="QR Code do Pix de ${R(c.valor)}">` : ''}
    ${c.vencimento ? `<span class="muted">Vence em ${dia(c.vencimento + 'T12:00:00')}.</span>` : ''}
    <p class="muted" style="margin:0">Aguardando confirmação automática do banco${conferindo ? '…' : '.'} Ao voltar do app do banco, conferimos na hora.</p>
    <button class="btn small" data-act="guiapixatualizar">${rot('atualizar', '↻ Já paguei, atualizar', 'Atualizando…')}</button></div>`;
}

// Link de pagamento: cobranças pendentes (link, QR e copia e cola) e, para o que ficou sem link
// (o ASAAS falhou no Pedir, ou o link venceu ou foi cancelado), o botão para gerar de novo.
function blocoPix(G) {
  const M = G.meus || [];
  let h = '';
  // Itens de Pix direto (fora do ASAAS) ainda não pagos: aparecem mesmo se o ASAAS estiver desligado.
  const diretos = M.filter((l) => !l.pago && l.pixDireto && l.pixChave);
  h += diretos.map((l) => `<div class="gi-pix-linha"><span><b>Pedido nº ${l.pedido} · ${R(l.valor * l.quantidade)}</b>
      <span class="muted">${esc(l.descricao)} · Pix direto</span></span>
    <button class="btn primary small" data-act="guiapixdireto" data-id="${l.id}">Ver Pix</button></div>`).join('');
  if (!G.pix) return h;
  const pendentes = (G.cobrancas || []).filter((c) => c.status === 'pendente');
  // No bloco, uma linha por link (o QR e o copia e cola abrem na janela, para não empurrar os itens para baixo).
  h += pendentes.map((c) => `<div class="gi-pix-linha"><span><b>Pedido nº ${c.pedido} · ${R(c.valor)}</b>
      ${c.itens?.length ? `<span class="muted">${esc(c.itens.join(', '))}</span>` : ''}</span>
    <button class="btn primary small" data-act="guiapagarabrir" data-id="${c.id}">Pagar</button></div>`).join('');
  // O que ainda não está pago nem num link pendente, por pedido (exclui Pix direto).
  const comLink = new Set(pendentes.map((c) => c.pedido));
  const porPedido = new Map();
  M.filter((l) => !l.pago && !l.pixDireto && (l.pix !== 'pendente' || !comLink.has(l.pedido))).forEach((l) => porPedido.set(l.pedido, (porPedido.get(l.pedido) || 0) + l.valor * l.quantidade));
  [...porPedido].filter(([, v]) => v > 0).sort((a, b) => a[0] - b[0]).forEach(([n, v]) => {
    if (ui.pix === n) {
      h += `<form id="f-guia-pix" class="gi-pix" data-pedido="${n}" autocomplete="off">
        <div class="gi-pix-h"><b>Pagar pedido nº ${n}</b><b>${R(v)}</b></div>
        ${campoCpf('gp-cpf')}
        <div class="row" style="justify-content:flex-end;gap:8px"><button type="button" class="btn" data-act="guiapixcancel">Voltar</button><button class="btn primary" type="submit" ${ui.gerando ? 'disabled' : ''}>${ui.gerando ? girando('Gerando…') : 'Gerar link'}</button></div></form>`;
    } else {
      h += `<button class="btn primary gi-pix-bt" data-act="guiapix" data-n="${n}" ${ui.gerando ? 'disabled' : ''}>${ui.gerando ? girando('Gerando link…') : `Gerar link de pagamento · pedido nº ${n} · ${R(v)}`}</button>`;
    }
  });
  return h;
}

// CPF: pedido só no primeiro link da pessoa; vai direto para o ASAAS (o app não guarda).
export const campoCpf = (id) => `<label class="field">Seu CPF (só no primeiro pagamento; vai direto para o ASAAS)<input type="text" id="${id}" data-guia="cpf" inputmode="numeric" maxlength="14" placeholder="000.000.000-00" value="${esc(ui.cpf)}" required></label>`;

// 💳 Falta pagar: no topo da aba, só quando há link aguardando pagamento ou pedido sem link (com o Pix ligado).
export function cardPagar(G) {
  const pix = blocoPix(G);
  if (!pix) return '';
  return `<div class="card gi-pagar" id="gi-pagar"><div class="grp-h"><h2>💳 Falta pagar</h2></div>${pix}</div>`;
}

// Janela aberta logo depois de pedir (ou de gerar o link): o pagamento ali mesmo, sem procurar na tela.
// Fechar não perde nada: o pagamento continua no Falta pagar.
export function janelaPagar() {
  if (!ui.pagar || !estado.guias) { conferir(false); return ''; }
  const C = ui.pagar.ids.map((id) => (estado.guias.cobrancas || []).find((c) => c.id === id)).filter(Boolean);
  const pend = C.filter((c) => c.status === 'pendente');
  const pagas = C.filter((c) => c.status === 'paga');
  conferir(!!pend.length);
  if (!pend.length && !pagas.length) return '';
  return `<div class="modal-fundo gi-pagar-fundo" role="dialog" aria-modal="true" aria-labelledby="gpm-t"><div class="modal gi-pagar-modal">
    <h3 id="gpm-t">${!pend.length ? 'Pagamento confirmado' : ui.pagar.novo ? 'Pedido feito! Agora é só pagar' : 'Pagamento'}</h3>
    ${pagas.map((c) => `<p style="margin:0">✅ Pedido nº ${c.pedido} · ${R(c.valor)} pago.</p>`).join('')}
    ${pend.map((c) => cobrancaPix(c)).join('')}
    <div class="row" style="justify-content:flex-end"><button class="btn" data-act="guiapagarfechar">${pend.length ? 'Pagar depois' : 'Fechar'}</button></div>
  </div></div>`;
}

// Janela de Pix direto (item fora do ASAAS): mostra o valor, favorecido, chave Pix e copia e cola.
export function janelaPixDireto() {
  const D = ui.pixDireto;
  if (!D) return '';
  const br = pixBrCode(D.chave, D.favorecido, D.valor);
  return `<div class="modal-fundo gi-pagar-fundo" role="dialog" aria-modal="true" aria-labelledby="gpd-t"><div class="modal gi-pagar-modal">
    <h3 id="gpd-t">${D.novo ? 'Pedido feito! Pague pelo Pix' : 'Pagamento via Pix direto'}</h3>
    <div class="gi-pix">
      <div class="gi-pix-h"><b>${esc(D.descricao)}</b><b>${R(D.valor)}</b></div>
      ${D.favorecido ? `<span class="muted">Favorecido: <b>${esc(D.favorecido)}</b></span>` : ''}
      ${br ? `<button class="btn primary" data-act="guiapixcopiar" data-cc="gp-cc-direto"><span aria-hidden="true">📋</span> Copiar código Pix</button>
        <label class="field">Pix copia e cola<textarea id="gp-cc-direto" readonly rows="2">${esc(br)}</textarea></label>` : ''}
      <label class="field">Chave Pix<input type="text" id="gp-chave-direto" readonly value="${esc(D.chave)}"></label>
      <button class="btn small" data-act="guiapixcopiar" data-cc="gp-chave-direto">Copiar chave Pix</button>
      <p class="muted" style="margin:0">Este item é pago direto pelo Pix (fora do ASAAS). Envie o comprovante para a administração confirmar o pagamento.</p>
    </div>
    <div class="row" style="justify-content:flex-end"><button class="btn" data-act="guiapixdiretofechar">Fechar</button></div>
  </div></div>`;
}

// Depois de pedir ou de gerar o link: abre a janela com as cobranças novas (pedido com venda e doação gera duas).
// Sem cobrança nova (o ASAAS falhou), sobe até o Falta pagar, onde está o Gerar link.
export const pendentesIds = () => new Set((estado.guias?.cobrancas || []).filter((c) => c.status === 'pendente').map((c) => c.id));

export function abrirPagamento(antes) {
  const novas = [...pendentesIds()].filter((id) => !antes.has(id));
  if (novas.length) { ui.pagar = { ids: novas, novo: true }; avisar(); return; }
  setTimeout(() => document.getElementById('gi-pagar')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
}

export async function gerarPix(pedido, cpf) {
  if (ui.gerando) return;
  ui.gerando = true;
  avisar();
  const antes = pendentesIds();
  const ok = await fazer('pix', cpf ? { pedido, cpf } : { pedido });
  ui.gerando = false;
  if (ok) { ui.pix = null; ui.cpf = ''; }
  avisar();
  if (ok) abrirPagamento(antes);
}

export const cliquesPix = {
  guiapix(el) {
    const n = Number(el.dataset.n);
    if (estado.guias.pixPrecisaCpf) { ui.pix = n; avisar(); } else gerarPix(n);
  },
  guiapixcancel() { ui.pix = null; avisar(); },
  async guiapixatualizar() {
    if (ui.ocupado) return;
    ui.ocupado = 'atualizar';
    avisar();
    try { await carregarGuias(true); } finally { ui.ocupado = null; avisar(); }
  },
  guiapagarfechar() { ui.pagar = null; pararConferencia(); avisar(); },
  guiapagarabrir(el) { ui.pagar = { ids: [el.dataset.id], novo: false }; avisar(); },
  guiapixdireto(el) {
    const l = (estado.guias?.meus || []).find((x) => x.id === el.dataset.id);
    if (!l?.pixChave) return;
    ui.pixDireto = { descricao: l.descricao, valor: l.valor * l.quantidade, chave: l.pixChave, favorecido: l.pixFavorecido || '', novo: false };
    avisar();
  },
  guiapixdiretofechar() { ui.pixDireto = null; avisar(); },
  guiapixcopiar(el) {
    const t = document.getElementById(el.dataset.cc);
    const fb = () => { t.focus(); t.select(); toast('Código selecionado. Copie com o menu do aparelho.'); };
    try { navigator.clipboard.writeText(t.value).then(() => toast('Código Pix copiado.'), fb); } catch { fb(); }
  },
};
