// Competições, o lado da pessoa (sub-aba Treinos): ver as abertas, entrar sabendo o que aparece, acompanhar o placar, sair e criar um desafio.
// Regras em shared/treinoDisputa.js; o lado do root, em treinosDisputasAdm.js. Vem com o diário (estado.diario.disputas).

import { estado, avisar, acaoTreinos } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { maisDias } from './diarioComum.js';
import * as fotos from './treinosDisputaFotos.js';
import { bloco } from './treinosBloco.js';
import { DURACOES, MAX_NOME_DISPUTA, MAX_TEXTOS, TIPOS_DISPUTA, faltaNaDisputa, nomeTipo, posicoes, textoPrazo, textoValor, valorDisputa } from '/shared/treinoDisputa.js';

const NO_PLACAR = 10;
const MEDALHA = { 1: '🥇', 2: '🥈', 3: '🥉' };
export const periodo = (D) => `${dDM(D.ini)} a ${dDM(D.fim)}`;
export const gente = (n) => (n === 0 ? 'ninguém entrou ainda' : `${n} ${n === 1 ? 'participante' : 'participantes'}`);

// Os primeiros e a própria pessoa; tudo: a lista inteira (root).
export function placar(D, meu, tudo) {
  const L = posicoes(D.placar, meu);
  const linha = (x) => `<li${x.eu ? ' class="tn-ds-eu"' : ''}><span class="tn-ds-p">${(x.v && MEDALHA[x.pos]) || `${x.pos}º`}</span><span class="sd-n">${esc(x.nome)}${x.eu ? ' <small class="muted">(você)</small>' : ''}</span>${x.fotos ? `<span class="muted tn-ds-c" aria-label="${x.fotos} ${x.fotos === 1 ? 'dia comprovado' : 'dias comprovados'} com foto">📷 ${x.fotos}</span>` : ''}<b>${textoValor(D.tp, x.v)}</b></li>`;
  const perto = tudo ? L : L.filter((x, i) => i < NO_PLACAR || x.eu);
  return `<ul class="sd-l tn-ds-l">${perto.map(linha).join('')}</ul>${perto.length < L.length ? `<p class="muted di-ac-nota">E mais ${L.length - perto.length}.</p>` : ''}`;
}

// A linha de baixo do nome e os textos de quem criou.
export const cabeca = (D) => `<p class="sd-n"><b>${esc(D.nome)}</b><small class="muted">${D.autor ? `Desafio de ${esc(D.autor)} · ` : ''}${nomeTipo(D.tp)} · ${periodo(D)} · ${textoPrazo(D, hoje())} · ${gente(D.n)}</small></p>${[['descricao', ''], ['regras', '📋 <b>Regras:</b> '], ['premio', '🎁 <b>Prêmio:</b> ']].filter(([k]) => D[k]).map(([k, t]) => `<p class="di-ac-nota tn-ds-t">${t}${esc(D[k]).replace(/\n/g, '<br>')}</p>`).join('')}`;

// O formulário, igual para a pessoa e o root. pre: começo do data-diario; act: o data-act das opções.
export function formDisputa({ pre, id, act, cancelar, pessoa }) {
  let F = null;
  const campo = (k, rot, ex, linhas) => `<label class="field di-txt"><span>${rot} <span class="muted">(opcional)</span></span><textarea id="${id}-${k}" data-diario="${pre}${k}" rows="${linhas}" maxlength="${MAX_TEXTOS[k]}" placeholder="${ex}">${esc(F[k])}</textarea></label>`;
  const opcoes = (k, rot, L) => `<p class="di-rot">${rot}</p><div class="di-chips" role="group" aria-label="${rot}">${L.map(([v, t]) => `<button type="button" class="di-chip" data-act="${act}" data-k="${k}" data-v="${v}" aria-pressed="${String(F[k]) === String(v)}">${t}</button>`).join('')}</div>`;
  return {
    aberto: () => !!F,
    abrir() { F = { nome: '', descricao: '', tp: '', ini: hoje(), dias: 30, regras: '', premio: '' }; },
    fechar() { F = null; },
    digitando(t) { if (F) F[t.dataset.diario.slice(pre.length)] = t.value; },
    opcao(el) { if (F) F[el.dataset.k] = el.dataset.k === 'dias' ? Number(el.dataset.v) : el.dataset.v; },
    // Os dados prontos para enviar, ou null (o aviso já saiu).
    dados() {
      const { dias, ...v } = F, d = { ...v, fim: v.ini ? maisDias(v.ini, dias - 1) : '' }, falta = faltaNaDisputa(d, hoje(), pessoa);
      if (falta) toast(falta);
      return falta ? null : d;
    },
    html: (aviso, botao) => `<form id="${id}" class="di-gl-form">
      <label class="field">Nome<input type="text" id="${id}-nome" data-diario="${pre}nome" maxlength="${MAX_NOME_DISPUTA}" value="${esc(F.nome)}" placeholder="Ex.: 50 km em janeiro" autocomplete="off"></label>
      ${campo('descricao', 'Descrição', 'Ex.: vamos começar o ano em movimento?', 2)}
      ${opcoes('tp', 'O que conta', TIPOS_DISPUTA)}${opcoes('dias', 'Duração', DURACOES.map((n) => [n, `${n} dias`]))}
      <label class="field">Começa em<input type="date" id="${id}-ini" data-diario="${pre}ini" ${pessoa ? `min="${hoje()}"` : ''} value="${esc(F.ini)}"></label>
      ${campo('regras', 'Regras', 'Ex.: vale na rua ou na esteira', 3)}${campo('premio', 'Prêmio', 'Ex.: um livro para o primeiro lugar', 1)}
      <p class="muted di-ac-nota">O placar é o app que soma, pelo que cada um registra. Quem cria é quem entrega o prêmio. Não vale dinheiro, aposta nem taxa para entrar.</p>
      <p class="di-ac-nota">${aviso}</p>
      <div class="di-gl-bts"><button class="btn primary">${botao}</button><button type="button" class="btn" data-act="${cancelar}" data-v="">Cancelar</button></div></form>`,
  };
}

export function telaDisputa() {
  // id e acao: a competição com a confirmação aberta (entrar, sair ou excluir).
  const ds = { id: null, acao: '' };
  const fechar = () => { Object.assign(ds, { id: null, acao: '' }); fotos.fechar(); };
  const form = formDisputa({ pre: 'tr-ds-', id: 'f-tn-desafio', act: 'tndsop', cancelar: 'tndsnovo', pessoa: true });
  const limpar = () => { fechar(); form.fechar(); };
  let ocupado = false;
  const umaVez = async (fn) => { if (ocupado) return; ocupado = true; try { await fn(); } finally { ocupado = false; avisar(); } };
  function uma(D) {
    const h = hoje(), acabou = h > D.fim, ac = ds.id === D.id ? ds.acao : '';
    const bt = (v, t, c) => `<button type="button" class="btn ${c}" data-act="tndsacao" data-id="${D.id}" data-v="${v}">${t}</button>`;
    const excluir = !D.meu ? '' : ac === 'excluir' ? `<p class="di-aviso">Excluir o seu desafio${D.n ? ' e o placar' : ''}? Não dá para desfazer.</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="tndsexcluir" data-id="${D.id}">Excluir</button>${bt('', 'Voltar', '')}</div>` : bt('excluir', 'Excluir o meu desafio', 'link small di-gl-parar');
    if (D.situacao && D.situacao !== 'publicada') return `<div class="tn-ds">${cabeca(D)}<p class="di-ac-nota">${D.situacao === 'aguardando' ? '⏳ <b>Esperando a administração publicar.</b> Por enquanto, só você e a administração veem.' : '<b>A administração não publicou este desafio.</b> Fale com ela ou crie outro.'}</p>${excluir}</div>`;
    let corpo;
    if (!D.participo) {
      corpo = ac === 'entrar' ? `<p class="di-ac-nota">👁️ Os participantes e a administração vão ver <b>o seu nome e só este número</b>: ${nomeTipo(D.tp).toLowerCase()} de ${periodo(D)}, contando o que você já registrou nesse período. O resto do Diário continua só seu.</p>
        <p class="di-ac-nota">📷 Se quiser, você manda uma foto por dia para comprovar. Eles também veem essas fotos, e ela vale com 3 joinhas.</p>
        <p class="muted di-ac-nota">Dá para sair quando quiser, e o seu nome e as suas fotos somem na hora.</p>
        <div class="di-gl-bts"><button type="button" class="btn primary" data-act="tndsir" data-id="${D.id}" data-v="1">Entrar</button>${bt('', 'Voltar', '')}</div>`
        : bt('entrar', 'Quero participar', 'primary');
    } else {
      corpo = placar(D, valorDisputa(estado.diario?.dias, D, h)) + fotos.bloco(D, estado.diario?.root)
        + (ac === 'sair' ? `<p class="di-aviso">Sair da competição? O seu nome some do placar e as suas fotos são apagadas.</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="tndsir" data-id="${D.id}" data-v="">Sair</button>${bt('', 'Voltar', '')}</div>`
          : bt('sair', acabou ? 'Tirar o meu nome' : 'Sair da competição', 'link small di-gl-parar'));
    }
    return `<div class="tn-ds">${cabeca(D)}${corpo}${excluir}</div>`;
  }
  return {
    fechar, limpar, digitando: form.digitando,
    async enviar() {
      const dados = form.dados();
      if (!dados) return;
      document.activeElement?.blur();
      if (await acaoTreinos('criarDisputa', { dados })) { limpar(); toast(estado.diario.root ? 'Desafio publicado.' : 'Desafio enviado para a administração.'); avisar(); }
    },
    // A que terminou só aparece para quem participou.
    card() {
      const L = (estado.diario?.disputas || []).filter((D) => (D.meu || D.situacao !== 'aguardando') && (D.participo || hoje() <= D.fim));
      const criar = form.aberto() && estado.diario?.desafios ? form.html('O seu nome aparece como quem criou. A administração lê antes de publicar. Para ver o placar, entre no desafio depois.', 'Enviar para a administração')
        : !estado.diario?.desafios || estado.diario.root || L.some((D) => D.meu && D.situacao !== 'recusada') ? '' : `<button type="button" class="btn small di-mais" data-act="tndsnovo" data-v="1">＋ Criar um desafio</button>`;
      const dentro = L.filter((D) => D.participo).length;
      return L.length || criar ? bloco('desafios', '🏆 Desafios', !L.length ? 'Crie um desafio para os outros' : `${L.length} ${L.length === 1 ? 'desafio' : 'desafios'}${dentro ? ` · você está em ${dentro}` : ''}`, () => `${L.map(uma).join('')}${criar}<p class="muted di-ac-nota">Participa quem quer, e vale o que cada um registra. Respeite o seu ritmo e os dias de descanso.</p>`) : '';
    },
    mudancas: fotos.mudancas,
    cliques: {
      ...fotos.cliques,
      tndsacao(el) { Object.assign(ds, { id: el.dataset.id, acao: el.dataset.v }); avisar(); },
      tndsnovo(el) { if (el.dataset.v) form.abrir(); else form.fechar(); avisar(); },
      tndsop(el) { form.opcao(el); avisar(); },
      tndsexcluir: (el) => umaVez(async () => { if (await acaoTreinos('excluirDisputa', { id: el.dataset.id })) { fechar(); toast('Desafio excluído.'); } }),
      tndsir: (el) => umaVez(async () => {
        const entrar = !!el.dataset.v;
        if (await acaoTreinos('entrarDisputa', { id: el.dataset.id, entrar })) { fechar(); toast(entrar ? 'Você está na competição!' : 'Você saiu da competição.'); }
      }),
    },
  };
}
