// Competições, o lado da pessoa (sub-aba Treinos): ver as abertas, entrar sabendo o que aparece, acompanhar o placar e sair.
// Regras em shared/treinoDisputa.js; o lado do root, em treinosDisputasAdm.js. Vem com o diário (estado.diario.disputas).

import { estado, avisar, acaoTreinos } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { nomeTipo, posicoes, textoPrazo, textoValor, valorDisputa } from '/shared/treinoDisputa.js';

const NO_PLACAR = 10;
const MEDALHA = { 1: '🥇', 2: '🥈', 3: '🥉' };
export const periodo = (D) => `${dDM(D.ini)} a ${dDM(D.fim)}`;
export const gente = (n) => (n === 0 ? 'ninguém entrou ainda' : `${n} ${n === 1 ? 'participante' : 'participantes'}`);

// Os primeiros e a própria pessoa; tudo: a lista inteira (root).
export function placar(D, meu, tudo) {
  const L = posicoes(D.placar, meu);
  const linha = (x) => `<li${x.eu ? ' class="tn-ds-eu"' : ''}><span class="tn-ds-p">${(x.v && MEDALHA[x.pos]) || `${x.pos}º`}</span><span class="sd-n">${esc(x.nome)}${x.eu ? ' <small class="muted">(você)</small>' : ''}</span><b>${textoValor(D.tp, x.v)}</b></li>`;
  const perto = tudo ? L : L.filter((x, i) => i < NO_PLACAR || x.eu);
  return `<ul class="sd-l tn-ds-l">${perto.map(linha).join('')}</ul>${perto.length < L.length ? `<p class="muted di-ac-nota">E mais ${L.length - perto.length}.</p>` : ''}`;
}

export function telaDisputa() {
  // id e acao: a competição com a confirmação aberta (entrar ou sair).
  const ds = { id: null, acao: '' };
  const fechar = () => Object.assign(ds, { id: null, acao: '' });
  let ocupado = false;
  function uma(D) {
    const h = hoje(), acabou = h > D.fim, ac = ds.id === D.id ? ds.acao : '';
    const bt = (v, t, c) => `<button type="button" class="btn ${c}" data-act="tndsacao" data-id="${D.id}" data-v="${v}">${t}</button>`;
    let corpo;
    if (!D.participo) {
      corpo = ac === 'entrar' ? `<p class="di-ac-nota">👁️ Os participantes e a administração vão ver <b>o seu nome e só este número</b>: ${nomeTipo(D.tp).toLowerCase()} de ${periodo(D)}, contando o que você já registrou nesse período. O resto do Diário continua só seu.</p>
        <p class="muted di-ac-nota">Dá para sair quando quiser, e o seu nome some do placar na hora.</p>
        <div class="di-gl-bts"><button type="button" class="btn primary" data-act="tndsir" data-id="${D.id}" data-v="1">Entrar</button>${bt('', 'Voltar', '')}</div>`
        : bt('entrar', 'Quero participar', 'primary');
    } else {
      corpo = placar(D, valorDisputa(estado.diario?.dias, D, h))
        + (ac === 'sair' ? `<p class="di-aviso">Sair da competição? O seu nome some do placar.</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="tndsir" data-id="${D.id}" data-v="">Sair</button>${bt('', 'Voltar', '')}</div>`
          : bt('sair', acabou ? 'Tirar o meu nome' : 'Sair da competição', 'link small di-gl-parar'));
    }
    return `<div class="tn-ds"><p class="sd-n"><b>${esc(D.nome)}</b><small class="muted">${nomeTipo(D.tp)} · ${periodo(D)} · ${textoPrazo(D, h)} · ${gente(D.n)}</small></p>${corpo}</div>`;
  }
  return {
    fechar,
    // A que terminou só aparece para quem participou.
    card() {
      const L = (estado.diario?.disputas || []).filter((D) => D.participo || hoje() <= D.fim);
      return L.length ? `<div class="card di-gl"><h2>🏆 ${L.length === 1 ? 'Competição' : 'Competições'}</h2>${L.map(uma).join('')}<p class="muted di-ac-nota">Participa quem quer, e vale o que cada um registra. Respeite o seu ritmo e os dias de descanso.</p></div>` : '';
    },
    cliques: {
      tndsacao(el) { Object.assign(ds, { id: el.dataset.id, acao: el.dataset.v }); avisar(); },
      async tndsir(el) {
        const entrar = !!el.dataset.v;
        if (ocupado) return;
        ocupado = true;
        try { if (await acaoTreinos('entrarDisputa', { id: el.dataset.id, entrar })) { fechar(); toast(entrar ? 'Você está na competição!' : 'Você saiu da competição.'); } } finally { ocupado = false; }
        avisar();
      },
    },
  };
}
