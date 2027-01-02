// Aba Diário: o que cada pessoa registra do próprio dia. Dia de gira: como chegou e como saiu, a linha que atendeu, o
// banho e o conselho do guia. Dia comum: como acordou e como encerrou o dia, e o banho sugerido pelo próprio app quando
// o estado é pesado. Usado na tela e na validação do servidor (api/_lib/diario.js).

import { LINHAS } from './regras.js';
import { BANHO_ORIXA, BANHO_GUIA } from './banhos.js';
import { fichaTreino, treinosDoDia, medidasDoDia } from './treino.js';
import { corridasDoDia, saidaDoDia } from './corrida.js';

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
// Datas e horas em texto (AAAA-MM-DD, HH:MM): a comparação direta dá a mesma ordem do localeCompare e é muito mais rápida no histórico inteiro.
const ordem = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const porData = (a, b) => ordem(a.data, b.data);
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
const dataValida = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v ? v : undefined);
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
  const L = (dias || []).filter((x) => x.dados?.diabetes && x.data <= data).sort(porData);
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
//   exames: [{ data, v }] HbA1c de exame, do mais recente
//   peso: { atual, data, ref: { v, data } | null, variacao, tendencia: 'subindo'|'descendo'|'estavel'|null, imc, historico } | null
//   avisos: [{ k, texto }] (não é diagnóstico)
// A faixa de cada medição é a da configuração que valia no dia dela.
export function analiseGlicemia(dias, hoje) {
  const L = (dias || []).filter((x) => x.data <= hoje).sort(porData);
  const config = configDiabetesEm(L, hoje);
  const cfgDe = new Map();
  const cfgEm = (d) => { if (!cfgDe.has(d)) cfgDe.set(d, configDiabetesEm(L, d)); return cfgDe.get(d); };
  const med = L.flatMap((x) => (x.dados?.glicemia || []).map((g) => ({ data: x.data, ...g })))
    .sort((a, b) => porData(a, b) || ordem(a.h, b.h));
  const inicio = Object.fromEntries([7, 14, 30, 90].map((n) => [n, somar(hoje, -(n - 1))]));
  const desde = (n) => inicio[n];   // chamada a cada medição: a data já vem pronta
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

  return { config, periodos, porMomento, hipos, hba1cEstimada, exames, peso, avisos };
}

// ---------- pressão arterial (sub-aba Saúde) ----------
// Referências: Diretriz Brasileira de Hipertensão Arterial 2025 (média em casa abaixo de 130/80; estágio 3 a partir de 180
// e/ou 110). A meta é a da pessoa, se o médico indicou outra. O app não classifica a pessoa, só a medição contra a meta.
export const META_PRESSAO = { s: 130, d: 80 };
export const PRESSAO_GRAVE = { s: 180, d: 110 };
export const MAX_PRESSOES = 12;     // por dia
export const BATIMENTOS_MIN = 30;
export const BATIMENTOS_MAX = 220;
const TURNOS = [['manha', 'Manhã', 5, 12], ['tarde', 'Tarde', 12, 18], ['noite', 'Noite', 18, 29]];

function valoresPressao(p) {
  const s = decimal(p?.s, 60, 280, 0), d = decimal(p?.d, 30, 180, 0);
  return s !== undefined && d !== undefined && s > d ? { s, d } : undefined;
}
// Do que foi digitado: 120 e 80, 12 e 8 (vira 120 e 80; 12,5 vira 125) ou tudo no primeiro campo (12/8, 12 por 8).
export function lerPressao(max, min) {
  const junto = String(max ?? '').match(/^\s*([\d.,]+)\s*(?:\/|x|por)\s*([\d.,]+)\s*$/i);
  const [a, b] = (junto ? [junto[1], junto[2]] : [max, min]).map((v) => {
    const n = decimal(v, 1, 999, 1);
    return n !== undefined && n < 30 ? n * 10 : n;
  });
  return valoresPressao({ s: a, d: b }) || null;
}
function pressoes(v) {
  if (!Array.isArray(v)) return undefined;
  const vistos = new Set();
  const L = v.map((p) => {
    const h = hora(p?.h), x = valoresPressao(p);
    const chave = x && `${h}|${x.s}|${x.d}`;
    if (!h || !x || vistos.has(chave)) return null;
    vistos.add(chave);
    return limpo({ h, ...x, b: decimal(p.b, BATIMENTOS_MIN, BATIMENTOS_MAX, 0) });
  }).filter(Boolean).slice(0, MAX_PRESSOES).sort((a, b) => a.h.localeCompare(b.h));
  return L.length ? L : undefined;
}
// Meta gravada no dia em que muda; vale dali em diante.
export function metaPressao(m) {
  const s = decimal(m?.s, 90, 180, 0), d = decimal(m?.d, 50, 110, 0);
  return s !== undefined && d !== undefined && s > d ? { s, d } : undefined;
}
export function metaPressaoEm(dias, data) {
  let m = META_PRESSAO, em = '';
  for (const x of dias || []) if (x.dados?.metaPressao && x.data <= data && x.data >= em) { m = x.dados.metaPressao; em = x.data; }
  return m;
}
// 'grave' (180 ou 110 para cima) | 'alta' (a máxima ou a mínima na meta ou acima dela) | 'alvo' (as duas abaixo).
export function classificarPressao(p, meta) {
  if (p.s >= PRESSAO_GRAVE.s || p.d >= PRESSAO_GRAVE.d) return 'grave';
  return p.s < meta.s && p.d < meta.d ? 'alvo' : 'alta';
}
// → { meta (a de hoje), total, periodos: [{ dias: 7|30, n, diasCom, s, d, b (médias), noAlvo (%) }], turnos: os mesmos
//   campos por período do dia em 30 dias, só os medidos, medicoes: as dos 30 dias, da mais antiga }
// Tudo é comparado com a meta de hoje: é ela que aparece ao lado dos números, na tela e no relatório.
export function analisePressao(dias, hoje) {
  const meta = metaPressaoEm(dias, hoje);
  const todas = [...(dias || [])].filter((x) => x.data <= hoje).sort(porData)
    .flatMap((x) => (x.dados?.pressao || []).map((p) => ({ data: x.data, ...p })));
  const conta = (M) => {
    const media = (k) => { const L = M.filter((p) => p[k]); return L.length ? Math.round(L.reduce((t, p) => t + p[k], 0) / L.length) : null; };
    return { n: M.length, diasCom: new Set(M.map((p) => p.data)).size, s: media('s'), d: media('d'), b: media('b'),
      noAlvo: M.length ? Math.round((100 * M.filter((p) => classificarPressao(p, meta) === 'alvo').length) / M.length) : null };
  };
  const desde = (n) => { const de = somar(hoje, -n); return todas.filter((p) => p.data > de); };
  const medicoes = desde(30);
  const noTurno = (p, de, ate) => { const h = Number(p.h.slice(0, 2)); return (h >= de && h < ate) || h + 24 < ate; };
  return { meta, total: todas.length, periodos: [7, 30].map((n) => ({ dias: n, ...conta(desde(n)) })),
    turnos: TURNOS.map(([k, nome, de, ate]) => ({ k, nome, ...conta(medicoes.filter((p) => noTurno(p, de, ate))) })).filter((t) => t.n), medicoes };
}

// ---------- remédios e refeições (sub-aba Saúde) ----------
// Remédios: a lista inteira fica no dia em que muda e vale dali em diante (medicacao; lista vazia: não toma mais nenhum).
// Cada dose tomada fica no dia (tomados), com o nome e a dose da hora em que foi marcada: mudar a lista não mexe no
// que já passou. O app só registra: a dose é o texto da receita.
export const MAX_REMEDIOS = 15;
export const MAX_HORARIOS = 8;      // por remédio
export const MAX_TOMADOS = 40;      // por dia
export const MAX_NOME_REMEDIO = 60;
export const MAX_DOSE = 40;
export const MAX_CADA = 90;         // "a cada N dias"
export const TOLERANCIA_DOSE = 60;  // minutos depois do horário até a dose aparecer como atrasada
// Refeições do dia; Extra é o que foi comido fora delas.
export const REFEICOES = [['cafe', 'Café da manhã'], ['almoco', 'Almoço'], ['lanche', 'Lanche'], ['jantar', 'Jantar'], ['ceia', 'Ceia'], ['extra', 'Extra']];
export const PRINCIPAIS = ['cafe', 'almoco', 'jantar'];   // as que aceitam o "Não comi"
export const CLASSIFICAVEIS = ['almoco', 'jantar'];   // as que perguntam "Foi saudável?"
export const MAX_REFEICOES = 12;    // por dia
export const MAX_ALIMENTOS = 12;    // por refeição
export const MAX_ALIMENTO = 60;
export const MAX_QTD = 20;         // letras da quantidade de um alimento
export const MAX_PROTEINA = 300;    // g por refeição
export const MAX_CALORIAS = 5000;   // kcal por refeição
export const MAX_AGUAS = 30;       // por dia
export const MIN_ML = 10, MAX_ML = 5000;   // por registro de água (o mínimo pega quem digita em litros: "1,5")

const minutos = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const porHora = (a, b) => a.h.localeCompare(b.h);
const nomeLimpo = (v, max) => texto(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, max);
const idRemedio = (v) => (typeof v === 'string' && /^[a-z0-9]{1,12}$/.test(v) ? v : undefined);

// Lista de remédios: [{ id, nome, dose, horas: ['HH:MM'], sem, cada, ini, fim }]; sem horas: só quando precisa. Quais dias (só com horas): sem,
// os dias da semana (0 = domingo), ou cada, de N em N dias contados do ini; sem nenhum dos dois, todo dia. ini e fim (datas, opcionais): o tratamento
// com prazo, os dois dias incluídos. undefined: a lista não mudou neste dia.
function medicacao(v) {
  if (!Array.isArray(v)) return undefined;
  const ids = new Set();
  const L = v.map((r) => {
    const id = idRemedio(r?.id), nome = nomeLimpo(r?.nome, MAX_NOME_REMEDIO);
    if (!id || !nome || ids.has(id)) return null;
    ids.add(id);
    const horas = [...new Set((Array.isArray(r.horas) ? r.horas : []).filter(hora))].sort().slice(0, MAX_HORARIOS);
    const ini = dataValida(r.ini), fim = dataValida(r.fim);
    const sem = [...new Set((horas.length && Array.isArray(r.sem) ? r.sem : []).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort();
    const porSemana = sem.length > 0 && sem.length < 7;
    const cada = horas.length && !porSemana && ini && Number.isInteger(r.cada) && r.cada >= 2 && r.cada <= MAX_CADA ? r.cada : undefined;
    return limpo({ id, nome, dose: nomeLimpo(r.dose, MAX_DOSE), horas: horas.length ? horas : undefined, sem: porSemana ? sem : undefined, cada, ini, fim: ini && fim < ini ? undefined : fim });
  }).filter(Boolean).slice(0, MAX_REMEDIOS);
  return L.length || !v.length ? L : undefined;   // só itens inválidos não apaga a lista que valia
}
// Doses tomadas: [{ id, nome, dose, p: horário previsto (sem ele, avulsa), h: hora em que tomou }]. Cada prevista conta uma vez.
function tomados(v) {
  if (!Array.isArray(v)) return undefined;
  const vistos = new Set();
  const L = v.map((t) => {
    const id = idRemedio(t?.id), nome = nomeLimpo(t?.nome, MAX_NOME_REMEDIO), h = hora(t?.h), p = hora(t?.p);
    const chave = p ? `${id}|p${p}` : `${id}|h${h}`;
    if (!id || !nome || !h || vistos.has(chave)) return null;
    vistos.add(chave);
    return limpo({ id, nome, dose: nomeLimpo(t.dose, MAX_DOSE), p, h });
  }).filter(Boolean).slice(0, MAX_TOMADOS).sort(porHora);
  return L.length ? L : undefined;
}
// Refeições: [{ t: tipo, h, itens: [alimentos] }]. O Extra precisa de pelo menos um alimento; as outras, não.
// Detalhe opcional, digitado pela pessoa (o app não calcula): qtd: ['150 g', ''] na ordem dos itens, prot (g) e kcal.
// saud (só almoço e jantar): true (saudável) ou false (não saudável), na opinião da pessoa; sem ele, não classificou.
function refeicoes(v) {
  if (!Array.isArray(v)) return undefined;
  const L = v.map((r) => {
    const t = umDe(r?.t, REFEICOES), h = hora(r?.h);
    const vistos = new Set();
    const pares = (Array.isArray(r?.itens) ? r.itens : []).map((x, i) => [nomeLimpo(x, MAX_ALIMENTO), nomeLimpo(r.qtd?.[i], MAX_QTD) || ''])
      .filter(([x]) => x && !vistos.has(x.toLowerCase()) && vistos.add(x.toLowerCase())).slice(0, MAX_ALIMENTOS);
    const itens = pares.map(([x]) => x), qtd = pares.map(([, q]) => q);
    return t && h && (itens.length || t !== 'extra') ? limpo({ t, h, itens: itens.length ? itens : undefined, qtd: qtd.some(Boolean) ? qtd : undefined,
      prot: decimal(r.prot, 0, MAX_PROTEINA, 1), kcal: decimal(r.kcal, 0, MAX_CALORIAS, 0),
      saud: CLASSIFICAVEIS.includes(t) && typeof r.saud === 'boolean' ? r.saud : undefined }) : null;
  }).filter(Boolean).slice(0, MAX_REFEICOES).sort(porHora);
  return L.length ? L : undefined;
}

// "Não comi": as principais que a pessoa disse que pulou, fora de refeicoes para não contar como comida. Se anotou a
// refeição, ela vale mais.
function puladas(v, R) {
  const L = Array.isArray(v) ? PRINCIPAIS.filter((t) => v.includes(t) && !(R || []).some((r) => r.t === t)) : [];
  return L.length ? L : undefined;
}

// Água: [{ h, ml }], um por vez que bebeu; ml é opcional. Dois registros iguais valem (dois copos na mesma hora).
export const lerMl = (v) => decimal(v, MIN_ML, MAX_ML, 0) ?? null;
function aguas(v) {
  if (!Array.isArray(v)) return undefined;
  const L = v.map((a) => { const h = hora(a?.h); return h ? limpo({ h, ml: lerMl(a.ml) ?? undefined }) : null; }).filter(Boolean).slice(0, MAX_AGUAS).sort(porHora);
  return L.length ? L : undefined;
}
// Total do dia: n registros e a soma em ml. Junta o jeito antigo (habitos.agua e litros: um "sim" do dia, sem hora).
export function aguaDoDia(d) {
  const A = d?.aguas || [], H = d?.habitos || {};
  return { n: A.length + (H.agua ? 1 : 0), ml: A.reduce((s, a) => s + (a.ml || 0), H.agua ? Math.round((H.litros || 0) * 1000) : 0) };
}
export const textoMl = (ml) => (ml < 1000 ? `${ml} ml` : `${(ml / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} L`);

// Remédio de N em N horas: os horários do dia a partir da primeira dose, dando a volta na meia-noite (8 em 8 h desde as
// 10:00: 02:00, 10:00 e 18:00). Só intervalos que dividem as 24 h, para os horários serem os mesmos todo dia.
export const INTERVALOS_DOSE = [4, 6, 8, 12];
export function horasDoIntervalo(primeira, n) {
  if (!hora(primeira) || !INTERVALOS_DOSE.includes(n)) return [];
  const dois = (x) => String(x).padStart(2, '0');
  return Array.from({ length: 24 / n }, (_, i) => (minutos(primeira) + i * n * 60) % 1440).sort((a, b) => a - b).map((m) => `${dois(Math.floor(m / 60))}:${dois(m % 60)}`);
}
// O intervalo que os horários (em ordem) formam, ou null.
export const intervaloDasHoras = (horas) => (horas?.length ? INTERVALOS_DOSE.find((n) => horasDoIntervalo(horas[0], n).join() === horas.join()) ?? null : null);

// Lista de remédios que vale numa data: a última gravada até ela ([] se nenhuma), com os que ainda não começaram ou já terminaram.
export function medicacaoEm(dias, data) {
  let L = [], em = '';
  for (const x of dias || []) if (x.dados?.medicacao && x.data <= data && x.data >= em) { L = x.dados.medicacao; em = x.data; }
  return L;
}

// Quais dias: se é dia de tomar o remédio (fora dele não há dose prevista, mas dá para anotar uma avulsa).
export const ehDiaDoRemedio = (r, data) => (!r.ini || r.ini <= data) && (!r.fim || r.fim >= data)
  && (r.sem ? r.sem.includes(new Date(data).getUTCDay()) : !r.cada || diasEntre(r.ini, data) % r.cada === 0);
export const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
// "seg, qua e sex", "dia sim, dia não", "a cada 3 dias"; '' = todo dia.
export function textoDias(r) {
  const S = (r.sem || []).map((x) => SEMANA[x]);
  return S.length ? [S.slice(0, -1).join(', '), S.at(-1)].filter(Boolean).join(' e ') : r.cada === 2 ? 'dia sim, dia não' : r.cada ? `a cada ${r.cada} dias` : '';
}
// Os próximos n dias de tomar, a partir da data (inclusive).
export function proximosDias(r, data, n = 3) {
  const L = [];
  for (let d = r.ini > data ? r.ini : data, i = 0; i <= n * MAX_CADA && L.length < n && !(r.fim && d > r.fim); i++, d = somar(d, 1)) if (ehDiaDoRemedio(r, d)) L.push(d);
  return L;
}
// Horários e dias juntos, para saber se mudaram de um dia para o outro.
const esquema = (L, id) => { const r = L.find((x) => x.id === id); return r?.horas ? [r.horas, r.sem, r.cada, r.cada && r.ini].join('|') : ''; };

// Os da lista que valem nessa data (dentro do início e do fim), sendo ou não dia de tomar.
export const remediosDoDia = (dias, data) => medicacaoEm(dias, data).filter((r) => (!r.ini || r.ini <= data) && (!r.fim || r.fim >= data));

// Doses de um dia, pela hora: [{ id, nome, dose, p, h, estado }]. estado: 'tomado' | 'atrasado' | 'pendente' (hoje) |
// 'semRegistro' (dia que passou: não dá para dizer que não tomou). agora: 'HH:MM', só usado em hoje.
// Dose tomada de um remédio que saiu da lista, ou fora do horário previsto, continua aparecendo.
export function dosesDoDia(dias, data, hoje, agora) {
  const T = (dias || []).find((x) => x.data === data)?.dados?.tomados || [];
  const usados = new Set();
  const previstas = remediosDoDia(dias, data).filter((r) => ehDiaDoRemedio(r, data)).flatMap((r) => (r.horas || []).map((p) => {
    const t = T.find((x) => x.id === r.id && x.p === p);
    if (t) { usados.add(t); return { ...t, estado: 'tomado' }; }
    const estado = data < hoje ? 'semRegistro' : data === hoje && minutos(agora) > minutos(p) + TOLERANCIA_DOSE ? 'atrasado' : 'pendente';
    return { ...limpo({ id: r.id, nome: r.nome, dose: r.dose }), p, estado };
  }));
  return [...previstas, ...T.filter((t) => !usados.has(t)).map((t) => ({ ...t, estado: 'tomado' }))]
    .sort((a, b) => (a.p || a.h).localeCompare(b.p || b.h) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// Doses de hoje cuja hora já chegou e ainda não foram marcadas (o lembrete do Diário). No dia em que o remédio entrou ou
// trocou de horário, a dose com mais de 1 h não conta: podia já ter passado quando a pessoa cadastrou.
export function dosesParaLembrar(dias, hoje, agora) {
  const vespera = medicacaoEm(dias, somar(hoje, -1)), lista = medicacaoEm(dias, hoje);
  return dosesDoDia(dias, hoje, hoje, agora).filter((x) => x.p && x.p <= agora
    && (x.estado === 'pendente' || (x.estado === 'atrasado' && esquema(vespera, x.id) === esquema(lista, x.id))));
}

// Horário previsto que uma dose tomada às h cumpre: o mais perto, até 3 h, dos que ainda não foram marcados no dia
// (undefined: dose avulsa).
export function dosePrevistaPerto(dias, data, id, h) {
  const T = (dias || []).find((x) => x.data === data)?.dados?.tomados || [];
  const longe = (p) => Math.abs(minutos(p) - minutos(h));
  return (remediosDoDia(dias, data).find((r) => r.id === id && ehDiaDoRemedio(r, data))?.horas || [])
    .filter((p) => longe(p) <= 180 && !T.some((t) => t.id === id && t.p === p)).sort((a, b) => longe(a) - longe(b))[0];
}

// Refeição sugerida pela hora; se o café, o almoço ou o jantar já foi anotado no dia, sugere o lanche.
export function refeicaoPelaHora(h, refeicoesDoDia) {
  const m = minutos(h);
  const t = m < 300 ? 'ceia' : m < 630 ? 'cafe' : m < 690 ? 'lanche' : m < 900 ? 'almoco' : m < 1080 ? 'lanche' : m < 1320 ? 'jantar' : 'ceia';
  return ['cafe', 'almoco', 'jantar'].includes(t) && (refeicoesDoDia || []).some((r) => r.t === t) ? 'lanche' : t;
}

// A última refeição desse tipo, com alimentos, antes da data (para o Repetir). → { data, t, h, itens } | null
export function ultimaRefeicao(dias, data, t) {
  let u = null;
  for (const x of dias || []) if (x.data < data && (!u || x.data > u.data)) {
    const r = (x.dados?.refeicoes || []).filter((y) => y.t === t && y.itens?.length).at(-1);
    if (r) u = { data: x.data, ...r };
  }
  return u;
}

// Doses por remédio. As previstas são as dos n dias até ontem (hoje ainda não acabou), e só dos dias de tomar em que os horários e os dias do
// remédio já eram os mesmos na véspera (no dia do cadastro ou da troca, parte deles podia já ter passado). avulsas: as sem
// horário previsto, nos n dias até hoje. O nome e a dose são os da lista de hoje (ou os últimos, se saiu dela).
// faltas: as previstas sem marcação. mes ('AAAA-MM', com os
// valores de periodoDoMes): só os dias desse mês.
// → { previstas, tomadas, remedios: [{ id, nome, dose, previstas, tomadas, avulsas, faltas: [{ data, p }] }] }
export function resumoDoses(dias, hoje, n, mes = '') {
  const M = new Map();
  const de = (r) => {
    const x = M.get(r.id) || { previstas: 0, tomadas: 0, avulsas: 0, faltas: [] };
    M.set(r.id, Object.assign(x, { id: r.id, nome: r.nome, dose: r.dose }));
    return x;
  };
  for (let i = n; i >= 0; i--) {
    const data = somar(hoje, -i);
    if (!data.startsWith(mes)) continue;
    const T = (dias || []).find((x) => x.data === data)?.dados?.tomados || [];
    if (mes || i < n) T.filter((t) => !t.p).forEach((t) => { de(t).avulsas++; });
    if (!i) break;
    const vespera = medicacaoEm(dias, somar(data, -1));
    for (const r of remediosDoDia(dias, data)) if (r.horas && ehDiaDoRemedio(r, data) && esquema(vespera, r.id) === esquema([r], r.id)) {
      const x = de(r);
      for (const p of r.horas) {
        x.previstas++;
        if (T.some((t) => t.id === r.id && t.p === p)) x.tomadas++; else x.faltas.push({ data, p });
      }
    }
  }
  medicacaoEm(dias, hoje).filter((r) => M.has(r.id)).forEach(de);
  const remedios = [...M.values()].map(limpo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { previstas: remedios.reduce((s, r) => s + r.previstas, 0), tomadas: remedios.reduce((s, r) => s + r.tomadas, 0), remedios };
}

// Quando tomou cada remédio num mês (contando hoje). Nem todo remédio é de todo dia: conta o uso, não cobra o que faltou.
// → [{ id, nome, dose, doses, usos: dias em que tomou, ultima: data, dias: [{ data, horas: [tomadas], faltas: [horários sem marcação] }] }], dias do mais recente
export function usoRemedios(dias, mes, hoje) {
  const P = periodoDoMes(dias, mes, hoje), M = new Map(), deHoje = medicacaoEm(P.dias, P.hoje);
  const de = (r) => { if (!M.has(r.id)) M.set(r.id, { id: r.id, nome: r.nome, dose: r.dose, D: new Map() }); return M.get(r.id); };
  const dia = (x, data) => { if (!x.D.has(data)) x.D.set(data, { data, horas: [], faltas: [] }); return x.D.get(data); };
  for (const r of resumoDoses(P.dias, P.hoje, P.n, mes).remedios) for (const f of r.faltas) dia(de(r), f.data).faltas.push(f.p);
  for (const x of P.dias) if (x.data.startsWith(mes) && x.data <= P.hoje) for (const t of x.dados?.tomados || []) dia(de(t), x.data).horas.push(t.h);
  return [...M.values()].map(({ D, ...r }) => {
    const L = [...D.values()].sort((a, b) => b.data.localeCompare(a.data)), usados = L.filter((x) => x.horas.length), h = deHoje.find((x) => x.id === r.id);
    return limpo({ ...r, ...(h ? { nome: h.nome, dose: h.dose } : {}), doses: usados.reduce((s, x) => s + x.horas.length, 0), usos: usados.length, ultima: usados[0]?.data, dias: L });
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

// Lista sem o registro x (só o primeiro igual). Compara os campos em qualquer ordem: o banco (jsonb) devolve em outra.
export function semRegistro(L, x) {
  const chave = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
  const i = x ? (L || []).findIndex((y) => chave(y) === chave(x)) : -1;
  return (L || []).filter((_, j) => j !== i);
}

// Cada refeição do dia com a medição de antes (até 1 h antes) e a de depois (de 1 a 3 h depois, a mais perto de 2 h),
// se nada mais foi comido entre a refeição e a medição de depois. → [{ t, h, itens, antes, depois, variacao }]
export function refeicoesComGlicemia(dados) {
  const G = dados?.glicemia || [], R = dados?.refeicoes || [];
  return R.map((r, i) => {
    const m = minutos(r.h);
    const antes = G.filter((g) => minutos(g.h) <= m && m - minutos(g.h) <= 60).at(-1) || null;
    const seguinte = R.slice(i + 1).map((x) => minutos(x.h)).find((x) => x > m) ?? Infinity;
    const depois = G.filter((g) => { const d = minutos(g.h) - m; return d >= 60 && d <= 180 && minutos(g.h) <= seguinte; })
      .sort((a, b) => Math.abs(minutos(a.h) - m - 120) - Math.abs(minutos(b.h) - m - 120))[0] || null;
    return { ...r, antes, depois, variacao: antes && depois ? depois.v - antes.v : null };
  });
}

// Calorias digitadas: '1.450' é mil quatrocentos e cinquenta (o ponto separa o milhar). null: valor inválido.
export const lerCalorias = (v) => decimal(String(v ?? '').replace(/[.\s]/g, ''), 0, MAX_CALORIAS, 0) ?? null;
export const lerProteina = (v) => decimal(v, 0, MAX_PROTEINA, 1) ?? null;
// Soma do que foi detalhado nas refeições de um dia. → { n: refeições, prot: { soma, n }, kcal: { soma, n } } (n: quantas têm o valor)
export function totaisRefeicoes(refeicoesDoDia) {
  const R = refeicoesDoDia || [];
  const conta = (k) => { const L = R.filter((r) => r[k] !== undefined); return { soma: Math.round(L.reduce((s, r) => s + r[k], 0) * 10) / 10, n: L.length }; };
  return { n: R.length, prot: conta('prot'), kcal: conta('kcal') };
}
// Média por dia nos n dias até ontem (hoje ainda não acabou), só dos dias com o valor. → { prot: { media, dias }, kcal: { media, dias } }
export function mediaRefeicoes(dias, hoje, n = 7) {
  const de = somar(hoje, -n);
  const T = (dias || []).filter((x) => x.data < hoje && x.data >= de).map((x) => totaisRefeicoes(x.dados?.refeicoes));
  const conta = (k) => { const L = T.filter((t) => t[k].n); return { media: L.length ? Math.round(L.reduce((s, t) => s + t[k].soma, 0) / L.length) : null, dias: L.length }; };
  return { prot: conta('prot'), kcal: conta('kcal') };
}

// Um mês do calendário ('AAAA-MM') nos termos das contas abaixo (dias, hoje, n). Mês em aberto: do dia 1 até hoje. Mês
// fechado: o mês inteiro, com "hoje" no dia seguinte ao último, para ele contar como dia que já acabou.
export function periodoDoMes(dias, mes, hoje) {
  if (mes === hoje.slice(0, 7)) return { dias: dias || [], hoje, n: Number(hoje.slice(8)), aberto: true };
  const [y, m] = mes.split('-').map(Number), total = new Date(Date.UTC(y, m, 0)).getUTCDate(), fim = `${mes}-${total}`;
  return { dias: (dias || []).filter((x) => x.data <= fim), hoje: somar(fim, 1), n: total + 1, aberto: false };
}

// Como anda a alimentação nos últimos n dias.
//   dias: dias com alguma refeição (ou "Não comi") anotada, até ontem (hoje ainda não acabou; dia sem nada anotado não diz que não comeu)
//   principais: café, almoço e jantar: [{ t, nome, n: em quantos desses dias comeu, nao: em quantos disse que não comeu, sem: [datas sem registro, da mais recente] }]
//   classif: { sim, total }, só as classificadas, contando hoje · porTipo: [{ nome, sim, total }]
export function resumoRefeicoes(dias, hoje, n = 30) {
  const de = somar(hoje, -n), L = (dias || []).filter((x) => x.data > de && x.data <= hoje && (x.dados?.refeicoes?.length || x.dados?.puladas?.length));
  const fechados = L.filter((x) => x.data < hoje);
  const conta = (R) => ({ sim: R.filter((r) => r.saud).length, total: R.length });
  const C = L.flatMap((x) => x.dados.refeicoes || []).filter((r) => CLASSIFICAVEIS.includes(r.t) && typeof r.saud === 'boolean');
  const comeu = (x, t) => !!x.dados.refeicoes?.some((r) => r.t === t), pulou = (x, t) => !!x.dados.puladas?.includes(t);
  return { dias: fechados.length,
    principais: REFEICOES.filter(([t]) => PRINCIPAIS.includes(t)).map(([t, nome]) => ({ t, nome, n: fechados.filter((x) => comeu(x, t)).length, nao: fechados.filter((x) => pulou(x, t)).length,
      sem: fechados.filter((x) => !comeu(x, t) && !pulou(x, t)).map((x) => x.data).sort().reverse() })),
    classif: conta(C), porTipo: REFEICOES.map(([k, nome]) => ({ nome, ...conta(C.filter((r) => r.t === k)) })).filter((x) => x.total) };
}

// Jejum da noite nos últimos n dias: da última comida até a primeira do dia seguinte (a partir das 4h; o que comeu de
// madrugada ainda é da noite). Só entra a noite com o jantar (ou a ceia) e o café anotados, ou marcados como "Não comi":
// com um deles esquecido, o jejum sairia maior do que foi. → [{ data (em que quebrou), de, ate, min }], da mais recente.
export function jejuns(dias, hoje, n = 30) {
  const M = new Map((dias || []).map((x) => [x.data, x.dados || {}]));
  const tem = (d, t) => d.refeicoes?.some((r) => r.t === t && r.h >= '04:00');
  return Array.from({ length: n }, (_, i) => {
    const data = somar(hoje, -i), d = M.get(data), o = M.get(somar(data, -1));
    if (!d || !o || !(tem(d, 'cafe') || d.puladas?.includes('cafe'))) return null;
    const R = [...(d.refeicoes || [])].sort(porHora), ate = R.find((r) => r.h >= '04:00')?.h;
    const noite = R.filter((r) => r.h < '04:00').at(-1)?.h;
    if (!noite && !tem(o, 'jantar') && !tem(o, 'ceia') && !o.puladas?.includes('jantar')) return null;
    const de = noite || [...(o.refeicoes || [])].sort(porHora).at(-1)?.h;
    return ate && de ? { data, de, ate, min: minutos(ate) - minutos(de) + (noite ? 0 : 1440) } : null;
  }).filter(Boolean);
}
export const textoJejum = (min) => `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;

// Os alimentos que a pessoa mais anota: dos últimos n dias, do mais frequente. → [{ nome, n }]
export function alimentosFrequentes(dias, hoje, max = 8, n = 30) {
  const M = new Map(), de = somar(hoje, -n);
  for (const x of [...(dias || [])].filter((d) => d.data > de && d.data <= hoje).sort(porData)) {
    for (const nome of (x.dados?.refeicoes || []).flatMap((r) => r.itens || [])) {
      const k = nome.toLowerCase();
      M.set(k, { nome, n: (M.get(k)?.n || 0) + 1 });
    }
  }
  return [...M.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, max);
}

// Alimentos e a glicemia de depois da refeição, nos últimos 90 dias: só com MIN_COMPARAR medições ou mais. Mostra o que
// aparece junto, não a causa. → [{ nome, n, media, acima (% acima da faixa que valia no dia) }] da maior média à menor.
export function alimentosComGlicemia(dias, hoje) {
  const M = new Map(), de = somar(hoje, -90);
  for (const x of (dias || []).filter((d) => d.data > de && d.data <= hoje)) {
    const max = configDiabetesEm(dias, x.data)?.alvo.max ?? FAIXA_PADRAO.max;
    for (const r of refeicoesComGlicemia(x.dados)) if (r.depois) for (const nome of r.itens || []) {
      const a = M.get(nome.toLowerCase()) || { nome, n: 0, soma: 0, altas: 0 };
      a.n++; a.soma += r.depois.v; if (r.depois.v > max) a.altas++;
      M.set(nome.toLowerCase(), a);
    }
  }
  return [...M.values()].filter((a) => a.n >= MIN_COMPARAR)
    .map((a) => ({ nome: a.nome, n: a.n, media: Math.round(a.soma / a.n), acima: Math.round((100 * a.altas) / a.n) }))
    .sort((a, b) => b.media - a.media || a.nome.localeCompare(b.nome, 'pt-BR'));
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
// Litros de água (só nos dias de antes dos registros com hora): aceita vírgula; até 2 casas.
function litros(v) {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.').trim() || NaN);
  return Number.isFinite(n) && n > 0 && n <= MAX_LITROS ? Math.round(n * 100) / 100 : undefined;
}
const sim = (v) => (v === true ? true : undefined);
// Meus banhos: a lista inteira fica no dia em que muda e vale dali em diante (meusBanhos; lista vazia: nenhum), como os remédios.
// O dia guarda a cópia do banho escolhido (habitos.meu), para editar ou excluir não mudar o que passou.
export const MAX_BANHOS = 30;
export const MAX_NOME_BANHO = 40;
export const MAX_NOME_ERVA = 60;
export const MAX_NOTA_ERVA = 300;
// Texto digitado ou colado → [{ nome, nota }]. Várias por vírgula ou uma por linha; o que vem depois de ":" ou " - " é a
// explicação da erva ("Boldo-branco (Tapete de Oxalá): acalma, limpa").
export function lerErvas(t) {
  const vistas = new Set();
  return String(t || '').split(/\n/).flatMap((l) => {
    const linha = l.replace(/\*/g, '').replace(/^\s*(?:[-–—•·]|\d+[.)])\s*/, '').replace(/^\s*ervas?\s*:/i, '');
    const corte = /:|\s[-–—]\s/.exec(linha);
    const nomes = (corte ? linha.slice(0, corte.index) : linha).split(/[,;](?![^(]*\))/).map((e) => e.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const nota = corte && nomes.length === 1 ? linha.slice(corte.index + corte[0].length).replace(/\s+/g, ' ').trim() : '';
    return nomes.map((nome) => ({ nome, nota }));
  }).filter(({ nome: e }) => !vistas.has(e.toLowerCase()) && vistas.add(e.toLowerCase()));
}
function umBanho(b) {
  const nome = nomeLimpo(b?.nome, MAX_NOME_BANHO), vistas = new Set();
  const ervas = (Array.isArray(b?.ervas) ? b.ervas : []).map((e) => nomeLimpo(e, MAX_NOME_ERVA)).filter((e) => e && !vistas.has(e.toLowerCase()) && vistas.add(e.toLowerCase())).slice(0, MAX_ERVAS_BANHO);
  return nome && ervas.length ? { nome, ervas } : undefined;
}
function meusBanhos(v) {
  if (!Array.isArray(v)) return undefined;
  const ids = new Set();
  const L = v.map((b) => {
    const id = idRemedio(b?.id), B = umBanho(b);
    if (!id || !B || ids.has(id)) return null;
    ids.add(id);
    return { id, ...B };
  }).filter(Boolean).slice(0, MAX_BANHOS);
  return L.length || !v.length ? L : undefined;   // só itens inválidos não apaga a lista que valia
}
export function banhosEm(dias, data) {
  let L = [], em = '';
  for (const x of dias || []) if (x.dados?.meusBanhos && x.data <= data && x.data >= em) { L = x.dados.meusBanhos; em = x.data; }
  return L;
}
// Minhas ervas: o catálogo da pessoa, guardado do mesmo jeito (minhasErvas).
export const MAX_MINHAS_ERVAS = 100;
function minhasErvas(v) {
  if (!Array.isArray(v)) return undefined;
  const vistas = new Set();
  const L = v.map((e) => limpo({ nome: nomeLimpo(e?.nome, MAX_NOME_ERVA), nota: nomeLimpo(e?.nota, MAX_NOTA_ERVA) }))
    .filter((e) => e?.nome && !vistas.has(e.nome.toLowerCase()) && vistas.add(e.nome.toLowerCase())).slice(0, MAX_MINHAS_ERVAS);
  return L.length || !v.length ? L : undefined;
}
// Junta ervas ao catálogo: as novas entram; a que já existe só ganha as características se não tinha.
export function juntarErvas(L, novas) {
  const M = new Map(L.map((e) => [e.nome.toLowerCase(), e]));
  for (const { nome, nota } of novas) {
    const k = nome.toLowerCase(), e = M.get(k);
    if (!e) M.set(k, nota ? { nome, nota } : { nome }); else if (!e.nota && nota) M.set(k, { ...e, nota });
  }
  return [...M.values()];
}
// O catálogo que vale no dia, em ordem alfabética, com as ervas dos banhos da lista (mesmo as que ninguém cadastrou à parte).
export function ervasEm(dias, data) {
  let L = [], em = '';
  for (const x of dias || []) if (x.dados?.minhasErvas && x.data <= data && x.data >= em) { L = x.dados.minhasErvas; em = x.data; }
  return juntarErvas(L, banhosEm(dias, data).flatMap((b) => b.ervas.map((nome) => ({ nome })))).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
function habitos(h) {
  if (!h || typeof h !== 'object') return undefined;
  const banho = h.banho === true;
  const meu = banho ? umBanho(h.meu) : undefined;
  const orixa = banho && !meu && ORIXAS_BANHO.includes(h.orixa) ? h.orixa : undefined;
  const ervas = banho && !meu && !orixa && Array.isArray(h.ervas)
    ? [...new Set(h.ervas.map((e) => ERVAS_APOSTILA.find((x) => x.toLowerCase() === String(e).toLowerCase())).filter(Boolean))].slice(0, MAX_ERVAS_BANHO) : [];
  return limpo({
    preceito: sim(h.preceito), atividade: sim(h.atividade),
    agua: sim(h.agua), litros: h.agua === true ? litros(h.litros) : undefined,
    banho: sim(banho), meu, orixa, ervas: ervas.length ? ervas : undefined,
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
//   habitos: { preceito, atividade, agua, litros, banho, orixa | ervas: [até 7] } (só os marcados; agua e litros: só dias antigos)
//   aguas: [{ h, ml }] (os registros de água do dia)
//   meusBanhos: a lista de banhos a partir deste dia: [{ id, nome, ervas }] · minhasErvas: o catálogo dela: [{ nome, nota }] · habitos.meu: { nome, ervas }, o banho dela que foi tomado
//   banho: { nome (se veio de Meus banhos), ervas: [..], feito, origem: 'guia' | 'orientador' | 'proprio' (anotado pela pessoa num dia comum) }
//   ciclo: { menstruada: true, fluxo } | { escape: true } | {} — e, em qualquer dia, sintomas: [..], dor, remedio
//   cicloFator: a situação do ciclo a partir deste dia (FATORES_CICLO)
//   gratidao: [até 3 textos, na posição de cada campo] · gratidaoInicio: true (dia 1 de uma jornada da Gratidão 21 dias)
//   carta: id da Carta do dia tirada ('linha:n', shared/cartas.js)
//   diabetes (só quem liga): glicemia: [{ h: 'HH:MM', v: mg/dL, m: momento }] · remedio: true · insulina: [{ tipo, u, h }]
//     hipo: { sintomas, fiz, obs } (só com medição abaixo de 70) · peso (kg) · hba1c: { v (%), data do exame }
//     diabetes: a configuração a partir deste dia (só os campos que mudaram; configDiabetesEm junta)
//   medicacao: a lista de remédios a partir deste dia · tomados: as doses do dia · refeicoes: [{ t, h, itens, qtd, prot, kcal, saud }] · puladas: ['cafe' | 'almoco' | 'jantar'] ("Não comi")
//   pressao: [{ h, s: máxima, d: mínima, b: batimentos }] · metaPressao: { s, d } a partir deste dia
//   fichaTreino (a partir deste dia), treinos (os feitos no dia) e medidas (do corpo, em cm): shared/treino.js · corridas e saida: shared/corrida.js
export function normalizarDia(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return {};
  const ervas = Array.isArray(d.banho?.ervas)
    ? [...new Set(d.banho.ervas.map((e) => texto(e, 60)).filter(Boolean))].slice(0, MAX_ERVAS) : [];
  const glic = glicemias(d.glicemia), refs = refeicoes(d.refeicoes);
  return limpo({
    glicemia: glic,
    remedio: sim(d.remedio),
    insulina: insulinas(d.insulina),
    hipo: hipo(d.hipo, glic),
    peso: decimal(d.peso, 20, 350, 1),
    hba1c: hba1c(d.hba1c),
    diabetes: configDiabetes(d.diabetes),
    medicacao: medicacao(d.medicacao),
    meusBanhos: meusBanhos(d.meusBanhos),
    minhasErvas: minhasErvas(d.minhasErvas),
    tomados: tomados(d.tomados),
    refeicoes: refs,
    puladas: puladas(d.puladas, refs),
    aguas: aguas(d.aguas),
    pressao: pressoes(d.pressao),
    metaPressao: metaPressao(d.metaPressao),
    fichaTreino: fichaTreino(d.fichaTreino),
    treinos: treinosDoDia(d.treinos),
    medidas: medidasDoDia(d.medidas),
    corridas: corridasDoDia(d.corridas),
    saida: saidaDoDia(d.saida),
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
    banho: ervas.length ? { ...limpo({ nome: nomeLimpo(d.banho.nome, MAX_NOME_BANHO) }), ervas, feito: d.banho.feito === true, origem: ['orientador', 'proprio'].includes(d.banho.origem) ? d.banho.origem : 'guia',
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

// Banho tomado e o bloco Banho são um fato só: marcar ou desmarcar num lugar vale no outro (mudam o dia recebido).
const mesmoBanho = (a, b) => !!a?.nome && !!b?.nome && a.nome.toLowerCase() === b.nome.toLowerCase();
function banhoFeito(d, feito) { d.banho.feito = feito; if (feito) delete d.banho.pulado; }
export function tomarBanho(d) {
  banhoFeito(d, true);
  if (d.habitos?.banho) return;
  const { nome, ervas } = d.banho;
  d.habitos = { ...(d.habitos || {}), banho: true, ...(nome && ervas.length <= MAX_ERVAS_BANHO ? { meu: { nome, ervas } } : {}) };
}
export function desmarcarBanho(d) {
  const { banho, meu, orixa, ervas, ...resto } = d.habitos || {};
  d.habitos = resto;
  if (d.banho?.feito) banhoFeito(d, false);
}
// Desfaz só o Banho tomado: outro banho escolhido no bloco (orixá, ervas ou outro da lista) fica.
export function naoTomei(d) {
  const h = d.habitos || {};
  if (h.orixa || h.ervas || (h.meu && !mesmoBanho(h.meu, d.banho))) banhoFeito(d, false); else desmarcarBanho(d);
}
// Banho do bloco: { meu }, { orixa } ou {} (nenhum ou ervas avulsas). O que estava anotado para tomar acompanha.
export function escolherBanho(d, { meu, orixa } = {}) {
  const antes = d.habitos?.meu, { meu: _m, orixa: _o, ervas: _e, ...resto } = d.habitos || {};
  d.habitos = { ...resto, banho: true, ...(meu ? { meu: { nome: meu.nome, ervas: meu.ervas } } : orixa ? { orixa } : {}) };
  if (mesmoBanho(meu, d.banho)) banhoFeito(d, true); else if (d.banho?.feito && mesmoBanho(antes, d.banho)) banhoFeito(d, false);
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
// Corrida × energia: a energia média nos dias com registro do tipo (tp) e nos dias sem corrida nem caminhada, de desde a ate.
export function energiaCorrida(dias, tp, { desde, ate }) {
  const L = (dias || []).filter((x) => x.data >= desde && x.data <= ate && energiaDoDia(x.dados) !== null);
  const com = L.filter((x) => x.dados.corridas?.some((c) => c.tp === tp)).map((x) => energiaDoDia(x.dados));
  const sem = L.filter((x) => !x.dados.corridas?.length).map((x) => energiaDoDia(x.dados));
  return { com: media1(com), sem: media1(sem), nCom: com.length, nSem: sem.length, ok: com.length >= MIN_COMPARAR && sem.length >= MIN_COMPARAR };
}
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
  const L = (dias || []).filter((x) => x.data >= desde && x.data <= ate).sort(porData);
  const giras = L.filter((x) => ehGira(x.data, x.dados) && deltaAxe(x.dados) !== null)
    .map((x) => ({ data: x.data, linha: linhaDe(x.data, x.dados) || '', antes: x.dados.antes.energia, depois: x.dados.depois.energia, delta: deltaAxe(x.dados) }))
    .reverse();
  const porLinha = Object.entries(giras.reduce((o, g) => { if (g.linha) (o[g.linha] ||= []).push(g.delta); return o; }, {}))
    .map(([linha, l]) => ({ linha, n: l.length, media: media1(l) }))
    .sort((a, b) => b.media - a.media || b.n - a.n);

  const comEnergia = L.filter((x) => energiaDoDia(x.dados) !== null);
  const fez = (d, k) => (k === 'agua' ? aguaDoDia(d).n > 0 : !!d.habitos?.[k]);
  const cuidados = CUIDADOS_COMPARAR.map(([k, nome]) => {
    const com = comEnergia.filter((x) => fez(x.dados, k)).map((x) => energiaDoDia(x.dados));
    const sem = comEnergia.filter((x) => !fez(x.dados, k)).map((x) => energiaDoDia(x.dados));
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
