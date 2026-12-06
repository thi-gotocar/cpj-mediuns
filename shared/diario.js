// Aba Diário: o que cada pessoa registra do próprio dia. Dia de gira: como chegou e como saiu, a linha que atendeu, o
// banho e o conselho do guia. Dia comum: como acordou e como encerrou o dia, e o banho sugerido pelo próprio app quando
// o estado é pesado. Usado na tela e na validação do servidor (api/_lib/diario.js).

import { LINHAS } from './regras.js';
import { BANHO_ORIXA, BANHO_GUIA } from './banhos.js';
import { cartaValida } from './cartas.js';

// Galeria de fotos: quantas fotos cada pessoa pode ter ao mesmo tempo (o banco confere de novo: diario_foto_salvar).
export const GALERIA_POR_PESSOA = 2;

// Escala de 1 a 5 com rostos: como a pessoa se sente, no geral.
export const HUMOR = [[1, '😣', 'Muito mal'], [2, '😟', 'Mal'], [3, '😐', 'Mais ou menos'], [4, '🙂', 'Bem'], [5, '😄', 'Muito bem']];
// Emoções em dois grupos: [chave, nome, o que é]. A pessoa marca até MAX_EMOCOES.
export const GRUPOS_EMOCOES = [
  { k: 'leve', titulo: 'Vibração leve', sub: 'Abertura, equilíbrio e recarga', itens: [
    ['paz', 'Em paz / Sereno', 'Mente quieta, coração tranquilo'],
    ['grato', 'Grato', 'Vontade de agradecer, reconhecimento'],
    ['fe', 'Com fé / Firme', 'Senso de propósito, sustentação espiritual'],
    ['alegre', 'Alegre / Entusiasmado', 'Energia alta, leveza'],
    ['amor', 'Com amor / Acolhedor', 'Coração aberto para ajudar ou receber'],
    ['inspirado', 'Inspirado / Intuitivo', 'Sensibilidade aguçada, clareza'],
  ] },
  { k: 'densa', titulo: 'Vibração densa', sub: 'Pede acolhimento, descarrego ou firmeza', itens: [
    ['drenado', 'Cansado / Drenado', 'Esgotamento físico, "bateria zerada"'],
    ['ansioso', 'Ansioso / Agitado', 'Mente acelerada, preocupação demais'],
    ['triste', 'Triste / Angustiado', 'Aperto no peito, vontade de chorar, desânimo'],
    ['irritado', 'Irritado / Impaciente', 'Pavio curto, tensão acumulada'],
    ['sobrecarregado', 'Sobrecarregado / Confuso', 'Muitos problemas, cabeça cheia, dispersão'],
    ['medo', 'Com medo / Inseguro', 'Vulnerabilidade, dúvida, receio'],
  ] },
];
export const EMOCOES = GRUPOS_EMOCOES.flatMap((g) => g.itens);
export const MAX_EMOCOES = 3;
// Estados pesados: o Orientador sugere um banho de manutenção.
export const DENSAS = GRUPOS_EMOCOES.find((g) => g.k === 'densa').itens.map(([k]) => k);
// Nomes da primeira versão do Diário que viraram outra opção.
const EMOCAO_ANTIGA = { agitado: 'ansioso', disperso: 'sobrecarregado' };
// Sensação depois da gira: nem sempre a gira traz resultado, então há também as neutras e as difíceis.
export const GRUPOS_SENSACOES = [
  { k: 'boa', titulo: 'Boas', itens: [['leve', 'Leve'], ['renovado', 'Renovado'], ['sonolento', 'Sonolento'], ['eletrizado', 'Eletrizado'], ['emocionado', 'Emocionado']] },
  { k: 'dificil', titulo: 'Neutras ou difíceis', itens: [['igual', 'Sem diferença'], ['pesado', 'Pesado'], ['esgotado', 'Esgotado'], ['agitado', 'Agitado'], ['confuso', 'Confuso']] },
];
export const SENSACOES = GRUPOS_SENSACOES.flatMap((g) => g.itens);
// Ciclo menstrual (opcional: só aparece para quem liga "Registrar meu ciclo" no Diário).
export const FLUXOS = [['leve', 'Leve'], ['medio', 'Médio'], ['forte', 'Forte']];
// Escape: sangramento fora da menstruação (não conta como início de ciclo).
export const ESCAPE = ['escape', 'Escape'];
// Situação do ciclo: gravada no dia em que muda (cicloFator) e vale dali em diante. Com uma delas, os avisos de padrão
// ficam desligados (como no app Saúde do iPhone); em gravidez, amamentação e menopausa, a previsão também.
export const FATORES_CICLO = [['nenhum', 'Nenhuma'], ['anticoncepcional', 'Anticoncepcional'], ['gravidez', 'Gravidez'], ['amamentacao', 'Amamentação'], ['menopausa', 'Menopausa']];
const SEM_PREVISAO = ['gravidez', 'amamentacao', 'menopausa'];
// Sintomas do ciclo em grupos (as chaves de antes continuam; 'sensibilidade' é a dor nos seios). O humor, as emoções e o
// sono do dia já têm campo próprio no Diário: aqui ficam só os sentimentos típicos do ciclo.
export const GRUPOS_SINTOMAS = [
  { k: 'dor', titulo: 'Dor', itens: [['colica', 'Cólica'], ['cabeca', 'Dor de cabeça'], ['costas', 'Dor nas costas'], ['sensibilidade', 'Dor nos seios']] },
  { k: 'corpo', titulo: 'Corpo', itens: [['inchaco', 'Inchaço'], ['cansaco', 'Cansaço'], ['nausea', 'Náusea'], ['intestino', 'Intestino solto ou preso'], ['pele', 'Pele e espinhas'], ['doce', 'Vontade de doce']] },
  { k: 'emocional', titulo: 'Emocional do ciclo', itens: [['irritabilidade', 'Irritabilidade'], ['choro', 'Choro fácil'], ['libidoAlta', 'Libido alta'], ['libidoBaixa', 'Libido baixa']] },
];
export const SINTOMAS_CICLO = GRUPOS_SINTOMAS.flatMap((g) => g.itens);
// Intensidade da dor do dia (uma só) e "tomei remédio".
export const DORES_CICLO = [['leve', 'Leve'], ['moderada', 'Moderada'], ['forte', 'Forte']];

// Ciclo: inícios (dia menstruada depois de um dia sem), a média entre eles (só intervalos de 15 a 45 dias, para não
// contar um registro esquecido) e a previsão do próximo; e a energia média nos dias do ciclo e nos outros.
// dias: [{ data, dados }] em qualquer ordem.
export function resumoCiclo(dias, hoje) {
  const menstr = new Set((dias || []).filter((x) => x.dados?.ciclo?.menstruada).map((x) => x.data));
  const antes = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd - 1)).toISOString().slice(0, 10); };
  const entre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const inicios = [...menstr].filter((d) => !menstr.has(antes(d))).sort();
  const intervalos = inicios.slice(1).map((d, i) => entre(inicios[i], d)).filter((n) => n >= 15 && n <= 45);
  const media = intervalos.length ? Math.round(intervalos.reduce((s, n) => s + n, 0) / intervalos.length) : null;
  const ultimo = inicios.filter((d) => d <= hoje).at(-1) || null;
  const proximo = media && ultimo ? (() => { const [y, m, dd] = ultimo.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + media)).toISOString().slice(0, 10); })() : null;
  // Dia do ciclo de hoje: contando do último início, enquanto os dias seguidos estão marcados.
  let diaAtual = null;
  if (menstr.has(hoje) && ultimo) diaAtual = entre(ultimo, hoje) + 1;
  const energiaDe = (dd) => { const v = [dd?.antes?.energia, dd?.depois?.energia].filter(Boolean); return v.length ? v.reduce((s, n) => s + n, 0) / v.length : null; };
  const comCiclo = [], sem = [];
  for (const x of dias || []) { const e = energiaDe(x.dados); if (e !== null) (menstr.has(x.data) ? comCiclo : sem).push(e); }
  const med = (l) => (l.length ? Math.round((l.reduce((s, n) => s + n, 0) / l.length) * 10) / 10 : null);
  return { inicios, media, proximo, diaAtual, energiaCiclo: comCiclo.length >= 3 ? med(comCiclo) : null, energiaOutros: comCiclo.length >= 3 ? med(sem) : null };
}
// ---------- ciclo: histórico, avisos e previsões (pacote 1) ----------
const somar = (d, n) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const JANELA_AVISOS = 182;   // 6 meses, como o app Saúde do iPhone

// Situação do ciclo num dia: a última registrada até ele (sem nenhuma, 'nenhum').
export function fatorEm(dias, data) {
  let f = 'nenhum', em = '';
  for (const x of dias || []) if (x.dados?.cicloFator && x.data <= data && x.data >= em) { f = x.dados.cicloFator; em = x.data; }
  return f;
}

// dias: [{ data, dados }]. Devolve:
//   ciclos: [{ inicio, duracao (até o próximo início; null no que está em andamento), menstruacao (dias seguidos),
//             conta (15 a 45 dias: entra na média) }] do mais recente ao mais antigo
//   media, mediaMenstruacao, variacao (maior − menor ciclo nos últimos 6 meses), fator (situação de hoje)
//   previsoes: [{ inicio, fim }] as próximas 3 de hoje em diante (sem previsão em gravidez, amamentação e menopausa);
//   atraso: dias desde a primeira prevista, quando ela já passou sem menstruação registrada
//   avisos: [{ k, texto }] padrões dos últimos 6 meses, só com situação "nenhuma" (não é diagnóstico)
export function analiseCiclo(dias, hoje) {
  const L = (dias || []).filter((x) => x.data <= hoje);
  const menstr = new Set(L.filter((x) => x.dados?.ciclo?.menstruada).map((x) => x.data));
  const escapes = L.filter((x) => x.dados?.ciclo?.escape).map((x) => x.data).sort();
  const inicios = [...menstr].filter((d) => !menstr.has(somar(d, -1))).sort();
  const ciclos = inicios.map((ini, i) => {
    let n = 0;
    while (menstr.has(somar(ini, n))) n++;
    const prox = inicios[i + 1];
    const duracao = prox ? diasEntre(ini, prox) : null;
    return { inicio: ini, duracao, menstruacao: n, conta: duracao !== null && duracao >= 15 && duracao <= 45 };
  });
  const validos = ciclos.filter((c) => c.conta);
  const med = (l) => (l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null);
  const media = med(validos.map((c) => c.duracao));
  const mediaMenstruacao = med(ciclos.filter((c) => c.menstruacao <= 15).map((c) => c.menstruacao));
  const fator = fatorEm(L, hoje);
  const desde = somar(hoje, -JANELA_AVISOS);
  const recentes = validos.filter((c) => c.inicio >= desde);
  const variacao = recentes.length >= 2 ? Math.max(...recentes.map((c) => c.duracao)) - Math.min(...recentes.map((c) => c.duracao)) : null;

  // Próximas 3 (de hoje em diante): do último início, de média em média. Se a primeira prevista já passou sem
  // menstruação registrada, atraso diz há quantos dias.
  const previsoes = [];
  let atraso = 0;
  const ultimo = inicios.at(-1);
  if (media && ultimo && !SEM_PREVISAO.includes(fator)) {
    const dur = Math.max(1, mediaMenstruacao || 5);
    const primeira = somar(ultimo, media);
    if (primeira < hoje && !menstr.has(hoje)) atraso = diasEntre(primeira, hoje);
    for (let i = 1; previsoes.length < 3 && i <= 40; i++) {
      const ini = somar(ultimo, media * i);
      if (ini >= hoje) previsoes.push({ inicio: ini, fim: somar(ini, dur - 1) });
    }
  }

  // Avisos de padrão (critérios do app Saúde do iPhone), nos últimos 6 meses.
  const avisos = [];
  if (fator === 'nenhum' && inicios.length) {
    if (recentes.length >= 3 && variacao >= 17) {
      avisos.push({ k: 'irregular', texto: `Seus ciclos variaram ${variacao} dias entre o mais curto e o mais longo nos últimos 6 meses.` });
    }
    const longas = ciclos.filter((c) => c.inicio >= desde && c.menstruacao >= 10).length;
    if (longas >= 2) avisos.push({ k: 'prolongada', texto: `Você teve ${longas} menstruações de 10 dias ou mais nos últimos 6 meses.` });
    // Escape em pelo menos 2 ciclos diferentes (o ciclo do escape é o do último início antes dele).
    const cicloDo = (d) => inicios.filter((i) => i <= d).at(-1) || 'antes';
    const comEscape = new Set(escapes.filter((d) => d >= desde).map(cicloDo));
    if (comEscape.size >= 2) avisos.push({ k: 'escape', texto: `Você registrou escape em ${comEscape.size} ciclos nos últimos 6 meses.` });
    // Poucas menstruações: só para quem registra há 6 meses ou mais.
    const primeiro = (dias || []).map((x) => x.data).sort()[0];
    const naJanela = inicios.filter((d) => d >= desde).length;
    if (primeiro && primeiro <= desde && naJanela <= 2) {
      avisos.push({ k: 'infrequente', texto: `Você registrou ${naJanela === 1 ? 'só 1 menstruação' : `só ${naJanela} menstruações`} nos últimos 6 meses.` });
    }
  }
  return { ciclos: [...ciclos].reverse(), media, mediaMenstruacao, variacao, fator, previsoes, atraso, avisos };
}

// ---------- diabetes (opcional: só para quem liga o acompanhamento no Diário) ----------
// O app só registra o que a pessoa mediu e tomou: nunca calcula nem sugere dose. Os avisos não são diagnóstico.
export const MOMENTOS_GLICEMIA = [
  ['jejum', 'Jejum'], ['antesCafe', 'Antes do café'], ['depoisCafe', 'Depois do café'],
  ['antesAlmoco', 'Antes do almoço'], ['depoisAlmoco', 'Depois do almoço'],
  ['antesJantar', 'Antes do jantar'], ['depoisJantar', 'Depois do jantar'],
  ['deitar', 'Ao deitar'], ['madrugada', 'Madrugada'],
];
// Em jejum e antes das refeições vale a faixa de jejum; nos outros momentos, a faixa geral.
const PRE_REFEICAO = ['jejum', 'antesCafe', 'antesAlmoco', 'antesJantar'];
const DEPOIS_DE = { jejum: 'depoisCafe', antesCafe: 'depoisCafe', antesAlmoco: 'depoisAlmoco', antesJantar: 'depoisJantar' };
export const GLICEMIA_MIN = 20;
export const GLICEMIA_MAX = 600;
export const MAX_GLICEMIAS = 12;   // por dia
export const LIMITE_HIPO = 70;     // abaixo disso é hipoglicemia (ADA, nível 1)
export const HIPO_GRAVE = 54;      // ADA, nível 2
export const ALTA_GRAVE = 250;
export const INSULINAS = [['basal', 'Basal (lenta)'], ['rapida', 'Rápida']];
export const MAX_INSULINAS = 8;
export const MAX_UNIDADES = 100;
export const SINTOMAS_HIPO = [['tremor', 'Tremor'], ['suor', 'Suor'], ['tontura', 'Tontura'], ['confusao', 'Confusão'], ['fome', 'Fome'],
  ['palpitacao', 'Palpitação'], ['fraqueza', 'Fraqueza'], ['visao', 'Visão embaçada']];
export const FIZ_HIPO = [['acucar', 'Açúcar ou bala'], ['suco', 'Suco ou refrigerante comum'], ['glicose', 'Gel ou tablete de glicose'],
  ['comi', 'Comi algo'], ['medi', 'Medi de novo'], ['ajuda', 'Pedi ajuda']];
export const MAX_OBS_HIPO = 200;
export const TIPOS_DIABETES = [['tipo1', 'Tipo 1'], ['tipo2', 'Tipo 2'], ['gestacional', 'Gestacional'], ['pre', 'Pré-diabetes']];
export const FAIXA_PADRAO = { min: 70, max: 180 };
export const FAIXA_JEJUM = { min: 80, max: 130 };
export const DIAS_ESTIMATIVA = 14;   // HbA1c estimada só com pelo menos 14 dias com medição

const hora = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : undefined);
const dataValida = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v ? v : undefined);
// Número com vírgula aceita, entre min e max, com `casas` decimais.
function decimal(v, min, max, casas) {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.').trim() || NaN);
  const f = 10 ** casas;
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * f) / f : undefined;
}

// Momento sugerido pela hora ('HH:MM').
export function momentoPelaHora(h) {
  const [hh, mm] = String(h || '').split(':').map(Number);
  const t = hh * 60 + mm;
  if (!Number.isFinite(t)) return 'jejum';
  if (t < 5 * 60) return 'madrugada';
  if (t < 9 * 60) return 'jejum';
  if (t < 11 * 60) return 'depoisCafe';
  if (t < 12 * 60 + 30) return 'antesAlmoco';
  if (t < 17 * 60) return 'depoisAlmoco';
  if (t < 19 * 60 + 30) return 'antesJantar';
  if (t < 22 * 60) return 'depoisJantar';
  return 'deitar';
}
// Sugestão para uma nova medição: a da hora; se esse momento (antes de uma refeição) já foi medido no dia, o depois dela.
export function sugerirMomento(h, glicemiasDoDia) {
  const m = momentoPelaHora(h);
  return (glicemiasDoDia || []).some((g) => g.m === m) && DEPOIS_DE[m] ? DEPOIS_DE[m] : m;
}

function faixa(f, base) {
  const min = decimal(f?.min, 40, 200, 0), max = decimal(f?.max, 80, 400, 0);
  return min !== undefined && max !== undefined && min < max ? { min, max } : base;
}
// A faixa de um momento com a configuração (sem configuração, as faixas padrão).
export function faixaGlicemia(m, config) {
  return PRE_REFEICAO.includes(m) ? (config?.jejum || FAIXA_JEJUM) : (config?.alvo || FAIXA_PADRAO);
}
// 'hipo' (abaixo de 70) | 'baixa' (abaixo da faixa) | 'alvo' | 'alta' (acima da faixa).
export function classificarGlicemia(v, m, config) {
  const f = faixaGlicemia(m, config);
  return v < LIMITE_HIPO ? 'hipo' : v < f.min ? 'baixa' : v > f.max ? 'alta' : 'alvo';
}

// Medições do dia: hora, valor e momento (sem momento válido, o da hora). Sem repetir, até MAX_GLICEMIAS, pela hora.
function glicemias(v) {
  if (!Array.isArray(v)) return undefined;
  const vistos = new Set();
  const L = v.slice(0, MAX_GLICEMIAS).map((g) => {
    const h = hora(g?.h);
    const n = decimal(g?.v, GLICEMIA_MIN, GLICEMIA_MAX, 0);
    return h && n !== undefined ? { h, v: n, m: umDe(g.m, MOMENTOS_GLICEMIA) || momentoPelaHora(h) } : null;
  }).filter((g) => g && !vistos.has(`${g.h}|${g.v}|${g.m}`) && vistos.add(`${g.h}|${g.v}|${g.m}`));
  return L.length ? L.sort((a, b) => a.h.localeCompare(b.h)) : undefined;
}
function insulinas(v) {
  if (!Array.isArray(v)) return undefined;
  const L = v.slice(0, MAX_INSULINAS).map((x) => {
    const tipo = umDe(x?.tipo, INSULINAS), u = decimal(x?.u, 0.5, MAX_UNIDADES, 1);
    return tipo && u !== undefined ? limpo({ tipo, u, h: hora(x.h) }) : null;
  }).filter(Boolean);
  return L.length ? L : undefined;
}
// Hipoglicemia: só num dia com medição abaixo de 70.
function hipo(v, glic) {
  if (!v || typeof v !== 'object' || !(glic || []).some((g) => g.v < LIMITE_HIPO)) return undefined;
  const lista = (x, L) => { const r = Array.isArray(x) ? [...new Set(x.filter((s) => umDe(s, L)))] : []; return r.length ? r : undefined; };
  return limpo({ sintomas: lista(v.sintomas, SINTOMAS_HIPO), fiz: lista(v.fiz, FIZ_HIPO), obs: texto(v.obs, MAX_OBS_HIPO) });
}
function hba1c(v) {
  const n = decimal(v?.v, 3, 20, 1);
  return n === undefined ? undefined : limpo({ v: n, data: dataValida(v.data) });
}
// Configuração gravada no dia em que muda; vale dali em diante (como a situação do ciclo). Só os campos enviados:
// os outros continuam os de antes (configDiabetesEm junta tudo).
function configDiabetes(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return undefined;
  return limpo({
    ativo: typeof c.ativo === 'boolean' ? c.ativo : undefined,
    tipo: umDe(c.tipo, TIPOS_DIABETES),
    insulina: typeof c.insulina === 'boolean' ? c.insulina : undefined,
    alvo: faixa(c.alvo), jejum: faixa(c.jejum),
    altura: c.altura === 0 ? 0 : decimal(c.altura, 100, 230, 0),   // 0: a pessoa apagou a altura
  });
}

// Configuração que vale numa data: os campos de cada dia com configuração até ela, do mais antigo ao mais novo.
// null se a pessoa nunca configurou. → { ativo, tipo, insulina, alvo, jejum, altura, desde }
export function configDiabetesEm(dias, data) {
  const L = (dias || []).filter((x) => x.dados?.diabetes && x.data <= data).sort((a, b) => a.data.localeCompare(b.data));
  if (!L.length) return null;
  const c = Object.assign({}, ...L.map((x) => x.dados.diabetes));
  return { ativo: c.ativo !== false, tipo: c.tipo || null, insulina: c.insulina === true, alvo: c.alvo || FAIXA_PADRAO,
    jejum: c.jejum || FAIXA_JEJUM, altura: c.altura || null, desde: L[0].data };
}

// Episódios de hipoglicemia: medições abaixo de 70 no mesmo dia e a até 2 h da anterior contam como um só.
function episodiosHipo(med) {
  let n = 0, ant = null;
  const min = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
  for (const g of med.filter((x) => x.v < LIMITE_HIPO)) {
    if (!ant || ant.data !== g.data || min(g.h) - min(ant.h) > 120) n++;
    ant = g;
  }
  return n;
}

// dias: [{ data, dados }], calculado no aparelho. Devolve:
//   config: a de hoje (configDiabetesEm) · periodos: [{ dias: 7|14|30, n, diasCom, media, noAlvo, abaixo, acima (%) }]
//   porMomento: [{ m, nome, n, media, noAlvo }] nos últimos 30 dias · hipos: { semana, mes } (episódios)
//   hba1cEstimada: { v, media, dias, estimativa: true } (fórmula da ADA, 90 dias, com DIAS_ESTIMATIVA dias ou mais) | null
//   exames: [{ data, v }] HbA1c de exame, do mais recente · remedioSemana: dias com remédio nos últimos 7
//   peso: { atual, data, ref: { v, data } | null, variacao, tendencia: 'subindo'|'descendo'|'estavel'|null, imc, historico } | null
//   avisos: [{ k, texto }] (não é diagnóstico)
// A faixa de cada medição é a da configuração que valia no dia dela.
export function analiseGlicemia(dias, hoje) {
  const L = (dias || []).filter((x) => x.data <= hoje).sort((a, b) => a.data.localeCompare(b.data));
  const config = configDiabetesEm(L, hoje);
  const cfgDe = new Map();
  const cfgEm = (d) => { if (!cfgDe.has(d)) cfgDe.set(d, configDiabetesEm(L, d)); return cfgDe.get(d); };
  const med = L.flatMap((x) => (x.dados?.glicemia || []).map((g) => ({ data: x.data, ...g })))
    .sort((a, b) => a.data.localeCompare(b.data) || a.h.localeCompare(b.h));
  const desde = (n) => somar(hoje, -(n - 1));
  const pct = (k, n) => (n ? Math.round((100 * k) / n) : null);
  const resumo = (M) => {
    const cl = M.map((g) => classificarGlicemia(g.v, g.m, cfgEm(g.data)));
    const media = M.length ? Math.round(M.reduce((s, g) => s + g.v, 0) / M.length) : null;
    return { n: M.length, media, noAlvo: pct(cl.filter((c) => c === 'alvo').length, M.length),
      abaixo: pct(cl.filter((c) => c === 'hipo' || c === 'baixa').length, M.length), acima: pct(cl.filter((c) => c === 'alta').length, M.length) };
  };
  const periodos = [7, 14, 30].map((n) => {
    const M = med.filter((g) => g.data >= desde(n));
    return { dias: n, diasCom: new Set(M.map((g) => g.data)).size, ...resumo(M) };
  });
  const mes = med.filter((g) => g.data >= desde(30));
  const porMomento = MOMENTOS_GLICEMIA.map(([m, nome]) => ({ m, nome, ...resumo(mes.filter((g) => g.m === m)) }))
    .filter((x) => x.n).map(({ m, nome, n, media, noAlvo }) => ({ m, nome, n, media, noAlvo }));
  const semana = med.filter((g) => g.data >= desde(7));
  const hipos = { semana: episodiosHipo(semana), mes: episodiosHipo(mes) };

  const tri = med.filter((g) => g.data >= desde(90));
  const diasTri = new Set(tri.map((g) => g.data)).size;
  const mediaTri = tri.length ? tri.reduce((s, g) => s + g.v, 0) / tri.length : null;
  const hba1cEstimada = diasTri >= DIAS_ESTIMATIVA
    ? { v: Math.round(((mediaTri + 46.7) / 28.7) * 10) / 10, media: Math.round(mediaTri), dias: diasTri, estimativa: true } : null;

  const exames = [...new Map(L.filter((x) => x.dados?.hba1c).map((x) => [x.dados.hba1c.data || x.data, x.dados.hba1c.v])).entries()]
    .map(([data, v]) => ({ data, v })).sort((a, b) => b.data.localeCompare(a.data));
  const remedioSemana = L.filter((x) => x.data >= desde(7) && x.dados?.remedio).length;

  // Peso: o último registrado e a tendência contra o de 4 semanas antes (ou o mais antigo, se tiver 7 dias ou mais).
  const pesos = L.filter((x) => x.dados?.peso).map((x) => ({ data: x.data, v: x.dados.peso }));
  let peso = null;
  if (pesos.length) {
    const ult = pesos.at(-1);
    const ref = pesos.filter((p) => p.data <= somar(ult.data, -28)).at(-1) || (diasEntre(pesos[0].data, ult.data) >= 7 ? pesos[0] : null);
    const variacao = ref ? Math.round((ult.v - ref.v) * 10) / 10 : null;
    const imc = config?.altura ? Math.round((ult.v / (config.altura / 100) ** 2) * 10) / 10 : null;
    peso = { atual: ult.v, data: ult.data, ref, variacao, tendencia: variacao === null ? null : Math.abs(variacao) < 0.5 ? 'estavel' : variacao > 0 ? 'subindo' : 'descendo',
      imc, historico: pesos };
  }

  // Avisos de padrão (o texto termina sempre com a mesma recomendação).
  const avisos = [];
  const fim = ' Vale conversar com seu médico.';
  // Jejum acima da faixa em dias seguidos, nos últimos 14 dias (a primeira medição de jejum de cada dia).
  const jejuns = new Map();
  med.filter((g) => g.m === 'jejum' && g.data >= desde(14)).forEach((g) => { if (!jejuns.has(g.data)) jejuns.set(g.data, g.v > faixaGlicemia('jejum', cfgEm(g.data)).max); });
  let run = 0, maior = 0;
  for (let d = desde(14); d <= hoje; d = somar(d, 1)) { run = jejuns.get(d) ? run + 1 : 0; maior = Math.max(maior, run); }
  if (maior >= 3) avisos.push({ k: 'jejum', texto: `Sua glicemia de jejum ficou acima da faixa em ${maior} dias seguidos.${fim}` });
  if (hipos.semana >= 2) avisos.push({ k: 'hipos', texto: `Você teve ${hipos.semana} hipoglicemias (abaixo de ${LIMITE_HIPO}) nos últimos 7 dias.${fim}` });
  if (semana.some((g) => g.v < HIPO_GRAVE)) avisos.push({ k: 'hipoGrave', texto: `Você teve medição abaixo de ${HIPO_GRAVE} mg/dL nos últimos 7 dias.${fim}` });
  const altas = semana.filter((g) => g.v > ALTA_GRAVE).length;
  if (altas >= 2) avisos.push({ k: 'alta', texto: `Você teve ${altas} medições acima de ${ALTA_GRAVE} mg/dL nos últimos 7 dias.${fim}` });

  return { config, periodos, porMomento, hipos, hba1cEstimada, exames, remedioSemana, peso, avisos };
}
export const SONO = [['bem', 'Dormi bem'], ['pouco', 'Dormi pouco'], ['agitado', 'Sono agitado'], ['sonhos', 'Sonhos marcantes']];
// Linhas que dá para escolher no conselho do guia (sem o Encontro das Linhas, que não é um guia).
export const LINHAS_DIARIO = LINHAS.flatMap((g) => g.itens).filter(([k]) => k !== 'mista');

// ---------- ervas: temperatura ----------
// Classificação usual na Umbanda (quente = descarrego, morna = equilíbrio, fria = atração). Erva fora da lista fica
// sem classificação. A Casa pode ajustar a lista.
export const TEMPERATURAS = { quente: ['Quente', 'Descarrego'], morna: ['Morna', 'Equilíbrio'], fria: ['Fria', 'Atração'] };
const ERVAS_TEMPERATURA = {
  quente: ['arruda', 'guiné', 'sal grosso', 'aroeira', 'pinhão roxo', 'espada de São Jorge', 'espada de Santa Bárbara', 'espada de Ogum', 'espada de Iansã', 'quebra demanda', 'folha de mamona'],
  morna: ['alecrim', 'manjericão', 'alfazema', 'camomila', 'hortelã', 'boldo', 'sálvia', 'louro', 'capim-cidreira', 'capim-limão', 'erva doce', 'melissa', 'macela', 'levante', 'abre caminho', 'eucalipto'],
  fria: ['rosas brancas', 'rosa branca', 'rosas', 'rosa', 'malva', 'jasmim', 'colônia', 'lírio', 'pétalas'],
};
export const AVISO_QUENTE = 'Erva quente: banho do pescoço para baixo. Não jogue na cabeça.';
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const TABELA = Object.entries(ERVAS_TEMPERATURA).flatMap(([t, L]) => L.map((n) => [sem(n), t]))
  .sort((a, b) => b[0].length - a[0].length);   // o nome mais longo primeiro ("rosas brancas" antes de "rosa")
// 'quente' | 'morna' | 'fria' | '' para o nome digitado.
export function temperaturaDaErva(nome) {
  const n = sem(nome);
  if (!n) return '';
  return TABELA.find(([k]) => n.startsWith(k) || n.includes(' ' + k))?.[1] || '';
}
// Sugestões do campo de ervas: as das apostilas (banhos de orixá e de guia) e as da tabela de temperatura.
export const ERVAS_SUGESTOES = [...new Set([
  ...Object.values(ERVAS_TEMPERATURA).flat(),
  ...Object.values(BANHO_ORIXA).flatMap((x) => x.ervas),
  ...Object.values(BANHO_GUIA).flatMap((x) => x.ervas),
])].sort((a, b) => a.localeCompare(b, 'pt-BR'));

// ---------- cuidados do dia (bloco "Como você está hoje?") ----------
// Banho de ervas: o de um orixá (as ervas da apostila de Orixás) ou até MAX_ERVAS_BANHO ervas das apostilas.
export const ORIXAS_BANHO = Object.keys(BANHO_ORIXA);
export const ERVAS_APOSTILA = [...new Set([...Object.values(BANHO_ORIXA), ...Object.values(BANHO_GUIA)].flatMap((x) => x.ervas))]
  .sort((a, b) => a.localeCompare(b, 'pt-BR'));
export const MAX_ERVAS_BANHO = 7;
export const MAX_LITROS = 20;

// ---------- Orientador (dia comum) ----------
const MANUTENCAO = {
  alecrim: { nome: 'Alecrim', fundamento: 'Erva morna de alegria e clareza: devolve o ânimo a quem está drenado ou triste.' },
  manjericao: { nome: 'Manjericão', fundamento: 'Erva morna de limpeza suave e proteção: organiza a cabeça cheia e devolve a sensação de amparo.' },
  alfazema: { nome: 'Alfazema', fundamento: 'Erva morna de paz: acalma a impaciência e a tensão acumulada.' },
  camomila: { nome: 'Camomila', fundamento: 'Erva morna de tranquilidade: alivia a ansiedade e ajuda no sono.' },
};
const ERVA_POR_EMOCAO = { drenado: 'alecrim', triste: 'alecrim', sobrecarregado: 'manjericao', medo: 'manjericao', irritado: 'alfazema', ansioso: 'camomila' };
// O estado pesado mais recente do dia (o da noite vale mais que o da manhã) e a erva de manutenção para ele.
export function sugestaoOrientador(dia) {
  const emo = [...(dia?.depois?.emo || []), ...(dia?.antes?.emo || [])].find((e) => DENSAS.includes(e));
  return emo ? { emo, ...MANUTENCAO[ERVA_POR_EMOCAO[emo]] } : null;
}

// ---------- lua ----------
// Fase pela elongação (longitude da Lua menos a do Sol, com os principais termos de perturbação: erro de poucas horas).
// Como nos calendários, cada fase começa no dia (horário de Brasília) em que acontece e vale até a seguinte.
export const FASES_LUA = [
  ['nova', 'Lua Nova', '🌑', 'Recolhimento: bom para firmar intenções e recomeçar.'],
  ['crescente', 'Lua Crescente', '🌓', 'Crescimento: bom para atrair e fortalecer.'],
  ['cheia', 'Lua Cheia', '🌕', 'Energia no auge: axé forte e emoções à flor da pele.'],
  ['minguante', 'Lua Minguante', '🌗', 'Limpeza: bom para descarregar e soltar o que pesa.'],
];
const sen = (g) => Math.sin(g * Math.PI / 180);
function elongacao(ms) {
  const d = (ms - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const Lm = 218.316 + 13.176396 * d, Mm = 134.963 + 13.064993 * d, Ms = 357.529 + 0.98560028 * d;
  const D = 297.850 + 12.190749 * d, F = 93.272 + 13.229350 * d;
  const lua = Lm + 6.289 * sen(Mm) + 1.274 * sen(2 * D - Mm) + 0.658 * sen(2 * D) - 0.186 * sen(Ms) - 0.114 * sen(2 * F)
    - 0.059 * sen(2 * D - 2 * Mm) - 0.057 * sen(2 * D - Ms - Mm) + 0.053 * sen(2 * D + Mm) + 0.046 * sen(2 * D - Ms) + 0.041 * sen(Mm - Ms);
  const sol = 280.459 + 0.98564736 * d + 1.915 * sen(Ms) + 0.020 * sen(2 * Ms);
  return (((lua - sol) % 360) + 360) % 360;
}
export function faseDaLua(data) {
  return FASES_LUA[Math.floor(elongacao(Date.parse(data + 'T23:59:00-03:00')) / 90) % 4];   // fim do dia em Brasília
}

// ---------- dados do dia ----------
const chaves = (L) => L.map(([k]) => k);
const umDe = (v, L) => (chaves(L).includes(v) ? v : undefined);
// Emoções marcadas (aceita o texto único da primeira versão): sem repetir, até MAX_EMOCOES.
function emocoes(v) {
  const L = (Array.isArray(v) ? v : v ? [v] : []).map((e) => EMOCAO_ANTIGA[e] || e).filter((e) => umDe(e, EMOCOES));
  return L.length ? [...new Set(L)].slice(0, MAX_EMOCOES) : undefined;
}
// Litros de água: aceita vírgula; até 2 casas.
export function litros(v) {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.').trim() || NaN);
  return Number.isFinite(n) && n > 0 && n <= MAX_LITROS ? Math.round(n * 100) / 100 : undefined;
}
const sim = (v) => (v === true ? true : undefined);
function habitos(h) {
  if (!h || typeof h !== 'object') return undefined;
  const banho = h.banho === true;
  const orixa = banho && ORIXAS_BANHO.includes(h.orixa) ? h.orixa : undefined;
  const ervas = banho && !orixa && Array.isArray(h.ervas)
    ? [...new Set(h.ervas.map((e) => ERVAS_APOSTILA.find((x) => x.toLowerCase() === String(e).toLowerCase())).filter(Boolean))].slice(0, MAX_ERVAS_BANHO) : [];
  return limpo({
    preceito: sim(h.preceito), atividade: sim(h.atividade),
    agua: sim(h.agua), litros: h.agua === true ? litros(h.litros) : undefined,
    banho: sim(banho), orixa, ervas: ervas.length ? ervas : undefined,
  });
}
function ciclo(c) {
  if (!c || typeof c !== 'object') return undefined;
  const sint = Array.isArray(c.sintomas) ? [...new Set(c.sintomas.filter((s) => umDe(s, SINTOMAS_CICLO)))] : [];
  // Sintomas, dor e remédio valem em qualquer dia (a TPM vem antes da menstruação).
  const extra = { sintomas: sint.length ? sint : undefined, dor: umDe(c.dor, DORES_CICLO), remedio: c.remedio === true ? true : undefined };
  // Menstruada e escape não andam juntos: menstruada vale mais.
  if (c.menstruada === true) return limpo({ menstruada: true, fluxo: umDe(c.fluxo, FLUXOS), ...extra });
  if (c.escape === true) return limpo({ escape: true, ...extra });
  return limpo(extra);
}
const nota = (v) => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : undefined);
const texto = (v, max) => (typeof v === 'string' && v.trim() ? v.replace(/\r/g, '').trim().slice(0, max) : undefined);
const limpo = (o) => {
  const r = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  return Object.keys(r).length ? r : undefined;
};
export const MAX_CONSELHO = 2000;
export const MAX_REFLEXAO = 1000;
export const MAX_ERVAS = 15;

// Gratidão 21 dias (sub-aba do Diário): três gratidões por dia, por 21 dias a partir do dia em que a pessoa começa
// (gratidaoInicio gravado nesse dia). Recomeçar marca um novo início; o que foi escrito antes continua nos dias.
// Cada campo guarda a sua posição (o 1º e o 3º preenchidos ficam [a, '', c]); vazios no fim caem fora.
export const DIAS_GRATIDAO = 21;
export const ITENS_GRATIDAO = 3;
export const MAX_GRATIDAO = 280;
function gratidoes(v) {
  if (!Array.isArray(v)) return undefined;
  const L = v.slice(0, ITENS_GRATIDAO).map((t) => texto(t, MAX_GRATIDAO) || '');
  while (L.length && !L.at(-1)) L.pop();
  return L.length ? L : undefined;
}
export const gratidoesDoDia = (dados) => (dados?.gratidao || []).filter(Boolean);
// A jornada que vale hoje (a do último início até hoje), ou null se a pessoa nunca começou.
//   dias: [{ n (1 a 21), data, itens, estado: 'completo' | 'parcial' | 'vazio' | 'futuro' }]
//   diaHoje: o número de hoje na jornada (passa de 21 quando ela acabou) · terminou: passou do 21º dia
//   completos (dias com as 3) · registrados (com pelo menos 1) · total (gratidões escritas)
//   seguidos: dias seguidos com gratidão até hoje (ou até ontem, se hoje ainda está em branco)
export function jornadaGratidao(dias, hoje) {
  const porData = new Map((dias || []).map((x) => [x.data, x.dados || {}]));
  const inicio = [...porData].filter(([d, x]) => x.gratidaoInicio && d <= hoje).map(([d]) => d).sort().at(-1);
  if (!inicio) return null;
  const mais = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const diaHoje = Math.round((Date.parse(hoje) - Date.parse(inicio)) / 864e5) + 1;
  const lista = Array.from({ length: DIAS_GRATIDAO }, (_, i) => {
    const data = mais(inicio, i);
    const itens = gratidoesDoDia(porData.get(data));
    const estado = data > hoje ? 'futuro' : itens.length >= ITENS_GRATIDAO ? 'completo' : itens.length ? 'parcial' : 'vazio';
    return { n: i + 1, data, itens, estado };
  });
  const feitos = lista.filter((x) => x.itens.length);
  let seguidos = 0;
  const ate = Math.min(diaHoje, DIAS_GRATIDAO);
  let i = ate - 1;
  if (i >= 0 && lista[i].data === hoje && !lista[i].itens.length) i--;   // hoje ainda em branco: conta até ontem
  for (; i >= 0 && lista[i].itens.length; i--) seguidos++;
  return {
    inicio, fim: lista.at(-1).data, diaHoje, terminou: diaHoje > DIAS_GRATIDAO, dias: lista,
    completos: lista.filter((x) => x.estado === 'completo').length, registrados: feitos.length,
    total: feitos.reduce((s, x) => s + x.itens.length, 0), seguidos,
  };
}

// Só os campos conhecidos, com os valores válidos; o resto cai fora. Dia sem nada: {}.
//   gira: true|false (só quando a pessoa mudou; sem ele vale a agenda)
//   antes: { humor (1 a 5, rostos), emo: [até 3], energia, sono }  · depois: { humor, emo, energia, sensacao }
//   linha, conselho (dia de gira) · reflexao (dia comum)
//   habitos: { preceito, atividade, agua, litros, banho, orixa | ervas: [até 7] } (só os marcados)
//   banho: { ervas: [..], feito, origem: 'guia' | 'orientador' | 'proprio' (anotado pela pessoa num dia comum) }
//   ciclo: { menstruada: true, fluxo } | { escape: true } | {} — e, em qualquer dia, sintomas: [..], dor, remedio
//   cicloFator: a situação do ciclo a partir deste dia (FATORES_CICLO)
//   gratidao: [até 3 textos, na posição de cada campo] · gratidaoInicio: true (dia 1 de uma jornada da Gratidão 21 dias)
//   carta: id da Carta do dia tirada ('linha:n', shared/cartas.js)
//   diabetes (só quem liga): glicemia: [{ h: 'HH:MM', v: mg/dL, m: momento }] · remedio: true · insulina: [{ tipo, u, h }]
//     hipo: { sintomas, fiz, obs } (só com medição abaixo de 70) · peso (kg) · hba1c: { v (%), data do exame }
//     diabetes: a configuração a partir deste dia (só os campos que mudaram; configDiabetesEm junta)
export function normalizarDia(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return {};
  const ervas = Array.isArray(d.banho?.ervas)
    ? [...new Set(d.banho.ervas.map((e) => texto(e, 60)).filter(Boolean))].slice(0, MAX_ERVAS) : [];
  const glic = glicemias(d.glicemia);
  return limpo({
    glicemia: glic,
    remedio: sim(d.remedio),
    insulina: insulinas(d.insulina),
    hipo: hipo(d.hipo, glic),
    peso: decimal(d.peso, 20, 350, 1),
    hba1c: hba1c(d.hba1c),
    diabetes: configDiabetes(d.diabetes),
    gira: typeof d.gira === 'boolean' ? d.gira : undefined,
    habitos: habitos(d.habitos),
    ciclo: ciclo(d.ciclo),
    cicloFator: umDe(d.cicloFator, FATORES_CICLO),
    antes: limpo({ humor: nota(d.antes?.humor), emo: emocoes(d.antes?.emo), energia: nota(d.antes?.energia), sono: umDe(d.antes?.sono, SONO) }),
    depois: limpo({ humor: nota(d.depois?.humor), emo: emocoes(d.depois?.emo), energia: nota(d.depois?.energia), sensacao: umDe(d.depois?.sensacao, SENSACOES) }),
    linha: umDe(d.linha, LINHAS_DIARIO),
    conselho: texto(d.conselho, MAX_CONSELHO),
    reflexao: texto(d.reflexao, MAX_REFLEXAO),
    gratidao: gratidoes(d.gratidao),
    gratidaoInicio: d.gratidaoInicio === true ? true : undefined,
    carta: cartaValida(d.carta),
    banho: ervas.length ? { ervas, feito: d.banho.feito === true, origem: ['orientador', 'proprio'].includes(d.banho.origem) ? d.banho.origem : 'guia',
      ...(d.banho.feito !== true && d.banho.pulado === true ? { pulado: true } : {}) } : undefined,
  }) || {};
}

// Banhos para tomar (card Para hoje): anotados nos últimos DIAS_BANHO_PENDENTE dias (contando hoje), sem "tomei" nem
// "não vou tomar" (pulado), do mais recente. Os mais antigos saem da lista, mas ficam no registro do dia.
export const DIAS_BANHO_PENDENTE = 7;
export function banhosParaTomar(dias, hoje) {
  const [y, m, dd] = hoje.split('-').map(Number);
  const desde = new Date(Date.UTC(y, m - 1, dd - DIAS_BANHO_PENDENTE + 1)).toISOString().slice(0, 10);
  return (dias || []).filter((x) => x.dados?.banho?.ervas?.length && !x.dados.banho.feito && !x.dados.banho.pulado && x.data >= desde && x.data <= hoje)
    .sort((a, b) => b.data.localeCompare(a.data));
}

// Delta de Axé: energia depois menos antes (null sem os dois).
export const deltaAxe = (dia) => (dia?.antes?.energia && dia?.depois?.energia ? dia.depois.energia - dia.antes.energia : null);

// ---------- Seu acompanhamento (os painéis do Diário, calculados no aparelho) ----------
// Comparação só com MIN_COMPARAR dias de cada lado: com menos, a média engana.
export const MIN_COMPARAR = 5;
export const CUIDADOS_COMPARAR = [['atividade', 'Atividade física'], ['banho', 'Banho de ervas'], ['agua', 'Água'], ['preceito', 'Preceito']];
const media1 = (l) => (l.length ? Math.round((l.reduce((s, n) => s + n, 0) / l.length) * 10) / 10 : null);
// Energia do dia: a média da manhã/chegada e da noite/saída que foram marcadas.
export const energiaDoDia = (d) => media1([d?.antes?.energia, d?.depois?.energia].filter(Boolean));
// Dia em vibração densa: mais emoções densas que leves (contando manhã e noite, sem repetir).
const emocoesDoDia = (d) => [...new Set([...(d?.antes?.emo || []), ...(d?.depois?.emo || [])])];
const diaDenso = (d) => { const e = emocoesDoDia(d); const n = e.filter((k) => DENSAS.includes(k)).length; return n > 0 && n > e.length - n; };
const diaAnterior = (data) => { const [y, m, dd] = data.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd - 1)).toISOString().slice(0, 10); };

// dias: [{ data, dados }]; desde/ate: o período ('AAAA-MM-DD', inclusive); ehGira(data, dados) e linhaDe(data, dados)
// vêm da tela (a gira depende da agenda). → { giras, axe, cuidados, emocoes }
//   giras: [{ data, linha, antes, depois, delta }] (mais recente primeiro) · axe: { media, porLinha: [{ linha, n, media }] }
//   cuidados: [{ k, nome, com, sem, nCom, nSem, ok }] · emocoes: { total, leve, densa, lista: [{ k, nome, grupo, n }], seguidos }
//   seguidos: dias seguidos em vibração densa até o último registro, se ele for de hoje ou de ontem (0 se não).
export function acompanhamento(dias, { desde, ate, ehGira, linhaDe }) {
  const L = (dias || []).filter((x) => x.data >= desde && x.data <= ate).sort((a, b) => a.data.localeCompare(b.data));
  const giras = L.filter((x) => ehGira(x.data, x.dados) && deltaAxe(x.dados) !== null)
    .map((x) => ({ data: x.data, linha: linhaDe(x.data, x.dados) || '', antes: x.dados.antes.energia, depois: x.dados.depois.energia, delta: deltaAxe(x.dados) }))
    .reverse();
  const porLinha = Object.entries(giras.reduce((o, g) => { if (g.linha) (o[g.linha] ||= []).push(g.delta); return o; }, {}))
    .map(([linha, l]) => ({ linha, n: l.length, media: media1(l) }))
    .sort((a, b) => b.media - a.media || b.n - a.n);

  const comEnergia = L.filter((x) => energiaDoDia(x.dados) !== null);
  const cuidados = CUIDADOS_COMPARAR.map(([k, nome]) => {
    const com = comEnergia.filter((x) => x.dados.habitos?.[k]).map((x) => energiaDoDia(x.dados));
    const sem = comEnergia.filter((x) => !x.dados.habitos?.[k]).map((x) => energiaDoDia(x.dados));
    return { k, nome, com: media1(com), sem: media1(sem), nCom: com.length, nSem: sem.length, ok: com.length >= MIN_COMPARAR && sem.length >= MIN_COMPARAR };
  });

  const conta = {};
  L.forEach((x) => emocoesDoDia(x.dados).forEach((k) => { conta[k] = (conta[k] || 0) + 1; }));
  const lista = GRUPOS_EMOCOES.flatMap((g) => g.itens.map(([k, nome]) => ({ k, nome, grupo: g.k, n: conta[k] || 0 })))
    .filter((x) => x.n).sort((a, b) => b.n - a.n);
  const densa = lista.filter((x) => x.grupo === 'densa').reduce((s, x) => s + x.n, 0);
  const leve = lista.filter((x) => x.grupo === 'leve').reduce((s, x) => s + x.n, 0);
  // Sequência: do último dia com emoções para trás, enquanto os dias são seguidos e densos.
  const comEmo = L.filter((x) => emocoesDoDia(x.dados).length);
  let seguidos = 0;
  const ultimo = comEmo.at(-1);
  if (ultimo && (ultimo.data === ate || ultimo.data === diaAnterior(ate))) {
    let esperado = ultimo.data;
    for (let i = comEmo.length - 1; i >= 0 && comEmo[i].data === esperado && diaDenso(comEmo[i].dados); i--) {
      seguidos++;
      esperado = diaAnterior(esperado);
    }
  }
  return { giras, axe: { media: media1(giras.map((g) => g.delta)), porLinha }, cuidados, emocoes: { total: leve + densa, leve, densa, lista, seguidos } };
}
