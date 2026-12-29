// Lembrete de vencidos pelo WhatsApp (a chave dele é 'semanal'; o intervalo é em semanas): uma mensagem por pessoa, somando o que ela tem vencido. O servidor manda
// (api/_lib/avisosCobranca.js) e a tela (Admin root → WhatsApp) mostra o texto para cadastrar o modelo na Meta.
import { siglaOu } from './config.js';
import { somarDias, diaDaSemana } from './oraculo.js';

export const MAX_SEMANAS = 8;
// O próximo dia de envio, de hoje em diante. c = { semanalDia, semanalCada (semanas), semanalInicio (de onde conta) }.
export function proximoSemanal(c, hoje) {
  const inicio = c.semanalInicio || hoje;
  let d = inicio > hoje ? inicio : hoje;
  d = somarDias(d, (c.semanalDia - diaDaSemana(d) + 7) % 7);
  if (!c.semanalInicio) return d;
  const semanas = Math.round((Date.parse(d) - Date.parse(inicio)) / (7 * 86400000));
  return somarDias(d, ((c.semanalCada - (semanas % c.semanalCada)) % c.semanalCada) * 7);
}

const MAX_NA_LISTA = 4;
const MAX_DESCRICAO = 60;
const moeda = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const data = (d) => (d ? d.split('-').reverse().join('/') : 'sem data');

// Quem recebe: a pessoa ou o aluno do cadastro. Sem ligação, só junta com o mesmo nome e o mesmo celular no ASAAS.
export const chaveDevedor = (i) => (i.pessoaId ? 'p:' + i.pessoaId : i.alunoId ? 'a:' + i.alunoId : `s:${i.nome}|${i.telefone}`);

// Cobranças vencidas → Map(chave → cobranças da pessoa, a mais antiga primeiro).
export function agruparDevedores(itens) {
  const grupos = new Map();
  for (const i of itens) {
    const k = chaveDevedor(i);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(i);
  }
  for (const g of grupos.values()) g.sort((a, b) => (a.vencimento || '9').localeCompare(b.vencimento || '9'));
  return grupos;
}

// Variáveis do modelo, nesta ordem: {{1}} primeiro nome, {{2}} quantos, {{3}} total, {{4}} quais, {{5}} link.
// Um pagamento só: o link é o da fatura. Vários: o app, onde a pessoa vê e paga cada um; quem não está ligado ao
// cadastro não os vê lá, então vai a fatura mais antiga.
export function variaveisSemanal(cobrancas, app = '') {
  const n = cobrancas.length;
  const quais = cobrancas.slice(0, MAX_NA_LISTA).map((c) => `${(c.descricao || 'Cobrança').slice(0, MAX_DESCRICAO)} (venceu em ${data(c.vencimento)})`);
  if (n > MAX_NA_LISTA) quais.push(`e mais ${n - MAX_NA_LISTA}`);
  const fatura = cobrancas.find((c) => c.link)?.link || '';
  const ligada = !!(cobrancas[0].pessoaId || cobrancas[0].alunoId);
  return ['{{nome}}', n === 1 ? '1 pagamento vencido' : `${n} pagamentos vencidos`, moeda(cobrancas.reduce((s, c) => s + c.valor, 0)),
    quais.join('; '), (n > 1 && ligada && app) || fatura || app || '-'];
}

// Texto pronto para cadastrar o modelo na Meta (que não aceita variável no começo nem no fim).
export const textoModeloSemanal = () => `Olá, {{1}}! Aqui é ${siglaOu('a casa')}. Consta no seu cadastro: {{2}}, no total de {{3}}.\n\n{{4}}.\n\nPara ver e pagar: {{5}}\n\nSe você já pagou, desconsidere esta mensagem. Para não receber mais avisos, responda SAIR.`;
