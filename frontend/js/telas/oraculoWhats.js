// Sub-aba WhatsApp do Oráculo (só o admin root): os avisos automáticos das consultas marcadas, pela conta da Meta que já
// está em Admin root → Integrações. Aqui ficam o que sai, o modelo aprovado de cada aviso, o texto pronto para cadastrar
// na Meta, um teste e as últimas mensagens do Oráculo. O que cada aviso leva está em shared/oraculoWhats.js.

import { estado, carregarOraculoWhats, acaoOraculoWhats, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { abertosRoot } from './usuariosComum.js';
import { painelWhatsapp, resumoWa, caixaWa, grupoWa, opcoesNum, cliquesWhatsapp } from './usuariosWhatsapp.js';
import { AVISOS_ORACULO, MAX_VARIAVEIS_ORACULO, DIAS_LEMBRETE_MAX, textoModelo } from '/shared/oraculoWhats.js';

if (!document.querySelector('link[data-oraculo]')) {
  const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/css/oraculo.css' });
  l.dataset.oraculo = '';
  document.head.append(l);
}

let carregando = false;


function conta(w) {
  const c = w.config;
  const lin = (ok, txt) => `<li>${ok ? '✅' : '❌'} ${txt}</li>`;
  const tudo = c.ativo && c.phoneNumberId && c.versao && w.temToken;
  return caixaWa('oconta', '🔑', 'Conta da Meta', tudo ? 'ligada' : c.ativo ? 'incompleta' : 'desligada', !!tudo, `
    <ul class="oc-wa-conta">
      ${lin(c.phoneNumberId && c.versao, c.phoneNumberId ? `Phone number ID ${esc(c.phoneNumberId)}${c.versao ? ` · API ${esc(c.versao)}` : ' · falta a versão da API'}` : 'Falta o Phone number ID')}
      ${lin(w.temToken, w.temToken ? `Token guardado, termina em ${esc(w.tokenFim)}` : esc(w.erroSegredos || 'Falta o token de acesso'))}
      ${lin(c.ativo, c.ativo ? 'WhatsApp habilitado' : 'WhatsApp desligado: nenhum aviso sai')}
      ${lin(w.cronOk, w.cronOk ? 'Agendamento diário pronto (lembrete)' : 'Falta a variável CRON_SECRET na Vercel: sem ela o lembrete não sai')}
    </ul>
    <p class="muted oc-wa-p">É a mesma conta dos avisos de cobrança.</p>
    <div class="row"><button class="btn small" type="button" data-act="owconta">${tudo ? 'Ver a conta' : 'Configurar a conta'}</button></div>`, !tudo);
}

function aviso([k, rotulo, quando, sugerido], w) {
  const a = w.config.oraculo[k];
  const txt = textoModelo(k);
  return caixaWa('o' + k, k === 'lembrete' ? '⏰' : '📅', rotulo, a.ativo ? 'ligado' : 'desligado', a.ativo ? true : null, `
    <label class="of-sw"><input type="checkbox" role="switch" name="${k}-ativo" ${a.ativo ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Enviar este aviso</b></label>
    <p class="muted oc-wa-p">${quando}</p>
    ${k === 'lembrete' ? `<label class="field">Quantos dias antes<select name="dias">${opcoesNum(1, DIAS_LEMBRETE_MAX, w.config.oraculo.dias)}</select></label>` : ''}
    <div class="wa-ev-l"><label class="field grow">Modelo<input type="text" id="ow-${k}-modelo" name="${k}-modelo" maxlength="100" autocapitalize="none" placeholder="${sugerido}" value="${esc(a.modelo)}"></label>
      <label class="field">Idioma<input type="text" id="ow-${k}-idioma" name="${k}-idioma" maxlength="6" size="6" value="${esc(a.idioma)}"></label>
      <label class="field">Variáveis<select name="${k}-variaveis">${opcoesNum(0, MAX_VARIAVEIS_ORACULO, a.variaveis)}</select></label></div>
    <details><summary>Texto para cadastrar na Meta</summary>
      <p class="muted oc-wa-p">Crie o modelo <b>${sugerido}</b> na categoria Utilidade, em Português (BR), e cole este texto:</p>
      <pre class="oc-msg">${esc(txt)}</pre>
      <button class="btn small" type="button" data-act="wacopiar" data-v="${esc(txt)}">Copiar o texto</button></details>`);
}

export function render() {
  const w = estado.oraculoWhats;
  if (!w) {
    if (!carregando) { carregando = true; carregarOraculoWhats().finally(() => { carregando = false; }); }
    return '<div class="loading">Carregando…</div>';
  }
  if (!w.config) return `<section class="panel"><p class="erro">${esc(w.erro || 'Não foi possível carregar.')}</p><button class="btn" data-act="waatualizar">Tentar de novo</button></section>`;
  const comModelo = AVISOS_ORACULO.filter(([k]) => w.config.oraculo[k].modelo);
  return `<section class="panel oc-adm oc-wa">
    <h2>Avisos no WhatsApp</h2>
    <p class="muted oc-wa-p">O cliente recebe sozinho, no número que informou na consulta.</p>
    <div class="card adm root">
      ${grupoWa('Conta')}
      ${conta(w)}
      <form id="f-oraculo-wa" class="cfg-form wa-form" autocomplete="off" data-rascunho data-id="oraculowa">
        ${grupoWa('Avisos das consultas', 'Variáveis, nesta ordem: {{1}} primeiro nome, {{2}} dia, {{3}} hora, {{4}} a distância ou presencial (com o endereço).')}
        ${AVISOS_ORACULO.map((a) => aviso(a, w)).join('')}
        <button class="btn primary" type="submit">Salvar avisos</button>
      </form>
      ${grupoWa('Conferir')}
      ${caixaWa('oteste', '🧪', 'Enviar teste', '', null, `
        <label class="field">O que mandar<select id="ow-aviso">${comModelo.map(([k, r]) => `<option value="${k}">${r}</option>`).join('')}<option value="">Só testar a conta (hello_world)</option></select></label>
        <div class="row"><input id="ow-tel" type="tel" inputmode="tel" placeholder="Celular com DDD" class="grow" aria-label="Celular para o teste"><button class="btn" type="button" data-act="owteste">Enviar teste</button></div>
        <p class="muted oc-wa-p">Funciona mesmo com os avisos desligados. ${comModelo.length ? 'O aviso vai com dados de exemplo, no modelo salvo.' : 'Para testar um aviso, salve antes o nome do modelo dele.'}</p>`, true)}
      ${caixaWa('omsgs', '📨', 'Últimas mensagens', resumoWa(w.painel), w.painel?.contagem?.falhou ? false : null, painelWhatsapp(w.painel))}
    </div>
  </section>`;
}

export async function enviar(form) {
  const el = form.elements;
  const oraculo = { dias: Number(el.dias.value) };
  for (const [k] of AVISOS_ORACULO) {
    oraculo[k] = { ativo: el[`${k}-ativo`].checked, modelo: el[`${k}-modelo`].value.trim(), idioma: el[`${k}-idioma`].value.trim(), variaveis: Number(el[`${k}-variaveis`].value) };
  }
  if (await acaoOraculoWhats('oraculo', { oraculo })) toast('Avisos do Oráculo salvos.');
}

export const cliques = {
  wacaixa: cliquesWhatsapp.wacaixa,
  wasituacao: cliquesWhatsapp.wasituacao,
  watipo: cliquesWhatsapp.watipo,
  wacopiar: cliquesWhatsapp.wacopiar,
  owconta() { abertosRoot.add('whatsapp'); document.querySelector('#tabs [data-tab="usuarios"]')?.click(); },
  async owteste() {
    const telefone = document.getElementById('ow-tel')?.value || '';
    if (telefone.replace(/\D/g, '').length < 10) { toast('Digite o celular com DDD.'); return; }
    const aviso = document.getElementById('ow-aviso').value;
    const r = await (aviso ? acaoOraculoWhats('oraculoTeste', { telefone, aviso }) : acaoOraculoWhats('teste', { telefone }));
    if (r?.teste) toast(r.teste.ok ? 'Mensagem de teste enviada.' : 'A mensagem não saiu: ' + (r.teste.erro || 'sem detalhe'));
  },
  async wareenviar() {
    const r = await acaoOraculoWhats('reenviar');
    if (r) toast(r.reenviadas ? `${r.reenviadas} reenviada(s).` : 'Nenhuma saiu desta vez. Veja o erro de cada uma.');
  },
  waatualizar() { estado.oraculoWhats = null; avisar(); },
};
export const mudancas = {};
