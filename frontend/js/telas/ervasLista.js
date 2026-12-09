// Ervas (admin): exportar a lista (imagem, texto e CSV, para o fornecedor ou a cobrança) e quem já pagou.

import { reais, textoFornecedor, csvFornecedor, textoCobranca, csvCobranca, linhaEvento, itensCompra } from '/shared/ervas.js';
import { estado, avisar } from '../estado.js';
import { esc, toast, baixar, hoje } from '../util.js';
import { api } from '../api.js';
import { gerarImagemLista, compartilharImagem } from '../imagemLista.js';
import { val } from './ervasComum.js';
import { tabelaCompra } from './ervasCompra.js';

// Dados da imagem do pedido ao fornecedor ou da cobrança.
function dadosImagem(E, r, vista) {
  const sub = linhaEvento({ gira: E.gira, data: E.data }) || new Date().toLocaleDateString('pt-BR');
  if (vista === 'fornecedor') {
    const itens = itensCompra(E.ervas, r);
    return { rotulo: 'Pedido de ervas', titulo: 'Pedido ao fornecedor', subtitulo: sub,
      linhas: itens.map((t) => ({ texto: t.nome, valor: 'x' + t.quantidade })), rodape: `Total: ${itens.length} erva${itens.length === 1 ? '' : 's'}` };
  }
  return { rotulo: 'Ervas', titulo: 'Cobrança', subtitulo: sub + (r.totalFrete ? ` · frete ${reais(r.totalFrete)} ÷ ${r.pessoas.length}` : ''),
    linhas: r.pessoas.map((p) => ({ texto: p.nome, valor: reais(p.total),
      sub: `${p.itens.map((i) => i.nome + (i.quantidade > 1 ? ' x' + i.quantidade : '')).join(', ')} (${reais(p.subtotal)})${p.frete ? ` + frete ${reais(p.frete)}` : ''}` })),
    rodape: `Total a receber: ${reais(r.totalGeral)}` };
}

// Pedido ao fornecedor (quantidades da Compra) ou Cobrança (pedidos da corrente): o texto e Copiar, WhatsApp, Planilha e
// Imagem. Cada vista é de um passo; estado.ervasVista diz qual está aberta (Copiar, Planilha e Imagem usam).
function exportacao(E, r, vista) {
  estado.ervasVista = vista;
  const faltam = r.faltamPrecos.length;
  if (vista === 'fornecedor' && !itensCompra(E.ervas, r).length) return '<p class="muted" style="margin:0">Nenhuma erva pedida ou com quantidade em Preços e porções.</p>';
  if (vista === 'cobranca' && !r.pessoas.length) return '<p class="muted" style="margin:0">Ninguém pediu ervas ainda.</p>';
  if (vista === 'cobranca' && faltam) return `<div class="warnbox">Falta o preço de: <b>${r.faltamPrecos.map(esc).join(', ')}</b>. Preencha em Preços e porções para cobrar.</div>`;
  const ev = { gira: E.gira, data: E.data };
  const txt = vista === 'fornecedor' ? textoFornecedor(E.ervas, r, new Date(), ev) : textoCobranca(r, new Date(), ev);
  const titulo = vista === 'fornecedor' ? 'Pedido ao fornecedor' : 'Cobrança';
  const img = estado.ervasImg && estado.ervasImg.chave === vista + txt;
  return `<div class="grp exp">
      <textarea id="ev-txt" readonly aria-label="${titulo}">${esc(txt)}</textarea>
      <div class="cp-bts">
        <button class="btn primary" data-act="copiarervas"><span aria-hidden="true">📋</span> Copiar</button>
        <a class="btn" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener"><span aria-hidden="true">💬</span> WhatsApp</a>
        <button class="btn" data-act="csvervas"><span aria-hidden="true">📄</span> Planilha</button>
        <button class="btn" data-act="imgervas"><span aria-hidden="true">🖼️</span> ${img ? 'Atualizar imagem' : 'Imagem'}</button>
      </div>
      ${img ? `<img class="prev" src="${estado.ervasImg.url}" alt="Imagem: ${titulo}">
        <div class="cp-bts"><button class="btn primary" data-act="shareimgervas"><span aria-hidden="true">📤</span> Compartilhar</button><button class="btn" data-act="saveimgervas"><span aria-hidden="true">💾</span> Salvar imagem</button></div>` : ''}
    </div>`;
}

// Cobrar a turma: a cobrança e, recolhida, a lista de quem pediu com um checkbox de pago (grava na hora; vale até a Nova
// compra). As marcas vêm do servidor na primeira abertura do passo.
let pagosAberto = false;

let lendoPagos = false;

function listaPagos(r) {
  if (estado.ervasPagos === undefined && !lendoPagos) {
    lendoPagos = true;
    api('GET', '/ervas?lista=pagos').then((x) => { estado.ervasPagos = x.pagos || []; }, (e) => { toast(e.message); estado.ervasPagos = []; })
      .finally(() => { lendoPagos = false; avisar(); });
  }
  const pagos = new Set(estado.ervasPagos || []);
  const n = r.pessoas.filter((p) => pagos.has(p.chave)).length;
  const cab = `<button type="button" class="grp-h dobra er-pagos-h" data-act="erpagosab" aria-expanded="${pagosAberto}"><h3>✅ Quem já pagou</h3>
    <span class="count">${estado.ervasPagos === undefined ? '…' : `${n} de ${r.pessoas.length}`} <span class="seta" aria-hidden="true">${pagosAberto ? '▾' : '▸'}</span></span></button>`;
  if (!pagosAberto) return `<div class="grp er-pagos">${cab}</div>`;
  return `<div class="grp er-pagos">${cab}<div class="er-pagos-l">${r.pessoas.map((p) => `<label class="er-pago${pagos.has(p.chave) ? ' ok' : ''}">
      <input type="checkbox" data-act="erpago" data-chave="${esc(p.chave)}" ${pagos.has(p.chave) ? 'checked' : ''} ${estado.ervasPagos === undefined ? 'disabled' : ''}>
      <span class="er-pago-n">${esc(p.nome)}</span><b>${reais(p.total)}${p.semPreco ? ' +?' : ''}</b></label>`).join('')}</div></div>`;
}

// Passo 3: a tabela do pedido, o Pedido ao fornecedor e Fechar / Reabrir a lista.
export function corpoFornecedor(E, r) {
  return `<div class="grp"><h3>Pedido</h3><div id="cp-tabela">${tabelaCompra(E, r)}</div></div>
    ${exportacao(E, r, 'fornecedor')}
    <div class="cp-bts">${E.aberta ? '<button class="btn" data-act="pedirfechar"><span aria-hidden="true">🔒</span> Fechar a lista</button>'
      : '<button class="btn primary" data-act="abrir"><span aria-hidden="true">🔓</span> Reabrir a lista</button>'}</div>`;
}

// Passo 4: a cobrança de cada um (texto, WhatsApp, planilha, imagem) e quem já pagou.
export function corpoCobranca(E, r) {
  return `${exportacao(E, r, 'cobranca')}${r.pessoas.length ? listaPagos(r) : ''}`;
}

export const cliquesLista = {
  erpagosab() { pagosAberto = !pagosAberto; avisar(); },
  async imgervas() {
    const E = estado.ervas;
    const r = E.pedidos;
    const vista = estado.ervasVista;
    try {
      const blob = await gerarImagemLista(dadosImagem(E, r, vista));
      if (estado.ervasImg) URL.revokeObjectURL(estado.ervasImg.url);
      estado.ervasImg = { chave: vista + val('ev-txt'), blob, url: URL.createObjectURL(blob), nome: (vista === 'fornecedor' ? 'pedido-ervas-' : 'cobranca-ervas-') + hoje() + '.png' };
      avisar();
    } catch (e) { toast(e.message); }
  },
  async shareimgervas() {
    const i = estado.ervasImg;
    if (i && !(await compartilharImagem(i.blob, i.nome, 'Ervas'))) toast('Este aparelho não compartilha imagens daqui. Use Salvar imagem.');
  },
  saveimgervas() { const i = estado.ervasImg; if (i) baixar(i.url, i.nome); },
  copiarervas() {
    const txt = val('ev-txt');
    const fb = () => { const t = document.getElementById('ev-txt'); t.focus(); t.select(); toast('Lista selecionada. Copie com o menu do aparelho.'); };
    try { navigator.clipboard.writeText(txt).then(() => toast('Copiado.'), fb); } catch { fb(); }
  },
  csvervas() {
    const r = estado.ervas.pedidos;
    if (!r) return;
    const fornecedor = estado.ervasVista === 'fornecedor';
    const csv = fornecedor ? csvFornecedor(estado.ervas.ervas, r) : csvCobranca(r);
    baixar(new Blob([csv], { type: 'text/csv;charset=utf-8' }), (fornecedor ? 'pedido-ervas-' : 'cobranca-ervas-') + hoje() + '.csv');
  },
};

export const mudancasLista = {
  // Quem já pagou: grava na hora; se falhar, o checkbox volta.
  async erpago(t) {
    const chave = t.dataset.chave;
    try { estado.ervasPagos = (await api('POST', '/ervas', { acao: 'pago', chave, pago: t.checked })).pagos || []; } catch (e) { toast(e.message); t.checked = !t.checked; }
    avisar();
  },
};
