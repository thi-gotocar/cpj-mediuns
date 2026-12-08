// Acesso ao Postgres da Vercel (Neon) por SQL-over-HTTP, sem dependências.
//
// A Vercel cria a variável DATABASE_URL ao conectar o banco ao projeto
// (aba Storage). O esquema é aplicado sozinho no primeiro acesso.
//
// "db" é um objeto para que os testes possam trocar a implementação.

import { HttpError } from './http.js';
import { VERSAO } from '../../db/versao.js';

function urlDoBanco() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    throw new HttpError(503, 'Banco de dados não conectado. Na Vercel, abra o projeto > Storage, crie um banco Postgres (Neon) e conecte ao projeto; depois faça um Redeploy.');
  }
  return url;
}

// Mesmo endereço que o driver oficial da Neon usa: https://api.<região>/sql
function endpoint(url) {
  const host = new URL(url.replace(/^postgres(ql)?:/, 'https:')).hostname;
  return 'https://' + host.replace(/^[^.]+\./, 'api.') + '/sql';
}

async function enviar(corpo, extras = {}) {
  const url = urlDoBanco();
  let r;
  try {
    r = await fetch(endpoint(url), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Neon-Connection-String': url,
        'Neon-Raw-Text-Output': 'true',
        'Neon-Array-Mode': 'true',
        ...extras,
      },
      body: JSON.stringify(corpo),
    });
  } catch (e) {
    console.error('[db] falha de conexão', e);
    throw new HttpError(503, 'Não foi possível falar com o banco de dados. Tente de novo.');
  }
  const txt = await r.text();
  let json = null;
  try { json = txt ? JSON.parse(txt) : null; } catch { /* resposta não-JSON */ }
  if (!r.ok) {
    const err = new Error(json?.message || `Falha no banco (${r.status}).`);
    err.code = json?.code;
    for (const k of ['detail', 'constraint', 'table', 'where']) if (json?.[k]) err[k] = json[k];
    throw err;
  }
  return json;
}

let esquemaPronto = null;
let segredoLido = null;     // o segredo das sessões vem na mesma ida que confere a versão (instância nova: uma ida a menos)
const JA_MIGRADO = 'SM001'; // SQLSTATE nosso: outro acesso terminou a migração enquanto este esperava a trava
const ENSAIO = 'SM002';     // fim do ensaio da migração: o erro desfaz tudo
const TRAVA = { query: 'select pg_advisory_xact_lock(7230416)', params: [] };

// O que o Postgres diz do erro (o 23505 traduzido para a tela esconde qual índice bateu).
export const resumoErro = (e) => ({ codigo: e.code || null, mensagem: e.message, indice: e.constraint || null,
  tabela: e.table || null, detalhe: e.detail || null, onde: e.where || null });

async function garantirEsquema() {
  esquemaPronto ||= (async () => {
    let novo = false;
    try {
      const r = await enviar({ query: "select chave, valor from sistema where chave in ('versao_esquema', 'segredo_sessao')", params: [] });
      const v = Object.fromEntries(r?.rows || []);
      segredoLido = v.segredo_sessao || null;
      if (Number(v.versao_esquema) >= VERSAO) return;
    } catch (e) {
      if (e.code !== '42P01') throw e; // 42P01 = tabela ainda não existe
      novo = true;
    }
    // As migrações só são carregadas aqui (banco atrás): o resto das vezes a função nem lê o arquivo.
    const { MIGRACOES } = await import('../../db/esquema.js');
    // Uma transação só, com trava para dois acessos simultâneos não migrarem juntos.
    // Quem estava na fila confere a versão depois da trava e desiste, em vez de repetir tudo:
    // o erro desfaz a transação (que não fez nada) e solta a trava para o próximo.
    try {
      await enviar({
        queries: [
          TRAVA,
          // Banco novo: há funções SQL que usam outras criadas mais adiante na lista. Só nele, sem conferir o corpo na criação.
          ...(novo ? [{ query: "select set_config('check_function_bodies', 'off', true)", params: [] }] : []),
          {
            query: `do $$ begin
              if to_regclass('sistema') is not null then
                if (select valor::int from sistema where chave = 'versao_esquema') >= ${VERSAO} then
                  raise exception using errcode = '${JA_MIGRADO}', message = 'Esquema já migrado.';
                end if;
              end if;
            end $$`,
            params: [],
          },
          ...MIGRACOES.map((q) => ({ query: q, params: [] })),
          {
            query: "insert into sistema (chave, valor) values ('versao_esquema', $1) on conflict (chave) do update set valor = excluded.valor",
            params: [String(VERSAO)],
          },
        ],
      }, { 'Neon-Batch-Isolation-Level': 'ReadCommitted' });
    } catch (e) {
      if (e.code === JA_MIGRADO) return;
      console.error('[db] migração falhou', resumoErro(e));
      throw e;
    }
  })().catch((e) => { esquemaPronto = null; throw e; });
  return esquemaPronto;
}

export const db = {
  // Chama uma função do banco (db/esquema.js): recebe e devolve JSON.
  async rpc(funcao, p = {}) {
    if (!/^[a-z_]+$/.test(funcao)) throw new Error('Função inválida: ' + funcao);
    await garantirEsquema();
    const r = await enviar({ query: `select ${funcao}($1::jsonb)`, params: [JSON.stringify(p)] });
    const valor = r?.rows?.[0]?.[0];
    return valor == null ? null : JSON.parse(valor);
  },
  // Executa vários RPCs em uma transação: [{ funcao: 'nome', p: {...} }, ...]
  // Devolve o resultado do ÚLTIMO RPC.
  async tx(chamadas) {
    await garantirEsquema();
    const queries = chamadas.map(({ funcao, p = {} }) => {
      if (!/^[a-z_]+$/.test(funcao)) throw new Error('Função inválida: ' + funcao);
      return { query: `select ${funcao}($1::jsonb)`, params: [JSON.stringify(p)] };
    });
    const r = await enviar({ queries }, { 'Neon-Batch-Isolation-Level': 'Serializable' });
    // Em lote o Neon responde { results: [{ rows }, ...] }: vale o último select (última chamada RPC).
    const valor = (r?.results ? r.results[r.results.length - 1] : r)?.rows?.[0]?.[0];
    return valor == null ? null : JSON.parse(valor);
  },
  // Várias LEITURAS numa ida só: [{ funcao, p }, ...] → [resultado, ...], na mesma ordem.
  // Transação só de leitura: uma função que grave falha em vez de gravar antes de a rota conferir a permissão.
  // soLeitura: false só para leitura com limpeza inofensiva dentro (inicio_dados apaga orações vencidas num bloco
  // que engole o erro: na transação read only as orações sumiriam da resposta sem aviso).
  async lote(chamadas, { soLeitura = true } = {}) {
    await garantirEsquema();
    const queries = chamadas.map(({ funcao, p = {} }) => {
      if (!/^[a-z_]+$/.test(funcao)) throw new Error('Função inválida: ' + funcao);
      return { query: `select ${funcao}($1::jsonb)`, params: [JSON.stringify(p)] };
    });
    const r = await enviar({ queries }, { 'Neon-Batch-Isolation-Level': 'ReadCommitted', ...(soLeitura ? { 'Neon-Batch-Read-Only': 'true' } : {}) });
    return (r?.results || []).map((x) => {
      const valor = x?.rows?.[0]?.[0];
      return valor == null ? null : JSON.parse(valor);
    });
  },
  // Ensaio: roda toda a lista MIGRACOES como a próxima VERSAO rodaria e desfaz no fim. Mostra o que travaria a
  // migração com os dados deste banco, sem travar o app. Enquanto roda, as outras chamadas esperam as travas.
  async ensaiarMigracao() {
    await garantirEsquema();
    const { MIGRACOES } = await import('../../db/esquema.js');
    try {
      await enviar({
        queries: [TRAVA, ...MIGRACOES.map((q) => ({ query: q, params: [] })),
          { query: `do $$ begin raise exception using errcode = '${ENSAIO}', message = 'Ensaio.'; end $$`, params: [] }],
      }, { 'Neon-Batch-Isolation-Level': 'ReadCommitted' });
    } catch (e) {
      if (e.code === ENSAIO) return { ok: true };
      return { ok: false, ...resumoErro(e) };
    }
    return { ok: true };
  },
  // Segredo das sessões: já lido junto com a versão do esquema; banco recém-criado busca pela função.
  async segredo() {
    await garantirEsquema();
    return segredoLido || db.rpc('sistema_segredo');
  },
};
