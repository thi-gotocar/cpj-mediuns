// Pedido de treino (sub-aba Treinos): a pessoa pede, o root responde com um treino e um recado, e ela decide se usa.
// Fica fora do Diário, na tabela treinos_pedidos: é a única parte dos Treinos que a administração lê.
//   dados:    { obj, nivel, dias, onde, dor, obs }   dor e obs opcionais
//   resposta: { recado, ficha }                      ficha no formato de shared/treino.js, sem cargas; pelo menos um dos dois
//   situacao: novo → andamento → enviado → concluido (fim: usou ou dispensou). Um aberto por vez; cancelar apaga.
import { fichaTreino } from './treino.js';

export const OBJETIVOS = [['forca', 'Ganhar força'], ['massa', 'Ganhar massa'], ['emagrecer', 'Emagrecer'], ['saude', 'Saúde e disposição'], ['voltar', 'Voltar a treinar'], ['outro', 'Outro']];
export const NIVEIS = [['inicio', 'Nunca treinei'], ['basico', 'Básico'], ['intermediario', 'Intermediário'], ['avancado', 'Avançado']];
export const LUGARES = [['academia', 'Academia'], ['halteres', 'Em casa, com halteres'], ['casa', 'Em casa, sem nada'], ['livre', 'Ao ar livre']];
export const MAX_DOR = 300;
export const MAX_OBS_PEDIDO = 400;
export const MAX_RECADO = 500;
export const SITUACOES = { novo: 'Novo', andamento: 'Em andamento', enviado: 'Enviado', concluido: 'Concluído' };

const texto = (v, max) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, max).trim() || undefined : undefined);
const limpo = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
export const nomeOpcao = (L, k) => L.find(([x]) => x === k)?.[1] || '';

// O que falta no pedido ('' se está completo).
export function faltaNoPedido(v) {
  const tem = (L, k) => L.some(([x]) => x === k);
  if (!tem(OBJETIVOS, v?.obj)) return 'Escolha o objetivo.';
  if (!tem(NIVEIS, v.nivel)) return 'Escolha o seu nível.';
  if (!(Number.isInteger(v.dias) && v.dias >= 1 && v.dias <= 7)) return 'Escolha quantos dias por semana.';
  if (!tem(LUGARES, v.onde)) return 'Escolha onde vai treinar.';
  if (v.obj === 'outro' && !texto(v.obs, MAX_OBS_PEDIDO)) return 'Conte o objetivo no campo de observação.';
  return '';
}
export const pedidoTreino = (v) => (faltaNoPedido(v) ? null : limpo({ obj: v.obj, nivel: v.nivel, dias: v.dias, onde: v.onde, dor: texto(v.dor, MAX_DOR), obs: texto(v.obs, MAX_OBS_PEDIDO) }));
// A resposta limpa, ou null se não tem nem recado nem treino.
export function respostaTreino(v) {
  const F = fichaTreino(v?.ficha), recado = texto(v?.recado, MAX_RECADO);
  const ficha = F?.treinos.length ? { ...F, treinos: F.treinos.map((t) => ({ ...t, ex: t.ex.map(({ c, u, ...x }) => x) })) } : undefined;
  return recado || ficha ? limpo({ recado, ficha }) : null;
}
// 'Ganhar força · Básico · 3 dias por semana · Academia'
export const resumoPedido = (d) => [nomeOpcao(OBJETIVOS, d.obj), nomeOpcao(NIVEIS, d.nivel), `${d.dias} ${d.dias === 1 ? 'dia' : 'dias'} por semana`, nomeOpcao(LUGARES, d.onde)].join(' · ');
