// Estado e chamadas dos blocos da aba Geral e de quem entrou nas abas. O estado.js reexporta.

import { api, ErroApi } from './api.js';
import { token, emDemo } from './auth.js';
import { abaValida } from '/shared/visitas.js';
import { toast } from './util.js';
import { carregarOferendas, carregarIemanja } from './estadoOferendas.js';
import { estado, avisar, ehRootReal } from './estado.js';

// ---------- blocos da aba Geral ----------
// Seus compromissos, os eventos, a vitrine das Compras, a Galeria e a Festa de Iemanjá pedem os dados no mesmo desenho: o que for pedido nele vai num
// GET /oferendas?lista=geral só (uma função e uma conferência da sessão, em vez de três). Cada parte cumpre ou falha
// como a rota própria; sozinha (ou no modo demonstração), vai pela rota própria. Também entram o interruptor da fila
// (fila, só o root) e o "Vou ao amaci" de cada evento (amaci:<id>), que eram pedidos à parte na abertura.
const ROTAS_GERAL = { oferendas: '/oferendas', convites: '/oferendas?lista=convites', guias: '/oferendas?lista=guias&geral=1', galeria: '/pessoas?lista=galeria', festa: '/oferendas?lista=festaIemanja&geral=1', fila: '/giras?lista=filaGeral' };

const rotaGeral = (parte) => (parte.startsWith('amaci:') ? `/giras?lista=amaciVou&evento=${encodeURIComponent(parte.slice(6))}` : ROTAS_GERAL[parte]);

let geralJuntos = null;

export function pedirNaGeral(parte) {
  if (emDemo()) return api('GET', rotaGeral(parte));
  if (!geralJuntos) {
    const lote = geralJuntos = {};
    queueMicrotask(async () => {
      geralJuntos = null;
      const nomes = Object.keys(lote);
      if (nomes.length === 1) { api('GET', rotaGeral(nomes[0])).then(lote[nomes[0]].ok, lote[nomes[0]].falha); return; }
      try {
        const r = await api('GET', '/oferendas?lista=geral&partes=' + nomes.map(encodeURIComponent).join(','));
        for (const n of nomes) {
          const v = r[n];
          if (v && !v.erro) lote[n].ok(v);
          else lote[n].falha(new ErroApi(v?.status || 500, v?.erro || 'Algo deu errado. Tente de novo.'));
        }
      } catch (e) { nomes.forEach((n) => lote[n].falha(e)); }
    });
  }
  if (!geralJuntos[parte]) {
    const p = {};
    p.promessa = new Promise((ok, falha) => Object.assign(p, { ok, falha }));
    geralJuntos[parte] = p;
  }
  return geralJuntos[parte].promessa;
}

// Abrir uma aba: mostra na hora o que já foi baixado e busca de novo por trás; sem nada baixado (ou com erro), a tela
// carrega como antes. A resposta só entra se ninguém mudou os dados enquanto isso (uma ação na tela, como doar ou
// salvar, já trouxe a versão mais nova) e se ainda é a mesma sessão. Falhou: fica o que já estava.
// buscar: devolve os valores novos, na ordem das chaves.
async function buscarPorTras(chaves, buscar) {
  const antes = chaves.map((k) => estado[k]);
  const sessao = token();
  try {
    const novos = await buscar();
    if (token() !== sessao || chaves.some((k, i) => estado[k] !== antes[i])) return;
    chaves.forEach((k, i) => { estado[k] = novos[i]; });
    avisar();
  } catch { /* sem conexão: a tela continua com o que tinha */ }
}

export function atualizarAoAbrir(chave, rota) {
  const atual = estado[chave];
  if (atual && !atual.erro) buscarPorTras([chave], async () => [await api('GET', rota)]);
  else estado[chave] = null;
}

// ---------- quem entrou nas abas ----------
// Ao abrir uma aba, ela fica anotada no aparelho e vai ao servidor de carona no próximo /auth/inicio (abertura ou
// volta ao app): um pedido só para isso acordava o banco. Guardada com o fim do token, para não passar para quem
// entrar depois no mesmo aparelho. O root e o "Ver como" não contam (o servidor também confere).
const CHAVE_VISITAS = 'cpj.visitas';

function visitasGuardadas() {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_VISITAS) || 'null');
    return v && v.t === String(token() || '').slice(-16) && Array.isArray(v.abas) ? v.abas : [];
  } catch { return []; }
}

function guardarVisitas(abas) {
  try {
    if (abas.length) localStorage.setItem(CHAVE_VISITAS, JSON.stringify({ t: String(token() || '').slice(-16), abas }));
    else localStorage.removeItem(CHAVE_VISITAS);
  } catch { /* sem armazenamento: a visita só não conta */ }
}

export function visitasPendentes() { return emDemo() ? [] : visitasGuardadas().filter(abaValida); }

export function visitasEnviadas(abas) { if (abas.length) guardarVisitas(visitasGuardadas().filter((a) => !abas.includes(a))); }

export function registrarVisita(aba) {
  if (!estado.me || estado.verComo || ehRootReal() || !abaValida(aba)) return;
  const abas = visitasGuardadas();
  if (!abas.includes(aba)) guardarVisitas([...abas, aba]);
}

// Bloco do Admin root: [{ chave, aba, dia, nome, grupo, vezes, ultima }] dos últimos 3 dias (null = ainda não carregou).
export async function carregarVisitas() {
  try { estado.visitas = await api('GET', '/usuarios?lista=visitas'); } catch (e) { toast(e.message); estado.visitas = estado.visitas || []; }
  avisar();
}

// Admin root: usuários, perfis e senhas vêm juntos, numa chamada só.
export function atualizarUsuariosAoAbrir() {
  if (estado.usuarios && estado.perfisCfg && estado.senhas) {
    buscarPorTras(['usuarios', 'perfisCfg', 'senhas'], async () => { const r = await api('GET', '/usuarios?lista=tudo'); return [r.usuarios, r.perfis, r.senhas]; });
  } else estado.usuarios = null;
}

// Abrir a aba Oferendas: mostra na hora o que já foi baixado e atualiza por trás (a primeira vez, a tela carrega).
export function atualizarOferendasAoAbrir() {
  if (estado.oferendas) carregarOferendas();
  if (estado.iemanja && !estado.iemanja.erro) carregarIemanja();
  else estado.iemanja = null;   // com erro, tenta de novo do zero
}
