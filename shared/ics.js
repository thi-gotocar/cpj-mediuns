// Calendário iCalendar (RFC 5545) para assinar no celular: a agenda do Oráculo e os eventos da casa.

export const escIcs = (s) => String(s).replace(/[\\;,]/g, (x) => '\\' + x).replace(/\r?\n/g, '\\n');
export const stampIcs = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// Linhas de mais de 75 bytes são dobradas, sem cortar um caractere acentuado no meio.
function dobrar(l) {
  const partes = [];
  let atual = '', bytes = 0;
  for (const ch of l) {
    const n = new TextEncoder().encode(ch).length;
    if (bytes + n > (partes.length ? 74 : 75)) { partes.push(atual); atual = ''; bytes = 0; }
    atual += ch; bytes += n;
  }
  return [...partes, atual].join('\r\n ');
}

// nome: o nome do calendário no celular; eventos: as linhas de cada VEVENT (sem BEGIN/END).
export function calendarioIcs(nome, eventos) {
  const linhas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Casa do Pai Joao//Sort Mediuns//PT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${escIcs(nome)}`, 'X-WR-TIMEZONE:America/Sao_Paulo', 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M'];
  for (const e of eventos) linhas.push('BEGIN:VEVENT', ...e, 'END:VEVENT');
  linhas.push('END:VCALENDAR');
  return linhas.map(dobrar).join('\r\n') + '\r\n';
}
