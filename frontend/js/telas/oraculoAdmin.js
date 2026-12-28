// Sub-aba Admin do Oráculo: a agenda de quem administra (o cliente fica em oraculo.js; os mesmos dados, estado.oraculo).
// No topo, o resumo (hoje, os próximos 7 dias e as pendências). Quatro vistas: Próximos (a lista dos próximos dias, o padrão),
// Semana (como a faixa da aba Gira), Mês e Horários (só quem edita: o horário de consulta de cada dia da semana, com pausas); no calendário, cada dia leva pontos por tipo (consulta paga, aguardando,
// compromisso) e o número de horários livres; lotado e bloqueado mudam a cor do dia. Tocar num dia abre o dia abaixo do
// calendário: os horários de consulta (um toque abre ou fecha), as pausas e o que está marcado; ＋ Compromisso (ou o ＋ de cada hora,
// com Mostrar todas as horas) cria um compromisso (início, fim, nome, telefone e anotação). Abaixo: Visível para todos,
// o aviso no celular, a agenda no Calendário do iPhone (link assinado), Bloquear um período e a configuração da agenda. Quem tem só o Ver do Oráculo vê a agenda, sem mudar nada.

import { estado, carregarOraculo, acaoOraculo, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { calendarioMes, mesMais } from '../calendario.js';
import {
  configOraculo, agoraBR, somarDias, diaDaSemana, horariosDoDia, SEMANA_CURTA, MESES, STATUS, moeda, dataLonga, linkWhats, maisHora, mensagemLembrete,
  validarConfig, validarSemana, semanaDe, horariosDoTurno, horariosDaData, encosta, encostaConsulta, cruza, fimConsulta, textoDuracao, somarMin, trocarHora, comDuracao,
} from '/shared/oraculo.js';

if (!document.querySelector('link[data-oraculo]')) {
  const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/css/oraculo.css' });
  l.dataset.oraculo = '';
  document.head.append(l);
}

// vista: 'prox' (lista dos próximos dias), 'sem', 'mes' ou 'hor' (horários da semana); proxDias: quantos dias a lista mostra; todasHoras: a grade do dia com todas as horas.
const VISTA_KEY = 'sortmediuns:oraculoVista';
const vistaSalva = () => { try { return localStorage.getItem(VISTA_KEY); } catch { return null; } };
// hora: { de, para } do horário da semana em edição (de null: novo); semana e duracao: o rascunho dos horários (null = igual ao salvo); semDia: o dia da semana aberto nele; novo: { tipo: 'pausa' | 'hora', inicio, fim } em
// preenchimento no dia; desfazer: { txt, op, dados } da última mudança de horário.
const A = { hora: null, semana: null, duracao: null, semDia: null, novo: null, desfazer: null, gravando: false, vista: ['prox', 'sem', 'mes', 'hor'].includes(vistaSalva()) ? vistaSalva() : 'prox', proxDias: 14, sem: null, mesCal: null, dia: null, form: null, aberta: null, cancelar: null, cancelada: null, cfg: false, periodo: false, todasHoras: false, agendaAberta: false, agenda: null, agendaTrocar: false, pushDiag: null, pushTestando: false };
export function limpar() { Object.assign(A, { dia: null, form: null, aberta: null, cancelar: null, cancelada: null, novo: null, desfazer: null }); }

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
const VISTAS = [['prox', 'Próximos'], ['sem', 'Semana'], ['mes', 'Mês'], ['hor', 'Horários']];
const abasVista = (O) => `<div class="oc-vistas" role="tablist" aria-label="Vista da agenda">${VISTAS.filter(([v]) => v !== 'hor' || O.admin).map(([v, t]) => `<button type="button" role="tab" id="oc-aba-${v}" aria-controls="oc-painel" class="oc-vista${A.vista === v ? ' sel' : ''}" data-act="ocavista" data-v="${v}" aria-selected="${A.vista === v}" tabindex="${A.vista === v ? 0 : -1}">${t}</button>`).join('')}</div>`;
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

// ---------- horários da semana ----------
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
// De 15 em 15 minutos, das 6h à meia-noite; o valor atual entra mesmo fora disso.
function selHora(v, act, rotulo, extra = '', passo = 15) {
  const l = Array.from({ length: 1080 / passo + 1 }, (_, i) => somarMin('06:00', i * passo));
  if (!l.includes(v)) { l.push(v); l.sort(); }
  return `<select class="oc-in oc-sel" data-act="${act}" ${extra} aria-label="${rotulo}">${l.map((h) => `<option ${h === v ? 'selected' : ''}>${h}</option>`).join('')}</select>`;
}
const linhaPausa = (p, i, act, actX) => `<div class="oc-pausa"><span class="oc-pausa-t">Pausa</span>
  ${selHora(p.inicio, act, 'Início da pausa', `data-i="${i}" data-k="inicio"`)}<span>às</span>${selHora(p.fim, act, 'Fim da pausa', `data-i="${i}" data-k="fim"`)}
  <button type="button" class="oc-x" data-act="${actX}" data-i="${i}" aria-label="Tirar a pausa das ${p.inicio}">✕</button></div>`;
// Troca o começo ou o fim: o começo leva a duração junto; o fim nunca fica antes do começo.
function mudarFaixa(p, k, v, levar = true) {
  if (k === 'fim') { p.fim = v; if (p.inicio >= v) p.inicio = somarMin(v, -60); return; }
  const dur = levar ? (Date.parse(`2000-01-01T${p.fim === '24:00' ? '23:59' : p.fim}`) - Date.parse(`2000-01-01T${p.inicio}`)) / 60000 : 0;
  p.inicio = v === '24:00' ? '23:45' : v;
  if (levar) p.fim = somarMin(p.inicio, Math.max(15, dur)); else if (p.fim <= p.inicio) p.fim = somarMin(p.inicio, 60);
}
// Pausa sugerida: 1 hora depois da última pausa ou no segundo horário do dia.
function pausaSugerida(pausas, horarios) {
  const ult = pausas.length ? somarMin(pausas[pausas.length - 1].fim, 60) : horarios[1] || horarios[0] || '12:00';
  const inicio = ult > '23:00' ? '23:00' : ult;
  return { inicio, fim: somarMin(inicio, 60) };
}
const editorHora = () => `<div class="oc-novo"><div class="oc-pausa"><span class="oc-pausa-t">${A.hora.de ? 'Mudar para' : 'Incluir'}</span>${selHora(A.hora.para, 'ochhoram', 'Horário', '', 5)}</div>
  <span class="oc-acoes">${A.hora.de ? '<button type="button" class="oc-mini perigo" data-act="ochhorax">Tirar</button>' : ''}<button type="button" class="oc-mini" data-act="ochhorafecha">Cancelar</button>
    <button type="button" class="oc-mini primario" data-act="ochhoraok">${A.hora.de ? 'Alterar' : 'Incluir'}</button></span></div>`;
const barraDesfazer = () => `<div class="oc-desf" aria-live="polite">${A.desfazer ? `<span>${esc(A.desfazer.txt)}</span><button type="button" class="oc-mini" data-act="ocadesfazer">Desfazer</button>` : ''}</div>`;
const DURACOES = [15, 20, 30, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 240];
const duracaoAtual = () => A.duracao ?? estado.oraculo.config.duracao;
const mudouSemana = (O) => duracaoAtual() !== O.config.duracao || (!!A.semana && JSON.stringify(A.semana) !== JSON.stringify(semanaDe(O.config)));
function telaHorarios(O) {
  const S = A.semana ||= semanaDe(O.config);
  if (A.semDia === null) A.semDia = Math.max(0, S.findIndex(Boolean));
  const t = S[A.semDia];
  const dur = duracaoAtual();
  const lista = horariosDoTurno(t, dur);
  const descansos = t ? [...new Set([0, 10, 15, 30, 60, t.descanso])].sort((a, b) => a - b) : [];
  const hoje = agoraBR().data;
  const datas = Object.keys(O.config.datas).filter((d) => d >= hoje).sort();
  return `<div class="oc-hor">
    <label class="oc-hor-cab oc-hor-dur"><span>Duração da consulta</span><select class="oc-in oc-sel" data-act="ochduracao">${[...new Set([...DURACOES, dur])].sort((a, b) => a - b)
    .map((n) => `<option value="${n}" ${n === dur ? 'selected' : ''}>${textoDuracao(n)}</option>`).join('')}</select></label>
    <div class="oc-hor-dias">${SEMANA_CURTA.map((n, i) => `<button type="button" class="oc-hor-d${i === A.semDia ? ' sel' : ''}${S[i] ? '' : ' off'}" data-act="ochdia" data-i="${i}" aria-pressed="${i === A.semDia}" aria-label="${DIAS[i]}${S[i] ? '' : ', não atende'}">${n}</button>`).join('')}</div>
    <div class="oc-hor-cab"><h3>${DIAS[A.semDia]}</h3>
      <label class="of-sw"><input type="checkbox" role="switch" data-act="ochatende" ${t ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span>Atende</label></div>
    ${t ? `<div class="oc-pausa turno"><span class="oc-pausa-t">Das</span>${selHora(t.inicio, 'ochturno', 'Começa', 'data-k="inicio"')}<span>às</span>${selHora(t.fim, 'ochturno', 'Termina', 'data-k="fim"')}</div>
    ${t.pausas.map((p, i) => linhaPausa(p, i, 'ochpausam', 'ochpausax')).join('')}
    <button type="button" class="oc-sec" data-act="ochpausa">＋ Pausa</button>
    <div><p class="oc-dica">Descanso entre consultas</p><div class="oc-seg">${descansos.map((n) => `<button type="button" class="${!t.horas && t.descanso === n ? 'sel' : ''}" data-act="ochdesc" data-n="${n}" aria-pressed="${!t.horas && t.descanso === n}">${n ? n + ' min' : 'Sem'}</button>`).join('')}</div></div>
    <div><p class="oc-dica">O cliente vê ${lista.length} horário${lista.length === 1 ? '' : 's'}${lista.length > O.config.limiteDia ? ` (limite de ${O.config.limiteDia} consultas por dia)` : ''}</p>
      <div class="oc-hor-l">${lista.map((h) => `<button type="button" class="h${A.hora?.de === h ? ' sel' : ''}" data-act="ochhora" data-h="${h}" aria-label="Alterar o horário das ${h}">${h}</button>`).join('')}<button type="button" data-act="ochhoranova" aria-label="Incluir um horário">＋</button></div>
      ${A.hora ? editorHora() : lista.length ? '<p class="oc-dica oc-hor-dica">Toque num horário para alterar.</p>' : `<p class="oc-dica oc-hor-dica">Não cabe nenhuma consulta de ${textoDuracao(dur)}.</p>`}
      ${t.horas && !A.hora ? '<button type="button" class="oc-link" data-act="ochrecalc">Recalcular pelo começo, fim e descanso</button>' : ''}</div>
    <button type="button" class="oc-sec" data-act="ochcopiar">Copiar para os outros dias</button>` : '<p class="oc-dica">Sem consultas neste dia da semana.</p>'}
    ${mudouSemana(O) ? `<div class="oc-hor-salvar"><button type="button" class="oc-mini" data-act="ochdescartar">Descartar</button>
      <button type="button" class="oc-mini primario" data-act="ochsalvar">Salvar horários</button></div>` : ''}
    ${barraDesfazer()}
    ${datas.length ? `<div><p class="oc-dica">Dias com horário diferente da semana</p><div class="oc-hor-l datas">${datas.map((d) => `<button type="button" data-act="ocaabrir" data-d="${d}">${SEMANA_CURTA[diaDaSemana(d)]} ${diaMes(d)}</button>`).join('')}</div></div>` : ''}
    <p class="oc-dica">Para mudar uma data só, abra o dia em Semana ou Mês. Consultas já marcadas continuam, com a duração que tinham.</p>
  </div>`;
}

// ---------- dia na tela toda ----------
const ajusteDe = (O, d) => structuredClone(O.config.datas[d] || { pausas: [], extras: [] });
// Sugestão para o ＋ Horário: a primeira hora cheia que não encosta em nada do dia.
function horaExtra(O, d) {
  const dur = O.config.duracao, usados = horariosDaData(O.config, d), cons = consultasDo(O, d);
  const agora = agoraBR();
  for (let h = 9; h <= 22; h++) {
    const hh = `${String(h).padStart(2, '0')}:00`;
    if (!(d === agora.data && hh <= agora.hora) && !usados.some((x) => encosta(x, hh, dur)) && !cons.some((c) => encostaConsulta(hh, dur, c)) && !eventosDo(O, d).some((e) => cruza(hh, dur, e))) return hh;
  }
  return '09:00';
}
function formNovo() {
  const n = A.novo;
  if (!n) return '';
  return `<div class="oc-novo"><div class="oc-pausa"><span class="oc-pausa-t">${n.tipo === 'pausa' ? 'Pausa' : 'Abrir às'}</span>${selHora(n.inicio, 'ocanovom', n.tipo === 'pausa' ? 'Início da pausa' : 'Horário', 'data-k="inicio"')}
    ${n.tipo === 'pausa' ? `<span>às</span>${selHora(n.fim, 'ocanovom', 'Fim da pausa', 'data-k="fim"')}` : ''}</div>
    <span class="oc-acoes"><button type="button" class="oc-mini" data-act="ocanovox">Cancelar</button><button type="button" class="oc-mini primario" data-act="ocanovook">${n.tipo === 'pausa' ? 'Criar pausa' : 'Abrir horário'}</button></span></div>`;
}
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
  const tomada = (hh) => evs.some((e) => e.inicio < maisHora(hh) && e.fim > hh) || cons.some((c) => encostaConsulta(hh, 60, c));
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
  const horarios = horariosDaData(cfg, d);
  const aj = ajusteDe(O, d);
  const mexe = O.admin && d >= agora.data;
  // Grade das 8h às 20h, alargada para caber o que estiver fora disso.
  const horas = [...cons.map((c) => c.hora), ...evs.map((e) => e.inicio), ...horarios, ...aj.pausas.map((p) => p.inicio)].map((h) => Number(h.slice(0, 2)));
  const de = Math.min(8, ...horas), ate = Math.max(20, ...horas);
  const linhas = [];
  const ocupaEv = (hc) => evs.some((e) => cruza(hc, cfg.duracao, e));
  const limite = cons.filter((c) => c.status !== 'cancelada').length >= cfg.limiteDia;
  for (let h = de; h <= ate; h++) {
    const hh = String(h).padStart(2, '0');
    const naHora = (x) => x.slice(0, 2) === hh;
    const itens = [
      ...cons.filter((c) => naHora(c.hora)).map((c) => ({ t: c.hora, html: `<button class="oc-g-item cons st-${c.status}${A.aberta === c.id ? ' aberto' : ''}" data-act="ocaconsulta" data-id="${c.id}" aria-expanded="${A.aberta === c.id}">
          <b>${c.hora}–${fimConsulta(c)}</b> ${esc(c.nome || '(sem nome)')}<span class="oc-tag">${esc(rotulo(c))}</span>${c.presencial === 'pago' ? '<span class="oc-tag pres">presencial</span>' : ''}</button>${A.aberta === c.id ? detalheConsulta(O, c) : ''}` })),
      ...evs.filter((e) => naHora(e.inicio)).map((e) => ({ t: e.inicio, html: `<button class="oc-g-item ev" data-act="ocaev" data-id="${e.id}">
          <b>${e.inicio}–${e.fim}</b> ${esc(e.nome)}${e.telefone ? ` · ${esc(e.telefone)}` : ''}${e.nota ? `<small>${esc(e.nota)}</small>` : ''}</button>` })),
    ];
    // Horários de consulta desta hora ainda sem ninguém: um toque fecha ou abre. A pausa e o compromisso mandam no horário que encostam.
    if (!bloqDia) {
      for (const hc of horarios.filter((x) => naHora(x) && !cons.some((c) => c.status !== 'conflito' && encostaConsulta(x, cfg.duracao, c)))) {
        const bloq = O.bloqueios.some((b) => b.data === d && b.hora === hc);
        const passou = d < agora.data || (d === agora.data && hc <= agora.hora);
        const ev = !bloq && ocupaEv(hc);
        const pausa = aj.pausas.some((p) => cruza(hc, cfg.duracao, p));
        const extra = aj.extras.includes(hc);
        const toca = mexe && !passou && !ev && !pausa;
        const txt = passou ? 'Horário passou' : bloq ? 'Fechado' : ev ? 'Ocupado por compromisso' : pausa ? 'Em pausa' : limite ? 'Dia no limite de consultas' : 'Livre';
        const cls = `oc-g-item vaga${passou ? '' : bloq ? ' bloq' : ev || pausa || limite ? ' ocup' : ' livre'}`;
        const dentro = `<b>${hc}</b> ${txt}${extra ? '<span class="oc-tag">só neste dia</span>' : ''}`;
        itens.push({ t: hc, html: `<div class="oc-vaga-l">${toca
          ? `<button type="button" class="${cls}" data-act="ocabloq" data-data="${d}" data-hora="${hc}" data-b="${bloq ? 0 : 1}">${dentro}<span class="oc-vaga-a">${bloq ? 'Abrir' : 'Fechar'}</span></button>`
          : `<span class="${cls}">${dentro}</span>`}${extra && mexe ? `<button type="button" class="oc-x" data-act="ocaextrax" data-h="${hc}" aria-label="Tirar o horário das ${hc}">✕</button>` : ''}</div>` });
      }
      aj.pausas.forEach((p, i) => { if (naHora(p.inicio)) itens.push({ t: p.inicio, html: mexe ? linhaPausa(p, i, 'ocapausam', 'ocapausax') : `<span class="oc-g-item vaga ocup"><b>${p.inicio}–${p.fim}</b> Pausa</span>` }); });
    }
    itens.sort((a, b) => a.t.localeCompare(b.t));
    // Grade enxuta: só as horas com algo (consulta, compromisso ou horário de consulta); Mostrar todas as horas devolve o ＋ de cada hora.
    if (!itens.length && !A.todasHoras) continue;
    if (!A.todasHoras) { linhas.push(...itens.map((x) => x.html)); continue; }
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
    ${bloqDia ? '<p class="oc-dica">Dia fechado para consultas.</p>' : !horarios.length ? `<p class="oc-dica">Sem horário de consulta neste dia.${mexe ? ' O ＋ Horário abre só nesta data.' : ''}</p>` : ''}
    ${mexe ? `<div class="oc-dia-ac">${bloqDia ? '' : '<button type="button" class="oc-mini" data-act="ocanovopausa">＋ Pausa</button><button type="button" class="oc-mini" data-act="ocanovohora">＋ Horário</button>'}
      <button type="button" class="oc-mini" data-act="ocabloq" data-data="${d}" data-hora="" data-b="${bloqDia ? 0 : 1}">${bloqDia ? 'Abrir o dia' : 'Fechar o dia'}</button></div>${bloqDia ? '' : formNovo()}${barraDesfazer()}` : ''}
    ${O.admin ? `<span class="oc-acoes oc-esq"><button class="oc-mini primario" data-act="ocanovo" data-h="${novaHora(d, evs, cons)}">＋ Compromisso</button>
      <button class="oc-mini" data-act="ocatodas" aria-pressed="${A.todasHoras}">${A.todasHoras ? 'Mostrar só o que importa' : 'Mostrar todas as horas'}</button></span>` : ''}
    ${A.form && A.form.data === d ? formEvento() : ''}
    <div class="oc-grade-dia${A.todasHoras ? '' : ' enxuta'}">${linhas.join('') || '<p class="oc-dica">Nada neste dia.</p>'}</div>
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
    <div class="oc-cfg-lin"><label class="oc-campo">Limite por dia<input name="limiteDia" type="number" min="1" max="24" value="${c.limiteDia}"></label>
      <label class="oc-campo">Agenda aberta por (dias)<input name="diasFuturos" type="number" min="1" max="365" value="${c.diasFuturos}"></label></div>
    <div class="oc-cfg-lin"><label class="oc-campo">Valor da consulta (R$)<input name="valor" inputmode="decimal" value="${String(c.valor).replace('.', ',')}"></label>
      <label class="oc-campo">WhatsApp da casa<input name="contato" inputmode="tel" value="${esc(c.contato)}"></label></div>
    <button class="oc-sec" type="button" data-act="ocacfg">Salvar</button>
  </form>`;
}

export function render() {
  const O = estado.oraculo;
  if (O === null) { carregarOraculo(); return '<div class="loading">Carregando a agenda…</div>'; }
  if (O.erro) return `<section class="panel"><div class="card"><p class="erro">${esc(O.erro)}</p><button class="btn" data-act="ocarecarregar">Tentar de novo</button></div></section>`;
  if (!O.veTodas) return '<section class="panel"><p class="muted">Só quem administra o Oráculo vê esta agenda.</p></section>';
  O.config = configOraculo(O.config);
  A.sem ||= agoraBR().data;
  if (A.vista === 'hor' && !O.admin) A.vista = 'prox';
  return `<section class="panel oc-adm">
    <h2>Agenda do Oráculo</h2>
    ${abasVista(O)}
    <div class="oc-painel" id="oc-painel" role="tabpanel" aria-labelledby="oc-aba-${A.vista}">
    ${A.vista === 'hor' ? telaHorarios(O) : resumo(O) + calendario(O)}
    ${A.dia ? telaDia(O) : ''}
    ${O.admin ? `<div class="oc-adm-cfg">
      <label class="of-sw oc-pub"><input type="checkbox" role="switch" data-act="ocapub" ${O.publicado ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível para todos</b></label>
      <p class="oc-dica">${O.publicado ? 'Todos que entram no app veem a aba Oráculo e podem agendar.' : 'Desligado: só quem administra o Oráculo vê a aba.'}</p>
      ${avisos(O)}
      <button class="oc-sec" data-act="ocaagendaabrir" aria-expanded="${A.agendaAberta}">${A.agendaAberta ? 'Fechar a agenda do iPhone' : 'Ver a agenda no Calendário do iPhone'}</button>
      ${A.agendaAberta ? agendaCelular() : ''}
      <button class="oc-sec" data-act="ocaperabrir" aria-expanded="${A.periodo}">${A.periodo ? 'Fechar o bloqueio de período' : 'Bloquear um período (férias, viagem)'}</button>
      ${A.periodo ? periodo(O) : ''}
      <button class="oc-sec" data-act="ocacfgabrir" aria-expanded="${A.cfg}">${A.cfg ? 'Fechar a configuração' : 'Valor, limite por dia e WhatsApp'}</button>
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
  Object.assign(A, { dia: d, sem: d, mesCal: d.slice(0, 7), form: null, aberta: null, cancelar: null, novo: null, desfazer: null, vista: A.vista === 'prox' || A.vista === 'hor' ? guardarVista('sem') : A.vista });
  avisar();
  setTimeout(() => document.getElementById('oc-dia')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0);
};

const ordenar = (l) => l.sort((a, b) => a.inicio.localeCompare(b.inicio));
// Grava uma mudança de horário e guarda como desfazer (null: nada a desfazer). Trava enquanto grava.
async function gravar(op, dados, desfazer) {
  if (A.gravando) return null;
  A.gravando = true;
  try {
    const r = await acaoOraculo(op, dados);
    if (r) { A.desfazer = desfazer; A.novo = null; }
    return r;
  } finally { A.gravando = false; avisar(); }
}
const gravarAjuste = (aj, txt) => {
  const data = A.dia;
  return gravar('dia', { data, ...aj }, { txt, op: 'dia', dados: { data, ...ajusteDe(estado.oraculo, data) } });
};

export const cliques = {
  ocarecarregar: () => { estado.oraculo = null; avisar(); },
  ocasem: (el) => { A.sem = somarDias(A.sem, Number(el.dataset.v)); avisar(); },
  ocavista: (el) => { A.vista = guardarVista(el.dataset.v); A.desfazer = null; if (A.vista === 'prox' || A.vista === 'hor') Object.assign(A, { dia: null, form: null, aberta: null, cancelar: null, novo: null }); A.mesCal = (A.dia || A.sem).slice(0, 7); avisar(); },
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
  ochdia: (el) => { A.semDia = Number(el.dataset.i); A.hora = null; avisar(); },
  ochhora: (el) => { const h = el.dataset.h; A.hora = A.hora?.de === h ? null : { de: h, para: h }; avisar(); },
  ochhoranova: () => {
    const t = A.semana[A.semDia], l = horariosDoTurno(t, duracaoAtual()), ult = l[l.length - 1];
    A.hora = { de: null, para: ult ? somarMin(ult, Math.max(60, duracaoAtual())) : t.inicio };
    avisar();
  },
  ochhorafecha: () => { A.hora = null; avisar(); },
  ochhorax: () => {
    const t = A.semana[A.semDia], l = (t.horas || horariosDoTurno(t, duracaoAtual())).filter((h) => h !== A.hora.de);
    if (!l.length) { toast('É o único horário do dia. Para não atender, desligue o Atende.'); return; }
    t.horas = l; A.hora = null; avisar();
  },
  ochhoraok: () => {
    const { de, para } = A.hora;
    if (de === para) { A.hora = null; avisar(); return; }
    const r = trocarHora(A.semana[A.semDia], duracaoAtual(), de, para);
    if (r.erro) { toast(r.erro); return; }
    A.semana[A.semDia] = r.turno; A.hora = null;
    if (r.empurrados) toast('Os horários seguintes foram empurrados para não se encontrarem.');
    avisar();
  },
  ochrecalc: () => { delete A.semana[A.semDia].horas; avisar(); },
  ochpausa: () => { A.hora = null; const t = A.semana[A.semDia]; t.pausas.push(pausaSugerida(t.pausas, horariosDoTurno(t, duracaoAtual()))); ordenar(t.pausas); avisar(); },
  ochpausax: (el) => { A.semana[A.semDia].pausas.splice(Number(el.dataset.i), 1); avisar(); },
  ochdesc: (el) => { const t = A.semana[A.semDia]; t.descanso = Number(el.dataset.n); delete t.horas; A.hora = null; avisar(); },
  ochcopiar: () => {
    const t = A.semana[A.semDia];
    A.semana = A.semana.map((x) => (x ? structuredClone(t) : null));
    toast(`${DIAS[A.semDia]} copiada para os dias em que atende. Falta salvar.`.replace(/^(Domingo|Sábado) copiada/, '$1 copiado'));
    avisar();
  },
  ochdescartar: () => { A.semana = A.duracao = A.hora = null; avisar(); },
  ochsalvar: async () => {
    const duracao = duracaoAtual(), v = validarSemana(A.semana, duracao);
    if (v.erro) { toast(v.erro); return; }
    const { semana, duracao: antes } = estado.oraculo.config;
    if (await gravar('semana', { semana: v.semana, duracao }, { txt: 'Horários da semana salvos.', op: 'semana', dados: { semana, duracao: antes } })) { A.semana = A.duracao = null; avisar(); }
  },
  ocadesfazer: async () => {
    const u = A.desfazer;
    if (u && await gravar(u.op, u.dados, null)) { if (u.op === 'semana') A.semana = A.duracao = null; toast('Desfeito.'); avisar(); }
  },
  ocanovopausa: () => { const O = estado.oraculo; A.novo = { tipo: 'pausa', ...pausaSugerida(ajusteDe(O, A.dia).pausas, horariosDaData(O.config, A.dia)) }; avisar(); },
  ocanovohora: () => { A.novo = { tipo: 'hora', inicio: horaExtra(estado.oraculo, A.dia) }; avisar(); },
  ocanovox: () => { A.novo = null; avisar(); },
  ocanovook: () => {
    const O = estado.oraculo, d = A.dia, n = A.novo, aj = ajusteDe(O, d);
    if (n.tipo === 'pausa') {
      aj.pausas.push({ inicio: n.inicio, fim: n.fim });
      return gravarAjuste(aj, `Pausa das ${n.inicio} às ${n.fim} criada.`);
    }
    const h = n.inicio, dur = O.config.duracao, cons = consultasDo(O, d).find((c) => c.status !== 'conflito' && encostaConsulta(h, dur, c));
    if (h > somarMin('24:00', -dur)) { toast(`O último horário possível é ${somarMin('24:00', -dur)}.`); return; }
    if (cons) { toast(`${h} encosta na consulta das ${cons.hora}. Escolha outro.`); return; }
    if (eventosDo(O, d).some((e) => cruza(h, dur, e))) { toast(`${h} encosta num compromisso. Escolha outro.`); return; }
    if (aj.pausas.some((p) => cruza(h, dur, p))) { toast(`${h} cai numa pausa. Tire a pausa ou escolha outro.`); return; }
    const fechado = O.bloqueios.some((b) => b.data === d && b.hora === h);
    if (horariosDaData(O.config, d).includes(h)) {
      if (fechado) return gravar('bloquear', { data: d, hora: h, bloquear: false }, { txt: `${h} aberto.`, op: 'bloquear', dados: { data: d, hora: h, bloquear: true } });
      toast(`${h} já está na agenda deste dia.`);
      return;
    }
    const outro = aj.extras.find((x) => encosta(x, h, dur));
    if (outro) { toast(`${h} encosta no horário das ${outro}. Tire esse primeiro.`); return; }
    const troca = horariosDaData(O.config, d).filter((x) => encosta(x, h, dur));
    aj.extras.push(h);
    return gravarAjuste(aj, `${h} aberto só neste dia${troca.length ? `, no lugar de ${troca.join(' e ')}` : ''}.`);
  },
  ocapausax: (el) => { const aj = ajusteDe(estado.oraculo, A.dia); aj.pausas.splice(Number(el.dataset.i), 1); return gravarAjuste(aj, 'Pausa tirada.'); },
  ocaextrax: (el) => { const aj = ajusteDe(estado.oraculo, A.dia); aj.extras = aj.extras.filter((h) => h !== el.dataset.h); return gravarAjuste(aj, `Horário das ${el.dataset.h} tirado.`); },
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
    const nome = hora || 'Dia', cons = consultasDo(estado.oraculo, data).length;
    // Tem Desfazer: só confirma ao fechar um dia que já tem consulta marcada.
    if (!hora && bloquear && cons && !confirm(`Fechar ${dataLonga(data)} para novas consultas? ${cons === 1 ? 'A consulta já marcada continua' : `As ${cons} consultas já marcadas continuam`}.`)) return;
    return gravar('bloquear', { data, hora, bloquear }, { txt: `${nome} ${bloquear ? 'fechado' : 'aberto'}.`, op: 'bloquear', dados: { data, hora, bloquear: !bloquear } });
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
      limiteDia: Number(fd.get('limiteDia')), diasFuturos: Number(fd.get('diasFuturos')),
      valor: fd.get('valor'), contato: fd.get('contato'),
    };
    const v = validarConfig({ ...estado.oraculo.config, ...config });
    if (v.erro) { toast(v.erro); return; }
    if (!confirm('Salvar? O novo valor, o limite e o prazo da agenda valem na hora para quem for agendar.')) return;
    if (await acaoOraculo('config', { config })) { f.reset(); toast('Configuração salva.'); }
  },
  ocapushteste: () => testarPush(),
  ocapushfechar: () => { A.pushDiag = null; avisar(); },
  ocapush: () => (confirm(estado.ocPush ? 'Desligar os avisos de consulta paga neste aparelho?' : 'Ligar os avisos de consulta paga neste aparelho?') ? alternarPush() : Promise.resolve()).catch((e) => { toast('Não deu para ligar os avisos: ' + (e?.message || e)); avisar(); }),
};
export const mudancas = {
  // Desligar e religar o dia devolve o horário que ele tinha; dia novo começa com o do primeiro dia que atende.
  ochatende: (el) => {
    A.hora = null;
    const i = A.semDia, S = A.semana;
    A.guardados ||= {};
    if (!el.checked) { A.guardados[i] = S[i]; S[i] = null; }
    else S[i] = A.guardados[i] || structuredClone(S.find(Boolean) || { inicio: '14:00', fim: '19:30', descanso: 30, pausas: [] });
    avisar();
  },
  ochduracao: (el) => {
    const antes = duracaoAtual(), dur = Number(el.value);
    const nova = A.semana.map((t) => comDuracao(t, antes, dur));
    const refeitos = nova.some((t, i) => String(horariosDoTurno(t, dur)) !== String(horariosDoTurno(A.semana[i], antes)));
    A.semana = nova;
    A.duracao = dur; A.hora = null;
    if (refeitos) toast(`Com ${textoDuracao(dur)}, os horários se encontrariam: foram recalculados.`);
    avisar();
  },
  ochhoram: (el) => { A.hora.para = el.value; },
  ochturno: (el) => { const t = A.semana[A.semDia]; mudarFaixa(t, el.dataset.k, el.value, false); delete t.horas; A.hora = null; avisar(); },
  ochpausam: (el) => { const l = A.semana[A.semDia].pausas; mudarFaixa(l[Number(el.dataset.i)], el.dataset.k, el.value); ordenar(l); avisar(); },
  ocanovom: (el) => { mudarFaixa(A.novo.tipo === 'pausa' ? A.novo : (A.novo.fim = '24:00', A.novo), el.dataset.k, el.value, A.novo.tipo === 'pausa'); avisar(); },
  ocapausam: (el) => {
    const aj = ajusteDe(estado.oraculo, A.dia), p = aj.pausas[Number(el.dataset.i)];
    mudarFaixa(p, el.dataset.k, el.value);
    return gravarAjuste(aj, `Pausa mudada: das ${p.inicio} às ${p.fim}.`);
  },
  ocapub: async (el) => {
    if (!confirm(el.checked ? 'Deixar o Oráculo visível para todos? Quem entra no app passa a ver a aba e pode agendar.'
      : 'Esconder o Oráculo? Só quem administra vai ver a aba; ninguém mais agenda.')) { el.checked = !el.checked; return; }
    const r = await acaoOraculo('publicar', { publicado: el.checked });
    if (r) toast(r.publicado ? 'O Oráculo está visível para todos.' : 'O Oráculo ficou visível só para quem administra.');
  },
};
