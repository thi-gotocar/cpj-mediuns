// Estado e chamadas do cadastro de pessoas. O estado.js reexporta.

import { api } from './api.js';
import { toast } from './util.js';
import { estado, avisar, definirGiras } from './estado.js';

// ---------- pessoas ----------
export async function adicionarPessoas(texto, funcao) {
  const r = await api('POST', '/pessoas', { nome: texto, funcao, entradaHoje: true });
  estado.pessoas = r.pessoas;
  avisar();
  return r.criadas;
}

export async function atualizarPessoa(id, patch) {
  const antes = estado.pessoas;
  estado.pessoas = estado.pessoas.map((p) => (p.id === id ? { ...p, ...patch } : p));
  avisar();
  try {
    const p = await api('PATCH', '/pessoas/' + id, patch);
    estado.pessoas = estado.pessoas.map((x) => (x.id === id ? { ...x, ...p } : x));
  } catch (e) {
    estado.pessoas = antes;
    toast(e.message);
    avisar();
    return false;
  }
  avisar();
  return true;
}

// Quem da corrente está sem acesso ao app (quem edita Pessoas). Sem a resposta, o Editar não mostra o interruptor.
export async function carregarBloqueados() {
  try { estado.bloqueados = (await api('GET', '/pessoas?lista=bloqueados')).bloqueados; } catch { return; }
  avisar();
}

export async function bloquearPessoa(id, bloqueado) {
  try {
    estado.bloqueados = (await api('POST', '/pessoas', { acao: 'bloquearPessoa', id, bloqueado })).bloqueados;
    return true;
  } catch (e) { toast(e.message); return false; }
}

// Licenças (admin): a resposta é a lista da corrente atualizada.
export async function salvarLicenca(pessoaId, inicio, fim, motivo = '') {
  try {
    estado.pessoas = await api('POST', '/pessoas', { acao: 'licenca', pessoaId, inicio, fim, motivo });
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

export async function editarLicenca(id, inicio, fim, motivo = '') {
  try {
    estado.pessoas = await api('POST', '/pessoas', { acao: 'editarLicenca', id, inicio, fim, motivo });
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

export async function removerLicenca(id) {
  try {
    estado.pessoas = await api('POST', '/pessoas', { acao: 'removerLicenca', id });
    toast('Licença removida.');
  } catch (e) { toast(e.message); }
  avisar();
}

export async function excluirPessoa(id) {
  try {
    await api('DELETE', '/pessoas/' + id);
    const [pessoas, giras] = await Promise.all([api('GET', '/pessoas'), api('GET', '/giras')]);
    estado.pessoas = pessoas;
    definirGiras(giras);
    estado.girasCompletas = true;
  } catch (e) { toast(e.message); }
  avisar();
}

// Histórico inteiro de giras: a abertura traz só os últimos 12 meses. As telas que olham para trás (Histórico,
// Sugestão, quem cambonou quem, resumo da gira, outro ano no bloco do ano) chamam esta: devolve se já está completo
// e, se não, baixa uma vez por trás (a tela redesenha quando chegar).
let baixandoGiras = null;

let girasFalhouEm = 0;

export function historicoCompleto() {
  if (estado.girasCompletas || estado.me?.grupo || !estado.pronto) return true;
  if (!baixandoGiras && Date.now() - girasFalhouEm > 60000) {
    baixandoGiras = api('GET', '/giras')
      .then((giras) => { definirGiras(giras); estado.girasCompletas = true; avisar(); })
      .catch(() => { girasFalhouEm = Date.now(); })   // sem conexão: fica com os 12 meses e tenta de novo depois de 1 min
      .finally(() => { baixandoGiras = null; });
  }
  return false;
}
