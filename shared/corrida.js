// Corrida e caminhada (sub-aba Treinos do Diário). Sem banco: ficam nos dados do dia (shared/diario.js normalizarDia).
//   corridas: [{ tp: 'corrida' | 'caminhada', m: metros, s: segundos, e, obs, auto }]; e: esforço (opcional); obs: observação
//   (opcional); auto: foi este registro que marcou a atividade física do dia.
//   saida: { tp, ini, s } a saída com o cronômetro, até virar registro ou ser descartada, no dia em que começou. ini: desde quando está
//   contando (ms desde 1970: vale em outro aparelho e depois da meia-noite), ausente em pausa; s: segundos contados antes disso.
// Semana de segunda a domingo; mês e ano do calendário. Corrida e caminhada nunca se somam.

import { noTempo } from './treino.js';

export const TIPOS_CORRIDA = [['corrida', 'Corrida', '🏃'], ['caminhada', 'Caminhada', '🚶']];
export const ESFORCOS = [['leve', 'Leve'], ['moderado', 'Moderado'], ['forte', 'Forte']];
export const MAX_CORRIDAS_DIA = 6;
export const MAX_OBS = 200;
export const MIN_METROS = 100;
export const MAX_METROS = 300000;
export const MAX_SEGUNDOS = 86400;
// Segundos por km: fora disso, a distância ou o tempo foi digitado errado.
export const RITMO_MIN = 90;
export const RITMO_MAX = 3600;
// O melhor ritmo é por faixa de distância (um tiro de 1 km não apaga o recorde dos 10 km) e só conta a partir de 1 km: [a partir de, nome].
export const FAIXAS = [[1000, '1 a 3 km'], [3000, '3 a 5 km'], [5000, '5 a 10 km'], [10000, '10 a 21 km'], [21000, '21 km ou mais']];
const faixaDe = (m) => FAIXAS.findLastIndex(([de]) => m >= de);

const ritmo = (m, s) => s / (m / 1000);
const ehTipo = (tp) => TIPOS_CORRIDA.some(([k]) => k === tp);
export function valida(m, s) {
  return Number.isInteger(m) && m >= MIN_METROS && m <= MAX_METROS && Number.isInteger(s) && s > 0 && s <= MAX_SEGUNDOS && ritmo(m, s) >= RITMO_MIN && ritmo(m, s) <= RITMO_MAX;
}
// Os opcionais do registro, só os preenchidos.
export function extras({ e, obs }) {
  const t = typeof obs === 'string' ? obs.replace(/\r/g, '').trim().slice(0, MAX_OBS).trim() : '';
  return { ...(ESFORCOS.some(([k]) => k === e) ? { e } : {}), ...(t ? { obs: t } : {}) };
}
export function corridasDoDia(v) {
  if (!Array.isArray(v)) return undefined;
  const L = v.filter((x) => x && ehTipo(x.tp) && valida(x.m, x.s)).slice(0, MAX_CORRIDAS_DIA)
    .map((x) => ({ tp: x.tp, m: x.m, s: x.s, ...extras(x), ...(x.auto === true ? { auto: true } : {}) }));
  return L.length ? L : undefined;
}

export const SAIDA_LONGA = 6 * 3600;   // segundos: acima disso, deve ter esquecido de finalizar
export function saidaDoDia(v) {
  if (!v || !ehTipo(v.tp)) return undefined;
  const ini = Number.isSafeInteger(v.ini) && v.ini > 0 ? v.ini : 0, s = Number.isInteger(v.s) && v.s > 0 ? Math.min(v.s, MAX_SEGUNDOS) : 0;
  return ini || s ? { tp: v.tp, ...(ini ? { ini } : {}), ...(s ? { s } : {}) } : undefined;
}
// Segundos contados até agora (ms), sem as pausas.
export const segundosSaida = (x, agora) => Math.min(MAX_SEGUNDOS, (x.s || 0) + (x.ini ? Math.max(0, Math.floor((agora - x.ini) / 1000)) : 0));
export const pausarSaida = (x, agora) => ({ tp: x.tp, s: Math.max(1, segundosSaida(x, agora)) });
// A saída aberta, em qualquer dia até hoje (uma por vez): { data, x } ou null.
export function saidaAberta(dias, hoje) {
  const d = (dias || []).filter((x) => x.dados?.saida && x.data <= hoje).at(-1);
  return d ? { data: d.data, x: d.dados.saida } : null;
}

// Digitado → { m, s } ou { erro, campo }. Vírgula aceita; minutos podem passar de 59 (90 min).
export function lerCorrida({ km, h, min, seg }) {
  const t = String(km ?? '').trim().replace(',', '.');
  const m = /^\d+(\.\d+)?$/.test(t) ? Math.round(Number(t) * 1000) : NaN;
  if (!(m >= MIN_METROS && m <= MAX_METROS)) return { erro: 'Distância em km, de 0,1 a 300 (ex.: 5,2).', campo: 'km' };
  const P = [h, min, seg].map((v) => { const x = String(v ?? '').trim(); return !x ? 0 : /^\d+$/.test(x) ? Number(x) : NaN; });
  const s = P[0] * 3600 + P[1] * 60 + P[2];
  if (!(s > 0 && s <= MAX_SEGUNDOS)) return { erro: 'Informe o tempo (ex.: 30 min).', campo: 'min' };
  if (!valida(m, s)) return { erro: 'Confira a distância e o tempo: o ritmo ficou fora do possível.', campo: 'km' };
  return { m, s };
}

export const textoKm = (m) => `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km`;
export function textoTempo(s) {
  const h = Math.floor(s / 3600), min = Math.floor(s / 60) % 60, seg = s % 60;
  return [h ? `${h} h` : '', min ? `${min} min` : '', seg && !h ? `${seg} s` : ''].filter(Boolean).join(' ') || '0 min';
}
export const minSeg = (r) => `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
export const textoRitmo = (m, s) => `${minSeg(Math.round(ritmo(m, s)))} por km`;

const somaDias = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
export function segundaDe(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return somaDias(iso, -((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7));
}
// i: a posição no dia, para abrir o registro certo.
const registros = (dias, tp, ate) => (dias || []).filter((x) => x.data <= ate)
  .flatMap((x) => (x.dados?.corridas || []).map((c, i) => ({ ...c, data: x.data, i })).filter((c) => c.tp === tp));
const somar = (L) => L.reduce((t, x) => ({ n: t.n + 1, m: t.m + x.m, s: t.s + x.s }), { n: 0, m: 0, s: 0 });
const mesMenos = (ym, n) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7); };

export const PERIODOS = [['semana', 'Semana'], ['mes', 'Mês'], ['ano', 'Ano'], ['tudo', 'Tudo']];
// Tudo o que a tela mostra de um tipo.
//   semana, mes, ano, tudo: { n, m, s } até hoje
//   antes: { semana: a passada inteira; mes e ano: os anteriores só até o mesmo dia, para comparar tempos iguais }
//   grafico: { semana: as últimas n semanas; mes: os últimos n meses; ano e tudo: os últimos n anos desde o primeiro registro } → [{ ini, n, m, s }], do mais antigo ao atual
//   diasSemana: 7 posições, de segunda a domingo, com registro ou não
//   seguidas: semanas seguidas com registro (a atual ainda vazia não quebra a conta)
//   recentes: do mais novo ao mais antigo; longe: a maior distância; ritmos: [{ faixa, ...registro }], o melhor de cada faixa que tem registro
export function resumoCorridas(dias, tp, hoje, n = 8) {
  const R = registros(dias, tp, hoje), seg = segundaDe(hoje), mes = hoje.slice(0, 7), ano = Number(hoje.slice(0, 4));
  const entre = (de, ate = hoje) => somar(R.filter((x) => x.data >= de && x.data <= ate));
  const serie = (k, ini) => Array.from({ length: k }, (_, i) => ini(k - 1 - i));
  const semanas = serie(n, (i) => { const ini = somaDias(seg, -7 * i); return { ini, ...entre(ini, somaDias(ini, 6)) }; });
  const meses = serie(n, (i) => { const ym = mesMenos(mes, i); return { ini: `${ym}-01`, ...entre(`${ym}-01`, `${ym}-31`) }; });
  const primeiro = R.length ? Number(R[0].data.slice(0, 4)) : ano;
  const anos = serie(Math.min(n, ano - primeiro + 1), (i) => ({ ini: `${ano - i}-01-01`, ...entre(`${ano - i}-01-01`, `${ano - i}-12-31`) }));
  const com = new Set(R.map((x) => segundaDe(x.data))), saiu = new Set(R.map((x) => x.data));
  let seguidas = 0;
  for (let d = com.has(seg) ? seg : somaDias(seg, -7); com.has(d); d = somaDias(d, -7)) seguidas++;
  const mesPassado = mesMenos(mes, 1);
  return {
    total: R.length, semana: semanas[n - 1], mes: meses[n - 1], ano: anos.at(-1), tudo: somar(R),
    antes: { semana: semanas[n - 2], mes: entre(`${mesPassado}-01`, mesPassado + hoje.slice(7)), ano: entre(`${ano - 1}-01-01`, `${ano - 1}${hoje.slice(4)}`) },
    grafico: { semana: semanas, mes: meses, ano: anos, tudo: anos },
    diasSemana: Array.from({ length: 7 }, (_, i) => saiu.has(somaDias(seg, i))), seguidas, recentes: [...R].reverse(), ...recordes(R),
  };
}
// O ritmo ao longo do tempo, em cada faixa com pelo menos dois dias: o melhor do dia.
//   → [{ faixa, pontos: [{ data, v: segundos por km, texto, pos }], dif }]; dif: segundos por km a menos (mais rápido) ou a mais (negativo)
//   entre a média dos 3 primeiros dias e a dos 3 últimos; null com menos de 6 dias, porque um dia só engana.
export function evolucaoRitmo(dias, tp, hoje) {
  const D = new Map();
  for (const x of registros(dias, tp, hoje).filter((y) => faixaDe(y.m) >= 0)) {
    const k = `${faixaDe(x.m)}|${x.data}`, a = D.get(k);
    if (!a || ritmo(x.m, x.s) < ritmo(a.m, a.s)) D.set(k, x);
  }
  const media = (L) => L.reduce((s, p) => s + p.v, 0) / L.length;
  return FAIXAS.map((_, faixa) => {
    const P = [...D.values()].filter((x) => faixaDe(x.m) === faixa).sort((a, b) => a.data.localeCompare(b.data))
      .map((x) => ({ data: x.data, v: Math.round(ritmo(x.m, x.s)), texto: textoRitmo(x.m, x.s) }));
    return P.length < 2 ? null : { faixa, pontos: noTempo(P), dif: P.length < 6 ? null : Math.round(media(P.slice(0, 3)) - media(P.slice(-3))) };
  }).filter(Boolean);
}
// O histórico: os meses com registro, do mais novo ao mais antigo → [{ mes: 'AAAA-MM', n, m, s, itens }].
export function porMes(recentes) {
  const M = new Map();
  for (const x of recentes) { const k = x.data.slice(0, 7); M.set(k, [...(M.get(k) || []), x]); }
  return [...M].map(([mes, itens]) => ({ mes, ...somar(itens), itens }));
}
function recordes(R) {
  const longe = R.reduce((a, x) => (!a || x.m > a.m ? x : a), null);
  const ritmos = FAIXAS.map((_, faixa) => R.filter((x) => faixaDe(x.m) === faixa).reduce((a, x) => (!a || ritmo(x.m, x.s) < ritmo(a.m, a.s) ? { ...x, faixa } : a), null)).filter(Boolean);
  return { longe, ritmos };
}
// O que um registro novo bateu, contra o que já havia → { distancia, faixa: o nome da faixa do melhor ritmo ou null }.
// O primeiro registro (do tipo ou da faixa) não é recorde.
export function recordesBatidos(dias, { tp, m, s }) {
  const { longe, ritmos } = recordes(registros(dias, tp, '9999-12-31'));
  const antes = ritmos.find((x) => x.faixa === faixaDe(m));
  return { distancia: !!longe && m > longe.m, faixa: antes && ritmo(m, s) < ritmo(antes.m, antes.s) ? FAIXAS[antes.faixa][1] : null };
}

// Atividade física do dia marcada pelo registro (treino ou corrida): fica enquanto sobrar algum dos dois.
export const atividadeAuto = (d) => [...(d.treinos || []), ...(d.corridas || [])].some((x) => x.auto);
export const temExercicio = (d) => (d.treinos || []).some((x) => x.ex.length) || !!d.corridas?.length;
export function passarAuto(d, auto) {
  for (const k of ['treinos', 'corridas']) if (d[k]) d[k] = d[k].map(({ auto: _, ...x }) => x);
  if (!auto) return;
  const alvo = (d.treinos || []).find((x) => x.ex.length) || d.corridas?.[0];
  if (alvo) alvo.auto = true;
  else if (d.habitos) delete d.habitos.atividade;
}
