// Compras (guias): cadastro do admin — grupos, itens (com foto) e abrir/encerrar o pedido de cada grupo.

import { estado, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { siglaOu } from '/shared/config.js';
import { abrirImagem, reduzirJpeg, base64 } from '../foto.js';
import { R, plural, ui, rot, seloCpj, acharItem, fotoItem, fazer, confirmado, valorCampo } from './guiasComum.js';

function formItem(I) {
  // Foto nova escolhida (ou removida) no formulário; senão, a do item salvo.
  const salvo = I.id ? acharItem(I.id) : null;
  const fonte = I.foto !== undefined ? (I.foto ? { foto: I.foto } : null) : (salvo?.fotoV ? salvo : null);
  const temFoto = !!fonte;
  return `<form id="f-guia-item" class="gi-form" autocomplete="off">
    <h3>${I.id ? 'Editar item' : 'Novo item'}</h3>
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
    ${I.doacao ? '<p class="muted" style="margin:0;font-size:.85rem">Doação: quem pede digita o valor; o sugerido aparece no campo. Sem quantidade nem estoque.</p>' : ''}
    <label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemvisform" ${I.visivel ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível</b></label>
    <label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemcpjform" ${I.cpj ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>${esc(siglaOu('Só corrente'))}</b> <span class="muted">— produto e preço só para a corrente</span></label>
    <label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemdoacaoform" ${I.doacao ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Doação</b> <span class="muted">— o Pix vai para a conta Mensalidade do ASAAS</span></label>
    <label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemgeralform" ${I.geral ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Na aba Geral</b> <span class="muted">— também aparece em destaque na aba Geral</span></label>
    <div class="row" style="justify-content:flex-end;gap:8px"><button type="button" class="btn" data-act="guiaitemcancel">Cancelar</button><button class="btn primary" type="submit">${rot('item', 'Salvar item', 'Salvando…')}</button></div>
  </form>`;
}

function grupoAdmin(g) {
  const aberto = ui.abertos.has(g.id);
  let h = `<div class="gg"><button class="grp-h dobra" data-act="guiadobrar" data-id="${g.id}" aria-expanded="${aberto}">
    <h3>${esc(g.descricao)}${g.visivel ? '' : ' <span class="badge re">oculto</span>'}</h3>
    <span class="count">${plural(g.itens.length, 'item', 'itens')} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;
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
  h += g.itens.length ? `<div class="gi-lista">${g.itens.map((i) => `<div class="gi-item gi-adm${i.visivel ? '' : ' oculto'}">${fotoItem(i, 'gi-foto', true)}
      <div class="gi-info"><b>${esc(i.descricao)}${seloCpj(i)}${i.doacao ? ' <span class="badge new" title="Cobrado na conta Mensalidade do ASAAS">Doação</span>' : ''}${i.geral ? ' <span class="badge pleno" title="Também aparece na aba Geral">Na Geral</span>' : ''}</b><span class="gi-valor">${i.doacao ? (Number(i.valor) > 0 ? `${R(i.valor)} <small class="muted">sugerido</small>` : 'Valor livre') : R(i.valor)}</span><span class="muted gi-disp">${i.link ? 'Link de pagamento · vem do Cadastro de pop up' : i.doacao ? 'Doação · sem estoque' : plural(i.quantidade, 'disponível', 'disponíveis')}</span>
        <label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemvis" data-id="${i.id}" ${i.visivel ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><span class="muted">Visível</span></label>
        <label class="of-sw"><input type="checkbox" role="switch" data-act="guiaitemgeral" data-id="${i.id}" ${i.geral ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><span class="muted">Na aba Geral</span></label></div>
      <div class="gi-acao gi-acao-adm"><button class="btn small" data-act="guiaeditaritem" data-id="${i.id}" aria-label="Editar ${esc(i.descricao)}">✎</button>
        ${estado.confirm === 'gi:' + i.id ? `<button class="btn small danger" data-act="guiaexcluiritem" data-id="${i.id}">${rot('excluirItem', 'Excluir?', 'Excluindo…')}</button>` : `<button class="btn small danger" data-act="askdel" data-k="gi:${i.id}" aria-label="Excluir ${esc(i.descricao)}">✕</button>`}</div>
    </div>`).join('')}</div>` : '<p class="muted" style="margin:0">Nenhum item neste grupo.</p>';
  h += ui.item && ui.item.grupoId === g.id ? formItem(ui.item) : `<button class="btn" data-act="guianovoitem" data-id="${g.id}">+ Cadastrar item</button>`;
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
  return `<div class="card adm">${cabBloco('grupos', 'Cadastro de grupos e itens', G.grupos.length, ab)}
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

export const cliquesAdmin = {
  guiarenomear(el) { ui.grupoRen = el.dataset.id || null; avisar(); },
  async guiaexcluirgrupo(el) { if (await confirmado('gg:' + el.dataset.id, 'excluirGrupo', { id: el.dataset.id })) { ui.abertos.delete(el.dataset.id); toast('Grupo excluído.'); } },
  guianovoitem(el) { ui.item = { grupoId: el.dataset.id, descricao: '', quantidade: '', valor: '', visivel: true, cpj: false, doacao: false, geral: false }; avisar(); },
  guiaeditaritem(el) {
    const i = acharItem(el.dataset.id);
    const g = estado.guias.grupos.find((x) => x.itens.includes(i));
    if (i && g) { ui.item = { grupoId: g.id, id: i.id, descricao: i.descricao, quantidade: String(i.quantidade), valor: valorCampo(i.valor), visivel: i.visivel, cpj: !!i.cpj, doacao: !!i.doacao, geral: !!i.geral }; avisar(); }
  },
  guiaitemcancel() { ui.item = null; avisar(); },
  guiatirafoto() { if (ui.item) { ui.item.foto = null; avisar(); } },
  async guiaexcluiritem(el) { if (await confirmado('gi:' + el.dataset.id, 'excluirItem', { id: el.dataset.id })) toast('Item excluído.'); },
  async guiaencerrar(el) { if (await confirmado('genc:' + el.dataset.id, 'encerrar', { grupoId: el.dataset.id })) toast('Pedido do grupo encerrado.'); },
  async guianovo(el) { if (await confirmado('gnovo:' + el.dataset.id, 'novo', { grupoId: el.dataset.id })) toast('Novo pedido aberto para o grupo.'); },
};

export const mudancasAdmin = {
  async guiagrupovis(t) { if (!(await fazer('grupo', { id: t.dataset.id, visivel: t.checked }))) t.checked = !t.checked; },
  async guiaitemvis(t) { if (!(await fazer('item', { id: t.dataset.id, visivel: t.checked }))) t.checked = !t.checked; },
  async guiaitemgeral(t) { if (!(await fazer('item', { id: t.dataset.id, geral: t.checked }))) t.checked = !t.checked; },
  guiaitemvisform(t) { if (ui.item) ui.item.visivel = t.checked; },
  guiaitemcpjform(t) { if (ui.item) ui.item.cpj = t.checked; },
  guiaitemgeralform(t) { if (ui.item) ui.item.geral = t.checked; },
  guiaitemdoacaoform(t) { if (ui.item) { ui.item.doacao = t.checked; avisar(); } },
  async guiafoto(t) {
    const arq = t.files && t.files[0];
    t.value = '';
    if (!arq || !ui.item) return;
    try { ui.item.foto = await reduzirFoto(arq); } catch { toast('Não consegui abrir essa imagem.'); return; }
    avisar();
  },
};
