// Financeiro → 👥 Convite para o grupo (só o admin root): quem pagou por um link de pagamento do ASAAS
// (mais rápido) ou um valor (ex.: a turma de desenvolvimento) recebe o
// link do grupo do WhatsApp. A busca é a mesma do Buscar por valor (no servidor), só com as pagas, sem depender de cadastro
// no app: o celular é o do cadastro ou o do cliente no ASAAS. Cada botão abre o WhatsApp deste aparelho com a mensagem
// pronta (quem envia é o número que está nele) e marca a cobrança como enviada; o quadradinho marca ou desmarca à mão.
// O link de pagamento ou o valor, o período, o link, a mensagem e os enviados ficam no banco (estado.asaas.grupo): valem em qualquer aparelho.
// A lista busca sozinha quando o bloco abre (cada busca é uma ida ao ASAAS: com ele fechado, entrar no Financeiro não busca);
// a última, guardada no servidor, aparece na hora enquanto a nova chega (sozinha, só busca se ela tem mais de 10 min ou alguém pagou). Cada busca relê só os últimos dias; "Buscar tudo de novo", o período inteiro.
// Na busca por link, o aparelho pode pedir aviso: quem pagar pelo link gera uma notificação (webhook do ASAAS).
import { estado, ehRootReal, acaoAsaas, buscarConvite, marcarConvite, avisar } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { NOME_CONTA } from '/shared/formato.js';
import { ICONE_WHATS } from './giraComum.js';

const R = (v) => reais(centavos(v));
const MENSAGEM = 'Olá, {nome}! Recebemos o seu pagamento e a sua vaga na próxima turma de desenvolvimento está confirmada. Entre no grupo do WhatsApp por este link: {link}';
// por: aba do formulário ('link' ou 'valor'; null = a da busca salva).
// velho: o resultado é de antes de entrar na aba (busca de novo por trás).
const ui = { por: null, aberto: false, editar: false, faltam: true, enviados: false, buscando: false, resultado: null, velho: false, conferido: false };
export function limpar() { Object.assign(ui, { por: null, aberto: false, editar: false, faltam: true, enviados: false, velho: true }); }
// Tocar na notificação abre o bloco; pagamento novo com o app aberto busca de novo.
export function abrirConvite() { ui.aberto = true; ui.editar = false; ui.velho = true; }
export function pagamentoNovo() { ui.velho = true; avisar(); }

const chaveDe = (r) => `${r.conta}:${r.id}`;
const digitos = (t) => String(t || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const dBR = (d) => d.split('-').reverse().join('/');
const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function mensagem(G, r) {
  const primeiro = String(r.nome || '').trim().split(/\s+/)[0];
  const nome = r.nome === 'Sem nome no ASAAS' ? '' : primeiro.charAt(0).toLocaleUpperCase('pt-BR') + primeiro.slice(1).toLocaleLowerCase('pt-BR');
  const base = G.mensagem.includes('{link}') ? G.mensagem : G.mensagem + ' {link}';
  return (nome ? base : base.replace(/,?\s*\{nome\}/, '')).replaceAll('{nome}', () => nome).replaceAll('{link}', () => G.link);
}

// Só as pagas e, na busca por valor com a descrição preenchida, só as que a contêm.
function pagas(G) {
  const d = G.pagamento ? '' : semAcento(G.descricao);
  return (ui.resultado?.resultados || []).filter((r) => r.id && r.tom === 'pago' && (!d || semAcento(r.descricao).includes(d)));
}

const dia = (n) => new Date(Date.parse(hoje() + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const campoMensagem = (G) => `<label class="field">Mensagem pronta<textarea id="gw-msg" class="gw-msg" name="mensagem" maxlength="1000" required>${esc(G.mensagem || MENSAGEM)}</textarea></label>
    <p class="muted as-dica">{nome} vira o primeiro nome da pessoa e {link}, o link do grupo.</p>`;

const porLink = (G) => (ui.por ? ui.por === 'link' : !!G.pagamento || !G.valor);
function formulario(G) {
  const link = porLink(G);
  const por = (k, t) => `<button type="button" class="chip${link === (k === 'link') ? ' on' : ''}" data-act="gwpor" data-k="${k}" aria-pressed="${link === (k === 'link')}">${t}</button>`;
  return `<form class="as-busca" id="gw-form" data-rascunho data-form="grupowhats" autocomplete="off">
    <div class="as-tipos" role="group" aria-label="Buscar por"><span class="muted as-per-r">Buscar por:</span>${por('link', 'Link de pagamento')}${por('valor', 'Valor')}</div>
    ${link ? `<label class="field">Link de pagamento do ASAAS<input type="text" name="pagamento" inputmode="url" maxlength="300" required value="${esc(G.pagamento || '')}" placeholder="https://www.asaas.com/c/…"></label>
    <label class="field">Pagamentos feitos pelo link desde<input type="date" name="de" required value="${esc(G.de || dia(-60))}"></label>`
    : `<label class="field">Valor pago<input type="text" name="valor" inputmode="decimal" maxlength="20" required value="${esc(G.valor || '')}" placeholder="Ex.: 97"></label>
    <div class="as-datas"><label class="field">Vencimento de<input type="date" name="de" required value="${esc(G.de || dia(-60))}"></label>
      <label class="field">Até (opcional)<input type="date" name="ate" value="${esc(G.ate || '')}"></label></div>
    <label class="field">Descrição da cobrança contém (opcional)<input type="text" name="descricao" maxlength="100" value="${esc(G.descricao || '')}" placeholder="Ex.: desenvolvimento"></label>`}
    <label class="field">Link do grupo<input type="text" name="link" inputmode="url" maxlength="200" required value="${esc(G.link || '')}" placeholder="https://chat.whatsapp.com/…"></label>
    ${G.link ? '' : campoMensagem(G)}
    <div class="cp-bts">${G.link ? '<button type="button" class="btn" data-act="gweditar">Cancelar</button>' : ''}<button class="btn primary" type="submit">Salvar e buscar</button></div>
  </form>`;
}

function linha(G, r) {
  const tel = digitos(r.telefone);
  const { env } = r;
  const ks = esc(r.chaves.join(' '));
  const wa = tel.length >= 10 ? `<a class="btn small wa-bt" data-act="gwenviar" data-k="${ks}" href="https://wa.me/55${tel}?text=${encodeURIComponent(mensagem(G, r))}" target="_blank" rel="noopener noreferrer" aria-label="Enviar o link para ${esc(r.nome)}"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> ${env ? 'Reenviar' : 'Enviar link'}</a>`
    : '<span class="badge re">sem celular</span>';
  return `<li class="gw-l${env ? ' enviado' : ''}">
    <span class="as-l1"><b>${esc(r.nome)}</b><span class="muted">${R(r.valor)}</span></span>
    <span class="as-l2 muted">${r.descricao ? esc(r.descricao) + ' · ' : ''}vencimento ${r.vencimento ? dBR(r.vencimento) : '—'} · conta ${esc(NOME_CONTA[r.conta] || r.conta)}</span>
    <span class="gw-acoes"><label class="gw-chk"><input type="checkbox" data-act="gwmarcar" data-k="${ks}" ${env ? 'checked' : ''}> ${env ? `Link enviado · ${quando(env)}` : 'Link enviado'}</label>${wa}</span></li>`;
}

// Uma linha por celular: quem pagou mais de uma cobrança recebe o link uma vez só.
function pessoas(G) {
  const mapa = new Map();
  for (const r of pagas(G)) {
    const tel = digitos(r.telefone);
    const k = tel.length >= 10 ? tel : chaveDe(r);
    if (!mapa.has(k)) mapa.set(k, { ...r, chaves: [] });
    mapa.get(k).chaves.push(chaveDe(r));
  }
  return [...mapa.values()].map((p) => ({ ...p, env: p.chaves.map((k) => G.enviados[k]).filter(Boolean).sort().pop() }));
}

function grupo(G, k, titulo, L) {
  const aberto = ui[k];
  return `<div><button type="button" class="iem-pg-t dobra" data-act="gwgrupo" data-k="${k}" aria-expanded="${aberto}">${titulo} <span>· ${L.length}</span> <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></button>
    ${!aberto ? '' : L.length ? `<ul class="as-lista">${L.map((p) => linha(G, p)).join('')}</ul>` : '<p class="muted as-dica">Ninguém.</p>'}</div>`;
}

// ---------- aviso no aparelho ----------
const CHAVE_AVISO = 'cpj-grupo-aviso';
export const avisoLigado = () => { try { return localStorage.getItem(CHAVE_AVISO) === '1'; } catch { return false; } };
const guardarAviso = (v) => { try { localStorage.setItem(CHAVE_AVISO, v ? '1' : ''); } catch { /* sem armazenamento */ } };
const base64Url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

async function alternarAviso() {
  if (!navigator.serviceWorker || !('PushManager' in globalThis)) { toast('Este aparelho não recebe avisos. No iPhone, instale o app na tela inicial.'); return; }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (avisoLigado()) {
    // A inscrição do navegador fica: o Oráculo e o amaci podem estar usando a mesma.
    if (sub && !(await acaoAsaas('grupoPush', { endpoint: sub.endpoint, remover: true }))) return;
    guardarAviso(false);
    toast('Avisos desligados neste aparelho.');
  } else {
    if ((await Notification.requestPermission()) !== 'granted') { toast('Sem permissão, o aparelho não mostra os avisos.'); return; }
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64Url(estado.asaas.grupo.push) });
    if (!(await acaoAsaas('grupoPush', { endpoint: sub.endpoint }))) return;
    guardarAviso(true);
    toast('Pronto: este aparelho avisa quando alguém pagar pelo link.');
  }
  avisar();
}
// O Oráculo pode ter cancelado a inscrição do navegador: sem ela, o botão volta a desligado; com ela, o servidor fica com a atual.
async function conferirAviso() {
  const sub = navigator.serviceWorker && await (await navigator.serviceWorker.ready).pushManager?.getSubscription().catch(() => null);
  if (sub) { await acaoAsaas('grupoPush', { endpoint: sub.endpoint }); return; }
  guardarAviso(false);
  avisar();
}
const chaveBusca = (G) => [G.pagamento, G.valor, G.de, G.ate].join('|');
function botaoAviso(G) {
  if (!G.pagamento) return '';
  if (!G.push) return '<p class="muted as-dica">Os avisos no celular não estão configurados no servidor.</p>';
  const ligado = avisoLigado();
  return `<button type="button" class="btn small" data-act="gwavisar" aria-pressed="${ligado}">${ligado ? '🔔 Avisos de pagamento ligados neste aparelho · Desligar' : '🔕 Me avisar quando alguém pagar pelo link'}</button>`;
}

export function cardGrupo() {
  const G = estado.asaas?.grupo;
  if (!G || !ehRootReal() || estado.verComo) return '';
  // Busca sozinha (fora do desenho) com o bloco aberto: ao abrir, ao voltar à aba e a cada pagamento avisado.
  // Lista de outra busca (o link mudou em outro aparelho) não aparece: busca de novo.
  const atual = ui.resultado && ui.resultado.busca === chaveBusca(G);
  if (ui.aberto && G.link && !ui.editar && !ui.buscando && (!atual || ui.velho)) setTimeout(() => buscar({ guardado: true }));
  if (avisoLigado() && !ui.conferido) { ui.conferido = true; setTimeout(conferirAviso); }
  const L = G.link && atual ? pessoas(G) : null;
  const faltam = L && L.filter((p) => !p.env).length;
  const cab = `<button class="grp-h dobra" data-act="gwdobrar" aria-expanded="${ui.aberto}"><h2><span aria-hidden="true">👥</span> Convite para o grupo</h2>
    <span class="count">${L ? `${faltam} ${faltam === 1 ? 'não enviado' : 'não enviados'} ` : ''}<span class="seta" aria-hidden="true">${ui.aberto ? '▾' : '▸'}</span></span></button>`;
  if (!ui.aberto) return `<div class="card adm adm-root">${cab}</div>`;
  if (!G.link || ui.editar) return `<div class="card adm adm-root">${cab}${formulario(G)}</div>`;
  return `<div class="card adm adm-root">${cab}
    <form class="as-busca" id="gw-form" data-rascunho data-form="grupowhats" autocomplete="off">${campoMensagem(G)}<button class="btn small" type="submit">Salvar mensagem</button></form>
    <p class="muted as-dica">${G.pagamento ? `Quem pagou pelo link <b>${esc(G.pagamento.replace(/^https:\/\/(www\.)?/, ''))}</b> desde ${dBR(G.de)}` : `Quem pagou <b>R$ ${esc(G.valor)}</b>, com vencimento desde ${dBR(G.de)}${G.ate ? ` até ${dBR(G.ate)}` : ''}${G.descricao ? ` e “${esc(G.descricao)}” na descrição` : ''}`}. O envio sai do WhatsApp aberto neste aparelho.</p>
    <div class="cp-bts"><button class="btn" data-act="gweditar">Editar</button><button class="btn primary" data-act="gwbuscar" ${ui.buscando ? 'disabled' : ''}>${ui.buscando ? 'Buscando…' : '↻ Atualizar'}</button></div>
    ${atual && ui.resultado.em ? `<p class="muted as-dica gw-copia">Lista de ${quando(ui.resultado.em)}. Atualizar relê os últimos 15 dias. <button type="button" class="btn small" data-act="gwtudo" ${ui.buscando ? 'disabled' : ''}>Buscar tudo de novo</button></p>` : ''}
    ${botaoAviso(G)}
    ${!atual ? '<p class="muted as-dica">Buscando quem pagou…</p>' : ''}
    ${L ? `${ui.resultado.avisos.map((a) => `<p class="muted as-dica"><span aria-hidden="true">⚠️</span> ${esc(a)}</p>`).join('')}
      ${grupo(G, 'faltam', 'Não enviados', L.filter((p) => !p.env))}${grupo(G, 'enviados', 'Enviados', L.filter((p) => p.env))}` : ''}</div>`;
}

// Primeiro a lista guardada no servidor (na hora); depois a relida no ASAAS (só os últimos dias, ou tudo se pedido).
async function buscar({ tudo = false, guardado = false } = {}) {
  const G = estado.asaas?.grupo;
  if (!G?.link || ui.buscando) return;
  ui.buscando = true;
  ui.velho = false;
  const busca = chaveBusca(G);
  avisar();
  try {
    if (!tudo && ui.resultado?.busca !== busca) {
      const c = await buscarConvite({ copia: true });
      if (c.em && c.busca === busca) { ui.resultado = c; avisar(); }
    }
    ui.resultado = { ...(await buscarConvite({ tudo, guardado })), busca };
  } catch (e) {
    // Fica a lista que já estava, com o erro: sem resultado, o desenho buscaria de novo sem parar.
    const antes = ui.resultado?.busca === busca ? ui.resultado : { resultados: [], busca };
    ui.resultado = { ...antes, avisos: ['Não deu para buscar agora: ' + e.message] };
    toast(e.message);
  }
  ui.buscando = false;
  avisar();
}

export async function enviar(form) {
  // Dois formulários: a busca (Editar) e só a mensagem; o campo que não está nele fica como está salvo.
  const G = estado.asaas?.grupo || {};
  const v = (n) => (form.elements[n] ? form.elements[n].value.trim() : G[n] || '');
  const soMensagem = !form.elements.link;
  // Na busca por valor, o link de pagamento sai (com ele, o servidor buscaria pelo link).
  const pagamento = form.elements.valor ? '' : v('pagamento');
  const dados = { pagamento, valor: v('valor'), de: v('de'), ate: v('ate'), descricao: v('descricao'), link: v('link'), mensagem: v('mensagem') };
  const bt = form.querySelector('[type=submit]');
  bt.disabled = true;
  // Confere antes de chamar o servidor: o erro dele redesenha a tela e apaga o que foi digitado.
  if (!/^https:\/\/chat\.whatsapp\.com\/\S+$/.test(dados.link)) { toast('Cole o link de convite do grupo (https://chat.whatsapp.com/…).'); bt.disabled = false; return; }
  if (pagamento && !/^https:\/\/\S*\/c\/[\w-]+/.test(pagamento)) { toast('Cole o link de pagamento do ASAAS (o endereço tem /c/<código>).'); bt.disabled = false; return; }
  // Na busca por link, só a data inicial conta: a final que sobrou da busca por valor sai.
  if (pagamento) dados.ate = '';
  if (dados.ate && dados.de > dados.ate) { toast('A data inicial é depois da final.'); bt.disabled = false; return; }
  const ok = await acaoAsaas('grupo', dados);
  bt.disabled = false;
  if (!ok) return;
  if (soMensagem) { toast('Mensagem salva.'); return; }
  ui.editar = false;
  ui.por = null;
  ui.resultado = null;
  await buscar();
}

// Marcar grava uma cobrança da pessoa; desmarcar tira todas as marcadas dela.
function marcar(ks, enviado) {
  const todas = ks.split(' ');
  if (enviado) { marcarConvite(todas[0], true); return; }
  todas.filter((k) => estado.asaas?.grupo?.enviados[k]).forEach((k) => marcarConvite(k, false));
}

export const cliques = {
  gwdobrar() { ui.aberto = !ui.aberto; avisar(); },
  gwavisar() { alternarAviso(); },
  gweditar() { ui.editar = !ui.editar; ui.por = null; avisar(); },
  gwpor(el) { ui.por = el.dataset.k; avisar(); },
  gwbuscar() { buscar(); },
  gwtudo() { buscar({ tudo: true }); },
  gwgrupo(el) { ui[el.dataset.k] = !ui[el.dataset.k]; avisar(); },
  // O link abre o WhatsApp; a marca é gravada por trás (redesenhar agora tiraria o link no meio do toque).
  gwenviar(el, e) {
    const msg = el.closest('.card').querySelector('.gw-msg');
    if (msg && msg.value.trim() !== msg.defaultValue.trim()) { e.preventDefault(); toast('Salve a mensagem antes de enviar.'); return; }
    marcar(el.dataset.k, true);
  },
};
export const mudancas = { gwmarcar(t) { marcar(t.dataset.k, t.checked); } };
