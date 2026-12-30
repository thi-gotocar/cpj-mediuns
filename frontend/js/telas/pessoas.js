// Tela "Pessoas": cadastro da corrente e dos alunos da CPJ (por turma).

import { FUNCOES, turmasLimpeza, CURIMBA, ehCurimba } from '/shared/regras.js';
import { rotuloCorrente } from '/shared/config.js';
import { estado, prefs, salvarPrefs, pode, pessoasOrd, adicionarPessoas, atualizarPessoa, carregarAlunos, acaoAlunos, revelarCpfAluno, lerCpf, acaoUsuarios, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { PIN_NOVO, PIN_NOVO_MSG } from '/shared/permissoes.js';
import { cardOferendasPendentes, cliques as cliquesPerfil } from './perfil.js';
import { cardAlunos, cardExAlunos, cardCadastrosLogin, confirmarPromover, lerCamposAluno } from './pessoasAlunos.js';
export { cabDobra, dBR } from './pessoasComum.js';
import { listaLicencas, cliquesLicencas, mudancasLicencas } from './pessoasLicencas.js';
export { enviarLicenca } from './pessoasLicencas.js';
import { camposDe, resumoLinhas, editorLinhas, mudancasLinhas } from './pessoasLinhas.js';
import { ALUNO, cardAdicionar, blocoAdicionar, cliquesAdicionar, mudancasAdicionar } from './pessoasAdicionar.js';
export { renderAdicionar } from './pessoasAdicionar.js';
import { bloqueados, avisarFicha, limparFicha, abrirFicha, selosPessoa, botaoSenha, camposFicha, lerFicha, salvarFicha, acoesFuncao, cliquesCorrente } from './pessoasCorrente.js';
export { salvarPessoasFuncao } from './pessoasCorrente.js';
import { janelaExcluir, cliquesExcluir } from './pessoasExcluir.js';
export { salvarDadosCadastro, salvarAluno, salvarTurma, salvarAlunosTurma } from './pessoasAlunos.js';

// Ordem das funções exibidas nos totais da Corrente CPJ.
const ORDEM_FUNCOES = ['medium', 'extra', 'passe', 'cambone', 'senha'].map((k) => FUNCOES.find((f) => f.k === k)).filter(Boolean);
// Quadradinhos da Corrente: as funções e, por último, a curimba (cadastrada na corrente, fora do sorteio e do total).
const QUADROS_CORRENTE = [...ORDEM_FUNCOES, { k: CURIMBA, pl: 'Curimba' }];

// Quem é de cada turma da limpeza (para conferir de uma vez). Sub-bloco da Corrente CPJ, com os mesmos quadradinhos.
function blocoTurmas(todas, editar) {
  const com = todas.filter((p) => p.limpeza);
  if (!com.length && !editar) return '';
  const grupos = [
    ...turmasLimpeza().map((t) => ({ chave: String(t), nome: `Turma ${t}`, lista: todas.filter((p) => Number(p.limpeza) === t) })),
    { chave: 'sem', nome: 'Sem turma', lista: todas.filter((p) => !p.limpeza) },
  ];
  const aberta = grupos.some((g) => g.chave === estado.limpezaTurmaAberta) ? estado.limpezaTurmaAberta : null;
  const turmaAtiva = aberta && aberta !== 'sem' ? grupos.find((g) => g.chave === aberta) : null;
  const disponiveis = turmaAtiva ? todas.filter((p) => !p.limpeza) : [];
  return `<div class="sub-bloco fn-limpeza"><div class="grp-h"><h2>🧹 Turmas da limpeza</h2><span class="count">${com.length} de ${todas.length}</span></div>
    <div class="pf-of-totais seis">${grupos.map((g) => `<button type="button" class="pf-of-total fn-limpeza${aberta === g.chave ? ' selecionado' : ''}" data-act="limpezaTurma" data-t="${g.chave}" aria-expanded="${aberta === g.chave}" aria-label="${g.nome}: ${g.lista.length} ${g.lista.length === 1 ? 'pessoa' : 'pessoas'}${aberta === g.chave ? ', recolher lista' : ', expandir lista'}"${!editar && !g.lista.length ? ' disabled' : ''}><b>${g.lista.length}</b><span>${g.nome}</span></button>`).join('')}</div>
    ${aberta ? (() => {
      const g = grupos.find((x) => x.chave === aberta);
      return `<div class="lista-aberta">
        ${g.lista.length ? `<div class="ppl">${g.lista.map((p) => editar
          ? linhaPessoa(p, { funcao: false, simples: true })
          : `<div class="pp"><div class="pp-l1"><span class="nm">${esc(p.nome)}</span><span class="badge pp-limp">🧹 Turma ${p.limpeza || '—'}</span></div></div>`).join('')}</div>`
          : '<p class="nota">Ninguém nesta turma.</p>'}
        ${editar && turmaAtiva ? disponiveis.length ? `<form id="f-limpeza-atribuir" data-rascunho class="limpeza-atribuir" data-t="${turmaAtiva.chave}">
          <label class="field">Adicionar pessoa nesta turma<select id="limpeza-pessoa" required><option value="">— escolha uma pessoa —</option>${disponiveis.map((p) => `<option value="${p.id}">${esc(p.nome)}${ehCurimba(p) ? ' · Curimba' : ` · ${esc(FUNCOES.find((f) => f.k === p.funcao)?.label || p.funcao)}`}</option>`).join('')}</select></label>
          <button class="btn primary" type="submit">＋ Adicionar</button></form>`
          : '<p class="nota">Não há pessoas sem turma de limpeza para adicionar.</p>' : ''}</div>`;
    })() : ''}</div>`;
}

// Uma pessoa (quem edita): linha 1 = nome, função, 🧹 turma, "+ médium de passe" e os botões ✎ (Editar) e 🗑️ (Excluir);
// depois o resumo das entidades. Nada muda fora do Editar: em Editar, nome, função, turma, "+ médium de passe"
// e as entidades ficam editáveis e só são gravados no Salvar (Cancelar descarta).
// selo: false na lista de uma função só (o selo repetiria o quadradinho aberto e aperta o nome).
function linhaPessoa(p, { funcao = true, acoes = true, simples = false, selo = true } = {}) {
  if (simples) {
    if (estado.limpezaPessoaEditando === p.id) {
      return `<div class="pp pp-editando"><form id="f-limpeza-pessoa-ed" data-rascunho class="pp-form limpeza-pessoa-ed" data-id="${p.id}" autocomplete="off">
        <div class="pp-l1"><span class="nm">${esc(p.nome)}</span></div>
        <label class="field">Turma da limpeza<select id="limpeza-turma-ed" required><option value="">— escolha a turma —</option>${turmasLimpeza().map((t) => `<option value="${t}" ${Number(p.limpeza) === t ? 'selected' : ''}>Turma ${t}</option>`).join('')}</select></label>
        <span class="pp-bts"><button class="btn small primary pp-bt" type="submit">Salvar</button><button class="btn small pp-bt" type="button" data-act="cancelLimpezaPessoa">Cancelar</button></span></form></div>`;
    }
    return `<div class="pp"><div class="pp-l1"><span class="nm">${esc(p.nome)}</span>
      <span class="pp-l2"><span class="badge pp-limp" title="Turma da limpeza">🧹 Turma ${p.limpeza || '—'}</span></span>
      ${acoes ? `<span class="pp-bts"><button class="btn small pp-bt pp-ico" data-act="editarLimpezaPessoa" data-id="${p.id}" aria-label="Editar turma de ${esc(p.nome)}" title="Editar turma"><span aria-hidden="true">✎</span></button><button class="btn small pp-bt pp-ico pp-del" data-act="limpezaRemoverAsk" data-id="${p.id}" aria-label="Retirar ${esc(p.nome)} da turma da limpeza" title="Retirar da turma"><span aria-hidden="true">🗑️</span></button></span>` : ''}</div></div>`;
  }
  const ed = estado.renomear === p.id;
  if (!ed) {
    // Linha 1: nome (quebra entre palavras se precisar), função, 🧹 turma e os botões; "+ médium de passe" na linha de baixo.
    return `<div class="pp${bloqueados().includes(p.id) ? ' al-bloqueado' : ''}"><div class="pp-l1"><span class="nm">${esc(p.nome)}${acoes ? selosPessoa(p) : ''}</span>
        <span class="pp-l2">${funcao && selo && !simples ? `<span class="badge pp-fn fn-${p.funcao}">${esc(FUNCOES.find((o) => o.k === p.funcao)?.label || p.funcao)}</span>` : ''}
          <span class="badge pp-limp" title="Turma da limpeza">🧹 ${simples ? 'Turma ' : ''}${p.limpeza || '—'}</span></span>
        ${acoes ? `<span class="pp-bts">${botaoSenha(p)}<button class="btn small pp-bt pp-ico" data-act="ren" data-id="${p.id}" aria-label="Editar ${esc(p.nome)}" title="Editar"><span aria-hidden="true">✎</span></button><button class="btn small pp-bt pp-ico pp-del" data-act="excluirask" data-tipo="p" data-id="${p.id}" aria-label="Excluir ${esc(p.nome)}" title="Excluir"><span aria-hidden="true">🗑️</span></button></span>` : ''}</div>
      ${!simples && p.funcao === 'medium' && p.experiente ? '<div class="pp-l3"><span class="badge new">+ médium de passe</span></div>' : ''}
      ${!simples && camposDe(p).length ? `<div class="pp-res">${resumoLinhas(p)}</div>` : ''}</div>`;
  }
  return `<div class="pp pp-editando"><form id="f-ren" data-rascunho class="pp-form" data-id="${p.id}" data-simples="${simples ? '1' : '0'}" autocomplete="off">
      <div class="pp-l1"><input type="text" id="ren-in" value="${esc(p.nome)}" maxlength="80" autocomplete="off" aria-label="Nome de ${esc(p.nome)}">
        <span class="pp-bts"><button class="btn small primary pp-bt" type="submit">Salvar</button><button class="btn small pp-bt" type="button" data-act="cancelren">Cancelar</button></span></div>
      <div class="pp-l2">${funcao && !simples ? `<select id="ren-func" aria-label="Função de ${esc(p.nome)}">${FUNCOES.map((o) => `<option value="${o.k}" ${o.k === p.funcao ? 'selected' : ''}>${o.label}</option>`).join('')}</select>` : ''}
        <label class="pp-limp ed">🧹 <select class="limp-sel" id="ren-limp" aria-label="Turma da limpeza de ${esc(p.nome)}"><option value="">—</option>${turmasLimpeza().map((t) => `<option value="${t}" ${Number(p.limpeza) === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        ${!simples && p.funcao === 'medium' ? `<label class="check small pp-exp"><input type="checkbox" id="ren-exp" ${p.experiente ? 'checked' : ''}> + médium de passe</label>` : ''}</div>
      ${simples ? '' : camposDe(p).map((c) => editorLinhas(p, c)).join('') + camposFicha(p)}
    </form></div>`;
}

export function render({ embutida = false } = {}) {
  return renderPessoas(embutida).replace(/<\/section>$/, janelaExcluir() + '</section>');
}

function renderPessoas(embutida = false) {
  const todas = pessoasOrd();
  const ps = todas.filter((p) => !ehCurimba(p));   // a corrente (sem a curimba)
  const editar = pode('pessoas:editar');
  const verAlunos = pode('alunos:ver');
  // Os Alunos e os Cadastros pelo login ficam sempre à vista (no Perfil, no bloco principal, como as Oferendas pendentes).
  if (verAlunos && estado.alunos === null) { estado.alunos = undefined; carregarAlunos(); }
  let h = `<section class="panel pessoas-tela">`;
  const podeAdd = editar || pode('alunos:editar');
  // Alunos, Ex-alunos e Cadastros pelo login: no Perfil, seções do bloco principal; fora dele, blocos próprios.
  const dosAlunos = () => (verAlunos ? cardAlunos({ secao: embutida }) + cardExAlunos({ secao: embutida }) : '') + cardCadastrosLogin({ secao: embutida });
  // Perfil que só cuida dos alunos (ex.: Admin oferendas): só o Adicionar e o bloco Alunos.
  if (!pode('pessoas:ver')) return h + (podeAdd ? cardAdicionar(ps) : '') + dosAlunos() + '</section>';
  if (!editar) h += `<p class="leitura" style="margin:0">Lista da corrente, só para consulta.</p>`;
  const add = podeAdd ? blocoAdicionar(ps) : '';
  if (!ps.length) {
    return h + `<div class="card empty"><p class="muted">${editar ? 'Ninguém cadastrado ainda. Digite os nomes abaixo; pode colar uma lista inteira separada por vírgulas.' : 'Ninguém cadastrado ainda.'}</p>${add}</div>${dosAlunos()}</section>`;
  }
  const funcaoCorrenteAberta = estado.correnteFuncaoAberta;
  const semAcesso = editar ? todas.filter((p) => bloqueados().includes(p.id)) : [];
  // Bloqueados só aparece quando há alguém: são os mesmos das funções, juntos.
  const quadros = semAcesso.length ? [...QUADROS_CORRENTE, { k: 'bloqueados', pl: 'Bloqueados' }] : QUADROS_CORRENTE;
  const pessoasPorFuncao = Object.fromEntries(quadros.map((f) => [f.k, f.k === 'bloqueados' ? semAcesso : todas.filter((p) => p.funcao === f.k)]));
  // A curimba na lista: como no sub-bloco da limpeza (sem função e sem as linhas, que ela não tem).
  const linhaCorrente = (p) => (!ehCurimba(p) ? linhaPessoa(p, { acoes: editar, selo: funcaoCorrenteAberta === 'bloqueados' })
    : editar ? linhaPessoa(p, { funcao: false })
      : `<div class="pp"><div class="pp-l1"><span class="nm">${esc(p.nome)}</span>${p.limpeza ? `<span class="badge pp-limp">🧹 Turma ${p.limpeza}</span>` : ''}</div></div>`);
  // Quem edita abre também a função vazia, para adicionar nela.
  const correnteListaAberta = pessoasPorFuncao[funcaoCorrenteAberta] && (pessoasPorFuncao[funcaoCorrenteAberta].length || (editar && funcaoCorrenteAberta !== 'bloqueados')) ? funcaoCorrenteAberta : null;
  // Ordem: Corrente (funções, Turmas da limpeza, Oferendas pendentes, licenças e, no fim, o Adicionar), Alunos.
  h += `<div class="card pp-card fn-corrente corrente-card"><div class="grp-h"><h2><span class="estrela-ouro" aria-hidden="true">★</span> ${esc(rotuloCorrente())}</h2><span class="count">${ps.length} pessoa${ps.length === 1 ? '' : 's'}</span></div>
    <div class="pf-of-totais seis">${quadros.map((f) => {
      const abertas = pessoasPorFuncao[f.k];
      const aberta = funcaoCorrenteAberta === f.k;
      // Mesmo quadrado do bloco Oferendas pendentes (pf-of-total): nome em cima, número embaixo.
      return `<button type="button" class="pf-of-total fn-${f.k}${aberta ? ' selecionado' : ''}" data-act="correnteFuncao" data-f="${f.k}" aria-expanded="${aberta}" aria-label="${f.pl}: ${abertas.length} pessoas${aberta ? ', recolher lista' : ', expandir lista'}"${abertas.length || editar ? '' : ' disabled'}><b>${abertas.length}</b><span>${f.k === 'extra' ? 'At. Extra' : f.pl}</span></button>`;
    }).join('')}</div>
    ${correnteListaAberta === CURIMBA ? '<p class="nota">A curimba não conta presença nem falta, não entra no sorteio nem no total da corrente.</p>' : ''}
    ${correnteListaAberta ? `<div class="lista-aberta">${acoesFuncao(correnteListaAberta, quadros.find((f) => f.k === correnteListaAberta).pl, pessoasPorFuncao[correnteListaAberta])}
      ${pessoasPorFuncao[correnteListaAberta].length ? `<div class="ppl">${pessoasPorFuncao[correnteListaAberta].map(linhaCorrente).join('')}</div>` : '<p class="nota">Ninguém nesta função.</p>'}</div>` : ''}
${cardOferendasPendentes()}${embutida ? dosAlunos() : ''}`;
  // licença: só a corrente; no Perfil, o Adicionar é o primeiro bloco da sub-aba Corrente (renderAdicionar).
  const resto = `${blocoTurmas(todas, editar)}${listaLicencas(ps, editar)}${embutida ? '' : add}`;
  return `${h}${resto}</div>${embutida ? '' : dosAlunos()}</section>`;
}

export const cliques = {
  ...cliquesLicencas,
  ...cliquesAdicionar,
  ...cliquesExcluir,
  ...cliquesCorrente,
  cadquadro(el) { estado.cadQuadro = estado.cadQuadro === el.dataset.q ? null : el.dataset.q; estado.cadEditar = null; estado.cadAberto = null; avisar(); },
  cadpessoa(el) { estado.cadAberto = estado.cadAberto === el.dataset.id ? null : el.dataset.id; avisar(); },
  cadeditar(el) { estado.cadEditar = el.dataset.id; estado.alunoCpfRemover = null; estado.alunoCpfVisto = null; estado.alunoRasc = null; avisar(); document.getElementById('cad-nc')?.focus(); },
  cadeditarfechar() { estado.cadEditar = null; estado.alunoCpfRemover = null; estado.alunoCpfVisto = null; estado.alunoRasc = null; avisar(); },
  async cadmover(el) {
    const C = estado.alunos?.cadastros;
    const destino = document.getElementById('cad-' + el.dataset.id)?.value;
    if (!destino) { toast('Escolha para onde vai.'); return; }
    const nome = el.dataset.nome;
    let ok;
    if (destino === 'corrente') {
      if (!confirm(`Passar ${nome} para a corrente como Cambone? O cadastro, a senha e o CPF vão junto.`)) return;
      ok = await acaoAlunos('promoverAlunoCPJ', { id: el.dataset.id });
    } else {
      const turmaId = destino === 'consulente' ? C.turmaConsulentes : destino === 'oferenda' ? C.turmaOferenda : destino.slice(2);
      ok = await acaoAlunos('aluno', { id: el.dataset.id, turmaId });
    }
    if (!ok) return;
    toast(destino === 'corrente' ? `${nome} agora é da corrente.` : destino === 'consulente' ? `${nome} agora é consulente.` : destino === 'oferenda' ? `${nome} agora está no grupo Oferenda.` : `${nome} foi para a turma.`);
    carregarAlunos();   // os quadradinhos voltam com as contas novas
  },
  // Bloco Oferendas pendentes (vem da aba Perfil).
  pfdobra: (el) => cliquesPerfil.pfdobra(el),
  pfofertas: (el) => cliquesPerfil.pfofertas(el),
  // Alunos: tocar no título minimiza/abre (minimizar fecha a turma aberta).
  dobraralunos() {
    estado.alunosAberto = !estado.alunosAberto;
    if (!estado.alunosAberto) { estado.alunosTurmaAberta = null; estado.alunosAdicionarTurma = null; estado.editAluno = null; estado.editTurma = null; if (!estado.alunosPromover?.enviando) estado.alunosPromover = null; }
    avisar();
  },
  correnteFuncao(el) {
    estado.correnteFuncaoAberta = estado.correnteFuncaoAberta === el.dataset.f ? null : el.dataset.f;
    estado.correnteAdicionar = null;
    if (estado.correnteFuncaoAberta) estado.limpezaTurmaAberta = null;
    avisar();
  },
  limpezaTurma(el) {
    estado.limpezaTurmaAberta = estado.limpezaTurmaAberta === el.dataset.t ? null : el.dataset.t;
    if (estado.limpezaTurmaAberta) estado.correnteFuncaoAberta = null;
    avisar();
  },
  alunosTurma(el) {
    estado.alunosTurmaAberta = estado.alunosTurmaAberta === el.dataset.t ? null : el.dataset.t;
    estado.alunosAdicionarTurma = null;
    if (!estado.alunosPromover?.enviando) estado.alunosPromover = null;
    avisar();
  },
  abrirAddAlunosTurma(el) {
    estado.alunosAdicionarTurma = el.dataset.id;
    avisar();
    document.getElementById('alunos-turma-nomes')?.focus();
  },
  cancelarAddAlunosTurma() { estado.alunosAdicionarTurma = null; avisar(); },
  // UP CPJ: escolhe os alunos da turma aberta e, no Confirmar, promove um por um para a Corrente como Cambone.
  abrirPromover(el) {
    estado.alunosPromover = { turma: el.dataset.id, ids: [], enviando: false };
    estado.alunosAdicionarTurma = null; estado.editAluno = null; estado.editTurma = null;
    avisar();
  },
  cancelarPromover() { estado.alunosPromover = null; avisar(); },
  confirmarPromover,
  async atribuirLimpeza(form) {
    const pessoaId = document.getElementById('limpeza-pessoa')?.value;
    if (!pessoaId) { toast('Escolha uma pessoa.'); return; }
    const pessoa = estado.pessoas.find((p) => p.id === pessoaId);
    if (!pessoa) { toast('Pessoa não encontrada. Atualize a tela e tente novamente.'); return; }
    if (pessoa.limpeza) { toast('Esta pessoa já pertence a uma turma de limpeza.'); return; }
    if (await atualizarPessoa(pessoaId, { limpeza: Number(form.dataset.t) })) {
      toast('Pessoa adicionada à turma.');
      avisar();
    }
  },
  ren(el) {
    estado.correnteAdicionar = null;
    abrirFicha(el.dataset.id);
    avisar();
  },
  editarLimpezaPessoa(el) { estado.limpezaPessoaEditando = el.dataset.id; avisar(); },
  cancelLimpezaPessoa() { estado.limpezaPessoaEditando = null; avisar(); },
  cancelren() { estado.renomear = null; limparFicha(); avisar(); },
  // "＋" ao lado da turma: cadastra uma turma nova e já deixa escolhida.
  async novaturma() {
    const nome = prompt('Nome da nova turma (ex.: Turma 12):');
    if (nome === null) return;
    const n = nome.replace(/\s+/g, ' ').trim();
    if (!n) { toast('Digite o nome da turma.'); return; }
    estado.addRascunho = document.getElementById('f-nome')?.value || '';
    const r = await acaoAlunos('turma', { nome: n });
    const t = r && r.turmas.find((x) => x.nome.toLowerCase() === n.toLowerCase());
    if (t) { estado.turmaSel = t.id; toast(`${t.nome} criada.`); avisar(); }
  },
  editaluno(el) {
    estado.editAluno = el.dataset.id;
    const aluno = estado.alunos?.alunos?.find((a) => a.id === el.dataset.id);
    estado.alunosTurmaAberta = aluno?.turmaId || 'sem';
    avisar();
    document.getElementById('al-nome')?.focus();
  },
  cancelaluno() { estado.editAluno = null; estado.alunoCpfRemover = null; estado.alunoCpfVisto = null; estado.alunoRasc = null; avisar(); },
  alcpfremover(el) { estado.alunoCpfRemover = el.dataset.id; estado.alunoCpfVisto = null; avisarFicha(); },
  alcpfmanter() { estado.alunoCpfRemover = null; avisarFicha(); },
  // Mostrar: busca o número inteiro e esconde sozinho em 30 s (como no Perfil).
  async alcpfver(el) {
    const id = el.dataset.id;
    if (estado.alunoCpfVisto?.id === id) { estado.alunoCpfVisto = null; avisarFicha(); return; }
    const cpf = estado.pessoaCpf?.id === id ? (await lerCpf(id, true))?.cpf : await revelarCpfAluno(id);
    if (!cpf) return;
    estado.alunoCpfVisto = { id, cpf };
    avisarFicha();
    setTimeout(() => { if (estado.alunoCpfVisto?.id === id) { estado.alunoCpfVisto = null; avisarFicha(); } }, 30000);
  },
  editturma(el) { estado.editTurma = el.dataset.id; estado.alunosTurmaAberta = el.dataset.id; avisar(); document.getElementById('turma-nome')?.select(); },
  cancelturma() { estado.editTurma = null; avisar(); },
  delaluno(el) { estado.confirm = null; acaoAlunos('excluirAluno', { id: el.dataset.id }); },
  exAlunosQuadro(el) { estado.exAlunosQuadro = estado.exAlunosQuadro === el.dataset.q ? null : el.dataset.q; avisar(); },
  async bloquearAluno(el) {
    const bloqueado = !!el.dataset.v;
    if (await acaoAlunos('aluno', { id: el.dataset.id, bloqueado })) toast(bloqueado ? 'Acesso ao app bloqueado.' : 'Acesso ao app liberado.');
  },
  async reporAluno(el) {
    const repor = !!el.dataset.v;
    if (await acaoAlunos('aluno', { id: el.dataset.id, repor })) toast(repor ? 'Pode repor amaci sem custo.' : 'Agora só repõe pagando.');
  },
  async reativarAluno(el) { if (await acaoAlunos('reativarAluno', { id: el.dataset.id })) toast('Voltou para os alunos.'); },
  // Root: o mesmo para quem é da corrente.
  async senhapessoa(el) {
    const { id, nome } = el.dataset;
    const senha = prompt(`Nova senha de ${nome}: de 6 a 8 números.\nDeixe em branco para LIMPAR a senha (a pessoa cria outra ao entrar).`);
    if (senha === null) return;
    if (!senha.trim()) {
      if (!confirm(`Limpar a senha de ${nome}? A pessoa vai criar uma nova ao entrar, confirmando o celular ou o e-mail.`)) return;
      if (await acaoUsuarios('pin', { pessoaId: id, limpar: true })) toast('Senha limpa.');
      return;
    }
    if (!PIN_NOVO.test(senha.trim())) { toast(PIN_NOVO_MSG); return; }
    if (await acaoUsuarios('pin', { pessoaId: id, senha: senha.trim() })) toast('Senha alterada.');
  },
  // Root: nova senha para o aluno que esqueceu, ou em branco para limpar (ele cria outra ao entrar);
  // as sessões abertas dele são encerradas.
  async senhaaluno(el) {
    const senha = prompt(`Nova senha de ${el.dataset.nome}: de 6 a 8 números.\nDeixe em branco para LIMPAR a senha (o aluno cria outra ao entrar).`);
    if (senha === null) return;
    if (!senha.trim()) {
      if (!confirm(`Limpar a senha de ${el.dataset.nome}? Ele vai criar uma nova ao entrar, confirmando o celular ou o e-mail.`)) return;
      if (await acaoUsuarios('pinAluno', { alunoId: el.dataset.id, limpar: true })) toast('Senha do aluno limpa.');
      return;
    }
    if (!PIN_NOVO.test(senha.trim())) { toast(PIN_NOVO_MSG); return; }
    if (await acaoUsuarios('pinAluno', { alunoId: el.dataset.id, senha: senha.trim() })) toast('Senha do aluno alterada.');
  },
};

// Salva o nome editado (Enter ou "Salvar").
export async function renomear(form) {
  const id = form.dataset.id;
  const novo = document.getElementById('ren-in').value.trim().replace(/\s+/g, ' ');
  const sel = document.getElementById('ren-limp');
  const fn = document.getElementById('ren-func');
  const exp = document.getElementById('ren-exp');
  const p = estado.pessoas.find((x) => x.id === id);
  let novaTurmaLimpeza;
  if (!novo) { toast('Digite o nome.'); return; }
  if (!p) { estado.renomear = null; avisar(); return; }
  const patch = {};
  if (novo !== p.nome) {
    if (estado.pessoas.some((x) => x.id !== id && x.nome.toLowerCase() === novo.toLowerCase())) { toast('Já existe um cadastro com esse nome.'); return; }
    patch.nome = novo;
  }

  const turma = sel && sel.value ? Number(sel.value) : null;
  if (sel && turma !== (p.limpeza ? Number(p.limpeza) : null)) {
    patch.limpeza = turma;
    novaTurmaLimpeza = turma ? String(turma) : 'sem';
  }
  if (fn && fn.value !== p.funcao) patch.funcao = fn.value;
  if (exp && exp.checked !== !!p.experiente) patch.experiente = exp.checked;
  // Entidades marcadas em cada escolha (Todas / linhas).
  if (form.dataset.simples !== '1') camposDe(p).forEach((c) => {
    const ls = [...form.querySelectorAll(`input[data-act="lnedit"][data-c="${c}"][data-l]:checked`)].map((i) => i.dataset.l).sort();
    if (ls.join() !== [...(p[c] || [])].sort().join()) patch[c] = ls;
  });
  // Contato, CPF e bloqueio primeiro: se o servidor recusar, o formulário continua aberto.
  const ficha = form.dataset.simples !== '1' ? lerFicha(id) : {};
  if (Object.keys(ficha).length && !(await salvarFicha(id, ficha))) return;
  estado.renomear = null;
  limparFicha();
  if (!Object.keys(patch).length) {
    avisar();
    if (Object.keys(ficha).length) toast('bloqueado' in ficha ? (ficha.bloqueado ? 'Acesso ao app bloqueado.' : 'Acesso ao app liberado.') : 'Alterações salvas.');
    return;
  }
  if (await atualizarPessoa(id, patch)) {
    if (novaTurmaLimpeza) {
      estado.limpezaTurmaAberta = novaTurmaLimpeza;
      estado.correnteFuncaoAberta = null;
      avisar();
    }
    toast('Alterações salvas.');
  }
}

export async function salvarTurmaLimpeza(form) {
  const turma = Number(document.getElementById('limpeza-turma-ed')?.value);
  if (!turmasLimpeza().includes(turma)) { toast('Escolha uma turma da limpeza.'); return; }
  if (await atualizarPessoa(form.dataset.id, { limpeza: turma })) {
    estado.limpezaPessoaEditando = null;
    estado.limpezaTurmaAberta = String(turma);
    toast('Turma da limpeza alterada.');
    avisar();
  }
}

export const mudancas = {
  ...mudancasLicencas,
  ...mudancasLinhas,
  ...mudancasAdicionar,
  // UP CPJ: marca/desmarca o aluno (o número no Confirmar acompanha).
  promoverSel(t) {
    const sel = estado.alunosPromover;
    if (!sel) return;
    sel.ids = t.checked ? [...new Set([...sel.ids, t.dataset.id])] : sel.ids.filter((x) => x !== t.dataset.id);
    avisar();
  },
  async exorigem(t) { if (await acaoAlunos('aluno', { id: t.dataset.id, turmaOrigem: t.value })) toast('Última turma salva.'); },
  exp(t) { atualizarPessoa(t.dataset.id, { experiente: t.checked }); },
  func(t) { atualizarPessoa(t.dataset.id, { funcao: t.value }); },
  limpeza(t) { atualizarPessoa(t.dataset.id, { limpeza: t.value ? Number(t.value) : null }); },
};

export async function enviarCurimba() {
  const inp = document.getElementById('cur-nome');
  if (!inp.value.trim()) { toast('Digite pelo menos um nome.'); return; }
  try {
    const n = await adicionarPessoas(inp.value, CURIMBA);
    toast(n ? `${n} adicionada${n > 1 ? 's' : ''} na curimba.` : 'Esses nomes já estão cadastrados.');
    const novo = document.getElementById('cur-nome');
    if (novo) { novo.value = ''; novo.focus(); }
  } catch (e) { toast(e.message); avisar(); }
}

export async function enviarFormulario() {
  const inp = document.getElementById('f-nome');
  const funcao = document.getElementById('f-func').value;
  prefs.lastFunc = funcao;
  salvarPrefs();
  if (!inp.value.trim()) { toast('Digite pelo menos um nome.'); return; }
  estado.addRascunho = inp.value;   // se der erro, o que foi digitado continua lá
  if (funcao === ALUNO) {
    const turmaId = document.getElementById('f-turma').value;
    estado.turmaSel = turmaId;
    const r = await acaoAlunos('alunos', { nome: inp.value, turmaId, ...lerCamposAluno('fa') });
    if (!r) return;
    estado.addRascunho = '';
    estado.alunoRasc = null;
    document.getElementById('f-add')?.reset();   // salvou: o redesenho não devolve o que foi digitado
    avisar();
    const t = r.turmas.find((x) => x.id === turmaId);
    toast(r.criadas ? `${r.criadas} aluno${r.criadas > 1 ? 's' : ''} na ${t ? t.nome : 'turma'}.` : 'Esses alunos já estão cadastrados.');
    const novo = document.getElementById('f-nome');
    if (novo) { novo.value = ''; novo.focus(); }
    return;
  }
  try {
    const n = await adicionarPessoas(inp.value, funcao);
    estado.addRascunho = '';
    const label = FUNCOES.find((f) => f.k === funcao).label;
    toast(n ? `${n} adicionada${n > 1 ? 's' : ''} como ${label}.` : 'Esses nomes já estão cadastrados.');
    const novo = document.getElementById('f-nome');
    if (novo) { novo.value = ''; novo.focus(); }
  } catch (e) { toast(e.message); avisar(); }
}

