// Contexto comum dos testes de integração da API (rotas reais + Postgres local; veja test/apoio.js).
// Os testes de todas as áreas rodam num processo só, sobre o mesmo banco, e um depende do que o anterior deixou
// (a instalação cria o ADMIN, o cadastro cria a Ana...). Por isso cada um tem um número: caso(N, nome, fn).
// test/api.test.js registra todos na ordem de N. Teste novo: número maior que o maior de todos.


import { LINHA_KEYS } from '../../shared/regras.js';
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepararBanco, montarCasa, usarBancoLocal, sql } from '../apoio.js';
import { criarServidor } from '../../scripts/servidor.js';
import { emitirTokenCorrente, emitirTokenGrupo } from '../../api/_lib/senhas.js';
import { normalizarNome } from '../../shared/ervas.js';
import { compromissosDe } from '../../shared/oferendas.js';
import { MIGRACOES } from '../../db/esquema.js';

let srv;
export let base;
export let ADMIN, USER;  // tokens de sessão
export let CASA_NOVA;    // o banco recém-criado, antes de montarCasa
process.env.CODIGO_INSTALACAO = 'codigo-de-teste';
process.env.SENHA_ROOT = 'senha-root-de-teste';

// Responsável padrão das oferendas nos testes (a primeira pessoa da corrente).
let RESP_ID = null;
export const RESP = () => RESP_ID;
export async function api(metodo, rota, token, corpo) {
  const r = await fetch(base + rota, {
    method: metodo,
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const json = await r.json().catch(() => null);
  return { status: r.status, json };
}
// A palavra-passe (cpj, alunos) acabou: os testes pegam a sessão direto, achando o cadastro ativo pelo nome
// (como fazia o login antigo). O login de verdade (e-mail, celular, CPF) tem os próprios testes.
export function cadastroPorNome(tabela, nome) {
  return sql(`select id || '|' || pin_versao || '|' || nome from ${tabela} where saida is null`).split('\n').filter(Boolean)
    .map((l) => l.split('|')).find(([, , n]) => normalizarNome(n) === normalizarNome(nome));
}
export async function tokenCorrente(nome) {
  const x = cadastroPorNome('pessoas', nome);
  return x ? emitirTokenCorrente(x[2], x[0], Number(x[1])) : undefined;
}
export async function tokenAluno(nome) {
  const x = cadastroPorNome('alunos', nome);
  return x ? emitirTokenGrupo('alunos', x[0], x[2], Number(x[1])) : undefined;
}

// Corrente com senha (PIN): Perfil e Anamnese só abrem para quem já criou a senha (senha nova: 6 a 8 números).
let celulares = 0;
export async function entrarComSenha(nome, pin = '24682468') {
  const token = await tokenCorrente(nome);
  if (!token) return null;
  const r = { token };
  // Criar a senha pede o celular do cadastro: o admin cadastra antes (se a pessoa ainda não tiver), um para cada
  // pessoa (cada celular só pode estar em um cadastro).
  const pessoaId = (await api('GET', '/api/auth/me', r.token)).json.pessoaId;
  const celDe = () => sql(`select coalesce(perfil -> 'info' ->> 'celular', '') from pessoas where id = '${pessoaId}'`);
  if (pessoaId && !celDe()) {
    await api('POST', '/api/auth/perfil', ADMIN, { pessoaId, info: { celular: '1193' + String(10000000 + ++celulares).slice(1) } });
  }
  const c = await api('POST', '/api/auth/criarSenha', r.token, { senha: pin, celular: pessoaId ? celDe() : '' });
  return c.status === 200 ? c.json.token : r.token;
}

before(async () => {
  prepararBanco();
  // Casa nova: nada da CPJ no banco.
  CASA_NOVA = { turmas: sql("select count(*) from turmas_alunos where nome like 'Turma %'"), iemanja: sql('select count(*) from iemanja_eventos'),
    desligados: JSON.parse(sql("select valor from sistema where chave = 'modulos_desligados'")), casa: sql("select valor::jsonb ->> 'oraculo' from sistema where chave = 'casa'"),
    festa: sql("select ativo from festa_leitura where festa = 'iemanja2026'"),
    cpj: sql("select count(*) from sistema where valor ~* 'cpj|pai joão|mulambo|aurora'") };
  montarCasa();
  usarBancoLocal();
  // O perfil Usuário saiu na v187; os testes antigos usam um perfil igual a ele para o USER (só nos testes).
  const { normalizarAbas } = await import('../../shared/permissoes.js');
  const ver = { ver: true };
  const abasUsuario = normalizarAbas({ gira: ver, pessoas: ver, hist: ver, ervas: ver, oferendas: ver, guias: ver, perfil: ver, amaci: ver, fotos: ver });
  sql(`insert into perfis (chave, nome, abas, ordem) values ('usuario', 'Usuário', '${JSON.stringify(abasUsuario)}'::jsonb, 2) on conflict do nothing`);
  srv = await criarServidor();
  await new Promise((ok) => srv.listen(0, ok));
  base = 'http://127.0.0.1:' + srv.address().port;
});
after(() => srv?.close());

export const TERREIRO = { lat: -23.657490334040926, lon: -46.66805779097073 };

export { assert, sql, LINHA_KEYS, normalizarNome, compromissosDe, MIGRACOES, emitirTokenCorrente, emitirTokenGrupo };
export const definirAdmin = (t) => { ADMIN = t; };
export const definirUser = (t) => { USER = t; };
export const definirResp = (id) => { RESP_ID = id; };

export const casos = [];
export function caso(ordem, nome, fn) {
  casos.push({ ordem, nome, fn });
}
