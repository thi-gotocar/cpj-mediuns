// Tela "Eventos": o admin cadastra os eventos da casa (data "31/10", tipo, nome, presença e foto).
// Todos veem os dos próximos 7 dias no topo da aba Gira.

import { lerDataCurta, dataCurta, TIPOS_EVENTO, rotuloTipo } from '/shared/eventos.js';
import { estado, pode, acaoEventos, carregarEventosTipos, salvarEventoTipo, avisar } from '../estado.js';
import { ORIXAS } from '/shared/amaci.js';
import { api } from '../api.js';
import { abrirImagem, reduzirJpeg, base64 } from '../foto.js';
import { esc, toast, hoje, wd, ajustarRolagem } from '../util.js';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const U = () => (estado.evUi ||= { novo: null, editar: null, passados: false });
// Tipos cadastrados (carregados ao abrir o cadastro de eventos); antes de chegarem, os quatro de sempre.
const listaTipos = () => estado.eventosTipos?.tipos?.map((t) => [t.chave, t.nome]) || TIPOS_EVENTO;
const seletorTipo = (atual = 'evento', id) => `<label class="field ev-tipo">Tipo<select id="${id}" name="tipo">${listaTipos().map(([k, l]) => `<option value="${k}" ${k === atual ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
const dia = (d) => `${wd(d).replace(/^./, (c) => c.toUpperCase())} ${dataCurta(d)}`;

// ---------- Foto do evento: 'f:' enviada, 'g:' item das Compras, 'o:' ponto riscado ----------
const DESENHO = { oxossi: 'oxossi-2.png' };
export const desenhoOrixa = (k) => `/img/amaci/${DESENHO[k] || k + '.png'}`;
export function urlFotoEvento(ref, v) {
  const id = encodeURIComponent(ref.slice(2));
  return ref.startsWith('o:') ? desenhoOrixa(ref.slice(2))
    : ref.startsWith('g:') ? `/api/oferendas?lista=guiaFoto&id=${id}&v=${v}` : `/api/giras?lista=eventoFoto&id=${id}`;
}

// A escolha ainda não salva de cada formulário (chave: id do evento, '' no cadastro): { nova } | { ref, v }; sem escolha, a salva.
const escolhas = () => (U().fotos ||= {});
const refDe = (id) => escolhas()[id] || { ref: (id && (estado.eventos || []).find((e) => e.id === id)?.foto) || '' };
const urlDe = (f) => (f.nova ? `data:image/jpeg;base64,${f.nova}` : f.ref ? urlFotoEvento(f.ref, f.v) : '');

function campoFoto(id) {
  const f = refDe(id), url = urlDe(f), aberto = U().fotosApp === id;
  return `<div class="ev-foto"><span class="ev-foto-rot">Foto (opcional)</span>
    ${url ? `<img class="ev-foto-prev${f.ref?.startsWith('o:') ? ' desenho' : ''}" src="${url}" alt="Foto do evento">` : ''}
    <div class="ev-foto-bts"><label class="btn small">📷 ${url ? 'Trocar' : 'Enviar foto'}<input type="file" accept="image/*" data-act="evfoto" data-id="${id}" hidden></label>
      <button type="button" class="btn small" data-act="evfotosapp" data-id="${id}" aria-expanded="${aberto}">🖼️ Fotos do app</button>
      ${url ? `<button type="button" class="btn small" data-act="evfotoescolher" data-id="${id}" data-ref="">Tirar foto</button>` : ''}</div>
    ${aberto ? grade(id, f) : ''}</div>`;
}

function grade(id, atual) {
  const L = U().fotosLista;
  const grupo = (tit, itens, desenho) => (itens.length ? `<h4 class="ev-foto-tit">${tit}</h4><div class="ev-foto-grade">${itens.map((x) => `<button type="button" class="ev-foto-i${desenho ? ' desenho' : ''}" data-act="evfotoescolher" data-id="${id}" data-ref="${x.ref}" data-v="${x.v || ''}" aria-pressed="${!atual.nova && atual.ref === x.ref}"><img src="${urlFotoEvento(x.ref, x.v)}" alt="" loading="lazy"><span>${esc(x.nome || '')}</span></button>`).join('')}</div>` : '');
  return `<div class="ev-foto-app">${!L ? '<p class="muted">Carregando…</p>' : grupo('De outros eventos', L.eventos) + grupo('Da aba Compras', L.compras)}
    ${grupo('Pontos riscados', ORIXAS.map((o) => ({ ref: 'o:' + o.k, nome: o.curto })), true)}</div>`;
}

async function enviarFoto(id, arquivo) {
  try {
    const { blob } = await reduzirJpeg(await abrirImagem(arquivo), { lado: 1000, max: 200 * 1024, passo: 0.1 });
    escolhas()[id] = { nova: await base64(blob) };
    U().fotosApp = null;
  } catch (e) { toast(e.message === 'foto grande demais' ? 'Foto grande demais.' : 'Não foi possível abrir essa foto.'); }
  avisar();
}

// "Pedir presença ou falta": a escolha ainda não salva fica em U().pres (o rascunho do formulário não guarda caixinha).
const presDe = (id) => { const p = U().pres?.[id]; return p === undefined ? !!(id && (estado.eventos || []).find((e) => e.id === id)?.presenca) : p; };
const campoPresenca = (id) => `<label class="ev-pres"><input type="checkbox" name="presenca" data-act="evpres" data-id="${id}" ${presDe(id) ? 'checked' : ''}>
    <span><b>Pedir presença ou falta</b><small class="muted">A corrente marca ✓ presença ou ✕ falta no card 📅 Eventos, até o dia do evento. No amaci isso já vem sempre (Vou / Não vou).</small></span></label>`;

// Os campos do cadastro e da edição (iguais nos dois): cada um com o rótulo em cima e, quando ajuda, uma dica embaixo.
function campos(e, p) {
  return `<label class="field ev-data">Data<input type="text" id="${p}-data" name="data" inputmode="numeric" maxlength="10" data-mascara="data" required ${e ? `value="${dataCurta(e.data)}/${e.data.slice(0, 4)}"` : ''} placeholder="31/10"><small class="ev-campo-dica">Dia e mês: 3110 vira 31/10</small></label>
    ${seletorTipo(e ? e.tipo : estado.evUi?.ultimoTipo, `${p}-tipo`)}
    <label class="field ev-nome-campo">Nome<input type="text" id="${p}-nome" name="nome" maxlength="120" required ${e ? `value="${esc(e.nome)}"` : ''} placeholder="Ex.: Festa de Iemanjá"></label>
    ${campoPresenca(e ? e.id : '')}
    ${campoFoto(e ? e.id : '')}`;
}

// Editar: o formulário entra no lugar da linha, numa caixa com moldura e título, para ficar claro qual evento está
// sendo alterado; todos os campos podem mudar.
function linha(e, editar) {
  const u = U();
  if (editar && u.editar === e.id) {
    return `<form id="f-evento-ed" class="ev-form ev-caixa ev-editando" data-rascunho data-id="${e.id}" autocomplete="off">
      <div class="ev-caixa-cab"><h4 class="ev-caixa-tit"><span aria-hidden="true">✏️</span> Editando evento</h4><span class="muted ev-caixa-orig">${dia(e.data)} · ${esc(e.nome)}</span></div>
      <p class="muted ev-caixa-nota">Você pode mudar a data, o tipo, o nome, a presença e a foto.</p>
      ${campos(e, 'eved')}
      <span class="row ev-bts"><button class="btn primary" type="submit">Salvar alterações</button><button class="btn" type="button" data-act="evcancelar">Cancelar</button></span></form>`;
  }
  const conf = estado.confirm === 'ev:' + e.id;
  const marcas = `${e.presenca ? '<span class="ev-marca" title="Pede presença ou falta"><span aria-hidden="true">🙋</span> Presença</span>' : ''}${e.foto ? '<span class="ev-marca" title="Tem foto"><span aria-hidden="true">📷</span> Foto</span>' : ''}`;
  return `<div class="ev-l${e.data === hoje() ? ' hoje' : ''}${u.editar && u.editar !== e.id ? ' ev-outro' : ''}"><span class="ev-dia">${dia(e.data)}</span><span class="ev-nome">${esc(e.nome)} <span class="evs-tipo ${e.tipo || 'evento'}">${esc(rotuloTipo(e))}</span>${marcas}</span>
    ${editar ? `<span class="ev-acts"><button class="btn small" data-act="eveditar" data-id="${e.id}"><span aria-hidden="true">✏️</span> Editar</button>
      ${conf ? `<button class="btn small danger" data-act="evexcluir" data-id="${e.id}">Confirmar</button>` : `<button class="btn small" data-act="askdel" data-k="ev:${e.id}">Excluir</button>`}</span>` : ''}</div>`;
}

// Um mês dentro do bloco "Eventos cadastrados": começa minimizado; tocar no nome expande.
function blocoMes(chave, lista, editar) {
  const [a, m] = chave.split('-');
  const aberto = (U().meses ||= new Set()).has(chave);
  return `<div class="ev-mes"><button class="ev-mes-h dobra" data-act="evmes" data-k="${chave}" aria-expanded="${aberto}"><b>${MESES[Number(m) - 1]}</b> <span class="muted ev-ano">${a}</span><span class="count">${lista.length} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>
    ${aberto ? `<div class="ev-lista">${lista.map((e) => linha(e, editar)).join('')}</div>` : ''}</div>`;
}

// Blocos de eventos (no card 📅 Eventos da aba Geral, pelo ＋ Evento do root): 1) cadastrar evento (admin); 2) eventos cadastrados, por mês.
// Os dois começam minimizados. Na lista aparecem até 3 meses; o resto rola dentro do bloco.
// embutido: dentro de um bloco que já abre e fecha (o card da Geral), os dois vêm abertos, sem card próprio.
export function blocosEventos(embutido = false) {
  const editar = pode('usuarios:gerenciar');   // só o admin root (o servidor confere)
  if (editar && estado.eventosTipos === null) { estado.eventosTipos = undefined; carregarEventosTipos(); }
  const evs = estado.eventos || [];
  const u = U();
  const fim = embutido ? '' : '</div>';
  let h = '';
  if (editar) {
    const aberto = embutido || !!u.novo;
    h += `${embutido ? '' : `<div class="card adm"><button class="grp-h dobra" data-act="evnovo" aria-expanded="${aberto}"><h2>＋ Cadastrar evento</h2><span class="count"><span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`}
      ${aberto ? `<form id="f-evento" class="ev-form ev-caixa ev-novo" data-rascunho autocomplete="off">
        <h4 class="ev-caixa-tit"><span aria-hidden="true">＋</span> Novo evento</h4>
        ${campos(null, 'ev')}
        <span class="row ev-bts"><button class="btn primary" type="submit">Cadastrar evento</button></span>
        <p class="muted ev-dica">Sem o ano, vale o deste ano (se a data já passou há mais de 2 meses, fica para o ano que vem); para outro ano, continue digitando (31/10/2027).</p></form>` : ''}${fim}`;
  }
  const aberto = embutido || !!u.lista;
  h += embutido ? `<div class="ev-sec-h"><h3 class="root-sub">📅 Eventos cadastrados</h3><span class="count">${evs.length}</span></div>` : `<div class="card"><button class="grp-h dobra" data-act="evlista" aria-expanded="${aberto}"><h2>📅 Eventos cadastrados</h2><span class="count">${evs.length} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;
  if (!aberto) return h + fim;
  if (!evs.length) return h + '<p class="muted" style="margin:0">Nenhum evento cadastrado.</p>' + fim;
  // O mês atual e os próximos em cima; os que já passaram, no fim (escondidos).
  const mesAtual = hoje().slice(0, 7);
  const porMes = {};
  evs.forEach((e) => { (porMes[e.data.slice(0, 7)] ||= []).push(e); });
  const chaves = Object.keys(porMes);
  const futuros = chaves.filter((k) => k >= mesAtual).sort();
  const passados = chaves.filter((k) => k < mesAtual).sort().reverse();
  h += `<div class="rolar3" data-rolar="3">${futuros.map((k) => blocoMes(k, porMes[k], editar)).join('')}${u.passados ? passados.map((k) => blocoMes(k, porMes[k], editar)).join('') : ''}</div>`;
  if (!futuros.length && !u.passados) h += '<p class="muted" style="margin:0">Nenhum evento daqui para frente.</p>';
  if (passados.length) h += `<button class="btn link small" data-act="evpassados">${u.passados ? '▾ Esconder meses anteriores' : `▸ Meses anteriores (${passados.length})`}</button>`;
  return h + fim;
}

// Tipos de evento (no cadastro de eventos da aba Geral): o root cria e edita o nome, os perfis e as turmas de
// alunos que veem. A turma marcada vê mesmo com o perfil Alunos desmarcado.
function formTipo(t) {
  const { turmas = [], perfis = [] } = estado.eventosTipos || {};
  const marcadas = new Set(t?.turmas || []);
  // Tipo novo: começa com a corrente e os admins; Alunos, Ex-alunos e Consulentes o root marca.
  const veem = new Set(t ? t.perfis || [] : perfis.map((x) => x.chave).filter((k) => !['aluno', 'ex_aluno', 'consulente'].includes(k)));
  const caixas = (nome, legenda, itens) => (itens.length ? `<fieldset class="evt-turmas"><legend>${legenda}</legend>${itens.map(([v, rotulo, on]) => `<label class="evt-ck"><input type="checkbox" name="${nome}" value="${v}" ${on ? 'checked' : ''}> ${esc(rotulo)}</label>`).join('')}</fieldset>` : '');
  const escolha = caixas('perfil', 'Perfis que veem', perfis.map((x) => [x.chave, x.nome, veem.has(x.chave)]))
    + caixas('turma', 'Só algumas turmas (veem mesmo sem marcar Alunos acima)', turmas.map((x) => [x.id, x.nome, marcadas.has(x.id)]));
  return `<form id="f-evtipo" class="ev-form" data-chave="${t?.chave || ''}" autocomplete="off">
    <label class="field grow">Nome do tipo<input type="text" name="nome" maxlength="40" required value="${esc(t?.nome || '')}" placeholder="Ex.: Festa"></label>
    ${escolha}
    <span class="row ev-bts"><button class="btn small primary" type="submit">${t ? 'Salvar' : 'Criar tipo'}</button><button class="btn small" type="button" data-act="evtipocancelar">Cancelar</button></span></form>`;
}

function quemVe(t) {
  const { turmas = [], perfis = [] } = estado.eventosTipos || {};
  const nomes = (l) => l.map((x) => x.nome).join(', ');
  const sim = perfis.filter((x) => t.perfis?.includes(x.chave)), nao = perfis.filter((x) => !t.perfis?.includes(x.chave));
  const quem = !nao.length ? 'Todos os perfis' : !sim.length ? 'Só o Admin root' : nao.length < sim.length ? `Todos, menos ${nomes(nao)}` : nomes(sim);
  const daTurma = nomes(turmas.filter((x) => t.turmas.includes(x.id)));
  return quem + (daTurma ? ` · Turmas: ${daTurma}` : '');
}

// Os quatro de sempre não têm Excluir (o app usa as chaves); o servidor também recusa tipo com eventos.
function botaoExcluirTipo(t) {
  if (TIPOS_EVENTO.some(([k]) => k === t.chave)) return '';
  return estado.confirm === 'evt:' + t.chave
    ? `<button class="btn small danger" data-act="evtipoexcluir" data-k="${t.chave}">Confirmar</button>`
    : `<button class="btn small" data-act="askdel" data-k="evt:${t.chave}">Excluir</button>`;
}

export function blocoTipos() {
  if (!pode('usuarios:gerenciar')) return '';
  const u = U();
  const et = estado.eventosTipos;
  // Começa minimizado; tocar no título expande e recolhe.
  const aberto = !!u.tipos;
  let h = `<button class="grp-h dobra ev-sec-h" data-act="evtipos" aria-expanded="${aberto}"><h3 class="root-sub">🏷️ Tipos de evento</h3>
    <span class="count">${et ? et.tipos.length : ''} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;
  if (!aberto) return h;
  if (!et) return h + '<p class="muted" style="margin:0">Carregando…</p>';
  h += '<p class="muted evt-nota">Toque em Editar para escolher os perfis e as turmas de alunos que veem cada tipo. O Admin root vê todos.</p>';
  h += `<div class="ev-lista">${et.tipos.map((t) => (u.tipoEd === t.chave ? formTipo(t)
    : `<div class="ev-l evt-l"><span class="ev-nome"><span class="evs-tipo ${t.chave}">${esc(t.nome)}</span></span><span class="muted evt-quem">${esc(quemVe(t))}</span>
      <span class="ev-acts"><button class="btn small" data-act="evtipoeditar" data-k="${t.chave}">Editar</button>${botaoExcluirTipo(t)}</span></div>`)).join('')}</div>`;
  h += u.tipoEd === '' ? formTipo(null) : '<button class="btn small" data-act="evtiponovo">＋ Novo tipo</button>';
  return h;
}

export async function enviarTipo(form) {
  const nome = form.elements.nome.value.replace(/\s+/g, ' ').trim();
  if (!nome) { toast('Digite o nome do tipo.'); form.elements.nome.focus(); return; }
  const chave = form.dataset.chave || '';
  const marcados = (campo) => [...form.querySelectorAll(`input[name="${campo}"]:checked`)].map((x) => x.value);
  // Sem a lista de perfis na tela (não carregou), o servidor deixa os do tipo como estão.
  const perfis = form.querySelector('input[name="perfil"]') ? { perfis: marcados('perfil') } : {};
  if (await salvarEventoTipo({ chave, nome, turmas: marcados('turma'), ...perfis })) {
    U().tipoEd = null;
    toast(chave ? 'Tipo alterado.' : 'Tipo criado.');
    avisar();
  }
}

export function render() {
  return `<section class="panel">${blocosEventos()}</section>`;
}

export { mascaraData } from '../util.js';

export const cliques = {
  evnovo(el) { U().novo = el.getAttribute('aria-expanded') !== 'true'; avisar(); if (U().novo) document.getElementById('ev-data')?.focus(); },
  evmes(el) {
    const s = (U().meses ||= new Set());
    if (s.has(el.dataset.k)) s.delete(el.dataset.k); else s.add(el.dataset.k);
    avisar();
    setTimeout(ajustarRolagem, 0);
  },
  evlista(el) { U().lista = el.getAttribute('aria-expanded') !== 'true'; avisar(); },
  eveditar(el) { const u = U(); delete escolhas()[el.dataset.id]; delete (u.pres ||= {})[el.dataset.id]; u.editar = el.dataset.id; avisar(); document.getElementById('eved-nome')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); },
  evcancelar() { const u = U(); delete escolhas()[u.editar]; delete (u.pres ||= {})[u.editar]; u.editar = null; avisar(); },
  // A lista é buscada a cada vez que abre (as fotos das Compras e dos eventos mudam).
  async evfotosapp(el) {
    const u = U();
    u.fotosApp = u.fotosApp === el.dataset.id ? null : el.dataset.id;
    avisar();
    if (u.fotosApp === null) return;
    try { u.fotosLista = await api('GET', '/giras?lista=eventosFotos'); } catch (e) { u.fotosLista ||= { eventos: [], compras: [] }; toast(e.message); }
    avisar();
  },
  evfotoescolher(el) { escolhas()[el.dataset.id] = { ref: el.dataset.ref, v: el.dataset.v }; U().fotosApp = null; avisar(); },
  evpassados() { U().passados = !U().passados; avisar(); },
  evtipos() { U().tipos = !U().tipos; avisar(); },
  evtiponovo() { U().tipoEd = ''; avisar(); },
  evtipoeditar(el) { U().tipoEd = el.dataset.k; avisar(); },
  evtipocancelar() { U().tipoEd = null; avisar(); },
  async evtipoexcluir(el) { estado.confirm = null; if (await salvarEventoTipo({ chave: el.dataset.k }, 'excluirEventoTipo')) toast('Tipo excluído.'); },
  async evexcluir(el) { estado.confirm = null; if (await acaoEventos('excluirEvento', { id: el.dataset.id })) toast('Evento excluído.'); },
};

export const mudancas = {
  evfoto(t) { const f = t.files?.[0], id = t.dataset.id; t.value = ''; if (f) enviarFoto(id, f); },
  evpres(t) { (U().pres ||= {})[t.dataset.id] = t.checked; },
};

// Cadastrar (f-evento) ou salvar a edição (f-evento-ed).
export async function enviar(form) {
  const data = lerDataCurta(form.elements.data.value, hoje());
  const nome = form.elements.nome.value.replace(/\s+/g, ' ').trim();
  if (!data) { toast('Data inválida. Use o formato 31/10.'); form.elements.data.focus(); return; }
  if (!nome) { toast('Digite o nome do evento.'); form.elements.nome.focus(); return; }
  const id = form.dataset.id || '';
  const tipo = form.elements.tipo.value;
  if (!id) U().ultimoTipo = tipo;
  const f = escolhas()[id];
  const presenca = !!form.elements.presenca?.checked;
  if (await acaoEventos('evento', { id, data, nome, tipo, presenca, ...(!f ? {} : f.nova ? { fotoNova: f.nova } : { foto: f.ref }) })) {
    delete escolhas()[id];
    delete (U().pres ||= {})[id];
    U().fotosApp = null;
    if (id) { U().editar = null; toast('Evento alterado.'); avisar(); return; }
    toast(`Evento cadastrado para ${dataCurta(data)}/${data.slice(0, 4)}.`);
    const d = document.getElementById('ev-data');
    const n = document.getElementById('ev-nome');
    if (d && n) { d.value = ''; n.value = ''; avisar(); document.getElementById('ev-data')?.focus(); }
  }
}
