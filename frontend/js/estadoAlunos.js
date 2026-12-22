// Estado e chamadas de alunos: Curimba, alunos da CPJ (aba Pessoas) e Amaci. O estado.js reexporta.

import { estado, avisar, pode } from './estado.js';
import { api } from './api.js';
import { toast } from './util.js';

// ---------- aba Curimba (alunos, aulas e presença: à parte da corrente) ----------
export async function carregarCurimba() {
  try { estado.curimba = await api('GET', '/pessoas?lista=curimba'); } catch (e) { toast(e.message); estado.curimba = estado.curimba || { alunos: [], aulas: [], presencas: [] }; }
  avisar();
}

export async function acaoCurimba(acao, dados = {}) {
  try {
    estado.curimba = await api('POST', '/pessoas', { acao, ...dados });
    // A pessoa logada pode ser aluna: o bloco da aba Gira acompanha.
    api('GET', '/pessoas?lista=minhaCurimba').then((r) => { estado.minhaCurimba = r?.aulas ? r : null; }).catch(() => {});
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// ---------- alunos da CPJ (aba Pessoas) ----------
// Histórico → Estatísticas: guias e orixás mais comuns no cadastro (só contagens).
export async function carregarStPerfis() {
  estado.stPerfis = undefined;
  try { estado.stPerfis = await api('GET', '/pessoas?lista=perfis'); } catch (e) { estado.stPerfis = { erro: e.message }; }
  avisar();
}

export async function carregarAlunos() {
  try { estado.alunos = await api('GET', '/pessoas?lista=alunos'); } catch (e) { toast(e.message); estado.alunos = estado.alunos || { turmas: [], alunos: [] }; }
  avisar();
}

// CPF inteiro de um aluno (Mostrar, para quem edita Alunos).
export async function revelarCpfAluno(id) {
  try { return (await api('POST', '/pessoas', { acao: 'alunoCpf', id })).cpf; } catch (e) { toast(e.message); return ''; }
}

export async function acaoAlunos(acao, dados = {}) {
  try {
    const r = await api('POST', '/pessoas', { acao, ...dados });
    // Quem edita Alunos recebe também os dados (CPF mascarado, nome completo, e-mail, celular) e as pendências.
    estado.alunos = { turmas: r.turmas, alunos: r.alunos, dados: r.dados, pendencias: r.pendencias, pendenciasEm: r.pendenciasEm, exAlunos: r.exAlunos, turmasOrigem: r.turmasOrigem,
      cadastros: r.cadastros || estado.alunos?.cadastros };
    if (Array.isArray(r.pessoas)) estado.pessoas = r.pessoas;
    avisar();
    return r;
  } catch (e) { toast(e.message); avisar(); return null; }
}

export async function criarUsuario(dados) {
  estado.usuarios = await api('POST', '/usuarios', dados);
  avisar();
}

export async function atualizarUsuario(id, patch) {
  try {
    const u = await api('PATCH', '/usuarios/' + id, patch);
    estado.usuarios = (estado.usuarios || []).map((x) => (x.id === id ? { ...x, ...u } : x));
    toast(patch.senha ? 'Senha alterada.' : 'Usuário atualizado.');
  } catch (e) { toast(e.message); }
  avisar();
}

export async function excluirUsuario(id) {
  try {
    await api('DELETE', '/usuarios/' + id);
    estado.usuarios = (estado.usuarios || []).filter((u) => u.id !== id);
    toast('Usuário excluído.');
  } catch (e) { toast(e.message); }
  avisar();
}

// ---------- Amaci ----------
// Aba: quem administra sempre vê; as pessoas com a aba no perfil (e os alunos), quando o admin liga "Visível para todos".
export const veAmaci = () => pode('amaci:editar') || (pode('amaci:ver') && !!estado.me?.amaciPublicada);

export async function carregarAmaci() {
  try { estado.amaci = await api('GET', '/pessoas?lista=amaci'); } catch (e) { estado.amaci = estado.amaci && !estado.amaci.erro ? estado.amaci : { erro: e.message }; }
  avisar();
}

// O aluno confirma a própria presença no amaci de hoje, com a localização do celular (a API confere se está no terreiro).
export async function confirmarPresencaAmaci(eventoId, lat, lon, prec) {
  try {
    // A resposta é só a presença: junta com o resto da aba, que não mudou.
    const r = await api('POST', '/pessoas', { acao: 'amaciPresenca', eventoId, lat, lon, prec });
    estado.amaci = { ...estado.amaci, ...r };
    estado.amaciPres = r.presenca;   // o bloco 🕊️ Amaci da Geral
    avisar();
    return true;
  } catch (e) {
    toast(e.message);
    avisar();
    return false;
  }
}

export async function acaoAmaci(op, dados = {}) {
  try {
    const r = await api('POST', '/pessoas', { acao: 'amaci', op, ...dados });
    estado.amaci = op === 'presenca' ? { ...estado.amaci, ...r } : r;   // presença: a resposta é só ela
    if (op === 'publicar') estado.me = { ...estado.me, amaciPublicada: !!estado.amaci.publicada };
    avisar();
    return true;
  } catch (e) {
    toast(e.message);
    avisar();
    return false;
  }
}
