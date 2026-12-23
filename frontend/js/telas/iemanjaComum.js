// Iemanjá: estado da tela (ui) e ajudantes usados pela tela e pelas partes (compartilhar, transporte).

import { estado } from '../estado.js';

// sel: o que está escolhido nos combos de Associar e Trocar (para um redesenho não apagar);
// escolha: janela "de qual oferenda?" das listas de pessoas ou de itens.
// novoTransp: formulário do transporte aberto ({ id?, descricao, responsavelId, vagas, valor, detalhes }); com id, edita aquele transporte.
// abaId: a sub-aba aberta (nulo = Iemanjá; senão, uma criada no modelo dela); quem muda é o conteudo() do iemanja.js.
export const ui = { abaId: null, abertos: new Set(), edit: null, janela: null, rascunho: {}, sel: {}, escolha: null, novoTransp: null };

export const val = (id) => document.getElementById(id)?.value ?? '';

// A visão CPJ/Alunos do root mostra o que a corrente vê.
export const comoAdmin = (ev) => ev.admin && (estado.me?.papel !== 'root' || estado.visaoRoot === 'root');

export const souRoot = () => !!estado.iemanja?.root && estado.visaoRoot === 'root';

export const seta = (k) => `<span class="seta" aria-hidden="true">${ui.abertos.has(k) ? '▾' : '▸'}</span>`;

export const moeda = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const icone = (i, t) => `<span aria-hidden="true">${i}</span> ${t}`;

export const nomeGrupo = (g) => g.nome || `Grupo ${g.ordem}`;

// Categorias do evento: valem para todas as oferendas (grupos) e dão a ordem dos itens.
export const categoriasDe = (ev) => ev.categorias || [];

// Item de todos: cada pessoa do grupo é responsável (aparece como 'Todos do grupo').
export const TODOS_GRUPO = 'Todos do grupo';

export const itensDe = (g) => g.itens.map((i) => (i.todos ? { ...i, todosRotulo: TODOS_GRUPO } : i));

// A pessoa tem item no grupo: assumiu algum ou há item de todos.
export const temItemNo = (g, chave) => g.itens.some((i) => i.todos || i.doacoes.some((d) => d.chave === chave));

export const paraCompartilhar = (ev, g) => ({ id: g.id, titulo: `${ev.nome} · ${nomeGrupo(g)}`, data: ev.data, responsavel: g.responsavel, porMedium: false, itens: itensDe(g), categorias: categoriasDe(ev), detalhes: ev.detalhes || '', semEntrega: true });

// Situação na Festa de Iemanjá, junto do nome (admins do evento), só na sub-aba Iemanjá. Sem a leitura da festa (ou desligada), não aparece nada.
const FESTA_SELO = { pago: ['pago', '✅ Pago'], diferenca: ['pendente', '🟠 Falta diferença'], pendente: ['pendente', '⏳ Pendente'], sem: ['nao_vai', '⬜ Sem link'] };

export const sitFesta = (chave) => (!ui.abaId && estado.festa && !estado.festa.desligado ? estado.festa.pessoas?.find((p) => p.chave === chave)?.situacao : null);

export const temFesta = () => !!(!ui.abaId && estado.festa && !estado.festa.desligado && estado.festa.pessoas?.some((p) => p.chave));

export function seloFesta(chave) {
  const s = FESTA_SELO[sitFesta(chave)];
  return s ? `<br><small class="st-med ${s[0]}">${s[1]}</small>` : '';
}

export const grupoDe = (id) => {
  const ev = estado.iemanja?.eventos?.find((e) => e.grupos.some((x) => x.id === id));
  return { ev, g: ev?.grupos.find((x) => x.id === id) };
};

export const eventosDaAba = () => estado.iemanja.eventos.filter((e) => (e.abaId || null) === ui.abaId);

export const eventoAberto = () => eventosDaAba().find((e) => !e.encerradoEm);

export const itemDe = (id) => eventoAberto()?.grupos.flatMap((g) => g.itens).find((i) => i.id === id);
