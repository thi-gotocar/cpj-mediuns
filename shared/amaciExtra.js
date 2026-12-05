// Sub-aba Ex-alunos da aba Amaci: aula avulsa, plano anual e reposição (regras sem banco, para a tela e o servidor).
import { orixasDoNome } from './amaci.js';

// Descrições das cobranças no ASAAS.
export const DESCRICAO_AVULSO = 'Amaci - aula avulsa';
export const DESCRICAO_PLANO = 'Amaci - plano anual';
export const VALOR_MAX = 100000;
export const VAGAS_MAX = 500;

// O calendário: os amacis das turmas em aberto (não concluídas).
export function amacisAbertos(eventos, turmas) {
  const abertas = new Set(turmas.filter((t) => !t.concluida).map((t) => t.id));
  return eventos.filter((e) => e.turmas.some((id) => abertas.has(id)));
}

// Amacis da turma do aluno que já passaram sem presença e ainda sem pedido de reposição. Sem orixá no nome, não conta.
export function faltasParaRepor({ eventos, turmaId, presencas, compras, hoje }) {
  const usadas = new Set(compras.filter((c) => c.tipo === 'reposicao' && c.status !== 'cancelada').map((c) => c.origemId));
  return eventos.filter((e) => !!turmaId && e.turmas.includes(turmaId) && e.data < hoje && presencas[e.id] !== 'p'
    && !usadas.has(e.id) && orixasDoNome(e.nome).length);
}

// A falta que este amaci repõe: o mesmo orixá, em outra turma. Nenhuma, null.
export function origemDaReposicao(ev, faltas, turmaId) {
  if (ev.turmas.includes(turmaId)) return null;
  const ks = orixasDoNome(ev.nome);
  return faltas.find((f) => orixasDoNome(f.nome).some((k) => ks.includes(k))) || null;
}

// "1.234,50", "80", "R$ 80,00" → número; vazio = 0; inválido ou fora do limite → null.
export function lerValor(v) {
  let s = String(v ?? '').replace(/R\$|\s/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n <= VALOR_MAX ? n : null;
}
