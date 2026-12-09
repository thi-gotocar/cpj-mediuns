// Formatação de data/hora no fuso do Brasil e normalização de dígitos/telefones.
// Reutilizado no frontend e no backend (sem dependências externas).

export const FUSO_BR = 'America/Sao_Paulo';

const FMT_ISO = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_BR });
const FMT_DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_BR });
const FMT_HORA_BR = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO_BR });
const FMT_DIA_MES = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: FUSO_BR });

const comoData = (v) => (v instanceof Date ? v : v ? new Date(v) : new Date());

export const hojeBR = (d) => FMT_ISO.format(comoData(d));
export const mesBR = (d) => FMT_ISO.format(comoData(d)).slice(0, 7);
export const dataBR = (d) => FMT_DATA_BR.format(comoData(d));
export const horaBR = (d) => FMT_HORA_BR.format(comoData(d));
export const diaMesBR = (d) => FMT_DIA_MES.format(comoData(d));

export const soDigitos = (v) => String(v ?? '').replace(/\D/g, '');
export const telSemDdi = (v) => soDigitos(v).replace(/^55(?=\d{10,11}$)/, '');
