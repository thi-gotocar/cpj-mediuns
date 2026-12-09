// Verificação estática do projeto (zero dependências): executa no CI (`npm run check`)
// para impedir regressões nas regras de arquitetura, custos e performance.

import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MIGRACOES, PROXIMA_MIGRACAO } from '../db/esquema.js';
import { tirarComentariosJs } from './comentarios.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMPORT = /^\s*(?:import|export)\s+(?:[\w*{},\s$]+?\sfrom\s+)?['"]([^'"]+)['"]/gm;

const MAX_FUNCOES_VERCEL = 12;
const MAX_LINHAS_ARQUIVO = 1150;
const EXCECOES_TAMANHO = new Set([
  'shared/regras.js',
  'shared/diario.js',
]);
const PROIBIDOS_NO_BOOT = new Set([
  '/js/telas/giraAgenda.js',   // a sub-aba Gira: a Geral (gira.js) não pode puxá-la
  '/js/telas/giraNova.js',
  '/js/telas/giraJanelas.js',
  '/js/telas/giraPresenca.js',
  '/js/demo.js',
  '/js/telas/oraculo.js',
  '/js/telas/ebook.js',
  '/js/telas/asaas.js',
  '/js/telas/diario.js',
  '/js/telas/ervas.js',
  '/js/telas/iemanja.js',
  '/js/telas/guias.js',
  '/js/telas/perfil.js',
  '/js/telas/usuarios.js',
]);
// Referências adiantadas pré-existentes em funções `language sql` de db/esquema/.
// Novas referências adiantadas quebram upgrades em bancos existentes (`check_function_bodies = on`).
const FORWARD_SQL_LEGADO = new Set([
  'usuario_obter->usuario_json',
  'usuario_para_login->usuario_json',
  'usuarios_listar->usuario_json',
  'gira_obter->gira_json',
  'asaas_pessoa->asaas_minhas',
  'alunos_extras->atrasos_validos',
  'atrasos_ler->atrasos_validos',
  'guias_tela->asaas_minhas',
]);

async function listarJs(dir, ignorarDir = null) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (ignorarDir && e.name === ignorarDir) continue;
      out.push(...(await listarJs(path.join(dir, e.name), ignorarDir)));
    } else if (e.name.endsWith('.js')) {
      out.push(path.join(dir, e.name));
    }
  }
  return out.sort();
}

export async function verificar(raiz = RAIZ) {
  const erros = [];

  // 1. Zero dependências npm
  const pkg = JSON.parse(await readFile(path.join(raiz, 'package.json'), 'utf8'));
  const deps = [...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})];
  if (deps.length) erros.push(`package.json não pode ter dependências npm (encontradas: ${deps.join(', ')}).`);

  // 2. Limite Vercel Hobby (<= 12 funções em api/, fora _lib/)
  const funcoesApi = await listarJs(path.join(raiz, 'api'), '_lib');
  if (funcoesApi.length > MAX_FUNCOES_VERCEL) {
    erros.push(`api/ tem ${funcoesApi.length} funções (limite Vercel Hobby: ${MAX_FUNCOES_VERCEL}).`);
  }

  const semComentarios = (txt) => { try { return tirarComentariosJs(txt); } catch { return txt; } };

  // 3. Pureza de shared/ (sem imports de api/, frontend/ ou node:*)
  const sharedFiles = await listarJs(path.join(raiz, 'shared'));
  for (const f of sharedFiles) {
    const txt = semComentarios(await readFile(f, 'utf8'));
    for (const [, dep] of txt.matchAll(IMPORT)) {
      if (dep.startsWith('node:') || /(?:^|\/)(?:api|frontend)\//.test(dep)) {
        erros.push(`${path.relative(raiz, f)} importa "${dep}" (shared/ deve permanecer puro e isomórfico).`);
      }
    }
  }

  // 4. Abas pesadas sob demanda não podem voltar ao boot estático de frontend/js/main.js
  const vistos = new Set(['/js/main.js']);
  for (const url of vistos) {
    const fsPath = url.startsWith('/shared/')
      ? path.join(raiz, url.slice(1))
      : path.join(raiz, 'frontend', url.slice(1));
    let txt;
    try { txt = semComentarios(await readFile(fsPath, 'utf8')); } catch { continue; }
    for (const [, dep] of txt.matchAll(IMPORT)) {
      const alvo = new URL(dep, 'http://app' + url).pathname;
      if (PROIBIDOS_NO_BOOT.has(alvo)) {
        erros.push(`Boot estático de main.js puxou módulo sob demanda: ${alvo} (via ${url}).`);
      }
      vistos.add(alvo);
    }
  }

  // 5. Integridade de db/esquema/: sem novas referências adiantadas em funções `language sql`
  const fnRe = /^\s*create\s+or\s+replace\s+function\s+([a-z0-9_]+)\s*\(/i;
  const definidas = new Set();
  for (const s of MIGRACOES) {
    const m = s.match(fnRe);
    if (m) definidas.add(m[1].toLowerCase());
  }
  const vistas = new Set();
  for (const s of MIGRACOES) {
    const m = s.match(fnRe);
    if (!m) continue;
    const nome = m[1].toLowerCase();
    if (/language\s+sql\b/i.test(s)) {
      for (const alvo of definidas) {
        if (alvo === nome || vistas.has(alvo)) continue;
        if (new RegExp(`\\b${alvo}\\s*\\(`, 'i').test(s)) {
          const par = `${nome}->${alvo}`;
          if (!FORWARD_SQL_LEGADO.has(par)) {
            erros.push(`db/esquema: função language sql "${nome}" referencia "${alvo}" antes da definição.`);
          }
        }
      }
    }
    vistas.add(nome);
  }

  // 6. CSP (vercel.json: script-src 'self'): nada de script em linha nas páginas nem de onclick= e afins no HTML
  // montado pelo JS. O navegador bloquearia em silêncio e o botão deixaria de funcionar.
  for (const f of ['index.html', 'fila.html']) {
    if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(await readFile(path.join(raiz, 'frontend', f), 'utf8'))) erros.push(`frontend/${f}: script em linha (a CSP bloqueia).`);
  }
  for (const f of await listarJs(path.join(raiz, 'frontend', 'js'))) {
    if (/\son[a-z]{4,}=["'\\$]/.test(await readFile(f, 'utf8'))) erros.push(`${path.relative(raiz, f).replace(/\\/g, '/')}: atributo on...= no HTML (a CSP bloqueia; use data-act).`);
  }

  // 7. Orçamento de tamanho para novos arquivos JS em api/, shared/ e frontend/js/
  const todosJs = [
    ...(await listarJs(path.join(raiz, 'api'))),
    ...sharedFiles,
    ...(await listarJs(path.join(raiz, 'frontend', 'js'))),
  ];
  for (const f of todosJs) {
    const rel = path.relative(raiz, f).replace(/\\/g, '/');
    if (EXCECOES_TAMANHO.has(rel)) continue;
    const linhas = (await readFile(f, 'utf8')).split('\n').length;
    if (linhas > MAX_LINHAS_ARQUIVO) {
      erros.push(`${rel} tem ${linhas} linhas (teto: ${MAX_LINHAS_ARQUIVO}).`);
    }
  }

  return {
    ok: erros.length === 0,
    erros,
    resumo: { funcoesApi: funcoesApi.length, modulosBoot: vistos.size, migracoes: MIGRACOES.length },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await verificar();
  if (!r.ok) {
    for (const e of r.erros) console.error('✗', e);
    process.exit(1);
  }
  console.log(`✓ Verificação OK (${r.resumo.funcoesApi}/${MAX_FUNCOES_VERCEL} funções Vercel, ${r.resumo.modulosBoot} módulos no boot, ${r.resumo.migracoes} comandos SQL; próxima migração: ${PROXIMA_MIGRACAO}).`);
}
