// Avisos automáticos do Oráculo pelo WhatsApp (sub-aba Oráculo → WhatsApp, só o root). O servidor manda
// (api/_lib/oraculoWhats.js) e a tela configura. A conta da Meta é a mesma dos avisos de cobrança.
import { dataLonga, enderecoCasa, nomeOraculo } from './oraculo.js';
import { siglaOu } from './config.js';

// [chave, rótulo, quando sai, nome sugerido do modelo]
export const AVISOS_ORACULO = [
  ['marcada', 'Consulta marcada', 'Sai na hora em que o pagamento cai e, de novo, quando a pessoa reagenda.', 'oraculo_consulta_marcada'],
  ['lembrete', 'Lembrete da consulta', 'Sai uma vez por dia, pela manhã, para as consultas que estão chegando.', 'oraculo_lembrete'],
];
export const MAX_VARIAVEIS_ORACULO = 4;
export const DIAS_LEMBRETE_MAX = 7;
const inteiro = (v, min, max, padrao) => { const n = Number(v); return v !== '' && v != null && Number.isInteger(n) && n >= min && n <= max ? n : padrao; };

export function normalizarOraculoWhats(o) {
  const r = { dias: inteiro(o?.dias, 1, DIAS_LEMBRETE_MAX, 1) };
  for (const [k] of AVISOS_ORACULO) {
    const a = o?.[k] || {};
    r[k] = {
      ativo: a.ativo === true,
      modelo: String(a.modelo || '').trim(),
      idioma: String(a.idioma || 'pt_BR').trim(),
      variaveis: inteiro(a.variaveis, 0, MAX_VARIAVEIS_ORACULO, MAX_VARIAVEIS_ORACULO),
    };
  }
  return r;
}

// Variáveis do modelo, nesta ordem: {{1}} primeiro nome, {{2}} dia, {{3}} hora, {{4}} como é o atendimento.
export function variaveisConsulta(c) {
  const endereco = enderecoCasa();
  return ['{{nome}}', dataLonga(c.data), c.hora, c.presencial === 'pago' ? 'presencial' + (endereco ? ', ' + endereco : '') : 'a distância'];
}

// Texto pronto para cadastrar o modelo na Meta (que não aceita variável no começo nem no fim).
export function textoModelo(k) {
  const meio = k === 'marcada' ? `Sua consulta com o ${nomeOraculo()} está marcada para` : `Passando para lembrar da sua consulta com o ${nomeOraculo()}, marcada para`;
  return `Olá, {{1}}! Aqui é ${siglaOu('a casa')}. ${meio} {{2}}, às {{3}}. Atendimento: {{4}}.\n\nPara mudar o horário, use Reagendar na aba Oráculo do app. Para não receber mais avisos, responda SAIR.`;
}
