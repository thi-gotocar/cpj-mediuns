// Amaci: estado da tela e ajudantes usados pela tela e pelas peças.

import { estado, pode, visaoAtiva } from '../estado.js';
import { esc } from '../util.js';

// Estado só desta tela (volta ao padrão ao trocar de aba, como o estado.amaci).
export const ui = {
  sel: '',              // orixá escolhido ('' = o último liberado)
  aba: 'apostila',      // sub-aba: 'apostila', 'extra' (Ex-alunos) ou 'config' (root)
  config: false,        // bloco 🌿 Orixás e visibilidade aberto (começa minimizado)
  turmas: new Set(),    // turmas abertas no bloco 🌿 Orixás e visibilidade
  ocultas: false,       // lista das turmas ocultas aberta
  editando: null,       // recado em edição: { orixa, texto }
  pres: false,          // bloco Presença do aluno aberto
  escolha: {},          // amaci de hoje → 'p' (Presente) ou 'a' (Ausente, o padrão)
  confirmando: false,   // pegando a localização / enviando
  presAdm: true,        // bloco Presenças do root aberto (começa aberto)
  presTurma: '',        // turma escolhida no bloco do root ('' = a primeira)
  presEv: null,         // amaci aberto no bloco do root (um por vez; todos começam minimizados)
  presQ: null,          // quadradinho aberto no bloco do root: 'eventoId:p' (presentes) ou 'eventoId:a' (ausentes)
  novo: false,          // formulário "Cadastrar amaci que já passou" aberto (bloco do root)
  novoRasc: null,       // o que foi digitado no formulário (volta depois de um erro): { data, nome, tipo }
  novoMsg: null,        // resultado do cadastro, no próprio bloco: { ok: true, texto } ou { ok: false, texto }
  novoSalvando: false,  // cadastrando
  abrirNovo: null,      // amaci recém-cadastrado a abrir na lista quando ela voltar: { data, nome }
  excluir: null,        // amaci criado pelo root com o Excluir? aberto (id)
  excluindo: false,
  editar: null,         // amaci com o ✎ aberto no bloco do root: { id, data, nome } (o que foi digitado volta depois de um erro)
  editSalvando: false,
  geo: null,            // teste de localização do root: { pegando } ou { ok, dist, prec } ou { erro }
  geoAberto: false,     // parte Testar localização da Configuração aberta
  ponto: null,          // ponto riscado ampliado (lightbox): { src, leg }
};

export const admin = () => pode('amaci:editar') && !!estado.amaci?.admin;

export const ehAluno = () => visaoAtiva() === 'alunos';

export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Item: texto ou [título, [subitens]] (como na apostila).
export const lista = (itens) => `<ul class="am-lista">${itens.map((t) => (Array.isArray(t) ? `<li>${esc(t[0])}${lista(t[1])}</li>` : `<li>${esc(t)}</li>`)).join('')}</ul>`;

export const linhas = (s) => (s ? s.split('\n').length : 0);
