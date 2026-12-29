// PDFs à venda (o e-book "A Linha da Esquerda na Umbanda" foi o primeiro): o bloco 📚 PDFs da aba Compras (comprar e
// baixar), a janela de compra, o popup de destaque (o mesmo do e-book) e o cadastro do root (na aba Compras).
// Não é aba: o main.js desenha o popup por cima da tela e a aba Compras embute os blocos (data-tela="ebook").

import { estado, pode, carregarEbook, acaoEbook, baixarEbook, carregarEbookAdmin, acaoEbookAdmin, avisar } from '../estado.js';
import { esc, toast, baixar, conferirPagamentoAos } from '../util.js';
import { emDemo } from '../auth.js';
import { config, logoCasa, LOGO_DO_APP } from '/shared/config.js';
import { abrirImagem, reduzirJpeg, base64 } from '../foto.js';
import { EBOOK_PARTE, EBOOK_MAX, PDF_TITULO_MAX, PDF_DESCRICAO_MAX, emailValidoEbook, arquivoPdf } from '/shared/ebook.js';

if (!document.querySelector('link[data-ebook]')) {
  const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/css/ebook.css' });
  l.dataset.ebook = '';
  document.head.append(l);
}

const moeda = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
const pendente = (c) => c?.cobrancas?.find((b) => b.status === 'pendente' || b.status === 'criando');
const podeBaixar = (c) => c?.status === 'paga' && c.downloads < c.liberados;
const capaUrl = (b64) => 'data:image/jpeg;base64,' + b64;
const paginas = (p) => (p.paginas ? `${p.paginas} página${p.paginas === 1 ? '' : 's'}` : 'PDF');
const produto = (id) => estado.ebook?.produtos?.find((p) => p.id === id);
// Tipos do Cadastro de pop up: PDF (o app cobra e o download sai com a marca), Link de pagamento (o botão abre um link
// já criado no ASAAS; o valor só aparece) e Aviso (só o popup, sem cobrança).
const TIPOS = [['pdf', 'PDF'], ['link', 'Link de pagamento'], ['aviso', 'Aviso']];
const tipoDe = (p) => p?.tipo || 'pdf';
const btLink = (p, cls = 'eb-cta') => `<a class="${cls}" href="${esc(p.link)}" target="_blank" rel="noopener" style="text-decoration:none;text-align:center">Quero participar</a>`;   // o valor já aparece acima do botão

// Descrição: a primeira parte é o texto; as linhas que começam com "- " viram tópicos.
function partesDescricao(d) {
  const linhas = String(d || '').split('\n').map((l) => l.trim()).filter(Boolean);
  return { texto: linhas.filter((l) => !l.startsWith('- ')).join(' '), topicos: linhas.filter((l) => l.startsWith('- ')).map((l) => l.slice(2)) };
}

// Descrição como o root escreveu: parágrafos e quebras de linha, *negrito* (como no WhatsApp), tópicos ("- ") e as linhas
// seguidas que começam com emoji em lista. A primeira linha igual ao título não se repete.
const semMarcas = (s) => s.replace(/\*+([^*\n]+)\*+/g, '$1');
const negrito = (s) => esc(s).replace(/\*+([^*\n]+)\*+/g, '<b>$1</b>');
function descricaoHtml(p) {
  const linhas = String(p.descricao || '').split('\n').map((l) => l.trim());
  while (linhas.length && !linhas[0]) linhas.shift();
  if (linhas.length && semMarcas(linhas[0]).toLowerCase() === String(p.titulo).trim().toLowerCase()) linhas.shift();
  const grupos = [];
  for (const l of linhas) {
    const tipo = !l ? '' : l.startsWith('- ') ? 'topico' : /^\p{Extended_Pictographic}/u.test(l) ? 'emoji' : 'texto';
    if (grupos.at(-1)?.tipo === tipo) grupos.at(-1).linhas.push(l); else grupos.push({ tipo, linhas: [l] });
  }
  return grupos.filter((g) => g.tipo).map(({ tipo, linhas: ls }) => (tipo === 'topico' ? `<ul class="eb-itens">${ls.map((l) => `<li>${negrito(l.slice(2))}</li>`).join('')}</ul>`
    : tipo === 'emoji' && ls.length > 1 ? `<ul class="eb-itens eb-emojis">${ls.map((l) => `<li>${negrito(l)}</li>`).join('')}</ul>`
    : `<p class="eb-sub">${ls.map(negrito).join('<br>')}</p>`)).join('');
}

// A arte do popup (cortina, cartola e rosa) é só do e-book da Esquerda; os outros PDFs usam as cores do app.
const EBOOK_ESQUERDA = '00000000-0000-4000-8000-0000000eb001';
const temArte = (p) => p.id === EBOOK_ESQUERDA && /esquerda/i.test(p.titulo);
const classeVisual = (p) => (tipoDe(p) !== 'pdf' ? ' eb-simples' : temArte(p) ? '' : ' eb-simples eb-neutro');

// fechado: o × do popup (volta na próxima abertura, até o limite de vezes). comprando: o PDF do popup em que a pessoa tocou em Comprar (o popup
// segue até o download). janela: o PDF com a janela de compra aberta. confirmar: id do PDF
// com o "download é uma vez só" à vista. mais: PDFs com a descrição inteira aberta. edit: o PDF em edição (root).
const ui = { fechado: new Set(), comprando: null, janela: null, enviando: false, baixando: false, confirmar: null, mais: new Set(), ultimo: {},
  min: false, admAberto: false, edit: null, capa: undefined, envio: null, excluir: null };

// ---------- conferência do pagamento (com o Pix à vista, por até 10 min; ritmo em conferirPagamentoAos) ----------
let conferindo = null;
function conferir(ligar) {
  if (!ligar) { if (conferindo) { conferindo.parar(); conferindo = null; } return; }
  if (conferindo) return;
  conferindo = { parar: conferirPagamentoAos((agora) => carregarEbook(agora ? 'agora' : true), '.eb-pix', () => { conferindo = null; }) };
}

// ---------- pedaços ----------
function pix(p, b) {
  return `<div class="eb-pix">
    ${b.pixImagem ? `<img class="eb-qr" src="data:image/png;base64,${b.pixImagem}" alt="QR Code do Pix" width="180" height="180">` : ''}
    ${b.pixPayload ? `<label class="eb-campo">Pix copia e cola<input readonly value="${esc(b.pixPayload)}" id="eb-pix-cod"></label>
      <button class="eb-sec" type="button" data-act="ebcopiar">Copiar código Pix</button>` : ''}
    ${b.link ? `<a class="eb-sec" href="${esc(b.link)}" target="_blank" rel="noopener">Abrir o link de pagamento</a>` : '<p class="eb-dica">O link está sendo gerado. Toque em Já paguei em instantes.</p>'}
    <p class="eb-espera"><span class="eb-vela" aria-hidden="true"></span>Aguardando a confirmação do pagamento${conferindo ? '…' : '.'}</p>
    <button class="eb-link" type="button" data-act="ebconferir">Já paguei, conferir agora</button>
    <button class="eb-link" type="button" data-act="ebcancelar" data-id="${p.id}">Cancelar este pedido</button>
  </div>`;
}

function formDados(E, p) {
  const c = p.compra || {};
  const ct = E.contato || {};
  if (E.semSenha) return '<p class="eb-aviso">Para comprar, crie a sua senha no botão <b>🔒 Criar senha</b>, no topo da tela. Ela protege o seu PDF.</p>';
  return `<form class="eb-form" id="f-ebook" data-rascunho data-id="${p.id}" autocomplete="off">
    <p class="eb-dica">Confira os seus dados. O nome e o e-mail vão impressos no PDF.</p>
    <label class="eb-campo">Nome completo<input name="nome" id="eb-nome" required maxlength="120" value="${esc(c.nome || ct.nome || '')}"></label>
    <label class="eb-campo">E-mail<input name="email" id="eb-email" type="email" required maxlength="120" inputmode="email" value="${esc(c.email || ct.email || '')}"></label>
    ${E.cliente || E.cpf ? '' : '<label class="eb-campo">CPF (pedido pelo pagamento)<input name="cpf" id="eb-cpf" required inputmode="numeric" maxlength="14" placeholder="000.000.000-00"></label>'}
    <button class="eb-cta" type="button" data-act="ebpagar" data-id="${p.id}" ${E.pagamento && !ui.enviando ? '' : 'disabled'}>${ui.enviando ? 'Gerando o link…' : `Gerar link de pagamento · ${moeda(p.valor)}`}</button>
    ${E.pagamento ? '' : '<p class="eb-aviso">O pagamento ainda não está ligado. Fale com a casa.</p>'}
  </form>`;
}

function botaoBaixar(p) {
  const c = p.compra;
  if (!podeBaixar(c)) {
    return `<p class="eb-aviso">Download feito em ${esc(dataHora(c.baixadoEm))}. Se não conseguiu salvar o arquivo, fale com a casa para liberar de novo.</p>
      ${ui.ultimo[p.id] ? `<button class="eb-sec" type="button" data-act="ebdenovo" data-id="${p.id}">Salvar o arquivo de novo</button>` : ''}`;
  }
  if (ui.confirmar === p.id) {
    return `<p class="eb-aviso">O download é <b>uma vez só</b>. Faça com boa internet e guarde o arquivo no aparelho.</p>
      <div class="eb-linha"><button class="eb-sec" type="button" data-act="ebnaobaixar">Agora não</button>
      <button class="eb-cta" type="button" data-act="ebbaixar" data-id="${p.id}" ${ui.baixando ? 'disabled' : ''}>${ui.baixando ? 'Preparando o PDF…' : 'Baixar agora'}</button></div>`;
  }
  return `<button class="eb-cta" type="button" data-act="ebquerbaixar" data-id="${p.id}">Baixar o PDF</button>`;
}

const capa = (p, cls = 'eb-capa') => `<span class="${cls}">${p.capa ? `<img src="${capaUrl(p.capa)}" alt="">` : '<span aria-hidden="true">📕</span>'}</span>`;

// ---------- janela de compra ----------
function etapaCompra(E, p, popup = false) {
  const c = p.compra;
  const b = pendente(c);
  conferir(!!b && c?.status === 'aguardando');
  if (c?.status === 'paga') return `<p class="eb-ok">Pagamento confirmado!</p><p class="eb-dica">${popup ? 'O seu PDF também fica na aba <b>Compras</b>.' : 'O PDF fica na aba <b>Compras</b>, no bloco 📚 PDFs.'}</p>${botaoBaixar(p)}`;
  if (b) return `<p class="eb-resumo">${esc(p.titulo)} · <b>${moeda(b.valor)}</b></p>${pix(p, b)}`;
  return formDados(E, p);
}
function janela(E) {
  const p = ui.janela && produto(ui.janela);
  if (!p) return '';
  return `<div class="modal-fundo eb-fundo" data-tela="ebook" role="dialog" aria-modal="true" aria-labelledby="eb-tit">
    <div class="eb-pop eb-comprando${classeVisual(p)}"><button class="eb-x" type="button" data-act="ebjanelafechar" aria-label="Fechar">×</button>
      <div class="eb-corpo"><h2 class="eb-tit eb-tit-p" id="eb-tit">${esc(p.titulo)}</h2>${etapaCompra(E, p)}</div></div></div>`;
}

// ---------- popup de destaque (o mesmo do e-book: anúncio e, no Comprar, a compra e o download ali mesmo) ----------
// Título em duas linhas (só no e-book da Esquerda): o trecho final a partir do último " na " vai embaixo, em itálico.
function tituloPopup(t) {
  const k = t.lastIndexOf(' na ');
  return k > 0 ? `${esc(t.slice(0, k))}<span>${esc(t.slice(k + 1))}</span>` : esc(t);
}
function anuncio(p) {
  const t = tipoDe(p);
  const rotulo = p.compra?.status === 'aguardando' ? 'Continuar o pagamento' : `Comprar · ${moeda(p.valor)}`;
  // PDF: Comprar (a compra segue no popup); link: o botão abre o link do ASAAS; aviso: só Entendi (fecha).
  const botao = t === 'link' ? btLink(p) : t === 'aviso' ? '<button class="eb-cta" type="button" data-act="ebfechar">Entendi</button>'
    : `<button class="eb-cta" type="button" data-act="ebcomprar" data-id="${p.id}">${rotulo}</button>`;
  const preco = t === 'pdf' ? `<p class="eb-preco"><b>${moeda(p.valor)}</b>${p.paginas ? ` · PDF de ${p.paginas} página${p.paginas === 1 ? '' : 's'}` : ''}</p>`
    : t === 'link' && p.valor ? `<p class="eb-preco"><b>${moeda(p.valor)}</b></p>` : '';
  return `<div class="eb-anuncio">
    ${p.capa ? `<img class="eb-pop-foto" src="${capaUrl(p.capa)}" alt="">` : `<img class="eb-logo" src="${config().casa.logo === LOGO_DO_APP ? '/icon-192.png' : logoCasa()}" alt="${esc(config().casa.nome)}" width="72" height="72">`}
    ${temArte(p) ? '<p class="eb-pre">E-book · Guia de estudos</p>' : ''}
    <h2 class="eb-tit" id="eb-tit">${temArte(p) ? tituloPopup(p.titulo) : esc(p.titulo)}</h2>
    ${descricaoHtml(p)}
    <div class="eb-pe">${preco}${botao}</div>
  </div>`;
}
// Fechar vale para a pessoa da tela: no "Ver como", outra pessoa ainda vê o popup.
const quemVe = () => String(estado.verComo || '');

// Limite de vezes (cadastro, padrão 3; 0 = sempre): cada abertura do app em que o popup aparece conta 1, no aparelho
// (localStorage), por pessoa e por popup. Decide uma vez por abertura; o "Ver como" não conta.
const VEZES = 'sm-popup-vezes';
const decidido = new Map();
function mostrarAgora(p) {
  if (estado.verComo) return true;
  const chave = `${estado.me?.pessoaId || estado.me?.id || ''}:${p.id}`;
  if (!decidido.has(chave)) {
    let contas = {};
    try { contas = JSON.parse(localStorage.getItem(VEZES) || '{}') || {}; } catch { /* ignora */ }
    const limite = p.vezes ?? 3;
    const ja = Number(contas[chave]) || 0;
    const mostra = !limite || ja < limite;
    if (mostra) {
      contas[chave] = ja + 1;
      try { localStorage.setItem(VEZES, JSON.stringify(contas)); } catch { /* ignora */ }
    }
    decidido.set(chave, mostra);
  }
  return decidido.get(chave);
}

export function renderPopup() {
  const id = ui.comprando || estado.me?.ebook?.destaque;
  if (ui.fechado.has(quemVe()) || !id) return '';
  const E = estado.ebook;
  if (!E) { carregarEbook(); return ''; }
  const p = produto(id);
  if (!p) return '';
  if (p.compra?.status === 'paga' && !ui.comprando) return '';   // quem já comprou não vê a propaganda
  if (!ui.comprando && !mostrarAgora(p)) return '';
  const corpo = ui.comprando
    ? `<div class="eb-corpo"><h2 class="eb-tit eb-tit-p" id="eb-tit">${temArte(p) ? tituloPopup(p.titulo) : esc(p.titulo)}</h2>${E.erro ? `<p class="eb-aviso">${esc(E.erro)}</p>` : etapaCompra(E, p, true)}</div>`
    : anuncio(p);
  return `<div class="modal-fundo eb-fundo" data-tela="ebook" role="dialog" aria-modal="true" aria-labelledby="eb-tit">
    <div class="eb-pop${ui.comprando ? ' eb-comprando' : ''}${classeVisual(p)}"><button class="eb-x" type="button" data-act="ebfechar" aria-label="Fechar">×</button>${corpo}</div></div>`;
}

// ---------- aba Compras: 📚 PDFs ----------
// soComprados: quem não vê as compras de guias (aba fechada) vê só os PDFs que já comprou, para baixar.
function itemPdf(p) {
  const c = p.compra;
  const { texto, topicos } = partesDescricao(p.descricao);
  const longo = texto.length > 110 || topicos.length > 0;
  const aberto = ui.mais.has(p.id);
  const desc = texto || topicos.length ? `${longo && aberto ? `<div class="eb-i-texto">${descricaoHtml(p)}</div>` : `<p class="eb-i-desc${longo ? ' eb-i-curta' : ''}">${esc(semMarcas(texto))}</p>`}
      ${longo ? `<button class="eb-i-mais" type="button" data-act="ebmais" data-id="${p.id}" aria-expanded="${aberto}">${aberto ? 'Ver menos' : 'Ver mais'}</button>` : ''}` : '';
  const tag = c?.status === 'paga' ? '<span class="gi-tag gi-tag-ok">Comprado</span>'
    : c?.status === 'aguardando' ? '<span class="gi-tag gi-tag-ult">Aguardando</span>'
    : '<span class="gi-tag gi-tag-doa">PDF</span>';
  const acao = c?.status === 'paga' ? botaoBaixar(p)
    : c?.status === 'aguardando' ? `<button class="eb-cta" type="button" data-act="ebabrir" data-id="${p.id}">${pendente(c) ? 'Continuar o pagamento' : 'Gerar o link de pagamento'}</button>`
    : `<button class="eb-cta" type="button" data-act="ebabrir" data-id="${p.id}">Comprar</button>`;
  const quando = c?.status === 'paga' ? `<p class="eb-i-q">Pago em ${esc(dataHora(c.pagoEm))} · em nome de ${esc(c.nome)}</p>` : '';
  return `<div class="gi-card eb-item" id="eb-p-${p.id}">
    <div class="gi-card-midia">${capa(p, 'eb-capa eb-card-capa')}${tag}</div>
    <div class="gi-info"><b class="gi-card-nome">${esc(p.titulo)}</b>
      <span class="gi-card-preco">${moeda(p.valor)}</span>
      <span class="muted gi-disp">${paginas(p)}</span></div>
    <div class="eb-i-corpo">${desc}${quando}<div class="eb-i-acao">${acao}</div></div></div>`;
}

export function cardCompras({ soComprados = false } = {}) {
  const E = estado.ebook;
  if (!E) { carregarEbook(); return ''; }
  if (E.erro) return '';
  // Só os PDFs: o link de pagamento aparece como item do grupo Axé e o aviso, só no popup.
  const lista = (E.produtos || []).filter((p) => tipoDe(p) === 'pdf' && (!soComprados || p.compra));
  if (!lista.length) return janela(E);
  if (lista.some((p) => p.compra?.status === 'aguardando' && pendente(p.compra))) conferir(true);
  const n = lista.length;
  const cab = `<button class="grp-h dobra" data-act="ebmin" aria-expanded="${!ui.min}"><h2><span aria-hidden="true">📚</span> PDFs</h2>
    <span class="count">${n} ${n === 1 ? 'item' : 'itens'} <span class="seta" aria-hidden="true">${ui.min ? '▸' : '▾'}</span></span></button>`;
  if (ui.min) return `<div class="card eb-card" data-tela="ebook" id="eb-pdfs">${cab}</div>${janela(E)}`;
  const nav = n > 1 ? `<div class="gi-car-nav"><button type="button" class="btn small" data-act="ebcar" data-d="-1" aria-label="PDF anterior">‹</button>
    <span class="muted" data-car-n="eb-pdfs">1 de ${n}</span>
    <button type="button" class="btn small" data-act="ebcar" data-d="1" aria-label="Próximo PDF">›</button></div>` : '';
  return `<div class="card eb-card" data-tela="ebook" id="eb-pdfs">${cab}
    <div class="gi-car${n === 1 ? ' gi-car-1' : ''}" data-car="eb-pdfs">${lista.map(itemPdf).join('')}</div>${nav}</div>${janela(E)}`;
}

// ---------- cadastro (root, na aba Compras) ----------
function formPdf(A) {
  const P = ui.edit;
  const atual = P.id ? A.produtos.find((x) => x.id === P.id) : null;
  const t = P.tipo || 'pdf';
  const comCompra = (atual?.compras || []).some((c) => c.status !== 'cancelada');
  // Pronto para ligar Visível e Destaque: o PDF com arquivo; o link (o servidor confere que veio); o aviso sempre.
  const pronto = t === 'pdf' ? !!atual?.pdf && tipoDe(atual) === 'pdf' : true;
  const capaAgora = ui.capa !== undefined ? ui.capa : atual?.capa || '';
  const pdf = atual?.pdf;
  const pagas = (atual?.compras || []).filter((c) => c.status === 'paga');
  const sw = (act, on, rot, dis) => `<label class="of-sw"><input type="checkbox" role="switch" data-act="${act}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>${rot}</b></label>`;
  const linha = (c) => `<li class="eb-adm-linha"><span><b>${esc(c.nome || '—')}</b> <small class="muted">${esc(c.email)}</small><br>
      <small class="muted">${c.status === 'paga' ? `Pago ${esc(dataHora(c.pagoEm))} · downloads ${c.downloads}/${c.liberados}` : c.status === 'aguardando' ? 'Aguardando pagamento' : 'Cancelado'} · ${esc(dataHora(c.criadoEm))}</small></span>
      ${c.status === 'paga' && c.downloads >= c.liberados ? `<button class="btn small" type="button" data-act="ebliberar" data-id="${c.id}">Liberar download</button>` : ''}</li>`;
  return `<form class="eb-adm-form" id="f-pdf" data-rascunho data-id="${P.id || 'novo'}" autocomplete="off">
    <h3 class="eb-adm-h">${P.id ? 'Editar' : 'Cadastrar'}</h3>
    <label class="field">Tipo<select data-act="ebtipo" ${comCompra ? 'disabled' : ''}>${TIPOS.map(([k, r]) => `<option value="${k}" ${k === t ? 'selected' : ''}>${r}</option>`).join('')}</select>
      <small class="muted">${t === 'pdf' ? 'O app gera o Pix com o valor e libera o download do PDF.' : t === 'link' ? 'O botão abre o link de pagamento que você já criou no ASAAS (o app não confere o pagamento). Vira também um item do grupo Axé nas Compras.' : 'Só o popup ao abrir o app, sem cobrança.'}${comCompra ? ' Com compras, o tipo não muda.' : ''}</small></label>
    ${t === 'link' ? `<label class="field">Link de pagamento do ASAAS<input type="url" id="pdf-link" name="link" required maxlength="300" value="${esc(atual?.link || '')}" placeholder="https://www.asaas.com/c/..."></label>
    <p class="muted" style="margin:0;font-size:.85rem">O título e o valor vêm do próprio link no ASAAS: cada Salvar lê de novo.${tipoDe(atual) === 'link' ? `<br>Agora: <b>${esc(atual.titulo)}</b>${atual.valor ? ' · ' + moeda(atual.valor) : ''}` : ''}</p>`
    : `<label class="field">Título<input type="text" id="pdf-titulo" name="titulo" required maxlength="${PDF_TITULO_MAX}" value="${esc(atual?.titulo || '')}"></label>`}
    <label class="field">Descrição${t === 'link' ? ' (aparece no pop up)' : ''}<textarea id="pdf-descricao" name="descricao" rows="4" maxlength="${PDF_DESCRICAO_MAX}">${esc(atual?.descricao || '')}</textarea>
      <small class="muted">Linhas que começam com "- " viram tópicos.${t === 'link' ? ' Vazia, vale a descrição do link no ASAAS.' : ''}</small></label>
    ${t === 'pdf' ? `<label class="field">Valor (R$)<input type="text" id="pdf-valor" name="valor" required inputmode="decimal" maxlength="9" value="${atual?.valor ? String(atual.valor).replace('.', ',') : ''}" placeholder="19,00"></label>` : ''}
    <div class="eb-adm-capa">${capaAgora ? `<img src="${capaUrl(capaAgora)}" alt="Capa">` : '<span class="eb-capa"><span aria-hidden="true">📕</span></span>'}
      <span class="eb-adm-capa-b"><label class="btn small">${capaAgora ? 'Trocar a capa' : 'Escolher a capa'}<input type="file" accept="image/*" data-act="ebcapa" hidden></label>
      ${capaAgora ? '<button class="btn small" type="button" data-act="ebcapatirar">Tirar</button>' : ''}</span></div>
    ${t !== 'pdf' ? '' : `<div class="eb-adm-pdf">${P.id ? `<p style="margin:0">${pdf ? `Arquivo: <b>${esc(pdf.nome)}</b> · ${paginas({ paginas: pdf.paginas })} · ${(pdf.tamanho / 1048576).toFixed(1)} MB · ${esc(dataHora(pdf.enviadoEm))}` : '<b>Nenhum arquivo enviado.</b>'}</p>
      <label class="btn small eb-arquivo">${ui.envio ? esc(ui.envio) : pdf ? 'Trocar o arquivo PDF' : 'Enviar o arquivo PDF'}<input type="file" accept="application/pdf,.pdf" data-act="ebpdf" hidden ${ui.envio ? 'disabled' : ''}></label>
      <small class="muted">Até 4 MB. Cada download sai com o nome e o e-mail de quem comprou em todas as páginas.</small>` : '<small class="muted">Salve para enviar o arquivo PDF.</small>'}</div>`}
    ${t === 'aviso' ? '' : sw('ebvis', P.visivel, 'Visível (à venda, na aba Compras)', !pronto)}
    ${sw('ebpop', P.popup, 'Destaque no popup (ao abrir o app)', !pronto)}
    <label class="field">Vezes que o popup aparece para cada um<input type="number" id="pdf-vezes" name="vezes" required min="0" max="99" step="1" inputmode="numeric" value="${atual?.vezes ?? 3}">
      <small class="muted">Cada abertura do app conta uma vez, em cada aparelho. 0 = aparece sempre.</small></label>
    ${pronto ? '' : '<small class="muted">Visível e Destaque ligam depois de enviar o arquivo.</small>'}
    <div class="row" style="gap:8px;justify-content:flex-end;flex-wrap:wrap">
      ${P.id && !comCompra ? (ui.excluir === P.id
        ? `<button class="btn small danger" type="button" data-act="ebexcluirok">Confirmar exclusão</button>`
        : '<button class="btn small" type="button" data-act="ebexcluir">Excluir</button>') : ''}
      <button class="btn" type="button" data-act="ebeditcancel">Fechar</button>
      <button class="btn primary" type="button" data-act="ebsalvar" ${ui.enviando ? 'disabled' : ''}>${ui.enviando ? 'Salvando…' : 'Salvar'}</button></div>
    ${P.id && t === 'pdf' ? `<h3 class="eb-adm-h">Compras <span class="count">${pagas.length} paga${pagas.length === 1 ? '' : 's'} · ${moeda(pagas.reduce((s, c) => s + Number(c.cobrancas?.find((b) => b.status === 'paga')?.valor || 0), 0))}</span></h3>
      ${atual?.compras?.length ? `<ul class="eb-adm-lista">${atual.compras.map(linha).join('')}</ul>` : '<p class="muted" style="margin:0">Nenhuma compra ainda.</p>'}` : ''}
  </form>`;
}

export function cardAdmin() {
  if (!pode('usuarios:gerenciar')) return '';
  const cab = `<button class="grp-h dobra" type="button" data-act="ebadm" aria-expanded="${ui.admAberto}"><h2>📣 Cadastro de pop up</h2>
    <span class="count">${estado.ebookAdmin?.produtos ? estado.ebookAdmin.produtos.length : ''} <span class="seta" aria-hidden="true">${ui.admAberto ? '▾' : '▸'}</span></span></button>`;
  if (!ui.admAberto) return `<div class="card adm" data-tela="ebook">${cab}</div>`;
  const A = estado.ebookAdmin;
  if (!A) { carregarEbookAdmin(); return `<div class="card adm" data-tela="ebook">${cab}<p class="muted">Carregando…</p></div>`; }
  if (A.erro) return `<div class="card adm" data-tela="ebook">${cab}<p class="erro">${esc(A.erro)}</p></div>`;
  const linha = (p) => {
    const pagas = p.compras.filter((c) => c.status === 'paga').length;
    const t = tipoDe(p);
    const vezes = p.popup ? (p.vezes ? `${p.vezes}×` : 'sempre') : '';
    const tags = t === 'aviso' ? ['Aviso', p.popup ? 'No popup' : 'Fora do popup', vezes]
      : t === 'link' ? ['Link de pagamento', p.valor ? moeda(p.valor) : '', p.visivel ? 'Visível' : 'Oculto', p.popup ? 'Destaque' : '', vezes]
      : [moeda(p.valor), p.visivel ? 'Visível' : 'Oculto', p.popup ? 'Destaque' : '', vezes, p.pdf ? paginas(p) : 'sem arquivo', `${pagas} paga${pagas === 1 ? '' : 's'}`];
    return `<li class="eb-adm-p${p.visivel ? '' : ' oculto'}">${capa(p, 'eb-capa eb-capa-p')}<span class="eb-adm-p-t"><b>${esc(p.titulo)}</b><small class="muted">${tags.filter(Boolean).join(' · ')}</small></span>
      <button class="btn small" type="button" data-act="ebeditar" data-id="${p.id}" aria-label="Editar ${esc(p.titulo)}">✎</button></li>`;
  };
  return `<div class="card adm" data-tela="ebook">${cab}<div class="eb-adm">
    ${A.produtos.length ? `<ul class="eb-adm-lista">${A.produtos.map((p) => (ui.edit?.id === p.id ? `<li>${formPdf(A)}</li>` : linha(p))).join('')}</ul>` : '<p class="muted" style="margin:0">Nada cadastrado.</p>'}
    ${ui.edit && !ui.edit.id ? formPdf(A) : '<button class="btn small" type="button" data-act="ebnovo">＋ Cadastrar</button>'}
  </div></div>`;
}

// Envia o PDF em pedaços (cada pedido fica bem abaixo do limite de 4,5 MB da Vercel) e, no fim, pede para usar.
async function enviarPdf(produtoId, arquivo) {
  if (!arquivo) return;
  if (emDemo()) { toast('Modo demonstração: esta ação não é salva.'); return; }
  if (arquivo.size > EBOOK_MAX) { toast('O PDF passa de 4 MB.'); return; }
  const buf = new Uint8Array(await arquivo.arrayBuffer());
  const versao = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const partes = Math.ceil(buf.length / EBOOK_PARTE);
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  try {
    for (let parte = 0; parte < partes; parte++) {
      ui.envio = `Enviando ${parte + 1} de ${partes}…`;
      avisar();
      const ok = await acaoEbookAdmin('pdfParte', { produtoId, versao, parte, dados: b64(buf.subarray(parte * EBOOK_PARTE, (parte + 1) * EBOOK_PARTE)) });
      if (!ok) return;
    }
    ui.envio = 'Conferindo o PDF…';
    avisar();
    if (await acaoEbookAdmin('pdfUsar', { produtoId, versao, partes, nome: arquivo.name })) toast('Arquivo guardado.');
  } finally { ui.envio = null; avisar(); }
}

// ---------- ações ----------
async function enviando(fn) {
  if (ui.enviando) return null;
  ui.enviando = true;
  avisar();
  try { return await fn(); } finally { ui.enviando = false; avisar(); }
}

export const cliques = {
  ebfechar: () => { ui.fechado.add(quemVe()); ui.comprando = null; ui.confirmar = null; conferir(false); avisar(); },
  ebcomprar: (el) => { ui.comprando = el.dataset.id; if (estado.ebook?.erro) estado.ebook = null; avisar(); },
  ebabrir: (el) => { ui.janela = el.dataset.id; ui.confirmar = null; avisar(); },
  ebjanelafechar: () => { ui.janela = null; ui.confirmar = null; conferir(false); avisar(); },
  ebmais: (el) => { const id = el.dataset.id; if (ui.mais.has(id)) ui.mais.delete(id); else ui.mais.add(id); avisar(); },
  ebpagar: (el) => {
    const f = el.closest('form');
    if (!f.reportValidity()) return;
    const v = Object.fromEntries(new FormData(f));
    if (!emailValidoEbook(v.email)) { toast('Informe um e-mail válido.'); return; }
    return enviando(async () => {
      if (await acaoEbook('pagar', { produtoId: el.dataset.id, nome: v.nome, email: v.email, cpf: v.cpf })) { f.reset(); toast('Link gerado. Aguardando o pagamento.'); }
    });
  },
  ebcancelar: (el) => enviando(async () => { if (await acaoEbook('cancelar', { produtoId: el.dataset.id })) { ui.janela = null; toast('Pedido cancelado.'); } }),
  ebconferir: async () => { toast('Conferindo o pagamento…'); await carregarEbook('agora'); },
  ebcopiar: () => {
    const input = document.getElementById('eb-pix-cod');
    if (!input) return;
    const fb = () => { input.select(); document.execCommand('copy'); toast('Código Pix copiado.'); };
    if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(() => toast('Código Pix copiado.'), fb); else fb();
  },
  ebquerbaixar: (el) => { ui.confirmar = el.dataset.id; avisar(); },
  ebnaobaixar: () => { ui.confirmar = null; avisar(); },
  ebbaixar: async (el) => {
    const id = el.dataset.id;
    if (ui.baixando) return;
    if (emDemo()) { toast('Modo demonstração: sem download.'); return; }
    ui.baixando = true;
    avisar();
    try {
      const blob = await baixarEbook(id);
      // Guarda o arquivo enquanto o app estiver aberto: se o aparelho não salvou, dá para salvar de novo sem gastar outro download.
      ui.ultimo[id] = blob;
      baixar(blob, arquivoPdf(produto(id)?.titulo, config().casa.nome));
      toast('PDF baixado. Guarde o arquivo no aparelho.');
    } catch (e) { toast(e.message); } finally {
      ui.baixando = false;
      ui.confirmar = null;
      await carregarEbook();
    }
  },
  ebdenovo: (el) => { const b = ui.ultimo[el.dataset.id]; if (b) baixar(b, arquivoPdf(produto(el.dataset.id)?.titulo, config().casa.nome)); },
  ebmin: () => { ui.min = !ui.min; avisar(); },
  ebcar: (el) => {
    const car = document.querySelector('.gi-car[data-car="eb-pdfs"]');
    const c = car?.children;
    if (!c?.length) return;
    const passo = c.length > 1 ? c[1].offsetLeft - c[0].offsetLeft : car.clientWidth;
    car.scrollBy({ left: Number(el.dataset.d) * passo, behavior: 'smooth' });
  },
  // root
  ebadm: () => { ui.admAberto = !ui.admAberto; avisar(); },
  ebnovo: () => { ui.edit = { id: null, tipo: 'pdf', visivel: false, popup: false }; ui.capa = undefined; ui.excluir = null; avisar(); },
  ebeditar: (el) => {
    const p = estado.ebookAdmin?.produtos?.find((x) => x.id === el.dataset.id);
    ui.edit = p ? { id: p.id, tipo: tipoDe(p), visivel: p.visivel, popup: p.popup } : null;
    ui.capa = undefined;
    ui.excluir = null;
    avisar();
  },
  ebeditcancel: () => { ui.edit = null; ui.capa = undefined; ui.excluir = null; avisar(); },
  ebcapatirar: () => { ui.capa = ''; avisar(); },
  ebsalvar: (el) => {
    const f = el.closest('form');
    if (!f.reportValidity()) return;
    const v = Object.fromEntries(new FormData(f));
    const dados = { tipo: ui.edit.tipo || 'pdf', titulo: v.titulo, descricao: v.descricao, valor: v.valor ?? '', link: v.link ?? '', vezes: v.vezes ?? '', visivel: !!ui.edit.visivel, popup: !!ui.edit.popup, ...(ui.edit.id ? { id: ui.edit.id } : {}), ...(ui.capa !== undefined ? { capa: ui.capa } : {}) };
    return enviando(async () => {
      const r = await acaoEbookAdmin('salvar', dados);
      if (!r) return;
      f.reset();
      ui.capa = undefined;
      // PDF novo: o formulário continua aberto, para enviar o arquivo.
      const p = r.produtos.find((x) => x.id === r.id);
      ui.edit = p && !ui.edit.id && tipoDe(p) === 'pdf' ? { id: p.id, tipo: 'pdf', visivel: p.visivel, popup: p.popup } : null;
      toast(ui.edit ? 'PDF cadastrado. Agora envie o arquivo.' : 'Salvo.');
    });
  },
  ebexcluir: () => { ui.excluir = ui.edit?.id || null; avisar(); },
  ebexcluirok: () => enviando(async () => {
    if (await acaoEbookAdmin('excluir', { id: ui.excluir })) { ui.edit = null; ui.excluir = null; toast('Excluído.'); }
  }),
  ebliberar: async (el) => { if (await acaoEbookAdmin('liberar', { id: el.dataset.id })) toast('Mais um download liberado.'); },
};

export const mudancas = {
  ebtipo: (el) => { if (ui.edit) { ui.edit.tipo = el.value; avisar(); } },
  ebvis: (el) => { if (ui.edit) ui.edit.visivel = el.checked; },
  ebpop: (el) => { if (ui.edit) ui.edit.popup = el.checked; },
  ebpdf: (el) => { const f = el.files?.[0]; el.value = ''; if (ui.edit?.id) enviarPdf(ui.edit.id, f); },
  ebcapa: async (el) => {
    const f = el.files?.[0];
    el.value = '';
    if (!f) return;
    try {
      const { blob } = await reduzirJpeg(await abrirImagem(f), { lado: 600, max: 120000 });
      ui.capa = await base64(blob);
    } catch { toast('Não consegui usar esta imagem.'); }
    avisar();
  },
};
