// Sub-aba Treinos (dentro do Diário; só a própria pessoa vê): a ficha (colada e editada em texto), o registro de cada exercício com a carga e a evolução.
// As regras e o formato do texto ficam em shared/treino.js. O app só registra: não sugere treino, carga nem série.
// Os treinos prontos vêm do cadastro do root (treinosAdmin.js, que abre aqui dentro e só baixa quando ele abre): escolher um copia para a própria ficha.
// Usa o mesmo registro do Diário (estado.diario). Só veem o root e quem ele escolher, até ligar o Visível para todos (no fim da sub-aba).

import { estado, avisar, carregarDiario, salvarDiaDiario, publicarTreinos, testadorTreinos, carregarAlunos, pessoasOrd, salvarCatalogoTreinos } from '../estado.js';
import { esc, toast, hoje, dDM, dLong, quadroPrivado } from '../util.js';
import { abrirVideo } from './treinosVideo.js';
import { catalogoVisivel, CATALOGO_VAZIO, MAX_TREINOS, MAX_SERIES, MAX_DURACAO, emAndamento, duracaoMedia, textoDuracao, MAX_TREINOS_DIA, videoDe, treinoPronto, prontosPorBloco, gruposProntos, comBloco, mesmoTreino, comTreino, comFicha, MAX_TEXTO_FICHA, mesmoNome, lerCarga, cargas, lerReps, reps, textoCarga, textoFeito, textoMudanca, mudancaEvolucao, unidadeEvolucao, pontosGrafico, fichaEm, fichaTexto, lerFicha, ultimaCarga, ultimoTreino, evolucaoCargas } from '/shared/treino.js';
import { copia, dadosDe, maisDias, faixaSemana } from './diarioComum.js';
import { telaRelatorio } from './treinosRelatorio.js';
import { telaCorpo } from './treinosCorpo.js';
import { telaCorrida } from './treinosCorrida.js';
import * as blocos from './treinosBloco.js';
import { telaPedido } from './treinosPedido.js';
import { telaDisputa } from './treinosDisputa.js';
import { TIPOS_CORRIDA, textoKm, atividadeAuto, passarAuto, temExercicio } from '/shared/corrida.js';
import { graficoLinha, dataCurta } from './treinosGrafico.js';

const EXEMPLO = `# Treino A
Supino reto | 3x12 | 40s | 20 kg
Rosca direta | 3x12 | 40s
+ Prancha | 3x1 min | 30s`;
const num = (n) => String(n).replace('.', ',');
const agora = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

// aberto: nome do treino aberto; serie e uni: quantas séries separadas na tela e a unidade trocada, por exercício (chave 'treino-exercício'); exp: exercícios feitos abertos de novo (os outros feitos ficam numa linha só);
// ed: editando a ficha; erros: linhas que não deu para ler; tirar: pedindo a confirmação; dur: digitando a duração do treino aberto; sair: treino da ficha a confirmar a saída; pronto: treino pronto aberto; prontos, grupo e bloco: o cartão dos prontos (null: aberto só para quem não tem ficha), o grupo e o bloco abertos; levar: escolhendo entre juntar e trocar a ficha pelo bloco; troca: pedindo a confirmação de trocar; evo: exercício com o gráfico aberto; todos: a lista inteira da evolução.
const tr = { aberto: null, exp: new Set(), serie: {}, uni: {}, ed: false, erros: [], tirar: false, dur: false, sair: null, prontos: null, grupo: null, bloco: null, levar: false, pronto: null, troca: false, evo: null, todos: false };
// dia: data aberta; rasc: campos ainda não salvos, por data.
const ui = { dia: hoje(), rasc: {} };
const relatorio = telaRelatorio({ comEvolucao: () => estado.diario.root || !oculta('evolucao') });
function gravar(data, muda) { const d = copia(dadosDe(data)); muda(d); relatorio.soltar(); return salvarDiaDiario(data, d); }
const dias = () => estado.diario?.dias || [];
// Dia anterior à primeira ficha: usa a de hoje, para dar para anotar o que passou.
const ficha = () => fichaEm(dias(), ui.dia) || fichaEm(dias(), hoje());
const feitos = (data = ui.dia) => dadosDe(data).treinos || [];
const registro = (t) => feitos().find((x) => mesmoNome(x.t, t));
const feito = (t, n) => registro(t)?.ex.find((e) => mesmoNome(e.n, n));

function tirarRasc(prefixo) { const R = ui.rasc[ui.dia]; if (R) for (const k of Object.keys(R)) if (k.startsWith(prefixo)) delete R[k]; }
const corpo = telaCorpo({ dia: () => ui.dia, rasc: (k) => ui.rasc[ui.dia]?.[k], dadosDe, gravar, limpar: () => tirarRasc('tr-co-') });
const corrida = telaCorrida({ dia: () => ui.dia, rasc: (k) => ui.rasc[ui.dia]?.[k], dadosDe, gravar, limpar: () => tirarRasc('tr-cr-'), relogio: (s) => relogio(s), mostrador: (desde) => mostrador(desde), irPara: (data) => irPara(data) });
const pedido = telaPedido({ ficha: () => fichaEm(dias(), hoje()), planoDe: (x) => planoDe(x), botaoVideo: (x) => botaoVideo(x), usar: (nova, trocar) => gravar(hoje(), (d) => { d.fichaTreino = comFicha(fichaEm(dias(), hoje()), nova, trocar); }) });
const disputa = telaDisputa();
function fechar() { corpo.fechar(); corrida.fechar(); pedido.fechar(); disputa.fechar(); Object.assign(tr, { aberto: null, exp: new Set(), serie: {}, uni: {}, ed: false, erros: [], tirar: false, dur: false, sair: null, prontos: null, grupo: null, bloco: null, levar: false, pronto: null, troca: false }); tirarRasc('tr-'); }

const planoDe = (x) => [x.s ? `${x.s} × ${x.r || '1'}` : x.r, x.i ? `descanso ${x.i} s` : ''].filter(Boolean).join(' · ');
function botaoVideo(x) {
  const v = videoDe(estado.diario.catalogo, x);
  return v ? `<button type="button" class="btn small sd-tr-v" data-act="tnvideo" data-v="${esc(v)}" data-n="${esc(x.n)}" aria-label="Ver o vídeo de ${esc(x.n)}">▶ Vídeo</button>` : '';
}

// ---------- exercício ----------
// O que aparece no campo: o do dia; senão a última carga; senão a da ficha.
function sugerida(ti, ei) {
  const t = ficha().treinos[ti], x = t.ex[ei], f = feito(t.nome, x.n);
  return f || ultimaCarga(dias(), ui.dia, x.n) || x;
}
// Séries na tela: 1 = uma linha só, igual em todas. O que a pessoa escolheu; senão, as do dia ou as da última vez, se variaram.
function campos(ti, ei) {
  const t = ficha().treinos[ti], x = t.ex[ei], F = feito(t.nome, x.n);
  const base = F || ultimaCarga(dias(), ui.dia, x.n) || ultimaCarga(dias(), ui.dia, x.n, 'r') || { c: x.c };
  const n = Math.max(1, base.c?.length || 0, base.r?.length || 0);
  return tr.serie[`${ti}-${ei}`] ?? (n > 1 && !F ? Math.max(n, x.s || 1) : n);
}
const unidade = (ti, ei) => tr.uni[`${ti}-${ei}`] || sugerida(ti, ei).u || 'kg';
function valor(ti, ei, s) {
  const c = sugerida(ti, ei).c || [];
  return ui.rasc[ui.dia]?.[`tr-${ti}-${ei}-${s}`] ?? (c.length ? num(c[Math.min(s, c.length - 1)] || '') : '');
}
// Repetições feitas: só as do próprio dia (nada vem preenchido). Exercício por tempo (1 min, 30 s) não tem o campo.
const porTempo = (x) => /\d\s*(s|seg|min)\b|minuto|segundo/i.test(x.r || '');
function repsTela(ti, ei, s) {
  const t = ficha().treinos[ti], r = feito(t.nome, t.ex[ei].n)?.r || [];
  return ui.rasc[ui.dia]?.[`tr-${ti}-${ei}-r${s}`] ?? String(r[Math.min(s, r.length - 1)] || '');
}
// O exercício como está na tela: { e: { n, c, u, r }, linhas: séries preenchidas }, ou null se algum número não dá para ler.
function daTela(ti, ei) {
  const n = campos(ti, ei);
  const L = Array.from({ length: n }, (_, s) => [lerCarga(valor(ti, ei, s)), lerReps(repsTela(ti, ei, s))]);
  if (L.some(([c, r]) => c === null || !r || (n > 1 && r.length > 1))) return null;
  const P = L.filter(([c, r]) => c || r[0]);   // série em branco não conta
  const c = cargas(P.map(([x]) => x)), r = reps(n > 1 ? P.map(([, x]) => x[0] || 0) : L[0][1]);
  return { linhas: P.length, e: { n: ficha().treinos[ti].ex[ei].n, ...(c ? { c } : {}), ...(c && unidade(ti, ei) === 'lb' ? { u: 'lb' } : {}), ...(r ? { r } : {}) } };
}

function linhaExercicio(ti, ei) {
  const t = ficha().treinos[ti], x = t.ex[ei], F = feito(t.nome, x.n), ok = !!F;
  if (ok && !tr.exp.has(`${ti}-${ei}`)) {
    return `<li class="feito rec"><button type="button" class="sd-lin" data-act="sdtrexp" data-t="${ti}" data-e="${ei}" aria-expanded="false"><span class="sd-n">✓ ${esc(x.n)}${textoFeito(F) ? ` <small class="muted">${textoFeito(F)}</small>` : ''}</span><span class="sd-ed" aria-hidden="true">▾</span></button></li>`;
  }
  const ult = ultimaCarga(dias(), ui.dia, x.n) || ultimaCarga(dias(), ui.dia, x.n, 'r'), n = campos(ti, ei), serie = n > 1, un = unidade(ti, ei);
  const plano = planoDe(x);
  const antes = ult ? `Última: ${textoFeito(ult)} (${dDM(ult.data)})` : x.c ? `Na ficha: ${textoCarga(x)}` : '';
  const alvo = `data-t="${ti}" data-e="${ei}"`;
  // Uma série (ou todas, se iguais): peso × repetições.
  const par = (s) => {
    const qual = `${esc(x.n)}${serie ? `, série ${s + 1}` : ''}`;
    return `<input type="text" inputmode="decimal" maxlength="7" id="di-tr-${ti}-${ei}-${s}" data-diario="tr-${ti}-${ei}-${s}" data-act="sdtrcarga" ${alvo} value="${esc(valor(ti, ei, s))}" placeholder="peso" autocomplete="off" aria-label="Peso de ${qual}">
      <button type="button" class="btn small" data-act="sdtruni" ${alvo} aria-label="Unidade: ${un}. Trocar">${un}</button>
      ${porTempo(x) ? '' : `<span class="muted" aria-hidden="true">×</span><input type="text" class="sd-tr-r" inputmode="numeric" maxlength="40" id="di-tr-${ti}-${ei}-r${s}" data-diario="tr-${ti}-${ei}-r${s}" data-act="sdtrcarga" ${alvo} value="${esc(repsTela(ti, ei, s))}" placeholder="reps" autocomplete="off" aria-label="Repetições de ${qual} (opcional)">`}`;
  };
  return `<li class="${ok ? 'feito' : ''}">
    <div class="sd-tr-h"><span class="sd-n">${esc(x.n)}<small class="muted">${esc(plano)}${plano ? ' · ' : ''}<button type="button" class="sd-tr-s" data-act="sdtrserie" data-v="${serie ? 'juntar' : 'separar'}" ${alvo}>${serie ? 'Igual em todas' : 'Separar séries'}</button></small>${antes ? `<small class="muted sd-tr-ant">${antes}</small>` : ''}</span>${botaoVideo(x)}${ok ? `<button type="button" class="btn small sd-tr-v" data-act="sdtrexp" ${alvo} aria-expanded="true" aria-label="Recolher ${esc(x.n)}">▴</button>` : ''}</div>
    ${serie ? `<div class="sd-tr-ss">${Array.from({ length: n }, (_, s) => `<div class="sd-tr-c"><span class="sd-tr-ns">${s + 1}ª</span>${par(s)}</div>`).join('')}</div>` : ''}
    <div class="sd-tr-c">${serie ? `<button type="button" class="btn small" data-act="sdtrserie" data-v="menos" ${alvo} aria-label="Tirar a última série">−</button><span class="muted">série</span><button type="button" class="btn small" data-act="sdtrserie" data-v="mais" ${alvo} ${n < MAX_SERIES ? '' : 'disabled'} aria-label="Mais uma série">+</button>` : par(0)}
      <button type="button" class="btn small sd-tr-ok${ok ? ' sd-ok' : ' primary'}" data-act="sdtrfeito" ${alvo} aria-pressed="${ok}">${ok ? '✓ Feito' : 'Feito'}</button></div></li>`;
}

// ---------- iniciar, finalizar e a duração ----------
const DUR_LONGA = 240;   // minutos: acima disso, deve ter esquecido de finalizar
const inicioDe = (data, x) => new Date(`${data}T${x.ini}`).getTime();
const passados = (desde) => Math.max(0, Math.floor((Date.now() - desde) / 1000));
const segundos = (data, x) => passados(inicioDe(data, x));
const relogio = (s) => [...(s >= 3600 ? [Math.floor(s / 3600)] : []), Math.floor(s / 60) % 60, s % 60].map((n, i) => (i ? String(n).padStart(2, '0') : n)).join(':');
// O treino em andamento, de hoje ou de ontem (começou antes da meia-noite): { data, x } ou null.
function correndo() {
  for (const data of [hoje(), maisDias(hoje(), -1)]) { const x = feitos(data).find(emAndamento); if (x) return { data, x }; }
  return null;
}
// O relógio (do treino e da corrida) anda sozinho, sem redesenhar a tela; para quando não há nenhum nela. desde: em ms.
let tique = null;
const mostrador = (desde) => `<b class="tn-rel" data-tnrel="${desde}">${relogio(passados(desde))}</b>`;
function ligarRelogio() {
  if (tique) return;
  tique = setInterval(() => {
    const L = document.querySelectorAll('[data-tnrel]');
    if (!L.length) { clearInterval(tique); tique = null; return; }
    L.forEach((el) => { el.textContent = relogio(passados(Number(el.dataset.tnrel))); });
  }, 1000);
}
function barraTempo(t) {
  const R = registro(t.nome), v = `data-v="${esc(t.nome)}"`;
  if (tr.dur) return `<div class="tn-tempo"><label class="field">Duração (minutos)<input type="text" id="di-tr-min" data-diario="tr-min" inputmode="numeric" maxlength="3" value="${esc(ui.rasc[ui.dia]?.['tr-min'] ?? R?.min ?? '')}" placeholder="60" autocomplete="off"></label>
    <button type="button" class="btn primary" data-act="tndursalvar" ${v}>Salvar</button><button type="button" class="btn" data-act="tndur">Cancelar</button></div>`;
  if (emAndamento(R)) return `<div class="tn-tempo tn-fixo"><span>⏱ ${mostrador(inicioDe(ui.dia, R))} <small class="muted">${t.ex.filter((x) => feito(t.nome, x.n)).length} de ${t.ex.length}</small></span><button type="button" class="btn primary" data-act="tnfim" ${v}>Finalizar</button>${R.ex.length ? '' : `<button type="button" class="btn" data-act="tncancelar" ${v}>Cancelar</button>`}</div>`;
  if (R?.min) return `<div class="tn-tempo"><span>⏱ <b>${textoDuracao(R.min)}</b></span><button type="button" class="btn link small" data-act="tndur">Corrigir</button></div>`;
  const anotar = R ? '<button type="button" class="btn link small" data-act="tndur">Anotar a duração</button>' : '';
  if (ui.dia !== hoje()) return anotar && `<div class="tn-tempo">${anotar}</div>`;
  return `<div class="tn-tempo"><button type="button" class="btn primary" data-act="tnini" ${v}>▶ Iniciar treino</button>${anotar}</div>`;
}
// Em andamento e fora da vista (outro dia ou outro treino aberto).
function avisoCorrendo() {
  const C = correndo();
  if (!C || (C.data === ui.dia && blocos.secao() === 'musc' && tr.aberto && mesmoNome(tr.aberto, C.x.t))) return '';
  return `<div class="card di-gl tn-corre"><div class="tn-tempo"><span>⏱ ${mostrador(inicioDe(C.data, C.x))} <small>${esc(C.x.t)}</small></span><button type="button" class="btn" data-act="tncorre">Abrir</button></div></div>`;
}

function listaExercicios(ti) {
  const t = ficha().treinos[ti], partes = [];
  t.ex.forEach((x, ei) => { if (x.par) partes.at(-1).push(ei); else partes.push([ei]); });
  const n = t.ex.filter((x) => feito(t.nome, x.n)).length;
  return `<div class="sd-tr-corpo">${barraTempo(t)}${t.obs ? `<p class="sd-tr-obs">${esc(t.obs).replace(/\n/g, '<br>')}</p>` : ''}
    ${n === t.ex.length || t.ex.every(porTempo) ? '' : '<p class="muted di-ac-nota">Mudou o peso ou as repetições entre as séries? Toque em <b>Separar séries</b>.</p>'}
    ${partes.map((P) => `${P.length > 1 ? '<div class="sd-tr-par"><p class="di-rot">Combinados <span class="muted">(alterne estes exercícios)</span></p>' : ''}<ul class="sd-l sd-tr-l">${P.map((ei) => linhaExercicio(ti, ei)).join('')}</ul>${P.length > 1 ? '</div>' : ''}`).join('')}
    ${n === t.ex.length ? '<p class="sd-tr-fim" role="status">Treino completo! 💪</p>' : `<button type="button" class="btn" data-act="sdtrtodos" data-t="${ti}">✓ Marcar ${n ? 'os que faltam' : 'todos'}</button>`}
    ${tr.sair === t.nome ? `<p class="di-aviso">Tirar <b>${esc(t.nome)}</b> da sua ficha? O que você já fez continua nos dias.</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="tnsair" data-v="sim" data-t="${ti}">Tirar</button><button type="button" class="btn" data-act="tnsair" data-v="nao" data-t="${ti}">Voltar</button></div>`
    : `<button type="button" class="btn link small di-gl-parar" data-act="tnsair" data-v="pedir" data-t="${ti}">Tirar da minha ficha</button>`}</div>`;
}

// ---------- calendário e botões das seções ----------
const TIPOS = [['musc', 'Musculação', '🏋️'], ...TIPOS_CORRIDA];
// Os tipos feitos (ou em andamento) no dia, para o calendário.
const tiposDe = (d) => TIPOS.filter(([k]) => (k === 'musc' ? d.treinos?.length : d.corridas?.some((x) => x.tp === k)));
// A seção de quem acabou de chegar: o treino que chegou, a corrida contando, a ficha ou o último tipo registrado.
function secaoInicial() {
  if (estado.diario.pedido?.situacao === 'enviado') return 'musc';
  return corrida.contando() || (fichaEm(dias(), hoje()) ? 'musc' : corrida.ultimo() || 'musc');
}
function cardTopo(F, temDesafio) {
  const d = dadosDe(ui.dia), C = d.corridas || [], T = feitos(), S = d.saida, P = estado.diario.pedido;
  const sub = (k) => {
    if (k === 'musc') return T.some(emAndamento) ? 'em andamento' : T.length ? '✓ feito' : P?.situacao === 'enviado' ? 'resposta chegou' : F ? 'abrir a ficha' : 'escolher treino';
    const m = C.filter((x) => x.tp === k).reduce((s, x) => s + x.m, 0);
    return S?.tp === k ? (S.ini ? 'em andamento' : 'em pausa') : m ? `✓ ${textoKm(m)}` : 'km e tempo';
  };
  const tem = tiposDe(d).map(([k]) => k);
  const botao = (k, n, ic, s, cls = '') => `<button type="button" class="tn-tipo${cls}" data-act="tnsec" data-v="${k}" aria-expanded="${blocos.secao() === k}"><span aria-hidden="true">${ic}</span><b>${n}</b>${s ? `<small>${s}</small>` : ''}</button>`;
  return `<div class="card di-cab"><div class="di-cab-l"><h2>${ui.dia === hoje() ? 'Hoje' : dLong(ui.dia)}</h2></div>
    ${ui.dia === hoje() ? `<p class="muted di-data">${dLong(ui.dia)}</p>` : ''}${faixaSemana(ui.dia, { marcas: (x) => tiposDe(dadosDe(x)).map(([, n, ic]) => `<span class="tn-mc" role="img" aria-label="${n}">${ic}</span>`).join(''), pre: 'tn' })}
    <div class="tn-tipos">${TIPOS.map(([k, n, ic]) => botao(k, n, ic, sub(k), tem.includes(k) ? ' feito' : '')).join('')}</div>
    <div class="tn-tipos tn-mais">${botao('progresso', 'Meu progresso', '📊', temDesafio ? '' : partesProgresso().map(([, n]) => n).join(', '))}${temDesafio ? botao('desafios', 'Desafios', '🏆', '') : ''}</div></div>`;
}

// ---------- meu progresso ----------
// O root escolhe se a Evolução e o Relatório aparecem para as pessoas (catalogo.ocultos); ele sempre vê.
const PARTES = [['medidas', 'Medidas'], ['evolucao', 'Evolução'], ['relatorio', 'Relatório']];
const oculta = (k) => !!estado.diario.catalogo?.ocultos?.includes(k);
const partesProgresso = () => PARTES.filter(([k]) => estado.diario.root || !oculta(k));
function cardProgresso() {
  const L = partesProgresso(), k = L.some(([x]) => x === blocos.parteAberta()) ? blocos.parteAberta() : 'medidas';
  const chave = !estado.diario.root || k === 'medidas' ? '' : `<div class="tn-ver"><label class="of-sw"><input type="checkbox" role="switch" data-act="tnver" data-v="${k}" ${oculta(k) ? '' : 'checked'}><span class="of-sw-t" aria-hidden="true"></span><b>${L.find(([x]) => x === k)[1]} visível para as pessoas</b></label>
    <p class="muted di-ac-nota">${oculta(k) ? 'Escondido: só você vê esta parte.' : 'Cada pessoa vê só a própria.'} Só o root vê esta chave.</p></div>`;
  return blocos.cartao('📊 Meu progresso', `${L.length > 1 ? `<div class="di-chips" role="group" aria-label="O que ver">${L.map(([x, n]) => `<button type="button" class="di-chip" data-act="tnparte" data-v="${x}" aria-pressed="${x === k}">${n}</button>`).join('')}</div>` : ''}
    ${{ medidas: corpo.corpo, evolucao: corpoEvolucao, relatorio: relatorio.corpo }[k]()}${chave}`, 'di-gl-card');
}

// ---------- cards ----------
// Os modelos como as pessoas veem: o root também não vê aqui os que escondeu.
const modelos = () => catalogoVisivel(estado.diario.catalogo);
function cardTreinos(F) {
  const lista = F.treinos.map((t, ti) => {
    const n = t.ex.filter((x) => feito(t.nome, x.n)).length, aberto = tr.aberto === t.nome;
    const ult = n ? null : ultimoTreino(dias(), ui.dia, t.nome);
    const R = registro(t.nome), tempo = emAndamento(R) ? ' · em andamento' : R?.min ? ` · ${textoDuracao(R.min)}` : '';
    const sub = n || tempo ? `<b class="sd-tr-n">✓ ${n} de ${t.ex.length}</b>${tempo}` : `${t.ex.length} ${t.ex.length === 1 ? 'exercício' : 'exercícios'}${ult ? ` · último em ${dDM(ult)}` : ''}`;
    return `<div class="sd-tr${aberto ? ' aberto' : ''}"><button type="button" class="sd-lin" data-act="sdtrabrir" data-v="${esc(t.nome)}" aria-expanded="${aberto}">
      <span class="sd-i" aria-hidden="true">🏋️</span><span class="sd-n">${esc(t.nome)}<small class="muted">${sub}</small></span><span class="sd-ed" aria-hidden="true">${aberto ? '▴' : '▾'}</span></button>${aberto ? listaExercicios(ti) : ''}</div>`;
  }).join('');
  // Feitos no dia que não estão mais na ficha.
  const fora = feitos().filter((x) => !F.treinos.some((t) => mesmoNome(t.nome, x.t)));
  return blocos.cartao(`🏋️ ${esc(F.nome || 'Minha ficha')}`, `${lista}${cardFora(fora)}
    <button type="button" class="btn link small di-mais" data-act="sdtred">✏️ Editar ou trocar a ficha</button>`);
}
const cardFora = (L) => (L.length ? `<p class="di-rot">Também feito neste dia <span class="muted">(fora da ficha atual)</span></p><ul class="sd-l">${L.map((x) => `<li><span class="sd-lin"><span class="sd-n">${esc(x.t)}<small class="muted">${x.ex.map((e) => esc(e.n) + (textoFeito(e) ? ` ${textoFeito(e)}` : '')).join(' · ')}</small></span></span>
    <button type="button" class="di-gl-x" data-act="sdtrfora" data-v="${esc(x.t)}" aria-label="Tirar ${esc(x.t)}">×</button></li>`).join('')}</ul>` : '');

// Treinos prontos do cadastro, por grupo (Básico, Intermediário…) e bloco; grupo de um bloco só mostra os treinos direto: usar o bloco inteiro ou só um treino, que é copiado para a ficha. Para quem já tem ficha,
// vem minimizado. Abrir o bloco mostra os treinos, e o treino, os exercícios.
const prontosAbertos = () => tr.prontos ?? !fichaEm(dias(), hoje());
function cardProntos() {
  const C = modelos();
  if (!C?.treinos.length) return '';
  const G = gruposProntos(C), soltos = G.length === 1 && !G[0].n, abre = prontosAbertos();
  const cab = `<button type="button" class="sd-lin tn-pr" data-act="tnprontos" aria-expanded="${abre}"><span class="sd-n"><b>📋 Modelos de treino</b><small class="muted">${soltos ? `${C.treinos.length} para escolher` : G.map((g) => esc(g.n || 'Outros')).join(' · ')}</small></span><span class="sd-ed" aria-hidden="true">${abre ? '▴' : '▾'}</span></button>`;
  if (!abre) return `<div class="card di-gl">${cab}</div>`;
  const dobra = (act, v, nome, sub, aberto, dentro) => `<div class="sd-tr${aberto ? ' aberto' : ''}"><button type="button" class="sd-lin" data-act="${act}" data-v="${esc(v)}" aria-expanded="${aberto}"><span class="sd-n">${esc(nome)}<small class="muted">${sub}</small></span><span class="sd-ed" aria-hidden="true">${aberto ? '▴' : '▾'}</span></button>${aberto ? `<div class="sd-tr-corpo">${dentro()}</div>` : ''}</div>`;
  const treinos = (n) => `${n} ${n === 1 ? 'treino' : 'treinos'}`, doBloco = (b) => usarBloco(C, b) + listaProntos(C, b.treinos);
  const grupos = soltos ? listaProntos(C, G[0].blocos[0].treinos) : G.map((g) => dobra('tngrupo', g.k, g.n || 'Outros', treinos(g.blocos.reduce((s, b) => s + b.treinos.length, 0)), tr.grupo === g.k,
    () => (g.blocos.length === 1 ? doBloco(g.blocos[0]) : g.blocos.map((b) => dobra('tnbloco', b.id, b.n, treinos(b.treinos.length), tr.bloco === b.id, () => doBloco(b))).join('')))).join('');
  return `<div class="card di-gl">${cab}<p class="muted di-ac-nota">${soltos ? 'Toque em <b>Usar</b> e o treino vai para a sua ficha.' : 'Abra um grupo e use o bloco inteiro ou só os treinos que quiser.'}</p>${grupos}</div>`;
}
// Levar o bloco inteiro; quem já tem ficha escolhe entre juntar e trocar.
function usarBloco(C, b) {
  const F = fichaEm(dias(), hoje()), n = b.treinos.length;
  if (n < 2 || n > MAX_TREINOS) return '';
  const tem = (t) => F?.treinos.some((x) => mesmoNome(x.nome, t.nome));
  const faltam = b.treinos.filter((t) => !tem(t)).length, outros = F ? F.treinos.length - (n - faltam) : 0;
  if (!faltam && !outros) return '<p class="sd-tr-fim">✓ Este bloco é a sua ficha</p>';
  if (!tr.levar) return `<button type="button" class="btn primary" data-act="tnlevar" data-v="${F ? 'pedir' : 'trocar'}">Usar os ${n} treinos</button>`;
  const total = F.treinos.length + faltam, cabe = total <= MAX_TREINOS;
  return `<p class="di-ac-nota">Você já tem uma ficha com ${F.treinos.length} ${F.treinos.length === 1 ? 'treino' : 'treinos'}. O que você já fez continua salvo nos dois casos.</p>
    ${faltam ? `<button type="button" class="btn primary" data-act="tnlevar" data-v="juntar" ${cabe ? '' : 'disabled'}>Juntar com a minha (fica com ${total})</button>${cabe ? '' : `<p class="muted di-ac-nota">Para juntar, cabem até ${MAX_TREINOS} treinos na ficha.</p>`}` : ''}
    <button type="button" class="btn" data-act="tnlevar" data-v="trocar">Trocar a minha (fica só com estes ${n})</button>
    <button type="button" class="btn link small" data-act="tnlevar" data-v="voltar">Voltar</button>`;
}
function listaProntos(C, L) {
  const F = fichaEm(dias(), hoje());
  return L.map((c) => {
    const t = treinoPronto(C, c), aberto = tr.pronto === c.id, meu = F?.treinos.find((x) => mesmoNome(x.nome, t.nome)), igual = meu && mesmoTreino(meu, t);
    const acao = igual ? '<p class="sd-tr-fim">✓ Está na sua ficha</p>'
      : meu && tr.troca ? `<p class="di-aviso">Trocar o <b>${esc(meu.nome)}</b> da sua ficha por este? As suas cargas continuam.</p><div class="di-gl-bts"><button type="button" class="btn primary" data-act="tnusar" data-v="${c.id}">Trocar</button><button type="button" class="btn" data-act="tntroca" data-v="nao">Voltar</button></div>`
        : meu ? '<p class="muted di-ac-nota">Sua ficha tem um treino com este nome, mas diferente.</p><button type="button" class="btn" data-act="tntroca" data-v="sim">Trocar o meu por este</button>'
          : `<button type="button" class="btn primary" data-act="tnusar" data-v="${c.id}">Usar este treino</button>`;
    return `<div class="sd-tr${aberto ? ' aberto' : ''}"><div class="tn-lin"><button type="button" class="sd-lin" data-act="tnpronto" data-v="${c.id}" aria-expanded="${aberto}"><span class="sd-n">${esc(t.nome)}<small class="muted">${t.ex.length} ${t.ex.length === 1 ? 'exercício' : 'exercícios'}${igual ? ' · <b class="sd-tr-n">✓ na sua ficha</b>' : meu ? ' · diferente do seu' : ''}</small></span><span class="sd-ed" aria-hidden="true">${aberto ? '▴' : '▾'}</span></button>${meu || aberto ? '' : `<button type="button" class="btn small" data-act="tnusar" data-v="${c.id}" aria-label="Usar ${esc(t.nome)}">Usar</button>`}</div>
      ${aberto ? `<div class="sd-tr-corpo">${t.obs ? `<p class="sd-tr-obs">${esc(t.obs).replace(/\n/g, '<br>')}</p>` : ''}<ul class="sd-l sd-tr-l">${t.ex.map((x) => `<li><div class="sd-tr-h"><span class="sd-n">${esc(x.n)}<small class="muted">${esc([planoDe(x), x.par ? 'combinado com o de cima' : ''].filter(Boolean).join(' · '))}</small></span>${botaoVideo(x)}</div></li>`).join('')}</ul>${acao}</div>` : ''}</div>`;
  }).join('');
}

function cardFicha(F) {
  const txt = ui.rasc[ui.dia]?.['tr-ficha'] ?? fichaTexto(F);
  return `<form id="f-tn-ficha" class="card di-gl di-gl-form"><h2>${F ? 'Editar a ficha' : 'Colar a ficha'}</h2>
    <p class="muted di-ac-nota">Um exercício por linha. <b>#</b> começa um treino, <b>&gt;</b> é uma orientação e <b>+</b> combina com o exercício de cima. Séries, descanso, carga e link do YouTube são opcionais.</p>
    <pre class="sd-tr-ex">${esc(EXEMPLO)}</pre>
    <label class="field di-txt">Ficha<textarea id="di-tr-ficha" data-diario="tr-ficha" rows="14" maxlength="${MAX_TEXTO_FICHA}" spellcheck="false">${esc(txt)}</textarea></label>
    ${tr.erros.length ? `<div class="di-aviso" role="alert">${tr.erros.slice(0, 5).map((e) => `<div>${esc(e)}</div>`).join('')}${tr.erros.length > 5 ? `<div>E mais ${tr.erros.length - 5}.</div>` : ''}</div>` : ''}
    <p class="muted di-ac-nota">Vale de hoje em diante. Os treinos já feitos não mudam, e a evolução continua nos exercícios com o mesmo nome.</p>
    <div class="di-gl-bts"><button class="btn primary">Salvar ficha</button><button type="button" class="btn" data-act="sdtrfechar">Cancelar</button></div>
    ${!F ? '' : tr.tirar ? `<p class="di-aviso">Tirar a ficha? Os treinos já feitos continuam nos dias.</p>
      <div class="di-gl-bts"><button type="button" class="btn danger" data-act="sdtrtirar" data-v="sim">Tirar a ficha</button><button type="button" class="btn" data-act="sdtrtirar" data-v="nao">Voltar</button></div>`
  : '<button type="button" class="btn link small di-gl-parar" data-act="sdtrtirar" data-v="pedir">Não uso mais ficha</button>'}</form>`;
}

function grafico(E) {
  const { un, pontos: P } = pontosGrafico(E), u = unidadeEvolucao(un), data = dataCurta(P);
  const nota = un === 'kg' ? 'Maior carga do dia, em kg' : E.un === 'kg' ? `Carga sempre em ${num(E.ultima)} kg, então o gráfico mostra a média de repetições por série` : 'Média de repetições por série';
  return `${graficoLinha(P, E.n, u)}
    <p class="muted di-ac-nota">${nota}. Recorde: ${num(Math.max(...P.map((p) => p.v)))} ${u}. Últimas: ${P.slice(-4).reverse().map((p) => `${data(p.data)} ${p.texto}`).join(' · ')}.</p>`;
}
const diasDeTreino = (n) => { const hj = hoje(), de = maisDias(hj, -n); return dias().filter((d) => d.data > de && d.data <= hj && d.dados.treinos?.some((x) => x.ex.length)).length; };
// As contas passam pelo histórico todo: só com esta parte aberta.
function corpoEvolucao() {
  const d30 = diasDeTreino(30), E = evolucaoCargas(dias(), hoje()), T = duracaoMedia(dias(), maisDias(hoje(), -29), hoje());
  const quadro = (r, n) => `<div class="di-gl-q"><small>${r}</small><b>${n}</b><span>${n === 1 ? 'dia de treino' : 'dias de treino'}</span></div>`;
  const lista = (tr.todos ? E : E.slice(0, 5)).map((e) => {
    const { dif } = mudancaEvolucao(e), aberto = tr.evo === e.n.toLowerCase();
    return `<li><button type="button" class="sd-lin" data-act="sdtrevo" data-v="${esc(e.n.toLowerCase())}" aria-expanded="${aberto}"><span class="sd-n">${esc(e.n)}<small class="muted">${e.pontos.length} ${e.pontos.length === 1 ? 'dia' : 'dias'} com ${e.un === 'kg' ? 'carga' : 'repetições'}</small></span>
      <span class="sd-v"><b>${num(e.ultima)} ${unidadeEvolucao(e.un)}</b><br><small class="${dif > 0 ? 'alvo' : 'muted'}">${textoMudanca(e) || (e.pontos.length > 1 ? 'igual ao início' : 'primeiro registro')}</small></span><span class="sd-ed" aria-hidden="true">${aberto ? '▴' : '▾'}</span></button>${aberto ? `<div class="sd-tr-g">${grafico(e)}</div>` : ''}</li>`;
  }).join('');
  return `<div class="di-gl-qs dois">${quadro('7 dias', diasDeTreino(7))}${quadro('30 dias', d30)}</div>${T.n ? `<p class="muted di-ac-nota">Duração média em 30 dias: <b>${textoDuracao(T.media)}</b> (${T.n} ${T.n === 1 ? 'treino' : 'treinos'} com o tempo).</p>` : ''}
    ${E.length ? `<p class="muted di-ac-nota">Cada exercício comparado com o seu primeiro registro. Com a mesma carga, contam as repetições.</p><ul class="sd-l sd-tr-evo">${lista}</ul>${E.length > 5 ? `<button type="button" class="btn small di-mais" data-act="sdtrmais">${tr.todos ? 'Ver menos' : `Ver todos (${E.length})`}</button>` : ''}` : '<p class="muted di-ac-vazio">Anote a carga ou as repetições e a evolução aparece aqui.</p>'}`;
}

function irPara(data) { fechar(); ui.dia = data > hoje() ? hoje() : data; }
export function limpar() { irPara(hoje()); blocos.recomecar(); relatorio.soltar(); cad = false; adm?.limpar(); }
// Notificação de pedido tocada: o root cai na parte Pedidos do cadastro.
export function abrirPedidos() { abrirCadastro('pedidos'); }
// A de resposta: quem pediu vê o treino que chegou já aberto.
export const abrirResposta = () => { pedido.abrir(); blocos.abrir('musc'); };

// Cadastro de treinos (só o root): cad = aberto; adm = o módulo, baixado na primeira vez.
let cad = false, adm = null;
function abrirCadastro(sec) {
  cad = true;
  if (!adm) {
    import('./treinosAdmin.js').then((m) => { adm = m; if (sec) m.abrirParte(sec); Object.assign(cliques, m.cliques); Object.assign(mudancas, m.mudancas); avisar(); })
      .catch(() => { cad = false; toast('Sem conexão para abrir isto agora.'); avisar(); });
  } else if (sec) adm.abrirParte(sec);
  avisar();
}
const nNovos = (D) => (D.pedidos || []).filter((x) => x.situacao === 'novo').length + (D.disputas || []).filter((x) => x.situacao === 'aguardando').length;
const partesRoot = (D) => (D.root ? `<div class="subabas" role="tablist" aria-label="Treinos">${[['', 'Meus treinos'], ['1', 'Cadastro de treinos']].map(([v, t]) => `<button type="button" class="subaba" role="tab" data-act="tncad" data-v="${v}" aria-selected="${cad === !!v}">${t}${v && nNovos(D) ? ` <span class="count" aria-label="esperando você">${nNovos(D)}</span>` : ''}</button>`).join('')}</div>` : '');

// Outra conta no mesmo aparelho: nada da anterior pode aparecer.
let dono = null;
export function render() {
  if (dono !== estado.me?.id) { limpar(); pedido.limpar(); disputa.limpar(); ui.rasc = {}; tr.evo = null; dono = estado.me?.id; }
  const D = estado.diario;
  if (D === null) { carregarDiario(); return '<div class="loading">Carregando…</div>'; }
  if (D.erro) return `<section class="panel"><div class="card"><p class="erro">${esc(D.erro)}</p><button class="btn" data-act="tnrecarregar">Tentar de novo</button></div></section>`;
  if (D.privado) return quadroPrivado(estado.me?.nome);
  if (ui.dia > hoje()) limpar();
  if (cad && D.root) return `<section class="panel di-tela">${partesRoot(D)}${adm ? adm.corpo() : '<div class="loading">Carregando…</div>'}</section>`;
  if (correndo() || corrida.contando()) ligarRelogio();
  return `<section class="panel di-tela">${partesRoot(D)}${conteudo()}
    <p class="di-priv"><span aria-hidden="true">🔒</span> <span><b>Só você vê.</b> Ninguém da Casa lê o que você registra aqui, nem a administração. As exceções são o pedido de treino, se você enviar um, e o seu número e as suas fotos nas competições, se você entrar.</span></p>${blocoPublicar()}</section>`;
}
function conteudo() {
  const F = ficha();
  if (tr.ed) return cardFicha(fichaEm(dias(), hoje()));
  const vazio = () => blocos.cartao('🏋️ Musculação', `<p class="muted di-ac-vazio">${modelos()?.treinos.length ? 'Escolha um treino pronto aqui embaixo ou cole a sua ficha.' : 'Cole a ficha do seu treino uma vez.'} Depois é só abrir o treino do dia, conferir a carga e tocar em Feito.</p>
    <button type="button" class="btn primary di-mais" data-act="sdtred">Colar minha ficha</button>${cardFora(feitos())}`);
  blocos.comecar(secaoInicial);
  const desafios = disputa.card(), sec = blocos.secao();
  const dentro = {
    musc: () => `${F ? cardTreinos(F) : vazio()}${cardProntos()}`,
    corrida: corrida.card, caminhada: corrida.card, progresso: cardProgresso, desafios: () => desafios,
  }[sec];
  // Pedir um treino: logo abaixo do topo, na Musculação ou com tudo fechado (as outras seções mostram só o que é delas).
  return `${avisoCorrendo()}${corrida.aviso()}${cardTopo(F, !!desafios)}${!sec || sec === 'musc' ? pedido.card() : ''}${dentro ? dentro() : ''}
    <p class="muted di-ac-nota sd-pe">Siga o treino do seu profissional de educação física. O app só registra.</p>`;
}

// Só o root: Visível para todos (o servidor confere).
function blocoPublicar() {
  const D = estado.diario;
  if (!D?.root) return '';
  return `<div class="card adm ervas-pub"><label class="of-sw"><input type="checkbox" role="switch" data-act="sdtrpub" ${D.treinos ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível para todos</b></label>
    <p class="muted" style="margin:0;font-size:.85rem">${D.treinos ? 'Quem vê o Diário vê os Treinos (cada um, só os próprios).' : 'Desligado: só o root e as pessoas abaixo veem esta sub-aba.'}</p>${D.treinos ? '' : blocoTestadores(D)}</div>`;
}
// Quem vê os Treinos com o interruptor desligado.
function blocoTestadores(D) {
  if (estado.alunos === null) { estado.alunos = undefined; carregarAlunos(); }
  // O consulente e o ex-aluno também são alunos no cadastro (chave 'a:'), só vêm em listas separadas.
  const T = D.testadores || [], A = estado.alunos, alunos = A?.alunos || [], consulentes = A?.cadastros?.consulentes || [], ex = (A?.exAlunos || []).filter((a) => !a.bloqueado);
  const nome = (k) => (k[0] === 'p' ? estado.pessoas : [...alunos, ...consulentes, ...(A?.exAlunos || [])]).find((x) => x.id === k.slice(2))?.nome || (k[0] === 'a' && !estado.alunos ? 'Carregando…' : '(pessoa removida)');
  const grupo = (rot, pre, L) => { const X = L.filter((x) => !T.includes(pre + x.id)); return X.length ? `<optgroup label="${rot}">${X.map((x) => `<option value="${pre}${esc(x.id)}">${esc(x.nome)}</option>`).join('')}</optgroup>` : ''; };
  return `<p class="di-rot">Quem pode testar</p>
    ${T.length ? `<div class="rf-chips">${T.map((k) => `<span class="rf-chip">${esc(nome(k))}<button type="button" class="rf-chip-x" data-act="tntesttira" data-v="${esc(k)}" aria-label="Tirar ${esc(nome(k))}">−</button></span>`).join('')}</div>` : '<p class="muted" style="margin:0">Ninguém além de você por enquanto.</p>'}
    <div class="rf-add"><select id="tn-test" aria-label="Pessoa para testar"><option value="">Escolher pessoa…</option>${grupo('Corrente', 'p:', pessoasOrd())}${grupo('Alunos', 'a:', alunos)}${grupo('Consulentes', 'a:', consulentes)}${grupo('Ex-alunos', 'a:', ex)}</select>
      <button type="button" class="btn small primary pp-ico" data-act="tntestpoe" aria-label="Deixar testar">＋</button></div>
    ${D.publicada ? '' : '<p class="di-aviso">O Diário está desligado para todos: enquanto isso, quem você escolher não consegue abrir os Treinos.</p>'}`;
}

// ---------- gravar ----------
const semEx = (L, t, n) => (L || []).map((x) => (mesmoNome(x.t, t) ? { ...x, ex: x.ex.filter((e) => !mesmoNome(e.n, n)) } : x));
// Tira os treinos vazios. O treino que marcou a atividade física do dia desmarca ao sair (se não sobrou nenhum, nem corrida).
function ajustar(d, L) {
  const auto = atividadeAuto(d);
  d.treinos = L.filter((x) => x.ex.length || emAndamento(x));
  if (!d.treinos.length) delete d.treinos;
  passarAuto(d, auto);
}
function marcar(ti, eis) {
  const t = ficha().treinos[ti];
  const lidos = eis.map((ei) => daTela(ti, ei)), novos = lidos.map((x) => x?.e);
  const ruim = lidos.indexOf(null);
  if (ruim >= 0) { toast(`Confira o peso e as repetições de ${t.ex[eis[ruim]].n} (só números).`); return; }
  if (!registro(t.nome) && feitos().length >= MAX_TREINOS_DIA) { toast(`Máximo de ${MAX_TREINOS_DIA} treinos por dia.`); return; }
  eis.forEach((ei, i) => {
    const k = `${ti}-${ei}`;
    if (campos(ti, ei) > 1 && lidos[i].linhas > 1) tr.serie[k] = lidos[i].linhas; else delete tr.serie[k];
    tirarRasc(`tr-${k}-`);
    delete tr.uni[k];
  });
  const ordem = (n) => { const i = t.ex.findIndex((x) => mesmoNome(x.n, n)); return i < 0 ? t.ex.length : i; };
  gravar(ui.dia, (d) => {
    const L = d.treinos || [];
    let R = L.find((x) => mesmoNome(x.t, t.nome));
    if (!R) {
      R = { t: t.nome, ...(ui.dia === hoje() ? { h: agora() } : {}), ex: [] };
      L.push(R);
    }
    if (!d.habitos?.atividade && !temExercicio(d)) { d.habitos = { ...(d.habitos || {}), atividade: true }; R.auto = true; }
    R.ex = [...R.ex.filter((e) => !novos.some((x) => mesmoNome(x.n, e.n))), ...novos].sort((a, b) => ordem(a.n) - ordem(b.n));
    d.treinos = L;
  });
}
// Um envio de cada vez (dois toques em Salvar).
let enviando = false;
export async function enviar(form) {
  if (!form.id.startsWith('f-tn-')) { await adm?.enviar(form); return; }
  if (enviando) return;
  enviando = true;
  try { await (form.id === 'f-tn-pedido' ? pedido.enviar() : form.id === 'f-tn-desafio' ? disputa.enviar() : form.id === 'f-tn-corpo' ? corpo.salvar() : form.id === 'f-tn-corrida' ? corrida.salvar() : salvarFicha()); } finally { enviando = false; }
}
async function salvarFicha() {
  const { ficha: F, erros } = lerFicha(document.getElementById('di-tr-ficha')?.value);
  tr.erros = erros;
  if (!F) { avisar(); toast('Confira as linhas indicadas.'); return; }
  document.activeElement?.blur();
  if (await gravar(hoje(), (d) => { d.fichaTreino = F; })) { fechar(); blocos.abrir('musc'); toast('Ficha salva.'); avisar(); }
}

const alvo = (el) => [Number(el.dataset.t), Number(el.dataset.e)];
export function digitando(t) { if (cad) { adm?.digitando(t); return; } if (t.dataset.diario.startsWith('tr-pd-')) { pedido.digitando(t); return; } if (t.dataset.diario.startsWith('tr-ds-')) { disputa.digitando(t); return; } (ui.rasc[ui.dia] ||= {})[t.dataset.diario] = t.value; if (t.dataset.diario.startsWith('tr-cr-')) corrida.digitando(); }
export const cliques = {
  ...relatorio.cliques,
  ...corpo.cliques,
  ...blocos.cliques,
  ...corrida.cliques,
  ...pedido.cliques,
  ...disputa.cliques,
  tncad(el) { if (el.dataset.v) abrirCadastro(); else { cad = false; adm?.limpar(); avisar(); } },
  tnsec(el) {
    const { v } = el.dataset, fecha = blocos.secao() === v;
    blocos.abrir(fecha ? '' : v);
    if (!fecha && (v === 'corrida' || v === 'caminhada')) corrida.escolher(v);
    const F = fecha || v !== 'musc' ? null : ficha();
    if (F?.treinos.length === 1) tr.aberto = F.treinos[0].nome;
    avisar();
  },
  tnrecarregar() { estado.diario = null; avisar(); },
  tndia(el) { irPara(el.dataset.d); avisar(); },
  tnsemana(el) { irPara(maisDias(ui.dia, Number(el.dataset.v))); avisar(); },
  sdtrexp(el) { const k = alvo(el).join('-'); if (!tr.exp.delete(k)) tr.exp.add(k); avisar(); },
  sdtrabrir(el) { tr.dur = false; tr.exp.clear(); tirarRasc('tr-min'); tr.aberto = tr.aberto === el.dataset.v ? null : el.dataset.v; avisar(); },
  sdtrfeito(el) {
    const [ti, ei] = alvo(el), t = ficha().treinos[ti], n = t.ex[ei].n;
    tr.exp.delete(`${ti}-${ei}`);
    if (!feito(t.nome, n)) { marcar(ti, [ei]); return; }
    tirarRasc(`tr-${ti}-${ei}-`);
    gravar(ui.dia, (d) => ajustar(d, semEx(d.treinos, t.nome, n)));
  },
  sdtrtodos(el) { const ti = Number(el.dataset.t), t = ficha().treinos[ti]; marcar(ti, t.ex.map((_, i) => i).filter((i) => !feito(t.nome, t.ex[i].n))); },
  sdtruni(el) {
    const [ti, ei] = alvo(el), t = ficha().treinos[ti];
    tr.uni[`${ti}-${ei}`] = unidade(ti, ei) === 'kg' ? 'lb' : 'kg';
    if (feito(t.nome, t.ex[ei].n)) marcar(ti, [ei]); else avisar();
  },
  // Separar as séries (cada uma com peso e repetições), pôr ou tirar uma, ou voltar a uma linha só.
  sdtrserie(el) {
    const [ti, ei] = alvo(el), k = `${ti}-${ei}`, x = ficha().treinos[ti].ex[ei], n = campos(ti, ei), R = (ui.rasc[ui.dia] ||= {});
    const { v } = el.dataset;
    const novo = v === 'separar' ? Math.max(2, x.s || 1) : v === 'mais' ? Math.min(n + 1, MAX_SERIES) : v === 'menos' ? n - 1 : 1;
    // A série nova começa com o peso da anterior; as repetições, em branco.
    const peso = valor(ti, ei, n - 1);
    for (let s = n; s < novo; s++) { if (v === 'mais' || R[`tr-${k}-${n - 1}`] !== undefined) R[`tr-${k}-${s}`] = peso; if (v === 'mais') R[`tr-${k}-r${s}`] = ''; }
    for (let s = novo; s < n; s++) { delete R[`tr-${k}-${s}`]; delete R[`tr-${k}-r${s}`]; }
    tr.serie[k] = novo;
    avisar();
    if (feito(ficha().treinos[ti].nome, x.n)) marcar(ti, [ei]);
  },
  sdtrfora(el) { gravar(ui.dia, (d) => ajustar(d, (d.treinos || []).filter((x) => x.t !== el.dataset.v))); },
  sdtred() { tr.ed = true; tr.erros = []; avisar(); },
  tnini(el) {
    const C = correndo(), t = el.dataset.v;
    if (C) { toast(`${C.x.t} está em andamento: finalize primeiro.`); return; }
    if (!registro(t) && feitos().length >= MAX_TREINOS_DIA) { toast(`Máximo de ${MAX_TREINOS_DIA} treinos por dia.`); return; }
    const ini = `${agora()}:${String(new Date().getSeconds()).padStart(2, '0')}`;
    gravar(ui.dia, (d) => {
      const L = d.treinos || [], R = L.find((x) => mesmoNome(x.t, t));
      if (R) Object.assign(R, { ini, h: agora() }); else L.push({ t, h: agora(), ini, ex: [] });
      d.treinos = L;
    });
  },
  tnfim(el) {
    const R = registro(el.dataset.v);
    if (!emAndamento(R)) return;
    if (!R.ex.length) { toast('Marque pelo menos um exercício ou toque em Cancelar.'); return; }
    const min = Math.max(1, Math.round(segundos(ui.dia, R) / 60));
    if (min > DUR_LONGA) { tr.dur = true; avisar(); toast('Esqueceu de finalizar? Escreva quanto tempo durou.'); document.getElementById('di-tr-min')?.focus(); return; }
    gravar(ui.dia, (d) => { d.treinos.find((x) => mesmoNome(x.t, el.dataset.v)).min = min; }).then((ok) => { if (ok) toast(`Treino finalizado: ${textoDuracao(min)}.`); });
  },
  tncancelar(el) { gravar(ui.dia, (d) => ajustar(d, (d.treinos || []).filter((x) => !mesmoNome(x.t, el.dataset.v)))); },
  tndur() { tr.dur = !tr.dur; tirarRasc('tr-min'); avisar(); },
  tndursalvar(el) {
    const min = Number(document.getElementById('di-tr-min')?.value);
    if (!(Number.isInteger(min) && min >= 1 && min <= MAX_DURACAO)) { toast(`Duração em minutos, de 1 a ${MAX_DURACAO}.`); return; }
    if (!registro(el.dataset.v)?.ex.length) { toast('Marque pelo menos um exercício primeiro.'); return; }
    tr.dur = false; tirarRasc('tr-min');
    gravar(ui.dia, (d) => { d.treinos.find((x) => mesmoNome(x.t, el.dataset.v)).min = min; });
  },
  tncorre() { const C = correndo(); if (!C) return; irPara(C.data); blocos.abrir('musc'); tr.aberto = ficha()?.treinos.find((t) => mesmoNome(t.nome, C.x.t))?.nome || null; avisar(); },
  async tntestpoe() {
    const k = document.getElementById('tn-test')?.value;
    if (!k) { toast('Escolha a pessoa.'); return; }
    if (await testadorTreinos(k, true)) toast('Pessoa liberada para testar os Treinos.');
  },
  async tntesttira(el) { if (await testadorTreinos(el.dataset.v, false)) toast('Pessoa tirada do teste.'); },
  tnvideo(el) { abrirVideo(el.dataset.v, el.dataset.n); },
  tnprontos() { tr.prontos = !prontosAbertos(); tr.grupo = tr.bloco = tr.pronto = null; tr.troca = tr.levar = false; avisar(); },
  tngrupo(el) {
    const g = tr.grupo === el.dataset.v ? null : gruposProntos(modelos()).find((x) => x.k === el.dataset.v);
    tr.grupo = g?.k ?? null; tr.bloco = g?.blocos.length === 1 ? g.blocos[0].id : null; tr.pronto = null; tr.troca = tr.levar = false; avisar();
  },
  tnbloco(el) { tr.bloco = tr.bloco === el.dataset.v ? null : el.dataset.v; tr.pronto = null; tr.troca = tr.levar = false; avisar(); },
  tnpronto(el) { tr.pronto = tr.pronto === el.dataset.v ? null : el.dataset.v; tr.troca = false; avisar(); },
  tntroca(el) { tr.troca = el.dataset.v === 'sim'; avisar(); },
  async tnlevar(el) {
    const { v } = el.dataset, C = modelos(), F = fichaEm(dias(), hoje()), b = prontosPorBloco(C).find((x) => x.id === tr.bloco);
    if (v === 'pedir' || v === 'voltar') { tr.levar = v === 'pedir'; avisar(); return; }
    if (!b || enviando) return;
    const N = comBloco(F, C, b, v === 'trocar');
    if (N.treinos.length > MAX_TREINOS) { toast(`Máximo de ${MAX_TREINOS} treinos na ficha.`); return; }
    enviando = true;
    try {
      if (!(await gravar(hoje(), (d) => { d.fichaTreino = N; }))) return;
      fechar(); blocos.abrir('musc'); toast('Pronto! Os treinos estão na sua ficha.'); avisar();
      document.querySelector('.di-tela')?.scrollIntoView({ block: 'start' });
    } finally { enviando = false; }
  },
  async tnusar(el) {
    const C = estado.diario.catalogo, c = C.treinos.find((x) => x.id === el.dataset.v), F = fichaEm(dias(), hoje());
    if (!c || enviando) return;
    const N = comTreino(F, treinoPronto(C, c));
    if (N.treinos.length > MAX_TREINOS) { toast(`Máximo de ${MAX_TREINOS} treinos na ficha.`); return; }
    enviando = true;
    try { if (await gravar(hoje(), (d) => { d.fichaTreino = N; })) { const { bloco } = tr; fechar(); Object.assign(tr, { prontos: true, bloco }); toast(`${c.nome} está na sua ficha.`); avisar(); } } finally { enviando = false; }
  },
  tnsair(el) {
    const t = ficha().treinos[Number(el.dataset.t)];
    if (el.dataset.v !== 'sim') { tr.sair = el.dataset.v === 'pedir' ? t.nome : null; avisar(); return; }
    const F = fichaEm(dias(), hoje());
    gravar(hoje(), (d) => { d.fichaTreino = { ...F, treinos: (F?.treinos || []).filter((x) => !mesmoNome(x.nome, t.nome)) }; }).then((ok) => { if (ok) { fechar(); toast('Treino tirado da ficha.'); avisar(); } });
  },
  sdtrfechar() { fechar(); avisar(); },
  sdtrtirar(el) {
    if (el.dataset.v === 'sim') { gravar(hoje(), (d) => { d.fichaTreino = { treinos: [] }; }).then((ok) => { if (ok) { fechar(); toast('Ficha tirada.'); avisar(); } }); return; }
    tr.tirar = el.dataset.v === 'pedir';
    avisar();
  },
  sdtrevo(el) { tr.evo = tr.evo === el.dataset.v ? null : el.dataset.v; avisar(); },
  sdtrmais() { tr.todos = !tr.todos; avisar(); },
};
// Exercício já feito: mudar a carga grava ao sair do campo. Espera um instante: redesenhar na hora perderia o toque no botão seguinte.
export const mudancas = {
  ...disputa.mudancas,
  // Se não gravar, nada muda no desenho e a chave continua na tela: volta à mão.
  async tnver(el) {
    const { v } = el.dataset, sim = el.checked;
    if (enviando) { el.checked = !sim; return; }
    enviando = true;
    try {
      const C = { ...CATALOGO_VAZIO, ...estado.diario.catalogo };
      if (await salvarCatalogoTreinos({ ...C, ocultos: [...(C.ocultos || []).filter((x) => x !== v), ...(sim ? [] : [v])] })) toast(sim ? 'Visível para as pessoas.' : 'Escondido das pessoas.');
      else if (el.isConnected) el.checked = !sim;
    } finally { enviando = false; }
  },
  async sdtrpub(el) { if (await publicarTreinos(el.checked)) toast(el.checked ? 'Treinos visíveis para todos.' : 'Treinos: só o root e quem testa veem.'); else el.checked = !el.checked; },
  sdtrcarga(el) {
    const [ti, ei] = alvo(el), dia = ui.dia;
    setTimeout(() => {
      const t = ui.dia === dia ? ficha()?.treinos[ti] : null;
      if (t?.ex[ei] && feito(t.nome, t.ex[ei].n) && ui.rasc[dia]?.[el.dataset.diario] !== undefined) marcar(ti, [ei]);
    }, 250);
  },
};
