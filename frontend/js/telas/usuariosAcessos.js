// Admin root: Acessos e perfis — quem entra com cada perfil, o que cada perfil pode fazer, criar e renomear perfil —
// e a comissão da Gestão de Conduta e Risco.

import { SEM_CADASTRO, ABAS, ABAS_CONSULENTE, ABAS_ALUNO, PERFIS_DO_CADASTRO, PERFIS_SISTEMA, normalizarAbas } from '/shared/permissoes.js';
import { estado, pessoasOrd, carregarAlunos, atualizarUsuario, excluirUsuario, acaoUsuarios, carregarConduta, acaoConduta, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { formSenha } from './perfil.js';
import { paraBusca, abertosRoot, cabRoot } from './usuariosComum.js';

// Ficam fora dos perfis que podem ser dados a um usuário com e-mail.
const SEM_EMAIL = PERFIS_DO_CADASTRO;
const deAluno = (chave) => chave === 'aluno' || chave === 'ex_aluno';

const papeis = () => (estado.perfisCfg || []).filter((f) => !SEM_EMAIL.includes(f.chave));

const opcoesPapel = (atual) => papeis().map((f) => `<option value="${esc(f.chave)}" ${f.chave === atual ? 'selected' : ''}>${esc(f.nome)}</option>`).join('');

// O que o perfil pode fazer: Ver/Editar por aba (vale na hora para todos do perfil), Renomear e Excluir.
function configPerfil(f) {
  if (f.chave === 'root') return '<p class="leitura" style="margin:0">O Admin root pode tudo, inclusive a aba Admin root, e não precisa estar no cadastro da corrente.</p>';
  const a = normalizarAbas(f.abas);
  // Consulentes, Alunos e Ex-alunos entram pelo próprio cadastro (não são da corrente): só o Ver, e só das abas que funcionam
  // para eles; as outras aparecem travadas, para a lista ser a mesma em todo perfil.
  const fora = f.chave === 'consulente' || deAluno(f.chave);
  const livres = f.chave === 'consulente' ? ABAS_CONSULENTE : deAluno(f.chave) ? ABAS_ALUNO : null;
  const texto = f.chave === 'consulente'
    ? 'Marque as abas que os consulentes podem <b>ver</b> (a Geral, com os eventos, sempre aparece). Eles nunca editam; as abas em cinza dependem de ser da corrente.'
    : deAluno(f.chave)
      ? `Marque as abas que os ${f.chave === 'aluno' ? 'alunos' : 'ex-alunos'} podem <b>ver</b> (a Geral, o próprio Perfil e o próprio cadastro sempre aparecem). Eles nunca editam; as abas em cinza dependem de ser da corrente.`
      : 'Marque, em cada aba, se o perfil pode <b>Ver</b> e/ou <b>Editar</b>. Vale na hora para todos desse perfil (eles veem a mudança ao abrir o app de novo).';
  const linha = (x) => {
    const sempre = deAluno(f.chave) && x.k === 'alunos';
    const travada = fora && !sempre && !livres.includes(x.k);
    const ver = sempre ? '<label class="pa-ck"><input type="checkbox" checked disabled aria-label="Sempre"></label>'
      : travada ? '<label class="pa-ck"><input type="checkbox" disabled aria-label="Não disponível"></label>'
        : `<label class="pa-ck"><input type="checkbox" data-act="pfaba" data-chave="${esc(f.chave)}" data-k="${x.k}" data-t="ver" ${a[x.k].ver ? 'checked' : ''} aria-label="${esc(f.nome)}: ver ${x.nome}"></label>`;
    const editar = fora ? '<span></span>'
      : `<label class="pa-ck"><input type="checkbox" data-act="pfaba" data-chave="${esc(f.chave)}" data-k="${x.k}" data-t="editar" ${a[x.k].editar ? 'checked' : ''} aria-label="${esc(f.nome)}: editar ${x.nome}"></label>`;
    const nota = sempre ? 'Sempre: cada um vê o próprio cadastro.' : travada ? 'Não funciona para quem não é da corrente.' : `Ver: ${x.ver}${fora ? '' : `<br>Editar: ${x.editar}`}`;
    return `<div class="pa-tr${travada ? ' travada' : ''}" role="row"><span class="pa-aba"><b>${x.nome}</b><small class="muted">${nota}</small></span>${ver}${editar}</div>`;
  };
  // As que dá para marcar vêm primeiro.
  const marcavel = (x) => livres.includes(x.k) || (deAluno(f.chave) && x.k === 'alunos');
  let h = `<div class="pf-config">
    <p class="muted" style="margin:0;font-size:.85rem">${texto}</p>
    ${SEM_EMAIL.includes(f.chave) ? '' : `<form id="f-perfilnome" class="row" data-chave="${esc(f.chave)}" autocomplete="off" style="gap:6px;align-items:flex-end">
      <label class="field grow">Nome do perfil<input type="text" id="pf-nomecfg" maxlength="40" value="${esc(f.nome)}"></label>
      <button class="btn small" type="submit">Renomear</button></form>`}
    <div class="pa-tab" role="table" aria-label="Acessos do perfil ${esc(f.nome)}">
      <div class="pa-th" role="row"><span>Aba</span><span>Ver</span><span>${fora ? '' : 'Editar'}</span></div>
      ${fora ? `${ABAS.filter(marcavel).map(linha).join('')}<div class="pa-sep">Só para quem é da corrente</div>${ABAS.filter((x) => !marcavel(x)).map(linha).join('')}` : ABAS.map(linha).join('')}
    </div>`;
  if (!PERFIS_SISTEMA.includes(f.chave)) {
    const conf = estado.confirm === 'pf:' + f.chave;
    h += `<div class="row" style="justify-content:flex-end">${conf ? `<button class="btn small danger" data-act="delperfil" data-chave="${esc(f.chave)}">Confirmar exclusão</button>` : `<button class="btn small" data-act="askdel" data-k="pf:${esc(f.chave)}">Excluir perfil</button>`}</div>`;
  }
  return h + '</div>';
}

// Nome do usuário: sempre o do cadastro de pessoas (o root sem cadastro tem nome próprio).
export const nomeDe = (u) => (u.pessoaId && estado.pessoas.find((p) => p.id === u.pessoaId)?.nome) || u.nome;

export const semCadastro = (papel) => SEM_CADASTRO.includes(papel);

// Pessoas da corrente que ainda não têm usuário (mais a do próprio usuário, ao trocar).
const pessoasLivres = (manter = null) => {
  const ocupadas = new Set(estado.usuarios.map((u) => u.pessoaId).filter((id) => id && id !== manter));
  return pessoasOrd().filter((p) => !ocupadas.has(p.id));
};

// Uma pessoa com acesso: nome (do cadastro), e-mail, troca de perfil, Nova senha e Excluir.
function linhaUsuario(u) {
  const eu = u.id === estado.me.id;
  const conf = estado.confirm === 'u:' + u.id;
  const nome = nomeDe(u);
  const faltaCadastro = !u.pessoaId && !semCadastro(u.papel);
  // Sem e-mail: entra pelo login da corrente, então precisa sempre de uma pessoa e não tem senha própria.
  const pelaCorrente = !u.email;
  const semNome = semCadastro(u.papel) && !pelaCorrente;
  let nomeHtml;
  if (estado.renomearUsuario === u.id) {
    nomeHtml = estado.renomearModo === 'nome'
      ? `<form id="f-uren" class="ren" data-id="${u.id}" data-modo="nome"><input type="text" id="uren-in" value="${esc(u.nome)}" maxlength="80" autocomplete="off" aria-label="Nome de ${esc(nome)}">
          <button class="btn small primary" type="submit">Salvar</button><button class="btn small" type="button" data-act="cancelauren">Cancelar</button></form>`
      : `<form id="f-uren" class="ren" data-id="${u.id}" data-modo="pessoa"><select id="uren-in" aria-label="Pessoa da corrente de ${esc(nome)}">${semNome ? '' : '<option value="">— escolha a pessoa —</option>'}
          ${semNome ? `<option value="" ${u.pessoaId ? '' : 'selected'}>(sem cadastro: usar só o nome)</option>` : ''}
          ${pessoasLivres(u.pessoaId).map((p) => `<option value="${p.id}" ${p.id === u.pessoaId ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>
          <button class="btn small primary" type="submit">Salvar</button><button class="btn small" type="button" data-act="cancelauren">Cancelar</button></form>`;
  } else {
    const botoes = [
      ...(!u.pessoaId && semNome ? [['nome', '✎ editar nome']] : []),
      ['pessoa', u.pessoaId ? '✎ trocar pessoa' : semNome ? '✎ ligar à pessoa (opcional)' : '✎ ligar à pessoa'],
    ].map(([m, t]) => `<button class="btn link small" data-act="uren" data-id="${u.id}" data-modo="${m}">${t}</button>`).join(' ');
    nomeHtml = `<div class="nm">${esc(nome)}${eu ? ' <span class="muted" style="font-weight:400">(você)</span>' : ''} ${botoes}</div>
      ${faltaCadastro ? '<span class="badge lic">sem cadastro na corrente: ligue a uma pessoa</span>' : ''}`;
  }
  return `<div class="us"><div style="min-width:0">${nomeHtml}<div class="em">${pelaCorrente ? 'entra pelo login da corrente' : esc(u.email)}</div></div>
    <select data-act="papel" data-id="${u.id}" aria-label="Perfil de ${esc(nome)}" title="Mudar de perfil" ${eu ? 'disabled title="Você não pode mudar o seu próprio perfil"' : ''}>${opcoesPapel(u.papel)}</select>
    <div class="acts" style="display:contents">${pelaCorrente ? '<span></span>' : `<button class="btn small" data-act="snabrir" data-tipo="email" data-id="${u.id}">Nova senha</button>`}
    ${eu ? '<span></span>' : conf ? `<button class="btn small danger" data-act="deluser" data-id="${u.id}">Confirmar</button>` : `<button class="btn small" data-act="askdel" data-k="u:${u.id}">Excluir</button>`}</div>
    ${estado.senhaEdit?.tipo === 'email' && estado.senhaEdit.id === u.id ? formSenha('email', u.id, nome) : ''}</div>`;
}

// ＋ Adicionar pessoa num perfil: o perfil já vem escolhido; só quem já está em Perfil → Pessoas. A pessoa entra como
// sempre (e-mail, celular ou CPF e a senha de números) e já abre com o perfil.
function formNovoUsuario(chave) {
  const livres = pessoasLivres();
  return `<form id="f-user" class="pf-novo" autocomplete="off">
    <input type="hidden" id="u-papel" value="${esc(chave)}">
    <label class="field">Pessoa da corrente<select id="u-pessoa" required><option value="">— escolha a pessoa —</option>${livres.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></label>
    <p class="muted" style="margin:0;font-size:.82rem">Só quem já está em Perfil → Pessoas (quem não está, cadastre lá antes). A pessoa continua entrando como sempre, com e-mail, celular ou CPF e a senha dela, e já abre com este perfil.</p>
    <div class="row" style="gap:6px"><button class="btn primary small" type="submit" ${livres.length ? '' : 'disabled'}>Dar acesso</button><button class="btn small" type="button" data-act="pfnovocancelar">Cancelar</button></div>
  </form>`;
}

// Um perfil: as pessoas, o ＋ e o ⚙️. O Corrente não tem lista (é quem entra pela corrente), só o que ele pode fazer.
// Nomes da corrente e dos alunos (por turma), só para consulta: entram e saem pelo cadastro.
const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');

const listaNomes = (l) => `<div class="pf-nomes" data-rolar="8">${l.map((x) => `<span>${esc(x.nome)}</span>`).join('')}</div>`;

function nomesCorrente() {
  const L = [...(estado.pessoas || [])].sort(porNome);
  return L.length ? listaNomes(L) : '<p class="muted" style="margin:0">Ninguém na corrente.</p>';
}

function nomesAlunos() {
  const A = estado.alunos;
  if (A === null) { estado.alunos = undefined; carregarAlunos(); }
  if (!A) return '<p class="muted" style="margin:0">Carregando os alunos…</p>';
  const turmas = [...A.turmas].sort(porNome);
  const ids = new Set(turmas.map((t) => t.id));
  const grupos = [...turmas.map((t) => [t.nome, A.alunos.filter((a) => a.turmaId === t.id)]), ['Sem turma', A.alunos.filter((a) => !ids.has(a.turmaId))]]
    .filter(([, l]) => l.length);
  return grupos.length ? grupos.map(([t, l]) => `<p class="pf-nomes-t">${esc(t)} <span class="muted">· ${l.length}</span></p>${listaNomes([...l].sort(porNome))}`).join('')
    : '<p class="muted" style="margin:0">Nenhum aluno cadastrado.</p>';
}

function nomesExAlunos() {
  const A = estado.alunos;
  if (A === null) { estado.alunos = undefined; carregarAlunos(); }
  if (!A) return '<p class="muted" style="margin:0">Carregando os ex-alunos…</p>';
  const L = [...(A.exAlunos || [])].sort(porNome);
  return L.length ? listaNomes(L.map((a) => (a.bloqueado ? { nome: `${a.nome} (bloqueado)` } : a))) : '<p class="muted" style="margin:0">Nenhum ex-aluno.</p>';
}

function grupoPerfil(f, usuarios, buscando) {
  const k = 'pf:' + f.chave;
  const aberto = buscando || abertosRoot.has(k);
  const corrente = SEM_EMAIL.includes(f.chave);
  const nCorrente = (estado.pessoas || []).length;
  const nAlunos = estado.alunos?.alunos?.length;
  const nEx = estado.alunos?.exAlunos?.length;
  const contagem = f.chave === 'corrente' ? `${nCorrente} pessoa${nCorrente === 1 ? '' : 's'}`
    : f.chave === 'aluno' ? (nAlunos === undefined ? 'todos os alunos' : `${nAlunos} aluno${nAlunos === 1 ? '' : 's'}`)
      : f.chave === 'ex_aluno' ? (nEx === undefined ? 'todos os ex-alunos' : `${nEx} ex-aluno${nEx === 1 ? '' : 's'}`)
      : f.chave === 'consulente' ? 'cadastros pelo login' : `${usuarios.length} pessoa${usuarios.length === 1 ? '' : 's'}`;
  let h = `<div class="pf-grupo${aberto ? ' aberto' : ''}"><button class="grp-h dobra" data-act="dobrarroot" data-k="${k}" aria-expanded="${aberto}">
    <h2>${esc(f.nome)}</h2><span class="count">${contagem} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;
  if (!aberto) return h + '</div>';
  if (corrente) {
    h += f.chave === 'corrente'
      ? `<p class="muted" style="margin:0;font-size:.85rem">Toda a corrente (Perfil → Pessoas): entra com e-mail, celular ou CPF e a senha de números. Quem tem outro perfil abre com ele.</p>${nomesCorrente()}`
      : f.chave === 'aluno'
        ? `<p class="muted" style="margin:0;font-size:.85rem">Todos os alunos das turmas (Perfil → Pessoas → Alunos): entram com e-mail, celular ou CPF e a senha. Consulentes e o grupo Oferenda têm acesso próprio.</p>${nomesAlunos()}`
        : f.chave === 'ex_aluno'
        ? `<p class="muted" style="margin:0;font-size:.85rem">Quem está no bloco Ex-alunos (Perfil → Corrente). Quem ainda está numa turma, mesmo chamada Ex-alunos, segue o perfil Alunos, menos na aba Amaci.</p>${nomesExAlunos()}`
        : '<p class="muted" style="margin:0;font-size:.85rem">Quem se cadastrou pelo login e foi posto em Consulentes (Perfil → Pessoas → Cadastros pelo login). Entra com e-mail, celular ou CPF e a senha.</p>';
  } else {
    h += usuarios.length ? `<div class="pf-pessoas">${usuarios.map(linhaUsuario).join('')}</div>` : '<p class="muted" style="margin:0;font-size:.88rem">Ninguém neste perfil.</p>';
    if (!buscando) {
      h += estado.novoUsuarioPerfil === f.chave ? formNovoUsuario(f.chave)
        : `<button class="btn small pf-mais" data-act="pfnovo" data-chave="${esc(f.chave)}">＋ Adicionar pessoa</button>`;
    }
  }
  if (!buscando) {
    const cfg = estado.perfilCfgAberto === f.chave;
    h += `<button class="btn link small pf-cfg-bt" data-act="pfcfg" data-chave="${esc(f.chave)}" aria-expanded="${cfg}"><span aria-hidden="true">⚙️</span> O que este perfil pode fazer <span aria-hidden="true">${cfg ? '▾' : '▸'}</span></button>`;
    if (cfg) h += configPerfil(f);
  }
  return h + '</div>';
}

export function cardAcessos() {
  const lista = estado.perfisCfg || [];
  const semLigacao = estado.usuarios.filter((u) => !u.pessoaId && !semCadastro(u.papel)).length;
  let h = `<div class="card adm root acessos">${cabRoot('acessos', '<span aria-hidden="true">👥</span> Acessos e perfis', `${estado.usuarios.length}${semLigacao ? ` <span class="badge lic">${semLigacao} sem cadastro</span>` : ''}`)}`;
  if (!abertosRoot.has('acessos')) return h + '</div>';
  const termo = paraBusca(estado.usBusca).trim();
  const achou = (u) => !termo || paraBusca(nomeDe(u) + ' ' + (u.email || '')).includes(termo);
  h += `<p class="muted" style="margin:0;font-size:.85rem">Toque no perfil para ver quem tem acesso e dar acesso a mais alguém. Em <b>⚙️</b>, o que o perfil pode ver e editar.</p>
    <div class="acessos-topo"><input type="text" id="us-busca" value="${esc(estado.usBusca || '')}" placeholder="Buscar pessoa por nome ou e-mail" aria-label="Buscar pessoa com acesso" autocomplete="off">
      <button class="btn small" data-act="novoperfil">＋ Novo perfil</button></div>`;
  if (estado.novoPerfil) {
    h += `<form id="f-perfilnovo" class="pf-novo" autocomplete="off">
      <label class="field">Nome do novo perfil<input type="text" id="pn-nome" maxlength="40" required placeholder="Ex.: Admin giras"></label>
      <label class="field">Copiar acessos de<select id="pn-base"><option value="">— nenhum —</option>${lista.filter((f) => f.chave !== 'root').map((f) => `<option value="${esc(f.chave)}">${esc(f.nome)}</option>`).join('')}</select></label>
      <div class="row" style="gap:6px"><button class="btn small primary" type="submit">Criar</button><button class="btn small" type="button" data-act="cancelanovoperfil">Cancelar</button></div></form>`;
  }
  // Buscando: só os perfis com alguém achado, já abertos.
  const grupos = lista.map((f) => [f, estado.usuarios.filter((u) => u.papel === f.chave && achou(u))])
    .filter(([f, us]) => !termo || (us.length && !SEM_EMAIL.includes(f.chave)));
  if (termo && !grupos.length) h += '<p class="muted" style="margin:0">Ninguém encontrado.</p>';
  return h + `<div class="pf-grupos">${grupos.map(([f, us]) => grupoPerfil(f, us, !!termo)).join('')}</div></div>`;
}

// Comissão da Gestão de Conduta e Risco: quem, além do root, vê os relatos (com o nome de quem abriu), responde e
// encaminha pelo WhatsApp. Lista de pessoas da corrente; o servidor guarda e confere (acao condutaComissao).
export function cardComissaoConduta() {
  const membros = estado.conduta?.membros || [];
  const aberto = abertosRoot.has('cdcomissao');
  const h = `<div class="card adm root">${cabRoot('cdcomissao', '<span aria-hidden="true">🔍</span> Comissão de Conduta', estado.conduta ? membros.length : '')}`;
  if (!aberto) return h + '</div>';
  if (!estado.conduta) { carregarConduta(); return h + '<div class="loading">Carregando…</div></div>'; }
  const nomeP = (id) => estado.pessoas.find((p) => p.id === id)?.nome || '(pessoa removida)';
  const chips = membros.length
    ? `<div class="rf-chips">${membros.map((id) => `<span class="rf-chip">${esc(nomeP(id))}<button type="button" class="rf-chip-x" data-act="cdcomrem" data-id="${esc(id)}" aria-label="Tirar ${esc(nomeP(id))} da comissão">−</button></span>`).join('')}</div>`
    : '<p class="muted" style="margin:0">Ninguém além de você por enquanto.</p>';
  const livres = pessoasOrd().filter((p) => !membros.includes(p.id));
  return h + `<p class="muted" style="margin:0;font-size:.85rem">Quem está aqui vê os relatos do bloco 🔍 Gestão de Conduta e Risco (aba Geral) com o nome de quem abriu, marca como lido, responde e encaminha pelo WhatsApp. Ligar o bloco e excluir relato continuam só com você.</p>
    ${chips}
    <div class="rf-add"><select id="cd-com-sel" aria-label="Pessoa para a comissão"><option value="">Escolher pessoa…</option>${livres.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select>
      <button type="button" class="btn small primary pp-ico" data-act="cdcomadd" aria-label="Adicionar à comissão">＋</button></div></div>`;
}

// Cria um perfil novo (sem nenhuma aba marcada) e já deixa selecionado.
export async function criarPerfil() {
  const nome = document.getElementById('pn-nome').value.replace(/\s+/g, ' ').trim();
  if (!nome) { toast('Digite o nome do perfil.'); return; }
  const antes = new Set((estado.perfisCfg || []).map((f) => f.chave));
  const base = (estado.perfisCfg || []).find((f) => f.chave === document.getElementById('pn-base').value);
  if (await acaoUsuarios('perfil', { nome, abas: base?.abas || {} })) {
    estado.novoPerfil = false;
    // O perfil novo já abre, com o ⚙️ aberto para marcar as abas.
    const chave = (estado.perfisCfg.find((f) => !antes.has(f.chave)) || {}).chave;
    if (chave) { abertosRoot.add('pf:' + chave); estado.perfilCfgAberto = chave; }
    toast(base ? `Perfil ${nome} criado com os acessos de ${base.nome}.` : `Perfil ${nome} criado. Marque as abas que ele pode ver e editar.`);
    avisar();
  }
}

export async function renomearPerfil(form) {
  const nome = document.getElementById('pf-nomecfg').value.replace(/\s+/g, ' ').trim();
  if (!nome) { toast('Digite o nome do perfil.'); return; }
  if (await acaoUsuarios('perfil', { chave: form.dataset.chave, nome })) toast('Perfil renomeado.');
}

export const cliquesAcessos = {
  deluser(el) { estado.confirm = null; excluirUsuario(el.dataset.id); },
  uren(el) {
    estado.renomearUsuario = el.dataset.id;
    estado.renomearModo = el.dataset.modo || 'pessoa';
    avisar();
    const inp = document.getElementById('uren-in');
    if (inp) { inp.focus(); if (inp.tagName === 'INPUT') inp.select(); }
  },
  cancelauren() { estado.renomearUsuario = null; avisar(); },
  novoperfil() { estado.novoPerfil = true; avisar(); document.getElementById('pn-nome')?.focus(); },
  // ＋ Adicionar pessoa (um formulário aberto por vez) e ⚙️ O que este perfil pode fazer (um por vez).
  pfnovo(el) { estado.novoUsuarioPerfil = el.dataset.chave; avisar(); document.getElementById('u-pessoa')?.focus(); },
  pfnovocancelar() { estado.novoUsuarioPerfil = null; avisar(); },
  pfcfg(el) { estado.perfilCfgAberto = estado.perfilCfgAberto === el.dataset.chave ? null : el.dataset.chave; estado.confirm = null; avisar(); },
  cancelanovoperfil() { estado.novoPerfil = false; avisar(); },
  async delperfil(el) {
    estado.confirm = null;
    if (await acaoUsuarios('excluirPerfil', { chave: el.dataset.chave })) { estado.perfilCfgAberto = null; toast('Perfil excluído.'); }
  },
};

// Comissão de Conduta: confirmação nativa, como nos administradores da aba Reformas.
export const cliquesComissao = {
  async cdcomadd() {
    const sel = document.getElementById('cd-com-sel');
    if (!sel?.value) { toast('Escolha uma pessoa.'); return; }
    if (!confirm(`Pôr ${sel.selectedOptions[0].textContent} na comissão? Passa a ler todos os relatos, com o nome de quem abriu.`)) return;
    if (await acaoConduta('condutaComissao', { pessoaId: sel.value, incluir: true })) toast('Pessoa adicionada à comissão.');
  },
  async cdcomrem(el) {
    const nomeP = estado.pessoas.find((p) => p.id === el.dataset.id)?.nome || 'esta pessoa';
    if (!confirm(`Tirar ${nomeP} da comissão? Deixa de ver os relatos dos outros.`)) return;
    if (await acaoConduta('condutaComissao', { pessoaId: el.dataset.id, incluir: false })) toast('Pessoa tirada da comissão.');
  },
};

export const mudancasAcessos = {
  // Editar inclui ver; tirar o ver tira o editar.
  pfaba(t) {
    const f = (estado.perfisCfg || []).find((x) => x.chave === t.dataset.chave);
    if (!f) return;
    const a = normalizarAbas(f.abas);
    const x = a[t.dataset.k];
    if (t.dataset.t === 'editar') { x.editar = t.checked; if (t.checked) x.ver = true; } else { x.ver = t.checked; if (!t.checked) x.editar = false; }
    f.abas = a;
    avisar();
    acaoUsuarios('perfil', { chave: f.chave, abas: a });
  },
  papel(t) { atualizarUsuario(t.dataset.id, { papel: t.value }); },
};
