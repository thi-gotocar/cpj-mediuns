// Aba "Admin root" (só o admin root): Acessos e perfis (um bloco só, por perfil), Comissão de Conduta, Quem entrou nas abas, Versão do app e, do Histórico,
// Cadastrar gira antiga e Cadastrar escala e as Regras da casa. Os eventos da casa saíram daqui: o root cadastra no ＋ Evento
// do card 📅 Eventos da aba Geral.

import { PIN_NOVO, PIN_NOVO_MSG } from '/shared/permissoes.js';
import { estado, carregarUsuarios, carregarPerfil, criarUsuario, atualizarUsuario, atualizarPessoa, acaoUsuarios, salvarApelidosEntidade, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { renderAjustesPerfil } from './perfil.js';
import { corpoBackup, cliquesBackup } from './historico.js';
import { LINHA_LABEL, LINHAS_ESCOLHA } from '/shared/regras.js';
import { secao, abertosRoot, cabRoot } from './usuariosComum.js';
import { nomeDe, semCadastro, cardAcessos, cardComissaoConduta, cliquesAcessos, cliquesComissao, mudancasAcessos } from './usuariosAcessos.js';
export { criarPerfil, renomearPerfil } from './usuariosAcessos.js';
import { cardWhatsapp, cardVisitas, cliquesWhatsapp, mudancasWhatsapp } from './usuariosWhatsapp.js';
export { salvarWhatsapp, salvarRecuperacao } from './usuariosWhatsapp.js';
import { cardCasa, cardModulos, cardConfig, cardRegras, cliquesCasa, mudancasCasa } from './usuariosCasa.js';
export { salvarIdentidade, abrirModulos, salvarModulos, salvarConfig, salvarRegras } from './usuariosCasa.js';

export function render() {
  if (estado.usuarios === null) { carregarUsuarios(); return `<div class="loading">Carregando usuários…</div>`; }
  if (abertosRoot.has('ajperfil') && estado.perfil === null) { estado.perfil = undefined; carregarPerfil(); }
  let h = `<section class="panel root-tela"><p class="root-rot">Admin root</p>${cardAcessos()}${cardComissaoConduta()}${cardVisitas()}
    ${secao('Configurações da casa')}${cardCasa()}${cardModulos()}${cardConfig()}${cardRegras()}${cardEntidades()}
    ${secao('Pessoas e histórico')}${cardAjustesPerfil()}${cardBackup()}
    ${secao('Integrações')}${cardWhatsapp()}</section>`;
  return h;
}

function cardBackup() {
  return `<div class="card adm root">${cabRoot('backup', '💾 Backup')}${abertosRoot.has('backup') ? corpoBackup() : ''}</div>`;
}

function cardAjustesPerfil() {
  const aberto = abertosRoot.has('ajperfil');
  let corpo = '';
  if (aberto) {
    if (estado.perfil === undefined) corpo = '<div class="loading">Carregando dados do perfil…</div>';
    else if (estado.perfil?.erro) corpo = `<p class="muted" style="margin:0">${esc(estado.perfil.erro)}</p>`;
    else corpo = renderAjustesPerfil(estado.perfil?.todos || []);
  }
  return `<div class="card adm root">${cabRoot('ajperfil', '⚙️ Ajustes perfil')}${corpo}</div>`;
}

function cardEntidades() {
  const aberto = abertosRoot.has('entidades');
  const aliases = estado.entidadesApelidos || [];
  const ed = estado.entidadeApelidoEdit;
  const editando = ed && ed.index >= 0;
  const atende = ed?.atende || [];
  const opcoes = Object.entries(LINHA_LABEL).map(([k, nome]) => `<option value="${esc(k)}" ${k === ed?.linha ? 'selected' : ''}>${esc(nome)}</option>`).join('');
  const chips = LINHAS_ESCOLHA.map(([k, nome]) => `<label class="chip"><input type="checkbox" name="ea-atende" value="${esc(k)}" data-act="earascunho" ${atende.includes(k) ? 'checked' : ''}> ${esc(nome)}</label>`).join('');
  const rotAtende = (x) => (x.atende?.length ? `<span class="muted" style="display:block;font-size:.85rem">Corrente escolhe: ${esc(x.atende.map((k) => LINHA_LABEL[k] || k).join(', '))}</span>` : '');
  return `<div class="card adm root">${cabRoot('entidades', '🏷️ Entidades das giras', aliases.length)}${!aberto ? '' : `
    <p class="muted" style="margin:0;font-size:.88rem">Crie uma entidade nova ou um nome alternativo para uma linha existente. Elas aparecem no cadastro da gira. Com linha correspondente, valem as regras e afinidades dessa linha; sem linha, é uma entidade nova (sem orixá).</p>
    <form id="f-entidade-alias" data-index="${editando ? ed.index : ''}" autocomplete="off">
      <div class="row">
        <label class="field grow">Nome da entidade<input type="text" id="ea-nome" data-act="earascunho" maxlength="80" required value="${esc(ed?.nome || '')}" placeholder="Ex.: Girão de Esquerda"></label>
        <label class="field grow">Linha correspondente<select id="ea-linha" data-act="earascunho"><option value="">— nenhuma (entidade nova) —</option>${opcoes}</select></label>
      </div>
      <div class="field">Linhas que a corrente pode escolher para atender
        <p class="muted" style="margin:2px 0 6px;font-size:.85rem">Para nomes compostos (ex.: Girão de Esquerda). Quem vai atender escolhe uma delas em Você nesta gira, e At. Extra e Passe que não marcaram nenhuma delas no cadastro cambonam. Sem nenhuma marcada, vale o padrão da linha (entidade nova: sem escolha).</p>
        <div class="lchips">${chips}</div>
      </div>
      <span class="row"><button class="btn small primary" type="submit">${editando ? 'Salvar alteração' : '＋ Incluir entidade'}</button>${ed ? '<button class="btn small" type="button" data-act="cancelaralias">Cancelar</button>' : ''}</span>
    </form>
    ${aliases.length ? `<div class="al-grupos">${aliases.map((x, i) => `<div class="sn-l">
      <span class="sn-nome"><b>${esc(x.nome)}</b><span class="muted"> · ${x.linha ? esc(LINHA_LABEL[x.linha] || x.linha) : 'entidade nova'}</span>${rotAtende(x)}</span>
      <span class="sn-bts">${estado.confirm === 'entalias:' + i
        ? `<button class="btn small danger" data-act="removeralias" data-index="${i}">Confirmar remoção</button><button class="btn small" data-act="cancelaralias">Cancelar</button>`
        : `<button class="btn small" data-act="editaralias" data-index="${i}">Editar</button><button class="btn small" data-act="askalias" data-index="${i}">Remover</button>`}</span>
    </div>`).join('')}</div>` : '<p class="muted" style="margin:0">Nenhuma entidade cadastrada.</p>'}
  `}</div>`;
}
// O que está digitado no bloco Entidades das giras (para o redesenho não apagar).
function rascunhoEntidade(form) {
  return {
    nome: form.querySelector('#ea-nome').value.replace(/\s+/g, ' ').trim(),
    linha: form.querySelector('#ea-linha').value,
    atende: [...form.querySelectorAll('input[name="ea-atende"]:checked')].map((x) => x.value),
    index: form.dataset.index === '' ? -1 : Number(form.dataset.index),
  };
}

export const cliques = {
  ...cliquesAcessos,
  ...cliquesComissao,
  ...cliquesWhatsapp,
  ...cliquesCasa,
  ...cliquesBackup,
  editaralias(el) {
    const index = Number(el.dataset.index);
    const alias = estado.entidadesApelidos?.[index];
    if (!alias) return;
    estado.entidadeApelidoEdit = { ...alias, index };
    estado.confirm = null;
    avisar();
    document.getElementById('ea-nome')?.focus();
  },
  askalias(el) { estado.confirm = 'entalias:' + el.dataset.index; avisar(); },
  async removeralias(el) {
    const index = Number(el.dataset.index);
    const aliases = (estado.entidadesApelidos || []).filter((_, i) => i !== index);
    if (await salvarApelidosEntidade(aliases)) { estado.confirm = null; estado.entidadeApelidoEdit = null; toast('Entidade removida.'); }
  },
  cancelaralias() { estado.confirm = null; estado.entidadeApelidoEdit = null; avisar(); },
  limparentrada(el) { atualizarPessoa(el.dataset.id, { entrada: null }); },
  snabrir(el) {
    estado.senhaEdit = { tipo: el.dataset.tipo, id: el.dataset.id };
    avisar();
    document.getElementById('sn-in')?.focus();
  },
  snfechar() { estado.senhaEdit = null; avisar(); },
  // Limpar a senha da corrente: a pessoa cria outra ao entrar (e-mail, celular ou CPF, confirmando o celular ou o e-mail do cadastro).
  async snlimpar(el) {
    if (!confirm(`Limpar a senha de ${el.dataset.nome}? A pessoa vai criar uma nova ao entrar.`)) return;
    if (await acaoUsuarios('pin', { pessoaId: el.dataset.id, limpar: true })) { estado.senhaEdit = null; toast('Senha limpa.'); avisar(); }
  },
  // Ajustes perfil → Sem senha: abre/fecha a lista; o nome leva para a Senha da pessoa.
  ajsemdobrar() { estado.ajUi.semAberto = !estado.ajUi.semAberto; avisar(); },
  ajsemsenha(el) { Object.assign(estado.ajUi, { pessoa: el.dataset.id, campo: 'senha' }); estado.senhaEdit = null; avisar(); },
};

// Root troca a senha de alguém (depois de tocar em "Confirmar alteração").
export async function confirmarSenha(form) {
  const v = document.getElementById('sn-in').value.trim();
  const { tipo, id } = form.dataset;
  if (tipo === 'pin') {
    if (!PIN_NOVO.test(v)) { toast(PIN_NOVO_MSG); return; }
    if (await acaoUsuarios('pin', { pessoaId: id, senha: v })) { estado.senhaEdit = null; toast('Senha da corrente alterada.'); avisar(); }
  } else {
    if (v.length < 8) { toast('A senha do e-mail precisa ter pelo menos 8 caracteres.'); return; }
    estado.senhaEdit = null;
    await atualizarUsuario(id, { senha: v });
  }
}

// Salva o nome (root sem cadastro) ou a pessoa da corrente ligada ao usuário.
export async function renomear(form) {
  const id = form.dataset.id;
  const v = document.getElementById('uren-in').value;
  estado.renomearUsuario = null;
  if (form.dataset.modo === 'pessoa') {
    const u0 = estado.usuarios.find((x) => x.id === id);
    if (!v && !semCadastro(u0?.papel)) { toast('Escolha a pessoa.'); estado.renomearUsuario = id; return; }
    if ((v || null) === (u0?.pessoaId || null)) { avisar(); return; }
    await atualizarUsuario(id, { pessoaId: v });
  } else {
    const nome = v.replace(/\s+/g, ' ').trim();
    if (!nome) { toast('Digite o nome.'); estado.renomearUsuario = id; return; }
    await atualizarUsuario(id, { nome });
  }
  const u = estado.usuarios.find((x) => x.id === id);
  if (id === estado.me.id && u) { estado.me = { ...estado.me, nome: nomeDe(u), pessoaId: u.pessoaId || null }; avisar(); }
}

export const mudancas = {
  ...mudancasAcessos,
  ...mudancasWhatsapp,
  ...mudancasCasa,
  ajpessoa(t) { estado.ajUi.pessoa = t.value; estado.senhaEdit = null; avisar(); },
  earascunho(t) { const f = t.closest('form'); if (f) estado.entidadeApelidoEdit = rascunhoEntidade(f); },
  ajcampo(t) { estado.ajUi.campo = t.value; estado.senhaEdit = null; avisar(); },
  entrada(t) { atualizarPessoa(t.dataset.id, { entrada: t.value || null }); },
};

export async function salvarApelidoEntidade(form) {
  const { nome, linha, atende, index } = rascunhoEntidade(form);
  estado.entidadeApelidoEdit = { nome, linha, atende, index };
  if (!nome) { toast('Informe o nome da entidade.'); return; }
  const aliases = [...(estado.entidadesApelidos || [])];
  const item = atende.length ? { nome, linha, atende } : { nome, linha };
  if (index >= 0 && aliases[index]) aliases[index] = item;
  else aliases.push(item);
  if (await salvarApelidosEntidade(aliases)) {
    estado.entidadeApelidoEdit = null;
    estado.confirm = null;
    toast(index >= 0 ? 'Entidade atualizada.' : 'Entidade incluída.');
    avisar();
  }
}

export async function enviarFormulario() {
  const val = (id) => document.getElementById(id).value;
  const papel = val('u-papel');
  const pessoaId = val('u-pessoa');
  if (!pessoaId) { toast('Escolha a pessoa da corrente.'); return; }
  const nome = estado.pessoas.find((p) => p.id === pessoaId)?.nome || '';
  try {
    await criarUsuario({ papel, pessoaId });
    estado.novoUsuarioPerfil = null;
    toast(`${nome} agora tem este perfil. A pessoa entra como sempre, pelo login da corrente.`);
    avisar();
  } catch (e) { toast(e.message); avisar(); }
}
