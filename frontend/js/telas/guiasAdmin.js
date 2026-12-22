// Sub-aba "Cadastro" (Compras): cadastro do admin — grupos e itens (com foto).

import { estado, avisar, carregarGuias } from '../estado.js';
import { esc, toast } from '../util.js';
import { siglaOu } from '/shared/config.js';
import { abrirImagem, reduzirJpeg, base64 } from '../foto.js';
import { R, plural, ui, admin, rot, seloCpj, acharItem, fotoItem, telaFoto, fazer, confirmado, valorCampo } from './guiasComum.js';

export function limpar() {
  ui.abertos.clear(); ui.blocos.clear();
  Object.assign(ui, { grupoRen: null, item: null, zoom: null, ocupado: null });
}

function formItem(I) {
  // Foto nova escolhida (ou removida) no formulário; senão, a do item salvo.
  const salvo = I.id ? acharItem(I.id) : null;
  const fonte = I.foto !== undefined ? (I.foto ? { foto: I.foto } : null) : (salvo?.fotoV ? salvo : null);
  const temFoto = !!fonte;
  const tipo = I.doacao ? 'doacao' : I.pixDireto ? 'pix_direto' : 'produto';
  return `<form id="f-guia-item" class="gi-form" autocomplete="off">
    <h3>${I.id ? 'Editar item' : 'Novo item'}</h3>
    <label class="field">Tipo<select data-act="guiaitemtipo">
      <option value="produto"${tipo === 'produto' ? ' selected' : ''}>Produto (com estoque · ASAAS)</option>
      <option value="pix_direto"${tipo === 'pix_direto' ? ' selected' : ''}>Produto (Pix direto · sem ASAAS)</option>
      <option value="doacao"${tipo === 'doacao' ? ' selected' : ''}>Doação (valor livre · conta Mensalidade)</option>
    </select></label>
    <label class="field">Descrição<input type="text" id="gi-desc" data-guia="descricao" maxlength="120" value="${esc(I.descricao)}" required></label>
    <div class="gi-foto-campo">${fotoItem(fonte ? { foto: fonte.foto, id: fonte.id, fotoV: fonte.fotoV } : {}, 'gi-foto')}
      <label class="btn small">📷 ${temFoto ? 'Trocar foto' : 'Pôr foto'}<input type="file" accept="image/*" data-act="guiafoto" hidden></label>
      ${temFoto ? '<button type="button" class="btn link" data-act="guiatirafoto">Remover</button>' : ''}</div>
    <div class="row gi-nums">
      ${I.doacao ? '' : `<label class="field">Quantidade disponível<input type="number" id="gi-qtd" data-guia="quantidade" min="0" max="9999" inputmode="numeric" value="${esc(I.quantidade)}" required></label>`}
      ${I.doacao
        ? `<label class="field">Valor sugerido (R$)<input type="text" id="gi-valor" data-guia="valor" inputmode="decimal" placeholder="opcional" value="${esc(Number(String(I.valor).replace(',', '.')) > 0 ? I.valor : '')}"></label>`
        : `<label class="field">Valor (R$)<input type="text" id="gi-valor" data-guia="valor" inputmode="decimal" placeholder="0,00" value="${esc(I.valor)}" required></label>`}
    </div>
    ${I.doacao ? '<p class="muted" style="margin:0;font-size:.85rem">Doação: quem pede digita o valor; o sugerido aparece no campo. O Pix vai para a conta Mensalidade do ASAAS.</p>' : ''}
    ${I.pixDireto ? `<label class="field">Chave Pix<input type="text" id="gi-pix-chave" data-guia="pixChave" maxlength="140" placeholder="CPF, CNPJ, e-mail, celular ou chave aleatória" value="${esc(I.pixChave || '')}" required></label>
      <label class="field">Favorecido (opcional)<input type="text" id="gi-pix-fav" data-guia="pixFavorecido" maxlength="80" placeholder="Nome de quem recebe o Pix" value="${esc(I.pixFavorecido || '')}"></label>
      <p class="muted" style="margin:0;font-size:.85rem">Pix direto: não gera link no ASAAS nem pede CPF. Ao pedir, o app mostra a chave e o código Pix; o admin confirma o pagamento em Pedidos.</p>` : ''}
    <label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemvisform" ${I.visivel ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível</b></label>
    <label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemcpjform" ${I.cpj ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>${esc(siglaOu('Só corrente'))}</b> <span class="muted">— produto e preço só para a corrente</span></label>
    <label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemgeralform" ${I.geral ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Na aba Geral</b> <span class="muted">— também aparece em destaque na aba Geral</span></label>
    <div class="row" style="justify-content:flex-end;gap:8px"><button type="button" class="btn" data-act="guiaitemcancel">Cancelar</button><button class="btn primary" type="submit">${rot('item', 'Salvar item', 'Salvando…')}</button></div>
  </form>`;
}

function itemAdmin(i) {
  if (ui.item && ui.item.id === i.id) return formItem(ui.item);
  const esgotado = !i.doacao && !i.link && i.quantidade < 1;
  const selos = seloCpj(i)
    + (i.doacao ? ' <span class="badge new" title="Cobrado na conta Mensalidade do ASAAS">Doação</span>' : '')
    + (i.pixDireto ? ' <span class="badge" title="Pago por Pix direto, sem ASAAS">Pix direto</span>' : '')
    + (i.geral ? ' <span class="badge pleno" title="Também aparece na aba Geral">Na Geral</span>' : '')
    + (esgotado ? ' <span class="badge re">Esgotado</span>' : '');
  const controles = i.link
    ? '<span class="muted gi-link-nota">Editado no Cadastro de pop up (aba ASAAS)</span>'
    : `<label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemvis" data-id="${i.id}" ${i.visivel ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><span class="muted">Visível</span></label>
       <label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemgeral" data-id="${i.id}" ${i.geral ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><span class="muted">Na aba Geral</span></label>`;
  const acoes = i.link ? '' : `<div class="gi-acao gi-acao-adm">
    <button class="btn small" data-act="guiaeditaritem" data-id="${i.id}" aria-label="Editar ${esc(i.descricao)}">✎</button>
    <button class="btn small" data-act="guiaduplicaritem" data-id="${i.id}" title="Duplicar item" aria-label="Duplicar ${esc(i.descricao)}"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/></svg></button>
    ${estado.confirm === 'gi:' + i.id ? `<button class="btn small danger" data-act="guiaexcluiritem" data-id="${i.id}">${rot('excluirItem', 'Excluir?', 'Excluindo…')}</button>` : `<button class="btn small danger" data-act="askdel" data-k="gi:${i.id}" aria-label="Excluir ${esc(i.descricao)}">✕</button>`}
  </div>`;
  return `<div class="gi-item gi-adm${i.visivel ? '' : ' oculto'}${i.link ? ' gi-adm-link' : ''}">${fotoItem(i, 'gi-foto', true)}
    <div class="gi-info"><b>${esc(i.descricao)}${selos}</b><span class="gi-valor">${i.doacao ? (Number(i.valor) > 0 ? `${R(i.valor)} <small class="muted">sugerido</small>` : 'Valor livre') : R(i.valor)}</span><span class="muted gi-disp">${i.link ? 'Link de pagamento · vem do Cadastro de pop up' : i.doacao ? 'Doação · sem estoque' : plural(i.quantidade, 'disponível', 'disponíveis')}</span>${controles}</div>
    ${acoes}</div>`;
}

function grupoAdmin(g) {
  const aberto = ui.abertos.has(g.id);
  const esgotados = g.itens.filter((i) => !i.doacao && !i.link && i.quantidade < 1).length;
  let h = `<div class="gg"><button class="grp-h dobra" data-act="guiadobrar" data-id="${g.id}" aria-expanded="${aberto}">
    <h3>${esc(g.descricao)}${g.visivel ? '' : ' <span class="badge re">oculto</span>'}${g.aberto ? '' : ' <span class="badge">fechado</span>'}</h3>
    <span class="count">${plural(g.itens.length, 'item', 'itens')}${esgotados ? ` · ${esgotados} esgot.` : ''} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;
  if (!aberto) return h + '</div>';
  h += `<div class="gg-corpo"><div class="gg-bts">
    <label class="of-sw"><input type="checkbox" role="switch" data-act="guiagrupovis" data-id="${g.id}" ${g.visivel ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível</b></label>
    <span class="gg-acoes"><button class="btn small" data-act="guiarenomear" data-id="${g.id}">✎ Renomear</button>
    ${estado.confirm === 'gg:' + g.id ? `<button class="btn small danger" data-act="guiaexcluirgrupo" data-id="${g.id}">${rot('excluirGrupo', 'Confirmar exclusão', 'Excluindo…')}</button>` : `<button class="btn small danger" data-act="askdel" data-k="gg:${g.id}">Excluir</button>`}</span></div>`;
  if (estado.confirm === 'gg:' + g.id) h += `<p class="muted gg-aviso">Excluir apaga o grupo e os ${plural(g.itens.length, 'item', 'itens')} dele. Os pedidos já feitos continuam na lista.</p>`;
  if (ui.grupoRen === g.id) {
    h += `<form id="f-guia-ren" class="row" data-id="${g.id}" autocomplete="off"><label class="field" style="flex:1">Descrição do grupo<input type="text" id="gg-ren" maxlength="80" value="${esc(g.descricao)}" required></label>
      <button class="btn primary" type="submit">${rot('grupo', 'Salvar', 'Salvando…')}</button><button type="button" class="btn" data-act="guiarenomear" data-id="">Cancelar</button></form>`;
  }
  h += g.itens.length ? `<div class="gi-lista">${g.itens.map(itemAdmin).join('')}</div>` : '<p class="muted" style="margin:0">Nenhum item neste grupo.</p>';
  h += ui.item && !ui.item.id && ui.item.grupoId === g.id ? formItem(ui.item) : `<button class="btn" data-act="guianovoitem" data-id="${g.id}">+ Cadastrar item</button>`;
  return h + '</div></div>';
}

// Cabeçalho de bloco de admin que abre e fecha: começa aberto.
const cabBloco = (k, titulo, count = '', ab = !ui.blocos.has(k)) => {
  return `<button class="grp-h dobra" data-act="guiabloco" data-k="${k}" aria-expanded="${ab}"><h2>${titulo}</h2><span class="count">${count} <span class="seta" aria-hidden="true">${ab ? '▾' : '▸'}</span></span></button>`;
};

export function cardGrupos(G) {
  // Título e Cadastrar grupo sempre à vista; a lista de grupos abre e fecha (com um item em edição, fica aberta,
  // senão o formulário sumiria).
  const ab = !ui.blocos.has('grupos') || !!ui.item || !!ui.grupoRen;
  const lista = !ab ? '' : G.grupos.length ? `<div class="gg-lista">${G.grupos.map(grupoAdmin).join('')}</div>` : '<p class="muted" style="margin:0">Nenhum grupo cadastrado ainda.</p>';
  return `<div class="card adm" id="gi-cadastro">${cabBloco('grupos', 'Cadastro de grupos e itens', G.grupos.length, ab)}
    <form id="f-guia-grupo" class="row" autocomplete="off"><label class="field" style="flex:1">Novo grupo<input type="text" id="gg-nova" maxlength="80" placeholder="Descrição do grupo" required></label>
      <button class="btn primary" type="submit">${rot('grupo', 'Cadastrar grupo', 'Salvando…')}</button></form>
    ${lista}</div>`;
}

// ---------- foto ----------
// O maior lado vira 900 px (para ver em tela cheia), em JPEG: pequena para guardar no banco.
async function reduzirFoto(arquivo) {
  const { blob } = await reduzirJpeg(await abrirImagem(arquivo), { lado: 900, max: 140000 });
  return base64(blob);
}

export function render() {
  if (estado.guias === null) { carregarGuias(); return '<div class="loading">Carregando o cadastro…</div>'; }
  if (!admin()) return '<section class="panel gi-tela"><div class="card"><p class="muted" style="margin:0">Sem permissão para cadastrar itens.</p></div></section>';
  return `<section class="panel gi-tela${ui.ocupado ? ' gi-ocupado' : ''}" aria-busy="${!!ui.ocupado}">${cardGrupos(estado.guias)}${telaFoto()}</section>`;
}

export function digitando(t) {
  if (ui.item && t.dataset.guia) ui.item[t.dataset.guia] = t.value;
}

const focarFormItem = () => setTimeout(() => document.getElementById('f-guia-item')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 0);

export const cliques = {
  guiadobrar(el) { const id = el.dataset.id; if (ui.abertos.has(id)) ui.abertos.delete(id); else ui.abertos.add(id); avisar(); },
  guiabloco(el) { const k = el.dataset.k; if (ui.blocos.has(k)) ui.blocos.delete(k); else ui.blocos.add(k); avisar(); },
  guiazoom(el) { ui.zoom = el.dataset.id; avisar(); },
  guiazoomfechar() { ui.zoom = null; avisar(); },
  guiarenomear(el) { ui.grupoRen = el.dataset.id || null; avisar(); },
  async guiaexcluirgrupo(el) { if (await confirmado('gg:' + el.dataset.id, 'excluirGrupo', { id: el.dataset.id })) { ui.abertos.delete(el.dataset.id); toast('Grupo excluído.'); } },
  guianovoitem(el) { ui.item = { grupoId: el.dataset.id, descricao: '', quantidade: '', valor: '', visivel: true, cpj: false, doacao: false, pixDireto: false, pixChave: '', pixFavorecido: '', geral: false }; avisar(); focarFormItem(); },
  guiaeditaritem(el) {
    const i = acharItem(el.dataset.id);
    const g = estado.guias.grupos.find((x) => x.itens.includes(i));
    if (i && g) { ui.item = { grupoId: g.id, id: i.id, descricao: i.descricao, quantidade: String(i.quantidade), valor: valorCampo(i.valor), visivel: i.visivel, cpj: !!i.cpj, doacao: !!i.doacao, pixDireto: !!i.pixDireto, pixChave: i.pixChave || '', pixFavorecido: i.pixFavorecido || '', geral: !!i.geral }; avisar(); focarFormItem(); }
  },
  guiaduplicaritem(el) {
    const i = acharItem(el.dataset.id);
    const g = estado.guias.grupos.find((x) => x.itens.includes(i));
    if (i && g) {
      const base = i.descricao.slice(0, 112);
      ui.item = { grupoId: g.id, descricao: `${base} (cópia)`, quantidade: String(i.quantidade), valor: valorCampo(i.valor), visivel: i.visivel, cpj: !!i.cpj, doacao: !!i.doacao, pixDireto: !!i.pixDireto, pixChave: i.pixChave || '', pixFavorecido: i.pixFavorecido || '', geral: !!i.geral };
      avisar();
      focarFormItem();
    }
  },
  guiaitemcancel() { ui.item = null; avisar(); },
  guiatirafoto() { if (ui.item) { ui.item.foto = null; avisar(); } },
  async guiaexcluiritem(el) { if (await confirmado('gi:' + el.dataset.id, 'excluirItem', { id: el.dataset.id })) toast('Item excluído.'); },
};

export const mudancas = {
  async guiagrupovis(t) { if (!(await fazer('grupo', { id: t.dataset.id, visivel: t.checked }))) t.checked = !t.checked; },
  async guiaitemvis(t) { if (!(await fazer('item', { id: t.dataset.id, visivel: t.checked }))) t.checked = !t.checked; },
  async guiaitemgeral(t) { if (!(await fazer('item', { id: t.dataset.id, geral: t.checked }))) t.checked = !t.checked; },
  guiaitemvisform(t) { if (ui.item) ui.item.visivel = t.checked; },
  guiaitemcpjform(t) { if (ui.item) ui.item.cpj = t.checked; },
  guiaitemgeralform(t) { if (ui.item) ui.item.geral = t.checked; },
  guiaitemtipo(t) { if (ui.item) { ui.item.doacao = t.value === 'doacao'; ui.item.pixDireto = t.value === 'pix_direto'; avisar(); } },
  async guiafoto(t) {
    const arq = t.files && t.files[0];
    t.value = '';
    if (!arq || !ui.item) return;
    try { ui.item.foto = await reduzirFoto(arq); } catch { toast('Não consegui abrir essa imagem.'); return; }
    avisar();
  },
};
