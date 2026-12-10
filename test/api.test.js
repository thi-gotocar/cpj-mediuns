// Testes de integração do backend: rotas reais + Postgres local.
// Rodar: npm test   (precisa de Postgres local; veja test/apoio.js)
//
// Os testes ficam por área em test/api/. Rodam aqui, num processo só e na ordem do número de cada caso,
// porque dividem o mesmo banco e um usa o que o anterior criou (veja test/api/contexto.js).

import { test } from 'node:test';
import { casos } from './api/contexto.js';
import './api/sistema.js';
import './api/acessos.js';
import './api/pessoas.js';
import './api/gira.js';
import './api/perfil.js';
import './api/oferendas.js';
import './api/eventos.js';
import './api/iemanja.js';
import './api/ervas.js';
import './api/compras.js';
import './api/financeiro.js';
import './api/amaci.js';
import './api/diario.js';
import './api/fila.js';
import './api/oraculo.js';
import './api/reformas.js';

const vistos = new Set();
for (const { ordem, nome } of casos) {
  if (vistos.has(ordem)) throw new Error(`Dois testes com o número ${ordem}: ${nome}`);
  vistos.add(ordem);
}
for (const { nome, fn } of [...casos].sort((a, b) => a.ordem - b.ordem)) test(nome, fn);
