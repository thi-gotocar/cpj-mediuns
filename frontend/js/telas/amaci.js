// Tela "Amaci": a apostila do orixá em primeiro lugar. De cima para baixo: o trono e o nome do orixá com a trilha dos 14
// (na ordem da apostila; o aluno só abre os liberados para a turma, os outros ficam tracejados); para o aluno, o cartão
// Hoje (confirmar a presença no terreiro, pela localização do celular) e Minha presença (todos os amacis da turma, com os
// retroativos para marcar); a apostila (recado da casa, ervas, velas, ponto riscado e fatores, texto literal). Sub-abas:
// Ex-alunos (amaciExtra.js) e, para o root, Configuração (visibilidade e orixás por turma, presenças, ex-alunos e teste de
// localização).

import { estado, pode, carregarAmaci, acaoAmaci, avisar } from '../estado.js';
import { esc, toast, dDM } from '../util.js';
import { ORIXAS, ordenarOrixas, ultimoLiberado, ORIENTACAO_LINHAS, ORIENTACAO_LETRAS, ORIENTACAO_VISIVEIS, orixasDoNome } from '/shared/amaci.js';
import { config, logoCasa } from '/shared/config.js';
import * as extra from './amaciExtra.js';
import { ui, admin, ehAluno, plural, lista, linhas } from './amaciComum.js';
import { cliquesEditar } from './amaciEditar.js';
export { enviarEdicao, enviarNovoAmaci } from './amaciEditar.js';
import { cardHoje, ehDiaDeAmaci, testeLocalizacao, cardPresenca, cardPresencaAdmin, cliquesPresenca, mudancasPresenca } from './amaciPresenca.js';

const NOME = Object.fromEntries(ORIXAS.map((o) => [o.k, o]));

export function limpar() {
  ui.sel = '';
  ui.aba = 'apostila';
  ui.config = false;
  ui.turmas.clear();
  ui.ocultas = false;
  ui.editando = null;
  ui.pres = false;
  ui.escolha = {};
  ui.presAdm = true;
  ui.presTurma = '';
  ui.presEv = null;
  ui.presQ = null;
  ui.novo = false;
  ui.novoRasc = null;
  ui.novoMsg = null;
  ui.abrirNovo = null;
  ui.editar = null;
  ui.geo = null;
  ui.geoAberto = false;
  ui.ponto = null;
  extra.limpar();
}

// ---------- configuração (root) ----------
const diasAte = (data, hojeData) => Math.round((Date.parse(data) - Date.parse(hojeData)) / 86400000);
const emDias = (n) => (n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`);

// Lembrete no topo de Orixás e visibilidade: o próximo amaci de cada turma (de hoje em diante) e o botão que libera, só
// para aquela turma, o orixá citado no nome do evento. Fica em destaque quando falta uma semana ou menos.
function lembrete(A, turmas) {
  const P = A.presencaAdmin;
  const linhasL = turmas.filter((t) => !t.concluida).map((t) => {
    const ev = (P?.proximos || []).find((e) => e.turmas.includes(t.id));
    if (!ev) return '';
    const n = diasAte(ev.data, P.hoje);
    const ks = orixasDoNome(ev.nome);
    const faltam = ks.filter((k) => !t.orixas.includes(k));
    const acao = !ks.length ? '<small class="muted">O nome do evento não diz o orixá. Corrija no ＋ Evento da aba Geral (ex.: Amaci de Oxum).</small>'
      : !faltam.length ? `<small class="am-lemb-ok">✓ ${ks.map((k) => esc(NOME[k].curto)).join(' e ')} liberado para a turma</small>`
      : faltam.map((k) => `<button type="button" class="btn small primary" data-act="amliberar" data-id="${t.id}" data-k="${k}">Liberar ${esc(NOME[k].curto)}</button>`).join('');
    return `<li class="${n <= 7 && (faltam.length || !ks.length) ? 'urgente' : ''}"><b>${esc(t.nome)}</b><span>${esc(ev.nome)} · ${dDM(ev.data)} (${emDias(n)})</span><div class="am-lemb-a">${acao}</div></li>`;
  }).join('');
  if (!linhasL) return '';
  const escondida = A.publicada ? '' : '<small class="muted">A aba está escondida: os alunos só veem depois de ligar o Visível para todos.</small>';
  return `<div class="am-lemb"><span class="am-lemb-t">Próximo amaci</span><ul>${linhasL}</ul>${escondida}</div>`;
}

function cardTurmas(A) {
  const todas = [...(A.turmas || [])].sort((a, b) => b.nome.localeCompare(a.nome, 'pt-BR', { numeric: true }));
  const turmas = todas.filter((t) => !t.oculta);
  const ocultas = todas.filter((t) => t.oculta);
  const item = (t) => {
    const lib = ordenarOrixas(t.orixas);
    const aberta = ui.turmas.has(t.id);
    const ate = lib.length ? ` · até ${esc(NOME[lib.at(-1)].curto)}` : '';
    return `<div class="am-turma">
      <button class="am-turma-h" data-act="amturma" data-id="${t.id}" aria-expanded="${aberta}">
        <b>${esc(t.nome)}${t.concluida ? ' <span class="badge neu">concluída</span>' : ''}</b><span class="am-turma-x">${lib.length} de ${ORIXAS.length}${ate}<span class="seta" aria-hidden="true">${aberta ? '▴' : '▾'}</span></span>
      </button>
      ${aberta ? `<div class="am-chips">${ORIXAS.map((o) => `<label class="chip"><input type="checkbox" data-act="amlib" data-id="${t.id}" value="${o.k}" ${lib.includes(o.k) ? 'checked' : ''}> ${esc(o.curto)}</label>`).join('')}</div>
      <div class="am-ocultar"><button type="button" class="btn small link" data-act="amconcluir" data-id="${t.id}">${t.concluida ? 'Reabrir turma' : 'Marcar como concluída'}</button><button type="button" class="btn small link" data-act="amocultar" data-id="${t.id}">Ocultar turma desta lista</button></div>` : ''}
    </div>`;
  };
  const corpo = turmas.length ? turmas.map(item).join('')
    : `<p class="muted" style="margin:0">${ocultas.length ? 'Todas as turmas estão ocultas.' : 'Nenhuma turma de alunos cadastrada (Perfil → Pessoas → Alunos).'}</p>`;
  const escondidas = !ocultas.length ? '' : `<button type="button" class="btn small link am-ocultas-bt" data-act="amocultas" aria-expanded="${ui.ocultas}">${plural(ocultas.length, 'turma oculta', 'turmas ocultas')} ${ui.ocultas ? '▴' : '▾'}</button>
    ${ui.ocultas ? ocultas.map((t) => `<div class="am-turma am-oculta"><b>${esc(t.nome)}</b><button type="button" class="btn small" data-act="amocultar" data-id="${t.id}">Mostrar</button></div>`).join('') : ''}`;
  const lib = turmas.filter((t) => t.orixas.length).length;
  const resumo = `${A.publicada ? 'Visível para todos' : 'Escondida'} · ${lib} de ${turmas.length} ${turmas.length === 1 ? 'turma' : 'turmas'} com orixás`;
  const topo = `<button class="grp-h dobra am-cfg-h" data-act="amconfig" aria-expanded="${ui.config}"><span class="am-cfg-t"><h3><span aria-hidden="true">🌿</span> Orixás e visibilidade</h3>${ui.config ? '' : `<small class="am-cfg-sub">${resumo}</small>`}</span><span class="seta" aria-hidden="true">${ui.config ? '▴' : '▾'}</span></button>`;
  const aviso = lembrete(A, turmas);
  if (!ui.config) return `<div class="card am-adm-sec">${topo}${aviso}</div>`;
  return `<div class="card am-adm-sec">${topo}${aviso}
    <label class="of-sw"><input type="checkbox" role="switch" data-act="ampub" ${A.publicada ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível para todos</b></label>
    <div class="am-adm-t"><h3>Orixás liberados por turma</h3><span class="muted">Cada turma só vê os orixás marcados.</span></div>
    ${corpo}${escondidas}
  </div>`;
}

// Sub-aba Configuração (só o root): três blocos, cada um dobrável.
function abaConfig(A) {
  const geo = `<div class="card am-adm-sec"><button class="grp-h dobra am-cfg-h" data-act="amgeoabrir" aria-expanded="${ui.geoAberto}"><span class="am-cfg-t"><h3><span aria-hidden="true">📍</span> Testar localização</h3>${ui.geoAberto ? '' : '<small class="am-cfg-sub">Se daqui o aluno conseguiria confirmar</small>'}</span><span class="seta" aria-hidden="true">${ui.geoAberto ? '▴' : '▾'}</span></button>${ui.geoAberto ? testeLocalizacao() : ''}</div>`;
  return (A.admin ? cardTurmas(A) : '') + cardPresencaAdmin(A) + extra.blocoConfig() + geo;
}

// Sub-abas que a pessoa vê. Ex-alunos: quem administra, o ex-aluno e quem tem o que repor ou já pediu (aí é Reposição).
function subAbas() {
  const abas = [['apostila', 'Apostila']];
  const E = ehAluno() || admin() ? extra.dados() : null;
  if (E?.visivel && !(ehAluno() && E.admin)) abas.push(['extra', E.admin || E.concluido ? 'Ex-alunos' : 'Reposição']);
  if (raiz()) abas.push(['config', 'Configuração']);
  return abas;
}
const barraAbas = (abas) => (abas.length < 2 ? '' : `<div class="subabas subabas-topo" role="tablist" aria-label="Amaci">${abas
  .map(([k, t]) => `<button class="subaba" role="tab" data-act="amaba" data-v="${k}" aria-selected="${ui.aba === k}">${t}</button>`).join('')}</div>`);

// ---------- pessoa ----------
const raiz = () => pode('usuarios:gerenciar');
// Turma do cadastro com o nome "Ex-alunos": não cabe em "da <turma>".
const turmaDosEx = (A) => /^ex[\s-]?alun/i.test(A.turmaNome || '');

// Cabeçalho: o trono e o nome do orixá escolhido e a trilha dos 14, na ordem da apostila. Liberado: toca e abre; não
// liberado para a turma do aluno: tracejado, sem abrir (só o nome, que já está no app; o conteúdo não vem do servidor).
function cabecalho(A, sel) {
  const info = sel ? NOME[sel] : null;
  const libs = new Set(A.orixas.map((o) => o.k));
  const aluno = ehAluno();
  const titulo = aluno ? `Caminho ${turmaDosEx(A) ? 'dos ex-alunos' : `da ${A.turmaNome ? esc(A.turmaNome) : 'sua turma'}`}` : 'Os 14 orixás, na ordem da apostila';
  const passos = ORIXAS.map((o, i) => {
    const ok = libs.has(o.k);
    const cls = o.k === sel ? ' sel' : ok ? '' : ' bloq';
    return `<button type="button" class="am-passo${cls}" data-act="amsel" data-k="${ok ? o.k : ''}" ${ok ? '' : 'disabled'} aria-pressed="${o.k === sel}" aria-label="${i + 1}º ${esc(o.curto)}${ok ? '' : ' (ainda não liberado)'}">
      <span class="am-passo-n">${i + 1}</span><span class="am-passo-t">${esc(o.curto)}</span></button>`;
  }).join('');
  const barra = aluno ? `<div class="am-trilha-bar" aria-hidden="true"><span style="width:${Math.round((libs.size / ORIXAS.length) * 100)}%"></span></div>` : '';
  return `<div class="am-topo">
    <span class="am-trono">${info ? esc(info.trono) : esc(config().casa.nome)}</span>
    <h1 class="am-titulo">${info ? esc(info.nome) : 'Amaci'}</h1>
    <div class="am-trilha"><div class="am-trilha-h"><span>${titulo}</span>${aluno ? `<b>${libs.size} de ${ORIXAS.length}</b>` : ''}</div>${barra}
      <div class="am-passos">${passos}</div></div></div>`;
}

// Bloco de conteúdo: ícone na frente do título e o texto da apostila. Sem conteúdo, o bloco não aparece.
const bloco = (id, titulo, corpo) => `<section class="am-sec" id="am-s-${id}"><h3>${titulo}</h3>${corpo}</section>`;

function blocoPontos(o) {
  if (!o.pontos.length) return '';
  return bloco('ponto', 'Ponto Riscado', `<div class="am-pontos${o.pontos.length > 1 ? ' varios' : ''}">${o.pontos.map((p) => {
    const leg = p.legenda || 'Ponto riscado';
    return `<figure class="am-ponto"><button type="button" class="am-ponto-bt" data-act="amponto" data-src="/img/amaci/${esc(p.img)}" data-leg="${esc(leg)}" aria-label="Ampliar ${esc(leg)}"><img src="/img/amaci/${esc(p.img)}" alt="${esc(leg)}" loading="lazy"><span class="am-ponto-zoom" aria-hidden="true">⤢</span></button>${p.legenda ? `<figcaption>${esc(p.legenda)}</figcaption>` : ''}</figure>`;
  }).join('')}</div>`);
}

function lightboxPonto() {
  if (!ui.ponto) return '';
  return `<dialog id="am-lb" class="am-lb" aria-label="Ponto riscado ampliado" data-act="ampontofechar"><div class="am-lb-box" data-act="ampontoparar"><button type="button" class="btn small am-lb-x" data-act="ampontofechar" aria-label="Fechar">✕ Fechar</button><img src="${esc(ui.ponto.src)}" alt="${esc(ui.ponto.leg)}">${ui.ponto.leg ? `<p class="am-lb-leg">${esc(ui.ponto.leg)}</p>` : ''}</div></dialog>`;
}

// Fatores: o nome do fator em negrito (o que vem antes de ":" ou " – "), o resto como está na apostila.
const fator = (t) => {
  const m = t.match(/^(.+?)(: | – )(.+)$/);
  return `<li>${m ? `<b>${esc(m[1])}</b>${esc(m[2])}${esc(m[3])}` : `<b>${esc(t)}</b>`}</li>`;
};
function blocoFatores(o) {
  if (!o.fatores?.length) return '';
  return bloco('fatores', 'Fatores', `<ul class="am-fatores">${o.fatores.map(fator).join('')}</ul>`);
}

// Recados: texto livre de quem administra a aba, um por orixá (no banco é a "orientação"). Sem texto, não aparece.
const iconeCasa = () => `<span class="am-ico am-ico-casa" aria-hidden="true"><img src="${logoCasa()}" alt=""></span>`;
function blocoOrientacao(o) {
  const ed = ui.editando?.orixa === o.k ? ui.editando : null;
  if (ed) {
    const n = linhas(ed.texto);
    return `<form class="card am-bloco am-ori" id="f-amaci-ori" data-k="${o.k}" autocomplete="off">
      <div class="am-bloco-h">${iconeCasa()}<h3>Recados</h3></div>
      <textarea id="am-ori" rows="${ORIENTACAO_VISIVEIS}" maxlength="${ORIENTACAO_LETRAS}" placeholder="Escreva o recado para ${esc(NOME[o.k].nome)}.">${esc(ed.texto)}</textarea>
      <span class="muted am-conta">Cabem até ${ORIENTACAO_LINHAS} linhas (${ORIENTACAO_LETRAS} letras) · <span id="am-ori-n">${n}/${ORIENTACAO_LINHAS} linhas</span></span>
      <div class="row" style="justify-content:flex-end;gap:8px"><button type="button" class="btn" data-act="amoricancel">Cancelar</button><button class="btn primary" type="submit">Salvar</button></div>
    </form>`;
  }
  // Sem texto, o bloco não aparece; quem administra vê para poder escrever.
  if (!o.orientacao && !admin()) return '';
  const bt = admin() ? `<button class="btn link small" data-act="amoried">✎ ${o.orientacao ? 'Editar' : 'Escrever'}</button>` : '';
  return `<div class="am-recado">${iconeCasa()}<div class="am-recado-c"><div class="am-recado-h"><span>Recados</span>${bt}</div>
    ${o.orientacao ? `<p class="am-ori-txt">${esc(o.orientacao)}</p>` : '<p class="muted" style="margin:0">Sem recado: o bloco fica escondido para a corrente e os alunos.</p>'}</div></div>`;
}

export function render() {
  if (estado.amaci === null) { carregarAmaci(); return '<div class="loading">Carregando o amaci…</div>'; }
  const A = estado.amaci;
  if (A.erro) return `<div class="card"><p class="erro">${esc(A.erro)}</p><button class="btn" data-act="amrecarregar">Tentar de novo</button></div>`;
  let h = '<section class="panel am-tela">';
  const abas = subAbas();
  const aba = abas.some(([k]) => k === ui.aba) ? ui.aba : 'apostila';
  h += barraAbas(abas);
  if (aba === 'config') return h + abaConfig(A) + '</section>';
  if (aba === 'extra') return h + extra.render() + '</section>';
  const diaHoje = ehDiaDeAmaci(A);
  if (!A.orixas.length) {
    const quem = A.exAluno || turmaDosEx(A) ? 'ex-alunos' : `alunos ${A.turmaNome ? `da ${esc(A.turmaNome)}` : 'da sua turma'}`;
    const topo = diaHoje ? cardHoje(A) + cabecalho(A, '') : cabecalho(A, '') + cardHoje(A);
    return h + topo + cardPresenca(A) + `<p class="muted am-vazio">Nenhum orixá liberado ainda para os ${quem}.</p></section>`;
  }
  const libs = A.orixas.map((o) => o.k);
  const sel = libs.includes(ui.sel) ? ui.sel : ultimoLiberado(libs);
  const o = A.orixas.find((x) => x.k === sel);
  h += (diaHoje ? cardHoje(A) + cabecalho(A, sel) : cabecalho(A, sel) + cardHoje(A)) + cardPresenca(A);
  // Atalhos para as seções que este orixá tem.
  const secs = [[o.ervas.length, 'ervas', 'Ervas'], [o.velas.length, 'velas', 'Velas'], [o.pontos.length, 'ponto', 'Ponto Riscado'], [o.fatores?.length, 'fatores', 'Fatores']].filter(([n]) => n);
  h += `<div class="am-apostila">${blocoOrientacao(o)}`;
  if (secs.length > 1) h += `<nav class="am-atalhos" aria-label="Seções da apostila">${secs.map(([, id, t]) => `<button type="button" class="am-atalho" data-act="amir" data-id="${id}">${t}</button>`).join('')}</nav>`;
  if (o.ervas.length) h += bloco('ervas', 'Ervas', lista(o.ervas));
  if (o.velas.length) h += bloco('velas', 'Velas', lista(o.velas));
  h += blocoPontos(o);
  h += blocoFatores(o);
  h += '<p class="muted am-fonte">Fonte: Apostila Orixás da Casa do Pai João.</p></div>' + lightboxPonto();
  return h + '</section>';
}

// ---------- eventos ----------
// Recado: não deixa passar de 10 linhas e guarda o texto para um redesenho não apagar.
export function digitando(t) {
  const ls = t.value.split('\n');
  if (ls.length > ORIENTACAO_LINHAS) t.value = ls.slice(0, ORIENTACAO_LINHAS).join('\n');
  if (ui.editando) ui.editando.texto = t.value;
  const n = document.getElementById('am-ori-n');
  if (n) n.textContent = `${linhas(t.value)}/${ORIENTACAO_LINHAS} linhas`;
}

export async function enviar(form) {
  const k = form.dataset.k;
  const texto = document.getElementById('am-ori')?.value ?? '';
  if (await acaoAmaci('orientacao', { orixa: k, texto })) {
    ui.editando = null;
    avisar();
    toast('Recado salvo.');
  }
}

export const cliques = {
  ...cliquesEditar,
  ...cliquesPresenca,
  amsel(el) { if (!el.dataset.k) return; ui.sel = el.dataset.k; ui.editando = null; ui.ponto = null; avisar(); },
  amaba(el) { ui.aba = el.dataset.v; ui.editando = null; ui.ponto = null; avisar(); },
  amponto(el) {
    const src = el.dataset.src;
    ui.ponto = { src, leg: el.dataset.leg || '' };
    avisar();
    const dlg = document.getElementById('am-lb');
    if (dlg && !dlg.open) {
      dlg.addEventListener('close', () => {
        if (!ui.ponto) return;
        ui.ponto = null;
        avisar();
        document.querySelector(`.am-ponto-bt[data-src="${CSS.escape(src)}"]`)?.focus();
      }, { once: true });
      dlg.showModal();
    }
  },
  ampontofechar() {
    const src = ui.ponto?.src;
    ui.ponto = null;
    document.getElementById('am-lb')?.close();
    avisar();
    if (src) document.querySelector(`.am-ponto-bt[data-src="${CSS.escape(src)}"]`)?.focus();
  },
  ampontoparar() {},
  async amliberar(el) {
    const turma = (estado.amaci.turmas || []).find((x) => x.id === el.dataset.id);
    if (!turma) return;
    el.disabled = true;
    const orixas = ordenarOrixas([...turma.orixas, el.dataset.k]);
    if (await acaoAmaci('turma', { turmaId: turma.id, orixas })) toast(`${NOME[el.dataset.k].curto} liberado para a ${turma.nome}.`);
    else el.disabled = false;
  },
  amocultas() { ui.ocultas = !ui.ocultas; avisar(); },
  async amconcluir(el) {
    const turma = (estado.amaci.turmas || []).find((x) => x.id === el.dataset.id);
    if (!turma) return;
    const concluida = !turma.concluida;
    if (await acaoAmaci('concluir', { turmaId: turma.id, concluida })) {
      estado.amaciExtra = null;   // o calendário dos ex-alunos muda
      avisar();
      toast(concluida ? `${turma.nome} concluída: os alunos dela passam a ser ex-alunos.` : `${turma.nome} reaberta.`);
    }
  },
  async amocultar(el) {
    const turma = (estado.amaci.turmas || []).find((x) => x.id === el.dataset.id);
    if (!turma) return;
    const oculta = !turma.oculta;
    if (await acaoAmaci('ocultar', { turmaId: turma.id, oculta })) {
      ui.turmas.delete(turma.id);
      toast(oculta ? `${turma.nome} oculta desta lista.` : `${turma.nome} de volta à lista.`);
    }
  },
  amconfig() { ui.config = !ui.config; avisar(); },
  amturma(el) {
    const id = el.dataset.id;
    if (ui.turmas.has(id)) ui.turmas.delete(id); else ui.turmas.add(id);
    avisar();
  },
  amoried() {
    const k = ui.sel || ultimoLiberado(estado.amaci.orixas.map((x) => x.k));
    const o = estado.amaci.orixas.find((x) => x.k === k);
    ui.sel = k;
    ui.editando = { orixa: k, texto: o?.orientacao || '' };
    avisar();
  },
  amoricancel() { ui.editando = null; avisar(); },
  amrecarregar() { estado.amaci = null; avisar(); },
  ...extra.cliques,
};

export const mudancas = {
  ...mudancasPresenca,
  ...extra.mudancas,
  amescolher(t) { ui.sel = t.value; ui.editando = null; avisar(); },
  amescolha(t) { ui.escolha[t.dataset.id] = t.value; },
  async ampub(t) {
    if (await acaoAmaci('publicar', { publicada: t.checked })) toast(t.checked ? 'Aba Amaci visível para todos.' : 'Aba Amaci escondida: só quem administra vê.');
    else t.checked = !t.checked;
  },
  async amlib(t) {
    const turma = (estado.amaci.turmas || []).find((x) => x.id === t.dataset.id);
    if (!turma) return;
    const atual = new Set(turma.orixas);
    if (t.checked) atual.add(t.value); else atual.delete(t.value);
    if (!(await acaoAmaci('turma', { turmaId: turma.id, orixas: ordenarOrixas([...atual]) }))) t.checked = !t.checked;
  },
};
