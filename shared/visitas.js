// Quem entrou em cada aba (bloco do Admin root). O app avisa o servidor quando a pessoa abre uma aba; o banco guarda
// uma linha por pessoa, aba e dia (com quantas vezes e a última hora) e apaga o que tem mais de VISITAS_DIAS dias.
// O root não entra na lista, nem o "Ver como".

import { rotuloCorrente } from './config.js';

export const VISITAS_DIAS = 7;
// Opção da lista que junta todas as abas.
export const TODAS_ABAS = 'todas';

// A sub-aba Saúde (e o cadastro de treinos) fica de fora de propósito: quem a abre é dado de saúde. Treinos conta: mostra só quem entrou, não o que registrou.
// Abas que contam, com o nome que aparece na tela (data-tab do index.html → rótulo).
export const ABAS_VISITA = [
  ['gira', 'Geral'], ['agenda', 'Gira'], ['hist', 'Histórico'], ['diario', 'Diário'], ['treinos', 'Treinos'], ['perfil', 'Perfil'],
  ['oferendas', 'Eventos'], ['ervas', 'Ervas'], ['guias', 'Compras'], ['pedidos', 'Pedidos'], ['asaas', 'ASAAS'],
  ['amaci', 'Amaci'], ['fotos', 'Fotos'], ['curimba', 'Curimba'], ['videos', 'Vídeos'], ['transparencia', 'Transparência'], ['financeiro', 'Financeiro'], ['assinaturas', 'Assinaturas'], ['avisosAsaas', 'Avisos do ASAAS'],
  ['oraculo', 'Oráculo'], ['gratidao', 'Gratidão 21 dias'],
];
export const rotuloAba = (k) => (k === TODAS_ABAS ? 'Todas' : ABAS_VISITA.find(([x]) => x === k)?.[1] || k);
export const abaValida = (k) => ABAS_VISITA.some(([x]) => x === k);

// Ordem dos grupos do cadastro na lista: Corrente, Curimba, as turmas de alunos (por nome), os sem turma e os outros.
const ORDEM_FIXA = ['Corrente', 'Curimba'];
const FIM = ['Alunos sem turma', 'Outros'];
export function ordemGrupo(a, b) {
  const pos = (g) => (ORDEM_FIXA.includes(g) ? ORDEM_FIXA.indexOf(g) : FIM.includes(g) ? 100 + FIM.indexOf(g) : 10);
  return pos(a) - pos(b) || a.localeCompare(b, 'pt-BR', { numeric: true });
}

// Os dias da tabela, do mais antigo até hoje ('aaaa-mm-dd').
export function diasVisitas(hoje) {
  const [a, m, d] = hoje.split('-').map(Number);
  return Array.from({ length: VISITAS_DIAS }, (_, i) => new Date(Date.UTC(a, m - 1, d - (VISITAS_DIAS - 1 - i))).toISOString().slice(0, 10));
}

// Linhas do banco ({ chave, aba, dia, nome, grupo, vezes, ultima }) de uma aba (ou todas)
// → [{ grupo, pessoas: [{ nome, ultima, vezes, dias, datas }] }].
export function agruparVisitas(linhas, aba) {
  const porPessoa = new Map();
  for (const v of linhas || []) {
    if (aba !== TODAS_ABAS && v.aba !== aba) continue;
    const p = porPessoa.get(v.chave) || { nome: v.nome, grupo: v.grupo, ultima: '', vezes: 0, dias: 0, datas: new Set() };
    p.vezes += Number(v.vezes) || 0;
    p.datas.add(v.dia);
    p.dias = p.datas.size;
    if (v.ultima > p.ultima) p.ultima = v.ultima;
    porPessoa.set(v.chave, p);
  }
  const grupos = new Map();
  for (const p of porPessoa.values()) {
    if (!grupos.has(p.grupo)) grupos.set(p.grupo, []);
    grupos.get(p.grupo).push(p);
  }
  return [...grupos.entries()].sort(([a], [b]) => ordemGrupo(a, b))
    .map(([grupo, pessoas]) => ({ grupo: grupo === 'Corrente' ? rotuloCorrente() : grupo, pessoas: pessoas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) }));
}

// Texto para o WhatsApp: título, e por grupo os nomes com os dias de uso e a última entrada.
export function textoVisitas(grupos, aba, quando) {
  const total = grupos.reduce((s, g) => s + g.pessoas.length, 0);
  const L = [aba === TODAS_ABAS ? '👀 *Quem usou o app*' : `👀 *Quem entrou na aba ${rotuloAba(aba)}*`, `Últimos ${VISITAS_DIAS} dias · ${total} pessoa${total === 1 ? '' : 's'}`];
  for (const g of grupos) {
    L.push('', `*${g.grupo}* (${g.pessoas.length})`);
    g.pessoas.forEach((p) => L.push(`• ${p.nome} — ${p.dias} de ${VISITAS_DIAS} dias · ${quando(p.ultima)}`));
  }
  if (!total) L.push('', 'Ninguém entrou nesses dias.');
  return L.join('\n');
}
