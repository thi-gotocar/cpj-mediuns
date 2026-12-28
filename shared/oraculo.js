// Oráculo: agenda de consultas pagas (aba Oráculo).
// O mesmo cálculo de horários roda no navegador (o que mostrar) e no servidor (o que aceitar). O banco ainda trava o
// horário e o limite do dia na hora de reservar (oraculo_reservar), para dois celulares não pegarem o mesmo.
//
// A duração da consulta é da agenda (config.duracao); cada consulta marcada guarda a sua. O padrão é remoto; o cliente pode pedir presencial, e a admin cobra uma taxa a mais.

import { config, daCasa, siglaOu } from './config.js';
import { calendarioIcs, escIcs, stampIcs } from './ics.js';

export const DURACAO_PADRAO = 60;   // minutos; também a das consultas que não informam a duração
const DURACAO_DE = 15, DURACAO_ATE = 240;
// Quanto tempo o horário fica preso para quem tocou em Confirmar (antes de gerar o link) e depois de gerar o link.
export const SEGURA_MIN = 15;
export const SEGURA_PAGAMENTO_MIN = 30;
// Endereço da casa (Admin root → Identidade da casa). No servidor, quem chama põe a config antes (definirConfig).
export const enderecoCasa = () => config().casa.endereco;
// O nome da entidade também vem de lá: "Oráculo de Maria Mulambo"; em branco, só "Oráculo".
export const nomeOraculo = () => (config().casa.oraculo ? `Oráculo de ${config().casa.oraculo}` : 'Oráculo');
export const descricaoCobranca = () => ['Oráculo', config().casa.oraculo].filter(Boolean).join(' - ');

export const CONFIG_PADRAO = {
  valor: 290,
  duracao: DURACAO_PADRAO,
  horarios: ['14:00', '15:30', '17:00', '18:30'],
  dias: [1, 2, 3, 4, 5, 6],   // dias da semana com consulta (0 = domingo)
  limiteDia: 4,
  diasFuturos: 30,            // até quantos dias à frente dá para agendar
  contato: '',                // WhatsApp para quem quer cancelar
};
export const SEMANA_CURTA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const HORA = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
export const minutos = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const inteiro = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };

const naHora = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const somarMin = (h, n) => naHora(Math.max(0, Math.min(1440, minutos(h) + n)));
const horaFim = (h) => HORA.test(h) || h === '24:00';
export const textoDuracao = (m) => {
  const h = Math.floor(m / 60), r = m % 60;
  return !h ? `${r} min` : r ? `${h}h${String(r).padStart(2, '0')}` : `${h} hora${h > 1 ? 's' : ''}`;
};
export const duracaoDe = (c) => c?.duracao || DURACAO_PADRAO;
export const fimConsulta = (c) => somarMin(c.hora, duracaoDe(c));
// O horário h (que dura dur minutos) cruza a faixa { inicio, fim }?
export const cruza = (h, dur, f) => minutos(f.inicio) < minutos(h) + dur && minutos(f.fim) > minutos(h);
// Dois horários da mesma agenda se encontram; e um horário da agenda encosta numa consulta marcada (com a duração dela).
export const encosta = (a, b, dur) => Math.abs(minutos(a) - minutos(b)) < dur;
export const encostaConsulta = (h, dur, c) => cruza(h, dur, { inicio: c.hora, fim: fimConsulta(c) });
const cabeNoDia = (h, dur) => minutos(h) + dur <= 1440;

// ---------- horários por dia da semana e ajustes de uma data ----------
// config.semana: 7 posições (0 = domingo), null = não atende, ou { inicio, fim, descanso (min entre consultas), pausas: [{ inicio, fim }], horas? }.
// horas: os inícios escolhidos à mão ['HH:MM']; com ela, o começo, o fim e o descanso não contam (a pausa ainda fecha o que encosta).
// Sem ela (agenda salva antes disso), valem horarios + dias, iguais para todos os dias.
// config.datas: { 'AAAA-MM-DD': { pausas: [{ inicio, fim }], extras: ['HH:MM'] } }, só para aquela data.
export function horariosDoTurno(t, dur) {
  if (!t) return [];
  if (t.horas) return t.horas.filter((h) => !t.pausas.some((p) => cruza(h, dur, p)));
  const r = [];
  for (let m = minutos(t.inicio); m + dur <= minutos(t.fim);) {
    const p = t.pausas.find((x) => cruza(naHora(m), dur, x));
    if (p) { m = minutos(p.fim); continue; }
    r.push(naHora(m));
    m += dur + t.descanso;
  }
  return r;
}
// Os inícios à mão cabem no dia sem se encontrar? Devolve o par que se encontra, o que passa da meia-noite ou null.
export function choqueHoras(l, dur) {
  for (let i = 1; i < l.length; i++) if (encosta(l[i - 1], l[i], dur)) return `${l[i - 1]} e ${l[i]} se encontram`;
  return l.length && !cabeNoDia(l[l.length - 1], dur) ? `${l[l.length - 1]} passa da meia-noite` : null;
}
// Troca o início "de" por "para" (de null: inclui). Os seguintes que se encontrariam são empurrados só o necessário, pulando
// as pausas. Devolve { turno, empurrados } ou { erro }.
export function trocarHora(t, dur, de, para) {
  const l = (t.horas || horariosDoTurno(t, dur)).filter((h) => h !== de);
  if (l.includes(para)) return { erro: `${para} já está na lista.` };
  if (t.pausas.some((p) => cruza(para, dur, p))) return { erro: `${para} cai numa pausa.` };
  const antes = l.filter((h) => h < para), depois = l.filter((h) => h > para);
  const ant = antes[antes.length - 1];
  if (ant && encosta(ant, para, dur)) return { erro: `${para} encosta no das ${ant} (a consulta dura ${textoDuracao(dur)}).` };
  const horas = [...antes, para];
  let empurrados = 0;
  for (const h of depois) {
    let m = Math.max(minutos(h), minutos(horas[horas.length - 1]) + dur);
    if (m !== minutos(h)) {
      for (let p; (p = t.pausas.find((x) => m < 1440 && cruza(naHora(m), dur, x)));) m = minutos(p.fim);
      empurrados++;
    }
    if (m + dur > 1440) return { erro: `Com ${para}, os horários seguintes passam da meia-noite.` };
    horas.push(naHora(m));
  }
  if (!cabeNoDia(para, dur)) return { erro: `${para} passa da meia-noite.` };
  return { turno: cobrir({ ...t, horas }, dur), empurrados };
}
// O começo e o fim do turno acompanham os inícios escolhidos à mão.
function cobrir(t, dur) {
  if (!t.horas.length) return t;
  const fim = somarMin(t.horas[t.horas.length - 1], dur);
  return { ...t, inicio: t.horas[0] < t.inicio ? t.horas[0] : t.inicio, fim: fim > t.fim ? fim : t.fim };
}
// Mudou a duração: os horários ficam onde estão. Só recalcula (sem horas) quando não cabem mais; se a conta já dá os
// mesmos horários, também fica sem horas.
export function comDuracao(t, antes, dur) {
  if (!t) return t;
  const horas = t.horas || horariosDoTurno(t, antes);
  const { horas: _, ...conta } = t;
  if (choqueHoras(horas, dur) || String(horariosDoTurno(conta, dur)) === String(horas)) return conta;
  return cobrir({ ...t, horas }, dur);
}
function lerPausas(l) {
  if (!Array.isArray(l) || l.length > 10) return null;
  const r = l.map((p) => ({ inicio: String(p?.inicio ?? ''), fim: String(p?.fim ?? '') }));
  if (r.some((p) => !HORA.test(p.inicio) || !horaFim(p.fim) || p.fim <= p.inicio)) return null;
  return r.sort((a, b) => a.inicio.localeCompare(b.inicio));
}
function lerTurno(t) {
  const pausas = lerPausas(t?.pausas ?? []);
  const descanso = inteiro(t?.descanso, 0, 240);
  if (!pausas || descanso === null || !HORA.test(t.inicio) || !horaFim(t.fim) || t.fim <= t.inicio) return null;
  if (t.horas == null) return { inicio: t.inicio, fim: t.fim, descanso, pausas };
  if (!Array.isArray(t.horas) || !t.horas.length || t.horas.length > 96 || t.horas.some((h) => !HORA.test(h))) return null;
  return { inicio: t.inicio, fim: t.fim, descanso, pausas, horas: [...new Set(t.horas)].sort() };
}
// Devolve { semana } limpa ou { erro }.
export function validarSemana(s, dur) {
  if (!Array.isArray(s) || s.length !== 7) return { erro: 'Horários da semana inválidos.' };
  const semana = [];
  for (let i = 0; i < 7; i++) {
    if (!s[i]) { semana.push(null); continue; }
    const t = lerTurno(s[i]);
    if (!t) return { erro: `${SEMANA_CURTA[i]}: confira o começo, o fim e as pausas.` };
    const choque = t.horas && choqueHoras(t.horas, dur);
    if (choque) return { erro: `${SEMANA_CURTA[i]}: ${choque} (a consulta dura ${textoDuracao(dur)}).` };
    if (!horariosDoTurno(t, dur).length) return { erro: `${SEMANA_CURTA[i]}: não cabe nenhuma consulta de ${textoDuracao(dur)}.` };
    semana.push(t);
  }
  return semana.some(Boolean) ? { semana } : { erro: 'Marque ao menos um dia da semana.' };
}
// O ajuste de uma data: devolve { ajuste } (null = nada diferente da semana) ou { erro }.
export function validarAjuste(a, dur) {
  const pausas = lerPausas(a?.pausas ?? []);
  if (!pausas) return { erro: 'Confira o começo e o fim da pausa.' };
  const extras = Array.isArray(a?.extras) ? [...new Set(a.extras.map(String))].sort() : [];
  if (extras.length > 24 || extras.some((h) => !HORA.test(h) || !cabeNoDia(h, dur))) return { erro: 'Horário inválido.' };
  for (let i = 1; i < extras.length; i++) if (encosta(extras[i - 1], extras[i], dur)) return { erro: `Cada consulta dura ${textoDuracao(dur)}: ${extras[i - 1]} e ${extras[i]} se encontram.` };
  return { ajuste: pausas.length || extras.length ? { pausas, extras } : null };
}
// O ajuste guardado: a duração pode ter mudado depois; o horário extra que não cabe mais fica de fora, sem perder a pausa.
function lerAjuste(a, dur) {
  const extras = [];
  for (const h of Array.isArray(a?.extras) ? [...a.extras].map(String).sort() : []) {
    if (HORA.test(h) && cabeNoDia(h, dur) && !extras.some((x) => encosta(x, h, dur))) extras.push(h);
  }
  return validarAjuste({ pausas: a?.pausas, extras }, dur).ajuste;
}
// A semana para editar. A agenda antiga (horarios + dias) vira turno sem mudar nenhum horário: o menor intervalo é o
// descanso e os maiores viram pausa.
export function semanaDe(c) {
  if (c.semana) return structuredClone(c.semana);
  const h = c.horarios, vaos = h.slice(1).map((x, i) => minutos(x) - minutos(h[i]) - c.duracao);
  const descanso = vaos.length ? Math.max(0, Math.min(240, ...vaos)) : 0;
  const turno = () => ({ inicio: h[0], fim: somarMin(h[h.length - 1], c.duracao), descanso,
    pausas: vaos.flatMap((v, i) => (v > descanso ? [{ inicio: somarMin(h[i], c.duracao), fim: h[i + 1] }] : [])) });
  return Array.from({ length: 7 }, (_, i) => (h.length && c.dias.includes(i) ? turno() : null));
}
// Os horários de início de uma data, sem olhar o que está ocupado (c: config completa). O horário aberto só nesta data
// toma o lugar do da semana que ele encosta.
export function horariosDaData(c, data) {
  const d = diaDaSemana(data);
  const base = c.semana ? horariosDoTurno(c.semana[d], c.duracao) : c.dias.includes(d) ? c.horarios : [];
  const extras = c.datas[data]?.extras || [];
  return [...base.filter((h) => !extras.some((x) => encosta(x, h, c.duracao))), ...extras].sort();
}

export const ERRO_DURACAO = `Duração da consulta: de ${DURACAO_DE} a ${DURACAO_ATE} minutos.`;
export const lerDuracao = (v) => inteiro(v, DURACAO_DE, DURACAO_ATE);

// Config guardada → config completa (o que faltar ou vier errado vale o padrão).
export function configOraculo(c) {
  const o = c && typeof c === 'object' ? c : {};
  const valor = Number(o.valor);
  const duracao = lerDuracao(o.duracao) ?? DURACAO_PADRAO;
  const horarios = Array.isArray(o.horarios) ? [...new Set(o.horarios.filter((h) => HORA.test(h)))].sort() : null;
  const dias = Array.isArray(o.dias) ? [...new Set(o.dias.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : null;
  return {
    valor: Number.isFinite(valor) && valor >= 1 && valor <= 100000 ? Math.round(valor * 100) / 100 : CONFIG_PADRAO.valor,
    duracao,
    horarios: horarios || CONFIG_PADRAO.horarios,
    dias: dias || CONFIG_PADRAO.dias,
    limiteDia: inteiro(o.limiteDia, 1, 24) ?? CONFIG_PADRAO.limiteDia,
    diasFuturos: inteiro(o.diasFuturos, 1, 365) ?? CONFIG_PADRAO.diasFuturos,
    contato: String(o.contato ?? CONFIG_PADRAO.contato).replace(/\D/g, '').slice(0, 13) || CONFIG_PADRAO.contato,
    semana: validarSemana(o.semana, duracao).semana || null,
    datas: Object.fromEntries(Object.entries(o.datas && typeof o.datas === 'object' ? o.datas : {})
      .filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d)).map(([d, a]) => [d, lerAjuste(a, duracao)]).filter(([, a]) => a)),
  };
}

// O que a admin mandou salvar: devolve { config } ou { erro }.
export function validarConfig(c) {
  const o = c && typeof c === 'object' ? c : {};
  const horarios = Array.isArray(o.horarios) ? o.horarios.map((h) => String(h).trim()) : [];
  if (!horarios.length || horarios.some((h) => !HORA.test(h))) return { erro: 'Informe os horários no formato 14:00.' };
  const duracao = lerDuracao(o.duracao ?? DURACAO_PADRAO);
  if (duracao === null) return { erro: ERRO_DURACAO };
  const ord = [...new Set(horarios)].sort();
  // Com os horários por dia (semana), a lista antiga não vale mais.
  for (let i = 1; i < ord.length && !o.semana; i++) {
    if (encosta(ord[i], ord[i - 1], duracao)) return { erro: `Cada consulta dura ${textoDuracao(duracao)}: ${ord[i - 1]} e ${ord[i]} se encontram.` };
  }
  const dias = Array.isArray(o.dias) ? o.dias.map(Number) : [];
  if (!dias.length || dias.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return { erro: 'Marque ao menos um dia da semana.' };
  const valor = Number(String(o.valor ?? '').replace(',', '.'));
  if (!Number.isFinite(valor) || valor < 5 || valor > 100000) return { erro: 'Valor da consulta inválido.' };
  if (inteiro(o.limiteDia, 1, 24) === null) return { erro: 'Limite por dia: de 1 a 24.' };
  if (inteiro(o.diasFuturos, 1, 365) === null) return { erro: 'Agenda aberta: de 1 a 365 dias.' };
  const contato = String(o.contato ?? '').replace(/\D/g, '');
  if (contato.length < 10 || contato.length > 13) return { erro: 'WhatsApp para contato inválido (DDD e número).' };
  return { config: configOraculo({ valor, duracao, horarios: ord, dias, limiteDia: Number(o.limiteDia), diasFuturos: Number(o.diasFuturos), contato, semana: o.semana, datas: o.datas }) };
}

// Datas no formato AAAA-MM-DD, sem fuso (todas são de Brasília).
export function somarDias(data, n) {
  const [y, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export const diaDaSemana = (data) => new Date(data + 'T12:00:00Z').getUTCDay();
export function agoraBR(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

// t = { config, bloqueios: [{ data, hora }] (hora '' = dia todo), ocupados: [{ data, hora, duracao }], tomados: [{ data, inicio, fim }] }
// (ocupados: confirmadas e reservas ainda seguras; tomados: compromissos da admin, que ocupam o horário que encostam).
// Horários do dia: [{ hora, livre, motivo }]; o dia fora da agenda devolve []. A consulta marcada ocupa toda a duração dela:
// mudou a agenda, o horário novo que encosta nela não fica livre.
export const maisHora = (h) => (h >= '23:00' ? '24:00' : `${String(Number(h.slice(0, 2)) + 1).padStart(2, '0')}${h.slice(2)}`);
export function horariosDoDia(t, data, agora = agoraBR(), ignorar = null) {
  const c = configOraculo(t.config);
  const ultimo = somarDias(agora.data, c.diasFuturos);
  if (data < agora.data || data > ultimo) return [];
  const bloq = (t.bloqueios || []).filter((b) => b.data === data);
  if (bloq.some((b) => !b.hora)) return [];
  const ocup = (t.ocupados || []).filter((o) => o.data === data && !(ignorar && o.data === ignorar.data && o.hora === ignorar.hora));
  const cheio = ocup.length >= c.limiteDia;
  const tom = (t.tomados || []).filter((e) => e.data === data);
  const pausas = c.datas[data]?.pausas || [];
  return horariosDaData(c, data).map((hora) => {
    let motivo = '';
    if (data === agora.data && hora <= agora.hora) motivo = 'passou';
    else if (bloq.some((b) => b.hora === hora)) motivo = 'bloqueado';
    else if (ocup.some((o) => encostaConsulta(hora, c.duracao, o)) || tom.some((e) => cruza(hora, c.duracao, e))) motivo = 'ocupado';
    else if (pausas.some((p) => cruza(hora, c.duracao, p))) motivo = 'pausa';
    else if (cheio) motivo = 'cheio';
    return { hora, livre: !motivo, motivo };
  });
}
export const diaTemVaga = (t, data, agora, ignorar) => horariosDoDia(t, data, agora, ignorar).some((h) => h.livre);
// Os próximos horários livres, de hoje até o fim da agenda aberta (a tela abre no primeiro).
export function proximasVagas(t, agora = agoraBR(), max = 4, ignorar = null) {
  const c = configOraculo(t.config);
  const r = [];
  for (let i = 0; i <= c.diasFuturos && r.length < max; i++) {
    const data = somarDias(agora.data, i);
    for (const h of horariosDoDia(t, data, agora, ignorar)) if (h.livre && r.length < max) r.push({ data, hora: h.hora });
  }
  return r;
}

// Compromisso que a admin põe na agenda: devolve { evento } limpo ou { erro }.
export function validarEvento(e) {
  const o = e && typeof e === 'object' ? e : {};
  const data = String(o.data ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data + 'T12:00:00Z'))) return { erro: 'Data inválida.' };
  const inicio = String(o.inicio ?? ''), fim = String(o.fim ?? '');
  if (!HORA.test(inicio) || !(HORA.test(fim) || fim === '24:00')) return { erro: 'Informe o horário de início e de fim.' };
  if (fim <= inicio) return { erro: 'O fim precisa ser depois do início.' };
  const nome = String(o.nome ?? '').replace(/\s+/g, ' ').trim();
  if (nome.length < 2 || nome.length > 120) return { erro: 'Informe o nome do cliente.' };
  const telefone = String(o.telefone ?? '').replace(/\D/g, '');
  if (telefone && (telefone.length < 10 || telefone.length > 13)) return { erro: 'Telefone inválido (DDD e número).' };
  const nota = String(o.nota ?? '').trim().slice(0, 500);
  return { evento: { data, inicio, fim, nome, telefone, nota } };
}

export const STATUS = {
  reservada: 'Aguardando pagamento',
  confirmada: 'Consulta marcada',
  conflito: 'Pago: escolha um novo horário',
  cancelada: 'Cancelada',
  expirada: 'Reserva expirada',
};

export const moeda = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export function dataLonga(data) {
  const [y, m, d] = data.split('-').map(Number);
  const sem = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'][diaDaSemana(data)];
  return `${sem}, ${d} de ${MESES[m - 1].toLowerCase()}${y !== Number(agoraBR().data.slice(0, 4)) ? ' de ' + y : ''}`;
}
export const dataCurtaBR = (data) => data.split('-').reverse().join('/');

// Data de nascimento digitada (dd/mm/aa ou dd/mm/aaaa) → dd/mm/aaaa, ou null.
export function nascimentoValido(s) {
  const m = String(s ?? '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return null;
  const d = Number(m[1]), mes = Number(m[2]);
  let a = Number(m[3]);
  if (m[3].length === 2) a += a > Number(agoraBR().data.slice(2, 4)) ? 1900 : 2000;
  const dt = new Date(Date.UTC(a, mes - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d || a < 1900) return null;
  if (dt.toISOString().slice(0, 10) > agoraBR().data) return null;
  return `${String(d).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${a}`;
}
export const telefoneValido = (s) => { const n = String(s ?? '').replace(/\D/g, ''); return n.length >= 10 && n.length <= 13 ? n : null; };
// Link do WhatsApp para um número brasileiro (com ou sem o 55).
export function linkWhats(numero, texto) {
  let n = String(numero ?? '').replace(/\D/g, '');
  if (n.length <= 11) n = '55' + n;
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}

// Mensagem da admin ao cancelar uma consulta (para mandar pelo WhatsApp).
export function mensagemCancelamento(c, motivo = '') {
  const primeiro = String(c.nome || '').trim().split(/\s+/)[0] || '';
  return [
    `Olá${primeiro ? ', ' + primeiro : ''}! Aqui é ${daCasa()}.`,
    '',
    `Precisamos cancelar a sua consulta com o ${nomeOraculo()} marcada para ${dataLonga(c.data)}, às ${c.hora}.`,
    ...(motivo ? ['', `Motivo: ${motivo}`] : []),
    '',
    c.pago ? 'Você não perde o que pagou: responda esta mensagem e combinamos um novo horário ou a devolução do valor.'
      : 'Se quiser, responda esta mensagem e combinamos um novo horário.',
    '',
    `Pedimos desculpas pelo transtorno. Um abraço ${daCasa()}. 🌹`,
  ].join('\n');
}
// Lembrete que quem administra manda ao cliente pelo WhatsApp (consulta) ou a quem tem compromisso na agenda.
export function mensagemLembrete(c) {
  const primeiro = String(c.nome || '').trim().split(/\s+/)[0] || '';
  const hora = c.hora || c.inicio;
  const onde = c.presencial === 'pago' ? `Atendimento presencial${enderecoCasa() ? ': ' + enderecoCasa() : ''}.` : c.hora ? 'O atendimento é a distância.' : '';
  return [
    `Olá${primeiro ? ', ' + primeiro : ''}! Aqui é ${daCasa()}.`,
    '',
    `Passando para lembrar ${c.hora ? `da sua consulta com o ${nomeOraculo()}, marcada` : 'do seu horário, marcado'} para ${dataLonga(c.data)}, às ${hora}.${onde ? ' ' + onde : ''}`,
    '',
    'Qualquer imprevisto, é só responder esta mensagem. Um abraço! 🌹',
  ].join('\n');
}
// Consulta na agenda do celular: link do Google Agenda e o arquivo .ics (Apple, Outlook). Brasília é UTC-3 o ano todo.
const utc = (data, hora) => new Date(`${data}T${hora}:00-03:00`).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function eventoAgenda(c) {
  const presencial = c.presencial === 'pago';
  return { ini: utc(c.data, c.hora), fim: utcFim(c.data, fimConsulta(c)), titulo: nomeOraculo(),
    detalhes: `Consulta com o ${nomeOraculo()} (${config().casa.nome}). ${presencial ? 'Atendimento presencial.' : 'Atendimento a distância.'}`,
    local: presencial ? enderecoCasa() : '' };
}
export function linkGoogleAgenda(c) {
  const e = eventoAgenda(c);
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.titulo, dates: `${e.ini}/${e.fim}`, details: e.detalhes, ...(e.local ? { location: e.local } : {}) });
  return `https://calendar.google.com/calendar/render?${q}`;
}
export function icsConsulta(c) {
  const e = eventoAgenda(c);
  const t = (s) => s.replace(/[\\;,]/g, (x) => '\\' + x);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Casa do Pai Joao//Oraculo//PT', 'BEGIN:VEVENT', `UID:oraculo-${c.id}@cpj`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`, `DTSTART:${e.ini}`, `DTEND:${e.fim}`, `SUMMARY:${t(e.titulo)}`, `DESCRIPTION:${t(e.detalhes)}`,
    ...(e.local ? [`LOCATION:${t(e.local)}`] : []), 'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${t(e.titulo)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
// A agenda inteira de quem administra, para assinar no calendário do celular (o iPhone busca de novo sozinho).
// a = { consultas: [{ id, data, hora, duracao, nome, presencial }], eventos: [{ id, data, inicio, fim, nome, nota }] }.
// Só o nome do cliente: o link não pede login, então telefone e dados pessoais ficam fora.
const utcFim = (data, hora) => (hora === '24:00' ? utc(somarDias(data, 1), '00:00') : utc(data, hora));
export function icsAgenda(a, agora = new Date()) {
  const stamp = stampIcs(agora);
  const ev = (uid, ini, fim, titulo, desc, local) => [`UID:${uid}@cpj`, `DTSTAMP:${stamp}`, `DTSTART:${ini}`, `DTEND:${fim}`,
    `SUMMARY:${escIcs(titulo)}`, ...(desc ? [`DESCRIPTION:${escIcs(desc)}`] : []), ...(local ? [`LOCATION:${escIcs(local)}`] : [])];
  const eventos = (a.consultas || []).map((c) => {
    const presencial = c.presencial === 'pago';
    return ev(`oraculo-${c.id}`, utc(c.data, c.hora), utcFim(c.data, fimConsulta(c)), `Oráculo · ${c.nome || 'Consulta'}`,
      presencial ? 'Consulta presencial.' : 'Consulta a distância.', presencial ? enderecoCasa() : '');
  });
  for (const e of a.eventos || []) eventos.push(ev(`oraculo-ev-${e.id}`, utc(e.data, e.inicio), utcFim(e.data, e.fim), e.nome, e.nota, ''));
  return calendarioIcs(`Oráculo · ${siglaOu(config().casa.nome)}`, eventos);
}
// Mensagem do cliente que quer cancelar (abre o WhatsApp da casa).
export function mensagemPedirCancelamento(c, nome) {
  return `Olá! Sou ${nome || 'cliente'} e tenho consulta com o ${nomeOraculo()} em ${dataLonga(c.data)}, às ${c.hora}. Preciso cancelar. Podem me ajudar?`;
}
