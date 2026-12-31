// Build do frontend para a Vercel: copia frontend/ e shared/ para dist/.
// Não há compilação: o navegador carrega os módulos JS direto. O build só tira os
// comentários (JS e CSS), acrescenta o pré-carregamento dos módulos da abertura (index.html)
// e gera o service worker (sw.js).

import { cp, rm, readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tirarComentariosJs, tirarComentariosCss, minificarCss } from './comentarios.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(RAIZ, 'dist');
const MAIN = '/js/main.js';
const SCRIPT_MAIN = `<script type="module" src="${MAIN}"></script>`;
// Só imports estáticos: as abas sob demanda usam import() e ficam de fora do pré-carregamento.
const IMPORT = /^\s*(?:import|export)\s+(?:[\w*{},\s$]+?\sfrom\s+)?['"]([^'"]+)['"]/gm;

// Arquivos essenciais da abertura (baixados na instalação do service worker); o resto (abas sob demanda, demo,
// geradores de imagem, fontes itálicas, pontos riscados do Amaci, fundos do Oráculo, /fila) entra no cache na primeira vez que é usado.
const ESSENCIAIS = new Set([
  '/', '/manifest.webmanifest', '/css/fontes.css', '/css/estilo.css', '/js/atualizacao.js',
  '/favicon.png', '/apple-touch-icon.png', '/icon-192.png', '/img/casa.svg', '/img/terreiro.png',
]);
const ehEssencial = (u, modulosSet) => ESSENCIAIS.has(u) || modulosSet.has(u) || (u.startsWith('/fonts/') && !u.endsWith('-italico.woff2'));

const arquivo = (url) => path.join(DIST, ...url.split('/'));

// Módulos que a abertura do app baixa, de main.js em diante.
async function modulosDaAbertura() {
  const vistos = new Set([MAIN]);
  for (const url of vistos) {
    const texto = await readFile(arquivo(url), 'utf8');
    for (const [, dep] of texto.matchAll(IMPORT)) vistos.add(new URL(dep, 'http://app' + url).pathname);
  }
  return [...vistos];
}

async function listar(dir, prefixo = '') {
  const lista = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const url = prefixo + '/' + e.name;
    if (e.isDirectory()) lista.push(...(await listar(path.join(dir, e.name), url)));
    else lista.push(url);
  }
  return lista.sort();
}

await rm(DIST, { recursive: true, force: true });
await cp(path.join(RAIZ, 'frontend'), DIST, { recursive: true });
await cp(path.join(RAIZ, 'shared'), path.join(DIST, 'shared'), { recursive: true });

// Os vídeos dos exercícios pesam muito no Deployment Storage da Vercel: só o projeto da CPJ publica;
// nas outras casas o vercel.json redireciona /exercicios/ para lá.
const PROJETO_CPJ = 'prj_w0Uv5orUUgrBYO3Lod32NusQGkDi';
const projeto = process.env.VERCEL_PROJECT_ID;
if (projeto && projeto !== PROJETO_CPJ) await rm(path.join(DIST, 'exercicios'), { recursive: true, force: true });

// Arquivo que não puder ser limpo com segurança (ou que o Node não aceite depois) vai como está no fonte: nunca derruba o build.
async function limpar(url) {
  const original = await readFile(arquivo(url), 'utf8');
  const js = url.endsWith('.js');
  try {
    await writeFile(arquivo(url), js ? tirarComentariosJs(original) : minificarCss(tirarComentariosCss(original)));
    if (js) await promisify(execFile)(process.execPath, ['--check', arquivo(url)]);
  } catch (e) {
    await writeFile(arquivo(url), original);
    console.warn(`Comentários mantidos em ${url}: ${e.message}`);
  }
}
const aLimpar = (await listar(DIST)).filter((u) => /\.(js|css)$/.test(u));
await Promise.all(Array.from({ length: 8 }, async () => { while (aLimpar.length) await limpar(aLimpar.pop()); }));

// Prévia do link compartilhado (WhatsApp, redes): quem monta a prévia não roda o JS, então o nome vai escrito no HTML.
// Outra casa troca o nome pela variável NOME_SITE; a imagem precisa do endereço completo (domínio de produção da Vercel).
const NOME_PADRAO = 'Casa do Pai João';
function previa(html) {
  const esc = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  const nome = (process.env.NOME_SITE || '').trim().replace(/[&<>"]/g, (c) => esc[c]);
  if (nome) html = html.replaceAll(NOME_PADRAO, () => nome);
  const dominio = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!dominio) return html;
  const base = 'https://' + dominio;
  return html.replace('<meta property="og:image" content="/', `<meta property="og:url" content="${base}/">\n<meta property="og:image" content="${base}/`);
}

const modulos = await modulosDaAbertura();
const html = await readFile(path.join(DIST, 'index.html'), 'utf8');
if (!html.includes(SCRIPT_MAIN)) throw new Error('index.html sem o script de main.js: o build não sabe onde pré-carregar.');
const preload = modulos.map((u) => `<link rel="modulepreload" href="${u}">`).join('\n');
await writeFile(path.join(DIST, 'index.html'), previa(html).replace(SCRIPT_MAIN, preload + '\n' + SCRIPT_MAIN));

// A versão muda só quando algum arquivo do app muda; deploy que mexe só na API não obriga a baixar nada.
// Cada arquivo leva a própria marca (hash do conteúdo): na versão nova, o aparelho baixa só os que mudaram.
// Os vídeos dos exercícios ficam fora: o service worker não guarda nem intercepta (sw-modelo.js).
const urls = (await listar(DIST)).filter((u) => !u.startsWith('/exercicios/'));
const hash = createHash('sha256');
const arquivos = {};
for (const u of urls) {
  const conteudo = await readFile(arquivo(u));
  hash.update(u).update(conteudo);
  arquivos[u === '/index.html' ? '/' : u] = createHash('sha256').update(conteudo).digest('hex').slice(0, 16);
}
const modelo = await readFile(path.join(RAIZ, 'scripts', 'sw-modelo.js'), 'utf8');
const modulosSet = new Set(modulos);
const aoUsar = Object.keys(arquivos).filter((u) => !ehEssencial(u, modulosSet));
await writeFile(path.join(DIST, 'sw.js'), modelo.replace('__VERSAO__', hash.digest('hex').slice(0, 16)).replace('__ARQUIVOS__', JSON.stringify(arquivos))
  .replace('__AO_USAR__', JSON.stringify(aoUsar)));

console.log(`Frontend pronto em dist/ (${modulos.length} módulos na abertura, ${urls.length} arquivos no service worker, ${aoUsar.length} guardados ao usar)`);
