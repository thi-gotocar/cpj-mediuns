// Cadastro de treinos (dentro da sub-aba Treinos do Diário; só o root): os exercícios, com o vídeo do YouTube, e os treinos prontos que
// cada pessoa escolhe. Quem abre e repassa os toques é o treinos.js. As regras ficam em shared/treino.js; o cadastro vem com o diário
// (estado.diario.catalogo) e é gravado inteiro.

import { estado, avisar, salvarCatalogoTreinos } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { idDoYoutube } from '/shared/videos.js';
import { MAX_SERIES, MAX_REPS, MAX_NOME_TREINO, MAX_OBS_TREINO, MAX_EXERCICIOS, MAX_CATALOGO, MAX_PRONTOS, MAX_BLOCOS, CATALOGO_VAZIO, blocosDe, prontosPorBloco, mesmoNome, linkVideo, videoSugerido, catalogoTreinos, fichaEm, fichaNoCatalogo, lerFicha, MAX_TEXTO_FICHA } from '/shared/treino.js';
import { EXERCICIOS_BASICOS } from '/shared/exerciciosBasicos.js';
import { TREINOS_MINIBAND } from '/shared/treinosMiniband.js';
import { TREINOS_CALISTENIA } from '/shared/treinosCalistenia.js';
import { TREINOS_BASICO2, TREINOS_INTERMEDIARIO2 } from '/shared/treinosNivel2.js';
import { TREINOS_AVANCADO2 } from '/shared/treinosAvancado2.js';
import { TREINOS_NIVEIS } from '/shared/treinosNiveis.js';
import * as pedidos from './treinosPedidosAdm.js';
import * as disputas from './treinosDisputasAdm.js';

// sec: parte aberta; ex: exercício em edição ({ id, n, v, s, r, i } como digitado); tr: treino em edição ({ id, nome, obs, ex });
// col: ficha sendo colada ({ b: bloco, txt, erros }); bl: bloco em edição ({ id, n, ts: ids dos treinos }); tirar: pedindo a confirmação de excluir; busca: filtro dos exercícios; ab: bloco aberto na lista dos prontos (null: nenhum).
const ad = { sec: 'treinos', ex: null, tr: null, bl: null, col: null, tirar: false, busca: '', ab: null };
const cat = () => estado.diario?.catalogo || CATALOGO_VAZIO;
// Conjuntos de treinos que vêm com o app; o nome da ficha é o do bloco.
const CONJUNTOS = [TREINOS_BASICO2, TREINOS_INTERMEDIARIO2, TREINOS_AVANCADO2, ...TREINOS_NIVEIS, TREINOS_MINIBAND, TREINOS_CALISTENIA].map((x) => lerFicha(x).ficha);
const faltaDe = (F) => F.treinos.filter((t) => !cat().treinos.some((x) => mesmoNome(x.nome, t.nome))).length;
const basicosQueFaltam = () => EXERCICIOS_BASICOS.filter((x) => !cat().exercicios.some((y) => mesmoNome(y.n, x.n)));
const minhaFicha = () => fichaEm(estado.diario?.dias, hoje());
const novoId = () => Math.random().toString(36).slice(2, 12) || 'x1';
const porNome = (L) => [...L].sort((a, b) => a.n.localeCompare(b.n, 'pt-BR'));
const nExercicios = (n) => `${n} ${n === 1 ? 'exercício' : 'exercícios'}`;
const nTreinos = (n) => `${n} ${n === 1 ? 'treino' : 'treinos'}`;
const planoTexto = (x) => [x.s ? `${x.s} × ${x.r || '1'}` : x.r, x.i ? `descanso ${x.i} s` : ''].filter(Boolean).join(' · ');
export function abrirParte(sec) { ad.sec = sec; }
export function limpar() { pedidos.limpar(); disputas.limpar(); Object.assign(ad, { ex: null, tr: null, bl: null, col: null, tirar: false, busca: '' }); }

// Séries, repetições e descanso; pre: o prefixo do campo ('' no exercício, '<posição>|' no treino).
const camposPlano = (x, pre) => `<div class="ta-pl">${[['s', 'Séries', 2, 'numeric', '3'], ['r', 'Repetições', MAX_REPS, 'text', '12'], ['i', 'Descanso (s)', 4, 'numeric', '40']]
  .map(([k, rot, max, modo, ex]) => `<label class="field">${rot}<input type="text" id="ta-${pre.replace('|', '-')}${k}" data-diario="${pre}${k}" inputmode="${modo}" maxlength="${max}" value="${esc(x[k] ?? '')}" placeholder="${ex}" autocomplete="off"></label>`).join('')}</div>`;
const excluir = (oque, aviso) => (ad.tirar ? `<p class="di-aviso">${aviso}</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="taexcluir" data-v="sim">Excluir</button><button type="button" class="btn" data-act="taexcluir" data-v="nao">Voltar</button></div>`
  : `<button type="button" class="btn link small di-gl-parar" data-act="taexcluir" data-v="pedir">Excluir ${oque}</button>`);

// ---------- exercícios ----------
function formExercicio() {
  const x = ad.ex;
  return `<form id="f-ta-ex" class="card di-gl di-gl-form"><h2>${x.id ? 'Editar exercício' : 'Novo exercício'}</h2>
    <label class="field">Nome<input type="text" id="ta-n" data-diario="n" maxlength="${MAX_NOME_TREINO}" value="${esc(x.n)}" placeholder="Ex.: Supino reto com barra" autocomplete="off"></label>
    <label class="field"><span>Vídeo no YouTube <span class="muted">(opcional)</span></span><input type="text" id="ta-v" data-diario="v" inputmode="url" value="${esc(x.v)}" placeholder="https://youtu.be/…" autocomplete="off"></label>
    ${x.id && !x.v && videoSugerido(x.n) ? `<p class="muted di-ac-nota">Sem o seu link, aparece o <a href="${videoSugerido(x.n)}" target="_blank" rel="noopener">vídeo da casa</a>. Para trocar, cole um link aqui.</p>` : ''}
    ${camposPlano(x, '')}
    <p class="muted di-ac-nota">Séries, repetições e descanso são só o ponto de partida: dá para mudar em cada treino.</p>
    <div class="di-gl-bts"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="tafechar">Cancelar</button></div>
    ${x.id ? excluir('exercício', 'Excluir este exercício do cadastro? Quem já tem ele na ficha continua com ele.') : ''}</form>`;
}
const filtrados = () => { const b = ad.busca.trim().toLowerCase(); return porNome(cat().exercicios).filter((x) => x.n.toLowerCase().includes(b)); };
function telaExercicios() {
  if (ad.ex) return formExercicio();
  const E = cat().exercicios, L = filtrados(), B = basicosQueFaltam();
  return `<div class="card di-gl"><div class="grp-h"><h2>Exercícios</h2>${E.length ? `<span class="count">${E.length}</span>` : ''}</div>
    <button type="button" class="btn primary di-mais" data-act="taexabrir" data-v="">＋ Novo exercício</button>
    ${B.length ? `<button type="button" class="btn small di-mais" data-act="tabasicos">＋ Básicos de academia</button><details class="di-ac-nota"><summary>Põe ${nExercicios(B.length)}, já com vídeo. Ver quais</summary><p class="muted">${B.map((x) => esc(x.n)).join(' · ')}</p></details>` : ''}
    ${E.length > 8 ? `<label class="field">Buscar<input type="text" id="ta-busca" data-diario="busca" value="${esc(ad.busca)}" autocomplete="off"></label>` : ''}
    ${L.length ? `<ul class="sd-l">${L.map((x) => `<li><button type="button" class="sd-lin" data-act="taexabrir" data-v="${x.id}"><span class="sd-n">${esc(x.n)}<small class="muted">${[planoTexto(x), x.v ? '▶ com vídeo' : videoSugerido(x.n) ? '▶ vídeo sugerido' : 'sem vídeo'].filter(Boolean).map(esc).join(' · ')}</small></span><span class="sd-ed">Editar</span></button></li>`).join('')}</ul>`
    : `<p class="muted di-ac-vazio">${E.length ? 'Nenhum exercício com esse nome.' : 'Nenhum exercício cadastrado.'}</p>`}</div>`;
}

// ---------- treinos prontos ----------
function formTreino() {
  const t = ad.tr, C = cat(), nomeDe = (id) => C.exercicios.find((x) => x.id === id)?.n || '';
  const livres = porNome(C.exercicios).filter((x) => !t.ex.some((y) => y.e === x.id));
  const linha = (x, i) => `<li><span class="sd-n">${i + 1}. ${esc(nomeDe(x.e))}</span>${camposPlano(x, `${i}|`)}
    <div class="ta-bts">${i ? `<button type="button" class="di-chip" data-act="tapar" data-i="${i}" aria-pressed="${!!x.par}">Combinado com o de cima</button>` : ''}
      <span class="ta-ord"><button type="button" class="btn small" data-act="tamover" data-i="${i}" data-v="-1" ${i ? '' : 'disabled'} aria-label="Subir">↑</button><button type="button" class="btn small" data-act="tamover" data-i="${i}" data-v="1" ${i < t.ex.length - 1 ? '' : 'disabled'} aria-label="Descer">↓</button><button type="button" class="btn small" data-act="tatirarex" data-i="${i}" aria-label="Tirar ${esc(nomeDe(x.e))}">×</button></span></div></li>`;
  return `<form id="f-ta-tr" class="card di-gl di-gl-form"><h2>${t.id ? 'Editar treino' : 'Novo treino'}</h2>
    <label class="field">Nome<input type="text" id="ta-nome" data-diario="nome" maxlength="${MAX_NOME_TREINO}" value="${esc(t.nome)}" placeholder="Ex.: Peito e tríceps" autocomplete="off"></label>
    <label class="field">Bloco<select id="ta-bloco" data-act="tabloco"><option value="">Sem bloco</option>${blocosDe(C).map((b) => `<option value="${b.id}" ${t.b === b.id ? 'selected' : ''}>${esc(b.n)}</option>`).join('')}</select></label>
    <label class="field di-txt"><span>Orientações <span class="muted">(opcional)</span></span><textarea id="ta-obs" data-diario="obs" rows="2" maxlength="${MAX_OBS_TREINO}" placeholder="Ex.: esteira por 15 min no final">${esc(t.obs)}</textarea></label>
    ${t.ex.length ? `<ul class="sd-l sd-tr-l ta-l">${t.ex.map(linha).join('')}</ul>` : ''}
    ${livres.length && t.ex.length < MAX_EXERCICIOS ? `<label class="field">Incluir exercício<select id="ta-inc" data-act="taincluir"><option value="">Escolha…</option>${livres.map((x) => `<option value="${x.id}">${esc(x.n)}</option>`).join('')}</select></label>` : ''}
    ${C.exercicios.length ? '' : '<p class="muted di-ac-vazio">Cadastre os exercícios primeiro, na parte Exercícios.</p>'}
    <div class="di-gl-bts"><button class="btn primary">Salvar treino</button><button type="button" class="btn" data-act="tafechar">Cancelar</button></div>
    ${t.id ? excluir('treino', 'Excluir este treino pronto? Quem já escolheu continua com ele na ficha.') : ''}</form>`;
}
// Vários treinos de uma vez, em texto (o mesmo formato da ficha da pessoa).
function formColar() {
  const { b, txt, erros } = ad.col;
  return `<form id="f-ta-col" class="card di-gl di-gl-form"><h2>Colar uma ficha</h2>
    <label class="field">Bloco<select id="ta-colb" data-act="tacolb"><option value="">Sem bloco</option>${blocosDe(cat()).map((x) => `<option value="${x.id}" ${b === x.id ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select></label>
    <p class="muted di-ac-nota">Um exercício por linha. <b>#</b> começa um treino, <b>&gt;</b> é uma orientação e <b>+</b> combina com o exercício de cima. Os exercícios que faltam entram no cadastro.</p>
    <label class="field di-txt">Ficha<textarea id="ta-txt" data-diario="txt" rows="14" maxlength="${MAX_TEXTO_FICHA}" spellcheck="false" placeholder="# Treino A&#10;&gt; Esteira no final, 15 min&#10;Supino Reto com Barra | 3x12 | 40s">${esc(txt)}</textarea></label>
    ${erros.length ? `<div class="di-aviso" role="alert">${erros.slice(0, 5).map((e) => `<div>${esc(e)}</div>`).join('')}${erros.length > 5 ? `<div>E mais ${erros.length - 5}.</div>` : ''}</div>` : ''}
    <div class="di-gl-bts"><button class="btn primary">Cadastrar treinos</button><button type="button" class="btn" data-act="tafechar">Cancelar</button></div></form>`;
}
// Os conjuntos do app que ainda não estão (inteiros) no cadastro.
function botoesConjuntos() {
  const L = CONJUNTOS.map((f, i) => ({ f, i, n: faltaDe(f) })).filter((x) => x.n), total = L.reduce((s, x) => s + x.n, 0);
  if (!L.length) return '';
  return `<p class="di-rot">Prontos do app <span class="muted">(já com vídeo)</span></p>
    <div class="ta-conj">${L.map(({ f, i, n }) => `<button type="button" class="btn small" data-act="taconjunto" data-v="${i}">＋ ${esc(f.nome)} <span class="muted">(${n})</span></button>`).join('')}</div>
    <p class="muted di-ac-nota">Cada um põe os treinos dele no bloco de mesmo nome. Depois dá para mudar.</p>
    ${L.length > 1 ? `<button type="button" class="btn small di-mais" data-act="taconjunto" data-v="todos">＋ Pôr todos (${nTreinos(total)})</button>` : ''}`;
}
// Chave Disponível: do bloco inteiro (k 'b') ou de um treino (k 't'). Escondido, só some dos modelos: quem já usa continua com ele.
const chave = (k, id, sim, nome) => `<label class="of-sw ta-sw"><input type="checkbox" role="switch" data-act="tadisp" data-k="${k}" data-v="${id}" ${sim ? 'checked' : ''} aria-label="${esc(nome)} disponível para as pessoas"><span class="of-sw-t" aria-hidden="true"></span></label>`;
function listaProntos(C) {
  return prontosPorBloco(C).map((b) => {
    const n = b.treinos.filter((t) => !t.off).length, ab = ad.ab === b.id, nome = b.n || 'Sem bloco';
    return `<div class="sd-tr${ab ? ' aberto' : ''}"><div class="tn-lin"><button type="button" class="sd-lin" data-act="tabloab" data-v="${b.id}" aria-expanded="${ab}"><span class="sd-n">${esc(nome)}<small class="muted">${n ? `${n} de ${b.treinos.length} ${n === 1 ? 'disponível' : 'disponíveis'}` : `${nTreinos(b.treinos.length)} · escondido`}</small></span><span class="sd-ed" aria-hidden="true">${ab ? '▴' : '▾'}</span></button>${chave('b', b.id, n > 0, nome)}</div>
      ${ab ? `<div class="sd-tr-corpo"><ul class="sd-l">${b.treinos.map((t) => `<li><button type="button" class="sd-lin" data-act="tatrabrir" data-v="${t.id}"><span class="sd-n">${esc(t.nome)}<small class="muted">${nExercicios(t.ex.length)}${t.off ? ' · escondido' : ''}</small></span><span class="sd-ed">Editar</span></button>${chave('t', t.id, !t.off, t.nome)}</li>`).join('')}</ul></div>` : ''}</div>`;
  }).join('');
}
function telaProntos() {
  if (ad.tr) return formTreino();
  if (ad.col) return formColar();
  const C = cat(), F = minhaFicha();
  return `<div class="card di-gl"><div class="grp-h"><h2>Treinos prontos</h2>${C.treinos.length ? `<span class="count">${C.treinos.length}</span>` : ''}</div>
    <p class="muted di-ac-nota">${estado.diario.treinos ? 'Quem vê a sub-aba Treinos escolhe os daqui.' : 'Por enquanto só veem você e quem você escolheu para testar, no fim de Meus treinos.'} Mudar um treino aqui não mexe na ficha de quem já escolheu.</p>
    <button type="button" class="btn primary di-mais" data-act="tatrabrir" data-v="">＋ Novo treino</button>
    <button type="button" class="btn small di-mais" data-act="tacolar">Colar uma ficha</button>
    ${botoesConjuntos()}
    ${C.treinos.length ? `<p class="di-rot">Disponíveis para as pessoas</p><p class="muted di-ac-nota">Ligue os que elas podem escolher: o bloco inteiro ou, abrindo o bloco, treino por treino. Esconder não tira da ficha de quem já usa.</p>${listaProntos(C)}` : '<p class="muted di-ac-vazio">Nenhum treino pronto.</p>'}
    ${F ? `<button type="button" class="btn small di-mais" data-act="taimportar">Trazer da minha ficha</button><p class="muted di-ac-nota">Traz os exercícios e os treinos da sua ficha que ainda não estão no cadastro, sem as suas cargas. ${F.nome ? `Eles ficam no bloco <b>${esc(F.nome)}</b>, menos os que já têm bloco.` : ''}</p>` : ''}</div>`;
}

// ---------- blocos ----------
function telaBlocos() {
  const C = cat(), B = blocosDe(C), b = ad.bl;
  if (!b) {
    const soltos = C.treinos.filter((t) => !t.b).length;
    return `<div class="card di-gl"><div class="grp-h"><h2>Blocos</h2>${B.length ? `<span class="count">${B.length}</span>` : ''}</div>
      <p class="muted di-ac-nota">Cada pessoa abre um bloco e escolhe os treinos dele. Bloco vazio só aparece aqui.${soltos ? ` <b>Sem bloco: ${nTreinos(soltos)}</b>.` : ''}</p>
      <button type="button" class="btn primary di-mais" data-act="tablabrir" data-v="">＋ Novo bloco</button>
      ${B.length ? `<ul class="sd-l">${B.map((x) => `<li><button type="button" class="sd-lin" data-act="tablabrir" data-v="${x.id}"><span class="sd-n">${esc(x.n)}<small class="muted">${nTreinos(C.treinos.filter((t) => t.b === x.id).length)}</small></span><span class="sd-ed">Editar</span></button></li>`).join('')}</ul>` : ''}</div>`;
  }
  return `<form id="f-ta-bl" class="card di-gl di-gl-form"><h2>${b.id ? 'Editar bloco' : 'Novo bloco'}</h2>
    <label class="field">Nome<input type="text" id="ta-bn" data-diario="n" maxlength="${MAX_NOME_TREINO}" value="${esc(b.n)}" placeholder="Ex.: Básico" autocomplete="off"></label>
    ${C.treinos.length ? `<p class="di-rot">Treinos deste bloco <span class="muted">(toque para marcar)</span></p><ul class="sd-l">${C.treinos.map((t) => {
    const sim = b.ts.includes(t.id), outro = t.b && t.b !== b.id ? B.find((x) => x.id === t.b)?.n : '';
    return `<li><button type="button" class="sd-lin" data-act="tablmarca" data-v="${t.id}" aria-pressed="${sim}"><span class="sd-n">${esc(t.nome)}${outro ? `<small class="muted">${sim ? 'sai de' : 'está em'} ${esc(outro)}</small>` : ''}</span><span class="ta-m" aria-hidden="true">${sim ? '✓' : ''}</span></button></li>`;
  }).join('')}</ul>` : '<p class="muted di-ac-vazio">Nenhum treino pronto ainda. Crie na parte Treinos prontos.</p>'}
    <div class="di-gl-bts"><button class="btn primary">Salvar bloco</button><button type="button" class="btn" data-act="tafechar">Cancelar</button></div>
    ${b.id ? excluir('bloco', 'Excluir este bloco? Os treinos dele continuam no cadastro, sem bloco.') : ''}</form>`;
}

export function corpo() {
  const partes = `<div class="ta-partes" role="tablist" aria-label="Cadastro de treinos">${[['pedidos', `Pedidos${pedidos.novos() ? ` (${pedidos.novos()})` : ''}`], ['treinos', 'Treinos prontos'], ['blocos', 'Blocos'], ['exercicios', 'Exercícios'], ['disputas', `Competições${disputas.aguardando() ? ` (${disputas.aguardando()})` : ''}`]].map(([k, t]) => `<button type="button" class="di-chip" role="tab" data-act="tasec" data-v="${k}" aria-pressed="${ad.sec === k}" aria-selected="${ad.sec === k}">${t}</button>`).join('')}</div>`;
  return partes + { pedidos: pedidos.corpo, disputas: disputas.corpo, exercicios: telaExercicios, blocos: telaBlocos, treinos: telaProntos }[ad.sec]();
}

// ---------- gravar ----------
// Os campos digitados viram número; texto que não serve: null (com o recado).
function lerPlano(x, onde) {
  const n = (v) => (String(v ?? '').trim() ? Number(v) : undefined);
  const s = n(x.s), i = n(x.i), r = String(x.r ?? '').trim() || undefined;
  if (s !== undefined && !(Number.isInteger(s) && s >= 1 && s <= MAX_SERIES)) { toast(`${onde}: séries de 1 a ${MAX_SERIES}.`); return null; }
  if (i !== undefined && !(Number.isInteger(i) && i >= 1 && i <= 3600)) { toast(`${onde}: descanso em segundos, só o número.`); return null; }
  return Object.fromEntries(Object.entries({ s, r, i }).filter(([, v]) => v !== undefined));
}
async function gravar(muda, aviso) {
  const C = structuredClone({ ...cat(), blocos: blocosDe(cat()) });
  muda(C);
  if (!catalogoTreinos(C)) { toast('Confira o cadastro: há um nome vazio ou repetido.'); return; }
  if (await salvarCatalogoTreinos(C)) { limpar(); toast(aviso); avisar(); }
}
const trocar = (L, x) => { const i = L.findIndex((y) => y.id === x.id); if (i < 0) L.push(x); else L[i] = x; };
const limpaNome = (v) => String(v || '').replace(/\s+/g, ' ').trim();

async function salvarExercicio() {
  const n = limpaNome(ad.ex.n), txt = String(ad.ex.v || '').trim(), v = txt ? idDoYoutube(txt) : null;
  if (!n) { toast('Escreva o nome do exercício.'); return; }
  if (cat().exercicios.some((x) => x.id !== ad.ex.id && mesmoNome(x.n, n))) { toast('Já existe um exercício com esse nome.'); return; }
  if (txt && !v) { toast('Link do YouTube inválido.'); return; }
  const P = lerPlano(ad.ex, n);
  if (!P) return;
  if (!ad.ex.id && cat().exercicios.length >= MAX_CATALOGO) { toast(`Máximo de ${MAX_CATALOGO} exercícios.`); return; }
  await gravar((C) => trocar(C.exercicios, { id: ad.ex.id || novoId(), n, ...(v ? { v } : {}), ...P }), 'Exercício salvo.');
}
async function salvarTreino() {
  const t = ad.tr, nome = limpaNome(t.nome), obs = t.obs.trim();
  if (!nome) { toast('Escreva o nome do treino.'); return; }
  if (cat().treinos.some((x) => x.id !== t.id && mesmoNome(x.nome, nome))) { toast('Já existe um treino com esse nome.'); return; }
  if (!t.ex.length) { toast('Inclua pelo menos um exercício.'); return; }
  if (!t.id && cat().treinos.length >= MAX_PRONTOS) { toast(`Máximo de ${MAX_PRONTOS} treinos prontos.`); return; }
  const ex = [];
  for (const [i, x] of t.ex.entries()) {
    const P = lerPlano(x, cat().exercicios.find((y) => y.id === x.e)?.n);
    if (!P) return;
    ex.push({ e: x.e, ...P, ...(i && x.par ? { par: true } : {}) });
  }
  await gravar((C) => trocar(C.treinos, { id: t.id || novoId(), nome, ...(obs ? { obs } : {}), ...(t.b ? { b: t.b } : {}), ...(t.off ? { off: true } : {}), ex }), 'Treino salvo.');
}
async function salvarBloco() {
  const n = limpaNome(ad.bl.n), id = ad.bl.id || novoId(), { ts } = ad.bl, B = blocosDe(cat());
  if (!n) { toast('Escreva o nome do bloco.'); return; }
  if (B.some((x) => x.id !== id && mesmoNome(x.n, n))) { toast('Já existe um bloco com esse nome.'); return; }
  if (!ad.bl.id && B.length >= MAX_BLOCOS) { toast(`Máximo de ${MAX_BLOCOS} blocos.`); return; }
  await gravar((C) => {
    trocar(C.blocos, { id, n });
    C.treinos.forEach((t) => { if (ts.includes(t.id)) t.b = id; else if (t.b === id) delete t.b; });
  }, 'Bloco salvo.');
}
async function salvarColada() {
  const C = cat(), { ficha, erros } = lerFicha(ad.col.txt);
  ad.col.erros = erros;
  if (!ficha) { avisar(); return; }
  const rep = ficha.treinos.filter((t) => C.treinos.some((x) => mesmoNome(x.nome, t.nome))).map((t) => t.nome);
  if (rep.length) { ad.col.erros = [`Já existe no cadastro: ${rep.join(', ')}. Mude o nome na linha do #.`]; avisar(); return; }
  const N = fichaNoCatalogo(C, { treinos: ficha.treinos, nome: blocosDe(C).find((x) => x.id === ad.col.b)?.n }, novoId);
  if (N.exercicios.length > MAX_CATALOGO || N.treinos.length > MAX_PRONTOS) { toast('Não cabe: o cadastro passaria do limite.'); return; }
  const e = N.exercicios.length - C.exercicios.length;
  await gravar((c) => { c.exercicios = N.exercicios; c.treinos = N.treinos; }, `Cadastrados: ${nTreinos(ficha.treinos.length)} e ${e} ${e === 1 ? 'exercício novo' : 'exercícios novos'}.`);
}
let enviando = false;
export async function enviar(form) {
  if (enviando) return;
  enviando = true;
  try { await { 'f-ta-ex': salvarExercicio, 'f-ta-bl': salvarBloco, 'f-ta-tr': salvarTreino, 'f-ta-col': salvarColada, 'f-ta-ped': pedidos.enviar, 'f-ta-dis': disputas.enviar }[form.id]?.(); } finally { enviando = false; }
}

// O que está sendo digitado fica no próprio item em edição ('<posição>|campo' nos exercícios do treino).
export function digitando(t) {
  if (ad.sec === 'pedidos') { pedidos.digitando(t); return; }
  if (ad.sec === 'disputas') { disputas.digitando(t); return; }
  const [a, b] = t.dataset.diario.split('|');
  if (a === 'busca') { ad.busca = t.value; avisar(); } else if (b) { if (ad.tr?.ex[a]) ad.tr.ex[a][b] = t.value; } else if (ad.sec === 'treinos' && (ad.tr || ad.col)) (ad.tr || ad.col)[a] = t.value;
  else if (ad.bl && ad.sec === 'blocos') ad.bl[a] = t.value; else if (ad.ex) ad.ex[a] = t.value;
}
const topo = () => document.querySelector('.di-tela')?.scrollIntoView({ block: 'nearest' });
export const cliques = {
  ...pedidos.cliques,
  ...disputas.cliques,
  tasec(el) { ad.sec = el.dataset.v; ad.tirar = false; avisar(); },
  tabloab(el) { ad.ab = ad.ab === el.dataset.v ? null : el.dataset.v; avisar(); },
  tacolar() { ad.col = { b: blocosDe(cat())[0]?.id || '', txt: '', erros: [] }; avisar(); topo(); },
  tafechar() { limpar(); avisar(); },
  taexabrir(el) {
    const x = cat().exercicios.find((y) => y.id === el.dataset.v);
    ad.ex = x ? { ...x, v: x.v ? linkVideo(x.v) : '' } : { n: '', v: '' };
    ad.tirar = false;
    avisar(); topo();
  },
  tatrabrir(el) {
    const t = cat().treinos.find((y) => y.id === el.dataset.v);
    ad.tr = t ? { obs: '', ...structuredClone(t) } : { nome: '', obs: '', ex: [] };
    ad.tirar = false;
    avisar(); topo();
  },
  tablabrir(el) {
    const b = blocosDe(cat()).find((x) => x.id === el.dataset.v);
    ad.bl = b ? { ...b, ts: cat().treinos.filter((t) => t.b === b.id).map((t) => t.id) } : { n: '', ts: [] };
    ad.tirar = false;
    avisar(); topo();
  },
  tablmarca(el) { const { v } = el.dataset, L = ad.bl.ts; ad.bl.ts = L.includes(v) ? L.filter((x) => x !== v) : [...L, v]; avisar(); },
  tapar(el) { const x = ad.tr.ex[el.dataset.i]; x.par = !x.par; avisar(); },
  tamover(el) {
    const i = Number(el.dataset.i), j = i + Number(el.dataset.v), L = ad.tr.ex;
    if (!L[j]) return;
    [L[i], L[j]] = [L[j], L[i]];
    L[0].par = false;
    avisar();
  },
  tatirarex(el) { ad.tr.ex.splice(Number(el.dataset.i), 1); if (ad.tr.ex[0]) ad.tr.ex[0].par = false; avisar(); },
  taexcluir(el) {
    if (el.dataset.v !== 'sim') {
      const usado = ad.sec === 'exercicios' && el.dataset.v === 'pedir' ? cat().treinos.filter((t) => t.ex.some((x) => x.e === ad.ex.id)).map((t) => t.nome) : [];
      if (usado.length) { toast(`Está em: ${usado.join(', ')}. Tire desses treinos primeiro.`); return; }
      ad.tirar = el.dataset.v === 'pedir';
      avisar();
      return;
    }
    if (ad.sec === 'blocos') {
      const { id } = ad.bl;
      gravar((C) => { C.blocos = C.blocos.filter((x) => x.id !== id); C.treinos.forEach((t) => { if (t.b === id) delete t.b; }); }, 'Bloco excluído.');
      return;
    }
    const k = ad.sec === 'exercicios' ? 'exercicios' : 'treinos', { id } = k === 'exercicios' ? ad.ex : ad.tr;
    gravar((C) => { C[k] = C[k].filter((x) => x.id !== id); }, k === 'exercicios' ? 'Exercício excluído.' : 'Treino excluído.');
  },
  taconjunto(el) {
    const L = el.dataset.v === 'todos' ? CONJUNTOS.filter(faltaDe) : [CONJUNTOS[el.dataset.v]];
    const N = L.reduce((C, f) => fichaNoCatalogo(C, f, novoId), cat()), n = L.reduce((s, f) => s + faltaDe(f), 0);
    if (N.exercicios.length > MAX_CATALOGO || N.treinos.length > MAX_PRONTOS || N.blocos.length > MAX_BLOCOS) { toast('Não cabe: o cadastro passaria do limite.'); return; }
    gravar((c) => { c.exercicios = N.exercicios; c.treinos = N.treinos; c.blocos = N.blocos; }, `${nTreinos(n)} ${L.length > 1 ? `em ${L.length} blocos` : `no bloco ${L[0].nome}`}.`);
  },
  tabasicos() {
    const B = basicosQueFaltam();
    if (cat().exercicios.length + B.length > MAX_CATALOGO) { toast('Não cabe: o cadastro passaria do limite.'); return; }
    gravar((c) => { c.exercicios.push(...B.map((x) => ({ id: novoId(), ...x }))); }, `${nExercicios(B.length)} no cadastro.`);
  },
  taimportar() {
    const C = cat(), N = fichaNoCatalogo(C, minhaFicha(), novoId);
    const e = N.exercicios.length - C.exercicios.length, t = N.treinos.length - C.treinos.length;
    const b = N.treinos.filter((x) => x.b && C.treinos.some((y) => y.id === x.id && !y.b)).length;
    if (!e && !t && !b) { toast('Tudo da sua ficha já está no cadastro.'); return; }
    if (N.exercicios.length > MAX_CATALOGO || N.treinos.length > MAX_PRONTOS || N.blocos.length > MAX_BLOCOS) { toast('Não cabe: o cadastro passaria do limite.'); return; }
    gravar((c) => { c.exercicios = N.exercicios; c.treinos = N.treinos; c.blocos = N.blocos; }, !e && !t ? `${nTreinos(b)} no bloco ${minhaFicha().nome}.` : `Trazidos: ${t} ${t === 1 ? 'treino' : 'treinos'} e ${e} ${e === 1 ? 'exercício' : 'exercícios'}.`);
  },
};
export const mudancas = {
  ...pedidos.mudancas,
  ...disputas.mudancas,
  // Um envio de cada vez; se não gravar, a chave volta.
  async tadisp(el) {
    const { k, v } = el.dataset, sim = el.checked;
    if (!enviando) {
      enviando = true;
      try { await gravar((C) => C.treinos.forEach((t) => { if (k === 'b' ? (t.b || '') === v : t.id === v) { if (sim) delete t.off; else t.off = true; } }), sim ? 'Disponível para as pessoas.' : 'Escondido das pessoas.'); } finally { enviando = false; }
    }
    avisar();
    // Não gravou: nada muda no desenho, e a chave que continua na tela volta à mão.
    if (el.isConnected) el.checked = !sim;
  },
  tacolb(el) { ad.col.b = el.value; },
  tabloco(el) { ad.tr.b = el.value || undefined; },
  taincluir(el) {
    const x = cat().exercicios.find((y) => y.id === el.value);
    if (!x) return;
    ad.tr.ex.push({ e: x.id, s: x.s, r: x.r, i: x.i });
    avisar();
  },
};
