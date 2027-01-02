// Sub-aba "Iemanjá" de Oferendas e as criadas no modelo dela (ui.abaId): as oferendas (grupos) do evento, o sorteio das pessoas e o histórico dos eventos.

import { estado, avisar, acaoIemanja } from '../estado.js';
import { esc, toast } from '../util.js';
import { ORIXAS } from '/shared/regras.js';
import { NOMES_ENTIDADES, LISTA_CURIMBA, porListaIemanja, itensPendentes } from '/shared/iemanja.js';
import { dataBR, faixaPct, qtdTxt, qtdAntes, situacao, arred, passoLevar, responsaveisItem } from '/shared/oferendas.js';
import { U, Dia, camposItem, listaItens, blocoDetalhes, salvarDetalhes } from './oferendaComum.js';
import { ICONE_WHATS } from './giraComum.js';
import { cardFesta, enviar as enviarFesta, cliques as cliquesFesta, mudancas as mudancasFesta } from './festaIemanja.js';
import { ui, val, comoAdmin, souRoot, seta, moeda, icone, nomeGrupo, categoriasDe, TODOS_GRUPO, itensDe, temItemNo, paraCompartilhar, sitFesta, seloFesta, grupoDe, eventosDaAba, eventoAberto, itemDe } from './iemanjaComum.js';
import { janelaTodas, janelaEscolha, janelaPresenca, janelaItens, janelaResumo, cliquesCompartilhar } from './iemanjaCompartilhar.js';
import { blocoTransporte, formTransporte, cliquesTransporte } from './iemanjaTransporte.js';

function opcoesNome(atual) {
  const op = (n) => `<option ${n === atual ? 'selected' : ''}>${esc(n)}</option>`;
  return `<option value="">— escolha —</option><optgroup label="Orixás">${ORIXAS.map(op).join('')}</optgroup><optgroup label="Entidades">${NOMES_ENTIDADES.map(op).join('')}</optgroup>`;
}

// Todas as pessoas dos cadastros, separadas por lista, para os combos de associar e adicionar.
function opcoesPessoas(C, ja = new Set()) {
  const listas = [['Corrente', C.corrente], ['Curimba', C.curimba], ...C.turmas.map((t) => [t.nome, t.pessoas]), ['Alunos sem turma', C.semTurma]];
  return listas.map(([titulo, l]) => {
    const livres = l.filter((p) => !ja.has(p.chave));
    return livres.length ? `<optgroup label="${esc(titulo)}">${livres.map((p) => `<option value="${esc(p.chave)}">${esc(p.nome)}</option>`).join('')}</optgroup>` : '';
  }).join('');
}

// Vai / Não vai de uma pessoa do grupo: botões para quem pode marcar (admin do evento ou a própria pessoa);
// os outros só leem a resposta.
function respostaVai(g, m, pode) {
  if (!pode) return m.vai == null ? '' : `<small class="st-med ${m.vai ? 'pago' : 'nao_vai'}">${m.vai ? 'Vai' : 'Não vai'}</small>`;
  const bt = (v, ico, rotulo) => `<button class="btn small iem-vai ${v ? 'sim' : 'nao'}" data-act="iemvai" data-g="${g.id}" data-c="${esc(m.chave)}" data-v="${v ? 1 : 0}" aria-pressed="${m.vai === v}" aria-label="${rotulo}: ${esc(m.nome)}" title="${rotulo}"><span aria-hidden="true">${ico}</span></button>`;
  return bt(true, '👍', 'Vai') + bt(false, '👎', 'Não vai');
}

// Pessoas do grupo separadas por lista (Corrente, Curimba, cada turma), uma pessoa por linha.
// Tocar no subtítulo da lista minimiza e expande. Associar e trocar pessoas ficam no bloco ADMIN ROOT (só o root).
function blocoPessoas(g, ev, adm) {
  const k = 'p:' + g.id;
  const retira = adm && !ev.encerradoEm;
  const eu = estado.iemanja.eu?.chave;
  // Admin: borda verde-limão em quem já escolheu item para levar nesta oferenda; vermelha em quem ainda não tem.
  const temItem = (m) => temItemNo(g, m.chave);
  // ❗ só em quem tem item pendente: cheio se não vai; só o contorno se ainda não confirmou.
  const alerta = (m) => {
    const semResposta = m.vai == null;
    if (m.vai === true || !itensPendentes(g.itens, m.chave).length) return '';
    const rotulo = semResposta ? 'ainda não confirmou e tem item pendente' : 'não vai e tem item pendente';
    return `<button class="iem-alerta${semResposta ? ' sem-resposta' : ''}" data-act="iemalerta" data-g="${g.id}" data-c="${esc(m.chave)}" aria-label="${esc(m.nome)} ${rotulo}: ver detalhes" title="Ver detalhes">!</button>`;
  };
  // Quem não vai não mostra a pendência da festa (o Pago continua).
  const festa = (m) => (adm && !ev.encerradoEm && (m.vai !== false || sitFesta(m.chave) === 'pago') ? seloFesta(m.chave) : '');
  const pessoa = (m) => `<div class="iem-p${adm ? (temItem(m) ? ' com-item' : ' sem-item') : ''}" ${adm ? `title="${temItem(m) ? 'Já escolheu item' : 'Ainda sem item'}"` : ''}>${alerta(m)}<span class="iem-p-nome">${esc(m.nome)}${festa(m)}</span>${respostaVai(g, m, !ev.encerradoEm && (adm || m.chave === eu))}${retira ? `<button class="btn small iem-x" data-act="iemretirar" data-g="${g.id}" data-c="${esc(m.chave)}" aria-label="Retirar ${esc(m.nome)} do grupo">✕</button>` : ''}</div>`;
  const listas = porListaIemanja(g.membros).map(([lista, ms]) => {
    const kl = `pl:${g.id}:${lista}`;   // presente = minimizada
    const min = ui.abertos.has(kl);
    return `<div class="iem-pg-l"><button class="iem-pg-t dobra" data-act="iemdobra" data-k="${esc(kl)}" aria-expanded="${!min}">${esc(lista)} <span>· ${ms.length}</span> <span class="seta" aria-hidden="true">${min ? '▸' : '▾'}</span></button>${min ? '' : `<div class="iem-pg-linhas">${ms.map(pessoa).join('')}</div>`}</div>`;
  }).join('');
  return `<div class="iem-mini"><button class="iem-itens-bt" data-act="iemdobra" data-k="${k}" aria-expanded="${ui.abertos.has(k)}"><span><span aria-hidden="true">👥</span> Pessoas do grupo <span class="iem-itens-n">${g.membros.length}</span></span><span class="iem-itens-acao">${ui.abertos.has(k) ? 'Fechar ▾' : 'Ver pessoas ▸'}</span></button>
    ${ui.abertos.has(k) ? (listas ? `${adm ? `<button class="btn wa-bt" data-act="iemimgpresenca" data-g="${g.id}"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> Enviar imagem</button>` : ''}<div class="iem-pg">${listas}</div>` : '<p class="muted" style="margin:0">Ninguém no grupo ainda.</p>') : ''}</div>`;
}

function cardGrupo(ev, g, adm) {
  const k = 'g:' + g.id;
  const aberto = g.abre && ui.abertos.has(k);
  const C = estado.iemanja.candidatos;
  const ed = ui.edit?.id === ev.id ? ui.edit.grupos[g.id] : null;
  const info = `<span class="iem-tit"><b>${esc(nomeGrupo(g))}</b><small class="muted">${g.responsavel ? esc(g.responsavel) : 'Sem responsável'}</small></span><span class="of-res ${faixaPct(g.pct)} iem-pct"><b>${g.pct}%</b></span>`;
  const cab = g.abre
    ? `<button class="grp-h dobra iem-cab" data-act="iemdobra" data-k="${k}" aria-expanded="${aberto}">${info}${seta(k)}</button>`
    : `<div class="grp-h iem-cab">${info}</div>`;
  const responsaveis = [...(C?.corrente || []), ...(C?.curimba || [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const edicao = ed ? `<div class="iem-ed"><label class="field">Orixá ou entidade<select data-act="iemnome" data-id="${g.id}">${opcoesNome(ed.nome)}</select></label>
    <label class="field">Responsável<select data-act="iemresp" data-id="${g.id}" ${souRoot() ? '' : 'disabled'}><option value="">— nenhum —</option>${responsaveis.map((p) => `<option value="${p.pessoaId}" ${p.pessoaId === ed.responsavelId ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label></div>` : '';
  if (!aberto) return `<div class="card iem-grupo" id="iem-g-${g.id}">${cab}${edicao}</div>`;
  const barra = g.itens.length ? `<div class="of-pct ${faixaPct(g.pct)}"><div class="of-pct-h"><b>${g.pct}%</b> <span class="muted">dos itens com responsável</span></div><div class="of-pct-barra" role="img" aria-label="${g.pct}% dos itens com responsável"><span style="width:${g.pct}%"></span></div></div>` : '';
  const pode = adm && !ev.encerradoEm;
  // Admin registra a doação só de quem é do grupo.
  const opcoesDoador = (ja) => g.membros.filter((m) => !ja.has(m.chave)).map((m) => `<option value="${esc(m.chave)}">${esc(m.nome)}</option>`).join('');
  // Itens: começam minimizados; tocar no título abre e fecha.
  const ki = 'i:' + g.id;
  const itensAbertos = ui.abertos.has(ki);
  const itens = `<div class="ofg-sec"><button class="iem-itens-bt" data-act="iemdobra" data-k="${ki}" aria-expanded="${itensAbertos}"><span><span aria-hidden="true">📦</span> Itens <span class="iem-itens-n">${g.itens.length}</span></span><span class="iem-itens-acao">${itensAbertos ? 'Fechar ▾' : 'Ver itens ▸'}</span></button>${!itensAbertos ? '' : g.itens.length ? listaItens(itensDe(g), { p: 'iem', eu: estado.iemanja.eu, admin: pode, ref: ev, semEntrega: true, podeDoar: !ev.encerradoEm && g.meu, opcoesDoador, categorias: categoriasDe(ev), chave: g.id, todosRotulo: TODOS_GRUPO, todosN: g.membros.length }) : '<p class="muted" style="margin:0">Nenhum item ainda.</p>'}</div>`;
  const novoItem = pode ? `<details class="of-novo"${U().novoItem === g.id ? ' open' : ''}><summary>+ Adicionar item</summary>
      <form class="row" data-form="iemitem" data-of="${g.id}" autocomplete="off">${camposItem(ui.rascunho[g.id], categoriasDe(ev), TODOS_GRUPO, true)}<button class="btn primary" type="submit">Adicionar</button></form></details>` : '';
  // Os botões de WhatsApp (Lista de pessoas / Lista de itens) ficam em ⚙️ Configurações, escolhendo a oferenda.
  // Excluir grupo fica oculto por enquanto (a ação continua no servidor).
  return `<div class="card iem-grupo" id="iem-g-${g.id}">${cab}${edicao}${barra}${novoItem}${itens}${blocoPessoas(g, ev, adm)}</div>`;
}

function listaSorteio(k, titulo, pessoas, presos, fora) {
  const lista = pessoas.filter((p) => !presos.has(p.chave));
  const kk = 's:' + k;
  const dentro = lista.filter((p) => !fora.has(p.chave)).length;
  return `<div class="iem-mini"><button class="grp-h dobra" data-act="iemdobra" data-k="${kk}" aria-expanded="${ui.abertos.has(kk)}"><h3>${esc(titulo)}</h3><span class="count">${dentro} ${seta(kk)}</span></button>
    ${ui.abertos.has(kk) ? `<div class="iem-lista">${lista.map((p) => `<div class="iem-p ${fora.has(p.chave) ? 'fora' : ''}"><span>${esc(p.nome)}</span><button class="btn small" data-act="iemfora" data-c="${esc(p.chave)}" data-v="${fora.has(p.chave) ? '0' : '1'}" aria-label="${fora.has(p.chave) ? 'Voltar' : 'Tirar'} ${esc(p.nome)} do sorteio">${fora.has(p.chave) ? '↺' : '✕'}</button></div>`).join('') || '<p class="muted" style="margin:0">Ninguém nesta lista.</p>'}</div>` : ''}</div>`;
}

// Totais do sorteio: quem já está num grupo e quem das listas do sorteio (corrente e as ligadas) ficou sem grupo.
// Tocar em "sem grupo" mostra os nomes, por lista.
function totaisSorteio(ev, C, presos, fora, ativas) {
  const listas = [['Corrente', C.corrente], ...(ativas.has(LISTA_CURIMBA) ? [['Curimba', C.curimba]] : []), ...C.turmas.filter((t) => ativas.has(t.id)).map((t) => [t.nome, t.pessoas])];
  const vistos = new Set();
  const sem = listas.map(([nome, ps]) => [nome, ps.filter((p) => !presos.has(p.chave) && !vistos.has(p.chave) && vistos.add(p.chave))]).filter(([, ps]) => ps.length);
  const nSem = sem.reduce((n, [, ps]) => n + ps.length, 0);
  const k = 'semgrupo';
  const aberto = ui.abertos.has(k) && nSem;
  return `<div class="iem-tot"><div class="iem-tot-n"><b>${presos.size}</b><span>em grupos</span></div>
      <button class="iem-tot-n sem" data-act="iemdobra" data-k="${k}" aria-expanded="${!!aberto}" ${nSem ? '' : 'disabled'}><b>${nSem}</b><span>sem grupo ${nSem ? seta(k) : ''}</span></button></div>
    ${aberto ? `<div class="iem-semg">${sem.map(([nome, ps]) => `<div class="iem-pg-l"><h4 class="iem-pg-t">${esc(nome)} <span>· ${ps.length}</span></h4>
      <div class="iem-pg-nomes">${ps.map((p) => `<div class="iem-p ${fora.has(p.chave) ? 'fora' : ''}"><span>${esc(p.nome)}</span>${fora.has(p.chave) ? '<small class="muted">fora do sorteio</small>' : ''}</div>`).join('')}</div></div>`).join('')}</div>` : ''}`;
}

function blocoSorteio(ev) {
  const C = estado.iemanja.candidatos;
  if (!C) return '';
  const k = 'sorteio';
  // Bloco ADMIN ROOT (só o root vê), com borda roxa: ⚙️ Configuração evento. Cada função vem minimizada.
  const cab = `<button class="grp-h dobra" data-act="iemdobra" data-k="${k}" aria-expanded="${ui.abertos.has(k)}"><h2><span aria-hidden="true">⚙️</span> Configuração evento</h2><span class="count">${seta(k)}</span></button>`;
  if (!ui.abertos.has(k)) return `<div class="card adm root iem-sorteio iem-root">${cab}</div>`;
  const presos = new Set(ev.grupos.flatMap((g) => g.membros.map((m) => m.chave)));
  const fora = new Set(ev.fora);
  const ativas = new Set(ev.listas);
  const chip = (valor, nome) => `<label class="chip"><input type="checkbox" data-act="iemlista" value="${esc(valor)}" ${ativas.has(valor) ? 'checked' : ''}> ${esc(nome)}</label>`;
  const escolha = `<div class="ofg-sec"><span class="ofg-tit">Listas no sorteio</span><div class="iem-chips">${chip(LISTA_CURIMBA, 'Curimba')}${C.turmas.map((t) => chip(t.id, t.nome)).join('')}</div></div>`;
  const listas = listaSorteio('corrente', 'Corrente', C.corrente, presos, fora)
    + (ativas.has(LISTA_CURIMBA) ? listaSorteio('curimba', 'Curimba', C.curimba, presos, fora) : '')
    + C.turmas.filter((t) => ativas.has(t.id)).map((t) => listaSorteio(t.id, t.nome, t.pessoas, presos, fora)).join('');
  // Depois que alguém assumiu um item, o sorteio não se cancela mais (o servidor também recusa).
  const travado = ev.grupos.some((g) => g.itens.some((i) => i.doacoes.length));
  const botao = ev.sorteado
    ? `<div class="cp-bts iem-uma"><button class="btn" data-act="iemjanela" data-t="cancelar" ${travado ? 'disabled' : ''}>${icone('✕', 'Cancelar sorteio')}</button></div>
      ${travado ? '<p class="muted iem-trava">Já há itens assumidos nos grupos: o sorteio não pode mais ser cancelado.</p>' : ''}`
    : `<div class="cp-bts iem-uma"><button class="btn primary" data-act="iemjanela" data-t="sortear">${icone('🎲', 'Sortear')}</button></div>`;
  // As listas de pessoas ficam em ADMIN OFERENDAS (Lista de pessoas, escolhendo a oferenda).
  const secao = (kk, ico, titulo, extra, corpo) => {
    const a = ui.abertos.has(kk);
    return `<div class="iem-sec"><button class="iem-sec-h" data-act="iemdobra" data-k="${kk}" aria-expanded="${a}"><span><span aria-hidden="true">${ico}</span> ${titulo}</span><span class="iem-sec-x">${extra ? `<small>${extra}</small> ` : ''}${a ? '▾' : '▸'}</span></button>${a ? `<div class="iem-sec-c">${corpo}</div>` : ''}</div>`;
  };
  const transportes = ev.transportes || [];
  return `<div class="card adm root iem-sorteio iem-root">${cab}
    ${secao('rs:sorteio', '🎲', 'Sorteio', ev.sorteado ? 'realizado' : 'a fazer', (ev.sorteado ? '' : escolha + listas) + botao)}
    ${secao('rs:cat', '🏷️', 'Categorias', String(categoriasDe(ev).length), blocoCategorias(ev))}
    ${secao('rs:assoc', '＋', 'Associar pessoa a uma oferenda', '', blocoAssociar(ev))}
    ${secao('rs:troca', '⇄', 'Trocar pessoas de oferenda', '', blocoTrocar(ev))}
    ${secao('rs:excluir', '🗑️', 'Excluir oferenda ou transporte', '', blocoExcluir(ev, transportes))}
    ${secao('rs:novo', '＋', 'Novo evento', '', `<div class="cp-bts iem-uma"><button class="btn" data-act="iemnovoaviso">${icone('＋', 'Novo evento')}</button></div>`)}</div>`;
}

// Excluir uma oferenda (grupo) ou um transporte do evento, depois de confirmar (só o root).
function blocoExcluir(ev, transportes) {
  const s = ui.sel.excluir || '';
  return `<div class="iem-add"><select data-act="iemsel" data-campo="excluir" aria-label="O que excluir"><option value="">Escolha…</option>
      <optgroup label="Oferendas">${ev.grupos.map((g) => `<option value="g:${g.id}" ${s === 'g:' + g.id ? 'selected' : ''}>${esc(nomeGrupo(g))}</option>`).join('')}</optgroup>
      ${transportes.length ? `<optgroup label="Transportes">${transportes.map((t) => `<option value="t:${t.id}" ${s === 't:' + t.id ? 'selected' : ''}>${esc(t.descricao)}</option>`).join('')}</optgroup>` : ''}</select>
    <button class="btn danger" data-act="iemexcluir">Excluir</button></div>`;
}

// Os quadradinhos (em grupos / sem grupo e com itens / sem itens), no bloco ADMIN OFERENDAS.
function quadradinhos(ev) {
  const C = estado.iemanja.candidatos;
  if (!C) return '';
  const presos = new Set(ev.grupos.flatMap((g) => g.membros.map((m) => m.chave)));
  return totaisSorteio(ev, C, presos, new Set(ev.fora), new Set(ev.listas)) + totaisItens(ev);
}

// Quem está nos grupos e já assumiu algum item (verde) e quem ainda não assumiu nada (vermelho).
// Tocar no quadrado mostra os nomes com a oferenda (grupo) de cada um.
function totaisItens(ev) {
  const pessoas = ev.grupos.flatMap((g) => g.membros.map((m) => ({ nome: m.nome, lista: m.lista, oferenda: nomeGrupo(g),
    comItem: temItemNo(g, m.chave) })))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const com = pessoas.filter((p) => p.comItem);
  const sem = pessoas.filter((p) => !p.comItem);
  const quadro = (k, cls, lista, rotulo) => `<button class="iem-tot-n ${cls}" data-act="iemdobra" data-k="${k}" aria-expanded="${ui.abertos.has(k) && !!lista.length}" ${lista.length ? '' : 'disabled'}><b>${lista.length}</b><span>${rotulo} ${lista.length ? seta(k) : ''}</span></button>`;
  // Os nomes vêm separados pelo cadastro (Corrente, Curimba, cada turma), como em Pessoas do grupo.
  const nomes = (k, lista, titulo) => (ui.abertos.has(k) && lista.length ? `<div class="iem-semg"><p class="iem-tot-tit">${titulo} <span>· ${lista.length}</span></p>
    ${porListaIemanja(lista).map(([cad, ps]) => `<div class="iem-pg-l"><h4 class="iem-pg-t">${esc(cad)} <span>· ${ps.length}</span></h4>
    <div class="iem-itens-nomes">${ps.map((p) => `<div class="iem-p"><span>${esc(p.nome)}</span><small class="muted">${esc(p.oferenda)}</small></div>`).join('')}</div></div>`).join('')}</div>` : '');
  return `<div class="iem-tot">${quadro('comitem', 'com-item', com, 'com itens')}${quadro('semitem', 'sem-item', sem, 'sem itens')}</div>
    ${nomes('comitem', com, 'Com itens')}${nomes('semitem', sem, 'Sem itens')}`;
}

// Entradas em "Seus compromissos": nascem dos grupos em que a pessoa foi escalada (um evento em andamento por sub-aba).
export const compromissos = () => (estado.iemanja?.eventos || []).filter((e) => !e.encerradoEm).map(compromisso).filter(Boolean);
function compromisso(ev) {
  const g = ev.grupos.find((x) => x.meu);
  if (!g) return null;
  const eu = estado.iemanja.eu?.chave;
  const meus = g.itens.flatMap((i) => { const q = i.todos ? i.quantidade : i.doacoes.find((d) => d.chave === eu)?.quantidade; return q && !i.entregue ? [{ i, q }] : []; });
  return { data: ev.data, nome: ev.nome, html: `<div class="of-meus-g"><span class="of-meus-data"><span class="eyebrow">${dataBR(ev.data)}</span><span class="ent">${esc(Dia(ev.data))}</span></span>
      <button class="btn link of-meus-tit" data-act="iemver" data-g="${g.id}" data-aba="${ev.abaId || ''}">${esc(ev.nome)} ›</button>
      <div class="of-meus-med"><span><span class="muted">Grupo:</span> <b>${esc(nomeGrupo(g))}</b></span><span><span class="muted">Responsável:</span> <b>${g.responsavel ? esc(g.responsavel) : '—'}</b></span></div>
      ${meus.length ? `<ul>${meus.map(({ i, q }) => `<li><b>${qtdAntes(q, i.unidade)}</b> ${esc(i.nome)}${i.todos ? ' <span class="muted">· com todos do grupo</span>' : ''}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0;font-size:.9rem">Nenhum item assumido. Abra o grupo e toque em + no item.</p>'}</div>` };
}

export function comoOferenda(id) {
  const ev = estado.iemanja?.eventos?.find((e) => e.grupos.some((g) => g.id === id));
  return ev ? paraCompartilhar(ev, ev.grupos.find((g) => g.id === id)) : null;
}

function blocoEvento(ev) {
  const adm = comoAdmin(ev);
  const grupos = `<div class="iem-grupos">${ev.grupos.map((g) => cardGrupo(ev, g, adm)).join('')}</div>`;
  const cabecalho = `<div class="datehead"><span class="eyebrow">${dataBR(ev.data)}</span><span class="dia of-titulo">${esc(ev.nome)}</span><span class="ent">${esc(Dia(ev.data))}</span></div>`;
  if (!adm) return `<div class="card iem-topo">${cabecalho}${grupos}</div>${blocoTransporte(ev, false)}`;
  // Admin: ⚙️ Configurações (minimizado) em cima, separado do bloco 🕯️ Oferendas.
  return `${blocoConfig(ev)}<div class="card iem-topo">${cabecalho}
    <div class="of-sec"><h2><span aria-hidden="true">🕯️</span> Oferendas</h2><span class="of-sec-n">${ev.grupos.length}</span></div>
    ${grupos}</div>
    ${blocoTransporte(ev, true)}
    ${souRoot() ? blocoSorteio(ev) : ''}`;
}

// Bloco ADMIN OFERENDAS (⚙️ Configurações do evento): começa minimizado; abre sozinho enquanto edita ou cria um transporte.
// O root liga o Visível para todos na barra da sub-aba (oferendasAbas.js); o responsável, que não vê a barra, aqui.
function blocoConfig(ev) {
  const k = 'cfg';
  const editando = ui.edit?.id === ev.id;
  const novoTransp = !!ui.novoTransp && !ui.novoTransp.id;
  const aberto = ui.abertos.has(k) || editando || novoTransp;
  const cab = `<button class="grp-h dobra" data-act="iemdobra" data-k="${k}" aria-expanded="${aberto}"><h2><span aria-hidden="true">⚙️</span> Configurações</h2><span class="count"><span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;
  if (!aberto) return `<div class="card adm adm-oferendas iem-cfg">${cab}</div>`;
  const dados = editando
    ? `<div class="iem-ed"><label class="field iem-larga">Nome do evento<input type="text" data-act="iemevnome" maxlength="80" value="${esc(ui.edit.nome)}"></label>
      <label class="field iem-larga">Data do evento<input type="date" data-act="iemdata" value="${esc(ui.edit.data)}"></label></div>
      <p class="muted iem-dica">O orixá ou a entidade e o responsável de cada oferenda mudam no próprio card da oferenda, abaixo.</p>` : '';
  const wa = (act, rotulo) => `<button class="btn wa-bt" data-act="${act}"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> ${rotulo}</button>`;
  return `<div class="card adm adm-oferendas iem-cfg">${cab}
    ${quadradinhos(ev)}
    ${souRoot() ? '' : `<label class="of-sw"><input type="checkbox" role="switch" data-act="iemvisivel" data-id="${ev.id}" ${ev.visivel ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível para todos</b></label>`}
    <div class="cp-bts">${editando ? `<button class="btn" data-act="iemcancelar">${icone('✕', 'Cancelar')}</button><button class="btn primary" data-act="iemsalvar">${icone('✓', 'Salvar')}</button>` : `<button class="btn" data-act="iemeditar">${icone('✎', 'Editar')}</button>`}
      <button class="btn" data-act="iemjanela" data-t="encerrar">${icone('🔒', 'Encerrar')}</button></div>
    ${dados}
    <div class="cp-bts"><button class="btn" data-act="iemjanela" data-t="novaOferenda">${icone('＋', 'Nova oferenda')}</button><button class="btn ${novoTransp ? 'primary' : ''}" data-act="iemnovotransp" aria-pressed="${novoTransp}">${icone('🚗', 'Novo transporte')}</button></div>
    ${novoTransp ? formTransporte() : ''}
    <div class="iem-wa-bts">${wa('iemescolherpessoas', 'Lista de pessoas')}${wa('iemescolheritens', 'Lista de itens')}</div></div>`;
}

// Pessoas dos grupos do evento: "Nome · Oferenda", em ordem de nome.
const membrosDoEvento = (ev) => ev.grupos.flatMap((g) => g.membros.map((m) => ({ ...m, grupoId: g.id, oferenda: nomeGrupo(g) })))
  .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

// Associar alguém dos cadastros (que ainda não está em nenhum grupo) a uma oferenda.
function blocoAssociar(ev) {
  const C = estado.iemanja.candidatos;
  if (!C) return '';
  const ja = new Set(ev.grupos.flatMap((g) => g.membros.map((m) => m.chave)));
  const s = ui.sel;
  return `<div class="iem-add iem-add2"><select data-act="iemsel" data-campo="assocP" aria-label="Pessoa"><option value="">Pessoa…</option>${opcoesPessoas(C, ja).replace(`value="${esc(s.assocP || '')}"`, `value="${esc(s.assocP || '')}" selected`)}</select>
      <select data-act="iemsel" data-campo="assocG" aria-label="Oferenda"><option value="">Oferenda…</option>${ev.grupos.map((g) => `<option value="${g.id}" ${g.id === s.assocG ? 'selected' : ''}>${esc(nomeGrupo(g))}</option>`).join('')}</select></div>
    <div class="cp-bts iem-uma"><button class="btn" data-act="iemassociar">${icone('＋', 'Associar')}</button></div>`;
}

// Trocar duas pessoas de oferendas diferentes (cada uma vai para a oferenda da outra), depois de confirmar.
function blocoTrocar(ev) {
  const todos = membrosDoEvento(ev);
  const s = ui.sel;
  const a = todos.find((m) => m.chave === s.trocaA);
  const outros = a ? todos.filter((m) => m.grupoId !== a.grupoId) : [];
  const op = (m, sel) => `<option value="${esc(m.chave)}" ${m.chave === sel ? 'selected' : ''}>${esc(m.nome)} · ${esc(m.oferenda)}</option>`;
  return `<div class="iem-add iem-add2"><select data-act="iemsel" data-campo="trocaA" aria-label="Primeira pessoa"><option value="">Pessoa…</option>${todos.map((m) => op(m, s.trocaA)).join('')}</select>
      <select data-act="iemsel" data-campo="trocaB" aria-label="Trocar com" ${a ? '' : 'disabled'}><option value="">Trocar com…</option>${outros.map((m) => op(m, s.trocaB)).join('')}</select></div>
    <div class="cp-bts iem-uma"><button class="btn" data-act="iemtrocar">${icone('⇄', 'Trocar')}</button></div>`;
}

// Categorias do evento (seção do bloco Configuração evento): subir, excluir e adicionar.
function blocoCategorias(ev) {
  const l = categoriasDe(ev);
  const usos = (c) => ev.grupos.reduce((n, g) => n + g.itens.filter((i) => (i.categoria || '').toLocaleLowerCase('pt-BR') === c.toLocaleLowerCase('pt-BR')).length, 0);
  const linhas = l.map((c, k) => `<div class="iem-p"><span>${esc(c)} <small class="muted">· ${usos(c)} ${usos(c) === 1 ? 'item' : 'itens'}</small></span><span class="iem-cat-bts">
      <button class="btn small" data-act="iemcatsobe" data-k="${k}" ${k ? '' : 'disabled'} aria-label="Subir ${esc(c)}">↑</button>
      <button class="btn small" data-act="iemcatdel" data-k="${k}" aria-label="Excluir ${esc(c)}">✕</button></span></div>`).join('');
  return `<div class="iem-cats">
    <p class="muted" style="margin:0;font-size:.88rem">Valem para todas as oferendas deste evento. Os itens aparecem nesta ordem.</p>
    <div class="iem-lista">${linhas || '<p class="muted" style="margin:0">Nenhuma categoria ainda.</p>'}</div>
    <form class="iem-add" data-form="iemcat" autocomplete="off"><input type="text" name="categoria" maxlength="40" required placeholder="Nova categoria (ex.: Flores)" aria-label="Nova categoria"><button class="btn primary" type="submit">Adicionar</button></form></div>`;
}

function blocoHistorico(lista) {
  if (!lista.length) return '';
  const k = 'hist';
  return `<div class="card"><button class="grp-h dobra" data-act="iemdobra" data-k="${k}" aria-expanded="${ui.abertos.has(k)}"><h2>🧾 Histórico</h2><span class="count">${lista.length} ${seta(k)}</span></button>
    ${ui.abertos.has(k) ? lista.map((ev) => { const ke = 'e:' + ev.id; return `<div class="iem-mini iem-hist"><div class="iem-hist-topo"><button class="grp-h dobra" data-act="iemdobra" data-k="${ke}" aria-expanded="${ui.abertos.has(ke)}"><h3>${esc(ev.nome)} · ${dataBR(ev.data)}</h3><span class="count">${seta(ke)}</span></button><span class="iem-concl"><span aria-hidden="true">✅</span> Concluído</span></div>
      ${comoAdmin(ev) ? `<button class="btn wa-bt iem-resumo-bt" data-act="iemresumo" data-id="${ev.id}"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> Resumo</button>` : ''}
      ${ui.abertos.has(ke) ? `<div class="iem-grupos">${ev.grupos.map((g) => cardGrupo(ev, g, false)).join('')}</div>` : ''}</div>`; }).join('') : ''}</div>`;
}

const TEXTOS = {
  novaOferenda: ['Criar nova oferenda?', 'Um novo grupo será criado neste evento.', 'Criar'],
  sortear: ['Sortear agora?', 'As pessoas das listas serão divididas nos grupos.', 'Sortear'],
  cancelar: ['Cancelar o sorteio?', 'As pessoas sorteadas saem dos grupos e os itens que elas assumiram ficam sem responsável. Quem foi adicionado direto a um grupo continua nele.', 'Cancelar sorteio'],
  encerrar: ['Encerrar o evento?', 'O evento vai para o Histórico e não poderá mais ser alterado.', 'Encerrar'],
};
function textosJanela(j) {
  if (j.t === 'entregue') {
    const i = itemDe(j.i);
    if (!i) return null;
    const resp = esc(responsaveisItem(i.todos ? { ...i, todosRotulo: TODOS_GRUPO } : i, true));
    if (!j.v) return ['Desmarcar recebimento', `O item <b>${esc(i.nome)}</b> volta a ficar como não recebido?`, 'Desmarcar', 'danger', 'Cancelar'];
    return ['Confirmar recebimento', `Confirma que <b>${esc(i.nome)}</b> foi recebido?${resp ? `<br><span class="muted">Responsáveis: ${resp}</span>` : ''}`, 'OK', 'primary', 'Cancelar'];
  }
  if (j.t === 'excluirTransporte' || j.t === 'trRetirar' || j.t === 'trVaga' || j.t === 'trSair') {
    const t = (eventoAberto()?.transportes || []).find((x) => x.id === j.tr);
    if (!t) return null;
    if (j.t === 'trVaga') return ['Pedir uma vaga?', `Você entra na lista de <b>${esc(t.descricao)}</b>${t.valor > 0 ? ` (${esc(moeda(t.valor))} por pessoa)` : ''}.${t.responsavel ? `<br><span class="muted">O pagamento e a pulseira são com ${esc(t.responsavel)}.</span>` : ''}`, 'Quero a vaga', 'primary', 'Voltar'];
    if (j.t === 'trSair') return ['Desistir da vaga?', `Você sai da lista de <b>${esc(t.descricao)}</b> e a vaga fica livre para outra pessoa.`, 'Desistir', 'danger', 'Voltar'];
    if (j.t === 'excluirTransporte') return ['Excluir este transporte?', `<b>${esc(t.descricao)}</b> e a lista de pessoas dele saem do evento. Não dá para desfazer.`, 'Excluir transporte', 'danger', 'Cancelar'];
    const p = t.pessoas.find((x) => x.chave === j.c);
    return p ? ['Tirar do transporte?', `Tirar <b>${esc(p.nome)}</b> de <b>${esc(t.descricao)}</b>?`, 'OK', 'danger', 'Cancelar'] : null;
  }
  if (j.t === 'trocar') {
    const todos = membrosDoEvento(eventoAberto());
    const [a, b] = [j.a, j.b].map((k) => todos.find((m) => m.chave === k));
    if (!a || !b) return null;
    return ['Trocar de oferenda?', `<b>${esc(a.nome)}</b> vai para <b>${esc(b.oferenda)}</b> e <b>${esc(b.nome)}</b> vai para <b>${esc(a.oferenda)}</b>.`, 'Trocar', 'primary', 'Cancelar'];
  }
  if (!j.g) return [...TEXTOS[j.t], 'primary'];
  const g = eventoAberto()?.grupos.find((x) => x.id === j.g);
  if (!g) return null;
  if (j.t === 'vai') {
    const m = g.membros.find((x) => x.chave === j.c);
    if (!m) return null;
    const quem = `<b>${esc(m.nome)}</b>`;
    if (j.v === null) return ['Limpar a resposta?', `${quem} volta a ficar sem resposta.`, 'Limpar', 'primary', 'Cancelar'];
    const itens = j.v ? [] : itensPendentes(g.itens, m.chave);
    const aviso = itens.length ? `<br><span class="muted">❗ Item pendente: ${itens.map((i) => esc(i.nome)).join(', ')}.</span>` : '';
    return [j.v ? 'Confirmar: vai?' : 'Confirmar: não vai?', `Marcar ${quem} como <b>${j.v ? 'Vai' : 'Não vai'}</b>?${aviso}`, j.v ? 'Vai' : 'Não vai', j.v ? 'primary' : 'danger', 'Cancelar'];
  }
  if (j.t === 'retirar') {
    const m = g.membros.find((x) => x.chave === j.c);
    if (!m) return null;
    return ['Tirar do grupo?', `Tem certeza que quer tirar <b>${esc(m.nome)}</b> do grupo <b>${esc(nomeGrupo(g))}</b>?`, 'OK', 'danger', 'Cancelar'];
  }
  if (j.t === 'excluirGrupo') return ['Excluir esta oferenda?', `<b>${esc(nomeGrupo(g))}</b>: os itens, as doações e as pessoas desta oferenda saem do evento. Não dá para desfazer.`, 'Excluir oferenda', 'danger', 'Cancelar'];
  const r = ui.rascunho[j.g];
  return ['Adicionar este item?', `${r.categoria ? `${esc(r.categoria)}: ` : ''}<b>${esc(qtdTxt(r.quantidade, r.unidade))}</b> · ${esc(r.nome)} no grupo <b>${esc(nomeGrupo(g))}</b>.`, 'Adicionar', 'primary'];
}
function janela() {
  const t = ui.janela && textosJanela(ui.janela);
  if (!t) return '';
  const [titulo, txt, bt, cor, voltar = 'Voltar'] = t;
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="iem-t"><div class="modal"><h3 id="iem-t">${titulo}</h3><p style="margin:0">${txt}</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="iemjanelanao">${voltar}</button><button class="btn ${cor}" data-act="iemjanelasim">${bt}</button></div></div></div>`;
}

// ❗: a situação da pessoa (não vai ou sem resposta) e os itens pendentes dela.
function janelaAlerta() {
  const g = ui.alerta && eventoAberto()?.grupos.find((x) => x.id === ui.alerta.g);
  const m = g?.membros.find((x) => x.chave === ui.alerta.c);
  if (!m) return '';
  const itens = itensPendentes(g.itens, m.chave).map((i) => `<li><b>${qtdAntes(i.doacoes.find((d) => d.chave === m.chave).quantidade, i.unidade)}</b> ${esc(i.nome)}</li>`).join('');
  const semResposta = m.vai == null;
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="iem-al-t"><div class="modal">
    <h3 id="iem-al-t">${semResposta ? 'Sem confirmação' : 'Item pendente'}</h3><p style="margin:0"><b>${esc(m.nome)}</b> ${semResposta ? 'ainda não confirmou se vai' : `está como <b>${m.vai ? 'Vai' : 'Não vai'}</b>`}.</p>
    ${itens ? `<ul style="margin:0">${itens}</ul>` : '<p class="muted" style="margin:0">Nenhum item pendente.</p>'}
    <div class="row" style="justify-content:flex-end"><button class="btn" data-act="iemalertafechar">Fechar</button></div></div></div>`;
}

// Ao abrir a aba, a oferenda (grupo) de quem está logado já vem expandida; uma vez por abertura (em cada sub-aba),
// para não reabrir se a pessoa fechar.
let abriuMeu = new Set();
export function aoAbrirAba() { abriuMeu = new Set(); }

// Trocar de sub-aba descarta o que estava aberto pela metade (edição, janelas e escolhas são do evento da outra).
function mudarAba(abaId) {
  if (ui.abaId === abaId) return;
  Object.assign(ui, { abaId, edit: null, janela: null, rascunho: {}, sel: {}, escolha: null, novoTransp: null, todas: null, compItens: null, presenca: null, resumo: null, alerta: null, comStatus: false });
  ['cfg', 'hist'].forEach((k) => ui.abertos.delete(k));
}

// abaId: nulo = a Iemanjá; senão, uma sub-aba criada no modelo dela (sem o bloco da Festa).
export function conteudo(abaId = null, nomeAba = '') {
  mudarAba(abaId);
  const I = estado.iemanja;
  if (I.erro) return `<div class="card"><p class="muted" style="margin:0">${esc(I.erro)}</p></div>`;
  const aberto = eventoAberto();
  if (!abriuMeu.has(abaId) && aberto) {
    const meu = aberto.grupos.find((g) => g.meu && g.abre);
    if (meu) ui.abertos.add('g:' + meu.id);
    abriuMeu.add(abaId);
  }
  const novo = !aberto && souRoot() ? `<div class="card adm"><div class="grp-h"><h2>Novo evento</h2></div><label class="field">Nome do evento<input type="text" id="iem-nova-nome" maxlength="80" placeholder="${esc(nomeAba || 'Oferenda de Iemanjá')}"></label><label class="field">Data do evento<input type="date" id="iem-nova-data"></label>
    <div class="cp-bts"><button class="btn primary" data-act="iemnovo">${icone('＋', 'Novo evento')}</button></div></div>` : '';
  // Detalhes do evento em andamento, acima do bloco do evento (ADMIN).
  const det = aberto ? blocoDetalhes(aberto.id, aberto.detalhes, comoAdmin(aberto), 'iemdetsalvar') : '';
  // No topo: quem já pagou a festa (lista dos links do ASAAS; festaIemanja.js).
  return `${abaId ? '' : cardFesta()}${novo}${det}${aberto ? blocoEvento(aberto) : ''}${blocoHistorico(eventosDaAba().filter((e) => e.encerradoEm))}${janela()}${janelaEscolha()}${janelaItens()}${janelaPresenca()}${janelaTodas()}${janelaResumo()}${janelaAlerta()}`;
}

// Oferenda criada ou excluída durante a edição: mantém o que já foi escolhido nas outras.
function sincronizarEdicao() {
  if (!ui.edit) return;
  ui.edit.grupos = Object.fromEntries(eventoAberto().grupos.map((g) => [g.id, ui.edit.grupos[g.id] || { nome: g.nome, responsavelId: g.responsavelId || '' }]));
}

export const cliques = {
  ...cliquesCompartilhar,
  ...cliquesTransporte,
  ...cliquesFesta,
  iemdobra(el) { const k = el.dataset.k; if (ui.abertos.has(k)) ui.abertos.delete(k); else ui.abertos.add(k); avisar(); },
  iemeditar() {
    const ev = eventoAberto();
    ui.edit = { id: ev.id, nome: ev.nome, data: ev.data, grupos: Object.fromEntries(ev.grupos.map((g) => [g.id, { nome: g.nome, responsavelId: g.responsavelId || '' }])) };
    avisar();
  },
  iemcancelar() { ui.edit = null; avisar(); },
  async iemsalvar() {
    if (!ui.edit.data) { toast('Escolha a data do evento.'); return; }
    const grupos = Object.entries(ui.edit.grupos).map(([id, g]) => ({ id, ...g }));
    if (await acaoIemanja('salvar', { id: ui.edit.id, nome: ui.edit.nome, data: ui.edit.data, grupos })) { ui.edit = null; toast('Evento salvo.'); avisar(); }
  },
  iemjanela(el) { ui.janela = { t: el.dataset.t, g: el.dataset.g }; avisar(); },
  iemjanelanao() { ui.janela = null; avisar(); },
  async iemjanelasim() {
    const { t, g, i, c, v } = ui.janela;
    ui.trocaPendente = ui.janela;
    ui.janela = null;
    if (t === 'excluirTransporte') {
      if (await acaoIemanja('transporteExcluir', { id: eventoAberto().id, transporteId: ui.trocaPendente.tr })) { ui.sel.excluir = ''; toast('Transporte excluído.'); }
    } else if (t === 'trVaga' || t === 'trSair') {
      const sair = t === 'trSair';
      if (await acaoIemanja('transporteVaga', { id: eventoAberto().id, transporteId: ui.trocaPendente.tr, sair })) toast(sair ? 'Você desistiu da vaga.' : 'Vaga garantida.');
    } else if (t === 'trRetirar') {
      await acaoIemanja('transportePessoa', { id: eventoAberto().id, transporteId: ui.trocaPendente.tr, chave: c, remover: true });
    } else if (t === 'trocar') {
      if (await acaoIemanja('trocar', { id: eventoAberto().id, a: ui.trocaPendente.a, b: ui.trocaPendente.b })) { ui.sel.trocaA = ''; ui.sel.trocaB = ''; toast('Troca feita.'); }
    } else if (t === 'vai') {
      if (await acaoIemanja('vai', { grupoId: g, chave: c, vai: v })) toast(v === null ? 'Resposta limpa.' : v ? 'Marcado: vai.' : 'Marcado: não vai.');
    } else if (t === 'retirar') {
      const nome = grupoDe(g).g?.membros.find((m) => m.chave === c)?.nome || 'A pessoa';
      if (await acaoIemanja('retirar', { grupoId: g, chave: c })) toast(`${nome} saiu do grupo.`);
    } else if (t === 'novaOferenda') {
      if (await acaoIemanja('grupoNovo', { id: eventoAberto().id })) { sincronizarEdicao(); toast('Oferenda criada. Escolha o orixá ou a entidade em Editar.'); }
    } else if (t === 'entregue') {
      if (await acaoIemanja('entregue', { itemId: i, entregue: v })) toast(v ? 'Item marcado como recebido.' : 'Recebimento desmarcado.');
    } else if (t === 'item') {
      // A lista de itens abre para mostrar o item novo.
      if (await acaoIemanja('item', { grupoId: g, ...ui.rascunho[g] })) { delete ui.rascunho[g]; ui.abertos.add('i:' + g); toast('Item adicionado.'); }
    } else if (t === 'excluirGrupo') {
      if (await acaoIemanja('grupoExcluir', { grupoId: g })) { sincronizarEdicao(); ui.sel.excluir = ''; toast('Oferenda excluída.'); }
    } else {
      const id = eventoAberto()?.id;
      const op = { sortear: 'sortear', cancelar: 'cancelarSorteio', encerrar: 'encerrar' }[t];
      if (await acaoIemanja(op, { id })) { if (t === 'encerrar') { ui.edit = null; ui.abertos.add('hist'); } toast({ sortear: 'Sorteio realizado.', cancelar: 'Sorteio cancelado.', encerrar: 'Evento encerrado.' }[t]); }
    }
    avisar();
  },
  iemdetsalvar(el) { return salvarDetalhes((detalhes) => acaoIemanja('detalhes', { id: el.dataset.id, detalhes })); },
  // Configuração evento (root): excluir oferenda ou transporte, depois de confirmar.
  iemexcluir() {
    const v = ui.sel.excluir || '';
    if (!v) { toast('Escolha a oferenda ou o transporte.'); return; }
    ui.janela = v.startsWith('g:') ? { t: 'excluirGrupo', g: v.slice(2) } : { t: 'excluirTransporte', tr: v.slice(2) };
    avisar();
  },
  iemcatsobe(el) {
    const l = [...categoriasDe(eventoAberto())];
    const k = Number(el.dataset.k);
    [l[k - 1], l[k]] = [l[k], l[k - 1]];
    acaoIemanja('categorias', { id: eventoAberto().id, categorias: l });
  },
  async iemcatdel(el) {
    const ev = eventoAberto();
    const c = categoriasDe(ev)[Number(el.dataset.k)];
    const usada = ev.grupos.some((g) => g.itens.some((i) => i.categoria === c));
    if (await acaoIemanja('categorias', { id: ev.id, categorias: categoriasDe(ev).filter((x) => x !== c) })) toast(usada ? `Categoria excluída. Os itens de ${c} continuam nela até serem editados.` : 'Categoria excluída.');
  },
  iemnovoaviso() { toast('Encerre o evento atual antes de criar outro.'); },
  async iemnovo() {
    const data = val('iem-nova-data');
    if (!data) { toast('Escolha a data do evento.'); return; }
    if (await acaoIemanja('novo', { data, nome: val('iem-nova-nome'), ...(ui.abaId ? { abaId: ui.abaId } : {}) })) toast('Evento criado.');
  },
  // Seus compromissos → abre o grupo já com os itens à mostra.
  iemver(el) {
    ui.abertos.add('g:' + el.dataset.g);
    ui.abertos.add('i:' + el.dataset.g);
    avisar();
    setTimeout(() => document.getElementById('iem-g-' + el.dataset.g)?.scrollIntoView({ block: 'start' }), 0);
  },
  iemfora(el) { acaoIemanja('fora', { id: eventoAberto().id, chave: el.dataset.c, fora: el.dataset.v === '1' }); },
  async iemassociar() {
    const { assocP: chave, assocG: grupoId } = ui.sel;
    if (!chave || !grupoId) { toast('Escolha a pessoa e a oferenda.'); return; }
    if (await acaoIemanja('adicionar', { grupoId, chave })) { ui.sel.assocP = ''; toast('Pessoa associada à oferenda.'); avisar(); }
  },
  iemtrocar() {
    const { trocaA: a, trocaB: b } = ui.sel;
    if (!a || !b) { toast('Escolha as duas pessoas.'); return; }
    ui.janela = { t: 'trocar', a, b };
    avisar();
  },
  // 👍 / 👎 da pessoa do grupo: pergunta antes; tocar na resposta já marcada limpa.
  iemvai(el) {
    const v = el.getAttribute('aria-pressed') === 'true' ? null : el.dataset.v === '1';
    ui.janela = { t: 'vai', g: el.dataset.g, c: el.dataset.c, v };
    avisar();
  },
  iemalerta(el) { ui.alerta = { g: el.dataset.g, c: el.dataset.c }; avisar(); },
  iemalertafechar() { ui.alerta = null; avisar(); },
  // ✕ da pessoa do grupo: pergunta antes de tirar.
  iemretirar(el) { ui.janela = { t: 'retirar', g: el.dataset.g, c: el.dataset.c }; avisar(); },
  iemdelitem(el) { acaoIemanja('excluirItem', { itemId: el.dataset.id }); },
  iemaskentregue(el) { ui.janela = { t: 'entregue', i: el.dataset.id, v: !itemDe(el.dataset.id)?.entregue }; avisar(); },
  iemofmais(el) { assumirMeu(el.dataset.id, +1); },
  iemofmenos(el) { assumirMeu(el.dataset.id, -1); },
  iempormais(el) { assumirDe(el, +1); },
  iempormenos(el) { assumirDe(el, -1); },
  async iemtodosdel(el) { estado.confirm = null; if (await acaoIemanja('itemTodos', { itemId: el.dataset.item, todos: false })) toast('O item deixou de ser de todos.'); },
  async iempordel(el) { if (await acaoIemanja('assumirPor', { itemId: el.dataset.item, chave: el.dataset.chave, quantidade: 0 })) toast('Doação excluída.'); },
};

function assumirMeu(itemId, delta) {
  const item = itemDe(itemId);
  const minha = item.doacoes.find((d) => d.chave === estado.iemanja.eu?.chave)?.quantidade || 0;
  const q = arred(Math.max(0, minha + (delta > 0 ? passoLevar(situacao(item).falta) : -1)));
  if (delta > 0 && situacao(item).falta <= 0) return;
  acaoIemanja('assumir', { itemId, quantidade: q }).then((ok) => {
    if (!ok) return;
    toast(q > 0 ? `Você vai levar ${qtdTxt(q, item.unidade)}: ${item.nome}.` : `Você não vai mais levar ${item.nome}.`);
  });
}

function assumirDe(el, delta) {
  const item = itemDe(el.dataset.item);
  const d = item?.doacoes.find((x) => x.chave === el.dataset.chave);
  if (!d || (delta > 0 && situacao(item).falta <= 0)) return;
  acaoIemanja('assumirPor', { itemId: el.dataset.item, chave: d.chave, quantidade: arred(Math.max(0, Number(d.quantidade) + (delta > 0 ? passoLevar(situacao(item).falta) : -1))) });
}

// Formulários: adicionar (com confirmação) e editar item, e doação por outra pessoa do grupo.
export async function enviar(form) {
  if (form.dataset.form === 'festacfg') return enviarFesta(form);
  const v = (n) => form.elements[n]?.value ?? '';
  if (form.dataset.form === 'iemcat') {
    const ev = eventoAberto();
    if (await acaoIemanja('categorias', { id: ev.id, categorias: [...categoriasDe(ev), v('categoria')] })) toast('Categoria criada.');
    return;
  }
  if (form.dataset.form === 'iemporpessoa') {
    if (!v('pessoa')) { toast('Escolha a pessoa.'); return; }
    // Todos: cada pessoa do grupo fica responsável pelo item (sem quantidade por pessoa).
    if (v('pessoa') === 'todos') {
      if (await acaoIemanja('itemTodos', { itemId: form.dataset.item, todos: true })) toast('O item agora é de todos do grupo.');
      return;
    }
    if (await acaoIemanja('assumirPor', { itemId: form.dataset.item, chave: v('pessoa'), quantidade: v('qtd') })) toast('Doação registrada.');
    return;
  }
  if (!v('unidade')) { toast('Escolha a unidade.'); return; }
  const dados = { categoria: v('categoria').trim(), nome: v('nome').trim(), quantidade: v('qtd'), unidade: v('unidade'),
    ...(form.elements.todos ? { todos: form.elements.todos.checked } : {}) };
  if (form.dataset.form === 'iemitem') {
    ui.rascunho[form.dataset.of] = dados;
    ui.janela = { t: 'item', g: form.dataset.of };
    avisar();
  } else if (await acaoIemanja('item', { itemId: form.dataset.id, ...dados })) {
    U().editarItem = null;
    toast('Item salvo.');
    avisar();
  }
}

export const mudancas = {
  ...mudancasFesta,
  iemtrcampo(t) { if (ui.novoTransp) ui.novoTransp[t.dataset.campo] = t.value; },
  // Combos de Associar e Trocar (bloco ADMIN ROOT): guarda a escolha; trocar a primeira pessoa limpa a segunda.
  iemsel(t) {
    ui.sel[t.dataset.campo] = t.value;
    if (t.dataset.campo === 'trocaA') ui.sel.trocaB = '';
    avisar();
  },
  iemnome(t) { if (ui.edit) ui.edit.grupos[t.dataset.id].nome = t.value; },
  iemresp(t) { if (ui.edit) ui.edit.grupos[t.dataset.id].responsavelId = t.value; },
  iemevnome(t) { if (ui.edit) ui.edit.nome = t.value; },
  iemdata(t) { if (ui.edit) ui.edit.data = t.value; },
  async iemvisivel(t) {
    const visivel = t.checked;
    if (!(await acaoIemanja('visivel', { id: t.dataset.id, visivel }))) t.checked = !visivel;
  },
  async iemlista(t) {
    const listas = [...t.closest('.iem-chips').querySelectorAll('input:checked')].map((x) => x.value);
    if (!(await acaoIemanja('listas', { id: eventoAberto().id, listas }))) avisar();
  },
};
