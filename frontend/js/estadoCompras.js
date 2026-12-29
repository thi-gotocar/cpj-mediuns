// Estado e chamadas de compras: Ervas, Compras (pedidos de guias) e PDFs à venda. O estado.js reexporta.

import { estado, avisar, pode, pedirNaGeral } from './estado.js';
import { api } from './api.js';
import { token } from './auth.js';
import { moduloLigado } from '/shared/config.js';
import { toast } from './util.js';

// ---------- ervas ----------
// Histórico de compras (admin): as compras encerradas.
export async function carregarHistoricoErvas() {
  estado.ervasHist = undefined;
  try { estado.ervasHist = await api('GET', '/ervas?lista=historico'); } catch (e) { estado.ervasHist = { erro: e.message }; }
  avisar();
}

export async function carregarErvas() {
  try { estado.ervas = await api('GET', '/ervas'); } catch (e) { toast(e.message); estado.ervas = estado.ervas || { ervas: [], minhas: [], frete: 0, aberta: false, participantes: 0 }; }
  avisar();
}

let timerErvas = null;

let filaErvas = Promise.resolve();

// Muda a quantidade de uma erva no meu pedido (0 = tira) e salva em seguida.
export function escolherErva(ervaId, quantidade) {
  const minhas = (estado.ervas.minhas || []).filter((m) => m.ervaId !== ervaId);
  if (quantidade > 0) minhas.push({ ervaId, quantidade });
  estado.ervas = { ...estado.ervas, minhas };
  avisar();
  clearTimeout(timerErvas);
  timerErvas = setTimeout(() => {
    const itens = estado.ervas.minhas;
    filaErvas = filaErvas.then(async () => {
      try {
        estado.ervas = await api('PUT', '/ervas', { itens });
        toast('Pedido salvo.');
      } catch (e) {
        toast(e.message);
        await carregarErvas();
      }
      avisar();
    });
  }, 600);
}

// Admin: salva o pedido de outra pessoa (sem itens = apaga o pedido).
// Aba Ervas: ligada, todos com a aba no perfil veem; desligada, só quem administra as ervas.
export const veErvas = () => pode('ervas:gerenciar') || (pode('ervas:escolher') && estado.me?.ervasPublicada !== false);

export async function publicarErvas(publicada) {
  try {
    const r = await api('POST', '/ervas', { acao: 'publicar', publicada });
    estado.me = { ...estado.me, ervasPublicada: r.publicada };
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

export async function salvarPedidoDe(para, itens) {
  try {
    estado.ervas = await api('PUT', '/ervas', { para, itens });
    avisar();
    return true;
  } catch (e) {
    toast(e.message);
    return false;
  }
}

export async function acaoErvas(acao, dados = {}) {
  try {
    estado.ervas = await api('POST', '/ervas', { acao, ...dados });
    avisar();
    return true;
  } catch (e) {
    toast(e.message);
    return false;
  }
}

// ---------- Compras (pedidos de guias) ----------
// Aba: quem administra sempre vê; as pessoas com a aba no perfil, quando o admin liga "Visível para todos".
// Alunos e curimba também pedem (shared/permissoes.js PERMISSOES_GRUPO), só com a aba visível para todos.
export const veGuiasCompras = () => pode('guias:gerenciar') || (pode('guias:pedir') && !!estado.me?.guiasPublicada);

// Quem comprou um PDF vê a aba Compras (com os PDFs comprados, para baixar), mesmo sem as compras de guias.
export const veGuias = () => veGuiasCompras() || (moduloLigado('guias') && !!estado.me?.ebook?.comprou);

export const veVideos = () => moduloLigado('videos') && (pode('videos:ver') || !!estado.me?.videosPublicada);

// conferir: o "Já paguei, atualizar" (o servidor ignora; o modo demonstração simula ali o aviso de pagamento do ASAAS).
// Eventos (convites) marcados "Mostrar na aba Geral": a mesma ?lista=convites, buscada em silêncio. Sem a aba (ou com a
// sub-aba oculta), fica { eventos: [] } e o bloco não aparece. estado.cvGeral = null pede de novo (depois de mudar o interruptor).
let cvGeralBuscando = false;

export async function carregarCvGeral() {
  if (cvGeralBuscando) return;
  cvGeralBuscando = true;
  try { estado.cvGeral = await pedirNaGeral('convites'); } catch { estado.cvGeral = { eventos: [] }; } finally { cvGeralBuscando = false; }
  avisar();
}

// Vitrine da aba Geral: as mesmas compras, buscadas uma vez e em silêncio (sem a aba ou sem senha, o card só não aparece).
// Uma vez por login (outra pessoa que entra no mesmo aparelho busca a dela).
let vitrineDe = null;

export const esquecerVitrine = () => { vitrineDe = null; };

export async function carregarVitrine() {
  const quem = JSON.stringify([estado.me?.id, estado.me?.pessoaId, estado.me?.alunoId, estado.me?.nome]);
  if (vitrineDe === quem) return;
  vitrineDe = quem;
  try { const r = await pedirNaGeral('guias'); if (estado.guias === null) estado.guias = r; } catch { /* sem a aba Compras: fica sem vitrine */ }
  avisar();
}

export async function carregarGuias(conferir = false) {
  try { estado.guias = await api('GET', '/oferendas?lista=guias' + (conferir ? '&conferir=1' : '')); } catch (e) { toast(e.message); estado.guias = estado.guias || { grupos: [], pedidos: [], meus: [], aberto: null }; }
  avisar();
}

// Sub-aba Pedidos (Compras): só quem administra a aba Compras (o root e o Admin; o servidor confere).
export const vePedidos = () => pode('guias:gerenciar');

export async function carregarPedidos() {
  try { estado.pedidos = await api('GET', '/oferendas?lista=pedidos'); }
  catch (e) { estado.pedidos = { erroTela: e.message }; }
  avisar();
}

// Lista de compras da matéria-prima (sub-aba Pedidos): a resposta traz só a lista.
export async function acaoMateria(op, dados = {}) {
  try {
    const r = await api('POST', '/oferendas', { acao: 'guias', op, ...dados });
    if (estado.pedidos) estado.pedidos = { ...estado.pedidos, materia: r.materia };
    return true;
  } catch (e) { toast(e.message); return false; } finally { avisar(); }
}

export async function mudarAndamento(id, andamento) {
  try {
    estado.pedidos = await api('POST', '/oferendas', { acao: 'guias', op: 'andamento', id, andamento });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

export async function marcarPagoPedido(id, pago) {
  try {
    estado.pedidos = await api('POST', '/oferendas', { acao: 'guias', op: 'marcarPago', id, pago, volta: 'pedidos' });
    estado.guias = null;
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

export async function acaoGuias(op, dados = {}) {
  try {
    estado.guias = await api('POST', '/oferendas', { acao: 'guias', op, ...dados });
    if (op === 'publicar') estado.me = { ...estado.me, guiasPublicada: !!estado.guias.publicada };
    avisar();
    return true;
  } catch (e) {
    toast(e.message);
    avisar();
    return false;
  }
}

// ---------- PDFs à venda (aba Compras e popup de destaque) ----------
// estado.ebook: os PDFs à venda e as compras de quem está logado (GET ?lista=ebook); estado.ebookAdmin: o cadastro do root.
function ebookNoMe() {
  const E = estado.ebook;
  if (!E?.contato || !estado.me) return;
  const d = estado.me.ebook?.destaque;
  const pago = d && E.produtos.find((p) => p.id === d)?.compra?.status === 'paga';
  estado.me = { ...estado.me, ebook: { destaque: pago ? null : d || null, comprou: E.produtos.some((p) => p.compra) } };
}

export async function carregarEbook(conferir = false) {
  try { estado.ebook = await api('GET', '/oferendas?lista=ebook' + (conferir ? '&conferir=' + (conferir === 'agora' ? 'agora' : 1) : '')); } catch (e) {
    if (!conferir) estado.ebook = estado.ebook?.contato ? estado.ebook : { erro: e.message };
  }
  ebookNoMe();
  avisar();
}

export async function acaoEbook(op, dados = {}) {
  try {
    estado.ebook = await api('POST', '/oferendas', { acao: 'ebook', op, ...dados });
    ebookNoMe();
    return estado.ebook;
  } catch (e) { toast(e.message); return null; } finally { avisar(); }
}

// O PDF com a marca d'água (o download conta 1). → Blob, ou lança o erro do servidor.
export async function baixarEbook(produtoId) {
  let r;
  try {
    r = await fetch('/api/oferendas', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'ebook', op: 'baixar', produtoId }) });
  } catch { throw new Error('Sem conexão. Verifique a internet e tente de novo.'); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'Não foi possível baixar o PDF.');
  return r.blob();
}

export async function carregarEbookAdmin() {
  try { estado.ebookAdmin = await api('GET', '/oferendas?lista=ebookAdmin'); } catch (e) { toast(e.message); estado.ebookAdmin = estado.ebookAdmin || { erro: e.message }; }
  avisar();
}

export async function acaoEbookAdmin(op, dados = {}) {
  try {
    const r = await api('POST', '/oferendas', { acao: 'ebook', op, ...dados });
    if (r?.produtos) {
      estado.ebookAdmin = r;
      estado.ebook = null;   // a lista à venda muda junto
      // Pronto para o popup como no banco (ebook_pronto): PDF com arquivo, link com o link, aviso sempre.
      const d = r.produtos.find((p) => p.popup && p.visivel && (p.tipo === 'aviso' || (p.tipo === 'link' ? !!p.link : !!p.pdf)));
      if (estado.me) estado.me = { ...estado.me, ebook: { ...(estado.me.ebook || {}), destaque: d?.id || null } };
      // O link de pagamento é também um item do grupo Axé: as Compras (já abertas) leem de novo.
      if ((op === 'salvar' || op === 'excluir') && estado.guias) carregarGuias();
    }
    return r;
  } catch (e) { toast(e.message); return null; } finally { avisar(); }
}
