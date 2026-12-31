// Competições dos Treinos: o root cria, e só entra quem quiser. De quem entra aparecem o nome e o número da competição, para os
// outros participantes e a administração; o resto do Diário continua só da pessoa.
//   disputa: { id, nome, tp, ini, fim, n: participantes, participo, placar: [{ nome, v, eu }] | null }   v em metros ou em dias
// Peso, medidas, cargas e ritmo nunca entram em competição.
import { temExercicio, textoKm } from './corrida.js';

export const TIPOS_DISPUTA = [['corrida', 'Km de corrida'], ['caminhada', 'Km de caminhada'], ['dias', 'Dias com treino']];
export const MAX_NOME_DISPUTA = 60;
export const MAX_DIAS_DISPUTA = 92;
export const MAX_DISPUTAS = 3;           // abertas ao mesmo tempo (o limite também está em treinos_disputa_criar)
export const nomeTipo = (tp) => TIPOS_DISPUTA.find(([k]) => k === tp)?.[1] || '';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const nomeLimpo = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_NOME_DISPUTA).trim() : '');
export const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
// O que falta na competição nova ('' se está certa).
export function faltaNaDisputa(v, hoje) {
  if (!nomeLimpo(v?.nome)) return 'Dê um nome para a competição.';
  if (!nomeTipo(v.tp)) return 'Escolha o que vai contar.';
  if (!DATA.test(v.ini) || !DATA.test(v.fim) || !(diasEntre(v.ini, v.fim) >= 0)) return 'Confira as datas: o fim não pode vir antes do começo.';
  if (diasEntre(v.ini, v.fim) >= MAX_DIAS_DISPUTA) return `A competição pode ter até ${MAX_DIAS_DISPUTA} dias.`;
  if (v.fim < hoje) return 'O fim não pode ser um dia que já passou.';
  return '';
}
export const disputaNova = (v, hoje) => (faltaNaDisputa(v, hoje) ? null : { nome: nomeLimpo(v.nome), tp: v.tp, ini: v.ini, fim: v.fim });

// O número da pessoa, pelos dias dela. A mesma conta de treinos_disputas_ver (db/esquema/diario.js), que soma o dos outros.
// Em dias, cada dia conta uma vez, com musculação, corrida ou caminhada.
export function valorDisputa(dias, { tp, ini, fim }, hoje) {
  const L = (dias || []).filter((d) => d.data >= ini && d.data <= fim && d.data <= hoje);
  if (tp === 'dias') return L.filter((d) => temExercicio(d.dados)).length;
  return L.flatMap((d) => d.dados.corridas || []).reduce((t, c) => t + (c.tp === tp ? c.m : 0), 0);
}
// O placar com a posição (empate divide a mesma). meu: o número da própria pessoa agora, sem esperar o servidor.
export function posicoes(placar, meu) {
  const L = (placar || []).map((x) => (x.eu && meu !== undefined ? { ...x, v: meu } : x)).sort((a, b) => b.v - a.v || a.nome.localeCompare(b.nome, 'pt-BR'));
  return L.map((x) => ({ ...x, pos: L.findIndex((y) => y.v === x.v) + 1 }));
}
export const textoValor = (tp, v) => (tp === 'dias' ? `${v} ${v === 1 ? 'dia' : 'dias'}` : textoKm(v));
export function textoPrazo({ ini, fim }, hoje) {
  if (hoje < ini) { const n = diasEntre(hoje, ini); return n === 1 ? 'começa amanhã' : `começa em ${n} dias`; }
  if (hoje > fim) return 'terminou';
  const n = diasEntre(hoje, fim);
  return n === 0 ? 'termina hoje' : n === 1 ? 'termina amanhã' : `faltam ${n} dias`;
}
