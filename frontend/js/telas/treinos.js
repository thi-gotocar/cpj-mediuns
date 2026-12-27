// Sub-aba Treinos (dentro do Diário; só a própria pessoa vê): a ficha (colada e editada em texto), o registro de cada exercício com a carga e a evolução.
// As regras e o formato do texto ficam em shared/treino.js. O app só registra: não sugere treino, carga nem série.
// Usa o mesmo registro do Diário (estado.diario). Só o root vê, até ligar o Visível para todos (no fim da sub-aba).

import { estado, avisar, carregarDiario, salvarDiaDiario, publicarTreinos } from '../estado.js';
import { esc, toast, hoje, dDM, dLong, quadroPrivado } from '../util.js';
import { MAX_TREINOS_DIA, MAX_TEXTO_FICHA, mesmoNome, lerCarga, cargas, textoCarga, fichaEm, fichaTexto, lerFicha, ultimaCarga, ultimoTreino, evolucaoCargas } from '/shared/treino.js';
import { copia, dadosDe, maisDias, faixaSemana } from './diarioComum.js';

const EXEMPLO = `# Treino A
Supino reto | 3x12 | 40s | 20 kg
Rosca direta | 3x12 | 40s
+ Prancha | 3x1 min | 30s`;
const PONTOS = 12;   // no gráfico
const num = (n) => String(n).replace('.', ',');
const agora = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

// aberto: nome do treino aberto; serie e uni: exercícios com uma carga por série e com a unidade trocada (chave 'treino-exercício');
// ed: editando a ficha; erros: linhas que não deu para ler; tirar: pedindo a confirmação; evo: exercício com o gráfico aberto; todos: a lista inteira da evolução.
const tr = { aberto: null, serie: new Set(), uni: {}, ed: false, erros: [], tirar: false, evo: null, todos: false };
// dia: data aberta; rasc: campos ainda não salvos, por data.
const ui = { dia: hoje(), rasc: {} };
function gravar(data, muda) { const d = copia(dadosDe(data)); muda(d); return salvarDiaDiario(data, d); }
const dias = () => estado.diario?.dias || [];
// Dia anterior à primeira ficha: usa a de hoje, para dar para anotar o que passou.
const ficha = () => fichaEm(dias(), ui.dia) || fichaEm(dias(), hoje());
const feitos = (data = ui.dia) => dadosDe(data).treinos || [];
const registro = (t) => feitos().find((x) => mesmoNome(x.t, t));
const feito = (t, n) => registro(t)?.ex.find((e) => mesmoNome(e.n, n));

function tirarRasc(prefixo) { const R = ui.rasc[ui.dia]; if (R) for (const k of Object.keys(R)) if (k.startsWith(prefixo)) delete R[k]; }
function fechar() { Object.assign(tr, { aberto: null, serie: new Set(), uni: {}, ed: false, erros: [], tirar: false }); tirarRasc('tr-'); }

// ---------- exercício ----------
// O que aparece no campo: o do dia; senão a última carga; senão a da ficha.
function sugerida(ti, ei) {
  const t = ficha().treinos[ti], x = t.ex[ei], f = feito(t.nome, x.n);
  return f || ultimaCarga(dias(), ui.dia, x.n) || x;
}
const porSerie = (ti, ei) => tr.serie.has(`${ti}-${ei}`) || (sugerida(ti, ei).c?.length || 0) > 1;
const unidade = (ti, ei) => tr.uni[`${ti}-${ei}`] || sugerida(ti, ei).u || 'kg';
const campos = (ti, ei) => (porSerie(ti, ei) ? Math.max(ficha().treinos[ti].ex[ei].s || 1, sugerida(ti, ei).c?.length || 0) : 1);
function valor(ti, ei, s) {
  const c = sugerida(ti, ei).c || [];
  return ui.rasc[ui.dia]?.[`tr-${ti}-${ei}-${s}`] ?? (c.length ? num(c[Math.min(s, c.length - 1)]) : '');
}
// O exercício como está na tela: { n, c, u }, ou null se a carga não dá para ler.
function daTela(ti, ei) {
  const L = Array.from({ length: campos(ti, ei) }, (_, s) => lerCarga(valor(ti, ei, s)));
  if (L.includes(null)) return null;
  const c = cargas(L);
  return { n: ficha().treinos[ti].ex[ei].n, ...(c ? { c } : {}), ...(c && unidade(ti, ei) === 'lb' ? { u: 'lb' } : {}) };
}

function linhaExercicio(ti, ei) {
  const t = ficha().treinos[ti], x = t.ex[ei], ok = !!feito(t.nome, x.n);
  const ult = ultimaCarga(dias(), ui.dia, x.n), serie = porSerie(ti, ei), n = campos(ti, ei), un = unidade(ti, ei);
  const plano = [x.s ? `${x.s} × ${x.r || '1'}` : x.r, x.i ? `descanso ${x.i} s` : ''].filter(Boolean).join(' · ');
  const antes = ult ? `Última: ${textoCarga(ult)} (${dDM(ult.data)})` : x.c ? `Na ficha: ${textoCarga(x)}` : '';
  const alvo = `data-t="${ti}" data-e="${ei}"`;
  return `<li class="${ok ? 'feito' : ''}">
    <span class="sd-n">${esc(x.n)}${plano ? `<small class="muted">${esc(plano)}</small>` : ''}${antes ? `<small class="muted sd-tr-ant">${antes}</small>` : ''}</span>
    <div class="sd-tr-c">${Array.from({ length: n }, (_, s) => `<input type="text" inputmode="decimal" maxlength="7" id="di-tr-${ti}-${ei}-${s}" data-diario="tr-${ti}-${ei}-${s}" data-act="sdtrcarga" ${alvo} value="${esc(valor(ti, ei, s))}" placeholder="0" autocomplete="off" aria-label="Carga de ${esc(x.n)}${serie ? `, série ${s + 1}` : ''}">`).join('')}
      <button type="button" class="btn small" data-act="sdtruni" ${alvo} aria-label="Unidade: ${un}. Trocar">${un}</button>
      <button type="button" class="btn small sd-tr-ok${ok ? ' sd-ok' : ' primary'}" data-act="sdtrfeito" ${alvo} aria-pressed="${ok}">${ok ? '✓ Feito' : 'Feito'}</button></div>
    ${!serie && x.s > 1 ? `<button type="button" class="btn link small sd-tr-s" data-act="sdtrserie" ${alvo}>Carga diferente por série</button>` : ''}</li>`;
}

function listaExercicios(ti) {
  const t = ficha().treinos[ti], partes = [];
  t.ex.forEach((x, ei) => { if (x.par) partes.at(-1).push(ei); else partes.push([ei]); });
  const n = t.ex.filter((x) => feito(t.nome, x.n)).length;
  return `<div class="sd-tr-corpo">${t.obs ? `<p class="sd-tr-obs">${esc(t.obs).replace(/\n/g, '<br>')}</p>` : ''}
    ${partes.map((P) => `${P.length > 1 ? '<div class="sd-tr-par"><p class="di-rot">Combinados <span class="muted">(alterne estes exercícios)</span></p>' : ''}<ul class="sd-l sd-tr-l">${P.map((ei) => linhaExercicio(ti, ei)).join('')}</ul>${P.length > 1 ? '</div>' : ''}`).join('')}
    ${n === t.ex.length ? '<p class="sd-tr-fim" role="status">Treino completo! 💪</p>' : `<button type="button" class="btn" data-act="sdtrtodos" data-t="${ti}">✓ Marcar ${n ? 'os que faltam' : 'todos'}</button>`}</div>`;
}

// ---------- cards ----------
function cardTreinos(F) {
  const lista = F.treinos.map((t, ti) => {
    const n = t.ex.filter((x) => feito(t.nome, x.n)).length, aberto = tr.aberto === t.nome;
    const ult = n ? null : ultimoTreino(dias(), ui.dia, t.nome);
    const sub = n ? `<b class="sd-tr-n">✓ ${n} de ${t.ex.length}</b>` : `${t.ex.length} ${t.ex.length === 1 ? 'exercício' : 'exercícios'}${ult ? ` · último em ${dDM(ult)}` : ''}`;
    return `<div class="sd-tr${aberto ? ' aberto' : ''}"><button type="button" class="sd-lin" data-act="sdtrabrir" data-v="${esc(t.nome)}" aria-expanded="${aberto}">
      <span class="sd-i" aria-hidden="true">🏋️</span><span class="sd-n">${esc(t.nome)}<small class="muted">${sub}</small></span><span class="sd-ed" aria-hidden="true">${aberto ? '▴' : '▾'}</span></button>${aberto ? listaExercicios(ti) : ''}</div>`;
  }).join('');
  // Feitos no dia que não estão mais na ficha.
  const fora = feitos().filter((x) => !F.treinos.some((t) => mesmoNome(t.nome, x.t)));
  return `<div class="card di-gl"><div class="grp-h"><h2>🏋️ ${esc(F.nome || 'Minha ficha')}</h2></div>${lista}${cardFora(fora)}
    <button type="button" class="btn link small di-mais" data-act="sdtred">✏️ Editar ou trocar a ficha</button></div>`;
}
const cardFora = (L) => (L.length ? `<p class="di-rot">Também feito neste dia <span class="muted">(fora da ficha atual)</span></p><ul class="sd-l">${L.map((x) => `<li><span class="sd-lin"><span class="sd-n">${esc(x.t)}<small class="muted">${x.ex.map((e) => esc(e.n) + (e.c ? ` ${textoCarga(e)}` : '')).join(' · ')}</small></span></span>
    <button type="button" class="di-gl-x" data-act="sdtrfora" data-v="${esc(x.t)}" aria-label="Tirar ${esc(x.t)}">×</button></li>`).join('')}</ul>` : '');

function cardFicha(F) {
  const txt = ui.rasc[ui.dia]?.['tr-ficha'] ?? fichaTexto(F);
  return `<form id="f-tn-ficha" class="card di-gl di-gl-form"><h2>${F ? 'Editar a ficha' : 'Colar a ficha'}</h2>
    <p class="muted di-ac-nota">Um exercício por linha. <b>#</b> começa um treino, <b>&gt;</b> é uma orientação e <b>+</b> combina com o exercício de cima. Séries, descanso e carga são opcionais.</p>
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
  const P = E.pontos.slice(-PONTOS);
  const W = 326, H = 150, L = 34, D = 12, T = 18, B = 20;
  const vals = P.map((p) => p.kg), menor = Math.min(...vals), maior = Math.max(...vals), folga = Math.max((maior - menor) * 0.15, 1);
  const min = Math.max(0, menor - folga), max = maior + folga;
  const x = (i) => (P.length === 1 ? (L + W - D) / 2 : L + 8 + ((W - L - D - 16) * i) / (P.length - 1));
  const y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min));
  const eixo = [...new Set([menor, maior])].map((v) => `<line class="di-gl-grade" x1="${L}" x2="${W - D}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${L - 4}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${num(v)}</text>`).join('');
  const datas = [...new Set([0, Math.floor((P.length - 1) / 2), P.length - 1])].map((i) => `<text x="${x(i).toFixed(1)}" y="${H - 5}" text-anchor="middle">${dDM(P[i].data)}</text>`).join('');
  return `<svg class="di-gl-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Carga de ${esc(E.n)}: de ${num(P[0].kg)} a ${num(P.at(-1).kg)} kg">${eixo}${datas}
    <polyline class="sd-tr-linha" points="${P.map((p, i) => `${x(i).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ')}"/>${P.map((p, i) => `<circle class="di-gl-p alvo" cx="${x(i).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="3.5"><title>${dDM(p.data)} · ${p.texto}</title></circle>`).join('')}</svg>
    <p class="muted di-ac-nota">Maior carga do dia, em kg. Recorde: ${num(E.recorde)} kg. Últimas: ${E.pontos.slice(-4).reverse().map((p) => `${dDM(p.data)} ${p.texto}`).join(' · ')}.</p>`;
}
function cardEvolucao() {
  const doPeriodo = (n) => dias().filter((d) => d.data > maisDias(hoje(), -n) && d.data <= hoje() && d.dados.treinos).length;
  const E = evolucaoCargas(dias(), hoje());
  if (!dias().some((d) => d.dados.treinos)) return '';
  const quadro = (r, n) => `<div class="di-gl-q"><small>${r}</small><b>${n}</b><span>${n === 1 ? 'dia de treino' : 'dias de treino'}</span></div>`;
  const lista = (tr.todos ? E : E.slice(0, 5)).map((e) => {
    const dif = Math.round((e.ultima - e.primeira) * 10) / 10, aberto = tr.evo === e.n.toLowerCase();
    return `<li><button type="button" class="sd-lin" data-act="sdtrevo" data-v="${esc(e.n.toLowerCase())}" aria-expanded="${aberto}"><span class="sd-n">${esc(e.n)}<small class="muted">${e.pontos.length} ${e.pontos.length === 1 ? 'dia' : 'dias'} com carga</small></span>
      <span class="sd-v"><b>${num(e.ultima)} kg</b><br><small class="${dif > 0 ? 'alvo' : 'muted'}">${dif ? `${dif > 0 ? '+' : '−'}${num(Math.abs(dif))} kg` : e.pontos.length > 1 ? 'igual ao início' : 'primeira carga'}</small></span><span class="sd-ed" aria-hidden="true">${aberto ? '▴' : '▾'}</span></button>${aberto ? `<div class="sd-tr-g">${grafico(e)}</div>` : ''}</li>`;
  }).join('');
  return `<div class="card di-gl di-gl-card"><h2>📈 Evolução</h2><div class="di-gl-qs dois">${quadro('7 dias', doPeriodo(7))}${quadro('30 dias', doPeriodo(30))}</div>
    ${E.length ? `<p class="muted di-ac-nota">Carga de cada exercício, comparada com a primeira que você anotou.</p><ul class="sd-l sd-tr-evo">${lista}</ul>${E.length > 5 ? `<button type="button" class="btn small di-mais" data-act="sdtrmais">${tr.todos ? 'Ver menos' : `Ver todos (${E.length})`}</button>` : ''}` : '<p class="muted di-ac-vazio">Anote a carga dos exercícios e a evolução aparece aqui.</p>'}</div>`;
}

function irPara(data) { fechar(); ui.dia = data > hoje() ? hoje() : data; }
export function limpar() { irPara(hoje()); }

// Outra conta no mesmo aparelho: nada da anterior pode aparecer.
let dono = null;
export function render() {
  if (dono !== estado.me?.id) { limpar(); ui.rasc = {}; tr.evo = null; dono = estado.me?.id; }
  const D = estado.diario;
  if (D === null) { carregarDiario(); return '<div class="loading">Carregando…</div>'; }
  if (D.erro) return `<section class="panel"><div class="card"><p class="erro">${esc(D.erro)}</p><button class="btn" data-act="tnrecarregar">Tentar de novo</button></div></section>`;
  if (D.privado) return quadroPrivado(estado.me?.nome);
  if (ui.dia > hoje()) limpar();
  return `<section class="panel di-tela">${conteudo()}
    <p class="di-priv"><span aria-hidden="true">🔒</span> <span><b>Só você vê.</b> Ninguém da Casa lê o que você registra aqui, nem a administração.</span></p>${blocoPublicar()}</section>`;
}
function conteudo() {
  const F = ficha();
  if (tr.ed) return cardFicha(fichaEm(dias(), hoje()));
  const topo = `<div class="card di-cab"><div class="di-cab-l"><h2>${ui.dia === hoje() ? 'Hoje' : dLong(ui.dia)}</h2></div>
    ${ui.dia === hoje() ? `<p class="muted di-data">${dLong(ui.dia)}</p>` : ''}${faixaSemana(ui.dia, { marcas: (d) => (feitos(d).length ? '<i class="di-p sd-tr-p"></i>' : ''), pre: 'tn' })}</div>`;
  const vazio = `<div class="card di-gl"><h2>🏋️ Treinos</h2><p class="muted di-ac-vazio">Cole a ficha do seu treino uma vez. Depois é só abrir o treino do dia, conferir a carga e tocar em Feito.</p>
    <button type="button" class="btn primary di-mais" data-act="sdtred">Colar minha ficha</button>${cardFora(feitos())}</div>`;
  return `${topo}${F ? cardTreinos(F) : vazio}${cardEvolucao()}
    <p class="muted di-ac-nota sd-pe">Siga o treino do seu profissional de educação física. O app só registra.</p>`;
}

// Só o root: Visível para todos (o servidor confere).
function blocoPublicar() {
  const D = estado.diario;
  if (!D?.root) return '';
  return `<div class="card adm ervas-pub"><label class="of-sw"><input type="checkbox" role="switch" data-act="sdtrpub" ${D.treinos ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível para todos</b></label>
    <p class="muted" style="margin:0;font-size:.85rem">${D.treinos ? 'Quem vê o Diário vê os Treinos (cada um, só os próprios).' : 'Desligado: só o root vê esta sub-aba.'}</p></div>`;
}

// ---------- gravar ----------
const semEx = (L, t, n) => (L || []).map((x) => (mesmoNome(x.t, t) ? { ...x, ex: x.ex.filter((e) => !mesmoNome(e.n, n)) } : x));
// Tira os treinos vazios. O treino que marcou a atividade física do dia desmarca ao sair (se não sobrou nenhum).
function ajustar(d, L) {
  const auto = (d.treinos || []).some((x) => x.auto);
  d.treinos = L.filter((x) => x.ex.length);
  if (d.treinos.length) { if (auto && !d.treinos.some((x) => x.auto)) d.treinos[0] = { ...d.treinos[0], auto: true }; return; }
  delete d.treinos;
  if (auto && d.habitos) delete d.habitos.atividade;
}
function marcar(ti, eis) {
  const t = ficha().treinos[ti];
  const novos = eis.map((ei) => daTela(ti, ei));
  const ruim = novos.indexOf(null);
  if (ruim >= 0) { toast(`Confira a carga de ${t.ex[eis[ruim]].n} (só números, até 1000).`); return; }
  if (!registro(t.nome) && feitos().length >= MAX_TREINOS_DIA) { toast(`Máximo de ${MAX_TREINOS_DIA} treinos por dia.`); return; }
  eis.forEach((ei) => { tirarRasc(`tr-${ti}-${ei}-`); delete tr.uni[`${ti}-${ei}`]; });
  const ordem = (n) => { const i = t.ex.findIndex((x) => mesmoNome(x.n, n)); return i < 0 ? t.ex.length : i; };
  gravar(ui.dia, (d) => {
    const L = d.treinos || [];
    let R = L.find((x) => mesmoNome(x.t, t.nome));
    if (!R) {
      R = { t: t.nome, ...(ui.dia === hoje() ? { h: agora() } : {}), ex: [] };
      L.push(R);
      if (!d.habitos?.atividade) { d.habitos = { ...(d.habitos || {}), atividade: true }; R.auto = true; }
    }
    R.ex = [...R.ex.filter((e) => !novos.some((x) => mesmoNome(x.n, e.n))), ...novos].sort((a, b) => ordem(a.n) - ordem(b.n));
    d.treinos = L;
  });
}
// Um envio de cada vez (dois toques em Salvar).
let enviando = false;
export async function enviar() {
  if (enviando) return;
  enviando = true;
  try { await salvarFicha(); } finally { enviando = false; }
}
async function salvarFicha() {
  const { ficha: F, erros } = lerFicha(document.getElementById('di-tr-ficha')?.value);
  tr.erros = erros;
  if (!F) { avisar(); toast('Confira as linhas indicadas.'); return; }
  document.activeElement?.blur();
  if (await gravar(hoje(), (d) => { d.fichaTreino = F; })) { fechar(); toast('Ficha salva.'); avisar(); }
}

const alvo = (el) => [Number(el.dataset.t), Number(el.dataset.e)];
export function digitando(t) { (ui.rasc[ui.dia] ||= {})[t.dataset.diario] = t.value; }
export const cliques = {
  tnrecarregar() { estado.diario = null; avisar(); },
  tndia(el) { irPara(el.dataset.d); avisar(); },
  tnsemana(el) { irPara(maisDias(ui.dia, Number(el.dataset.v))); avisar(); },
  sdtrabrir(el) { tr.aberto = tr.aberto === el.dataset.v ? null : el.dataset.v; avisar(); },
  sdtrfeito(el) {
    const [ti, ei] = alvo(el), t = ficha().treinos[ti], n = t.ex[ei].n;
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
  sdtrserie(el) { tr.serie.add(alvo(el).join('-')); avisar(); },
  sdtrfora(el) { gravar(ui.dia, (d) => ajustar(d, (d.treinos || []).filter((x) => x.t !== el.dataset.v))); },
  sdtred() { tr.ed = true; tr.erros = []; avisar(); },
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
  async sdtrpub(el) { if (await publicarTreinos(el.checked)) toast(el.checked ? 'Treinos visíveis para todos.' : 'Treinos: só o root vê.'); else el.checked = !el.checked; },
  sdtrcarga(el) {
    const [ti, ei] = alvo(el), dia = ui.dia;
    setTimeout(() => {
      const t = ui.dia === dia ? ficha()?.treinos[ti] : null;
      if (t?.ex[ei] && feito(t.nome, t.ex[ei].n) && ui.rasc[dia]?.[el.dataset.diario] !== undefined) marcar(ti, [ei]);
    }, 250);
  },
};
