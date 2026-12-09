// Estado e chamadas da aba Perfil: orixás e guias, informações e Anamnese. O estado.js reexporta.

import { api } from './api.js';
import { token, emDemo } from './auth.js';
import { toast } from './util.js';
import { pendente, enviar } from './estadoGira.js';
import { timersDoacao } from './estadoOferendas.js';
import { estado, avisar } from './estado.js';

// ---------- perfil (orixás e guias) ----------
export async function carregarPerfil() {
  try { estado.perfil = await api('GET', '/auth/perfil'); } catch (e) { estado.perfil = estado.perfil && !estado.perfil.erro ? estado.perfil : { erro: e.message }; }
  avisar();
}

// ---------- anamnese (aba Perfil) ----------
export async function carregarAnamnese() {
  try { estado.anamnese = await api('GET', '/auth/anamnese'); } catch (e) { estado.anamnese = { erro: e.message }; }
  avisar();
}

export async function acaoAnamnese(acao, dados = {}) {
  try {
    estado.anamnese = await api('POST', '/auth/anamnese', { acao, ...dados });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Aba Perfil: entidades com que a pessoa tem afinidade (atendimento extra / passe).
export async function salvarAfinidade(tipo, linhas) {
  try {
    const r = await api('POST', '/auth/perfil', { acao: 'afinidade', tipo, linhas });
    Object.assign(estado.perfil.eu, { linhas: r.linhas, afinidadeExtra: r.afinidadeExtra, afinidadePasse: r.afinidadePasse });
    // As da própria função valem no sorteio: atualiza o cadastro na tela.
    const p = estado.pessoas.find((x) => x.id === r.pessoaId);
    if (p) p.linhas = r.linhas || [];
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Foto da pessoa (aba Perfil): busca uma vez e guarda em estado.fotosPessoa.
// A lista de pessoas traz a versão da foto (fotoV): sem foto, nem busca; com ela, o endereço com ?v= fica guardado
// no aparelho e a próxima abertura do app não vai ao banco. Lista sem fotoV (servidor antigo, demo): busca como antes.
const dataUrl = (b64) => (b64 ? 'data:image/jpeg;base64,' + b64 : '');

export async function carregarFoto(pessoaId) {
  const cad = estado.pessoas.find((x) => x.id === pessoaId);
  if (cad && 'fotoV' in cad && !cad.fotoV) { estado.fotosPessoa[pessoaId] = ''; return; }
  estado.fotosPessoa[pessoaId] = null;
  const v = cad?.fotoV ? '&v=' + encodeURIComponent(cad.fotoV) : '';
  try { estado.fotosPessoa[pessoaId] = dataUrl((await api('GET', '/auth/foto?pessoaId=' + encodeURIComponent(pessoaId) + v)).foto); } catch { estado.fotosPessoa[pessoaId] = ''; }
  avisar();
}

// foto = JPEG em base64 (ou null para tirar).
export async function salvarFoto(pessoaId, foto) {
  try {
    const r = await api('POST', '/auth/foto', { pessoaId, foto });
    estado.fotosPessoa[pessoaId] = dataUrl(r.foto);
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

// Bloco Informações da aba Perfil: as da própria pessoa ou, para o admin, as de qualquer outra.
// CPF (aba Perfil): não fica em estado; quem chama guarda só enquanto mostra. Devolve null se deu erro.
export async function lerCpf(pessoaId, ver = false) {
  try { return await api('GET', `/auth/cpf?pessoaId=${encodeURIComponent(pessoaId)}${ver ? '&ver=1' : ''}`); } catch (e) { toast(e.message); return null; }
}

export async function salvarCpf(pessoaId, cpf) {
  try { return await api('POST', '/auth/cpf', { pessoaId, cpf }); } catch (e) { toast(e.message); return null; }
}

export async function salvarInfoDe(pessoaId, info) {
  try {
    const r = await api('POST', '/auth/perfil', { pessoaId, info });
    const x = (estado.perfil?.todos || []).find((t) => t.pessoaId === pessoaId);
    if (x) x.perfil = r.perfil;
    if (estado.perfil?.eu?.pessoaId === pessoaId) estado.perfil.eu.perfil = r.perfil;
    const c = (estado.perfil?.contatos || []).find((t) => t.pessoaId === pessoaId);
    if (c) Object.assign(c, { contatoNome: r.perfil.info.contatoNome || '', contatoTelefone: r.perfil.info.contatoTelefone || '' });
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

// Muda o perfil na tela na hora e salva em seguida (só a última versão).
let timerPerfil = null;

let filaPerfil = Promise.resolve();

let perfilPendente = null;   // o perfil que ainda não foi enviado

// Mostra no bloco Informações se salvou (sem redesenhar a tela, para não atrapalhar quem digita).
function avisoPerfil(t) {
  estado.perfilSalvo = t;
  const el = document.getElementById('pf-salvo');
  if (el) { el.textContent = t === 'salvando' ? 'Salvando…' : t === 'salvo' ? '✓ Salvo' : t === 'erro' ? 'Não salvou' : ''; el.className = 'pf-salvo ' + t; }
}

function enviarPerfil() {
  clearTimeout(timerPerfil);
  if (!perfilPendente) return;
  const enviar = perfilPendente;
  perfilPendente = null;
  avisoPerfil('salvando');
  filaPerfil = filaPerfil.then(() => api('POST', '/auth/perfil', { perfil: enviar }))
    .then(() => { if (!perfilPendente) avisoPerfil('salvo'); })
    .catch((e) => { avisoPerfil('erro'); toast('O perfil não foi salvo: ' + e.message); });
}

// silencioso: enquanto a pessoa digita (não redesenha a tela).
export function mudarPerfil(fn, { silencioso = false } = {}) {
  const P = estado.perfil?.eu;
  if (!P || !P.perfil) return;
  fn(P.perfil);
  // Admin: os blocos da corrente já mostram a mudança.
  const meu = (estado.perfil.todos || []).find((x) => x.pessoaId === P.pessoaId);
  if (meu) meu.perfil = JSON.parse(JSON.stringify(P.perfil));
  // Guias da corrente: atualiza a minha linha.
  if (Array.isArray(estado.perfil.guias)) {
    const g = P.perfil.guias || {};
    const outros = estado.perfil.guias.filter((x) => x.pessoaId !== P.pessoaId);
    estado.perfil.guias = g.chefe?.linha || g.frente?.linha
      ? [...outros, { pessoaId: P.pessoaId, nome: P.nome, chefe: g.chefe?.linha || '', frente: g.frente?.linha || '' }].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      : outros;
  }
  perfilPendente = JSON.parse(JSON.stringify(P.perfil));
  avisoPerfil('salvando');
  if (!silencioso) avisar();
  clearTimeout(timerPerfil);
  timerPerfil = setTimeout(enviarPerfil, silencioso ? 900 : 300);
}

// Ao sair do app ou trocar de tela com algo por salvar: envia na hora (mesmo fechando a página).
export function salvarPerfilAgora() {
  if (!perfilPendente) return;
  clearTimeout(timerPerfil);
  const enviar = perfilPendente;
  perfilPendente = null;
  if (emDemo() || estado.verComo) { api('POST', '/auth/perfil', { perfil: enviar }).catch(() => {}); return; }
  try {
    fetch('/api/auth/perfil', { method: 'POST', keepalive: true,
      headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ perfil: enviar }) });
  } catch { /* sem conexão */ }
}

// Há algo ainda por salvar? A atualização do app espera.
export const temPendencia = () => estado.salvando > 0 || Object.keys(pendente).length > 0 || !!perfilPendente || Object.values(timersDoacao).some(Boolean);
