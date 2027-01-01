// Treinos (sub-aba do Diário): a ficha, o que foi feito em cada dia e a evolução da carga. Sem banco: tudo fica nos dados do
// dia do Diário (shared/diario.js normalizarDia).
//   fichaTreino: { nome, treinos: [{ nome, obs, ex: [{ n: nome, s: séries, r: repetições (texto), i: intervalo (s), c: [carga], u: 'lb', par }] }] }
//     gravada no dia em que muda e valendo dali em diante; treinos vazio: sem ficha. par: combinado com o exercício de cima.
//   treinos: [{ t: nome do treino, h, ini: 'HH:MM:SS', min, auto, ex: [{ n, c, u, r }] }], só os exercícios feitos. ini: tocou em
//     Iniciar; min: duração em minutos (Finalizar ou digitada); com ini e sem min, está em andamento. c: uma carga (todas as séries) ou
//     uma por série; sem u, em kg. auto: foi o treino que marcou a atividade física do dia.
//     r (no dia): repetições feitas, opcional; uma (todas as séries) ou uma por série, na mesma ordem da carga (0: não anotada).
//     v (na ficha): o código do vídeo no YouTube.
// O exercício é reconhecido pelo nome: trocar de ficha não quebra a evolução.
// O cadastro do root (exercícios com vídeo e treinos prontos) está no fim do arquivo.

import { idDoYoutube } from './videos.js';
import { VIDEOS_EXERCICIOS } from './videosExercicios.js';

export const MAX_TREINOS = 12;        // por ficha
export const MAX_EXERCICIOS = 30;     // por treino
export const MAX_TREINOS_DIA = 6;
export const MAX_SERIES = 12;
export const MAX_NOME_TREINO = 80;
export const MAX_REPS = 20;
export const MAX_OBS_TREINO = 400;
export const MAX_CARGA = 1000;
export const MAX_REPS_FEITAS = 200;
export const MAX_DURACAO = 600;       // minutos
const KG_POR_LB = 0.45359237;

const limpo = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
// Sem o que tem significado no texto da ficha (| no meio; #, > e + no começo).
const nome = (v, max = MAX_NOME_TREINO) => (typeof v === 'string' ? v.replace(/[|\s]+/g, ' ').replace(/^[#>+\s]+/, '').trim().slice(0, max).trim() || undefined : undefined);
const video = (v) => (typeof v === 'string' && idDoYoutube(v)) || undefined;
export const linkVideo = (v) => `https://youtu.be/${v}`;
const inteiro = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : undefined);
export const mesmoNome = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

// Carga digitada: número (vírgula aceita), 0 ou vazio = sem carga (0); null = inválida.
export function lerCarga(v) {
  const t = String(v ?? '').replace(',', '.').trim();
  if (!t) return 0;
  const n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  return n >= 0 && n <= MAX_CARGA ? Math.round(n * 100) / 100 : null;
}
// Todas iguais vira uma só; sem nenhuma carga, undefined.
export function cargas(v) {
  if (!Array.isArray(v)) return undefined;
  const L = v.slice(0, MAX_SERIES).map((x) => (typeof x === 'number' ? lerCarga(x) : null));
  if (!L.some(Boolean) || L.includes(null)) return undefined;
  return L.every((x) => x === L[0]) ? [L[0]] : L;
}
// Repetições feitas digitadas: '12' ou uma por série ('12/10/8'; vírgula, ponto, traço e espaço também separam). Vazio: [];
// null = inválida.
export function lerReps(v) {
  const t = String(v ?? '').trim();
  if (!t) return [];
  const L = t.split(/[\s/,.;-]+/).filter(Boolean).map((x) => (/^\d{1,3}$/.test(x) ? Number(x) : NaN));
  return L.length && L.length <= MAX_SERIES && L.every((n) => n <= MAX_REPS_FEITAS) ? L : null;
}
// Todas iguais viram uma só; nenhuma feita, undefined.
export function reps(v) {
  if (!Array.isArray(v) || v.length > MAX_SERIES || !v.some(Boolean) || !v.every((n) => Number.isInteger(n) && n >= 0 && n <= MAX_REPS_FEITAS)) return undefined;
  return v.every((n) => n === v[0]) ? [v[0]] : v;
}
const comCarga = (x) => { const c = cargas(x.c); return { c, u: c && x.u === 'lb' ? 'lb' : undefined }; };
const semRepetir = (L, k) => L.filter((x, i) => x && L.findIndex((y) => y && mesmoNome(y[k], x[k])) === i);

export function fichaTreino(v) {
  if (!v || !Array.isArray(v.treinos)) return undefined;
  const treinos = semRepetir(v.treinos.map((t) => {
    const n = nome(t?.nome);
    const ex = semRepetir((Array.isArray(t?.ex) ? t.ex : []).map((x) => {
      const nx = nome(x?.n);
      return nx ? limpo({ n: nx, s: inteiro(x.s, 1, MAX_SERIES), r: nome(x.r, MAX_REPS), i: inteiro(x.i, 1, 3600), ...comCarga(x), v: video(x.v), par: x.par === true ? true : undefined }) : null;
    }), 'n').slice(0, MAX_EXERCICIOS);
    if (ex[0]) delete ex[0].par;
    const obs = typeof t?.obs === 'string' ? t.obs.replace(/\r/g, '').trim().slice(0, MAX_OBS_TREINO).trim() || undefined : undefined;
    return n && ex.length ? limpo({ nome: n, obs, ex }) : null;
  }), 'nome').slice(0, MAX_TREINOS);
  return treinos.length || !v.treinos.length ? limpo({ nome: nome(v.nome), treinos }) : undefined;   // só itens inválidos não apaga a ficha
}

export const emAndamento = (x) => !!x?.ini && !x.min;
export function treinosDoDia(v) {
  if (!Array.isArray(v)) return undefined;
  const L = semRepetir(v.map((x) => {
    const t = nome(x?.t);
    const ex = semRepetir((Array.isArray(x?.ex) ? x.ex : []).map((e) => { const n = nome(e?.n); return n ? limpo({ n, ...comCarga(e), r: reps(e.r) }) : null; }), 'n').slice(0, MAX_EXERCICIOS);
    const h = typeof x?.h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.h) ? x.h : undefined;
    const ini = typeof x?.ini === 'string' && /^([01]\d|2[0-3])(:[0-5]\d){2}$/.test(x.ini) ? x.ini : undefined;
    const min = inteiro(x?.min, 1, MAX_DURACAO);
    // Sem exercício, só fica o que está em andamento (acabou de iniciar).
    return t && (ex.length || (ini && !min)) ? limpo({ t, h, ini, min, auto: x.auto === true ? true : undefined, ex }) : null;
  }), 't').slice(0, MAX_TREINOS_DIA);
  return L.length ? L : undefined;
}

// A ficha que vale numa data (a última gravada até ela) ou null.
export function fichaEm(dias, data) {
  let F = null, em = '';
  for (const x of dias || []) if (x.dados?.fichaTreino && x.data <= data && x.data >= em) { F = x.dados.fichaTreino; em = x.data; }
  return F?.treinos.length ? F : null;
}

const antesDe = (dias, data) => (dias || []).filter((x) => x.data < data).sort((a, b) => b.data.localeCompare(a.data));
// A última vez que o treino foi feito antes da data ('AAAA-MM-DD' ou null).
export const ultimoTreino = (dias, data, t) => antesDe(dias, data).find((x) => (x.dados?.treinos || []).some((y) => y.ex.length && mesmoNome(y.t, t)))?.data || null;
// A última carga do exercício antes da data, em qualquer treino: { data, c, u, r } ou null. campo 'r': as últimas repetições.
export function ultimaCarga(dias, data, n, campo = 'c') {
  for (const x of antesDe(dias, data)) {
    const e = (x.dados?.treinos || []).flatMap((y) => y.ex).find((y) => mesmoNome(y.n, n) && y[campo]);
    if (e) return limpo({ data: x.data, c: e.c, u: e.u, r: e.r });
  }
  return null;
}

// Duração média dos treinos (minutos) nas datas de desde a ate, só dos que têm duração: { media, n }.
export function duracaoMedia(dias, desde, ate) {
  const L = (dias || []).filter((x) => x.data >= desde && x.data <= ate).flatMap((x) => (x.dados?.treinos || []).filter((t) => t.min).map((t) => t.min));
  return { media: L.length ? Math.round(L.reduce((s, m) => s + m, 0) / L.length) : null, n: L.length };
}
export const textoDuracao = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

const numero = (n) => String(n).replace('.', ',');
export const textoCarga = (x) => (x?.c ? `${x.c.map(numero).join('/')} ${x.u || 'kg'}` : '');
const maiorKg = (x) => Math.round(Math.max(...x.c) * (x.u === 'lb' ? KG_POR_LB : 1) * 10) / 10;

// O que foi feito no exercício: '20 kg × 12', '20 kg × 12/10/8' ou, com pesos diferentes, série a série: '5 kg × 10 · 7 kg × 8'.
// Série sem repetição anotada: só o peso.
export function textoFeito(x) {
  if (!x?.r) return textoCarga(x);
  if (!x.c) return `${x.r.map((n) => n || '–').join('/')} reps`;
  if (x.c.length === 1) return `${textoCarga(x)} × ${x.r.map((n) => n || '–').join('/')}`;
  if (x.r.length > 1 && x.r.length !== x.c.length) return `${textoCarga(x)} · ${x.r.join('/')} reps`;
  return x.c.map((c, i) => { const r = x.r[x.r.length > 1 ? i : 0], p = c ? `${numero(c)} ${x.u || 'kg'}` : 'sem peso'; return r ? `${p} × ${r}` : p; }).join(' · ');
}
// Média de repetições por série (as em branco não contam) ou null. Com pesos diferentes, só das séries do maior peso.
function mediaReps(x) {
  if (!x.r) return null;
  const maior = Math.max(...(x.c || [0]));
  const L = x.r.filter((n, i) => n && (!x.c || x.c.length !== x.r.length || x.c[i] === maior));
  return L.length ? umaCasa(L.reduce((s, n) => s + n, 0) / L.length) : null;
}
const umaCasa = (n) => Math.round(n * 10) / 10;

// Evolução por exercício, até hoje, do feito há menos tempo. un 'kg': pela maior carga do dia (lb convertida); un 'rep':
// exercício sem nenhuma carga, pela média de repetições por série. rep: a média no ponto (ou null; com pesos diferentes, a das séries do maior peso).
// → [{ n, un, pontos: [{ data, v, rep, texto }], primeira, ultima, recorde }]
export function evolucaoCargas(dias, hoje) {
  const M = new Map();
  for (const x of [...(dias || [])].filter((d) => d.data <= hoje).sort((a, b) => a.data.localeCompare(b.data))) {
    for (const e of (x.dados?.treinos || []).flatMap((t) => t.ex)) {
      if (!e.c && !e.r) continue;
      const k = e.n.toLowerCase();
      const p = { data: x.data, kg: e.c ? maiorKg(e) : 0, rep: mediaReps(e), texto: textoFeito(e) };
      const E = M.get(k) || M.set(k, { n: e.n, P: [] }).get(k);
      const ult = E.P.at(-1);
      E.n = e.n;
      if (ult?.data !== x.data) E.P.push(p);
      else if (p.kg > ult.kg || (p.kg === ult.kg && p.rep > ult.rep)) E.P[E.P.length - 1] = p;
    }
  }
  return [...M.values()].map(({ n, P }) => {
    const un = P.some((p) => p.kg) ? 'kg' : 'rep';
    const pontos = P.filter((p) => p[un]).map(({ data, kg, rep, texto }) => ({ data, v: un === 'kg' ? kg : rep, rep, texto }));
    return { n, un, pontos, primeira: pontos[0].v, ultima: pontos.at(-1).v, recorde: Math.max(...pontos.map((p) => p.v)) };
  }).sort((a, b) => b.pontos.at(-1).data.localeCompare(a.pontos.at(-1).data) || a.n.localeCompare(b.n, 'pt-BR'));
}
export const unidadeEvolucao = (un) => (un === 'rep' ? 'reps' : un);
// Do primeiro ao último ponto: { dif, un }. Com a mesma carga, conta a média de repetições.
export function mudancaEvolucao(E) {
  const a = E.pontos[0], b = E.pontos.at(-1), dif = umaCasa(b.v - a.v);
  return !dif && E.un === 'kg' && a.rep && b.rep ? { dif: umaCasa(b.rep - a.rep), un: 'rep' } : { dif, un: E.un };
}
// O gráfico do exercício, com o histórico todo. Carga que nunca mudou: vai pela média de repetições, se ela mudou (só os dias
// com repetição anotada). pos: lugar do dia no tempo, de 0 (primeiro) a 1 (último). → { un, pontos: [{ data, v, texto, pos }] }
export function pontosGrafico(E) {
  const R = E.pontos.filter((p) => p.rep), muda = (L) => new Set(L).size > 1;
  const porRep = E.un === 'kg' && !muda(E.pontos.map((p) => p.v)) && muda(R.map((p) => p.rep));
  return { un: porRep ? 'rep' : E.un, pontos: noTempo((porRep ? R : E.pontos).map((p) => ({ data: p.data, v: porRep ? p.rep : p.v, texto: p.texto }))) };
}
export function noTempo(P) {
  const ini = Date.parse(P[0].data), total = Date.parse(P.at(-1).data) - ini;
  return P.map((p) => ({ ...p, pos: total ? (Date.parse(p.data) - ini) / total : 0.5 }));
}
// '+4 kg', '−2 reps' ou '' (igual).
export function textoMudanca(E) {
  const { dif, un } = mudancaEvolucao(E);
  return dif ? `${dif > 0 ? '+' : '−'}${numero(Math.abs(dif))} ${unidadeEvolucao(un)}` : '';
}

// ---------- o corpo (peso e medidas) ----------
// No dia: peso (kg, o mesmo da Saúde) e medidas: { cintura, … } em cm, todas opcionais. [chave, nome, unidade, mínimo, máximo]
export const CORPO = [['peso', 'Peso', 'kg', 20, 350], ['cintura', 'Cintura', 'cm', 30, 250], ['quadril', 'Quadril', 'cm', 30, 250],
  ['peito', 'Peito', 'cm', 30, 250], ['braco', 'Braço', 'cm', 10, 100], ['coxa', 'Coxa', 'cm', 20, 150]];
// Valor digitado (vírgula aceita, 1 casa); vazio = 0; null = inválido.
export function lerCorpo(k, v) {
  const t = String(v ?? '').replace(',', '.').trim(), [, , , min, max] = CORPO.find((c) => c[0] === k);
  if (!t) return 0;
  const n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  return n >= min && n <= max ? umaCasa(n) : null;
}
export function medidasDoDia(v) {
  if (!v || typeof v !== 'object') return undefined;
  const M = limpo(Object.fromEntries(CORPO.slice(1).map(([k]) => [k, (typeof v[k] === 'number' && lerCorpo(k, v[k])) || undefined])));
  return Object.keys(M).length ? M : undefined;
}
// Só o que tem registro até hoje → [{ k, n, un, pontos: [{ data, v, texto, pos }], ultima }]
export function evolucaoCorpo(dias, hoje) {
  const D = (dias || []).filter((x) => x.data <= hoje).sort((a, b) => a.data.localeCompare(b.data));
  return CORPO.map(([k, n, un]) => {
    const P = D.map((x) => ({ data: x.data, v: k === 'peso' ? x.dados?.peso : x.dados?.medidas?.[k] })).filter((p) => p.v);
    return P.length ? { k, n, un, pontos: noTempo(P.map((p) => ({ ...p, texto: `${numero(p.v)} ${un}` }))), ultima: P.at(-1).v } : null;
  }).filter(Boolean);
}

// Os números do relatório, nas datas de desde a ate. subiu, igual e desceu: a evolução de quem tem dois registros ou mais no
// período. recordes: carga acima de todas as anteriores ao período (exercício que começou nele não conta).
export function relatorioTreinos(dias, desde, ate) {
  const D = (dias || []).filter((x) => x.data >= desde && x.data <= ate && (x.dados?.treinos || []).some((t) => t.ex.length));
  const T = new Map();
  let exercicios = 0;
  for (const t of D.flatMap((x) => x.dados.treinos).filter((y) => y.ex.length)) {
    exercicios += t.ex.length;
    const k = t.t.toLowerCase(), x = T.get(k) || T.set(k, { t: t.t, n: 0 }).get(k);
    x.n++;
  }
  const E = evolucaoCargas(D, ate).sort((a, b) => a.n.localeCompare(b.n, 'pt-BR'));
  const comDois = E.filter((e) => e.pontos.length > 1).map((e) => [e, mudancaEvolucao(e).dif]);
  const antes = new Map(evolucaoCargas((dias || []).filter((x) => x.data < desde), ate).map((e) => [e.n.toLowerCase(), e]));
  const recordes = E.filter((e) => e.un === 'kg' && antes.get(e.n.toLowerCase())?.un === 'kg' && e.recorde > antes.get(e.n.toLowerCase()).recorde)
    .map((e) => ({ n: e.n, texto: e.pontos.find((p) => p.v === e.recorde).texto }));
  return { dias: D.length, exercicios, treinos: [...T.values()].sort((a, b) => b.n - a.n || a.t.localeCompare(b.t, 'pt-BR')), media: duracaoMedia(dias, desde, ate).media,
    subiu: comDois.filter(([, d]) => d > 0).map(([e]) => e), igual: comDois.filter(([, d]) => !d).map(([e]) => e), desceu: comDois.filter(([, d]) => d < 0).map(([e]) => e), recordes };
}

// ---------- a ficha em texto (para colar e editar) ----------
//   Ficha: nome            (opcional)
//   # Treino               começa um treino
//   > orientação           (opcional)
//   Exercício | 3x12 | 40s | 18 kg | link do YouTube     séries x repetições, intervalo, carga e vídeo, em qualquer ordem e opcionais
//   + Exercício | …        combinado com o de cima
export const MAX_TEXTO_FICHA = 20000;
export function fichaTexto(F) {
  if (!F) return '';
  const ex = (x) => [`${x.par ? '+ ' : ''}${x.n}`, x.s ? `${x.s}x${x.r || '1'}` : x.r ? `1x${x.r}` : '', x.i ? `${x.i}s` : '', textoCarga(x), x.v ? linkVideo(x.v) : ''].filter(Boolean).join(' | ');
  return [...(F.nome ? [`Ficha: ${F.nome}`] : []), ...F.treinos.map((t) => [`# ${t.nome}`, ...(t.obs ? t.obs.split('\n').map((l) => `> ${l}`) : []), ...t.ex.map(ex)].join('\n'))].join('\n\n');
}
// → { ficha, erros: ['Linha 3: …'] }; com erro, ficha é null (nada se perde calado).
export function lerFicha(txt) {
  const F = { treinos: [] }, erros = [];
  String(txt || '').split('\n').forEach((bruta, i) => {
    const l = bruta.trim(), erro = (m) => erros.push(`Linha ${i + 1}: ${m}`);
    if (!l) return;
    const t = F.treinos.at(-1);
    if (/^ficha:/i.test(l)) { F.nome = l.slice(6).trim(); return; }
    if (l.startsWith('#')) {
      const n = nome(l);
      if (!n) erro('falta o nome do treino.');
      else if (F.treinos.some((x) => mesmoNome(x.nome, n))) erro(`já existe um treino "${n}".`);
      F.treinos.push({ nome: n || '', ex: [] });
      return;
    }
    if (!t) { erro('comece com o nome do treino (ex.: # Treino A).'); return; }
    if (l.startsWith('>')) { t.obs = [t.obs, l.slice(1).trim()].filter(Boolean).join('\n'); return; }
    const [n0, ...partes] = l.split('|').map((x) => x.trim());
    const x = { n: nome(n0) };
    if (!x.n) { erro('falta o nome do exercício.'); return; }
    if (t.ex.some((y) => mesmoNome(y.n, x.n))) { erro(`"${x.n}" já está neste treino.`); return; }
    if (l.startsWith('+')) { if (t.ex.length) x.par = true; else erro('o primeiro exercício não tem com quem combinar (tire o +).'); }
    for (const p of partes.filter(Boolean)) {
      const sr = p.match(/^(\d+)\s*[x×]\s*(.+)$/i), int = p.match(/^(\d+)\s*(s|seg|min)$/i), cg = p.match(/^([\d.,]+(?:\s*\/\s*[\d.,]+)*)\s*(kg|lbs?)?$/i);
      if (/youtu\.?be/i.test(p)) { x.v = video(p); if (!x.v) erro('não entendi o link do YouTube.'); }
      else if (sr) { x.s = Number(sr[1]); x.r = sr[2]; if (!inteiro(x.s, 1, MAX_SERIES)) erro(`séries de 1 a ${MAX_SERIES}.`); if (x.r.length > MAX_REPS) erro(`repetições com até ${MAX_REPS} letras.`); }
      else if (int) { x.i = Number(int[1]) * (/min/i.test(int[2]) ? 60 : 1); if (!inteiro(x.i, 1, 3600)) erro('intervalo de até 60 min.'); }
      else if (cg) { x.c = cg[1].split('/').map(lerCarga); if (x.c.includes(null) || x.c.length > MAX_SERIES) erro(`não entendi a carga "${p}".`); if (/lb/i.test(cg[2] || '')) x.u = 'lb'; }
      else erro(`não entendi "${p}".`);
    }
    t.ex.push(x);
    if (t.ex.length === MAX_EXERCICIOS + 1) erro(`máximo de ${MAX_EXERCICIOS} exercícios por treino.`);
  });
  F.treinos.forEach((t) => {
    if (!t.ex.length) erros.push(`O treino "${t.nome}" está sem exercícios.`);
    if ((t.obs || '').length > MAX_OBS_TREINO) erros.push(`Orientação do treino "${t.nome}": até ${MAX_OBS_TREINO} letras.`);
  });
  if (F.treinos.length > MAX_TREINOS) erros.push(`Máximo de ${MAX_TREINOS} treinos por ficha.`);
  if (!F.treinos.length && !erros.length) erros.push('A ficha está vazia.');
  return { ficha: erros.length ? null : fichaTreino(F), erros };
}

// ---------- o cadastro do root: exercícios e treinos prontos ----------
//   { exercicios: [{ id, n, v, s, r, i }], blocos: [{ id, n }], treinos: [{ id, nome, obs, b: id do bloco, off: escondido das pessoas, ex: [{ e: id do exercício, s, r, i, par }] }] }
// Blocos juntam os treinos prontos (Básico, Intermediário…); treino sem bloco também aparece. Cadastro que nunca salvou blocos usa os iniciais.
// No exercício, s, r e i são o ponto de partida ao montar um treino. Quem escolhe um treino pronto leva uma cópia para a
// própria ficha: mudar o cadastro depois não mexe na ficha de ninguém.
export const MAX_CATALOGO = 300;
export const MAX_PRONTOS = 120;
export const MAX_BLOCOS = 40;
const BLOCOS_INICIAIS = [{ id: 'basico', n: 'Básico' }, { id: 'intermed', n: 'Intermediário' }];
export const blocosDe = (C) => C.blocos || BLOCOS_INICIAIS;
// Os treinos prontos juntos por bloco, só os blocos com treino: [{ id, n, treinos }]; os sem bloco vêm no fim (id e n vazios).
export function prontosPorBloco(C) {
  return [...blocosDe(C), { id: '', n: '' }].map((b) => ({ ...b, treinos: C.treinos.filter((t) => (t.b || '') === b.id) })).filter((b) => b.treinos.length);
}
// Na tela da pessoa, os blocos vêm em grupos, pelo começo do nome (Básico e Básico 2 → Básico), nesta ordem; bloco de outro nome é um
// grupo só dele, depois. → [{ k, n, blocos }]; k: a chave do grupo; n vazio: os treinos sem bloco.
export const GRUPOS_MODELOS = ['Básico', 'Intermediário', 'Avançado', 'Miniband', 'Calistenia'];
const simples = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function gruposProntos(C) {
  const B = prontosPorBloco(C), grupoDe = (b) => GRUPOS_MODELOS.find((g) => simples(b.n).split(/[^a-z]+/)[0] === simples(g));
  return [...GRUPOS_MODELOS.map((n) => ({ k: `g:${n}`, n, blocos: B.filter((b) => grupoDe(b) === n) })),
    ...B.filter((b) => !grupoDe(b)).map((b) => ({ k: `b:${b.id}`, n: b.n, blocos: [b] }))].filter((g) => g.blocos.length);
}
// Partes do Meu progresso que o root pode esconder das pessoas; ficam no cadastro, em ocultos.
const OCULTAVEIS = ['evolucao', 'relatorio'];
export const CATALOGO_VAZIO = { rev: 0, exercicios: [], treinos: [] };
const idCurto = (v) => (typeof v === 'string' && /^[a-z0-9]{1,12}$/.test(v) ? v : undefined);
const plano = (x) => ({ s: inteiro(x.s, 1, MAX_SERIES), r: nome(x.r, MAX_REPS), i: inteiro(x.i, 1, 3600) });
// O cadastro limpo, ou null se algum item for inválido ou repetido (nada some calado).
export function catalogoTreinos(c) {
  if (!Array.isArray(c?.exercicios) || !Array.isArray(c?.treinos) || c.exercicios.length > MAX_CATALOGO || c.treinos.length > MAX_PRONTOS) return null;
  const unicos = (L, k) => L.every(Boolean) && new Set(L.map((x) => x.id)).size === L.length && new Set(L.map((x) => x[k].toLowerCase())).size === L.length;
  const exercicios = c.exercicios.map((x) => {
    const id = idCurto(x?.id), n = nome(x?.n), v = x?.v ? video(x.v) : undefined;
    return id && n && (!x.v || v) ? limpo({ id, n, v, ...plano(x) }) : null;
  });
  if (!unicos(exercicios, 'n')) return null;
  if (c.blocos !== undefined && (!Array.isArray(c.blocos) || c.blocos.length > MAX_BLOCOS)) return null;
  const blocos = c.blocos?.map((x) => { const id = idCurto(x?.id), n = nome(x?.n); return id && n ? { id, n } : null; });
  if (blocos && !unicos(blocos, 'n')) return null;
  const ids = new Set(exercicios.map((x) => x.id));
  const treinos = c.treinos.map((t) => {
    const id = idCurto(t?.id), n = nome(t?.nome), E = Array.isArray(t?.ex) ? t.ex : [];
    if (!id || !n || !E.length || E.length > MAX_EXERCICIOS || E.some((x) => !ids.has(x?.e)) || new Set(E.map((x) => x.e)).size !== E.length) return null;
    if (t.b !== undefined && !blocos?.some((x) => x.id === t.b)) return null;
    const obs = typeof t.obs === 'string' ? t.obs.replace(/\r/g, '').trim().slice(0, MAX_OBS_TREINO).trim() || undefined : undefined;
    return limpo({ id, nome: n, obs, b: t.b, off: t.off === true ? true : undefined, ex: E.map((x, i) => limpo({ e: x.e, ...plano(x), par: i && x.par === true ? true : undefined })) });
  });
  const ocultos = OCULTAVEIS.filter((k) => Array.isArray(c.ocultos) && c.ocultos.includes(k));
  return unicos(treinos, 'nome') ? limpo({ exercicios, blocos, treinos, ocultos: ocultos.length ? ocultos : undefined }) : null;
}
// O cadastro como as pessoas veem: sem os treinos que o root escondeu. Os exercícios ficam, porque o vídeo da ficha vem deles.
export const catalogoVisivel = (C) => C && { ...C, treinos: C.treinos.filter((t) => !t.off) };
// Um treino pronto no formato da ficha, sem carga e sem o vídeo (videoDe busca no cadastro: corrigir o link vale para todos).
export function treinoPronto(C, t) {
  const E = new Map(C.exercicios.map((x) => [x.id, x]));
  return fichaTreino({ treinos: [{ nome: t.nome, obs: t.obs, ex: t.ex.filter((x) => E.has(x.e)).map((x) => ({ ...x, n: E.get(x.e).n })) }] }).treinos[0];
}
// O vídeo do exercício: o da ficha da pessoa; senão, o do cadastro, pelo nome (link posto depois vale para quem já escolheu o treino);
// senão, o da casa, que vem como endereço (/exercicios/…); os outros são o código do YouTube.
export const videoDe = (C, x) => x.v || C?.exercicios.find((y) => mesmoNome(y.n, x.n))?.v || videoSugerido(x.n);
export const videoSugerido = (n) => { const v = VIDEOS_EXERCICIOS[String(n).toLowerCase()]; return v && `/exercicios/${v}.mp4`; };
// Sem as cargas e sem o vídeo, que vem do cadastro.
const semCarga = (t) => JSON.stringify([t.nome, t.obs, t.ex.map((x) => [x.n, x.s, x.r, x.i, x.par])]);
export const mesmoTreino = (a, b) => semCarga(a) === semCarga(b);
// A ficha com o treino pronto: entra no fim ou troca o de mesmo nome, mantendo as cargas dos exercícios que continuam.
export function comTreino(F, novo) {
  const L = F?.treinos || [], i = L.findIndex((t) => mesmoNome(t.nome, novo.nome));
  if (i < 0) return { ...(F || {}), treinos: [...L, novo] };
  const ex = novo.ex.map((x) => { const a = L[i].ex.find((y) => mesmoNome(y.n, x.n)); return limpo({ ...x, c: a?.c, u: a?.u }); });
  return { ...F, treinos: L.map((t, j) => (j === i ? { ...novo, ex } : t)) };
}
// A ficha com o bloco inteiro ({ n, treinos } de prontosPorBloco). trocar: só os treinos do bloco, com o nome dele, mantendo as
// cargas dos treinos de mesmo nome; senão, soma os que faltam e não mexe nos que a pessoa já tem.
export function comBloco(F, C, b, trocar) {
  const novos = b.treinos.map((t) => treinoPronto(C, t));
  if (!F || trocar) return soEstes(F, novos, b.n || undefined);
  return { ...F, treinos: [...F.treinos, ...novos.filter((t) => !F.treinos.some((x) => mesmoNome(x.nome, t.nome)))] };
}
const soEstes = (F, novos, n) => limpo({ nome: n, treinos: novos.map((t) => comTreino(F, t).treinos.find((x) => mesmoNome(x.nome, t.nome))) });
// A ficha com a que o root mandou (pedido de treino). trocar: só os treinos dela; senão, soma, e os de mesmo nome são atualizados. As
// cargas dos exercícios que continuam ficam.
export const comFicha = (F, nova, trocar) => (!F || trocar ? soEstes(F, nova.treinos, nova.nome) : nova.treinos.reduce(comTreino, F));
// Traz uma ficha para o cadastro: os exercícios e os treinos que ainda não estão lá, sem as cargas. O nome da ficha vira o bloco
// deles e dos que já estavam lá sem bloco.
export function fichaNoCatalogo(C, F, novoId) {
  const exercicios = [...C.exercicios], treinos = [...C.treinos], blocos = [...blocosDe(C)];
  const blocoF = F.nome && F.treinos.some((t) => !treinos.find((y) => mesmoNome(y.nome, t.nome))?.b) ? blocos.find((x) => mesmoNome(x.n, F.nome)) || { id: novoId(), n: F.nome } : null;
  if (blocoF && !blocos.includes(blocoF)) blocos.push(blocoF);
  const achar = (x) => {
    let e = exercicios.find((y) => mesmoNome(y.n, x.n));
    if (!e) { e = limpo({ id: novoId(), n: x.n, v: x.v, s: x.s, r: x.r, i: x.i }); exercicios.push(e); }
    return e.id;
  };
  for (const t of F.treinos) {
    const j = treinos.findIndex((y) => mesmoNome(y.nome, t.nome));
    if (j >= 0) { if (blocoF && !treinos[j].b) treinos[j] = { ...treinos[j], b: blocoF.id }; continue; }
    treinos.push(limpo({ id: novoId(), nome: t.nome, obs: t.obs, b: blocoF?.id, ex: t.ex.map((x) => limpo({ e: achar(x), s: x.s, r: x.r, i: x.i, par: x.par })) }));
  }
  return { ...C, exercicios, blocos, treinos };
}
