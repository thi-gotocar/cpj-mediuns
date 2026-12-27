// Treinos (sub-aba do Diário): a ficha, o que foi feito em cada dia e a evolução da carga. Sem banco: tudo fica nos dados do
// dia do Diário (shared/diario.js normalizarDia).
//   fichaTreino: { nome, treinos: [{ nome, obs, ex: [{ n: nome, s: séries, r: repetições (texto), i: intervalo (s), c: [carga], u: 'lb', par }] }] }
//     gravada no dia em que muda e valendo dali em diante; treinos vazio: sem ficha. par: combinado com o exercício de cima.
//   treinos: [{ t: nome do treino, h, auto, ex: [{ n, c, u }] }], só os exercícios feitos. c: uma carga (todas as séries) ou
//     uma por série; sem u, em kg. auto: foi o treino que marcou a atividade física do dia.
// O exercício é reconhecido pelo nome: trocar de ficha não quebra a evolução.

export const MAX_TREINOS = 12;        // por ficha
export const MAX_EXERCICIOS = 30;     // por treino
export const MAX_TREINOS_DIA = 6;
export const MAX_SERIES = 12;
export const MAX_NOME_TREINO = 80;
export const MAX_REPS = 20;
export const MAX_OBS_TREINO = 400;
export const MAX_CARGA = 1000;
const KG_POR_LB = 0.45359237;

const limpo = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
// Sem o que tem significado no texto da ficha (| no meio; #, > e + no começo).
const nome = (v, max = MAX_NOME_TREINO) => (typeof v === 'string' ? v.replace(/[|\s]+/g, ' ').replace(/^[#>+\s]+/, '').trim().slice(0, max).trim() || undefined : undefined);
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
const comCarga = (x) => { const c = cargas(x.c); return { c, u: c && x.u === 'lb' ? 'lb' : undefined }; };
const semRepetir = (L, k) => L.filter((x, i) => x && L.findIndex((y) => y && mesmoNome(y[k], x[k])) === i);

export function fichaTreino(v) {
  if (!v || !Array.isArray(v.treinos)) return undefined;
  const treinos = semRepetir(v.treinos.map((t) => {
    const n = nome(t?.nome);
    const ex = semRepetir((Array.isArray(t?.ex) ? t.ex : []).map((x) => {
      const nx = nome(x?.n);
      return nx ? limpo({ n: nx, s: inteiro(x.s, 1, MAX_SERIES), r: nome(x.r, MAX_REPS), i: inteiro(x.i, 1, 3600), ...comCarga(x), par: x.par === true ? true : undefined }) : null;
    }), 'n').slice(0, MAX_EXERCICIOS);
    if (ex[0]) delete ex[0].par;
    const obs = typeof t?.obs === 'string' ? t.obs.replace(/\r/g, '').trim().slice(0, MAX_OBS_TREINO).trim() || undefined : undefined;
    return n && ex.length ? limpo({ nome: n, obs, ex }) : null;
  }), 'nome').slice(0, MAX_TREINOS);
  return treinos.length || !v.treinos.length ? limpo({ nome: nome(v.nome), treinos }) : undefined;   // só itens inválidos não apaga a ficha
}

export function treinosDoDia(v) {
  if (!Array.isArray(v)) return undefined;
  const L = semRepetir(v.map((x) => {
    const t = nome(x?.t);
    const ex = semRepetir((Array.isArray(x?.ex) ? x.ex : []).map((e) => { const n = nome(e?.n); return n ? limpo({ n, ...comCarga(e) }) : null; }), 'n').slice(0, MAX_EXERCICIOS);
    const h = typeof x?.h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.h) ? x.h : undefined;
    return t && ex.length ? limpo({ t, h, auto: x.auto === true ? true : undefined, ex }) : null;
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
export const ultimoTreino = (dias, data, t) => antesDe(dias, data).find((x) => (x.dados?.treinos || []).some((y) => mesmoNome(y.t, t)))?.data || null;
// A última carga do exercício antes da data, em qualquer treino: { data, c, u } ou null.
export function ultimaCarga(dias, data, n) {
  for (const x of antesDe(dias, data)) {
    const e = (x.dados?.treinos || []).flatMap((y) => y.ex).find((y) => mesmoNome(y.n, n) && y.c);
    if (e) return limpo({ data: x.data, c: e.c, u: e.u });
  }
  return null;
}

const numero = (n) => String(n).replace('.', ',');
export const textoCarga = (x) => (x?.c ? `${x.c.map(numero).join('/')} ${x.u || 'kg'}` : '');
const maiorKg = (x) => Math.round(Math.max(...x.c) * (x.u === 'lb' ? KG_POR_LB : 1) * 10) / 10;

// Evolução por exercício, até hoje, pela maior carga do dia em kg (lb convertida), do feito há menos tempo.
// → [{ n, pontos: [{ data, kg, texto }], primeira, ultima, recorde }]
export function evolucaoCargas(dias, hoje) {
  const M = new Map();
  for (const x of [...(dias || [])].filter((d) => d.data <= hoje).sort((a, b) => a.data.localeCompare(b.data))) {
    for (const e of (x.dados?.treinos || []).flatMap((t) => t.ex)) {
      if (!e.c) continue;
      const k = e.n.toLowerCase(), p = { data: x.data, kg: maiorKg(e), texto: textoCarga(e) };
      const E = M.get(k) || M.set(k, { n: e.n, pontos: [] }).get(k);
      const ult = E.pontos.at(-1);
      E.n = e.n;
      if (ult?.data !== x.data) E.pontos.push(p);
      else if (p.kg > ult.kg) E.pontos[E.pontos.length - 1] = p;
    }
  }
  return [...M.values()].map((E) => ({ ...E, primeira: E.pontos[0].kg, ultima: E.pontos.at(-1).kg, recorde: Math.max(...E.pontos.map((p) => p.kg)) }))
    .sort((a, b) => b.pontos.at(-1).data.localeCompare(a.pontos.at(-1).data) || a.n.localeCompare(b.n, 'pt-BR'));
}

// ---------- a ficha em texto (para colar e editar) ----------
//   Ficha: nome            (opcional)
//   # Treino               começa um treino
//   > orientação           (opcional)
//   Exercício | 3x12 | 40s | 18 kg     séries x repetições, intervalo e carga, em qualquer ordem e opcionais
//   + Exercício | …        combinado com o de cima
export const MAX_TEXTO_FICHA = 20000;
export function fichaTexto(F) {
  if (!F) return '';
  const ex = (x) => [`${x.par ? '+ ' : ''}${x.n}`, x.s ? `${x.s}x${x.r || '1'}` : x.r ? `1x${x.r}` : '', x.i ? `${x.i}s` : '', textoCarga(x)].filter(Boolean).join(' | ');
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
      if (sr) { x.s = Number(sr[1]); x.r = sr[2]; if (!inteiro(x.s, 1, MAX_SERIES)) erro(`séries de 1 a ${MAX_SERIES}.`); if (x.r.length > MAX_REPS) erro(`repetições com até ${MAX_REPS} letras.`); }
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
