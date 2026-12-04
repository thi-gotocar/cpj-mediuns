// Sub-aba Admin do Oráculo: a agenda de quem administra (o cliente fica em oraculo.js; os mesmos dados, estado.oraculo).
// No topo, o resumo (hoje, os próximos 7 dias e as pendências). Três vistas: Próximos (a lista dos próximos dias, o padrão),
// Semana (como a faixa da aba Gira) e Mês; no calendário, cada dia leva pontos por tipo (consulta paga, aguardando,
// compromisso) e o número de horários livres; lotado e bloqueado mudam a cor do dia. Tocar num dia abre o dia abaixo do
// calendário: os horários de consulta (livre, bloqueado, ocupado) e o que está marcado; ＋ Compromisso (ou o ＋ de cada hora,
// com Mostrar todas as horas) cria um compromisso (início, fim, nome, telefone e anotação). Abaixo: Visível para todos,
// o aviso no celular, a agenda no Calendário do iPhone (link assinado), Bloquear um período e a configuração da agenda. Quem tem só o Ver do Oráculo vê a agenda, sem mudar nada.

import { estado, carregarOraculo, acaoOraculo, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { calendarioMes, mesMais } from '../calendario.js';
import {
  configOraculo, agoraBR, somarDias, diaDaSemana, horariosDoDia, SEMANA_CURTA, MESES, STATUS, moeda, dataLonga, linkWhats, maisHora, mensagemLembrete,
  validarConfig, minutos, DURACAO_MIN,
} from '/shared/oraculo.js';

if (!document.querySelector('link[data-oraculo]')) {
  const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/css/oraculo.css' });
  l.dataset.oraculo = '';
  document.head.append(l);
}

// vista: 'prox' (lista dos próximos dias), 'sem' ou 'mes'; proxDias: quantos dias a lista mostra; todasHoras: a grade do dia com todas as horas.
const VISTA_KEY = 'sortmediuns:oraculoVista';
const vistaSalva = () => { try { return localStorage.getItem(VISTA_KEY); } catch { return null; } };
const A = { vista: ['prox', 'sem', 'mes'].includes(vistaSalva()) ? vistaSalva() : 'prox', proxDias: 14, sem: null, mesCal: null, dia: null, form: null, aberta: null, cancelar: null, cancelada: null, cfg: false, periodo: false, todasHoras: false, agendaAberta: false, agenda: null, agendaTrocar: false, pushDiag: null, pushTestando: false };
export function limpar() { Object.assign(A, { dia: null, form: null, aberta: null, cancelar: null, cancelada: null }); }

const ATIVAS = ['reservada', 'confirmada', 'conflito'];
const consultasDo = (O, d) => (O.todas || []).filter((c) => c.data === d && ATIVAS.includes(c.status)).sort((a, b) => a.hora.localeCompare(b.hora));
const eventosDo = (O, d) => (O.eventos || []).filter((e) => e.data === d);
const diaBloqueado = (O, d) => O.bloqueios.some((b) => b.data === d && !b.hora);
const pendente = (c) => c.cobrancas.some((b) => b.status === 'pendente' || b.status === 'criando');
const rotulo = (c) => (c.status === 'reservada' ? (pendente(c) ? 'aguardando pagamento' : 'preenchendo') : STATUS[c.status].toLowerCase());

// O dia em números: consultas, compromissos, horários de consulta livres, lotado (nenhum livre por estar tudo tomado) e bloqueado.
function infoDia(O, d) {
  const cons = consultasDo(O, d), evs = eventosDo(O, d);
  const lista = horariosDoDia(O, d);
  const livres = lista.filter((h) => h.livre).length;
  const bloq = diaBloqueado(O, d);
  return { cons, evs, livres, bloq, lotado: !bloq && !livres && lista.some((h) => h.motivo === 'ocupado' || h.motivo === 'cheio') };
}
// Marcas do dia no calendário: um ponto por tipo (dourado: consulta paga; amarelo tracejado: aguardando; vermelho: precisa
// reagendar; azul: compromisso) e, em verde, quantos horários de consulta estão livres. Lotado e bloqueado vão na classe.
function marcas(O) {
  return (d) => {
    const { cons, evs, livres } = infoDia(O, d);
    const p = (cls, n, t) => (n ? `<i class="oc-p ${cls}" title="${n} ${t}"></i>` : '');
    return p('pago', cons.filter((c) => c.status === 'confirmada').length, 'paga') + p('esp', cons.filter((c) => c.status === 'reservada').length, 'aguardando')
      + p('conf', cons.filter((c) => c.status === 'conflito').length, 'para reagendar') + p('ev', evs.length, 'compromisso(s)')
      + (livres ? `<i class="oc-livres" title="${livres} livre(s)">${livres}</i>` : '');
  };
}
const classeDia = (O) => (d) => { const i = infoDia(O, d); return i.bloq ? 'oc-c-bloq' : i.lotado ? 'oc-c-lot' : ''; };
const LEGENDA = `<p class="di-leg muted oc-leg"><span><i class="oc-p pago"></i> paga</span><span><i class="oc-p esp"></i> aguardando</span>
  <span><i class="oc-p ev"></i> compromisso</span><span><i class="oc-livres">2</i> livres</span><span><i class="oc-sw lot"></i> lotado</span><span><i class="oc-sw bloq"></i> bloqueado</span></p>`;

// ---------- resumo e próximos ----------
const pagoDe = (c) => c.cobrancas.filter((b) => b.status === 'paga').reduce((s, b) => s + Number(b.valor || 0), 0);
function resumo(O) {
  const hoje = agoraBR().data;
  const sete = Array.from({ length: 7 }, (_, i) => somarDias(hoje, i));
  const iHoje = infoDia(O, hoje);
  const semana = sete.map((d) => infoDia(O, d));
  const consSem = semana.flatMap((i) => i.cons);
  const futuras = (O.todas || []).filter((c) => c.data >= hoje && ATIVAS.includes(c.status));
  const pend = [
    [futuras.filter((c) => c.presencial === 'pedido'), 'pedido(s) de presencial para responder'],
    [futuras.filter((c) => c.status === 'conflito'), 'pagou e precisa de novo horário'],
    [futuras.filter((c) => c.status === 'reservada' && pendente(c)), 'aguardando pagamento'],
  ].filter(([l]) => l.length);
  const card = (n, t, sub) => `<div class="oc-res-c"><b>${n}</b><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  return `<div class="oc-res">
    ${card(iHoje.cons.length + iHoje.evs.length, 'hoje', iHoje.livres ? `${iHoje.livres} livre(s)` : '')}
    ${card(consSem.length + semana.reduce((s, i) => s + i.evs.length, 0), 'em 7 dias', ((n) => `${n} paga${n === 1 ? '' : 's'}`)(consSem.filter((c) => c.status === 'confirmada').length))}
    ${card(semana.reduce((s, i) => s + i.livres, 0), 'livres em 7 dias', moeda(consSem.reduce((s, c) => s + pagoDe(c), 0)) + ' pagos')}
  </div>
  ${pend.length ? `<div class="oc-pend">${pend.map(([l, t]) => `<button class="oc-pend-i" data-act="ocaabrir" data-d="${l[0].data}" data-id="${l[0].id}">
    <b>${l.length}</b> ${t}<span>${esc(l[0].nome || '')} · ${Number(l[0].data.slice(8))}/${Number(l[0].data.slice(5, 7))} ${l[0].hora} ›</span></button>`).join('')}</div>` : ''}`;
}
const zap = (num, msg, rot) => (num ? `<a class="oc-mini" href="${linkWhats(num, msg)}" target="_blank" rel="noopener">${rot}</a>` : '');
function proximos(O) {
  const hoje = agoraBR().data;
  const dias = [];
  for (let i = 0; i < A.proxDias; i++) {
    const d = somarDias(hoje, i);
    const inf = infoDia(O, d);
    if (!inf.cons.length && !inf.evs.length && !inf.livres && !inf.bloq) continue;
    const itens = [
      ...inf.cons.map((c) => ({ t: c.hora, html: `<div class="oc-px-i cons st-${c.status}">
        <button class="oc-px-b" data-act="ocaabrir" data-d="${d}" data-id="${c.id}"><b>${c.hora}</b> ${esc(c.nome || '(sem nome)')}<span class="oc-tag">${esc(rotulo(c))}</span>${c.presencial === 'pago' ? '<span class="oc-tag pres">presencial</span>' : c.presencial === 'pedido' ? '<span class="oc-tag pres">pediu presencial</span>' : ''}</button>
        <span class="oc-px-ac">${zap(c.whatsapp, '', 'WhatsApp')}${c.status === 'confirmada' ? zap(c.whatsapp, mensagemLembrete(c), 'Lembrete') : ''}</span></div>` })),
      ...inf.evs.map((e) => ({ t: e.inicio, html: `<div class="oc-px-i ev">
        <button class="oc-px-b" data-act="ocaabrir" data-d="${d}"><b>${e.inicio}–${e.fim}</b> ${esc(e.nome)}${e.nota ? `<small>${esc(e.nota)}</small>` : ''}</button>
        <span class="oc-px-ac">${zap(e.telefone, '', 'WhatsApp')}${zap(e.telefone, mensagemLembrete(e), 'Lembrete')}</span></div>` })),
    ].sort((a, b) => a.t.localeCompare(b.t));
    const chip = inf.bloq ? '<span class="oc-tag bloq">bloqueado</span>' : inf.lotado ? '<span class="oc-tag lot">lotado</span>' : inf.livres ? `<span class="oc-tag livre">${inf.livres} livre${inf.livres > 1 ? 's' : ''}</span>` : '';
    dias.push(`<div class="oc-px-dia"><button class="oc-px-h" data-act="ocaabrir" data-d="${d}"><b>${d === hoje ? 'Hoje' : d === somarDias(hoje, 1) ? 'Amanhã' : SEMANA_CURTA[diaDaSemana(d)]}</b>
      ${Number(d.slice(8))}/${Number(d.slice(5, 7))}${chip}</button>${itens.map((x) => x.html).join('')}</div>`);
  }
  return `<div class="oc-px">${dias.join('') || '<p class="oc-dica">Nada marcado e nenhum horário de consulta aberto nestes dias.</p>'}
    <button class="oc-sec" data-act="ocamais">Ver mais ${A.proxDias >= 28 ? '' : '14 '}dias</button></div>`;
}

// ---------- semana / mês ----------
const VISTAS = [['prox', 'Próximos'], ['sem', 'Semana'], ['mes', 'Mês']];
const abasVista = () => `<div class="oc-vistas" role="tablist" aria-label="Vista da agenda">${VISTAS.map(([v, t]) => `<button type="button" role="tab" id="oc-aba-${v}" aria-controls="oc-painel" class="oc-vista${A.vista === v ? ' sel' : ''}" data-act="ocavista" data-v="${v}" aria-selected="${A.vista === v}" tabindex="${A.vista === v ? 0 : -1}">${t}</button>`).join('')}</div>`;
function calendario(O) {
  const m = marcas(O), cl = classeDia(O);
  if (A.vista === 'prox') return proximos(O);
  if (A.vista === 'mes') {
    A.mesCal ||= A.sem.slice(0, 7);
    return `<div class="gn-sem"><div class="gira-cal">${calendarioMes({ mes: A.mesCal, sel: A.dia, acaoDia: 'ocadia', acaoMes: 'ocamesnav', marcas: m, classe: cl })}</div>${LEGENDA}</div>`;
  }
  const ini = somarDias(A.sem, -diaDaSemana(A.sem));
  const [y, mm] = ini.split('-').map(Number);
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(ini, i));
  const hoje = agoraBR().data;
  return `<div class="gn-sem"><div class="gn-sem-h">
      <button type="button" class="btn small" data-act="ocasem" data-v="-7" aria-label="Semana anterior">◂</button>
      <b>${MESES[mm - 1]} de ${y}</b>
      <button type="button" class="btn small" data-act="ocasem" data-v="7" aria-label="Próxima semana">▸</button></div>
    <div class="gn-dias">${dias.map((d, i) => `<button type="button" class="gn-dia ${cl(d)}${d === (A.dia || hoje) ? ' sel' : ''}" data-act="ocadia" data-d="${d}" aria-label="${esc(dataLonga(d))}" aria-pressed="${d === A.dia}">
      <small>${SEMANA_CURTA[i]}</small><b>${Number(d.slice(8))}</b><span class="di-marcas">${m(d)}</span></button>`).join('')}</div>
    ${LEGENDA}</div>`;
}

// ---------- dia na tela toda ----------
function detalheConsulta(O, c) {
  const confirmar = A.cancelar === c.id;
  const pres = O.admin && (c.presencial === 'pedido' || (c.presencial === 'aceito' && !c.cobrancas.some((x) => x.tipo === 'presencial')));
  return `<div class="oc-det">
    <dl class="oc-dados"><dt>WhatsApp</dt><dd>${c.whatsapp ? `<a href="${linkWhats(c.whatsapp, '')}" target="_blank" rel="noopener">${esc(c.whatsapp)}</a>` : '—'}</dd>
      <dt>Nascimento</dt><dd>${esc(c.nascimento || '—')}</dd><dt>Mãe</dt><dd>${esc(c.mae || '—')}</dd>
      <dt>Atendimento</dt><dd>${c.presencial === 'pago' ? 'presencial' : 'a distância'}${c.presencial === 'pedido' ? ' (pediu presencial)' : ''}</dd></dl>
    ${pres ? `<div class="oc-adm-pres">
      <span>${c.presencial === 'pedido' ? 'Pediu atendimento presencial.' : `Presencial aceito (${moeda(c.presencialValor)}), aguardando o cliente pagar.`}</span>
      <input class="oc-in" id="oc-taxa-${c.id}" inputmode="decimal" placeholder="Taxa R$" value="${c.presencialValor ?? ''}">
      <button class="oc-mini" data-act="ocapresresp" data-id="${c.id}" data-aceitar="1">Aceitar</button>
      <button class="oc-mini" data-act="ocapresresp" data-id="${c.id}" data-aceitar="0">Recusar</button></div>` : ''}
    ${c.status === 'confirmada' && c.whatsapp ? `<span class="oc-acoes oc-esq">${zap(c.whatsapp, mensagemLembrete(c), 'Mandar lembrete no WhatsApp')}</span>` : ''}
    ${O.admin ? (confirmar
      ? `<div class="oc-adm-canc"><input class="oc-in" id="oc-motivo" maxlength="200" placeholder="Motivo (opcional, vai na mensagem)">
          <button class="oc-mini perigo" data-act="ocacancelar" data-id="${c.id}">Cancelar consulta</button><button class="oc-mini" data-act="ocacancelarnao">Voltar</button></div>`
      : `<button class="oc-mini" data-act="ocacancelarsim" data-id="${c.id}">Cancelar consulta…</button>`) : ''}
  </div>`;
}
function formEvento() {
  const f = A.form;
  return `<form id="f-oraculo-ev" class="oc-ev-form" data-rascunho data-id="${f.id || 'novo'}" autocomplete="off">
    <h3>${f.id ? 'Editar compromisso' : 'Novo compromisso'}</h3>
    <div class="oc-cfg-lin"><label class="oc-campo">Início<input type="time" name="inicio" required value="${f.inicio}"></label>
      <label class="oc-campo">Fim<input type="time" name="fim" required value="${f.fim === '24:00' ? '23:59' : f.fim}"></label></div>
    <label class="oc-campo">Nome do cliente<input name="nome" required maxlength="120" value="${esc(f.nome || '')}"></label>
    <label class="oc-campo">Telefone<input name="telefone" inputmode="tel" data-mascara="tel" maxlength="16" placeholder="(11) 90000-0000" value="${esc(f.telefone || '')}"></label>
    <label class="oc-campo">Anotação<textarea name="nota" rows="3" maxlength="500">${esc(f.nota || '')}</textarea></label>
    <span class="oc-acoes"><button class="oc-mini primario" type="button" data-act="ocaevsalvar">Salvar</button>
      <button class="oc-mini" type="button" data-act="ocaevfechar">Cancelar</button>
      ${f.id ? `<button class="oc-mini perigo" type="button" data-act="ocaevexcluir" data-id="${f.id}">Excluir</button>` : ''}</span>
  </form>`;
}
// Sugestão de horário para o ＋ Compromisso: a próxima hora cheia sem nada marcado (de hoje: a partir de agora).
function novaHora(d, evs, cons) {
  const agora = agoraBR();
  let h = d === agora.data ? Math.min(23, Number(agora.hora.slice(0, 2)) + 1) : 9;
  const tomada = (hh) => evs.some((e) => e.inicio < maisHora(hh) && e.fim > hh) || cons.some((c) => c.hora < maisHora(hh) && maisHora(c.hora) > hh);
  for (let i = h; i < 23; i++) { const hh = `${String(i).padStart(2, '0')}:00`; if (!tomada(hh)) return hh; }
  return `${String(h).padStart(2, '0')}:00`;
}
function telaDia(O) {
  const d = A.dia;
  const cfg = O.config;
  const agora = agoraBR();
  const cons = consultasDo(O, d);
  const evs = eventosDo(O, d);
  const bloqDia = diaBloqueado(O, d);
  const naAgenda = cfg.dias.includes(diaDaSemana(d));
  // Grade das 8h às 20h, alargada para caber o que estiver fora disso.
  const horas = [...cons.map((c) => c.hora), ...evs.map((e) => e.inicio), ...(naAgenda ? cfg.horarios : [])].map((h) => Number(h.slice(0, 2)));
  const de = Math.min(8, ...horas), ate = Math.max(20, ...horas);
  const linhas = [];
  const ocupaEv = (hc) => evs.some((e) => e.inicio < maisHora(hc) && e.fim > hc);
  const limite = cons.filter((c) => c.status !== 'cancelada').length >= cfg.limiteDia;
  for (let h = de; h <= ate; h++) {
    const hh = String(h).padStart(2, '0');
    const naHora = (x) => x.slice(0, 2) === hh;
    const itens = [
      ...cons.filter((c) => naHora(c.hora)).map((c) => ({ t: c.hora, html: `<button class="oc-g-item cons st-${c.status}${A.aberta === c.id ? ' aberto' : ''}" data-act="ocaconsulta" data-id="${c.id}" aria-expanded="${A.aberta === c.id}">
          <b>${c.hora}–${maisHora(c.hora)}</b> ${esc(c.nome || '(sem nome)')}<span class="oc-tag">${esc(rotulo(c))}</span>${c.presencial === 'pago' ? '<span class="oc-tag pres">presencial</span>' : ''}</button>${A.aberta === c.id ? detalheConsulta(O, c) : ''}` })),
      ...evs.filter((e) => naHora(e.inicio)).map((e) => ({ t: e.inicio, html: `<button class="oc-g-item ev" data-act="ocaev" data-id="${e.id}">
          <b>${e.inicio}–${e.fim}</b> ${esc(e.nome)}${e.telefone ? ` · ${esc(e.telefone)}` : ''}${e.nota ? `<small>${esc(e.nota)}</small>` : ''}</button>` })),
    ];
    // Horários de consulta desta hora ainda sem ninguém: livre ou bloqueado (a admin troca).
    if (naAgenda && !bloqDia) {
      for (const hc of cfg.horarios.filter((x) => naHora(x) && !cons.some((c) => c.hora === x))) {
        const bloq = O.bloqueios.some((b) => b.data === d && b.hora === hc);
        const passou = d < agora.data || (d === agora.data && hc <= agora.hora);
        const ev = !bloq && ocupaEv(hc);
        const txt = bloq ? 'consulta bloqueada' : passou ? 'horário passou' : ev ? 'ocupado por compromisso' : limite ? 'dia no limite de consultas' : 'horário de consulta livre';
        itens.push({ t: hc, html: `<span class="oc-g-item vaga${bloq ? ' bloq' : ev || limite ? ' ocup' : passou ? '' : ' livre'}"><b>${hc}</b> ${txt}
          ${O.admin && !passou && !ev ? `<button class="oc-mini" data-act="ocabloq" data-data="${d}" data-hora="${hc}" data-b="${bloq ? 0 : 1}">${bloq ? 'Liberar' : 'Bloquear'}</button>` : ''}</span>` });
      }
    }
    itens.sort((a, b) => a.t.localeCompare(b.t));
    // Grade enxuta: só as horas com algo (consulta, compromisso ou horário de consulta); Mostrar todas as horas devolve o ＋ de cada hora.
    if (!itens.length && !A.todasHoras) continue;
    linhas.push(`<div class="oc-g-l"><span class="oc-g-h">${hh}:00</span><div class="oc-g-itens">${itens.map((x) => x.html).join('')}</div>
      ${O.admin ? `<button class="oc-g-mais" data-act="ocanovo" data-h="${hh}:00" aria-label="Novo compromisso às ${hh}:00">＋</button>` : ''}</div>`);
  }
  const msg = A.cancelada ? `<div class="oc-aviso"><p>Consulta cancelada. Mande a mensagem para o cliente:</p><pre class="oc-msg">${esc(A.cancelada.mensagem)}</pre>
    ${A.cancelada.whatsapp ? `<a class="oc-sec" href="${linkWhats(A.cancelada.whatsapp, A.cancelada.mensagem)}" target="_blank" rel="noopener">Enviar no WhatsApp</a>` : ''}
    <button class="oc-mini" data-act="ocacopiarmsg">Copiar</button> <button class="oc-mini" data-act="ocafecharmsg">Fechar</button></div>` : '';
  return `<div class="oc-dia-tela" id="oc-dia">
    <div class="oc-dia-cab">
      <button class="btn small" data-act="ocadiamais" data-v="-1" aria-label="Dia anterior">‹</button>
      <h2>${esc(dataLonga(d))}</h2>
      <button class="btn small" data-act="ocadiamais" data-v="1" aria-label="Próximo dia">›</button>
      <button class="btn small" data-act="ocavoltar" aria-label="Fechar o dia">✕</button></div>
    ${msg}
    ${!naAgenda ? '<p class="oc-dica">Dia da semana fora da agenda de consultas (só compromissos da admin).</p>' : ''}
    ${O.admin && naAgenda ? `<button class="oc-sec" data-act="ocabloq" data-data="${d}" data-hora="" data-b="${bloqDia ? 0 : 1}">${bloqDia ? 'Liberar o dia para consultas' : 'Bloquear o dia todo para consultas'}</button>` : ''}
    ${O.admin ? `<span class="oc-acoes oc-esq"><button class="oc-mini primario" data-act="ocanovo" data-h="${novaHora(d, evs, cons)}">＋ Compromisso</button>
      <button class="oc-mini" data-act="ocatodas" aria-pressed="${A.todasHoras}">${A.todasHoras ? 'Mostrar só o que importa' : 'Mostrar todas as horas'}</button></span>` : ''}
    ${A.form && A.form.data === d ? formEvento() : ''}
    <div class="oc-grade-dia">${linhas.join('') || '<p class="oc-dica">Nada neste dia.</p>'}</div>
  </div>`;
}

// ---------- configuração ----------
function avisos(O) {
  if (!O.push) return '<p class="oc-dica">Avisos no celular desligados: faltam as chaves VAPID na Vercel.</p>';
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return '<p class="oc-dica">Este aparelho não recebe avisos. No iPhone, instale o app na tela de início (iOS 16.4 ou mais novo) e abra por ele.</p>';
  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return '<p class="oc-dica">Os avisos estão bloqueados nos ajustes do aparelho para este app.</p>';
  return `<button class="oc-sec" data-act="ocapush">${estado.ocPush ? 'Avisos ligados neste aparelho · Desligar' : 'Ativar avisos de consulta paga neste aparelho'}</button>
    ${estado.ocPush ? `<button class="oc-mini" data-act="ocapushteste" ${A.pushTestando ? 'disabled' : ''}>${A.pushTestando ? 'Mandando…' : 'Mandar um aviso de teste'}</button>` : ''}
    ${A.pushDiag ? diagnosticoPush(A.pushDiag) : ''}`;
}
// O que cada resposta do serviço de push (Apple, Google, Mozilla) quer dizer para quem está testando.
function explicarEnvio(t) {
  if (t.ok) return 'O serviço de push aceitou. O aviso deve aparecer em alguns segundos. Se não aparecer, confira nos ajustes do aparelho se as notificações deste app estão permitidas e se o modo Foco/Não perturbe está desligado (no Android, também a economia de bateria).';
  if (t.status === 404 || t.status === 410) return 'Este aparelho saiu da lista do serviço de push. Desligue e ligue os avisos de novo.';
  if (t.status === 401 || t.status === 403) return 'O serviço de push recusou a assinatura do servidor (chave VAPID). Se as chaves foram trocadas na Vercel, desligue e ligue os avisos de novo; se continuar, a chave pública e a privada não são do mesmo par.';
  if (t.status === 0) return 'O servidor não conseguiu falar com o serviço de push.';
  if (t.status === -1) return 'O aparelho não conseguiu se inscrever no serviço de push.';
  return `O serviço de push respondeu com erro ${t.status}.`;
}
function diagnosticoPush(d) {
  const lin = (ok, txt) => `<li>${ok ? '✅' : '❌'} ${txt}</li>`;
  return `<div class="oc-aviso oc-push-diag"><ul>
    ${lin(true, 'Chaves VAPID no servidor')}
    ${lin(d.permissao === 'granted', `Permissão do aparelho: ${{ granted: 'concedida', denied: 'bloqueada', default: 'ainda não pedida' }[d.permissao] || d.permissao}`)}
    ${lin(d.inscrito, d.refeita ? 'Inscrição deste aparelho refeita (era de uma chave antiga)' : d.inscrito ? 'Aparelho inscrito' : 'Aparelho sem inscrição')}
    ${d.envio ? lin(d.envio.ok, `Envio: ${esc(explicarEnvio(d.envio))}`) : ''}
    ${d.envio && !d.envio.ok && d.envio.texto ? `<li><small>Resposta: ${esc(d.envio.texto)}</small></li>` : ''}
  </ul>${A.pushTestando ? '' : '<button class="oc-mini" type="button" data-act="ocapushfechar">Fechar</button>'}</div>`;
}
// Calendário do iPhone: assina o link (webcal) e as consultas confirmadas e os compromissos aparecem lá, só para ver.
const linkAgenda = (chave, proto = location.protocol) => `${proto}//${location.host}/api/oferendas?lista=oraculo-ics&chave=${chave}`;
function agendaCelular() {
  if (!A.agenda) return '<div class="loading">Gerando o link…</div>';
  const ch = A.agenda;
  return `<div class="oc-cfg oc-agenda">
    <p class="oc-dica">As consultas confirmadas e os compromissos aparecem no app Calendário do iPhone e se atualizam sozinhos (o iPhone busca de tempos em tempos). Lá é só para ver: mudanças continuam sendo feitas aqui.</p>
    <a class="oc-sec" href="${linkAgenda(ch, 'webcal:')}">Assinar no Calendário do iPhone</a>
    <button class="oc-sec" type="button" data-act="ocaagendacopiar">Copiar o link</button>
    <p class="oc-dica">Se o botão não abrir o Calendário: copie o link e vá em Ajustes → Apps → Calendário → Contas → Adicionar Conta → Outra → Adicionar Calendário Assinado, e cole.</p>
    <p class="oc-dica">Quem tiver o link vê os nomes da agenda. Não mande para ninguém.</p>
    ${A.agendaTrocar ? `<p class="oc-dica"><b>Gerar um link novo?</b> O link atual para de funcionar e o calendário assinado precisa ser apagado e assinado de novo.</p>
      <span class="oc-acoes oc-esq"><button class="oc-mini perigo" type="button" data-act="ocaagendanova">Gerar link novo</button>
      <button class="oc-mini" type="button" data-act="ocaagendatrocar">Cancelar</button></span>`
    : '<button class="oc-mini" type="button" data-act="ocaagendatrocar">Gerar um link novo (se o atual vazou)</button>'}
  </div>`;
}
const chipHora = (h) => `<span class="chip oc-chip-h" data-h="${h}">${h}<button type="button" class="oc-chip-x" data-act="ocahoradel" data-h="${h}" aria-label="Tirar ${h}">✕</button></span>`;
// Os dias inteiros bloqueados (de hoje em diante), juntando os seguidos num período só.
function periodosBloqueados(O) {
  const r = [];
  for (const d of O.bloqueios.filter((b) => !b.hora).map((b) => b.data).sort()) {
    const u = r[r.length - 1];
    if (u && somarDias(u.ate, 1) === d) u.ate = d; else r.push({ de: d, ate: d });
  }
  return r;
}
const diaMes = (d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const textoPeriodo = ({ de, ate }) => {
  const ano = (d) => (d.slice(0, 4) === agoraBR().data.slice(0, 4) ? '' : '/' + d.slice(0, 4));
  return de === ate ? diaMes(de) + ano(de) : `${diaMes(de)}${ano(de)} a ${diaMes(ate)}${ano(ate)}`;
};
function listaBloqueios(O) {
  const l = periodosBloqueados(O);
  if (!l.length) return '<p class="oc-dica">Nenhum dia inteiro bloqueado.</p>';
  return `<h3>Bloqueados</h3>${l.map((p) => `<div class="oc-bloq-lin"><span>${textoPeriodo(p)}</span>
    <button class="oc-mini" type="button" data-act="ocaperlivrar" data-de="${p.de}" data-ate="${p.ate}">Liberar</button></div>`).join('')}`;
}
function periodo(O) {
  const hoje = agoraBR().data;
  return `<form id="f-oraculo-periodo" class="oc-cfg" data-rascunho autocomplete="off">
    <p class="oc-dica">Fecha (ou reabre) para consultas todos os dias do período, como férias ou viagem. Consultas já marcadas continuam.</p>
    <div class="oc-cfg-lin"><label class="oc-campo">De<input type="date" id="oc-per-de" name="de" min="${hoje}" value="${hoje}" required></label>
      <label class="oc-campo">Até<input type="date" id="oc-per-ate" name="ate" min="${hoje}" value="${somarDias(hoje, 6)}" required></label></div>
    <span class="oc-acoes oc-esq"><button class="oc-mini perigo" type="button" data-act="ocaperiodo" data-b="1">Bloquear o período</button>
      <button class="oc-mini" type="button" data-act="ocaperiodo" data-b="0">Liberar o período</button></span>
    ${listaBloqueios(O)}
  </form>`;
}
function config(O) {
  const c = O.config;
  return `<form id="f-oraculo-cfg" class="oc-cfg" data-rascunho autocomplete="off">
    <div class="oc-campo">Horários de início das consultas
      <input type="hidden" name="horarios" value="${esc(c.horarios.join(', '))}">
      <div class="oc-horas-chips">${c.horarios.map(chipHora).join('')}</div>
      <small class="oc-dica">Cada consulta dura 1 hora: entre um horário e outro, pelo menos 1 hora (ex.: 14:30, 15:30, 17:00).</small>
      <span class="oc-hora-add"><input type="time" id="oc-cfg-nova" class="oc-in" aria-label="Novo horário"><button class="oc-mini" type="button" data-act="ocahoraadd">Adicionar</button></span></div>
    <fieldset class="oc-dias"><legend>Dias com consulta</legend>${SEMANA_CURTA.map((n, i) => `<label class="chip"><input type="checkbox" name="dias" value="${i}" ${c.dias.includes(i) ? 'checked' : ''}> ${n}</label>`).join('')}</fieldset>
    <div class="oc-cfg-lin"><label class="oc-campo">Limite por dia<input name="limiteDia" type="number" min="1" max="24" value="${c.limiteDia}"></label>
      <label class="oc-campo">Agenda aberta por (dias)<input name="diasFuturos" type="number" min="1" max="365" value="${c.diasFuturos}"></label></div>
    <div class="oc-cfg-lin"><label class="oc-campo">Valor da consulta (R$)<input name="valor" inputmode="decimal" value="${String(c.valor).replace('.', ',')}"></label>
      <label class="oc-campo">WhatsApp da casa<input name="contato" inputmode="tel" value="${esc(c.contato)}"></label></div>
    <button class="oc-sec" type="button" data-act="ocacfg">Salvar agenda</button>
  </form>`;
}

export function render() {
  const O = estado.oraculo;
  if (O === null) { carregarOraculo(); return '<div class="loading">Carregando a agenda…</div>'; }
  if (O.erro) return `<section class="panel"><div class="card"><p class="erro">${esc(O.erro)}</p><button class="btn" data-act="ocarecarregar">Tentar de novo</button></div></section>`;
  if (!O.veTodas) return '<section class="panel"><p class="muted">Só quem administra o Oráculo vê esta agenda.</p></section>';
  O.config = configOraculo(O.config);
  A.sem ||= agoraBR().data;
  return `<section class="panel oc-adm">
    <h2>Agenda do Oráculo</h2>
    ${abasVista()}
    <div class="oc-painel" id="oc-painel" role="tabpanel" aria-labelledby="oc-aba-${A.vista}">
    ${resumo(O)}
    ${calendario(O)}
    ${A.dia ? telaDia(O) : ''}
    ${O.admin ? `<div class="oc-adm-cfg">
      <label class="of-sw oc-pub"><input type="checkbox" role="switch" data-act="ocapub" ${O.publicado ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível para todos</b></label>
      <p class="oc-dica">${O.publicado ? 'Todos que entram no app veem a aba Oráculo e podem agendar.' : 'Desligado: só quem administra o Oráculo vê a aba.'}</p>
      ${avisos(O)}
      <button class="oc-sec" data-act="ocaagendaabrir" aria-expanded="${A.agendaAberta}">${A.agendaAberta ? 'Fechar a agenda do iPhone' : 'Ver a agenda no Calendário do iPhone'}</button>
      ${A.agendaAberta ? agendaCelular() : ''}
      <button class="oc-sec" data-act="ocaperabrir" aria-expanded="${A.periodo}">${A.periodo ? 'Fechar o bloqueio de período' : 'Bloquear um período (férias, viagem)'}</button>
      ${A.periodo ? periodo(O) : ''}
      <button class="oc-sec" data-act="ocacfgabrir" aria-expanded="${A.cfg}">${A.cfg ? 'Fechar a configuração' : 'Horários, dias e valor das consultas'}</button>
      ${A.cfg ? config(O) : ''}</div>` : ''}
    </div>
  </section>`;
}

// ---------- ações ----------
function base64Url(s) {
  const b = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
// A inscrição guarda a chave pública com que foi feita: trocada a chave na Vercel, o serviço de push recusa (403).
function mesmaChave(sub, chave) {
  const k = sub?.options?.applicationServerKey;
  if (!k) return true;   // navegador que não informa: não dá para saber, segue
  const a = new Uint8Array(k), b = base64Url(chave);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}
// Inscrição deste aparelho com a chave atual (refaz se era de uma chave antiga).
async function inscricaoValida(reg) {
  const atual = await reg.pushManager.getSubscription();
  if (atual && mesmaChave(atual, estado.oraculo.push)) return { sub: atual, refeita: false };
  if (atual) await atual.unsubscribe().catch(() => {});
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64Url(estado.oraculo.push) });
  return { sub, refeita: !!atual };
}
async function testarPush() {
  const d = { permissao: typeof Notification !== 'undefined' ? Notification.permission : 'indisponível', inscrito: false };
  A.pushDiag = d; A.pushTestando = true; avisar();
  try {
    if (d.permissao !== 'granted') return;
    const { sub, refeita } = await inscricaoValida(await navigator.serviceWorker.ready);
    Object.assign(d, { inscrito: true, refeita });
    const r = await acaoOraculo('pushTeste', { endpoint: sub.endpoint });
    if (r?.teste) d.envio = r.teste;
  } catch (e) {
    d.envio = { ok: false, status: -1, texto: String(e?.message || e) };
  } finally { A.pushTestando = false; avisar(); }
}
async function alternarPush() {
  const reg = await navigator.serviceWorker.ready;
  const atual = await reg.pushManager.getSubscription();
  if (estado.ocPush && atual) {
    await acaoOraculo('push', { endpoint: atual.endpoint, remover: true });
    await atual.unsubscribe().catch(() => {});
    estado.ocPush = false; A.pushDiag = null;
    toast('Avisos desligados neste aparelho.');
    return;
  }
  if ((await Notification.requestPermission()) !== 'granted') { toast('Sem permissão, o aparelho não mostra os avisos.'); avisar(); return; }
  const { sub } = await inscricaoValida(reg);
  if (await acaoOraculo('push', { endpoint: sub.endpoint })) { estado.ocPush = true; toast('Pronto: este aparelho avisa quando uma consulta for paga.'); }
}
// Já tem inscrição neste aparelho? (para o botão dizer Ligado/Desligar).
if (navigator.serviceWorker && 'PushManager' in globalThis) {
  navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => { if (s) { estado.ocPush = true; avisar(); } }).catch(() => {});
}
const guardarVista = (v) => { try { localStorage.setItem(VISTA_KEY, v); } catch { /* sem localStorage */ } return v; };
const rolarAoForm = () => setTimeout(() => document.getElementById('f-oraculo-ev')?.scrollIntoView({ block: 'center' }), 0);
// Abre o dia logo abaixo do calendário (a semana ou o mês acompanham o dia) e rola até ele.
const abrirDia = (d) => {
  Object.assign(A, { dia: d, sem: d, mesCal: d.slice(0, 7), form: null, aberta: null, cancelar: null, vista: A.vista === 'prox' ? guardarVista('sem') : A.vista });
  avisar();
  setTimeout(() => document.getElementById('oc-dia')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0);
};

export const cliques = {
  ocarecarregar: () => { estado.oraculo = null; avisar(); },
  ocasem: (el) => { A.sem = somarDias(A.sem, Number(el.dataset.v)); avisar(); },
  ocavista: (el) => { A.vista = guardarVista(el.dataset.v); if (A.vista === 'prox') Object.assign(A, { dia: null, form: null, aberta: null, cancelar: null }); A.mesCal = (A.dia || A.sem).slice(0, 7); avisar(); },
  ocamais: () => { A.proxDias += 14; avisar(); },
  ocaabrir: (el) => { abrirDia(el.dataset.d); if (el.dataset.id) { A.aberta = el.dataset.id; avisar(); } },
  ocatodas: () => { A.todasHoras = !A.todasHoras; avisar(); },
  ocaperabrir: () => { A.periodo = !A.periodo; avisar(); },
  ocaagendaabrir: async () => {
    A.agendaAberta = !A.agendaAberta; A.agendaTrocar = false; avisar();
    if (A.agendaAberta && !A.agenda) {
      const r = await acaoOraculo('agendaLink');
      if (r?.agendaChave) A.agenda = r.agendaChave; else A.agendaAberta = false;
      avisar();
    }
  },
  ocaagendacopiar: () => { navigator.clipboard?.writeText(linkAgenda(A.agenda)).then(() => toast('Link copiado.'), () => toast('Não deu para copiar.')); },
  ocaagendatrocar: () => { A.agendaTrocar = !A.agendaTrocar; avisar(); },
  ocaagendanova: async () => {
    const r = await acaoOraculo('agendaLink', { nova: true });
    if (r?.agendaChave) { Object.assign(A, { agenda: r.agendaChave, agendaTrocar: false }); toast('Link novo gerado. Assine de novo no iPhone.'); avisar(); }
  },
  ocaperiodo: async (el) => {
    const f = el.closest('form');
    if (!f.reportValidity()) return;
    const v = Object.fromEntries(new FormData(f));
    if (v.ate < v.de) { toast('O fim do período precisa ser depois do começo.'); return; }
    const bloquear = el.dataset.b === '1';
    if (!confirm(bloquear ? `Bloquear para consultas todos os dias de ${diaMes(v.de)} a ${diaMes(v.ate)}? As consultas já marcadas continuam.`
      : `Liberar para consultas todos os dias de ${diaMes(v.de)} a ${diaMes(v.ate)}?`)) return;
    if (await acaoOraculo('bloquearPeriodo', { de: v.de, ate: v.ate, bloquear })) {
      f.reset();
      toast(bloquear ? 'Período bloqueado para consultas.' : 'Período liberado para consultas.');
      avisar();
    }
  },
  ocaperlivrar: async (el) => {
    const { de, ate } = el.dataset;
    if (!confirm(`Liberar ${textoPeriodo({ de, ate })} para consultas?`)) return;
    if (await acaoOraculo('bloquearPeriodo', { de, ate, bloquear: false })) toast('Período liberado para consultas.');
  },
  ocahoraadd: (el) => {
    const f = el.closest('form'), nova = f.querySelector('#oc-cfg-nova');
    const h = nova.value, campo = f.elements.horarios;
    if (!/^\d\d:\d\d$/.test(h)) { toast('Escolha o horário.'); return; }
    const lista = campo.value.split(/[,;\s]+/).filter(Boolean);
    if (lista.includes(h)) { toast('Este horário já está na lista.'); return; }
    const encosta = lista.filter((x) => Math.abs(minutos(x) - minutos(h)) < DURACAO_MIN);
    if (encosta.length) { toast(`${h} encosta em ${encosta.join(' e ')} (cada consulta dura 1 hora). Tire ${encosta.length > 1 ? 'esses horários' : 'esse horário'} primeiro ou escolha outro.`); return; }
    lista.push(h);
    lista.sort();
    campo.value = lista.join(', ');
    f.querySelector('.oc-horas-chips').innerHTML = lista.map(chipHora).join('');
    nova.value = '';
  },
  ocahoradel: (el) => {
    const f = el.closest('form'), campo = f.elements.horarios;
    const lista = campo.value.split(/[,;\s]+/).filter((h) => h && h !== el.dataset.h);
    if (!lista.length) { toast('Deixe ao menos um horário.'); return; }
    campo.value = lista.join(', ');
    f.querySelector('.oc-horas-chips').innerHTML = lista.map(chipHora).join('');
  },
  ocamesnav: (el) => { A.mesCal = mesMais(A.mesCal, Number(el.dataset.v)); avisar(); },
  ocadia: (el) => (el.dataset.d === A.dia ? cliques.ocavoltar() : abrirDia(el.dataset.d)),
  ocavoltar: () => { limpar(); avisar(); },
  ocadiamais: (el) => abrirDia(somarDias(A.dia, Number(el.dataset.v))),
  ocaconsulta: (el) => { A.aberta = A.aberta === el.dataset.id ? null : el.dataset.id; A.cancelar = null; avisar(); },
  ocanovo: (el) => { A.form = { data: A.dia, inicio: el.dataset.h, fim: maisHora(el.dataset.h) }; avisar(); rolarAoForm(); },
  ocaev: (el) => {
    const e = (estado.oraculo.eventos || []).find((x) => x.id === el.dataset.id);
    if (!e) return;
    A.form = { ...e };
    avisar();
    rolarAoForm();
  },
  ocaevfechar: () => { A.form = null; avisar(); },
  ocaevsalvar: async (el) => {
    const f = el.closest('form');
    if (!f.reportValidity()) return;
    const v = Object.fromEntries(new FormData(f));
    if (A.salvandoEv) return;
    if (!confirm(`${A.form?.id ? 'Salvar a alteração do compromisso' : 'Criar o compromisso'} de ${v.nome.trim()}, ${dataLonga(A.dia)}, das ${v.inicio} às ${v.fim}?`)) return;
    // Trava enquanto grava: dois toques seguidos não criam o compromisso duas vezes.
    A.salvandoEv = true;
    try {
      const r = await acaoOraculo('evento', { id: A.form?.id, data: A.dia, inicio: v.inicio, fim: v.fim, nome: v.nome, telefone: v.telefone, nota: v.nota });
      if (r) { f.reset(); A.form = null; toast('Compromisso salvo.'); avisar(); }
    } finally { A.salvandoEv = false; }
  },
  ocaevexcluir: async (el) => {
    if (!confirm('Excluir este compromisso?')) return;
    if (await acaoOraculo('eventoExcluir', { id: el.dataset.id })) { A.form = null; toast('Compromisso excluído.'); avisar(); }
  },
  ocabloq: (el) => {
    const { data, hora } = el.dataset, bloquear = el.dataset.b === '1';
    const quando = hora ? `o horário das ${hora} de ${dataLonga(data)}` : `${dataLonga(data)} (o dia todo)`;
    if (!confirm(`${bloquear ? 'Bloquear' : 'Liberar'} ${quando} para consultas?`)) return;
    return acaoOraculo('bloquear', { data, hora, bloquear });
  },
  ocacancelarsim: (el) => { A.cancelar = el.dataset.id; avisar(); },
  ocacancelarnao: () => { A.cancelar = null; avisar(); },
  ocacancelar: async (el) => {
    const r = await acaoOraculo('cancelar', { id: el.dataset.id, motivo: document.getElementById('oc-motivo')?.value || '' });
    if (r) { Object.assign(A, { cancelar: null, aberta: null, cancelada: r.cancelada }); avisar(); window.scrollTo(0, 0); }
  },
  ocacopiarmsg: () => { navigator.clipboard?.writeText(A.cancelada?.mensagem || '').then(() => toast('Mensagem copiada.'), () => toast('Não deu para copiar.')); },
  ocafecharmsg: () => { A.cancelada = null; avisar(); },
  ocapresresp: (el) => {
    const aceitar = el.dataset.aceitar === '1', valor = document.getElementById('oc-taxa-' + el.dataset.id)?.value;
    if (aceitar && !String(valor ?? '').trim()) { toast('Informe o valor da taxa do presencial.'); return; }
    if (!confirm(aceitar ? `Aceitar o atendimento presencial com taxa de R$ ${String(valor).trim()}? O cliente recebe o link para pagar.` : 'Recusar o pedido de atendimento presencial?')) return;
    return acaoOraculo('responderPresencial', { id: el.dataset.id, aceitar, valor });
  },
  ocacfgabrir: () => { A.cfg = !A.cfg; avisar(); },
  ocacfg: async (el) => {
    const f = el.closest('form');
    const fd = new FormData(f);
    const config = {
      horarios: String(fd.get('horarios')).split(/[,;\s]+/).filter(Boolean).map((h) => (/^\d:\d\d$/.test(h) ? '0' + h : h)),
      dias: fd.getAll('dias').map(Number), limiteDia: Number(fd.get('limiteDia')), diasFuturos: Number(fd.get('diasFuturos')),
      valor: fd.get('valor'), contato: fd.get('contato'),
    };
    const v = validarConfig(config);
    if (v.erro) { toast(v.erro); return; }
    if (!confirm('Salvar a agenda? Os novos horários, dias e valor valem na hora para quem for agendar.')) return;
    if (await acaoOraculo('config', { config })) { f.reset(); toast('Agenda salva.'); }
  },
  ocapushteste: () => testarPush(),
  ocapushfechar: () => { A.pushDiag = null; avisar(); },
  ocapush: () => (confirm(estado.ocPush ? 'Desligar os avisos de consulta paga neste aparelho?' : 'Ligar os avisos de consulta paga neste aparelho?') ? alternarPush() : Promise.resolve()).catch((e) => { toast('Não deu para ligar os avisos: ' + (e?.message || e)); avisar(); }),
};
export const mudancas = {
  ocapub: async (el) => {
    if (!confirm(el.checked ? 'Deixar o Oráculo visível para todos? Quem entra no app passa a ver a aba e pode agendar.'
      : 'Esconder o Oráculo? Só quem administra vai ver a aba; ninguém mais agenda.')) { el.checked = !el.checked; return; }
    const r = await acaoOraculo('publicar', { publicado: el.checked });
    if (r) toast(r.publicado ? 'O Oráculo está visível para todos.' : 'O Oráculo ficou visível só para quem administra.');
  },
};
