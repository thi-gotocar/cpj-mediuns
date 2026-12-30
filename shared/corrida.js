// Corrida e caminhada (sub-aba Treinos do Diário). Sem banco: ficam nos dados do dia (shared/diario.js normalizarDia).
//   corridas: [{ tp: 'corrida' | 'caminhada', m: metros, s: segundos, auto }]; auto: foi este registro que marcou a atividade física do dia.
// Semana de segunda a domingo; mês e ano do calendário. Corrida e caminhada nunca se somam.

export const TIPOS_CORRIDA = [['corrida', 'Corrida', '🏃'], ['caminhada', 'Caminhada', '🚶']];
export const MAX_CORRIDAS_DIA = 6;
export const MIN_METROS = 100;
export const MAX_METROS = 300000;
export const MAX_SEGUNDOS = 86400;
// Segundos por km: fora disso, a distância ou o tempo foi digitado errado.
export const RITMO_MIN = 90;
export const RITMO_MAX = 3600;
const RECORDE_RITMO_M = 1000;   // o melhor ritmo só conta a partir de 1 km

const ritmo = (m, s) => s / (m / 1000);
const ehTipo = (tp) => TIPOS_CORRIDA.some(([k]) => k === tp);
export function valida(m, s) {
  return Number.isInteger(m) && m >= MIN_METROS && m <= MAX_METROS && Number.isInteger(s) && s > 0 && s <= MAX_SEGUNDOS && ritmo(m, s) >= RITMO_MIN && ritmo(m, s) <= RITMO_MAX;
}
export function corridasDoDia(v) {
  if (!Array.isArray(v)) return undefined;
  const L = v.filter((x) => x && ehTipo(x.tp) && valida(x.m, x.s)).slice(0, MAX_CORRIDAS_DIA)
    .map((x) => ({ tp: x.tp, m: x.m, s: x.s, ...(x.auto === true ? { auto: true } : {}) }));
  return L.length ? L : undefined;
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
export function textoRitmo(m, s) {
  const r = Math.round(ritmo(m, s));
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')} por km`;
}

const somaDias = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
export function segundaDe(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return somaDias(iso, -((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7));
}
const registros = (dias, tp, ate) => (dias || []).filter((x) => x.data <= ate)
  .flatMap((x) => (x.dados?.corridas || []).filter((c) => c.tp === tp).map((c) => ({ data: x.data, m: c.m, s: c.s })));

// Tudo o que a tela mostra de um tipo. semanas: as últimas n, da mais antiga para a atual; seguidas: semanas seguidas com registro
// (a atual ainda vazia não quebra a conta).
export function resumoCorridas(dias, tp, hoje, n = 8) {
  const R = registros(dias, tp, hoje), seg = segundaDe(hoje);
  const soma = (desde, ate = hoje) => R.filter((x) => x.data >= desde && x.data <= ate).reduce((t, x) => ({ n: t.n + 1, m: t.m + x.m, s: t.s + x.s }), { n: 0, m: 0, s: 0 });
  const semanas = Array.from({ length: n }, (_, i) => { const ini = somaDias(seg, -7 * (n - 1 - i)); return { ini, ...soma(ini, somaDias(ini, 6)) }; });
  const com = new Set(R.map((x) => segundaDe(x.data)));
  let seguidas = 0;
  for (let d = com.has(seg) ? seg : somaDias(seg, -7); com.has(d); d = somaDias(d, -7)) seguidas++;
  return { total: R.length, semana: semanas[n - 1], anterior: semanas[n - 2], mes: soma(`${hoje.slice(0, 7)}-01`), ano: soma(`${hoje.slice(0, 4)}-01-01`), semanas, seguidas, ...recordes(R) };
}
function recordes(R) {
  const longe = R.reduce((a, x) => (!a || x.m > a.m ? x : a), null);
  const rapido = R.filter((x) => x.m >= RECORDE_RITMO_M).reduce((a, x) => (!a || ritmo(x.m, x.s) < ritmo(a.m, a.s) ? x : a), null);
  return { longe, rapido };
}
// O que um registro novo bateu, contra o que já havia → ['distancia', 'ritmo']. O primeiro registro não é recorde.
export function recordesBatidos(dias, { tp, m, s }) {
  const { longe, rapido } = recordes(registros(dias, tp, '9999-12-31'));
  return [...(longe && m > longe.m ? ['distancia'] : []), ...(rapido && m >= RECORDE_RITMO_M && ritmo(m, s) < ritmo(rapido.m, rapido.s) ? ['ritmo'] : [])];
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
