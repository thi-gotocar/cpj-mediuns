// Formatação de data/hora no fuso do Brasil e normalização de dígitos/telefones.
// Reutilizado no frontend e no backend (sem dependências externas).

export const FUSO_BR = 'America/Sao_Paulo';

const FMT_PARTES = new Intl.DateTimeFormat('en-US', { timeZone: FUSO_BR, year: 'numeric', month: '2-digit', day: '2-digit' });
const FMT_DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_BR });
const FMT_HORA_BR = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO_BR });
const FMT_DIA_MES = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: FUSO_BR });

const comoData = (v) => (v instanceof Date ? v : v ? new Date(v) : new Date());
const partesData = (d) => {
  const p = {};
  for (const { type, value } of FMT_PARTES.formatToParts(comoData(d))) p[type] = value;
  return p;
};

export const hojeBR = (d) => { const { year, month, day } = partesData(d); return `${year}-${month}-${day}`; };
export const mesBR = (d) => { const { year, month } = partesData(d); return `${year}-${month}`; };
export const dataBR = (d) => FMT_DATA_BR.format(comoData(d));
export const horaBR = (d) => FMT_HORA_BR.format(comoData(d));
export const diaMesBR = (d) => FMT_DIA_MES.format(comoData(d));

export const soDigitos = (v) => String(v ?? '').replace(/\D/g, '');
export const telSemDdi = (v) => soDigitos(v).replace(/^55(?=\d{10,11}$)/, '');

// As duas contas do ASAAS, como aparecem nas telas e mensagens (no banco e nas rotas continuam 'A' e 'B').
export const NOME_CONTA = { A: 'Compras', B: 'Mensalidade' };
