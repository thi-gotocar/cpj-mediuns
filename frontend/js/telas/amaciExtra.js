// Sub-aba Ex-alunos da aba Amaci (para o aluno que só pode repor, o nome é Reposição): o calendário dos amacis das turmas
// em aberto, o Quero ir (Pix, plano anual ou reposição) e os amacis da pessoa; quem administra vê quem vai em cada dia e
// marca a presença. O bloco 🎟️ Ex-alunos da Configuração (root) também mora aqui.
import { estado, avisar } from '../estado.js';
import { api } from '../api.js';
import { esc, toast, pd, wd, dDM, dShort } from '../util.js';

const moeda = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const campo = (v) => (v ? Number(v).toFixed(2).replace('.', ',') : '');
const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

const ui = { mes: '', dia: '', quero: '', ocupado: false, cfg: false, rasc: null };
export function limpar() {
  Object.assign(ui, { mes: '', dia: '', quero: '', ocupado: false, cfg: false, rasc: null });
  estado.amaciExtra = null;
}

let carregando = false;
async function carregar(conferir) {
  if (carregando) return;
  carregando = true;
  try { estado.amaciExtra = await api('GET', '/pessoas?lista=amaciExtra' + (conferir ? '&conferir=1' : '')); }
  catch (e) { estado.amaciExtra = { visivel: false, erro: e.message }; }
  carregando = false;
  avisar();
}
// Os dados da sub-aba; na primeira vez, busca (e a tela é redesenhada quando chegam).
export function dados() {
  if (!estado.amaciExtra) { carregar(); return null; }
  return estado.amaciExtra;
}

async function acao(op, extra = {}, aviso) {
  if (ui.ocupado) return false;
  ui.ocupado = true;
  avisar();
  let ok = false;
  try {
    estado.amaciExtra = await api('POST', '/pessoas', { acao: 'amaciExtra', op, ...extra });
    ok = true;
    if (aviso) toast(aviso);
  } catch (e) { toast(e.message); }
  ui.ocupado = false;
  avisar();
  return ok;
}

// ---------- calendário ----------
function abrirNoProximo(E) {
  const datas = E.eventos.map((e) => e.data);
  const alvo = datas.find((d) => d >= E.hoje) || datas.at(-1) || E.hoje;
  if (!ui.mes) { ui.mes = alvo.slice(0, 7); ui.dia = alvo; }
}

function calendario(E, meus) {
  const [ano, mes] = ui.mes.split('-').map(Number);
  const primeiro = new Date(Date.UTC(ano, mes - 1, 1)).getUTCDay();
  const total = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const titulo = new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const porDia = new Set(E.eventos.map((e) => e.data));
  let casas = '<span></span>'.repeat(primeiro);
  for (let d = 1; d <= total; d++) {
    const data = `${ui.mes}-${String(d).padStart(2, '0')}`;
    const tem = porDia.has(data);
    const cls = ['ax-dia', tem ? 'tem' : '', meus.has(data) ? 'meu' : '', data === E.hoje ? 'hoje' : '', data === ui.dia ? 'sel' : '', data < E.hoje ? 'passou' : ''].filter(Boolean).join(' ');
    casas += `<button type="button" class="${cls}" data-act="axdia" data-d="${data}" ${tem ? '' : 'disabled'} aria-pressed="${data === ui.dia}" aria-label="${d}${tem ? ', tem amaci' : ''}${meus.has(data) ? ', você vai' : ''}">${d}</button>`;
  }
  const proxChips = proximosAtalhos(E);
  return `<div class="card ax-cal">
    <div class="ax-cal-h"><button type="button" class="btn small" data-act="axmes" data-n="-1" aria-label="Mês anterior">‹</button><b>${esc(titulo)}</b><button type="button" class="btn small" data-act="axmes" data-n="1" aria-label="Próximo mês">›</button></div>
    <div class="ax-grade">${SEMANA.map((s) => `<span class="ax-sem" aria-hidden="true">${s}</span>`).join('')}${casas}</div>
    <p class="ax-leg muted"><span class="ax-p tem"></span> amaci <span class="ax-p meu"></span> ${E.admin ? 'tem gente inscrita' : 'você vai'}</p>
    ${proxChips}
  </div>`;
}

function proximosAtalhos(E) {
  const vistos = new Set();
  const prox = [];
  for (const e of E.eventos) {
    if (e.data < E.hoje || vistos.has(e.data)) continue;
    vistos.add(e.data);
    prox.push(e);
    if (prox.length === 3) break;
  }
  if (!prox.length) return '';
  return `<div class="ax-prox"><span class="ax-prox-t">Próximos amacis</span><div class="ax-prox-l">${prox.map((e) => `<button type="button" class="ax-prox-bt${e.data === ui.dia ? ' sel' : ''}" data-act="axirdia" data-d="${e.data}"><b>${dDM(e.data)}</b><span>${esc(e.nome)}</span></button>`).join('')}</div></div>`;
}

const mesCurto = (data) => pd(data).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
const folha = (data) => `<span class="ax-folha"><b>${data.slice(8)}</b><span class="ax-folha-m">${esc(mesCurto(data))}</span><small>${esc(wd(data))}</small></span>`;

function vagasPill(ev, ehAdmin) {
  if (ehAdmin) {
    const cls = ev.limite > 0 && ev.ocupadas >= ev.limite ? 'esg' : 'neu';
    return `<span class="ax-vagas-pill ${cls}">${ev.ocupadas}/${ev.limite} vagas</span>`;
  }
  const cls = !ev.livres ? 'esg' : ev.livres <= 3 ? 'poucas' : 'ok';
  const txt = !ev.livres ? 'Esgotado' : ev.livres === 1 ? '1 vaga' : `${ev.livres} vagas`;
  return `<span class="ax-vagas-pill ${cls}">${txt}</span>`;
}

// ---------- aluno ----------
function pix(c) {
  const P = c.pix;
  const espera = `<div class="row ax-bts"><button type="button" class="btn small primary" data-act="axconferir">Já paguei</button><button type="button" class="btn small link" data-act="axdesistir" data-id="${c.id}">Desistir</button></div>`;
  if (!P?.link && !P?.payload) return `<p class="muted ax-nota">Pagamento pendente.</p><div class="row ax-bts"><button type="button" class="btn small primary" data-act="${c.tipo === 'plano' ? 'axplano' : 'axpagar'}" data-id="${c.eventoId || ''}">Gerar o Pix</button><button type="button" class="btn small link" data-act="axdesistir" data-id="${c.id}">Desistir</button></div>`;
  return `<div class="ax-pix">
    <b>Pix de ${moeda(c.valor)} aguardando pagamento</b>
    ${P.imagem ? `<img src="data:image/png;base64,${esc(P.imagem)}" alt="QR code do Pix" width="180" height="180">` : ''}
    ${P.payload ? `<button type="button" class="btn small" data-act="axcopiar" data-pix="${esc(P.payload)}">Copiar o código Pix</button>` : ''}
    ${P.link ? `<a class="btn small link" href="${esc(P.link)}" target="_blank" rel="noopener">Abrir a fatura</a>` : ''}
    ${espera}</div>`;
}

const cpfCampo = (E) => (E.precisaCpf ? '<label class="field ax-cpf">CPF (se ainda não estiver no seu Perfil)<input type="text" id="ax-cpf" inputmode="numeric" maxlength="14" placeholder="000.000.000-00"></label>' : '');

function situacao(c) {
  if (c.presente) return '<span class="badge pleno">Presente</span>';
  if (c.status === 'paga') return `<span class="badge pleno">${c.tipo === 'avulso' ? 'Pago' : 'Confirmado'}</span>`;
  return `<span class="badge">${c.tipo === 'reposicao' ? 'Aguardando confirmação' : 'Aguardando Pix'}</span>`;
}

function eventoAluno(E, ev) {
  const c = E.compras.find((x) => x.eventoId === ev.id);
  const futuro = ev.data >= E.hoje;
  let corpo = '';
  if (c) {
    if (c.status === 'aguardando' && c.tipo === 'avulso') corpo = pix(c);
    else if (c.status === 'aguardando') corpo = `<p class="muted ax-nota">Reposição pedida (${esc(c.origem || 'falta')}). A administração confirma a sua presença, sem custo.</p><button type="button" class="btn small link" data-act="axdesistir" data-id="${c.id}">Desistir</button>`;
    else corpo = `<p class="ax-ok">✓ Sua vaga está confirmada</p>${c.tipo === 'plano_dia' && ev.data > E.hoje ? `<button type="button" class="btn small link" data-act="axdesistir" data-id="${c.id}">Não vou mais</button>` : ''}`;
  } else if (futuro) {
    const noPlano = E.concluido && E.planoAno === Number(ev.data.slice(0, 4));
    const podeComprar = ev.podePagar && !noPlano && E.pagamento && E.config.valor > 0;
    if (!ev.livres) corpo = '<p class="muted ax-nota">Vagas esgotadas.</p>';
    else if (!noPlano && !podeComprar && !ev.podeRepor) corpo = ev.podePagar ? '<p class="muted ax-nota">A compra deste amaci ainda não está aberta.</p>' : '';
    else if (E.semSenha) corpo = '<p class="muted ax-nota">Crie a sua senha (botão no topo) para participar.</p>';
    else if (ui.quero !== ev.id) corpo = `${ev.podeRepor ? `<p class="ax-ok">Você faltou em ${esc(ev.repoe)} e pode repor aqui sem custo.</p>` : ''}<button type="button" class="btn primary ax-quero" data-act="axquero" data-id="${ev.id}">Quero ir</button>`;
    else {
      corpo = `${podeComprar ? cpfCampo(E) : ''}<div class="ax-opcoes">
        ${ev.podeRepor ? `<button type="button" class="btn primary" data-act="axrepor" data-id="${ev.id}">Repor sem custo</button>` : ''}
        ${noPlano ? `<button type="button" class="btn primary" data-act="axusarplano" data-id="${ev.id}">Confirmar pelo meu plano</button>` : ''}
        ${podeComprar ? `<button type="button" class="btn${ev.podeRepor ? '' : ' primary'}" data-act="axpagar" data-id="${ev.id}">Pagar ${moeda(E.config.valor)}</button>` : ''}
        </div>
        ${ev.podeRepor ? `<p class="muted ax-nota">Repor: sem custo, no lugar de ${esc(ev.repoe)}. Precisa da confirmação da administração.</p>`
          : ev.repoe ? `<p class="muted ax-nota">No lugar de ${esc(ev.repoe)}, que você perdeu.</p>` : ''}`;
    }
  }
  return `<div class="card ax-ev">${folha(ev.data)}<div class="ax-ev-c"><div class="ax-ev-h"><b>${esc(ev.nome)}</b>${c ? situacao(c) : futuro ? vagasPill(ev, false) : ''}</div>${corpo}</div></div>`;
}

function plano(E) {
  const c = E.compras.find((x) => x.tipo === 'plano');
  const ano = E.hoje.slice(0, 4);
  if (E.planoAno) return `<div class="ax-plano ativo"><span class="ax-plano-t">Plano anual ${E.planoAno}</span><b>✓ Ativo</b><small>Toque num dia do calendário e confirme a sua vaga, sem pagar de novo.</small></div>`;
  if (c && c.status === 'aguardando') return `<div class="card"><b>Plano anual ${c.ano}</b>${pix(c)}</div>`;
  if (!E.concluido || !E.config.planoValor || !E.pagamento || E.semSenha) return '';
  return `<div class="ax-plano"><span class="ax-plano-t">Plano anual ${ano}</span><b>${moeda(E.config.planoValor)}</b><small>Todos os amacis até dezembro com um pagamento só.</small>
    ${ui.quero === 'plano' ? `${cpfCampo(E)}<button type="button" class="btn primary" data-act="axplano">Gerar o Pix do plano</button>` : '<button type="button" class="btn primary" data-act="axquero" data-id="plano">Quero o plano</button>'}</div>`;
}

function meusAmacis(E) {
  const meus = E.compras.filter((c) => c.tipo !== 'plano').reverse();
  if (!meus.length) return '';
  return `<div class="card"><h3 class="ax-h">Meus amacis</h3><ul class="ax-lista">${meus.map((c) => `<li><span class="ax-n"><b>${esc(c.evento || 'Amaci')}</b><small class="muted">${c.data ? dShort(c.data) : ''}${c.tipo === 'reposicao' ? ' · reposição' : c.tipo === 'plano_dia' ? ' · plano' : ''}</small></span>${situacao(c)}</li>`).join('')}</ul></div>`;
}

// ---------- quem administra ----------
const TIPO = { avulso: 'Avulso', plano_dia: 'Plano', reposicao: 'Reposição' };
function eventoAdmin(E, ev) {
  const lista = E.compras.filter((c) => c.eventoId === ev.id);
  const chegou = ev.data <= E.hoje;
  const linha = (c) => {
    const repo = c.tipo === 'reposicao' && c.status === 'aguardando';
    let bts = '';
    if (repo) bts = `${chegou ? `<button type="button" class="btn small primary" data-act="axpresenca" data-id="${c.id}" data-v="1">Confirmar presença</button>` : ''}<button type="button" class="btn small link" data-act="axrecusar" data-id="${c.id}">Recusar</button>`;
    else if (c.status !== 'paga') bts = '<span class="badge">Aguardando Pix</span>';
    else if (chegou) bts = `<button type="button" class="btn small${c.presente ? ' ax-presente' : ''}" data-act="axpresenca" data-id="${c.id}" data-v="${c.presente ? '' : '1'}" aria-pressed="${c.presente}">${c.presente ? '✓ Presente' : 'Marcar presente'}</button>`;
    else bts = '<span class="badge pleno">Confirmado</span>';
    return `<li><span class="ax-n"><b>${esc(c.alunoNome)}</b><small class="muted">${[c.turma, TIPO[c.tipo], c.origem ? `faltou em ${c.origem}` : ''].filter(Boolean).map(esc).join(' · ')}</small></span><span class="ax-a">${bts}</span></li>`;
  };
  return `<div class="card ax-ev">${folha(ev.data)}<div class="ax-ev-c"><div class="ax-ev-h"><b>${esc(ev.nome)}</b>${vagasPill(ev, true)}</div>
    ${lista.length ? `<ul class="ax-lista">${lista.map(linha).join('')}</ul>` : '<p class="muted ax-nota">Ninguém inscrito neste amaci.</p>'}</div></div>`;
}

function planosAdmin(E) {
  const planos = E.compras.filter((c) => c.tipo === 'plano');
  if (!planos.length) return '';
  return `<div class="card"><h3 class="ax-h">Planos anuais</h3><ul class="ax-lista">${planos.map((c) => `<li><span class="ax-n"><b>${esc(c.alunoNome)}</b><small class="muted">${esc([c.turma, c.ano, moeda(c.valor)].filter(Boolean).join(' · '))}</small></span><span class="badge${c.status === 'paga' ? ' pleno' : ''}">${c.status === 'paga' ? 'Pago' : 'Aguardando Pix'}</span></li>`).join('')}</ul></div>`;
}

export function render() {
  const E = estado.amaciExtra;
  if (!E) return '<div class="loading">Carregando os amacis…</div>';
  abrirNoProximo(E);
  const datasMinhas = E.admin
    ? E.compras.map((c) => E.eventos.find((e) => e.id === c.eventoId)?.data)
    : E.compras.map((c) => (c.tipo === 'plano' ? null : c.data));
  const doDia = E.eventos.filter((e) => e.data === ui.dia);
  const proxEv = E.eventos.find((e) => e.data >= E.hoje) || E.eventos.at(-1);
  const eventos = doDia.length ? doDia.map((e) => (E.admin ? eventoAdmin(E, e) : eventoAluno(E, e))).join('')
    : `<div class="ax-vazio-box"><p class="muted ax-vazio">${E.eventos.length ? 'Nenhum amaci neste mês. Toque num dia marcado ou vá direto ao próximo.' : 'Nenhum amaci no calendário ainda.'}</p>${proxEv ? `<button type="button" class="btn small" data-act="axirdia" data-d="${proxEv.data}">Ir para ${dDM(proxEv.data)} · ${esc(proxEv.nome)}</button>` : ''}</div>`;
  return `<div class="ax">${E.admin ? '' : plano(E)}${calendario(E, new Set(datasMinhas))}${eventos}${E.admin ? planosAdmin(E) : meusAmacis(E)}</div>`;
}

// ---------- Configuração (root) ----------
const rascunho = (C) => ui.rasc || { valor: campo(C.valor), vagas: String(C.vagas || ''), planoValor: campo(C.planoValor), planoVisivel: !!C.planoVisivel, repor: C.repor !== false };

export function blocoConfig() {
  const E = dados();
  if (!E?.config) return '';
  const R = rascunho(E.config);
  const visivel = E.config.visivel !== false;
  const aba = E.abaExAlunos !== false;
  const resumo = `${!aba ? 'Aba Amaci escondida' : visivel ? 'Visível' : 'Sub-aba escondida'} · ${E.config.valor ? moeda(E.config.valor) : 'Sem valor'} · ${E.config.vagas} vagas`;
  const topo = `<button class="grp-h dobra am-cfg-h" data-act="axcfg" aria-expanded="${ui.cfg}"><span class="am-cfg-t"><h3><span aria-hidden="true">🎟️</span> Ex-alunos</h3>${ui.cfg ? '' : `<small class="am-cfg-sub">${esc(resumo)}</small>`}</span><span class="seta" aria-hidden="true">${ui.cfg ? '▴' : '▾'}</span></button>`;
  if (!ui.cfg) return `<div class="card am-adm-sec">${topo}</div>`;
  const entrada = (k, rotulo, modo, dica) => `<label class="field">${rotulo}<input type="text" inputmode="${modo}" data-act="axrasc" data-k="${k}" value="${esc(R[k])}" placeholder="${dica}"></label>`;
  const futuros = E.eventos.filter((e) => e.data >= E.hoje);
  const ligado = lerAviso();
  return `<div class="card am-adm-sec">${topo}
    <label class="of-sw"><input type="checkbox" role="switch" data-act="axaba" ${aba ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Ex-alunos veem a aba Amaci</b></label>
    <p class="muted ax-nota">Desligado, a aba inteira some para eles, mesmo para quem já comprou. É o mesmo que marcar Amaci no perfil Ex-alunos (Admin root).${estado.me?.amaciPublicada ? '' : ' <b>Agora ninguém vê:</b> o Visível para todos da aba está desligado.'}</p>
    <label class="of-sw"><input type="checkbox" role="switch" data-act="axvisivel" ${visivel ? 'checked' : ''} ${aba ? '' : 'disabled'}><span class="of-sw-t" aria-hidden="true"></span><b>Sub-aba Ex-alunos (comprar e repor)</b></label>
    <p class="muted ax-nota">Desligado, só a sub-aba some para eles; a apostila continua. Quem já tem compra ou pedido continua vendo.</p>
    <p class="muted ax-nota">Ex-alunos são os alunos das turmas marcadas como concluídas em Orixás e visibilidade, os da turma Ex-alunos e quem está em Perfil → Corrente → Ex-alunos.</p>
    <div class="ax-campos">${entrada('valor', 'Aula avulsa (R$)', 'decimal', '80,00')}${entrada('vagas', 'Vagas por amaci', 'numeric', '10')}</div>
    ${entrada('planoValor', 'Plano anual (R$)', 'decimal', '600,00')}
    <label class="of-sw"><input type="checkbox" role="switch" data-act="axrasc" data-k="planoVisivel" ${R.planoVisivel ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Oferecer o plano anual</b></label>
    <label class="of-sw"><input type="checkbox" role="switch" data-act="axrasc" data-k="repor" ${R.repor ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Botão Repor amaci ativo</b></label>
    <p class="muted ax-nota">Vale só para quem foi autorizado em Perfil → Alunos (<b>Pode repor amaci sem custo</b>). Desligado, ninguém repõe sem pagar.</p>
    <button type="button" class="btn primary" data-act="axsalvar">Salvar</button>
    ${futuros.length ? `<div class="am-adm-t"><h3>Vagas de cada amaci</h3><span class="muted">Vazio usa o padrão (${E.config.vagas}).</span></div>
      <ul class="ax-lista">${futuros.map((e) => `<li><span class="ax-n"><b>${esc(e.nome)}</b><small class="muted">${dDM(e.data)} · ${e.ocupadas} ocupadas</small></span><input class="ax-vagas" type="text" inputmode="numeric" maxlength="3" data-act="axvagas" data-id="${e.id}" value="${e.vagas ?? ''}" placeholder="${E.config.vagas}" aria-label="Vagas de ${esc(e.nome)}"></li>`).join('')}</ul>` : ''}
    ${E.push ? `<button type="button" class="btn small" data-act="axavisar" aria-pressed="${ligado}">${ligado ? '🔔 Avisos de pagamento ligados neste aparelho · Desligar' : '🔕 Me avisar quando alguém pagar'}</button>` : '<p class="muted ax-nota">Os avisos no celular não estão configurados no servidor.</p>'}
  </div>`;
}

// ---------- aviso no aparelho ----------
const CHAVE_AVISO = 'cpj-amaci-aviso';
const lerAviso = () => { try { return localStorage.getItem(CHAVE_AVISO) === '1'; } catch { return false; } };
const guardarAviso = (v) => { try { localStorage.setItem(CHAVE_AVISO, v ? '1' : ''); } catch { /* sem armazenamento */ } };
const base64Url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

async function alternarAviso() {
  if (!navigator.serviceWorker || !('PushManager' in globalThis)) { toast('Este aparelho não recebe avisos. No iPhone, instale o app na tela inicial.'); return; }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (lerAviso()) {
    // A inscrição do navegador fica: o Oráculo pode estar usando a mesma.
    if (sub && !(await acao('push', { endpoint: sub.endpoint, remover: true }))) return;
    guardarAviso(false);
    toast('Avisos desligados neste aparelho.');
  } else {
    if ((await Notification.requestPermission()) !== 'granted') { toast('Sem permissão, o aparelho não mostra os avisos.'); return; }
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64Url(estado.amaciExtra.push) });
    if (!(await acao('push', { endpoint: sub.endpoint }))) return;
    guardarAviso(true);
    toast('Pronto: este aparelho avisa quando alguém pagar.');
  }
  avisar();
}

// ---------- eventos ----------
const cpf = () => document.getElementById('ax-cpf')?.value || '';

export const cliques = {
  axmes(el) {
    const [a, m] = ui.mes.split('-').map(Number);
    ui.mes = new Date(Date.UTC(a, m - 1 + Number(el.dataset.n), 1)).toISOString().slice(0, 7);
    ui.dia = estado.amaciExtra.eventos.find((e) => e.data.startsWith(ui.mes))?.data || '';
    ui.quero = '';
    avisar();
  },
  axdia(el) { ui.dia = el.dataset.d; ui.quero = ''; avisar(); },
  axirdia(el) { ui.dia = el.dataset.d; ui.mes = el.dataset.d.slice(0, 7); ui.quero = ''; avisar(); },
  axquero(el) { ui.quero = el.dataset.id; avisar(); },
  axpagar(el) { return acao('pagar', { eventoId: el.dataset.id, cpf: cpf() }, 'Pix gerado.'); },
  axplano() { return acao('plano', { cpf: cpf() }, 'Pix do plano gerado.'); },
  axusarplano(el) { return acao('usarPlano', { eventoId: el.dataset.id }, 'Vaga confirmada.'); },
  axrepor(el) { return acao('repor', { eventoId: el.dataset.id }, 'Reposição pedida.'); },
  axdesistir(el) { ui.quero = ''; return acao('desistir', { id: el.dataset.id }, 'Pedido cancelado.'); },
  async axconferir() {
    await carregar(true);
    toast(estado.amaciExtra.compras?.some((c) => c.status === 'aguardando' && c.tipo !== 'reposicao') ? 'O pagamento ainda não apareceu. Tente de novo em instantes.' : 'Pagamento confirmado!');
  },
  axcopiar(el) {
    navigator.clipboard?.writeText(el.dataset.pix).then(() => toast('Código Pix copiado.'), () => toast('Não consegui copiar. Abra a fatura.'));
  },
  axpresenca(el) { return acao('presenca', { id: el.dataset.id, presente: !!el.dataset.v }, 'Presença salva.'); },
  axrecusar(el) { return acao('recusar', { id: el.dataset.id }, 'Reposição recusada.'); },
  axcfg() { ui.cfg = !ui.cfg; ui.rasc = null; avisar(); },
  async axsalvar() {
    if (await acao('config', rascunho(estado.amaciExtra.config), 'Configuração salva.')) { ui.rasc = null; avisar(); }
  },
  axavisar() { return alternarAviso().catch(() => toast('Não deu para mudar os avisos neste aparelho.')); },
};

export const mudancas = {
  async axaba(t) {
    const ver = t.checked;
    if (!(await acao('aba', { visivel: ver }, ver ? 'Os ex-alunos veem a aba Amaci.' : 'Aba Amaci escondida dos ex-alunos.'))) return;
    const f = (estado.perfisCfg || []).find((x) => x.chave === 'ex_aluno');   // o ⚙️ do Admin root acompanha
    if (f) f.abas = { ...f.abas, amaci: { ver, editar: false } };
  },
  axvisivel(t) { return acao('visivel', { visivel: t.checked }, t.checked ? 'Sub-aba visível para os ex-alunos.' : 'Sub-aba escondida dos ex-alunos.'); },
  axrasc(t) { ui.rasc = { ...rascunho(estado.amaciExtra.config), [t.dataset.k]: t.type === 'checkbox' ? t.checked : t.value }; },
  axvagas(t) { return acao('vagas', { eventoId: t.dataset.id, vagas: t.value.trim() }, 'Vagas salvas.'); },
};
