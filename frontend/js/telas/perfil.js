// Tela "Perfil": cada pessoa registra as suas informações, os seus orixás, guias e outros guias.
// Duas sub-abas (para quem tem a corrente para ver): **Meu perfil** — cabeçalho com foto e o que falta, Informações em
// modo leitura (Editar abre os campos) e os outros blocos numa lista, um aberto por vez — e **Corrente** — ver o perfil
// (ou o contato) de alguém, a Anamnese de todos e o bloco Pessoas.

import { ORIXAS, LINHAS_CADASTRO, LINHA_KEYS, FUNCOES } from '/shared/regras.js';
import { POSICOES_ORIXA, POSICOES_GUIA, GUIAS, NOME_GUIA_MAX, respondeu, blocosAfinidade, cadastraEspiritual } from '/shared/perfil.js';
import { estado, pode, visaoAtiva, vePessoas, avisar, carregarPerfil, mudarPerfil, salvarAfinidade, carregarAnamnese } from '../estado.js';
import { esc, toast } from '../util.js';
import { emDemo } from '../auth.js';
import { GUIA_LABEL, ROT_ORIXA, U, admin, soAluno, temCorrente, cab, card, naCorrente, selo } from './perfilComum.js';
export { renderAjustesPerfil, formSenha } from './perfilAjustes.js';
import { blocoFoto, janelaFoto, cardInfo, C, mascaraCpf, janelaCpf, cliquesCpf, fecharEdicaoInfo, janelaInfo, cliquesInfo, mudancasInfo } from './perfilInfo.js';
export { buscarInfo } from './perfilInfo.js';
import { cardAnamnese, cardAnamneseDe, janelaAnamnese, anamneseAdmin, cliquesAnamnese, mudancasAnamnese } from './perfilAnamnese.js';
export { salvarOrdemAnamnese } from './perfilAnamnese.js';

// ---------- Pessoas (abaixo da moldura ADMIN PERFIL) ----------
// A antiga aba Pessoas (saiu do menu) dentro de um bloco que começa aberto, com a Corrente e as Oferendas pendentes
// (o resto no "Ver mais" da própria tela); aparece para quem tem permissão de ver Pessoas ou Alunos (vePessoas).
// Os toques e as mudanças dentro dele vão para a tela Pessoas (main.js, pelo data-tela).
let telaPessoas = null;
function cardPessoas() {
  if (!vePessoas()) return '';
  const aberto = U().abertos.pessoas ?? true;
  let corpo = '';
  if (aberto && !telaPessoas) {
    import('./pessoas.js').then((m) => { telaPessoas = m; avisar(); });
    corpo = '<div class="loading">Carregando…</div>';
  } else if (aberto) corpo = `<div class="pf-pessoas" data-tela="pessoas">${telaPessoas.render({ embutida: true })}</div>`;
  return `<div class="card pf-c-pessoas">${cab('pessoas', '<span aria-hidden="true">👥</span> Pessoas', '', aberto, true)}${corpo}</div>`;
}

// ---------- Admin root: Ajustes perfil ----------
// Exibe informações espirituais e gerencia data de entrada e senhas por pessoa.

// Orixás / Guias: todos escolhidos e todas as oferendas marcadas = preenchido;
// tudo escolhido mas falta alguma oferenda = pendências.
function situacaoOferendas(itens, campo) {
  if (!itens.every((x) => x[campo])) return false;
  return itens.every((x) => x.oferenda) ? true : 'oferenda';
}

// Blocos de afinidade com as entidades (logo abaixo de Informações), conforme a função da pessoa.
const AFIN = {
  extra: { titulo: 'Atendimento extra', texto: 'Marque as entidades que você tem 100% de afinidade e segurança para estar pronto para a escala de atendimento extra.', funcao: 'atendimento extra' },
  passe: { titulo: 'Passe', texto: 'Marque as entidades que você tem 100% de afinidade e segurança para estar pronto para a escala de atendimento Passe.', funcao: 'passe' },
};
function blocosAfin(eu) {
  return blocosAfinidade(eu.funcao).map(({ tipo, campo }) => {
    const A = AFIN[tipo];
    const ls = (campo === 'linhas' ? eu.linhas : campo === 'extra' ? eu.afinidadeExtra : eu.afinidadePasse) || [];
    const todas = LINHA_KEYS.every((k) => ls.includes(k));
    return { k: 'afin-' + tipo, titulo: A.titulo, resumo: todas ? 'Todas as linhas' : ls.length ? `${ls.length} ${ls.length === 1 ? 'linha marcada' : 'linhas marcadas'}` : 'Nenhuma linha marcada', ok: ls.length > 0, selo: selo(ls.length > 0), corpo: () => `
      <p class="muted" style="margin:0;font-size:.9rem">${A.texto}</p>
      ${campo === 'linhas' ? `<p class="muted" style="margin:0;font-size:.82rem">Vale para o sorteio: nas giras das entidades que não estiverem marcadas, você entra como cambone. Marque “Todas” para atuar em todas. Sem nenhuma marcada, você não está apto a nenhuma e cambona.</p>` : ''}
      <label class="chip chip-todas"><input type="checkbox" id="af-${tipo}-todas" data-act="afintodas" data-tipo="${tipo}" ${LINHA_KEYS.every((k) => ls.includes(k)) ? 'checked' : ''}> Todas</label>
      ${LINHAS_CADASTRO.map((grp) => `<div class="lgrp"><span class="tag">${grp.grupo}</span><div class="lchips">${grp.itens.map(([k, label]) =>
        `<label class="chip"><input type="checkbox" id="af-${tipo}-${k}" data-act="afin" data-tipo="${tipo}" data-l="${k}" ${ls.includes(k) ? 'checked' : ''}> ${k === 'mista' ? 'Encontro das Linhas (Mista)' : label}</label>`).join('')}</div></div>`).join('')}` };
  });
}

// Uma posição (caixinha): rótulo, combo e "Oferenda realizada" ao lado (verde com ✓ quando marcada).
// ver: só visualização (admin olhando outra pessoa): campos travados e sem ação.
function linhaEscolha({ grupo, k, rotulo, valor, opcoes, oferenda, ver }) {
  return `<div class="pf-linha pf-pos${valor && oferenda ? ' feita' : ''}">
    <label class="pf-rot" for="pf-${grupo}-${k}">${rotulo}</label>
    <div class="pf-campos">
      <select id="pf-${grupo}-${k}" ${ver ? 'disabled' : `data-act="pfsel" data-g="${grupo}" data-k="${k}"`}>
        <option value="">${ver ? '—' : 'Selecione…'}</option>
        ${opcoes.map(([v, l]) => `<option value="${esc(v)}" ${v === valor ? 'selected' : ''}>${esc(l)}</option>`).join('')}
      </select>
      <label class="chip pf-of${valor ? '' : ' off'}"><input type="checkbox" id="pf-of-${grupo}-${k}" ${ver ? '' : `data-act="pfof" data-g="${grupo}" data-k="${k}"`} ${oferenda ? 'checked' : ''} ${valor && !ver ? '' : 'disabled'}> Oferenda realizada</label>
    </div>
  </div>`;
}

// Bloco "Orixás, guias e oferendas": resumo das oferendas no topo e as seções Orixás e Guias dentro.
function cardEspiritual(P, ver = false) {
  const orixas = POSICOES_ORIXA.map(([k]) => P.orixas[k]);
  const guias = POSICOES_GUIA.map(([k]) => P.guias[k]);
  const okOrixas = situacaoOferendas(orixas, 'nome');
  const okGuias = situacaoOferendas(guias, 'linha');
  // Selo geral: preenchido só com tudo escolhido e todas as oferendas feitas.
  const okTudo = okOrixas === true && okGuias === true ? true : okOrixas && okGuias ? 'oferenda' : false;
  const todas = [...orixas, ...guias];
  const feitas = todas.filter((x) => x.oferenda).length;
  const pct = Math.round((feitas / todas.length) * 100);
  const secao = (titulo, ok, linhas) => `<div class="pf-sec"><div class="pf-sec-h"><h3>${titulo}</h3>${selo(ok)}</div>${linhas}</div>`;
  const resumo = [P.orixas.frente?.nome || '', GUIA_LABEL[P.guias.chefe?.linha] || '', `${feitas} de ${todas.length} oferendas`].filter(Boolean).join(' · ');
  return { k: 'espiritual', titulo: 'Orixás, guias e oferendas', resumo, ok: okTudo === true, selo: selo(okTudo), corpo: () => `
    <div class="pf-of-resumo"><div class="pf-of-resumo-h"><span>Oferendas realizadas</span><b>${feitas} de ${todas.length}</b></div>
      <div class="pf-barra${feitas === todas.length ? ' cheia' : ''}" role="img" aria-label="${feitas} de ${todas.length} oferendas realizadas"><span style="width:${pct}%"></span></div></div>
    ${secao('Orixás', okOrixas, POSICOES_ORIXA.map(([k, rotulo]) => linhaEscolha({ grupo: 'orixas', k, rotulo, valor: P.orixas[k].nome, opcoes: ORIXAS.map((o) => [o, o]), oferenda: P.orixas[k].oferenda, ver })).join(''))}
    ${secao('Guias', okGuias, POSICOES_GUIA.map(([k, rotulo]) => linhaEscolha({ grupo: 'guias', k, rotulo, valor: P.guias[k].linha, opcoes: GUIAS, oferenda: P.guias[k].oferenda, ver })).join(''))}` };
}

// Guias de atendimento (nome do guia em cada linha). ver: só visualização.
function cardOutros(P, ver = false) {
  const nOutros = GUIAS.filter(([k]) => (P.outros || {})[k]).length;
  const okOutros = nOutros === GUIAS.length ? true : nOutros ? 'andamento' : false;
  return { k: 'outros', titulo: 'Guias de atendimento', resumo: `${nOutros} de ${GUIAS.length} com o nome do guia`, ok: okOutros === true, selo: selo(okOutros), corpo: () => `
    ${ver ? '' : '<p class="muted" style="margin:0 0 8px;font-size:.85rem">Escreva o nome do seu guia em cada linha.</p>'}
    ${GUIAS.map(([k, label]) => `<div class="pf-linha pf-outro">
      <label class="pf-rot" for="pf-outro-${k}">${esc(label)}</label>
      <input id="pf-outro-${k}" type="text" maxlength="${NOME_GUIA_MAX}" placeholder="${ver ? '—' : 'Nome do guia'}" autocomplete="off" ${ver ? 'disabled' : `data-act="pfnome" data-k="${k}"`} value="${esc(P.outros[k] || '')}">
    </div>`).join('')}` };
}

// ---------- meu perfil ----------
// Lista dos blocos (um card só): cada linha com título, resumo e selo; um aberto por vez (U().bloco).
function listaBlocos(itens) {
  const L = itens.filter(Boolean);
  if (!L.length) return '';
  const ab = U().bloco;
  return `<div class="card pf-blocos">${L.map((b) => `<div class="pf-bloco pf-c-${b.k}${ab === b.k ? ' aberto' : ''}" id="pf-b-${b.k}">
    <button class="pf-bloco-h" data-act="pfbloco" data-k="${b.k}" aria-expanded="${ab === b.k}"><span class="pf-bloco-t"><b>${b.titulo}</b><small>${esc(b.resumo || '')}</small></span>${b.selo || ''}<span class="seta" aria-hidden="true">${ab === b.k ? '▾' : '▸'}</span></button>
    ${ab === b.k ? `<div class="pf-bloco-c">${b.corpo()}</div>` : ''}</div>`).join('')}</div>`;
}
// Os meus blocos (curimba: só as informações pessoais, sem orixás, guias nem guias de atendimento).
function meusBlocos(eu) {
  if (!cadastraEspiritual(eu.funcao)) return [];
  return [...blocosAfin(eu), cardEspiritual(eu.perfil), cardOutros(eu.perfil)];
}
// Cabeçalho do Meu perfil: foto, nome, função e o que falta (uma pílula por bloco; tocar abre o bloco).
function cabecalho(eu, blocos) {
  const I = eu.perfil.info || {};
  const infoOk = !!(I.nome && I.nascimento && I.celular && I.contatoNome && I.contatoTelefone);
  const itens = [{ k: 'info', titulo: 'Informações', ok: infoOk }, ...blocos.filter(Boolean)];
  const feitos = itens.filter((b) => b.ok).length;
  const funcao = soAluno() ? 'Aluno' : FUNCOES.find((f) => f.k === eu.funcao)?.label || (eu.funcao === 'curimba' ? 'Curimba' : '');
  const turma = Number(estado.pessoas.find((p) => p.id === eu.pessoaId)?.limpeza) || 0;
  return `<div class="pf-cab">${blocoFoto(eu.pessoaId, eu.nome, false)}
    <div class="pf-cab-t"><h1>${esc(I.nome || eu.nome)}</h1>${funcao ? `<span class="pf-cab-f">${esc(funcao)}</span>` : ''}${turma ? `<span class="pf-cab-l"><span aria-hidden="true">🧹</span> Turma ${turma} da limpeza</span>` : ''}<small class="muted">Perfil ${feitos} de ${itens.length} completo</small></div></div>
    <div class="pf-cab-pills">${itens.map((b) => `<button type="button" class="pf-pill${b.ok ? ' ok' : ''}" data-act="pfirbloco" data-k="${b.k}">${b.ok ? '✓ ' : ''}${esc(b.titulo.replace(', guias e oferendas', ' e guias'))}</button>`).join('')}</div>`;
}

// Admin com outra pessoa no combo de Informações: as respostas dela, só para ver.
function cardsDeOutra(x) {
  const espiritual = cadastraEspiritual(x.funcao) ? [cardEspiritual(x.perfil, true), cardOutros(x.perfil, true)] : [];
  return `<p class="pf-vendo"><span aria-hidden="true">👁️</span> Respostas de <b>${esc(x.nome)}</b> · só visualização</p>${listaBlocos([...espiritual, cardAnamneseDe(x)])}`;
}

// ---------- admin: a corrente ----------
// Guias da corrente: todos veem (só guia chefe e de frente de cada um); começa minimizado.
function cardGuiasCorrente(lista) {
  return card('corrente-guias', 'Guias da corrente', lista.length, false, () => (lista.length ? `
    <div class="pf-tab">
      <div class="pf-th"><span>Nome</span><span>Guia chefe</span><span>Guia de frente</span></div>
      ${lista.map((x) => `<div class="pf-tr"><span class="pf-nome">${esc(x.nome)}</span>${['chefe', 'frente'].map((k) => {
        const l = x[k];
        return `<span>${l ? esc(GUIA_LABEL[l]) : '<span class="muted">—</span>'}</span>`;
      }).join('')}</div>`).join('')}
    </div>` : '<p class="muted" style="margin:0">Ninguém informou os guias ainda.</p>'), true);
}

// Oferendas que faltam, só de quem já respondeu os orixás e guias.
function cardOferendas(todos) {
  const resp = todos.filter((x) => respondeu(x.perfil));
  const pendentes = resp.map((x) => {
    const falta = POSICOES_ORIXA.filter(([k]) => !x.perfil.orixas[k].oferenda)
      .map(([k]) => (x.perfil.orixas[k].nome ? `${x.perfil.orixas[k].nome} (${ROT_ORIXA[k]})` : `${ROT_ORIXA[k]}: não informado`));
    return { ...x, falta };
  }).filter((x) => x.falta.length);
  const ordem = ['medium', 'extra', 'passe', 'cambone', 'senha'];
  const titulo = { medium: 'Médiuns', extra: 'Médiuns At. Extra', passe: 'Médiuns de Passe', cambone: 'Cambones', senha: 'Senhas' };
  const tituloCurto = { medium: 'Médiuns', extra: 'At. Extra', passe: 'Passe', cambone: 'Cambones', senha: 'Senhas' };
  const porFuncao = ordem.map((funcao) => [funcao, pendentes.filter((x) => x.funcao === funcao)]);
  const total = pendentes.length;
  const funcaoAberta = U().oferendaFuncao;
  const grupoAberto = porFuncao.find(([funcao]) => funcao === funcaoAberta);
  return card('corrente-oferendas', '<span aria-hidden="true">🪔</span> Oferendas pendentes', total, true, () => `
    <div class="pf-of-totais" aria-label="Pessoas com oferendas pendentes por função">
      ${porFuncao.map(([funcao, pessoas]) => `<button class="pf-of-total fn-${funcao}${funcao === funcaoAberta ? ' selecionado' : ''}" type="button" data-act="pfofertas" data-funcao="${funcao}" aria-expanded="${funcao === funcaoAberta}" aria-label="${tituloCurto[funcao]}: ${pessoas.length} pessoas com oferendas pendentes"${pessoas.length ? '' : ' disabled'}><b>${pessoas.length}</b><span>${tituloCurto[funcao]}</span></button>`).join('')}
    </div>
    ${grupoAberto ? `<div class="pf-grupo" id="pf-of-lista"><div class="pf-gt">${titulo[grupoAberto[0]]} <span class="count">${grupoAberto[1].length}</span></div>
      <ul class="pf-lista">${grupoAberto[1].map((x) => `<li><b>${esc(x.nome)}</b> <span class="muted">— ${x.falta.map(esc).join(', ')}</span></li>`).join('')}</ul>
    </div>` : total ? '' : '<p class="muted" style="margin:0">Nenhuma oferenda pendente. 🙌</p>'}`, true, true);
}

// Aba Pessoas, dentro do bloco da Corrente (acima das licenças), sem moldura: só para quem recebe o perfil de todos.
let pedindoPerfil = false;
export function cardOferendasPendentes() {
  if (!pode('perfil:corrente')) return '';
  if (estado.perfil === null) {
    if (!pedindoPerfil) { pedindoPerfil = true; carregarPerfil().finally(() => { pedindoPerfil = false; }); }
    return '';
  }
  if (!admin()) return '';
  return cardOferendas(estado.perfil.todos.filter((x) => cadastraEspiritual(x.funcao)));
}

// Aluno: só o próprio bloco Informações e o de orixás, guias e oferendas, depois de criar a senha.
function renderAluno() {
  if (estado.me?.grupo === 'alunos' && !estado.me.temSenha) {
    return `<section class="panel pf-tela"><div class="card"><div class="grp-h"><h2><span aria-hidden="true">🔒</span> Perfil</h2></div><p class="muted" style="margin:0">Para abrir o seu perfil, crie a sua senha no botão <b>🔒 Criar senha</b>, no topo da tela.</p></div></section>`;
  }
  if (estado.perfil === null) { carregarPerfil(); return `<div class="loading">Carregando perfil…</div>`; }
  if (estado.perfil.erro) return `<div class="card"><h2>Perfil</h2><p class="muted" style="margin:0">${esc(estado.perfil.erro)}</p></div>`;
  const { eu } = estado.perfil;
  if (!eu) return `<section class="panel pf-tela"><div class="card"><p class="muted" style="margin:0">Este usuário não tem perfil de aluno para mostrar nesta visão.</p></div></section>`;
  const blocos = [cardEspiritual(eu.perfil)];
  return `<section class="panel pf-tela">${cabecalho(eu, blocos)}${cardInfo(eu)}${listaBlocos(blocos)}${janelaInfo()}${janelaFoto()}</section>`;
}

// Corrente (acesso cpj) sem senha: a aba aparece, mas o perfil só abre depois de criar a senha (aviso em janela).
function renderSemSenha() {
  const aviso = U().semSenhaFechado ? '' : `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="pf-ss-t"><div class="modal"><h3 id="pf-ss-t">🔒 Crie uma senha</h3>
    <p style="margin:0">Para ver o seu perfil, você precisa criar uma senha.</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="pfsemsenhafechar">Agora não</button><button class="btn primary" data-act="pfcriarsenha">Criar senha</button></div></div></div>`;
  return `<section class="panel pf-tela"><div class="card"><div class="grp-h"><h2><span aria-hidden="true">🔒</span> Perfil</h2></div><p class="muted" style="margin:0">Para abrir o seu perfil, crie a sua senha no botão <b>🔒 Criar senha</b>, no topo da tela.</p></div>${aviso}</section>`;
}

export function render() {
  if (soAluno()) return renderAluno();
  if (estado.me?.corrente && !estado.me.temSenha && visaoAtiva() !== 'root') return renderSemSenha();
  // Quem tem Pessoas/Alunos no perfil de acesso, mas não o Perfil: a aba abre só com o bloco Pessoas.
  if (!pode('perfil:ver')) return `<section class="panel pf-tela">${cardPessoas()}</section>`;
  if (estado.perfil === null) { carregarPerfil(); return `<div class="loading">Carregando perfil…</div>`; }
  if (estado.perfil.erro) return `<div class="card"><h2>Perfil</h2><p class="muted" style="margin:0">${esc(estado.perfil.erro)}</p></div>`;
  const { eu, todos } = estado.perfil;
  if (estado.anamnese === null) { estado.anamnese = undefined; carregarAnamnese(); }
  const corrente = temCorrente();
  const naC = naCorrente();
  const barra = corrente ? `<div class="subabas pf-subabas" role="tablist" aria-label="Perfil"><button class="subaba" role="tab" data-act="pfsub" data-v="meu" aria-selected="${!naC}">Meu perfil</button><button class="subaba" role="tab" data-act="pfsub" data-v="corrente" aria-selected="${naC}">Corrente</button></div>` : '';
  let h = barra;
  if (naC) {
    // Corrente: o Adicionar (primeiro), ver o perfil (ou o contato) de alguém, o bloco Pessoas e a Anamnese de todos.
    if (vePessoas() && telaPessoas) {
      const add = telaPessoas.renderAdicionar();
      if (add) h += `<div class="pessoas-tela pf-pessoas pf-add" data-tela="pessoas">${add}</div>`;
    }
    h += cardInfo(eu);
    const outra = admin() && estado.infoPessoa && estado.infoPessoa !== eu?.pessoaId ? todos.find((x) => x.pessoaId === estado.infoPessoa) : null;
    if (outra) h += cardsDeOutra(outra);
    h += cardPessoas();
    if (admin()) {
      const ana = anamneseAdmin(todos);
      const abertaAdm = !!U().abertos['anamnese-adm'];
      h += `<div class="pf-adm-area" role="group" aria-label="Só para admin"><span class="pf-adm-rot">ADMIN PERFIL</span>
        <button class="grp-h dobra" data-act="pfdobra" data-k="anamnese-adm" aria-expanded="${abertaAdm}"><h2><span aria-hidden="true">🩺</span> Anamnese de todos${ana ? ` <span class="pf-cab-pct">${ana.pct}%</span>` : ''}</h2>
          <span class="count">${ana ? `${ana.n} de ${ana.total} ` : ''}<span class="seta" aria-hidden="true">${abertaAdm ? '▾' : '▸'}</span></span></button>
        ${abertaAdm ? (ana ? ana.corpo() : '<div class="loading">Carregando a anamnese…</div>') : ''}</div>`;
    }
  } else if (eu) {
    const blocos = [...meusBlocos(eu), cardAnamnese()];
    h += cabecalho(eu, blocos) + cardInfo(eu) + listaBlocos(blocos);
  } else {
    h += `<div class="card"><p class="muted" style="margin:0">Seu usuário não está ligado a uma pessoa da corrente, então não tem perfil próprio.${corrente ? ' Use a sub-aba Corrente.' : ''}</p></div>`;
  }
  if (!naC) h += cardGuiasCorrente(estado.perfil.guias || []);
  return `<section class="panel pf-tela">${h}${janelaAnamnese()}${janelaInfo()}${janelaCpf()}${janelaFoto()}</section>`;
}

export const cliques = {
  ...cliquesInfo,
  ...cliquesAnamnese,
  ...cliquesCpf,
  pfsub(el) { if (U().infoEdit) fecharEdicaoInfo(); U().sub = el.dataset.v; avisar(); window.scrollTo(0, 0); },
  pfbloco(el) {
    const k = el.dataset.k;
    if (emDemo() && k === 'anamnese') { toast('Modo demonstração: a anamnese não abre.'); return; }
    U().bloco = U().bloco === k ? null : k;
    avisar();
  },
  // Pílula do cabeçalho: abre o bloco e rola até ele (Informações: só rola).
  pfirbloco(el) {
    const k = el.dataset.k;
    if (k !== 'info') { if (emDemo() && k === 'anamnese') { toast('Modo demonstração: a anamnese não abre.'); return; } U().bloco = k; avisar(); }
    setTimeout(() => document.getElementById(k === 'info' ? 'pf-info' : 'pf-b-' + k)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  },
  pfsemsenhafechar() { U().semSenhaFechado = true; avisar(); },
  pfcriarsenha() { U().semSenhaFechado = true; avisar(); document.querySelector('[data-conta="criarsenha"]')?.click(); },
  pfdobra(el) {
    const k = el.dataset.k;
    if (emDemo() && k.startsWith('anamnese')) { toast('Modo demonstração: a anamnese não abre.'); return; }
    if (k === 'anamnese-adm') {
      U().abertos[k] = el.getAttribute('aria-expanded') !== 'true';
      U().anamneseGrupo = null;
      U().anamneseAdminAberta = false;
      avisar();
      return;
    }
    if (k === 'corrente-oferendas') {
      U().abertos[k] = true;
      U().oferendaFuncao = null;
      avisar();
      return;
    }
    U().abertos[k] = el.getAttribute('aria-expanded') !== 'true';
    avisar();
  },
  pfanamnese(el) {
    U().anamneseGrupo = U().anamneseGrupo === el.dataset.grupo ? null : el.dataset.grupo;
    avisar();
  },
  pfofertas(el) {
    U().oferendaFuncao = U().oferendaFuncao === el.dataset.funcao ? null : el.dataset.funcao;
    avisar();
  },
};

// Enquanto digita: guarda e salva sozinho (sem esperar sair do campo), se o valor já estiver completo.
export function digitando(el) {
  if (el.dataset.act === 'anaresp') { mudancas.anaresp(el); return; }
  const k = el.dataset.k;
  // Bloco Informações: só guarda o rascunho, para um redesenho não apagar; grava em Salvar.
  if (el.dataset.act === 'pfinfo') { if (U().infoRasc) U().infoRasc[k] = el.value; return; }
  if (el.dataset.act === 'pfcpf') { el.value = mascaraCpf(el.value); C.rasc = el.value; return; }
  const v = el.value.replace(/\s+/g, ' ').trim();
  mudarPerfil((P) => { if (v) P.outros[k] = v; else delete P.outros[k]; }, { silencioso: true });
}

export const mudancas = {
  ...mudancasInfo,
  ...mudancasAnamnese,
  afin(t) {
    const eu = estado.perfil.eu;
    const bloco = blocosAfinidade(eu.funcao).find((x) => x.tipo === t.dataset.tipo);
    if (!bloco) return;
    const atual = new Set((bloco.campo === 'linhas' ? eu.linhas : bloco.campo === 'extra' ? eu.afinidadeExtra : eu.afinidadePasse) || []);
    if (t.checked) atual.add(t.dataset.l); else atual.delete(t.dataset.l);
    salvarAfinidade(bloco.tipo, [...atual].sort());
  },
  // "Todas": marca (ou desmarca) todas as entidades. Nenhuma marcada = não está apto a nenhuma.
  afintodas(t) {
    const eu = estado.perfil.eu;
    const bloco = blocosAfinidade(eu.funcao).find((x) => x.tipo === t.dataset.tipo);
    if (!bloco) return;
    salvarAfinidade(bloco.tipo, t.checked ? [...LINHA_KEYS].sort() : []);
  },
  pfsel(el) {
    const { g, k } = el.dataset;
    const campo = g === 'orixas' ? 'nome' : 'linha';
    mudarPerfil((P) => { P[g][k] = { [campo]: el.value, oferenda: el.value ? P[g][k].oferenda : false }; });
  },
  pfof(el) {
    const { g, k } = el.dataset;
    mudarPerfil((P) => { P[g][k].oferenda = el.checked; });
  },
  pfnome(el) {
    const v = el.value.replace(/\s+/g, ' ').trim();
    mudarPerfil((P) => { if (v) P.outros[el.dataset.k] = v; else delete P.outros[el.dataset.k]; }, { silencioso: true });
  },
};
