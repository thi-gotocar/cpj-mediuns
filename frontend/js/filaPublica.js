// Página pública /fila (sem login, sem o app): pegar a senha pelo QR e acompanhar a fila.
// O celular guarda um token próprio (vai no cabeçalho X-Fila-Token) e o servidor só o hash: é por ele que a pessoa
// vê a própria senha ao reabrir a página. Quem já está logado no app neste navegador vai com o login também.
// Pegar senha pede a prova de que o celular está no terreiro, conforme o modo da gira (fila.modo): a localização ou o
// código do QR do dia (?c=…, que vem no QR da TV e do cartaz abertos pelo painel), com o telefone obrigatório.
// A página consulta a fila de tempos em tempos e, quando a senha é chamada, toca um aviso e vibra.
// A consulta de rotina é o resumo igual para todos (?lista=filaResumo, que a Vercel guarda por 3 s e entrega sem chamar
// a função); quantos estão na frente sai da lista dos números aguardando. A própria senha (?lista=fila, com o token) só
// é pedida ao abrir, quando o número sai da espera (foi chamada ou marcada), enquanto ela não está aguardando e, por
// garantia, a cada PESSOAL_A_CADA consultas.
// /fila?tv: a tela de TV do salão (a senha chamada com o nome da pessoa, as anteriores e o QR). Quem já foi para o
// atendimento (OK no painel) sai da TV. /fila?cartaz: o cartaz com o QR
// para imprimir. Abertos pelo painel, levam a chave do dia (&k=…), com que leem o código do QR do dia.

import { TIPOS_FILA, tipoFila, rotuloSenha } from '/shared/fila.js';
import { qrSvg } from '/shared/qr.js';
import { config, definirConfig, logoCasa } from '/shared/config.js';
import { hojeBR as hoje, horaBR as relogio, diaMesBR } from '/shared/formato.js';
import { lembrarCasa, aplicarCasa } from './casa.js';

const el = document.getElementById('fp-conteudo');
const params = new URLSearchParams(location.search);
const MODO = params.has('tv') ? 'tv' : params.has('cartaz') ? 'cartaz' : 'senha';
document.body.classList.add('modo-' + MODO);
const ATUALIZAR_MS = MODO === 'tv' ? 5000 : 8000;
// Com senha aguardando, consulta menos quando a vez está longe: mais de 20 na frente, a cada 30 s; de 5 a 20, a cada 15 s;
// perto (menos de 5) ou fora da espera (chamada, ausente), no ritmo normal, para o aviso chegar na hora.
// Fila fechada e sem ninguém, fora do horário da gira (20h às 22h30, com meia hora de folga antes): quase nada a mostrar,
// então a TV consulta a cada 30 min e o celular a cada 10 min (menos que isso não deixa o banco dormir). Às 19h30 volta ao ritmo normal. Fila aberta ou com senha
// aguardando ou chamada fica sempre no ritmo normal, em qualquer horário.
const HORARIO_FILA = ['19:30', '22:30'];
const filaParada = () => !!fila && !fila.aberta && !fila.minha && !fila.chamadas?.length
  && !Object.values(fila.aguardando || {}).some((n) => n > 0);
function intervalo() {
  if (filaParada()) {
    const [inicio, fim] = HORARIO_FILA.map((h) => Date.parse(`${hoje()}T${h}:00-03:00`) - Date.now());
    const lento = MODO === 'tv' ? 30 * 60000 : 10 * 60000;
    if (inicio > 0) return Math.min(lento, inicio + 1000);
    if (fim < 0) return lento;
  }
  const m = MODO === 'senha' ? fila?.minha : null;
  if (m?.status !== 'aguardando' || m.aFrente == null) return ATUALIZAR_MS;
  return m.aFrente > 20 ? 30000 : m.aFrente >= 5 ? 15000 : ATUALIZAR_MS;
}
const PESSOAL_A_CADA = 8;
const ENDERECO = location.origin + '/fila';
const CHAVE_TOKEN = 'sortmediuns:fila';
const CHAVE_LOGIN = 'sortmediuns:token';

const ler = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
function tokenFila() {
  let t = ler(CHAVE_TOKEN);
  if (!t) {
    t = crypto.randomUUID();
    try { localStorage.setItem(CHAVE_TOKEN, t); } catch { /* sem armazenamento: vale enquanto a página estiver aberta */ }
  }
  return t;
}
const TOKEN = tokenFila();
const login = () => { const t = ler(CHAVE_LOGIN); return t && !t.startsWith('demo:') ? t : null; };
// QR do dia: o código (?c=) vale só na gira de hoje. Fica guardado no aparelho com a data, para a página reaberta no
// mesmo dia continuar valendo, e sai do endereço (não vai junto se a pessoa compartilhar o link).
const CHAVE_QR = 'sortmediuns:filaQr';
// Nome e telefone da última senha pega sem login: o cartão mostra o telefone e o Criar cadastro do app já vem preenchido.
const CHAVE_DADOS = 'sortmediuns:filaDados';
function lerCodigo() {
  const c = MODO === 'senha' ? params.get('c') : null;
  if (c) {
    try {
      localStorage.setItem(CHAVE_QR, JSON.stringify({ data: hoje(), c }));
      params.delete('c');
      history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : ''));
    } catch { /* sem armazenamento: o código fica no endereço */ }
    return c;
  }
  try { const x = JSON.parse(ler(CHAVE_QR) || 'null'); return x?.data === hoje() ? x.c : null; } catch { return null; }
}
const CODIGO = lerCodigo();
const CHAVE_TV = MODO === 'senha' ? null : params.get('k');
function dadosGuardados() { try { return JSON.parse(ler(CHAVE_DADOS) || 'null'); } catch { return null; } }
function guardarDados(nome, telefone) {
  if (!nome && !telefone) return;
  try { localStorage.setItem(CHAVE_DADOS, JSON.stringify({ data: hoje(), nome, telefone })); } catch { /* sem armazenamento */ }
}
// Como esta página prova que está no terreiro: o código do QR (modo qr, ou os dois com o código) ou a localização.
const usaQr = () => fila?.modo === 'qr' || (fila?.modo === 'ambos' && !!CODIGO);
const faltaQr = () => fila?.modo === 'qr' && !CODIGO;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let fila = null;          // o que a tela mostra: resposta de ?lista=fila, ou o resumo com a própria senha calculada
let pessoal = null;       // última resposta com a própria senha (?lista=fila ou de pegar/desistir)
let rodadas = 0;          // consultas desde a última da própria senha
let erro = '';            // erro do último pedido de senha (ou de desistir)
let erroCarga = '';       // a fila não carregou (sem internet, servidor fora)
let enviando = false;
let confirmarDesistir = false;
let rascunho = { tipo: '', nome: '', telefone: '' };
// A consulta segue a gira em aberto: sem gira hoje, ou com ela encerrada, não há fila e não consulta mais até o dia virar
// (a TV fica ligada de um dia para o outro).
const semFila = () => fila?.existe === false || !!fila?.encerrada;
const ateAmanha = () => Date.parse(hoje() + 'T00:00:00-03:00') + 24 * 3600000 - Date.now() + 5000;
let mexeu = false;         // a pessoa já mexeu no nome ou no telefone (o cadastro não sobrescreve mais)
// Logado: a senha é para a própria pessoa (nome do cadastro) ou para outra (consulente sem celular); ?para=outra já abre assim.
let para = params.get('para') === 'outra' ? 'outra' : 'mim';
const paraOutra = () => !!fila?.eu?.corrente && para === 'outra';   // só a corrente pega para outra pessoa
let jaAvisou = '';        // id + hora da chamada já avisada (não repete o som a cada consulta)
let timer = null;
let tvVistas = null;      // senhas chamadas que a TV já mostrou (chave → hora da chamada); null = ainda não carregou (não toca na abertura)
const tvDestaque = new Map();   // chave → { tipo: 'nova' | 'rechamada', ate, piscou }: as linhas que acendem ou piscam (uma vez)

// lista 'filaResumo': sem token nem login, para a Vercel poder entregar a mesma resposta a todos.
async function api(metodo, corpo, lista = 'fila') {
  const t = login();
  const resumo = lista === 'filaResumo';
  let r;
  try {
    r = await fetch(`/api/giras/${hoje()}${metodo === 'GET' ? '?lista=' + lista : ''}`, {
      method: metodo,
      headers: resumo ? {} : { 'X-Fila-Token': TOKEN, ...(t ? { Authorization: 'Bearer ' + t } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new Error('Sem conexão. Confira a internet e tente de novo.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || 'Não deu certo. Tente de novo.');
  return j;
}

// ---------- aviso de chamada: som (precisa de um toque antes, regra dos navegadores), vibração e título ----------
let audio = null;
function liberarSom() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch { audio = null; }
}
const somLiberado = () => audio?.state === 'running';
function tocar() {
  if (!somLiberado()) return;
  const t0 = audio.currentTime;
  [0, 0.45, 0.9].forEach((d) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t0 + d);
    g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.35);
    o.connect(g).connect(audio.destination);
    o.start(t0 + d);
    o.stop(t0 + d + 0.4);
  });
}
function avisarChamada(m) {
  const chave = m.id + (m.chamadaEm || '');
  if (jaAvisou === chave) return;
  jaAvisou = chave;
  tocar();
  try { navigator.vibrate?.([400, 200, 400, 200, 400]); } catch { /* sem vibração */ }
}

// Tela acesa enquanto a pessoa espera (onde o navegador deixa).
let trava = null;
async function manterTelaLigada(ligar) {
  try {
    if (ligar && !trava && document.visibilityState === 'visible' && navigator.wakeLock) {
      trava = await navigator.wakeLock.request('screen');
      trava.addEventListener('release', () => { trava = null; });
    } else if (!ligar && trava) { await trava.release(); trava = null; }
  } catch { trava = null; }
}

// ---------- telas ----------
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function chamadasAgora() {
  const L = fila?.chamadas || [];
  if (!L.length) return '';
  return `<section class="fp-sec"><h2>Chamadas agora</h2><p class="fp-chamadas">${L.map((c, i) => `<span class="fp-ch ${c.tipo}${i === 0 ? ' ult' : ''}">${esc(rotuloSenha(c.tipo, c.numero))}</span>`).join('')}</p></section>`;
}

function minhaSenha(m) {
  const chamada = m.status === 'chamada';
  // paraOutra: peguei para alguém; porOutro: alguém da corrente pegou para mim (pelo telefone do meu cadastro).
  const outra = m.quem === 'paraOutra';
  let canhoto;
  if (m.status === 'aguardando') canhoto = m.aFrente ? `<span>${outra ? 'Na frente' : 'Na sua frente'}</span><b>${plural(m.aFrente, 'pessoa', 'pessoas')}</b>` : `<b>${outra ? 'É a próxima' : 'Você é a próxima'}</b>`;
  else if (chamada) canhoto = `<b>${outra ? 'A senha foi chamada' : 'Sua senha foi chamada'}</b>`;
  else if (m.status === 'atendida') canhoto = '<b>Você já foi para o atendimento</b>';
  else canhoto = '<b>Chamada quando você não estava</b>';
  const aviso = chamada ? `<p class="fp-chamou">${outra ? `A senha de ${esc(m.nome)} foi chamada. Avise a pessoa.` : 'Sua senha foi chamada. Pode ir.'}</p>`
    : m.status === 'ausente' ? '<p class="fp-alerta">Procure quem está cuidando da fila para voltar ao seu lugar.</p>' : '';
  const som = m.status === 'aguardando' && !somLiberado()
    ? '<button type="button" class="fp-bt fp-som" data-act="som">🔔 Ligar o aviso sonoro</button>' : '';
  const desistir = m.status === 'chamada' || m.status === 'atendida' ? '' : confirmarDesistir
    ? `<div class="fp-conf"><span>Desistir da senha ${esc(rotuloSenha(m.tipo, m.numero))}? Ela sai da fila.</span>
        <div class="fp-linha"><button type="button" class="fp-bt fp-perigo" data-act="desistir">Desistir</button><button type="button" class="fp-bt" data-act="manter">Manter a senha</button></div></div>`
    : '<button type="button" class="fp-link" data-act="perguntar">Desistir da senha</button>';
  return `${aviso}
    <div class="fila-cartao ${m.tipo}${chamada ? ' chamada' : ''}"><div class="fila-cartao-c">
      <div class="fila-cartao-topo"><span class="fila-cartao-tipo">${esc(tipoFila(m.tipo)?.nome || '')}</span><span>${outra ? 'senha para outra pessoa' : m.quem === 'porOutro' ? 'pegaram para você' : 'sua senha'}</span></div>
      <b class="fila-cartao-n">${esc(rotuloSenha(m.tipo, m.numero))}</b>
      <span class="fila-cartao-q">${esc(m.nome)}</span></div>
      <div class="fila-canhoto">${canhoto}</div></div>
    ${telefoneDoCartao(m)}
    ${som}
    ${m.status === 'aguardando' ? `<p class="fp-muted">${outra ? `Deixe esta página aberta: ela avisa quando a senha de ${esc(m.nome)} for chamada. Mostre o número para a pessoa.` : 'Deixe esta página aberta. Ela avisa quando a sua senha for chamada.'}</p>` : ''}
    ${chamadasAgora()}
    ${desistir}`;
}

// O telefone que a pessoa pôs ao pegar a senha (fica só no aparelho; o servidor não devolve o telefone).
function telefoneDoCartao(m) {
  const d = dadosGuardados();
  return m.quem || !d?.telefone || d.nome !== m.nome || d.data !== hoje() ? '' : `<p class="fp-muted fp-tel">Telefone: ${esc(d.telefone)}</p>`;
}

function formulario() {
  const qr = usaQr();
  const telObrigatorio = paraOutra() || qr;
  const lotado = !!fila.atendimentoLotado;
  const restam = fila.limite != null ? Math.max(0, fila.limite - (fila.emitidas?.atendimento || 0)) : null;
  const sub = { preferencial: 'Para quem tem direito a atendimento preferencial', atendimento: lotado ? 'As senhas acabaram por hoje' : restam != null ? `${plural(restam, 'senha restante', 'senhas restantes')}` : '', passe: '' };
  const tipo = rascunho.tipo && !(rascunho.tipo === 'atendimento' && lotado) ? rascunho.tipo : '';
  return `${lotado ? '<p class="fp-alerta">As senhas de atendimento acabaram. Ainda dá para pegar senha de passe.</p>' : ''}
    <form id="fp-form" class="fp-form" autocomplete="on">
      ${fila?.eu?.corrente ? `<fieldset class="fp-para"><legend>Para quem é a senha?</legend><div class="fp-para-l">
        <button type="button" data-act="para" data-v="mim" aria-pressed="${para === 'mim'}"><span aria-hidden="true">🙋</span> Para mim</button>
        <button type="button" data-act="para" data-v="outra" aria-pressed="${para === 'outra'}"><span aria-hidden="true">👤</span> Para outra pessoa</button></div>
        ${para === 'outra' ? '<p class="fp-para-dica">Para quem não tem celular ou não conseguiu. A senha fica <b>neste celular</b>: deixe a página aberta, ela avisa quando chamar. Com o telefone da pessoa, ela também vê a senha quando entrar no app com esse número no cadastro. Uma senha aguardando por vez.</p>' : ''}</fieldset>` : ''}
      <fieldset class="fp-tipos"><legend>Que senha você quer?</legend>
        ${TIPOS_FILA.map((t) => {
          const off = t.k === 'atendimento' && lotado;
          return `<label class="fp-tipo ${t.k}${off ? ' off' : ''}"><input type="radio" name="tipo" value="${t.k}" ${tipo === t.k ? 'checked' : ''} ${off ? 'disabled' : ''} required>
            <span><b>${t.nome}</b>${sub[t.k] ? `<small>${esc(sub[t.k])}</small>` : ''}</span></label>`;
        }).join('')}
      </fieldset>
      <label class="fp-campo">${paraOutra() ? 'Nome de quem vai ser atendido' : 'Seu nome'}<input type="text" name="nome" maxlength="80" autocomplete="${paraOutra() ? 'off' : 'name'}" required value="${esc(rascunho.nome)}"></label>
      <label class="fp-campo"><span>${paraOutra() ? 'Telefone da pessoa, com DDD' : qr ? 'Seu telefone, com DDD' : 'Telefone <small>(opcional)</small>'}</span><input type="tel" name="telefone" maxlength="20" inputmode="tel" autocomplete="${paraOutra() ? 'off' : 'tel'}"${telObrigatorio ? ' required minlength="10"' : ''} value="${esc(rascunho.telefone)}"></label>
      ${fila.eu && !paraOutra() ? '<p class="fp-muted">Nome e telefone vêm do seu cadastro.</p>' : ''}
      ${erro ? `<p class="fp-erro">${esc(erro)}</p>` : ''}
      <button class="fp-bt fp-principal" type="submit" ${enviando ? 'disabled' : ''}>${enviando ? (qr ? 'Pegando a senha…' : 'Conferindo a localização…') : paraOutra() ? 'Pegar senha para esta pessoa' : 'Pegar senha'}</button>
      <p class="fp-muted">${qr ? 'Com o seu telefone, a senha aparece também no app quando você entrar com ele no cadastro. Uma senha aguardando por telefone.'
        : 'A página pede a sua localização para conferir que você está no terreiro. Se não der, peça a senha para quem está cuidando da fila.'}</p>
    </form>
    ${chamadasAgora()}`;
}

// ---------- tela de TV ----------
// O código do QR do dia, lido com a chave do painel (TV e cartaz). A TV relê a cada minuto: Gerar QR novo chega sozinho.
let qrDia = null;        // { modo, codigo }
let qrLidoEm = 0;
async function lerQrDia() {
  if (!CHAVE_TV) return;
  try {
    const r = await fetch(`/api/giras/${hoje()}?lista=filaQr&k=${encodeURIComponent(CHAVE_TV)}`);
    qrDia = r.ok ? await r.json() : null;
    qrLidoEm = Date.now();
  } catch { /* sem rede: fica o último lido */ }
}
const enderecoQr = () => (qrDia?.codigo ? `${ENDERECO}?c=${encodeURIComponent(qrDia.codigo)}` : ENDERECO);
// No modo QR, o QR sem o código não serve: a TV e o cartaz precisam ter sido abertos pelo painel.
const qrSemCodigo = (modo) => modo === 'qr' && !qrDia?.codigo;

function blocoQr() {
  if (!fila?.aberta) return `<aside class="tv-qr fechada"><h2>Pegue a sua senha</h2><p>A fila abre em breve.</p></aside>`;
  if (fila.manual) return `<aside class="tv-qr fechada"><h2>Senhas no balcão</h2><p>Peça a sua a quem está cuidando da fila.</p></aside>`;
  if (qrSemCodigo(fila.modo)) return `<aside class="tv-qr fechada"><h2>Pegue a sua senha</h2><p>Para mostrar o QR de hoje, abra esta tela pelo botão Tela de TV do painel da fila.</p></aside>`;
  return `<aside class="tv-qr"><div class="tv-qr-img">${qrSvg(enderecoQr(), { titulo: 'QR para pegar a senha' })}</div>
    <h2>Pegue a sua senha</h2><p>Aponte a câmera do celular para o código.</p></aside>`;
}
// TV: as senhas chamadas (as que ainda não tiveram o OK no painel) numa lista, na ordem da senha — preferencial,
// atendimento e passe, cada tipo pelo número —, com o número e o nome. Senha chamada pela primeira vez acende e toca;
// "Chamar de novo" no painel (a hora da chamada muda) faz a linha piscar em vermelho e toca de novo.
const DESTAQUE_MS = 12000;
const ordemTipo = (k) => TIPOS_FILA.findIndex((t) => t.k === k);
function marcarDestaques(L) {
  const agora = Date.now();
  const atual = new Map(L.map((c) => [c.tipo + c.numero, c.chamadaEm || '']));
  let tocou = false;
  if (tvVistas) {
    for (const [k, quando] of atual) {
      if (!tvVistas.has(k)) { tvDestaque.set(k, { tipo: 'nova', ate: agora + DESTAQUE_MS, piscou: false }); tocou = true; }
      else if (tvVistas.get(k) !== quando) { tvDestaque.set(k, { tipo: 'rechamada', ate: agora + DESTAQUE_MS, piscou: false }); tocou = true; }
    }
  }
  tvVistas = atual;
  for (const [k, d] of tvDestaque) if (d.ate < agora || !atual.has(k)) tvDestaque.delete(k);
  if (tocou) tocar();
}
function desenharTv() {
  const L = [...(fila?.chamadas || [])].sort((a, b) => ordemTipo(a.tipo) - ordemTipo(b.tipo) || a.numero - b.numero);
  if (fila) marcarDestaques(L);
  let centro;
  if (!fila) centro = `<p class="tv-msg">${erroCarga ? esc(erroCarga) : 'Carregando…'}</p>`;
  else if (!fila.existe) centro = '<p class="tv-msg">Hoje não tem gira.</p>';
  else if (fila.encerrada) centro = '<p class="tv-msg">A gira de hoje foi encerrada.</p>';
  else if (!L.length) centro = '<p class="tv-msg">Nenhuma senha chamada ainda.</p>';
  else {
    centro = `<div class="tv-chamadas"><h2 class="tv-chamadas-t">Chamadas para a fila!</h2>
      <ol class="tv-lista">${L.map((c) => {
        const d = tvDestaque.get(c.tipo + c.numero);
        // Pisca uma vez só: a classe vai no primeiro desenho; nos seguintes (a TV redesenha a cada 5 s), fica parada.
        const pisca = d && !d.piscou ? ' pisca' : '';
        if (d) d.piscou = true;
        return `<li class="tv-l ${c.tipo}${d ? ' ' + d.tipo : ''}${pisca}"><b class="tv-l-n">${esc(rotuloSenha(c.tipo, c.numero))}</b>
          <span class="tv-l-nome">${esc(c.nome || tipoFila(c.tipo)?.nome || '')}</span>${d?.tipo === 'rechamada' ? '<span class="tv-l-de-novo">chamando de novo</span>' : ''}</li>`;
      }).join('')}</ol></div>`;
  }
  const espera = fila?.existe && !fila.encerrada ? `<p class="tv-espera">Aguardando ${TIPOS_FILA.map((t) => `<span class="fila-c ${t.k}"><b>${fila.aguardando?.[t.k] || 0}</b> ${t.nome.toLowerCase()}</span>`).join('')}</p>` : '';
  const som = somLiberado() ? '' : '<button type="button" class="fp-bt tv-som" data-act="som">🔔 Toque aqui para ligar o som das chamadas</button>';
  el.innerHTML = `<div class="tv">
    <header class="tv-topo"><img src="${logoCasa()}" width="64" height="64" alt=""><div><span class="fp-casa">${esc(config().casa.nome)}</span><h1>Fila de senhas</h1></div><span class="tv-hora">${relogio()}</span></header>
    <section class="tv-centro">${centro}${espera}</section>
    ${fila?.existe && !fila.encerrada ? blocoQr() : ''}
    ${som}</div>`;
  manterTelaLigada(true);
}

// ---------- cartaz para imprimir ----------
// Aberto pelo painel com o QR do dia, o cartaz leva o código de hoje e diz que só vale hoje (reimprimir a cada gira).
function desenharCartaz() {
  const doDia = !!qrDia?.codigo;
  const dia = diaMesBR();
  const qr = qrSemCodigo(qrDia?.modo) ? '<p class="cartaz-dia">Hoje a senha é pelo QR do dia: abra o cartaz pelo botão do painel da fila para imprimir.</p>'
    : `<div class="cartaz-qr">${qrSvg(enderecoQr(), { titulo: 'QR para pegar a senha' })}</div>`;
  el.innerHTML = `<div class="cartaz">
    <img src="${logoCasa()}" width="96" height="96" alt="">
    <span class="cartaz-casa">${esc(config().casa.nome)}</span>
    <h1>Pegue a sua senha pelo celular</h1>
    ${qr}
    <p>Aponte a câmera do celular para o código e escolha a sua senha: preferencial, atendimento ou passe.</p>
    ${doDia ? `<p class="cartaz-dia">Este QR vale só para a gira de hoje (${dia}).</p>` : `<p class="cartaz-url">${esc(ENDERECO.replace(/^https?:\/\//, ''))}</p>`}
    <p class="cartaz-dica">Sem celular? Peça a senha para quem está cuidando da fila.</p>
    <button type="button" class="fp-bt fp-principal cartaz-bt" data-act="imprimir">Imprimir</button></div>`;
}

function desenhar() {
  if (MODO === 'tv') { desenharTv(); return; }
  let html;
  if (!fila) html = erroCarga ? `<p class="fp-erro">${esc(erroCarga)}</p><button type="button" class="fp-bt" data-act="recarregar">Tentar de novo</button>` : '<p class="fp-muted">Carregando…</p>';
  else if (fila.minha) html = minhaSenha(fila.minha);
  else if (!fila.existe) html = '<div class="fp-vazio"><h2>Hoje não tem gira</h2><p class="fp-muted">A fila de senhas abre no dia da gira.</p></div>';
  else if (fila.encerrada) html = `<div class="fp-vazio"><h2>A gira de hoje já foi encerrada</h2><p class="fp-muted">Obrigado pela visita.</p></div>`;
  else if (!fila.aberta) html = `<div class="fp-vazio"><h2>A fila ainda não abriu</h2><p class="fp-muted">Quando abrir, esta página atualiza sozinha.</p></div>${chamadasAgora()}`;
  else if (fila.manual) html = `<div class="fp-vazio"><h2>Hoje as senhas são no balcão</h2><p class="fp-muted">Peça a sua a quem está cuidando da fila. Esta página continua mostrando as senhas chamadas.</p></div>${chamadasAgora()}`;
  else if (faltaQr()) html = `<div class="fp-vazio"><h2>Leia o QR do terreiro</h2><p class="fp-muted">Hoje a senha é pelo QR que está na TV ou no cartaz do terreiro. Aponte a câmera do celular para ele. Sem celular? Peça a senha para quem está cuidando da fila.</p></div>${chamadasAgora()}`;
  else html = formulario();
  // Quem não está logado neste navegador: o atalho para criar o cadastro no app (com cadastro, o nome já vem preenchido).
  // Com a senha pega, o cadastro com o mesmo telefone mostra a senha no app; o Criar cadastro já vem com nome e telefone.
  if (fila && !login()) html += `<section class="fp-cadastro"><div><b>${fila.minha ? 'Acompanhe a sua senha pelo app' : 'Ainda não tem cadastro no app?'}</b>
      <small>${fila.minha ? 'Crie o seu cadastro com o mesmo telefone: a senha aparece no app.' : 'Com o cadastro, o seu nome e o telefone já vêm preenchidos aqui.'}</small></div>
      <a class="fp-bt" href="/?cadastro" data-act="cadastro">${fila.minha ? 'Cadastrar no app' : 'Criar cadastro'}</a></section>`;
  // Logado no app: volta para o app (sem senha ainda é "Cancelar"; com senha, a fila continua guardada).
  if (fila && login()) html += `<a class="fp-bt fp-voltar" href="/">${fila.minha ? '‹ Voltar ao app' : 'Cancelar'}</a>`;
  // Não redesenha com alguém digitando (o campo perderia o foco).
  const ativo = document.activeElement;
  if (ativo?.closest?.('#fp-form') && /^(INPUT|TEXTAREA)$/.test(ativo.tagName) && !enviando && fila && !fila.minha) return;
  el.innerHTML = html;
  const m = fila?.minha;
  document.title = m?.status === 'chamada' ? `Chamada! ${rotuloSenha(m.tipo, m.numero)}` : m ? `Senha ${rotuloSenha(m.tipo, m.numero)} | Fila de senhas` : `Fila de senhas | ${config().casa.nome}`;
  if (m?.status === 'chamada') avisarChamada(m);
  manterTelaLigada(m?.status === 'aguardando');
}

// A própria senha pelo resumo: só enquanto ela está aguardando e o número continua na espera (null = perguntar ao servidor).
// Quantos estão na frente: a mesma conta de fila_json (no atendimento, as preferenciais vêm antes).
function minhaPeloResumo(r, m) {
  const E = r.espera;
  if (!E || m?.status !== 'aguardando' || !(E[m.tipo] || []).includes(m.numero)) return null;
  const antes = (L) => (L || []).filter((n) => n < m.numero).length;
  return { ...m, aFrente: m.tipo === 'atendimento' ? (E.preferencial || []).length + antes(E.atendimento) : antes(E[m.tipo]) };
}

async function consultar() {
  if (MODO !== 'senha') {
    if (CHAVE_TV && Date.now() - qrLidoEm > 60000) await lerQrDia();
    return api('GET', null, 'filaResumo');
  }
  const m = pessoal?.minha;
  if (pessoal && rodadas < PESSOAL_A_CADA && (!m || m.status === 'aguardando')) {
    const r = await api('GET', null, 'filaResumo');
    const minha = m ? minhaPeloResumo(r, m) : null;
    if (!m || minha) { rodadas++; return { ...r, minha, eu: pessoal.eu }; }
  }
  rodadas = 0;
  return (pessoal = await api('GET'));
}

async function atualizar() {
  clearTimeout(timer);
  try {
    fila = await consultar();
    erroCarga = '';
    // Logado no app: o nome e o telefone do cadastro já vêm preenchidos (dá para trocar, se a senha for para outra pessoa).
    if (fila.eu && !mexeu && !paraOutra()) rascunho = { ...rascunho, nome: fila.eu.nome || '', telefone: fila.eu.telefone || '' };
    if (!fila.minha) confirmarDesistir = false;
  } catch (e) {
    erroCarga = e.message;
  }
  desenhar();
  // Sem gira em aberto: só na virada do dia (ou ao voltar a aparecer). Se a consulta falhou, tenta de novo em 1 min, para a TV não perder o dia.
  if (document.visibilityState === 'visible') timer = setTimeout(atualizar, semFila() ? (erroCarga ? 60000 : ateAmanha()) : intervalo());
}

const pegarLocalizacao = () => new Promise((ok, falha) => {
  if (!navigator.geolocation) { falha(new Error('Este celular não informa a localização. Peça a senha para quem está cuidando da fila.')); return; }
  navigator.geolocation.getCurrentPosition(ok, (e) => falha(new Error(e.code === 1
    ? 'Permita a localização para este site no navegador e tente de novo. Se não der, peça a senha para quem está cuidando da fila.'
    : 'Não deu para pegar a localização. Tente de novo.')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
});

el.addEventListener('input', (e) => {
  const f = e.target.form;
  if (f?.id !== 'fp-form') return;
  if (e.target.name === 'nome' || e.target.name === 'telefone') mexeu = true;
  rascunho = { tipo: f.querySelector('[name="tipo"]:checked')?.value || '', nome: f.nome.value, telefone: f.telefone.value };
});

el.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (enviando) return;
  liberarSom();   // o toque em Pegar senha libera o som do aviso
  const f = e.target;
  rascunho = { tipo: f.querySelector('[name="tipo"]:checked')?.value || '', nome: f.nome.value.trim(), telefone: f.telefone.value };
  enviando = true; erro = ''; desenhar();
  try {
    const prova = usaQr() ? { codigo: CODIGO }
      : await pegarLocalizacao().then((pos) => ({ lat: pos.coords.latitude, lon: pos.coords.longitude, prec: pos.coords.accuracy }));
    const r = await api('POST', { acao: 'filaEntrar', tipo: rascunho.tipo, nome: rascunho.nome, telefone: rascunho.telefone, outra: paraOutra(), ...prova });
    fila = pessoal = r.eu || !fila?.eu ? r : { ...r, eu: fila.eu };
    if (!login() && r.minha) guardarDados(rascunho.nome, rascunho.telefone);
  } catch (x) {
    erro = x.message;
  }
  enviando = false;
  desenhar();
  if (fila?.minha) window.scrollTo(0, 0);
});

el.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act;
  if (a === 'imprimir') window.print();
  // Criar cadastro: leva o que já foi digitado (o link segue para o app).
  if (a === 'cadastro' && !fila?.minha) guardarDados(rascunho.nome.trim(), rascunho.telefone);
  if (a === 'para' && b.dataset.v !== para) {
    para = b.dataset.v;
    mexeu = false;
    rascunho = { ...rascunho, nome: para === 'mim' ? fila?.eu?.nome || '' : '', telefone: para === 'mim' ? fila?.eu?.telefone || '' : '' };
    erro = '';
    desenhar();
    if (para === 'outra') el.querySelector('#fp-form [name="nome"]')?.focus();
  }
  if (a === 'recarregar') { erroCarga = ''; desenhar(); atualizar(); }
  if (a === 'som') { liberarSom(); setTimeout(desenhar, 100); }
  if (a === 'perguntar') { confirmarDesistir = true; desenhar(); }
  if (a === 'manter') { confirmarDesistir = false; desenhar(); }
  if (a === 'desistir') {
    try { fila = pessoal = await api('POST', { acao: 'filaDesistir' }); rodadas = 0; } catch (x) { erro = x.message; }
    confirmarDesistir = false;
    desenhar();
  }
});

document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') atualizar(); else clearTimeout(timer); });

lembrarCasa();
if (MODO === 'cartaz') { desenharCartaz(); if (CHAVE_TV) lerQrDia().then(desenharCartaz); }
else atualizar();
fetch('/api/auth/casa').then((r) => (r.ok ? r.json() : null)).then((casa) => {
  if (!casa) return;
  definirConfig({ casa });
  aplicarCasa();
  if (MODO === 'cartaz') desenharCartaz(); else desenhar();
}).catch(() => { /* sem rede: fica a casa guardada no aparelho */ });
