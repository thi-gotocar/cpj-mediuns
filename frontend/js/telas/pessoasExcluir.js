// Pessoas: janela de Excluir (pessoa, aluno, ex-aluno, turma, licença ou tirar da turma de limpeza).

import { estado, atualizarPessoa, excluirPessoa, removerLicenca, acaoAlunos, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { dBR } from './pessoasComum.js';
import { guardarRascunhoLic } from './pessoasLicencas.js';

// Janela de confirmação para excluir (pessoa, aluno ou licença) ou remover uma turma.
export function janelaExcluir() {
  const x = estado.excluirPop;
  if (!x) return '';
  let titulo = '', texto = '';
  if (x.tipo === 'p') {
    const p = estado.pessoas.find((y) => y.id === x.id);
    if (!p) return '';
    titulo = 'Excluir pessoa'; texto = `Excluir <b>${esc(p.nome)}</b> da corrente? Sai das próximas giras e listas. As presenças, escalas e oferendas já feitas ficam guardadas; perfil, foto, Anamnese e senha são apagados.`;
  } else if (x.tipo === 'al') {
    const a = (estado.alunos?.alunos || []).find((y) => y.id === x.id);
    if (!a) return '';
    titulo = 'Excluir aluno'; texto = `Excluir o aluno <b>${esc(a.nome)}</b>? Vai para <b>Ex-alunos</b>: sai das listas e das próximas oferendas, mas continua entrando no app. Para tirar o acesso, use <b>🚫 Bloquear</b> em Ex-alunos.`;
  } else if (x.tipo === 'exal') {
    const a = (estado.alunos?.exAlunos || []).find((y) => y.id === x.id);
    if (!a) return '';
    titulo = 'Apagar de vez'; texto = `Apagar <b>${esc(a.nome)}</b> de vez? Perfil, foto, senha e CPF são apagados agora e <b>não dá para desfazer</b>. As oferendas já encerradas continuam com o nome.`;
  } else if (x.tipo === 'turma') {
    const t = (estado.alunos?.turmas || []).find((y) => y.id === x.id);
    if (!t) return '';
    const n = (estado.alunos?.alunos || []).filter((a) => a.turmaId === x.id).length;
    titulo = 'Remover turma';
    texto = `Remover <b>${esc(t.nome)}</b>? ${n
      ? `${n} aluno${n === 1 ? ' vai' : 's vão'} para <b>Ex-alunos</b>: ${n === 1 ? 'sai' : 'saem'} das listas e das próximas oferendas, mas ${n === 1 ? 'continua' : 'continuam'} entrando no app. Para tirar o acesso de alguém, use <b>🚫 Bloquear</b> em Ex-alunos.`
      : 'Não há alunos nela.'}`;
  } else if (x.tipo === 'limpezaPessoa') {
    const p = estado.pessoas.find((y) => y.id === x.id);
    if (!p) return '';
    titulo = 'Retirar da turma da limpeza';
    texto = `Retirar <b>${esc(p.nome)}</b> da Turma ${p.limpeza}? O cadastro da pessoa será mantido.`;
  } else {
    const p = estado.pessoas.find((y) => (y.licencas || []).some((l) => l.id === x.id));
    const l = p && p.licencas.find((y) => y.id === x.id);
    if (!l) return '';
    titulo = 'Remover licença'; texto = `Remover a licença de <b>${esc(p.nome)}</b> (${dBR(l.inicio)} a ${dBR(l.fim)})?`;
  }
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="ex-t"><div class="modal">
    <h3 id="ex-t">${titulo}</h3><p style="margin:0">${texto}</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="excluircancel">Cancelar</button><button class="btn danger" data-act="excluirok">Confirmar</button></div>
  </div></div>`;
}

export const cliquesExcluir = {
  // Excluir: abre a janela Confirmar / Cancelar.
  excluirask(el) { guardarRascunhoLic(); this._excluirask(el); },
  _excluirask(el) { estado.excluirPop = { tipo: el.dataset.tipo, id: el.dataset.id }; avisar(); },
  excluircancel() { estado.excluirPop = null; avisar(); },
  async excluirok() {
    const x = estado.excluirPop;
    estado.excluirPop = null;
    avisar();
    if (!x) return;
    if (x.tipo === 'p') await excluirPessoa(x.id);
    else if (x.tipo === 'limpezaPessoa') {
      const p = estado.pessoas.find((y) => y.id === x.id);
      if (p && await atualizarPessoa(x.id, { limpeza: null })) toast(`${p.nome} foi retirada da turma. O cadastro foi mantido.`);
    }
    else if (x.tipo === 'al') { if (await acaoAlunos('excluirAluno', { id: x.id })) toast('Aluno movido para Ex-alunos.'); }
    else if (x.tipo === 'exal') { if (await acaoAlunos('apagarAluno', { id: x.id })) toast('Ex-aluno apagado de vez.'); }
    else if (x.tipo === 'turma') {
      const tinhaAlunos = (estado.alunos?.alunos || []).some((a) => a.turmaId === x.id);
      estado.editTurma = null;
      if (await acaoAlunos('excluirTurma', { id: x.id })) {
        estado.alunosTurmaAberta = null;
        toast(tinhaAlunos ? 'Turma removida. Os alunos foram para Ex-alunos.' : 'Turma removida.');
      }
    }
    else if (x.tipo === 'lic') { estado.editLic = null; estado.editLicH = null; await removerLicenca(x.id); }
  },
  delpessoa(el) { estado.confirm = null; excluirPessoa(el.dataset.id); },
  limpezaRemoverAsk(el) { estado.excluirPop = { tipo: 'limpezaPessoa', id: el.dataset.id }; avisar(); },
};
