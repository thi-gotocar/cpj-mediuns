// Esquema do banco (Postgres da Vercel / Neon).
//
// O backend aplica este esquema sozinho no primeiro acesso (api/_lib/db.js):
// não é preciso rodar SQL à mão. Cada item da lista é UM comando SQL, e todos
// são idempotentes (podem rodar de novo sem estragar nada).
//
// Os comandos ficam por área em db/esquema/<área>.js, cada um como [N, comando]. A lista MIGRACOES junta todas as
// áreas na ordem de N, que é a ordem em que rodam: um comando pode depender de outro de outra área com N menor.
//
// Para mudar o esquema: acrescente no arquivo da área um comando com N maior que o maior de todos (o npm run check
// diz o próximo) e aumente VERSAO (em db/versao.js). Ao redefinir uma função, apague a definição antiga se nenhum
// comando entre as duas a chama, nem por outra função (só a última vale).
// Convenções: docs/como-trabalhamos.md.

export { VERSAO } from './versao.js';

import sistema from './esquema/sistema.js';
import acessos from './esquema/acessos.js';
import pessoas from './esquema/pessoas.js';
import gira from './esquema/gira.js';
import perfil from './esquema/perfil.js';
import oferendas from './esquema/oferendas.js';
import eventos from './esquema/eventos.js';
import iemanja from './esquema/iemanja.js';
import ervas from './esquema/ervas.js';
import compras from './esquema/compras.js';
import financeiro from './esquema/financeiro.js';
import amaci from './esquema/amaci.js';
import diario from './esquema/diario.js';
import fila from './esquema/fila.js';
import oraculo from './esquema/oraculo.js';
import midia from './esquema/midia.js';
import reformas from './esquema/reformas.js';

const ITENS = [sistema, acessos, pessoas, gira, perfil, oferendas, eventos, iemanja, ervas, compras, financeiro, amaci, diario, fila, oraculo, midia, reformas].flat().sort((a, b) => a[0] - b[0]);
// Número repetido deixaria a ordem ao acaso. Buraco pode (comando antigo apagado).
ITENS.forEach(([n], i) => {
  if (!Number.isInteger(n) || n < 1) throw new Error(`db/esquema: número de migração inválido: ${n}.`);
  if (i && n === ITENS[i - 1][0]) throw new Error(`db/esquema: duas migrações com o número ${n}.`);
});

export const PROXIMA_MIGRACAO = ITENS.at(-1)[0] + 1;
export const MIGRACOES = ITENS.flatMap(([, comando]) => comando);
