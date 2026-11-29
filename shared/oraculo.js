// Oráculo de Maria Mulambo: agenda de consultas pagas (aba Oráculo).
// O mesmo cálculo de horários roda no navegador (o que mostrar) e no servidor (o que aceitar). O banco ainda trava o
// horário e o limite do dia na hora de reservar (oraculo_reservar), para dois celulares não pegarem o mesmo.
//
// Cada consulta dura 1 hora. O padrão é remoto; o cliente pode pedir presencial, e a admin cobra uma taxa a mais.

export const DURACAO_MIN = 60;
// Quanto tempo o horário fica preso para quem tocou em Confirmar (antes de gerar o link) e depois de gerar o link.
export const SEGURA_MIN = 15;
export const SEGURA_PAGAMENTO_MIN = 30;
export const ENDERECO = 'Rua Osmar Fregona, 137 · SP';
export const DESCRICAO_COBRANCA = 'Oráculo - Maria Mulambo';

export const CONFIG_PADRAO = {
  valor: 290,
  horarios: ['14:00', '15:30', '17:00', '18:30'],
  dias: [1, 2, 3, 4, 5, 6],   // dias da semana com consulta (0 = domingo)
  limiteDia: 4,
  diasFuturos: 30,            // até quantos dias à frente dá para agendar
  contato: '11985546979',     // WhatsApp para quem quer cancelar
};
export const SEMANA_CURTA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const HORA = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
export const minutos = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const inteiro = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };

// Config guardada → config completa (o que faltar ou vier errado vale o padrão).
export function configOraculo(c) {
  const o = c && typeof c === 'object' ? c : {};
  const valor = Number(o.valor);
  const horarios = Array.isArray(o.horarios) ? [...new Set(o.horarios.filter((h) => HORA.test(h)))].sort() : null;
  const dias = Array.isArray(o.dias) ? [...new Set(o.dias.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : null;
  return {
    valor: Number.isFinite(valor) && valor >= 1 && valor <= 100000 ? Math.round(valor * 100) / 100 : CONFIG_PADRAO.valor,
    horarios: horarios || CONFIG_PADRAO.horarios,
    dias: dias || CONFIG_PADRAO.dias,
    limiteDia: inteiro(o.limiteDia, 1, 24) ?? CONFIG_PADRAO.limiteDia,
    diasFuturos: inteiro(o.diasFuturos, 1, 365) ?? CONFIG_PADRAO.diasFuturos,
    contato: String(o.contato ?? CONFIG_PADRAO.contato).replace(/\D/g, '').slice(0, 13) || CONFIG_PADRAO.contato,
  };
}

// O que a admin mandou salvar: devolve { config } ou { erro }.
export function validarConfig(c) {
  const o = c && typeof c === 'object' ? c : {};
  const horarios = Array.isArray(o.horarios) ? o.horarios.map((h) => String(h).trim()) : [];
  if (!horarios.length || horarios.some((h) => !HORA.test(h))) return { erro: 'Informe os horários no formato 14:00.' };
  const ord = [...new Set(horarios)].sort();
  for (let i = 1; i < ord.length; i++) {
    if (minutos(ord[i]) - minutos(ord[i - 1]) < DURACAO_MIN) return { erro: `Cada consulta dura 1 hora: ${ord[i - 1]} e ${ord[i]} se encontram.` };
  }
  const dias = Array.isArray(o.dias) ? o.dias.map(Number) : [];
  if (!dias.length || dias.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return { erro: 'Marque ao menos um dia da semana.' };
  const valor = Number(String(o.valor ?? '').replace(',', '.'));
  if (!Number.isFinite(valor) || valor < 5 || valor > 100000) return { erro: 'Valor da consulta inválido.' };
  if (inteiro(o.limiteDia, 1, 24) === null) return { erro: 'Limite por dia: de 1 a 24.' };
  if (inteiro(o.diasFuturos, 1, 365) === null) return { erro: 'Agenda aberta: de 1 a 365 dias.' };
  const contato = String(o.contato ?? '').replace(/\D/g, '');
  if (contato.length < 10 || contato.length > 13) return { erro: 'WhatsApp para contato inválido (DDD e número).' };
  return { config: configOraculo({ valor, horarios: ord, dias, limiteDia: Number(o.limiteDia), diasFuturos: Number(o.diasFuturos), contato }) };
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

// t = { config, bloqueios: [{ data, hora }] (hora '' = dia todo), ocupados: [{ data, hora }], tomados: [{ data, inicio, fim }] }
// (ocupados: confirmadas e reservas ainda seguras; tomados: compromissos da admin, que ocupam o horário que encostam).
// Horários do dia: [{ hora, livre, motivo }]; o dia fora da agenda devolve [].
export const maisHora = (h) => (h >= '23:00' ? '24:00' : `${String(Number(h.slice(0, 2)) + 1).padStart(2, '0')}${h.slice(2)}`);
export function horariosDoDia(t, data, agora = agoraBR(), ignorar = null) {
  const c = configOraculo(t.config);
  const ultimo = somarDias(agora.data, c.diasFuturos);
  if (data < agora.data || data > ultimo || !c.dias.includes(diaDaSemana(data))) return [];
  const bloq = (t.bloqueios || []).filter((b) => b.data === data);
  if (bloq.some((b) => !b.hora)) return [];
  const ocup = (t.ocupados || []).filter((o) => o.data === data && !(ignorar && o.data === ignorar.data && o.hora === ignorar.hora));
  const cheio = ocup.length >= c.limiteDia;
  const tom = (t.tomados || []).filter((e) => e.data === data);
  return c.horarios.map((hora) => {
    let motivo = '';
    if (data === agora.data && hora <= agora.hora) motivo = 'passou';
    else if (bloq.some((b) => b.hora === hora)) motivo = 'bloqueado';
    else if (ocup.some((o) => o.hora === hora) || tom.some((e) => e.inicio < maisHora(hora) && e.fim > hora)) motivo = 'ocupado';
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
    `Olá${primeiro ? ', ' + primeiro : ''}! Aqui é da Casa do Pai João.`,
    '',
    `Precisamos cancelar a sua consulta com o Oráculo de Maria Mulambo marcada para ${dataLonga(c.data)}, às ${c.hora}.`,
    ...(motivo ? ['', `Motivo: ${motivo}`] : []),
    '',
    c.pago ? 'Você não perde o que pagou: responda esta mensagem e combinamos um novo horário ou a devolução do valor.'
      : 'Se quiser, responda esta mensagem e combinamos um novo horário.',
    '',
    'Pedimos desculpas pelo transtorno. Um abraço da Casa do Pai João. 🌹',
  ].join('\n');
}
// Lembrete que quem administra manda ao cliente pelo WhatsApp (consulta) ou a quem tem compromisso na agenda.
export function mensagemLembrete(c) {
  const primeiro = String(c.nome || '').trim().split(/\s+/)[0] || '';
  const hora = c.hora || c.inicio;
  const onde = c.presencial === 'pago' ? `Atendimento presencial: ${ENDERECO}.` : c.hora ? 'O atendimento é a distância.' : '';
  return [
    `Olá${primeiro ? ', ' + primeiro : ''}! Aqui é da Casa do Pai João.`,
    '',
    `Passando para lembrar ${c.hora ? 'da sua consulta com o Oráculo de Maria Mulambo, marcada' : 'do seu horário, marcado'} para ${dataLonga(c.data)}, às ${hora}.${onde ? ' ' + onde : ''}`,
    '',
    'Qualquer imprevisto, é só responder esta mensagem. Um abraço! 🌹',
  ].join('\n');
}
// Consulta na agenda do celular: link do Google Agenda e o arquivo .ics (Apple, Outlook). Brasília é UTC-3 o ano todo.
const utc = (data, hora) => new Date(`${data}T${hora}:00-03:00`).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function eventoAgenda(c) {
  const fim = maisHora(c.hora) === '24:00' ? '23:59' : maisHora(c.hora);
  const presencial = c.presencial === 'pago';
  return { ini: utc(c.data, c.hora), fim: utc(c.data, fim), titulo: 'Oráculo de Maria Mulambo',
    detalhes: `Consulta com o Oráculo de Maria Mulambo (Casa do Pai João). ${presencial ? 'Atendimento presencial.' : 'Atendimento a distância.'}`,
    local: presencial ? ENDERECO : '' };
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
// a = { consultas: [{ id, data, hora, nome, presencial }], eventos: [{ id, data, inicio, fim, nome, nota }] }.
// Só o nome do cliente: o link não pede login, então telefone e dados pessoais ficam fora.
const utcFim = (data, hora) => (hora === '24:00' ? utc(somarDias(data, 1), '00:00') : utc(data, hora));
export function icsAgenda(a, agora = new Date()) {
  const t = (s) => String(s).replace(/[\\;,]/g, (x) => '\\' + x).replace(/\r?\n/g, '\\n');
  const stamp = agora.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ev = (uid, ini, fim, titulo, desc, local) => ['BEGIN:VEVENT', `UID:${uid}@cpj`, `DTSTAMP:${stamp}`, `DTSTART:${ini}`, `DTEND:${fim}`,
    `SUMMARY:${t(titulo)}`, ...(desc ? [`DESCRIPTION:${t(desc)}`] : []), ...(local ? [`LOCATION:${t(local)}`] : []), 'END:VEVENT'];
  const linhas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Casa do Pai Joao//Oraculo//PT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Oráculo · CPJ', 'X-WR-TIMEZONE:America/Sao_Paulo', 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M'];
  for (const c of a.consultas || []) {
    const presencial = c.presencial === 'pago';
    linhas.push(...ev(`oraculo-${c.id}`, utc(c.data, c.hora), utcFim(c.data, maisHora(c.hora)), `Oráculo · ${c.nome || 'Consulta'}`,
      presencial ? 'Consulta presencial.' : 'Consulta a distância.', presencial ? ENDERECO : ''));
  }
  for (const e of a.eventos || []) linhas.push(...ev(`oraculo-ev-${e.id}`, utc(e.data, e.inicio), utcFim(e.data, e.fim), e.nome, e.nota, ''));
  linhas.push('END:VCALENDAR');
  // Linhas de mais de 75 bytes são dobradas (RFC 5545), sem cortar um caractere acentuado no meio.
  const dobrar = (l) => {
    const partes = [];
    let atual = '', bytes = 0;
    for (const ch of l) {
      const n = new TextEncoder().encode(ch).length;
      if (bytes + n > (partes.length ? 74 : 75)) { partes.push(atual); atual = ''; bytes = 0; }
      atual += ch; bytes += n;
    }
    return [...partes, atual].join('\r\n ');
  };
  return linhas.map(dobrar).join('\r\n') + '\r\n';
}
// Mensagem do cliente que quer cancelar (abre o WhatsApp da casa).
export function mensagemPedirCancelamento(c, nome) {
  return `Olá! Sou ${nome || 'cliente'} e tenho consulta com o Oráculo de Maria Mulambo em ${dataLonga(c.data)}, às ${c.hora}. Preciso cancelar. Podem me ajudar?`;
}
