// Token de sessão de alguém já cadastrado no banco de teste (sortm_teste), para testar no navegador como essa pessoa.
//   node test/e2e-token.mjs "Carla Dias"           → corrente (tabela pessoas)
//   node test/e2e-token.mjs --aluno "Paula Aluna"  → aluno (tabela alunos)
// Use com o servidor de test/e2e-servidor.js: localStorage['sortmediuns:token'] = <token>. Precisa de PGHOST/PGUSER.
import { usarBancoLocal, sql } from './apoio.js';
import { emitirTokenCorrente, emitirTokenGrupo } from '../api/_lib/senhas.js';

usarBancoLocal();
const aluno = process.argv[2] === '--aluno';
const nome = process.argv[aluno ? 3 : 2];
if (!nome) { console.error('Uso: node test/e2e-token.mjs [--aluno] "Nome"'); process.exit(1); }
const linha = sql(`select id || '|' || pin_versao || '|' || nome from ${aluno ? 'alunos' : 'pessoas'} where nome = '${nome.replace(/'/g, "''")}' and saida is null limit 1`);
if (!linha) { console.error(`Não achei "${nome}" em ${aluno ? 'alunos' : 'pessoas'}.`); process.exit(1); }
const [id, versao, n] = linha.split('|');
console.log(aluno ? await emitirTokenGrupo('alunos', id, n, Number(versao)) : await emitirTokenCorrente(n, id, Number(versao)));
