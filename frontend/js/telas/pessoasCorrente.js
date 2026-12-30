// Pessoas: o que o bloco da Corrente tem igual ao dos Alunos (contato, CPF, bloqueio, selos, WhatsApp da lista e o
// adicionar na função aberta). Cada parte segue a permissão que já vale no Perfil: contato, quem edita o Perfil;
// CPF e senha, só o admin root; bloquear, quem edita Pessoas; pagamentos em atraso, quem vê a aba ASAAS.

import { FUNCOES } from '/shared/regras.js';
import { soDigitos } from '/shared/formato.js';
import { emailValido, cpfValido } from '/shared/perfil.js';
import { estado, pode, adicionarPessoas, carregarBloqueados, bloquearPessoa, carregarPerfil, salvarInfoDe, lerCpf, salvarCpf, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { ICONE_WHATS } from './giraComum.js';
import { camposAluno, lerCamposAluno } from './pessoasAlunos.js';

const root = () => pode('usuarios:gerenciar');
const infoDe = (id) => estado.perfil?.todos?.find((t) => t.pessoaId === id)?.perfil?.info;
const dadosDe = (id) => {
  const i = infoDe(id) || {};
  const c = estado.pessoaCpf?.id === id ? estado.pessoaCpf : {};
  return { nomeCompleto: i.nome || '', celular: soDigitos(i.celular || ''), email: i.email || '', temCpf: !!c.tem, cpf: c.mascarado || '' };
};

export const bloqueados = () => {
  if (estado.bloqueados === null && pode('pessoas:editar')) { estado.bloqueados = undefined; carregarBloqueados(); }
  return estado.bloqueados || [];
};

// Redesenha sem perder as caixinhas marcadas do Editar (o rascunho dos formulários guarda só os textos).
export function avisarFicha() {
  const form = () => document.querySelector('#f-ren, #f-aluno');
  const antes = form();
  const caixas = antes ? [...antes.querySelectorAll('input[type="checkbox"][id]')].map((i) => [i.id, i.checked]) : [];
  avisar();
  const depois = form();
  if (!depois || depois.dataset.id !== antes?.dataset.id) return;
  caixas.forEach(([id, v]) => { const i = document.getElementById(id); if (i) i.checked = v; });
}

export function limparFicha() {
  Object.assign(estado, { pessoaCpf: null, alunoRasc: null, alunoCpfRemover: null, alunoCpfVisto: null });
}

export function abrirFicha(id) {
  limparFicha();
  estado.renomear = id;
  if (!root()) return;
  lerCpf(id).then((r) => {
    if (!r || estado.renomear !== id) return;
    estado.pessoaCpf = { id, ...r };
    avisarFicha();
  });
}

// ---------- linha da pessoa ----------
export function selosPessoa(p) {
  const A = estado.atrasos;
  const n = A?.root ? (A.atrasos || []).filter((a) => a.pessoaId === p.id).length : 0;
  const nc = infoDe(p.id)?.nome;
  return `${bloqueados().includes(p.id) ? ' <span class="badge re" title="Acesso ao app bloqueado">🚫 bloqueado</span>' : ''}${n ? ` <span class="badge re" title="Pagamentos em atraso">${n} em atraso</span>` : ''}${nc && nc !== p.nome ? `<small class="muted al-nc">${esc(nc)}</small>` : ''}`;
}

export const botaoSenha = (p) => (root()
  ? `<button class="btn small pp-bt pp-ico" type="button" data-act="senhapessoa" data-id="${p.id}" data-nome="${esc(p.nome)}" aria-label="Definir senha de ${esc(p.nome)}" title="Definir senha"><span aria-hidden="true">🔑</span></button>` : '');

// Em Editar: contato e CPF (se este perfil pode ver) e o bloqueio.
export function camposFicha(p) {
  const contato = pode('perfil:corrente') && infoDe(p.id) ? camposAluno('ren', dadosDe(p.id), p.id, { cpf: root() }) : '';
  const bloqueio = Array.isArray(estado.bloqueados) && p.id !== estado.me?.pessoaId
    ? `<label class="of-sw al-bloq"><input type="checkbox" role="switch" id="ren-bloq" ${bloqueados().includes(p.id) ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><span><b>Bloquear acesso ao app</b><small class="muted">Não entra; o cadastro continua.</small></span></label>` : '';
  return contato + bloqueio;
}

// O que mudou no contato, no CPF e no bloqueio. Ler antes de gravar: cada gravação redesenha a tela.
export function lerFicha(id) {
  const d = document.getElementById('ren-nc') ? lerCamposAluno('ren', dadosDe(id), id) : {};
  const caixa = document.getElementById('ren-bloq');
  return { ...d, ...(caixa && caixa.checked !== bloqueados().includes(id) ? { bloqueado: caixa.checked } : {}) };
}

// Contato ou CPF inválido: avisa antes de gravar qualquer parte. → a mensagem, ou ''
function erroContato({ celular, email, cpf }) {
  if (celular && (celular.length < 10 || celular.length > 11)) return 'Celular inválido: use DDD e número (10 ou 11 números).';
  if (email && !emailValido(email)) return 'E-mail inválido.';
  if (cpf && !cpfValido(cpf)) return 'CPF inválido. Confira os 11 números.';
  return '';
}

// Grava na ordem em que um erro não redesenha a tela: o formulário continua com o que foi digitado.
export async function salvarFicha(id, d) {
  const erro = erroContato(d);
  if (erro) { toast(erro); return false; }
  if ('cpf' in d && !(await salvarCpf(id, d.cpf))) return false;
  if ('bloqueado' in d && !(await bloquearPessoa(id, d.bloqueado))) return false;
  const info = { ...('nomeCompleto' in d ? { nome: d.nomeCompleto } : {}), ...('celular' in d ? { celular: d.celular } : {}), ...('email' in d ? { email: d.email } : {}) };
  return !Object.keys(info).length || salvarInfoDe(id, info);
}

// ---------- função aberta: adicionar e WhatsApp ----------
const rotulo = (k) => FUNCOES.find((f) => f.k === k)?.label || k;

function textoLista(titulo, lista) {
  const n = lista.length;
  return `*★ ${titulo}*\n${n} pessoa${n === 1 ? '' : 's'}\n\n${lista.map((p, i) => `${i + 1}. ${p.nome}`).join('\n')}`;
}

export function acoesFuncao(k, titulo, lista) {
  if (!pode('pessoas:editar')) return '';
  const add = estado.correnteAdicionar === k;
  const real = FUNCOES.some((f) => f.k === k);   // "Bloqueados" é só um filtro
  const wa = lista.length && real ? `<a class="btn small pp-ico wa-bt al-wa" href="https://wa.me/?text=${encodeURIComponent(textoLista(titulo, lista))}" target="_blank" rel="noopener" aria-label="Compartilhar a lista de ${esc(titulo)} no WhatsApp" title="Compartilhar no WhatsApp"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span></a>` : '';
  if (!real) return '';
  const contato = pode('perfil:corrente');
  return `<div class="al-acoes">${add ? '' : `<button class="btn small" type="button" data-act="abrirAddFuncao" data-f="${k}">＋ Adicionar ${esc(rotulo(k))}</button>`}<span class="pp-bts">${wa}</span></div>
    ${add ? `<form id="f-pessoas-funcao" data-rascunho class="al-add-form" data-id="${k}" autocomplete="off">
      <label class="field">Nome (ou vários separados por vírgula)<input type="text" id="pessoas-funcao-nomes" maxlength="4000" required autocomplete="off"></label>
      ${contato ? `<p class="nota al-nota">Dados abaixo: opcionais e só quando é uma pessoa de cada vez.</p>${camposAluno('pe', {}, '', { cpf: root() })}` : ''}
      <span class="pp-bts"><button class="btn small primary pp-bt" type="submit">Adicionar</button><button class="btn small pp-bt" type="button" data-act="cancelarAddFuncao">Cancelar</button></span></form>` : ''}`;
}

export async function salvarPessoasFuncao(form) {
  const k = form.dataset.id;
  const texto = document.getElementById('pessoas-funcao-nomes').value;
  const nomes = texto.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  if (!nomes.length) { toast('Digite pelo menos um nome.'); return; }
  const d = document.getElementById('pe-nc') ? lerCamposAluno('pe') : {};
  const temDados = Object.keys(d).length > 0;
  if (temDados && nomes.length > 1) { toast('Para cadastrar várias de uma vez, deixe os dados em branco e preencha depois em Editar.'); return; }
  const erro = erroContato(d);
  if (erro) { toast(erro); return; }
  let n;
  try { n = await adicionarPessoas(texto, k); } catch (e) { toast(e.message); return; }
  estado.correnteAdicionar = null;
  estado.correnteFuncaoAberta = k;
  limparFicha();
  if (!n) { toast('Esses nomes já estão cadastrados.'); avisar(); return; }
  const nova = temDados && estado.pessoas.find((p) => !p.saida && p.nome.toLowerCase() === nomes[0].toLowerCase());
  const ok = !nova || await salvarFicha(nova.id, d);
  if (pode('perfil:corrente')) await carregarPerfil();   // a pessoa nova entra na lista de perfis
  if (ok) toast(`${n} adicionada${n > 1 ? 's' : ''} como ${rotulo(k)}.`);
  else {
    // A pessoa foi criada, mas os dados não (ex.: celular já usado): abre o Editar dela com o que foi digitado.
    abrirFicha(nova.id);
    estado.alunoRasc = { pre: 'ren', nc: d.nomeCompleto || '', cel: d.celular || '', em: d.email || '', cpf: d.cpf || '' };
  }
  avisar();
}

export const cliquesCorrente = {
  abrirAddFuncao(el) { limparFicha(); estado.renomear = null; estado.correnteAdicionar = el.dataset.f; avisar(); document.getElementById('pessoas-funcao-nomes')?.focus(); },
  cancelarAddFuncao() { estado.correnteAdicionar = null; estado.alunoRasc = null; avisar(); },
};
