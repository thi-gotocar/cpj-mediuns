// Admin root: WhatsApp (ligar, número de teste, mensagens que saíram e reenviar) e Quem entrou nas abas.

import { estado, carregarVisitas, carregarWhatsapp, acaoWhatsapp, avisar } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { ICONE_WHATS } from './giraComum.js';
import { ABAS_VISITA, TODAS_ABAS, VISITAS_DIAS, agruparVisitas, diasVisitas, rotuloAba, textoVisitas } from '/shared/visitas.js';
import { config, logoCasa, LOGO_DO_APP } from '/shared/config.js';
import { textoModeloSemanal, proximoSemanal, MAX_SEMANAS } from '/shared/avisoSemanal.js';
import { agoraBR, somarDias, dataCurtaBR } from '/shared/oraculo.js';
import { abertosRoot, cabRoot } from './usuariosComum.js';

// ---------- WhatsApp (API oficial da Meta) ----------
// Configuração da casa (o token e o App Secret ficam cifrados no servidor e nunca voltam), os avisos de cobrança do
// ASAAS (um modelo aprovado na Meta por aviso), o webhook da Meta, um envio de teste e as últimas mensagens.
const EVENTOS_WA = [['criada', 'Cobrança criada', '🧾'], ['lembrete', 'Lembrete antes de vencer', '⏰'], ['vencida', 'Venceu (atraso)', '⚠️'], ['semanal', 'Lembrete de vencidos', '📆'], ['paga', 'Pagamento confirmado', '✅']];

const STATUS_WA = { pendente: 'Na fila', enviada: 'Enviada', entregue: 'Entregue', lida: 'Lida', falhou: 'Falhou', ignorada: 'Não enviada' };

const ORIGEM_WA = { criada: 'Cobrança criada', lembrete: 'Lembrete', vencida: 'Venceu', semanal: 'Lembrete de vencidos', paga: 'Pago', teste: 'Teste', marcada: 'Consulta marcada' };

// Imagem sugerida para o topo: a logo da casa. A que veio com o app tem fundo transparente, que a Meta não aceita bem:
// vai o ícone, que é a mesma arte com fundo branco. Casa sem logo: nada.
function imagemSugerida() {
  const logo = logoCasa();
  if (logo.endsWith('.svg')) return '';
  return location.origin + (logo === LOGO_DO_APP ? '/icon-512.png' : logo);
}

// Histórico: um grupo por conta. As duas do ASAAS aparecem sempre; os outros grupos, só quando têm mensagem.
const CONTAS_WA = [['A', '🛒', 'Compras'], ['B', '📅', 'Mensalidade'], ['semanal', '📆', 'Lembrete de vencidos (soma as contas)'], ['oraculo', '🔮', 'Oráculo'], ['teste', '🧪', 'Testes'], ['outras', '📨', 'Outras']];

const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

let carregandoWa = false;

export const opcoesNum = (min, max, atual) => Array.from({ length: max - min + 1 }, (_, i) => min + i).map((n) => `<option value="${n}" ${n === atual ? 'selected' : ''}>${n}</option>`).join('');

// Caixas do WhatsApp (aqui e na sub-aba do Oráculo): cada uma abre e fecha, com o título e a situação sempre à vista.
// Só guarda as que a pessoa mexeu; as outras seguem o padrão. ok: true = pronta (verde), false = falta algo (âmbar), null = neutra.
const mexidas = new Map();
export function caixaWa(k, icone, titulo, situacao, ok, corpo, aberta = false) {
  return `<details class="wa-cx${ok === true ? ' ok' : ok === false ? ' falta' : ''}" ${mexidas.get(k) ?? aberta ? 'open' : ''}>
    <summary data-act="wacaixa" data-k="${k}"><span class="wa-cx-t"><span aria-hidden="true">${icone}</span> ${titulo}</span><span class="wa-cx-s">${situacao}</span></summary>
    <div class="wa-cx-c">${corpo}</div></details>`;
}
export const grupoWa = (titulo, nota = '') => `<div class="wa-grupo"><h3>${titulo}</h3>${nota ? `<p class="muted">${nota}</p>` : ''}</div>`;

function quandoWa(iso) {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function cardWhatsapp() {
  const ab = abertosRoot.has('whatsapp');
  const w = estado.whatsapp;
  let h = `<div class="card adm root">${cabRoot('whatsapp', '<span aria-hidden="true">📲</span> WhatsApp (Meta)', w?.config ? (w.config.ativo ? 'ligado' : 'desligado') : '', ab)}`;
  if (!ab) { mexidas.clear(); situacaoAberta = ''; return h + '</div>'; }   // reabre com tudo minimizado
  if (!w) {
    if (!carregandoWa) { carregandoWa = true; carregarWhatsapp().finally(() => { carregandoWa = false; }); }
    return h + '<div class="loading">Carregando…</div></div>';
  }
  if (!w.config) return h + `<p class="muted" style="margin:0">${esc(w.erro || 'Não foi possível carregar.')}</p></div>`;
  const c = w.config;
  const avisos = [
    !w.segredosOk && 'Falta a variável <b>SEGREDOS_CHAVE</b> (32 letras ou mais) na Vercel: sem ela o token não é guardado.',
    w.erroSegredos && esc(w.erroSegredos),
  ].filter(Boolean);
  const urlMeta = `${location.origin}/api/oferendas?webhook=meta&casa=${encodeURIComponent(w.casa)}`;
  const conta = (k, rotulo, e, k2) => `<label class="check small"><input type="checkbox" name="ev-${k}-${k2}" ${e.contas.includes(k2) ? 'checked' : ''}> ${rotulo}${w.asaas?.[k2] ? '' : ' (não ligada)'}</label>`;
  const pronto = c.phoneNumberId && c.versao && w.temToken;
  const configuracoes = `<label class="of-sw"><input type="checkbox" role="switch" data-act="waativo" ${c.ativo ? 'checked' : ''} ${!pronto && !c.ativo ? 'disabled' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>WhatsApp habilitado</b></label>
    <p class="muted" style="margin:0;font-size:.85rem">${c.ativo ? 'Ligado: os avisos marcados abaixo saem na hora.'
      : `Desligado: nenhum aviso sai e o app não faz nenhum pedido à Meta por causa disso.${pronto ? '' : ' Para habilitar, salve antes o Phone number ID, a versão da API e o token.'}`}</p>
    ${avisos.map((a) => `<p class="aviso" style="margin:0">${a}</p>`).join('')}
    <form id="f-whatsapp" class="cfg-form wa-form" autocomplete="off" novalidate data-rascunho data-id="whatsapp">
    ${grupoWa('Conta')}
    ${caixaWa('conta', '🔑', 'Conta da Meta', pronto ? 'pronta' : 'incompleta', !!pronto, `
      <label class="field">Phone number ID<input type="text" id="wa-phone" name="phoneNumberId" inputmode="numeric" maxlength="30" value="${esc(c.phoneNumberId)}">
        <small class="muted">No painel da Meta: WhatsApp → Configuração da API.</small></label>
      <label class="field">WhatsApp Business Account ID<input type="text" id="wa-waba" name="wabaId" inputmode="numeric" maxlength="30" value="${esc(c.wabaId)}">
        <small class="muted">Opcional, só para conferência.</small></label>
      <label class="field">Versão da API<input type="text" id="wa-versao" name="versao" maxlength="8" placeholder="v22.0" value="${esc(c.versao)}">
        <small class="muted">A que o painel da Meta mostra nos exemplos de chamada.</small></label>
      <label class="field">Token de acesso<input type="password" name="token" autocomplete="new-password" placeholder="${w.temToken ? `guardado, termina em ${esc(w.tokenFim)}` : 'token permanente do usuário do sistema'}">
        <small class="muted">${w.temToken ? 'Em branco mantém o guardado.' : 'Business Manager → Usuários do sistema → Gerar token (permissões whatsapp_business_messaging e whatsapp_business_management).'}</small></label>
      <label class="field">App Secret<input type="password" name="appSecret" autocomplete="new-password" placeholder="${w.temAppSecret ? 'guardado' : 'Configurações do app → Básico'}">
        <small class="muted">Confere a assinatura do webhook da Meta.${w.temAppSecret ? ' Em branco mantém o guardado.' : ''}</small></label>
`)}
    ${caixaWa('webhook', '🔗', 'Webhook', 'entrega, leitura e SAIR', null, `
    <p class="muted" style="margin:0;font-size:.85rem">No painel da Meta (WhatsApp → Configuração): URL de retorno e token de verificação; assine o campo <b>messages</b>. Assim chegam a entrega e a leitura, e quem responder <b>SAIR</b> para de receber.</p>
    <div class="wa-copia"><code>${esc(urlMeta)}</code><button type="button" class="btn small" data-act="wacopiar" data-v="${esc(urlMeta)}">Copiar</button></div>
    ${c.verifyToken ? `<div class="wa-copia"><code>${esc(c.verifyToken)}</code><button type="button" class="btn small" data-act="wacopiar" data-v="${esc(c.verifyToken)}">Copiar</button></div>`
      : '<p class="muted" style="margin:0;font-size:.85rem">O token de verificação aparece depois de salvar.</p>'}
    <p class="muted" style="margin:0;font-size:.85rem">No ASAAS, ligue no webhook de cada conta os eventos de cobrança criada, vencida, recebida e confirmada.</p>
`)}
    ${grupoWa('Avisos de cobrança', `Cada aviso é um <b>modelo aprovado</b> na Meta (categoria Utilidade); sem nome de modelo, ele não sai. Variáveis, nesta ordem: {{1}} primeiro nome, {{2}} valor, {{3}} vencimento, {{4}} descrição, {{5}} link de pagamento.`)}
    ${EVENTOS_WA.map(([k, rotulo, icone]) => {
      const e = c.eventos[k];
      return caixaWa('ev-' + k, icone, rotulo, e.modelo ? esc(e.modelo) : 'sem modelo: não sai', e.modelo ? true : null, `
          <div class="wa-ev-l"><label class="field grow">Modelo<input type="text" id="wa-${k}-modelo" name="ev-${k}-modelo" maxlength="100" placeholder="nome_do_modelo" value="${esc(e.modelo)}"></label>
            <label class="field">Idioma<input type="text" id="wa-${k}-idioma" name="ev-${k}-idioma" maxlength="6" size="6" value="${esc(e.idioma)}"></label>
            <label class="field">Variáveis<select name="ev-${k}-variaveis">${opcoesNum(0, 5, e.variaveis)}</select></label></div>
          <div class="wa-ev-l">${conta(k, 'Compras (e Oráculo, PDFs, Amaci extra)', e, 'A')}${conta(k, 'Mensalidade (e doações)', e, 'B')}</div>
          <label class="check small"><input type="checkbox" name="ev-${k}-imagem" ${e.imagem ? 'checked' : ''}> Imagem no topo (marque se o modelo na Meta tem imagem)</label>
          ${k === 'semanal' ? camposSemanal(w) : `<label class="check small"><input type="checkbox" name="ev-${k}-pix" ${e.pix ? 'checked' : ''}> Botão Pix (marque se o modelo na Meta tem o botão de copiar o código Pix)</label>`}
          ${k === 'lembrete' ? `<div class="wa-ev-l">${[['A', 'Compras'], ['B', 'Mensalidade']].map(([x, r]) => `<label class="field">${r}: dias antes<select name="lembreteDias-${x}">${opcoesNum(1, 10, c.lembreteDias[x])}</select></label>`).join('')}</div>
            <small class="muted">${w.cronOk ? 'Sai todo dia entre 9h e 12h; o que não couber num dia sai no seguinte, até a véspera.' : 'Falta a variável CRON_SECRET na Vercel: sem ela o lembrete não sai.'} Cobrança criada com menos dias que isso até o vencimento não recebe lembrete.</small>` : ''}`);
    }).join('')}
    ${caixaWa('imagem', '🖼️', 'Imagem do topo', c.imagemUrl ? 'definida' : 'não definida', null, `
      <label class="field">Imagem do topo<input type="url" id="wa-imagem" name="imagemUrl" maxlength="500" placeholder="https://…" value="${esc(c.imagemUrl || imagemSugerida())}">
        <small class="muted">Só vai nos avisos com <b>Imagem no topo</b> marcado. PNG ou JPG, num endereço público.</small></label>
`)}
      <button class="btn primary" type="submit">Salvar conta e avisos</button>
    </form>
    ${grupoWa('Login')}
    ${caixaRecuperar(w)}
    ${grupoWa('Conferir')}
    ${caixaWa('teste', '🧪', 'Enviar teste', '', null, `
    <label class="field">Mensagem<select id="wa-aviso">${EVENTOS_WA.filter(([k]) => c.eventos[k].modelo).map(([k, rotulo]) => `<option value="${k}">${rotulo} (${esc(c.eventos[k].modelo)})</option>`).join('')}<option value="">hello_world (só com o número de teste da Meta)</option></select></label>
    <div class="row"><input id="wa-tel" type="tel" inputmode="tel" placeholder="Celular com DDD" class="grow" aria-label="Celular para o teste"><button class="btn" data-act="wateste">Enviar teste</button></div>
    <small class="muted">Manda o modelo salvo do aviso, com dados de exemplo, só para esse celular. Funciona mesmo com o WhatsApp desligado.</small>
`)}`;
  h += caixaWa('config', '⚙️', 'Configurações', avisos.length || !pronto ? 'incompletas' : 'conta, avisos, login e teste', avisos.length || !pronto ? false : null, configuracoes)
    + caixaWa('msgs', '📨', 'Histórico', resumoWa(w.painel), w.painel?.contagem?.falhou ? false : null, historicoWa(w.painel));
  return h + '</div>';
}

// Lembrete de vencidos: o dia, quando sai e o texto do modelo (as variáveis são outras).
function camposSemanal(w) {
  const txt = textoModeloSemanal();
  const c = w.config;
  const agora = agoraBR();
  const proximo = proximoSemanal(c, agora.hora < '12:00' ? agora.data : somarDias(agora.data, 1));   // depois das 12h, o de hoje já foi
  return `<div class="wa-ev-l"><label class="field">Dia da semana<select name="semanalDia">${DIAS_SEMANA.map((d, i) => `<option value="${i}" ${i === c.semanalDia ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
              <label class="field">Repetir<select name="semanalCada">${Array.from({ length: MAX_SEMANAS }, (_, i) => i + 1).map((n) => `<option value="${n}" ${n === c.semanalCada ? 'selected' : ''}>${n === 1 ? 'Toda semana' : `A cada ${n} semanas`}</option>`).join('')}</select></label></div>
            ${w.cronOk && c.ativo && c.eventos.semanal.modelo ? `<small>Próximo envio: <b>${dataCurtaBR(proximo)}</b>. Mudar o dia ou o intervalo recomeça a contagem no próximo dia escolhido.</small>` : ''}
            <small class="muted">${w.cronOk ? 'Sai nesse dia, entre 9h e 12h: uma mensagem por pessoa, somando o que ela tem vencido nas contas marcadas. Repete até pagar.' : 'Falta a variável CRON_SECRET na Vercel: sem ela o aviso não sai.'}</small>
            <small class="muted">Variáveis deste aviso: {{1}} primeiro nome, {{2}} quantos pagamentos, {{3}} total, {{4}} quais, {{5}} link. Precisa de um modelo só dele. Texto para cadastrar na Meta:</small>
            <div class="wa-copia"><code style="white-space:pre-wrap">${esc(txt)}</code><button type="button" class="btn small" data-act="wacopiar" data-v="${esc(txt)}">Copiar</button></div>`;
}

// Esqueci a senha: a pessoa escreve para o número da casa e o app responde com o código.
function caixaRecuperar(w) {
  const r = w.config.recuperacao;
  const falta = !w.config.ativo ? 'Habilite antes o WhatsApp.' : !w.temAppSecret ? 'Salve antes o App Secret, em Conta da Meta.' : '';
  return caixaWa('recuperar', '🔐', 'Esqueci a senha', r.ativo ? (falta ? 'ligado, mas não funciona' : 'ligado') : 'desligado', r.ativo ? !falta : null, `
    <form id="f-recuperar" class="cfg-form wa-form" autocomplete="off" data-rascunho data-id="recuperar">
      <label class="of-sw"><input type="checkbox" role="switch" data-act="warecuperar" ${r.ativo ? 'checked' : ''} ${falta && !r.ativo ? 'disabled' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Trocar a senha pelo WhatsApp</b></label>
      <p style="margin:0;font-size:.85rem"><b>${falta || (r.ativo ? 'Ligado: o login já oferece o código.' : r.numero ? 'Desligado. Número guardado: ligue a chave acima.' : 'Desligado. Preencha o WhatsApp da casa e ligue a chave acima.')}</b></p>
      <p class="muted" style="margin:0;font-size:.85rem">No login, quem esqueceu a senha escreve para o WhatsApp da casa e recebe um código, se o celular estiver no cadastro. Depende do <b>Webhook</b> acima, com o campo <b>messages</b> assinado. O app para em 900 respostas por mês, antes da cota gratuita da Meta.</p>
      <label class="field">WhatsApp da casa<input type="tel" id="wa-rec-numero" name="numero" inputmode="tel" value="${esc(r.numero)}" placeholder="(11) 91234-5678">
        <small class="muted">O número ligado à Meta (o do Phone number ID), que manda os avisos.</small></label>
      <label class="field">WhatsApp da administração<input type="tel" id="wa-rec-contato" name="contato" inputmode="tel" value="${esc(r.contato)}" placeholder="(11) 91234-5678">
        <small class="muted">Opcional. Aparece no login, para quem trocou de celular. Fica visível para qualquer pessoa.</small></label>
      <button class="btn primary" type="submit">Salvar números</button>
    </form>`);
}

// A chave grava na hora, junto com os números digitados; o Salvar só grava os números (não muda o ligado).
const gravarRecuperacao = (form, ativo) => acaoWhatsapp('recuperacao', { recuperacao: { ativo, numero: form.elements.numero.value, contato: form.elements.contato.value } });
export async function salvarRecuperacao(form) {
  const r = await gravarRecuperacao(form, estado.whatsapp.config.recuperacao.ativo);
  if (r) toast(r.config.recuperacao.ativo ? 'Números salvos.' : 'Números salvos. Para funcionar, ligue a chave.');
}

export const resumoWa = (p) => (p?.contagem?.falhou ? `${p.contagem.falhou} com falha` : '30 dias');
// Um quadradinho por situação, com a quantidade; tocar abre embaixo a lista só daquela, tocar de novo fecha.
// Na lista aberta, os botões separam por tipo de aviso (criada, paga, vencida…), cada um com a sua quantidade.
let situacaoAberta = '';   // '<conta>:<situação>'; sem conta na sub-aba do Oráculo
let tipoAberto = '';   // o aviso escolhido na lista aberta ('' = todos)
function situacoesWa(contagem, ultimas, porTipo, conta = '') {
  const qtd = (s) => contagem?.[s] || 0;
  const chave = (s) => `${conta}:${s}`;
  const quadro = (s) => `<button type="button" class="wa-qd ${s}" data-act="wasituacao" data-s="${chave(s)}" aria-expanded="${chave(s) === situacaoAberta && qtd(s) > 0}" ${qtd(s) ? '' : 'disabled'}><b>${qtd(s)}</b><span>${STATUS_WA[s]}</span></button>`;
  const aberta = Object.keys(STATUS_WA).find((s) => chave(s) === situacaoAberta && qtd(s));
  return `<div class="wa-qds">${Object.keys(STATUS_WA).map(quadro).join('')}</div>${aberta ? listaWa(ultimas, aberta, qtd(aberta), porTipo?.[aberta]) : ''}`;
}

const notaWa = (p) => `<p class="muted" style="margin:0;font-size:.85rem">Últimos 30 dias. Toque numa situação para ver as mensagens.${p.bloqueados ? ` ${p.bloqueados} ${p.bloqueados === 1 ? 'pediu' : 'pediram'} para sair.` : ''}</p>`;
// limpar: com o botão Limpar as que falharam (só no Admin root; na sub-aba do Oráculo não).
const botoesWa = (p, limpar) => `<div class="row">${p.contagem?.falhou ? '<button class="btn small" data-act="wareenviar">Tentar de novo as que falharam</button>' : ''}${p.contagem?.falhou && limpar ? '<button class="btn small" data-act="walimpar">Limpar as que falharam</button>' : ''}<button class="btn small" data-act="waatualizar" aria-label="Atualizar a lista">↻</button></div>`;

export const painelWhatsapp = (p) => (p ? notaWa(p) + situacoesWa(p.contagem, p.ultimas, p.porTipo?.oraculo) + botoesWa(p, false) : '');

function historicoWa(p) {
  if (!p) return '';
  const grupos = CONTAS_WA.filter(([k]) => k === 'A' || k === 'B' || p.porConta?.[k]).map(([k, icone, rotulo]) => {
    const c = p.porConta?.[k] || {};
    const total = Object.values(c).reduce((s, n) => s + n, 0);
    return caixaWa('h-' + k, icone, rotulo, !total ? 'nenhuma mensagem' : `${total} ${total === 1 ? 'mensagem' : 'mensagens'}${c.falhou ? ` · ${c.falhou} com falha` : ''}`, c.falhou ? false : null,
      situacoesWa(c, (p.ultimas || []).filter((n) => n.conta === k), p.porTipo?.[k], k));
  });
  return notaWa(p) + grupos.join('') + botoesWa(p, true);
}

const MAX_LISTA_WA = 50;   // a API manda até 50 de cada tipo
const ORDEM_WA = Object.keys(ORIGEM_WA);
function listaWa(ultimas, situacao, todas, porTipo) {
  const tipos = Object.keys(porTipo || {}).sort((a, b) => ORDEM_WA.indexOf(a) - ORDEM_WA.indexOf(b));
  const tipo = tipos.includes(tipoAberto) ? tipoAberto : '';
  const total = tipo ? porTipo[tipo] : todas;
  const lista = (ultimas || []).filter((n) => n.status === situacao && (!tipo || n.evento === tipo)).slice(0, MAX_LISTA_WA);
  const botao = (k, rotulo, n) => `<button type="button" class="chip${k === tipo ? ' on' : ''}" data-act="watipo" data-v="${esc(k)}" aria-pressed="${k === tipo}">${esc(rotulo)} <b>${n}</b></button>`;
  const icone = (k) => EVENTOS_WA.find(([e]) => e === k)?.[2];
  const filtro = tipos.length > 1 ? `<div class="wa-tipos" role="group" aria-label="Tipo de aviso">${botao('', 'Todas', todas)}${tipos.map((k) => botao(k, `${icone(k) ? icone(k) + ' ' : ''}${ORIGEM_WA[k] || k}`, porTipo[k])).join('')}</div>` : '';
  return `<div class="wa-lista"><b>${STATUS_WA[situacao]}</b>${filtro}${lista.map((n) => `<div class="wa-msg${situacao === 'falhou' ? ' erro' : ''}">
      <span><b>${esc(n.nome || n.telefone || '—')}</b> <span class="muted">· ${esc(ORIGEM_WA[n.evento] || n.evento)} · ${quandoWa(n.criadoEm)}</span></span>
      ${n.erro ? `<span class="wa-st">${esc(n.erro)}</span>` : ''}</div>`).join('')}
    ${total > lista.length ? `<small class="muted">Mostrando as ${lista.length} mais recentes.</small>` : ''}</div>`;
}

export async function salvarWhatsapp(form) {
  const el = form.elements;
  const eventos = Object.fromEntries(EVENTOS_WA.map(([k]) => [k, {
    modelo: el[`ev-${k}-modelo`].value.trim(), idioma: el[`ev-${k}-idioma`].value.trim(),
    variaveis: Number(el[`ev-${k}-variaveis`].value), contas: ['A', 'B'].filter((x) => el[`ev-${k}-${x}`].checked),
    imagem: el[`ev-${k}-imagem`].checked, pix: !!el[`ev-${k}-pix`]?.checked,
  }]));
  const config = {
    phoneNumberId: el.phoneNumberId.value, wabaId: el.wabaId.value, versao: el.versao.value.trim(),
    lembreteDias: { A: Number(el['lembreteDias-A'].value), B: Number(el['lembreteDias-B'].value) }, semanalDia: Number(el.semanalDia.value), semanalCada: Number(el.semanalCada.value), imagemUrl: el.imagemUrl.value.trim(), eventos,
  };
  if (await acaoWhatsapp('salvar', { config, token: el.token.value, appSecret: el.appSecret.value })) toast('WhatsApp salvo.');
}

// ---------- quem entrou nas abas ----------
// Tabela dos últimos dias (uma coluna por dia), em todas as abas ou numa só, agrupada pelo grupo do cadastro;
// o WhatsApp manda a lista.
let abaVisitas = TODAS_ABAS;

function quandoVisita(iso) {
  const d = new Date(iso);
  const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
  const ehOntem = dia === `${ontem.getFullYear()}-${String(ontem.getMonth() + 1).padStart(2, '0')}-${String(ontem.getDate()).padStart(2, '0')}`;
  return `${dia === hoje() ? 'hoje' : ehOntem ? 'ontem' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${hora}`;
}

export function cardVisitas() {
  const ab = abertosRoot.has('visitas');
  let h = `<div class="card adm root">${cabRoot('visitas', '<span aria-hidden="true">👀</span> Quem entrou nas abas', `últimos ${VISITAS_DIAS} dias`, ab)}`;
  if (!ab) return h + '</div>';
  if (estado.visitas === null) { estado.visitas = undefined; carregarVisitas(); }
  if (!Array.isArray(estado.visitas)) return h + '<div class="loading">Carregando…</div></div>';
  const pessoasNa = (k) => new Set(estado.visitas.filter((v) => k === TODAS_ABAS || v.aba === k).map((v) => v.chave)).size;
  const grupos = agruparVisitas(estado.visitas, abaVisitas);
  const total = grupos.reduce((s, g) => s + g.pessoas.length, 0);
  const txt = textoVisitas(grupos, abaVisitas, quandoVisita);
  h += `<div class="vis-topo"><label class="field grow">Aba<select data-act="visaba">${[TODAS_ABAS, ...ABAS_VISITA.map(([k]) => k)].map((k) => `<option value="${k}" ${k === abaVisitas ? 'selected' : ''}>${rotuloAba(k)} (${pessoasNa(k)})</option>`).join('')}</select></label>
    ${total ? `<a class="btn wa-bt vis-wa" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> Exportar</a>` : ''}
    <button class="btn vis-atual" data-act="visatualizar" title="Atualizar a lista" aria-label="Atualizar a lista">↻</button></div>`;
  if (!total) return h + `<p class="muted" style="margin:0">Ninguém entrou nos últimos ${VISITAS_DIAS} dias.</p></div>`;
  const dias = diasVisitas(hoje());
  const cabDia = (d) => {
    const data = new Date(d + 'T12:00:00');
    return `<th scope="col"${d === hoje() ? ' class="hoje"' : ''}><small>${'DSTQQSS'[data.getDay()]}</small>${data.getDate()}</th>`;
  };
  const linha = (p) => `<tr><th scope="row">${esc(p.nome)}<small>${quandoVisita(p.ultima)}</small></th>${dias.map((d) => (p.datas.has(d)
    ? '<td class="sim"><span role="img" aria-label="entrou">●</span></td>' : '<td><span aria-hidden="true">·</span></td>')).join('')}<td class="tot">${p.dias}</td></tr>`;
  h += `<table class="vis-tab"><thead><tr><th scope="col">Nome</th>${dias.map(cabDia).join('')}<th scope="col" title="Dias em que entrou">Dias</th></tr></thead>
    ${grupos.map((g) => `<tbody><tr class="vis-g"><th colspan="${dias.length + 2}" scope="colgroup">${esc(g.grupo)} <span>· ${g.pessoas.length}</span></th></tr>${g.pessoas.map(linha).join('')}</tbody>`).join('')}</table>`;
  return h + `<p class="muted" style="margin:0;font-size:.8rem">● = entrou no dia · embaixo do nome, a última entrada. Quem não entrou em nenhum dia não aparece, e o root não entra na lista.</p></div>`;
}

export const cliquesWhatsapp = {
  wacaixa(el) { mexidas.set(el.dataset.k, !el.parentElement.open); },   // o navegador abre e fecha logo depois do clique
  watipo(el) { tipoAberto = el.dataset.v; avisar(); },
  wasituacao(el) { tipoAberto = ''; situacaoAberta = situacaoAberta === el.dataset.s ? '' : el.dataset.s; avisar(); },
  visatualizar() { estado.visitas = null; avisar(); },
  wacopiar(el) {
    const fb = () => toast('Não consegui copiar. Selecione e copie.');
    try { navigator.clipboard.writeText(el.dataset.v).then(() => toast('Copiado.'), fb); } catch { fb(); }
  },
  async wateste() {
    const tel = document.getElementById('wa-tel')?.value || '';
    if (tel.replace(/\D/g, '').length < 10) { toast('Digite o celular com DDD.'); return; }
    const aviso = document.getElementById('wa-aviso').value;
    const r = await (aviso ? acaoWhatsapp('avisoTeste', { telefone: tel, aviso }) : acaoWhatsapp('teste', { telefone: tel }));
    if (r?.teste) toast(r.teste.ok ? 'Mensagem de teste enviada.' : 'A Meta recusou: ' + (r.teste.erro || 'sem detalhe'));
  },
  async wareenviar() {
    if (!confirm('Tentar de novo manda mensagem de verdade para todas as pessoas com falha nas últimas 48 horas (até 3 tentativas), não só para você. Continuar?')) return;
    const r = await acaoWhatsapp('reenviar');
    if (r) toast(r.reenviadas ? `${r.reenviadas} reenviada(s).` : 'Nenhuma saiu desta vez. Veja o erro de cada uma.');
  },
  async walimpar() {
    if (!confirm('Limpar todas as mensagens que falharam? Elas saem da lista e não podem mais ser reenviadas.')) return;
    const r = await acaoWhatsapp('limparFalhas');
    if (r) toast(r.limpas === 1 ? '1 mensagem limpa.' : `${r.limpas} mensagens limpas.`);
  },
  waatualizar() { estado.whatsapp = undefined; avisar(); },
};

export const mudancasWhatsapp = {
  visaba(t) { abaVisitas = t.value; avisar(); },
  async waativo(t) {
    const ligar = t.checked;
    if (await acaoWhatsapp('ativar', { ativo: ligar })) toast(ligar ? 'WhatsApp habilitado.' : 'WhatsApp desligado.');
    else t.checked = !ligar;
  },
  async warecuperar(t) {
    const ligar = t.checked;
    if (await gravarRecuperacao(t.form, ligar)) toast(ligar ? 'Esqueci a senha pelo WhatsApp ligado.' : 'Esqueci a senha pelo WhatsApp desligado.');
    else t.checked = !ligar;
  },
};
