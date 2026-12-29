// PDFs à venda na aba Compras (o e-book foi o primeiro): cobrança no ASAAS (conta A) e download com marca d'água.
//   GET  /api/oferendas?lista=ebook[&conferir=1]   os PDFs à venda e as compras de quem está logado; conferir=1 pergunta ao ASAAS
//   GET  /api/oferendas?lista=ebookAdmin           root: todos os PDFs (arquivo, Visível, Destaque) e as compras de cada um
//   POST /api/oferendas { acao: 'ebook', op, produtoId, ... }
//     todos: pagar { produtoId, nome, email, cpf? } · cancelar { produtoId } (antes de pagar) · baixar { produtoId } → o PDF, uma vez
//     root:  salvar { id?, tipo ('pdf' | 'link' | 'aviso'), titulo, descricao, valor, link, visivel, popup, capa? } · excluir { id } · liberar { id } (mais um download)
//            pdfParte { produtoId, versao, parte, dados (base64) } · pdfUsar { produtoId, versao, partes, nome }
// Comprar segue a aba Compras: precisa ver a aba (perfil e "Aba visível para todos"), salvo o PDF em destaque no popup
// (para todos, como o e-book); quem entra pelo nome precisa ter senha.
// Baixar o que já comprou vale mesmo com a aba fechada (precisa só da senha).
import { HttpError, validarId } from './http.js';
import { db } from './db.js';
import { pode } from '../../shared/permissoes.js';
import { chavePessoa } from '../../shared/ervas.js';
import { EBOOK_PARTE, EBOOK_MAX, PDF_TITULO_MAX, PDF_DESCRICAO_MAX, PDF_VALOR_MAX, PDF_CAPA_MAX, emailValidoEbook, textosMarca, arquivoPdf } from '../../shared/ebook.js';
import { dadosCasa } from '../../shared/config.js';
import { dataBR } from '../../shared/formato.js';
import { configurado as asaasConfigurado, cobrarAvulso, conferirPagamento, segundosConferir, cancelarNoAsaas, conferirReservas, chamarAsaas } from './asaas.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { semSenha } from './guias.js';
import { marcarPdf, paginasPdf, ErroPdf } from './ebookPdf.js';

const ehRoot = (eu) => pode(eu, 'usuarios:gerenciar');
function exigirSenha(eu) {
  if (semSenha(eu) && !ehRoot(eu)) throw new HttpError(403, 'Crie a sua senha para comprar e baixar os PDFs.');
}
// O PDF em destaque no popup (que aparece para todos) se compra ali mesmo, como o e-book; os outros, pela aba Compras.
async function exigirCompras(eu, produtoId) {
  if (ehRoot(eu) || pode(eu, 'guias:gerenciar')) return;
  if (pode(eu, 'guias:pedir') && (await db.rpc('guias_publicada'))) return;
  if ((await db.rpc('ebook_me', { chave: chavePessoa(eu) }))?.destaque === produtoId) return;
  throw new HttpError(403, 'A aba Compras não está disponível no momento.');
}

async function tela(eu) {
  const t = await db.rpc('ebook_tela', { chave: chavePessoa(eu) });
  return { ...t, pagamento: asaasConfigurado(), semSenha: semSenha(eu) && !ehRoot(eu) };
}

export async function respostaEbook(eu, query) {
  const chave = chavePessoa(eu);
  if (query.conferir && !eu.verComo) {
    await conferirReservas(chave).catch(() => {});
    for (const p of await db.rpc('ebook_pendentes', { chave, segundos: segundosConferir(query.conferir) })) {
      try { await conferirPagamento(p.asaasId); } catch (e) { console.error('[ebook] conferir', p.asaasId, e?.message || e); }
    }
  }
  return tela(eu);
}

function texto(v, oque, min = 3, max = 120) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (s.length < min || s.length > max) throw new HttpError(400, `Informe ${oque}.`);
  return s;
}

async function pagar(eu, b) {
  exigirSenha(eu);
  const produtoId = validarId(b.produtoId, 'PDF');
  await exigirCompras(eu, produtoId);
  if (!asaasConfigurado()) throw new HttpError(503, 'O pagamento ainda não está configurado. Fale com a casa.');
  const chave = chavePessoa(eu);
  const nome = texto(b.nome, 'o nome completo');
  const email = String(b.email ?? '').trim().toLowerCase();
  if (!emailValidoEbook(email) || email.length > 120) throw new HttpError(400, 'Informe um e-mail válido.');
  await db.rpc('ebook_dados', { chave, produtoId, nome, email });
  await conferirReservas(chave, true);
  const r = await db.rpc('ebook_cobranca_reservar', { chave, produtoId, nome: eu.nome });
  if (!r.existe) await cobrarAvulso(eu, chave, r, r.descricao, b);
  return tela(eu);
}

// O PDF guardado (pedaços em base64, lidos ao mesmo tempo).
async function pdfOriginal(meta) {
  if (!meta?.versao) throw new HttpError(503, 'O arquivo deste PDF ainda não foi enviado. Fale com a casa.');
  const partes = await Promise.all(Array.from({ length: meta.partes }, (_, parte) => db.rpc('ebook_pdf_parte', { versao: meta.versao, parte })));
  if (partes.some((x) => typeof x !== 'string')) throw new HttpError(503, 'O arquivo deste PDF está incompleto. Fale com a casa.');
  return Buffer.concat(partes.map((x) => Buffer.from(x, 'base64')));
}

// Monta o PDF com a marca antes de contar o download: se algo falhar aqui, a pessoa não perde a vez.
async function baixar(eu, b, res) {
  exigirSenha(eu);
  if (eu.verComo) throw new HttpError(403, 'No "Ver como" o download não é feito.');
  const chave = chavePessoa(eu);
  const produtoId = validarId(b.produtoId, 'PDF');
  const c = await db.rpc('ebook_download', { chave, produtoId });
  const t = textosMarca({ nome: c.nome, email: c.email, id: c.id, data: dataBR(c.pagoEm) });
  const pdf = marcarPdf(await pdfOriginal(c.pdf), { ...t, info: { Title: c.titulo, Subject: t.rodape, Keywords: `compra ${c.id}` } });
  const casa = dadosCasa((await db.rpc('config_casa')).casa);
  await db.rpc('ebook_download', { chave, produtoId, consumir: true });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', String(pdf.length));
  res.setHeader('Content-Disposition', `attachment; filename="${arquivoPdf(c.titulo, casa.nome)}"`);
  res.end(pdf);
}

// ---------- root ----------
export async function respostaEbookAdmin(eu) {
  if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root.');
  return db.rpc('ebook_admin');
}

// Cadastro de pop up: tipo 'pdf' (o app cobra o valor), 'link' (o botão abre um link de pagamento já criado no ASAAS;
// título, descrição e valor vêm do próprio link, lidos no ASAAS a cada salvar, e o banco cria/atualiza o item dele no
// grupo Axé das Compras) ou 'aviso' (só o popup, sem cobrança).
const TIPOS = ['pdf', 'link', 'aviso'];
const LINK_ASAAS = /^https:\/\/(www\.|sandbox\.)?asaas\.com\/[A-Za-z0-9/_-]+$/;
function dadosProduto(b) {
  const tipo = b.tipo ?? 'pdf';
  if (!TIPOS.includes(tipo)) throw new HttpError(400, 'Tipo inválido.');
  const link = tipo === 'link' ? String(b.link ?? '').trim() : '';
  if (tipo === 'link' && !LINK_ASAAS.test(link)) throw new HttpError(400, 'Cole o link de pagamento do ASAAS (https://www.asaas.com/...).');
  const d = { tipo, link, visivel: b.visivel === true, popup: b.popup === true };
  // Quantas vezes o pop up aparece para cada um (0 = sempre); a tela conta no aparelho.
  if (b.vezes != null && b.vezes !== '') {
    d.vezes = Number(b.vezes);
    if (!Number.isInteger(d.vezes) || d.vezes < 0 || d.vezes > 99) throw new HttpError(400, 'Vezes do pop up: de 0 (sempre) a 99.');
  }
  // Descrição: a digitada; no link, vazia vale a do link no ASAAS (salvar, abaixo).
  d.descricao = String(b.descricao ?? '').replace(/\r/g, '').trim();
  if (d.descricao.length > PDF_DESCRICAO_MAX) throw new HttpError(400, `A descrição pode ter até ${PDF_DESCRICAO_MAX} letras.`);
  if (tipo !== 'link') {
    d.titulo = texto(b.titulo, 'o título', 2, PDF_TITULO_MAX);
    d.valor = null;
    if (tipo === 'pdf') {
      d.valor = Math.round(Number(String(b.valor ?? '').replace(',', '.')) * 100) / 100;
      if (!Number.isFinite(d.valor) || d.valor < 1 || d.valor > PDF_VALOR_MAX) throw new HttpError(400, 'Informe o valor (de R$ 1,00 a R$ 10.000,00).');
    }
  }
  if ('capa' in b) {
    const capa = String(b.capa ?? '');
    if (capa && (capa.length > PDF_CAPA_MAX || !/^[A-Za-z0-9+/]+=*$/.test(capa))) throw new HttpError(400, 'Capa inválida.');
    d.capa = capa;
  }
  return d;
}

// Título, descrição e valor do link de pagamento (GET /paymentLinks/<código>; o código vem depois de /c/ no endereço).
// Procura na conta A e, se não achar, na B (quando ligada).
async function dadosDoLink(link) {
  const id = (link.match(/\/c\/([A-Za-z0-9_-]+)/) || [])[1];
  if (!id) throw new HttpError(400, 'Não achei o código no link (o endereço do link de pagamento tem /c/<código>).');
  const contas = Object.values(PREFIXO).filter((c) => varAsaas(c, 'API_KEY'));
  if (!contas.length) throw new HttpError(503, 'O ASAAS não está configurado na Vercel.');
  let l = null;
  for (const conta of contas) {
    try { l = await chamarAsaas(conta, 'GET', `/paymentLinks/${encodeURIComponent(id)}`, null, 5000); } catch (e) {
      if (e.status === 502) throw e;
    }
    if (l?.id) break;
  }
  if (!l?.id || l.deleted) throw new HttpError(400, 'Não achei este link de pagamento no ASAAS.');
  if (l.active === false) throw new HttpError(400, 'Este link de pagamento está desativado no ASAAS.');
  const titulo = String(l.name || '').replace(/\s+/g, ' ').trim().slice(0, PDF_TITULO_MAX);
  if (titulo.length < 2) throw new HttpError(400, 'O link de pagamento está sem nome no ASAAS.');
  const v = Math.round(Number(l.value) * 100) / 100;
  return { titulo, descricao: String(l.description || '').replace(/\r/g, '').trim().slice(0, PDF_DESCRICAO_MAX), valor: v > 0 ? v : null };
}

const VERSAO = /^[0-9a-z]{8,32}$/;
async function pdfUsar(b) {
  const produtoId = validarId(b.produtoId, 'PDF');
  const versao = String(b.versao || '');
  const partes = Number(b.partes);
  if (!VERSAO.test(versao) || !Number.isInteger(partes) || partes < 1 || partes > Math.ceil(EBOOK_MAX / EBOOK_PARTE)) throw new HttpError(400, 'Envio inválido.');
  const pedacos = await db.rpc('ebook_pdf_juntar', { versao });
  if (pedacos.length !== partes) throw new HttpError(400, 'O envio do PDF ficou incompleto. Envie de novo.');
  const pdf = Buffer.concat(pedacos.map((x) => Buffer.from(x, 'base64')));
  if (pdf.length > EBOOK_MAX) throw new HttpError(400, 'O PDF passa de 4 MB.');
  // Confere que a marca funciona neste arquivo (senão o download falharia para quem pagou).
  let paginas;
  try {
    paginas = paginasPdf(pdf);
    marcarPdf(pdf, { marca: 'Teste · teste@exemplo.com', rodape: 'Teste' });
  } catch (e) {
    throw new HttpError(400, e instanceof ErroPdf ? e.message : 'Não consegui ler este PDF.');
  }
  const nome = String(b.nome || 'arquivo.pdf').slice(0, 120);
  return db.rpc('ebook_pdf_usar', { produtoId, meta: { versao, partes, nome, tamanho: pdf.length, paginas, enviadoEm: new Date().toISOString() } });
}

export async function acaoEbook(eu, b, res) {
  const chave = chavePessoa(eu);
  switch (b.op) {
    case 'pagar': return pagar(eu, b);
    case 'cancelar': {
      exigirSenha(eu);
      const r = await db.rpc('ebook_cancelar', { chave, produtoId: validarId(b.produtoId, 'PDF') });
      for (const p of r.pendentes) await cancelarNoAsaas(p);
      return tela(eu);
    }
    case 'baixar': return baixar(eu, b, res);
  }
  if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root pode fazer isso.');
  switch (b.op) {
    case 'salvar': {
      const d = dadosProduto(b);
      if (d.tipo === 'link') {
        const l = await dadosDoLink(d.link);
        Object.assign(d, l, { descricao: d.descricao || l.descricao });
      }
      return db.rpc('ebook_produto_salvar', { ...(b.id ? { id: validarId(b.id, 'PDF') } : {}), ...d });
    }
    case 'excluir': return db.rpc('ebook_produto_excluir', { id: validarId(b.id, 'PDF') });
    case 'liberar': return db.rpc('ebook_liberar', { id: validarId(b.id, 'Compra') });
    case 'pdfParte': {
      const produtoId = validarId(b.produtoId, 'PDF');
      const versao = String(b.versao || '');
      const parte = Number(b.parte);
      const dados = String(b.dados || '');
      if (!VERSAO.test(versao) || !Number.isInteger(parte) || parte < 0 || parte >= Math.ceil(EBOOK_MAX / EBOOK_PARTE)) throw new HttpError(400, 'Envio inválido.');
      if (!dados || dados.length > Math.ceil(EBOOK_PARTE / 3) * 4 + 4 || !/^[A-Za-z0-9+/]+=*$/.test(dados)) throw new HttpError(400, 'Pedaço do PDF inválido.');
      return db.rpc('ebook_pdf_enviar', { produtoId, versao, parte, dados });
    }
    case 'pdfUsar': return pdfUsar(b);
  }
  throw new HttpError(400, 'Ação inválida.');
}
