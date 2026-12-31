// Pedido de treino, o lado da pessoa (sub-aba Treinos): pedir, acompanhar e decidir o que fazer com o treino que chegou.
// As regras ficam em shared/treinoPedido.js; o lado do root, em treinosPedidosAdm.js. Vem com o diário (estado.diario.pedido).
//   telaPedido({ ficha, usar, planoDe, botaoVideo }) → { card, fechar, limpar, enviar, digitando, cliques }
//   ficha(): a ficha de hoje (ou null); usar(nova, trocar): grava a ficha que chegou → true se deu certo

import { estado, avisar, acaoPedidoTreino } from '../estado.js';
import { esc, toast, dDM } from '../util.js';
import { MAX_TREINOS, mesmoNome } from '/shared/treino.js';
import { OBJETIVOS, NIVEIS, LUGARES, MAX_DOR, MAX_OBS_PEDIDO, faltaNoPedido, resumoPedido } from '/shared/treinoPedido.js';
import { botaoAviso, alternarAviso } from './treinosAviso.js';

const nTreinos = (n) => `${n} ${n === 1 ? 'treino' : 'treinos'}`;

export function telaPedido({ ficha, usar, planoDe, botaoVideo }) {
  // aberto: null = só o treino que chegou vem aberto; form: o que está sendo preenchido; tirar: pedindo a confirmação (cancelar ou dispensar).
  const pd = { aberto: null, form: {}, tirar: false };
  const pedido = () => estado.diario?.pedido || null;
  const aberto = () => pd.aberto ?? pedido()?.situacao === 'enviado';
  function fechar() { pd.aberto = null; pd.tirar = false; }
  function limpar() { fechar(); pd.form = {}; }

  const escolha = (k, rot, L) => `<p class="di-rot">${rot}</p><div class="di-chips" role="group" aria-label="${rot}">${L.map(([v, t]) => `<button type="button" class="di-chip" data-act="tnpdop" data-k="${k}" data-v="${v}" aria-pressed="${String(pd.form[k]) === String(v)}">${t}</button>`).join('')}</div>`;
  const texto = (k, rot, max, ex) => `<label class="field di-txt"><span>${rot}</span><textarea id="tn-pd-${k}" data-diario="tr-pd-${k}" rows="2" maxlength="${max}" placeholder="${ex}">${esc(pd.form[k] || '')}</textarea></label>`;
  function formulario() {
    return `<form id="f-tn-pedido" class="di-gl-form">
      ${escolha('obj', 'Objetivo', OBJETIVOS)}${escolha('nivel', 'Seu nível', NIVEIS)}${escolha('dias', 'Dias por semana', [1, 2, 3, 4, 5, 6, 7].map((n) => [n, n]))}${escolha('onde', 'Onde vai treinar', LUGARES)}
      ${texto('dor', 'Dor ou lesão <span class="muted">(opcional)</span>', MAX_DOR, 'Ex.: dor no joelho ao agachar')}
      ${texto('obs', `Observação <span class="muted">(${pd.form.obj === 'outro' ? 'conte o objetivo' : 'opcional'})</span>`, MAX_OBS_PEDIDO, 'Ex.: tenho 40 minutos por treino')}
      <p class="di-ac-nota">👁️ <b>Só este pedido</b> vai para a administração, com o seu nome. Seus treinos, cargas e medidas continuam só seus.</p>
      <p class="muted di-ac-nota">Quem responde é a administração da Casa, e não um personal. Com dor ou lesão, fale antes com um médico ou profissional de educação física.</p>
      <div class="di-gl-bts"><button class="btn primary">Enviar pedido</button><button type="button" class="btn" data-act="tnpdabrir">Cancelar</button></div></form>`;
  }
  const confirmar = (aviso, sim) => `<p class="di-aviso">${aviso}</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="tnpdtirar" data-v="sim">${sim}</button><button type="button" class="btn" data-act="tnpdtirar" data-v="">Voltar</button></div>`;
  function esperando(P) {
    const d = P.dados;
    return `<p class="di-ac-nota">${esc(resumoPedido(d))}</p>${d.dor ? `<p class="di-ac-nota"><b>Dor ou lesão:</b> ${esc(d.dor)}</p>` : ''}${d.obs ? `<p class="di-ac-nota"><b>Observação:</b> ${esc(d.obs)}</p>` : ''}
      ${botaoAviso(false)}
      ${pd.tirar ? confirmar('Cancelar o pedido? Ele é apagado.', 'Cancelar o pedido') : '<button type="button" class="btn link small di-gl-parar" data-act="tnpdtirar" data-v="pedir">Cancelar o pedido</button>'}`;
  }
  function chegou(P) {
    const { recado, ficha: N } = P.resposta, F = ficha();
    const rec = recado ? `<p class="sd-tr-obs">${esc(recado).replace(/\n/g, '<br>')}</p>` : '';
    if (!N) return `${rec}<button type="button" class="btn primary" data-act="tnpdtirar" data-v="sim">Entendi</button>`;
    const n = N.treinos.length, iguais = F ? N.treinos.filter((t) => F.treinos.some((x) => mesmoNome(x.nome, t.nome))).length : 0, total = F ? F.treinos.length + n - iguais : n;
    const treinos = N.treinos.map((t) => `<details class="tn-pd-t"><summary><b>${esc(t.nome)}</b> <span class="muted">${t.ex.length} ${t.ex.length === 1 ? 'exercício' : 'exercícios'}</span></summary>${t.obs ? `<p class="sd-tr-obs">${esc(t.obs).replace(/\n/g, '<br>')}</p>` : ''}
      <ul class="sd-l sd-tr-l">${t.ex.map((x) => `<li><div class="sd-tr-h"><span class="sd-n">${esc(x.n)}<small class="muted">${esc([planoDe(x), x.par ? 'combinado com o de cima' : ''].filter(Boolean).join(' · '))}</small></span>${botaoVideo(x)}</div></li>`).join('')}</ul></details>`).join('');
    const acoes = !F ? `<button type="button" class="btn primary" data-act="tnpdusar" data-v="trocar">Usar ${n === 1 ? 'este treino' : `os ${n} treinos`}</button>`
      : `<button type="button" class="btn primary" data-act="tnpdusar" data-v="juntar" ${total <= MAX_TREINOS ? '' : 'disabled'}>Juntar com a minha ficha (fica com ${total})</button>
        ${total <= MAX_TREINOS ? '' : `<p class="muted di-ac-nota">Para juntar, cabem até ${MAX_TREINOS} treinos na ficha.</p>`}
        <button type="button" class="btn" data-act="tnpdusar" data-v="trocar">Trocar a minha ficha (fica só com ${n === 1 ? 'este' : `estes ${n}`})</button>
        <p class="muted di-ac-nota">${iguais ? `${iguais === 1 ? 'Um treino de mesmo nome é atualizado' : `${iguais} treinos de mesmo nome são atualizados`}. ` : ''}O que você já fez e as suas cargas continuam salvos.</p>`;
    return `${rec}${treinos}${acoes}
      ${pd.tirar ? confirmar('Dispensar este treino? Ele some daqui e não entra na sua ficha.', 'Dispensar') : '<button type="button" class="btn link small di-gl-parar" data-act="tnpdtirar" data-v="pedir">Não quero usar</button>'}`;
  }

  function card() {
    const P = pedido(), s = P?.situacao, ab = aberto();
    const [tit, sub] = !P ? ['🙋 Pedir um treino para mim', 'Conte o que você precisa e receba o treino aqui']
      : s === 'enviado' ? P.resposta.ficha ? ['🎁 Seu treino chegou', nTreinos(P.resposta.ficha.treinos.length)] : ['💬 Resposta do seu pedido', 'A administração respondeu']
        : ['🙋 Seu pedido de treino', `Enviado em ${dDM(P.criadoEm.slice(0, 10))} · ${s === 'novo' ? 'esperando resposta' : 'a administração está montando'}`];
    return `<div class="card di-gl"><button type="button" class="sd-lin tn-pr" data-act="tnpdabrir" aria-expanded="${ab}"><span class="sd-n"><b>${tit}</b><small class="muted">${sub}</small></span><span class="sd-ed" aria-hidden="true">${ab ? '▴' : '▾'}</span></button>
      ${!ab ? '' : !P ? formulario() : s === 'enviado' ? chegou(P) : esperando(P)}</div>`;
  }

  async function enviar() {
    const falta = faltaNoPedido(pd.form);
    if (falta) { toast(falta); return; }
    document.activeElement?.blur();
    if (await acaoPedidoTreino('pedirTreino', { dados: pd.form })) { limpar(); pd.aberto = true; toast('Pedido enviado.'); avisar(); }
  }
  let ocupado = false;
  const umaVez = (fn) => async (el) => { if (ocupado) return; ocupado = true; try { await fn(el); } finally { ocupado = false; } };
  const fim = (f) => acaoPedidoTreino('fecharPedido', { id: pedido().id, fim: f });
  return {
    card, fechar, limpar, enviar,
    digitando(t) { pd.form[t.dataset.diario.slice(6)] = t.value; },
    cliques: {
      tnpdabrir() { pd.aberto = !aberto(); pd.tirar = false; avisar(); },
      tnpdop(el) { const { k, v } = el.dataset; pd.form[k] = k === 'dias' ? Number(v) : v; avisar(); },
      tnpdaviso(el) { alternarAviso(el.dataset.v === 'adm'); },
      tnpdtirar: umaVez(async (el) => {
        const P = pedido();
        if (!P) return;
        if (el.dataset.v !== 'sim') { pd.tirar = el.dataset.v === 'pedir'; avisar(); return; }
        const veio = P.situacao === 'enviado';
        if (await fim(veio ? 'dispensou' : 'cancelar')) { fechar(); toast(estado.diario.pedido ? 'O seu treino acabou de chegar.' : !veio ? 'Pedido cancelado.' : P.resposta.ficha ? 'Treino dispensado.' : 'Combinado.'); avisar(); }
      }),
      tnpdusar: umaVez(async (el) => {
        const P = pedido();
        if (!P?.resposta?.ficha || !(await usar(P.resposta.ficha, el.dataset.v === 'trocar'))) return;
        await fim('usou');
        fechar(); toast('Pronto! O treino está na sua ficha.'); avisar();
      }),
    },
  };
}
