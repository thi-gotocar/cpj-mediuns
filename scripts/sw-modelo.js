// Modelo do service worker: o build (scripts/build.js) preenche a versão e a lista e grava dist/sw.js.
// Só guarda os arquivos do app. O que vem de /api nunca passa por aqui: dados pessoais não ficam no cache.
//
// Versão nova: baixa só os arquivos que mudaram (cada um tem a sua marca; os iguais vêm do cache que o aparelho já
// tem) e fica esperando. Ela só assume quando a página pede ('atualizar') e recarrega em seguida — quem decide a
// hora é frontend/js/atualizacao.js. Assim a página aberta nunca mistura arquivos de duas versões.

const VERSAO = '__VERSAO__';
const CACHE = 'sortmediuns-' + VERSAO;
const ARQUIVOS = __ARQUIVOS__;   // { url: marca do conteúdo }
const AO_USAR = new Set(__AO_USAR__);   // imagens de uma aba só: entram no cache na primeira vez que são pedidas
const MARCA = 'x-sm-marca';      // cabeçalho guardado junto de cada arquivo no cache
const PAGINAS = { '/fila': '/fila.html' };   // páginas que não são o app (na Vercel, cleanUrls tira o .html)

// O mesmo arquivo (mesma marca) em algum cache do app: o desta versão (download interrompido) ou de uma anterior.
async function jaTem(caches_, url, marca) {
  for (const c of caches_) {
    const r = await c.match(url);
    if (r && r.headers.get(MARCA) === marca) return r;
  }
  return null;
}

async function baixar(url, marca) {
  // no-cache: sempre confere com o servidor, mas o que a página acabou de baixar volta como 304, sem baixar de novo.
  const r = await fetch(new Request(url, { cache: 'no-cache' }));
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const cab = new Headers(r.headers);
  cab.set(MARCA, marca);
  // Resposta nova (sem "redirected"): o Safari recusa servir uma resposta redirecionada para a navegação.
  return new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: cab });
}

// A marca do conteúdo, como o build calcula (sha-256, 16 primeiros dígitos).
async function marcaDe(buf) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

// Imagem guardada ao usar: vem da rede e entra no cache desta versão só se é o arquivo dela (mesma marca; um deploy
// mais novo no meio do caminho fica para a próxima vez).
async function guardarAoUsar(e, cache, url) {
  const r = await fetch(e.request);
  if (!r.ok) return r;
  const copia = r.clone();
  e.waitUntil((async () => {
    const buf = await copia.arrayBuffer();
    if (await marcaDe(buf) !== ARQUIVOS[url]) return;
    const cab = new Headers(copia.headers);
    cab.set(MARCA, ARQUIVOS[url]);
    await cache.put(url, new Response(buf, { status: copia.status, statusText: copia.statusText, headers: cab }));
  })().catch(() => {}));
  return r;
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const nomes = (await caches.keys()).filter((n) => n.startsWith('sortmediuns-'));
    const novo = await caches.open(CACHE);
    const anteriores = await Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.open(n)));
    const fontes = [novo, ...anteriores];
    // Poucos de cada vez: no celular com sinal fraco, 95 pedidos juntos falham mais.
    const fila = Object.entries(ARQUIVOS);
    const trabalhar = async () => {
      for (let item = fila.shift(); item; item = fila.shift()) {
        const [url, marca] = item;
        const tem = await jaTem(fontes, url, marca);
        if (tem) {
          if ((await novo.match(url))?.headers.get(MARCA) !== marca) await novo.put(url, tem.clone());
          continue;
        }
        if (AO_USAR.has(url)) continue;   // ainda não usada (ou mudou): vem da rede quando a aba pedir
        await novo.put(url, await baixar(url, marca));
      }
    };
    await Promise.all(Array.from({ length: 6 }, trabalhar));
    // Transição: o app de antes desta mudança só troca de versão sozinho (não sabe pedir). Se o cache anterior é
    // desse formato (sem a marca), assume já, como era.
    for (const c of anteriores) {
      const r = await c.match('/');
      if (r && !r.headers.get(MARCA)) { await self.skipWaiting(); break; }
    }
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('sortmediuns-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// 'atualizar': a página vai recarregar, a versão nova assume. 'versao': qual versão está servindo esta página.
self.addEventListener('message', (e) => {
  if (e.data === 'atualizar') self.skipWaiting();
  else if (e.data === 'versao' && e.ports[0]) e.ports[0].postMessage(VERSAO);
});

// As páginas próprias (/fila: senha, TV e cartaz) vêm sempre da rede, com os arquivos delas: elas não pedem a troca de
// versão (quem pede é o app, em js/atualizacao.js), e do cache ficariam presas na versão instalada mesmo recarregando
// (a TV aberta pelo botão do app, por exemplo). Sem rede elas não funcionam de qualquer jeito (dependem da API).
const ehPaginaPropria = (u) => Object.prototype.hasOwnProperty.call(PAGINAS, new URL(u).pathname) || Object.values(PAGINAS).includes(new URL(u).pathname);

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/exercicios/')) return;   // vídeo é pedido em pedaços (Range): o navegador cuida direto com a rede
  if (e.request.mode === 'navigate' && ehPaginaPropria(e.request.url)) return;   // a página: direto da rede
  // Navegação abre o app ('/').
  const chave = e.request.mode !== 'navigate' ? url.pathname : '/';
  e.respondWith((async () => {
    // Arquivo pedido por uma página própria: da rede (o cache fica só como reserva, se a rede falhar).
    const cliente = e.clientId ? await self.clients.get(e.clientId) : null;
    if (cliente && ehPaginaPropria(cliente.url)) return fetch(e.request).catch(() => caches.match(chave).then((r) => r || Response.error()));
    const cache = await caches.open(CACHE);
    const r = await cache.match(chave);
    if (r) return r;
    return AO_USAR.has(chave) ? guardarAoUsar(e, cache, chave) : fetch(e.request);
  })());
});

// Notificação de pagamento (Oráculo, amaci extra ou Convite para o grupo), de cadastro novo pelo login ou de pedido de treino: o aviso vem sem
// conteúdo (api/_lib/push.js), e o servidor diz de que tipo é. O app aberto fica sabendo (busca de novo a lista).
// O nome e a logo da casa vêm do servidor; sem rede, o aviso sai neutro.
async function casaDoAviso() {
  try {
    const r = await fetch('/api/auth/casa', { signal: AbortSignal.timeout(4000) });
    const { nome, logo } = await r.json();
    if (r.ok && nome) return { nome, ...(logo === '/img/terreiro.png' ? { icone: '/icon-192.png', badge: '/favicon.png' } : { icone: logo || '/img/casa.svg' }) };
  } catch { /* sem rede */ }
  return { nome: 'Sort Médiuns', icone: '/img/casa.svg' };
}
const janelasDoApp = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
  .filter((c) => new URL(c.url).origin === location.origin && !ehPaginaPropria(c.url));
const TEXTOS_AVISO = {
  pagamento: 'Chegou um pagamento. Toque para abrir o app.',
  cadastro: 'Novo cadastro no app. Toque para ver.',
  treinoPedido: 'Chegou um pedido de treino. Toque para ver.',
  treinoPronto: 'Chegou a resposta do seu pedido de treino. Toque para ver.',
  aviso: 'Chegou um aviso. Toque para abrir o app.',   // sem rede para perguntar o tipo
};
// Os que abrem a própria tela; os outros abrem como pagamento.
const DE_TIPO = new Set(['cadastro', 'treinoPedido', 'treinoPronto']);
async function tipoDoAviso() {
  try {
    const sub = await self.registration.pushManager.getSubscription();
    const r = await fetch('/api/auth/avisoTipo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }), signal: AbortSignal.timeout(4000),
    });
    const { tipo } = await r.json();
    if (r.ok && TEXTOS_AVISO[tipo]) return tipo;
  } catch { /* sem rede */ }
  return 'aviso';
}
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    const [{ nome, icone, badge }, tipo] = await Promise.all([casaDoAviso(), tipoDoAviso()]);
    await self.registration.showNotification(nome, {
      body: TEXTOS_AVISO[tipo], icon: icone, ...(badge ? { badge } : {}), tag: tipo, renotify: true, data: { tipo },
    });
    (await janelasDoApp()).forEach((c) => c.postMessage({ tipo: DE_TIPO.has(tipo) ? tipo : 'pagamento' }));
  })());
});
// Tocar na notificação: traz o app aberto para a frente; senão, abre o app.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { tipo } = e.notification.data || {}, abrir = DE_TIPO.has(tipo) ? tipo : 'pagamento';
  e.waitUntil((async () => {
    const [app] = await janelasDoApp();
    if (app) { await app.focus(); app.postMessage({ tipo: 'abrir' + abrir[0].toUpperCase() + abrir.slice(1) }); return; }
    await self.clients.openWindow('/?aviso=' + abrir);
  })());
});
