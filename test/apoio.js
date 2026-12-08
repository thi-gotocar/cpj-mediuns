// Apoio aos testes: Postgres local no lugar do banco da Vercel.
// Requer o Postgres rodando localmente e acesso como usuário "postgres": como root, via runuser -u postgres;
// sem root (GitHub Actions), psql direto, com a conexão das variáveis PGHOST/PGUSER. O login e as senhas são os reais.

import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { db, resumoErro } from '../api/_lib/db.js';
import { MIGRACOES } from '../db/esquema.js';

export const BANCO = process.env.TEST_DB || 'sortm_teste';

// runuser só funciona como root; sem root, o psql conecta pelas variáveis PG* do ambiente.
const comoRoot = process.getuid?.() === 0;
const rodarPsql = (args, opcoes) => (comoRoot
  ? execFileSync('runuser', ['-u', 'postgres', '--', 'psql', ...args], opcoes)
  : execFileSync('psql', args, opcoes));

function psql(sql, banco = BANCO) {
  const args = ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', banco];
  try {
    return rodarPsql(args, { input: '\\set VERBOSITY verbose\n' + sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (e) {
    const m = String(e.stderr).match(/ERROR:\s+([0-9A-Z]{5}):\s+(.*)/);
    const err = new Error(m ? m[2] : String(e.stderr));
    err.code = m && m[1];
    err.constraint = String(e.stderr).match(/CONSTRAINT NAME:\s+(.*)/)?.[1];
    err.detail = String(e.stderr).match(/DETAIL:\s+(.*)/)?.[1];
    throw err;
  }
}

const lit = (s) => '$q$' + String(s).replace(/\$q\$/g, '') + '$q$';

export function prepararBanco() {
  psql(`drop database if exists ${BANCO};`, 'postgres');
  psql(`create database ${BANCO};`, 'postgres');
  const dir = mkdtempSync(path.join(tmpdir(), 'sortm-'));
  const arq = path.join(dir, 'esquema.sql');
  // Aplica duas vezes para garantir que a migração é idempotente.
  const sql = 'begin;\n' + MIGRACOES.join(';\n') + ';\ncommit;\n';
  // Banco novo: sem conferir o corpo das funções na criação (como api/_lib/db.js). A segunda vez, conferindo, é a
  // atualização de um banco que já existe.
  writeFileSync(arq, 'set check_function_bodies = off;\n' + sql + 'set check_function_bodies = on;\n' + sql);
  execFileSync('chmod', ['-R', 'a+rX', dir]);
  rodarPsql(['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', BANCO, '-f', arq], { stdio: 'pipe' });
}

// Banco novo nasce sem turmas e com os módulos desligados; a maioria dos testes usa uma casa já montada.
export function montarCasa() {
  psql(`update sistema set valor = '[]' where chave = 'modulos_desligados';
    insert into turmas_alunos (nome) values ('Turma 09'), ('Turma 10'), ('Turma 11');
    select iemanja_evento_novo('{"data": "2026-12-12"}'::jsonb);`);
}

export function sql(q) {
  return psql(q).trim();
}

export function usarBancoLocal() {
  db.rpc = async (funcao, p = {}) => {
    if (!/^[a-z_]+$/.test(funcao)) throw new Error('função inválida');
    const out = psql(`select ${funcao}(${lit(JSON.stringify(p))}::jsonb);`).trim();
    return out ? JSON.parse(out) : null;
  };
  // Como no db.js: tudo em uma transação, e vale o resultado da última chamada (uma linha por select).
  db.tx = async (chamadas) => {
    const selects = chamadas.map(({ funcao, p = {} }) => {
      if (!/^[a-z_]+$/.test(funcao)) throw new Error('função inválida');
      return `select ${funcao}(${lit(JSON.stringify(p))}::jsonb);`;
    });
    const ultima = psql(`begin isolation level serializable;\n${selects.join('\n')}\ncommit;`).split('\n').at(-2);
    return ultima ? JSON.parse(ultima) : null;
  };
  // Como no db.js: só leituras, numa transação read only; um resultado por chamada.
  db.lote = async (chamadas, { soLeitura = true } = {}) => {
    const selects = chamadas.map(({ funcao, p = {} }) => {
      if (!/^[a-z_]+$/.test(funcao)) throw new Error('função inválida');
      return `select coalesce(${funcao}(${lit(JSON.stringify(p))}::jsonb)::text, '<nulo>');`;
    });
    return psql(`begin transaction${soLeitura ? ' read only' : ''};\n${selects.join('\n')}\ncommit;`).split('\n').filter((l) => l !== '')
      .map((l) => (l === '<nulo>' ? null : JSON.parse(l)));
  };
  db.segredo = () => db.rpc('sistema_segredo');
  db.ensaiarMigracao = async () => {
    try {
      psql(`begin;\n${MIGRACOES.join(';\n')};\nrollback;`);
      return { ok: true };
    } catch (e) { return { ok: false, ...resumoErro(e) }; }
  };
}
