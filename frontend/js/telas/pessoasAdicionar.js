// Pessoas: bloco Adicionar (corrente ou aluno, com a turma e os dados do aluno).

import { FUNCOES, ehCurimba } from '/shared/regras.js';
import { estado, prefs, salvarPrefs, pode, pessoasOrd, avisar } from '../estado.js';
import { esc, hoje } from '../util.js';
import { camposAluno } from './pessoasAlunos.js';
import { cabDobra } from './pessoasComum.js';
import { historicoLicencas } from './pessoasLicencas.js';

// "Adicionar": escolhe o que cadastrar (pessoas da corrente, licença ou curimba).
// Quem vê a corrente: botão no fim do bloco Corrente CPJ, que abre o cadastro ali mesmo.
// Quem só cuida dos alunos: card próprio.
const MODOS = [['pessoas', 'Pessoas'], ['licenca', 'Licença'], ['curimba', 'Curimba']];

export const ALUNO = 'aluno';

// Funções que este perfil pode cadastrar: a corrente (quem edita Pessoas) e/ou Aluno (quem edita Alunos).
const funcoesCadastro = () => [
  ...(pode('pessoas:editar') ? FUNCOES.map((f) => [f.k, f.label]) : []),
  ...(pode('alunos:editar') ? [[ALUNO, 'Aluno']] : []),
];

const addAberto = (ps) => estado.addAberto ?? (pode('pessoas:editar') && !ps.length);

export function cardAdicionar(ps) {
  const aberto = addAberto(ps);
  return `<div class="card adm">${cabDobra('dobraradd', '＋ Adicionar', '', aberto)}${aberto ? conteudoAdicionar(ps) : ''}</div>`;
}

export function blocoAdicionar(ps) {
  if (!addAberto(ps)) return `<div class="sub-bloco"><button class="btn primary" type="button" data-act="dobraradd">＋ Adicionar</button></div>`;
  return `<div class="sub-bloco">${cabDobra('dobraradd', '＋ Adicionar', '', true)}${conteudoAdicionar(ps)}</div>`;
}

function conteudoAdicionar(ps) {
  const corrente = pode('pessoas:editar');
  const modo = corrente ? estado.addModo || 'pessoas' : 'pessoas';
  let h = corrente ? `<div class="seg add-seg" role="group" aria-label="O que adicionar">${MODOS.map(([k, t]) => `<button data-act="addmodo" data-v="${k}" aria-pressed="${modo === k}">${t}</button>`).join('')}</div>` : '';
  if (modo === 'pessoas') {
    const fs = funcoesCadastro();
    const func = fs.some(([k]) => k === prefs.lastFunc) ? prefs.lastFunc : fs[0][0];
    const turmas = estado.alunos?.turmas || [];
    const turmaSel = turmas.some((t) => t.id === estado.turmaSel) ? estado.turmaSel : turmas[turmas.length - 1]?.id || '';
    h += `<form id="f-add" data-rascunho class="row">
      <label class="field" style="flex:0 1 150px">Função<select id="f-func" data-act="funcnova">${fs.map(([k, l]) => `<option value="${k}" ${k === func ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field add-turma" id="f-turma-campo" ${func === ALUNO ? '' : 'hidden'}>Turma<span class="turma-sel"><select id="f-turma" data-act="turmasel">${turmas.map((t) => `<option value="${t.id}" ${t.id === turmaSel ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select><button class="btn" type="button" data-act="novaturma" title="Adicionar turma" aria-label="Adicionar turma">＋</button></span></label>
      <label class="field grow">Nome<input type="text" id="f-nome" placeholder="Um nome, ou vários separados por vírgula" autocomplete="off" maxlength="4000" value="${esc(estado.addRascunho || '')}"></label>
      <div class="al-add-dados" id="f-dados-campo" ${func === ALUNO ? '' : 'hidden'}><p class="nota al-nota">Dados do aluno: opcionais e só quando é um aluno de cada vez.</p>${camposAluno('fa')}</div>
      <button class="btn primary" type="submit">Adicionar</button></form>`;
  } else if (modo === 'licenca') {
    const R = estado.licRasc || {};
    const sel = estado.licPessoa || '';
    h += `<form id="f-lic" data-rascunho class="lic-form" autocomplete="off">
      <label class="field">Pessoa<select id="lic-p" data-act="licpessoa"><option value="">— escolha —</option>${ps.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
      <div class="lic-datas-f"><label class="field">Início<input type="date" id="lic-i" value="${esc(R.i ?? hoje())}"></label>
      <label class="field">Fim<input type="date" id="lic-f" value="${esc(R.f || '')}"></label></div>
      <label class="field">Motivo (opcional)<input type="text" id="lic-m" maxlength="200" placeholder="Ex.: Férias, Gravidez…" value="${esc(R.m || '')}"></label>
      <button class="btn primary" type="submit">Adicionar</button></form>
      ${historicoLicencas(ps.find((p) => p.id === sel))}
      <p class="nota">Quem estiver de licença fica fora do sorteio e aparece como “de licença” na gira. A licença sai da lista sozinha depois da data final.</p>`;
  } else {
    h += `<form id="f-curimba" data-rascunho class="row" autocomplete="off">
      <label class="field grow">Nome<input type="text" id="cur-nome" placeholder="Um nome, ou vários separados por vírgula" maxlength="4000"></label>
      <button class="btn primary" type="submit">Adicionar</button></form>
      <p class="nota">A curimba entra nas turmas da limpeza, mas não conta presença nem falta e não entra no sorteio.</p>`;
  }
  return h;
}

// embutida: dentro do bloco Pessoas da aba Perfil (a aba Pessoas saiu do menu). Ali aparecem a Corrente (as funções)
// e as Oferendas pendentes; Turmas da limpeza, licenças, Adicionar, Alunos e Cadastros ficam atrás do "Ver mais"
// (estado.pessoasMais).
// Perfil → Corrente: o Adicionar em bloco próprio, o primeiro da sub-aba (fora do Ver mais).
export function renderAdicionar() {
  if (!pode('pessoas:editar') && !pode('alunos:editar')) return '';
  return cardAdicionar(pessoasOrd().filter((p) => !ehCurimba(p)));
}

export const cliquesAdicionar = {
  dobraradd() { estado.addAberto = !(estado.addAberto ?? !pessoasOrd().some((p) => !ehCurimba(p))); avisar(); },
  // Troca o que adicionar sem abrir nenhum campo sozinho (o combo de pessoas só abre ao tocar nele).
  addmodo(el) { estado.addModo = el.dataset.v; avisar(); },
};

export const mudancasAdicionar = {
  // Função "Aluno" no Adicionar: mostra a turma (sem redesenhar, para não perder o que foi digitado).
  funcnova(t) {
    prefs.lastFunc = t.value;
    salvarPrefs();
    const campo = document.getElementById('f-turma-campo');
    if (campo) campo.hidden = t.value !== ALUNO;
    const dados = document.getElementById('f-dados-campo');
    if (dados) dados.hidden = t.value !== ALUNO;
  },
  turmasel(t) { estado.turmaSel = t.value; },
};
