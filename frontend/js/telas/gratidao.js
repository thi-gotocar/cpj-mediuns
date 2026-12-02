// Sub-aba Gratidão 21 dias (dentro do Diário): três gratidões por dia, por 21 dias. Usa o mesmo registro do Diário
// (estado.diario; cada dia guarda gratidao e, no dia 1, gratidaoInicio; regras em shared/diario.js).
// Sem jornada: a apresentação e o Começar hoje. Com jornada: o progresso (anel com os dias completos, dias seguidos e
// total), o dia aberto com os 3 campos e uma inspiração, o mapa dos 21 dias (tocar abre um dia que já passou) e as
// gratidões escritas. Os textos salvam ao sair do campo. Depois do 21º dia, o resultado e o Começar nova jornada.
// No fim, o interruptor do root: "Visível para todos" põe a sub-aba no ar; desligado, só ele vê.

import { estado, avisar, carregarDiario, salvarDiaDiario, publicarGratidao } from '../estado.js';
import { esc, toast, hoje, dLong, dDM, quadroPrivado } from '../util.js';
import { DIAS_GRATIDAO, ITENS_GRATIDAO, MAX_GRATIDAO, jornadaGratidao } from '/shared/diario.js';

// dia: dia aberto da jornada; rasc: textos ainda não salvos (data → { posição: texto }); todas: lista inteira aberta;
// recomecar: pedindo a confirmação do Recomeçar.
const ui = { dia: hoje(), rasc: {}, todas: false, recomecar: false };
export function limpar() { ui.dia = hoje(); ui.todas = false; ui.recomecar = false; }

const copia = (o) => JSON.parse(JSON.stringify(o || {}));
const dadosDe = (data) => estado.diario?.dias?.find((x) => x.data === data)?.dados || {};

// Uma inspiração por dia da jornada (só um empurrão: a pessoa escreve o que quiser).
const INSPIRACOES = [
  'Algo simples que te fez sorrir',
  'Uma pessoa que cuida de você',
  'O seu corpo, que te leva por aí',
  'Um lugar onde você se sente em paz',
  'Uma dificuldade que te ensinou algo',
  'Uma comida ou bebida que você saboreou',
  'Um guia ou uma entidade que te acompanha',
  'Uma amizade que você admira',
  'Algo da natureza que você notou',
  'Uma conquista sua, mesmo pequena',
  'Alguém da corrente que te ajudou',
  'Um momento de silêncio ou descanso',
  'Uma lembrança feliz da infância',
  'Algo que você tem e que um dia foi sonho',
  'Uma palavra ou um conselho que te tocou',
  'Uma gentileza que você recebeu',
  'Uma gentileza que você fez',
  'A sua casa e quem divide ela com você',
  'Algo que você aprendeu esta semana',
  'Uma qualidade sua que você valoriza',
  'O caminho que você fez nestes 21 dias',
];

// ---------- peças ----------
function apresentacao(J) {
  const terminou = !!J?.terminou;
  return `<div class="card gr-intro">
    <div class="gr-intro-ico" aria-hidden="true">🙏</div>
    <h2>Gratidão 21 dias</h2>
    <p>Todo dia, escreva <b>3 coisas pelas quais você é grato</b>. Pequenas ou grandes: um café quente, um abraço, uma
      gira que te renovou. Em 21 dias, o olhar se acostuma a enxergar o que é bom.</p>
    <ol class="gr-passos">
      <li><span>1</span>Escreva 3 gratidões por dia. Leva 2 minutos.</li>
      <li><span>2</span>Esqueceu um dia? Dá para escrever depois, tocando nele no mapa.</li>
      <li><span>3</span>Acompanhe a sua evolução no mapa dos 21 dias.</li>
    </ol>
    <button class="btn primary gr-comecar" data-act="grcomecar">${terminou ? 'Começar nova jornada' : 'Começar hoje'}</button>
  </div>`;
}

// Anel com os dias completos e os números da jornada.
function progresso(J) {
  const R = 44, C = 2 * Math.PI * R;
  const frac = J.completos / DIAS_GRATIDAO;
  const dia = Math.min(J.diaHoje, DIAS_GRATIDAO);
  const faltam = DIAS_GRATIDAO - dia;
  return `<div class="card gr-prog">
    <div class="gr-anel" role="img" aria-label="${J.completos} de ${DIAS_GRATIDAO} dias completos">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle class="gr-anel-fundo" cx="50" cy="50" r="${R}"/>
        ${frac ? `<circle class="gr-anel-cheio" cx="50" cy="50" r="${R}" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}"/>` : ''}
      </svg>
      <div class="gr-anel-txt">${J.terminou ? '<b>🎉</b><small>concluída</small>' : `<small>Dia</small><b>${dia}</b><small>de ${DIAS_GRATIDAO}</small>`}</div>
    </div>
    <ul class="gr-nums">
      <li><b>${J.completos}</b> ${J.completos === 1 ? 'dia completo' : 'dias completos'}</li>
      <li><b>${J.seguidos}</b> ${J.seguidos === 1 ? 'dia seguido' : 'dias seguidos'} 🔥</li>
      <li><b>${J.total}</b> ${J.total === 1 ? 'gratidão escrita' : 'gratidões escritas'}</li>
      ${J.terminou ? '' : `<li class="muted">${faltam ? `Faltam ${faltam} ${faltam === 1 ? 'dia' : 'dias'}` : 'Último dia!'}</li>`}
    </ul>
  </div>`;
}

// O dia aberto: 3 campos numerados e a inspiração do dia.
function diaAberto(J) {
  const x = J.dias.find((d) => d.data === ui.dia);
  if (!x || x.estado === 'futuro') return '';
  const salvo = dadosDe(x.data).gratidao || [];
  const rasc = ui.rasc[x.data] || {};
  const valor = (i) => rasc[i] ?? salvo[i] ?? '';
  const n = [0, 1, 2].filter((i) => valor(i).trim()).length;
  const ehHoje = x.data === hoje();
  const titulo = ehHoje ? `Hoje · dia ${x.n}` : `Dia ${x.n} · ${esc(dLong(x.data))}`;
  return `<div class="card gr-dia${n >= ITENS_GRATIDAO ? ' ok' : ''}">
    <div class="grp-h"><h3>${titulo}</h3><span class="count">${n} de ${ITENS_GRATIDAO}</span></div>
    <p class="gr-insp">💡 <span>Inspiração: ${esc(INSPIRACOES[x.n - 1])}</span></p>
    ${[0, 1, 2].map((i) => `<label class="gr-campo"><span class="gr-num${valor(i).trim() ? ' on' : ''}" aria-hidden="true">${i + 1}</span>
      <textarea id="gr-${i}" rows="2" maxlength="${MAX_GRATIDAO}" data-grat="${i}" data-d="${x.data}" data-act="grtexto"
        placeholder="Sou grato(a) por…" aria-label="Gratidão ${i + 1}">${esc(valor(i))}</textarea></label>`).join('')}
    ${n >= ITENS_GRATIDAO ? `<p class="gr-feito">✨ Dia completo!${ehHoje && x.n < DIAS_GRATIDAO ? ` Volte amanhã para o dia ${x.n + 1}.` : ''}</p>` : ''}
    ${!ehHoje && !J.terminou ? '<button class="btn link" data-act="grhoje">← Voltar para hoje</button>' : ''}
  </div>`;
}

// Mapa dos 21 dias: 3 semanas de 7. Cheio: as 3; meio: 1 ou 2; tracejado: ficou em branco.
function mapa(J) {
  const ROT = { completo: 'completo', parcial: 'em parte', vazio: 'em branco', futuro: 'ainda não chegou' };
  return `<div class="card gr-mapa">
    <div class="grp-h"><h3>Sua jornada</h3><span class="count">${esc(dDM(J.inicio))} a ${esc(dDM(J.fim))}</span></div>
    <div class="gr-grade">${J.dias.map((x) => `<button type="button" class="gr-bola ${x.estado}${x.data === hoje() ? ' hoje' : ''}${x.data === ui.dia ? ' sel' : ''}"
      data-act="grdia" data-d="${x.data}" ${x.estado === 'futuro' ? 'disabled' : ''} aria-label="Dia ${x.n}, ${ROT[x.estado]}">${x.estado === 'completo' ? '✓' : x.n}</button>`).join('')}</div>
    <div class="gr-leg"><span><i class="gr-bola completo mini"></i>3 gratidões</span><span><i class="gr-bola parcial mini"></i>em parte</span><span><i class="gr-bola vazio mini"></i>em branco</span></div>
  </div>`;
}

// As gratidões escritas na jornada, do dia mais recente.
function lista(J) {
  const feitos = J.dias.filter((x) => x.itens.length).reverse();
  if (!feitos.length) return '';
  const mostrar = ui.todas ? feitos : feitos.slice(0, 3);
  return `<div class="card gr-lista">
    <h3>Suas gratidões</h3>
    ${mostrar.map((x) => `<div class="gr-l-dia"><p class="gr-l-h"><b>Dia ${x.n}</b> <span class="muted">${esc(dDM(x.data))}</span></p>
      <ul>${x.itens.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`).join('')}
    ${feitos.length > 3 ? `<button class="btn link" data-act="grtodas">${ui.todas ? 'Ver menos' : `Ver todas (${feitos.length} dias)`}</button>` : ''}
  </div>`;
}

function fim(J) {
  if (J.terminou) {
    return `<div class="card gr-fim">
      <h3>🎉 Você chegou ao fim dos 21 dias!</h3>
      <p>Foram <b>${J.total}</b> gratidões em <b>${J.registrados}</b> ${J.registrados === 1 ? 'dia' : 'dias'}. Que esse olhar continue com você.</p>
      <button class="btn primary" data-act="grcomecar">Começar nova jornada</button>
    </div>`;
  }
  if (ui.recomecar) {
    return `<div class="card gr-recomecar">
      <p>Recomeçar a jornada a partir de hoje? O que você já escreveu continua guardado no Diário.</p>
      <div class="row"><button class="btn danger" data-act="grrecomecar-sim">Recomeçar</button><button class="btn" data-act="grrecomecar-nao">Cancelar</button></div>
    </div>`;
  }
  return J.inicio === hoje() ? '' : '<p class="gr-rodape"><button class="btn link" data-act="grrecomecar">Recomeçar a jornada</button></p>';
}

function cardRoot(D) {
  if (!D.root) return '';
  return `<div class="card adm ervas-pub"><label class="of-sw"><input type="checkbox" role="switch" data-act="grpub" ${D.gratidao ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível para todos</b></label>
    <p class="muted" style="margin:0;font-size:.85rem">${D.gratidao ? 'Quem vê o Diário vê também a Gratidão 21 dias (cada um, só a própria).' : 'Desligado: só o root vê esta sub-aba.'}</p></div>`;
}

export function render() {
  const D = estado.diario;
  if (D === null) { carregarDiario(); return '<div class="loading">Carregando…</div>'; }
  if (D.erro) return `<section class="panel"><div class="card"><p class="erro">${esc(D.erro)}</p><button class="btn" data-act="grrecarregar">Tentar de novo</button></div></section>`;
  if (D.privado) return quadroPrivado(estado.me?.nome);
  const J = jornadaGratidao(D.dias, hoje());
  if (!J) return `<section class="panel gr-tela">${apresentacao(null)}${cardRoot(D)}</section>`;
  // Dia aberto fora da jornada (ou depois de hoje): volta para hoje ou, com a jornada acabada, para o último dia.
  if (!J.dias.some((x) => x.data === ui.dia && x.estado !== 'futuro')) ui.dia = J.terminou ? J.fim : hoje();
  return `<section class="panel gr-tela">${progresso(J)}${diaAberto(J)}${mapa(J)}${lista(J)}${fim(J)}${cardRoot(D)}</section>`;
}

// ---------- ações ----------
function salvar(data, muda) {
  const d = copia(dadosDe(data));
  muda(d);
  return salvarDiaDiario(data, d);
}
function comecar() {
  ui.recomecar = false;
  ui.dia = hoje();
  return salvar(hoje(), (d) => { d.gratidaoInicio = true; });
}
function salvarTexto(t) {
  const data = t.dataset.d;
  const R = ui.rasc[data];
  if (!R) return;
  const antes = dadosDe(data).gratidao || [];
  const novo = [0, 1, 2].map((i) => (R[i] ?? antes[i] ?? '').trim());
  if (novo.every((v, i) => v === (antes[i] || ''))) { delete ui.rasc[data]; return; }
  const eraCompleto = antes.filter(Boolean).length >= ITENS_GRATIDAO;
  const enviado = { ...R };
  salvar(data, (d) => { d.gratidao = novo; }).then((ok) => {
    if (!ok) return;
    // Só sai do rascunho o que foi salvo e não mudou depois (o campo seguinte pode estar sendo digitado).
    for (const [i, v] of Object.entries(enviado)) if (ui.rasc[data]?.[i] === v) delete ui.rasc[data][i];
    if (!eraCompleto && novo.filter(Boolean).length >= ITENS_GRATIDAO) toast('Dia completo! 🙏');
  });
}
export function digitando(t) {
  (ui.rasc[t.dataset.d] ||= {})[t.dataset.grat] = t.value;
}

export const cliques = {
  grrecarregar() { estado.diario = null; avisar(); },
  grcomecar() { comecar(); },
  grdia(el) { ui.dia = el.dataset.d; avisar(); document.querySelector('.gr-dia')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  grhoje() { ui.dia = hoje(); avisar(); },
  grtodas() { ui.todas = !ui.todas; avisar(); },
  grrecomecar() { ui.recomecar = true; avisar(); },
  'grrecomecar-nao'() { ui.recomecar = false; avisar(); },
  'grrecomecar-sim'() { comecar(); },
};

export const mudancas = {
  // Salva depois que o foco já passou ao próximo campo: o redesenho devolve o foco a ele (antes, o Tab se perdia).
  grtexto(t) { setTimeout(() => salvarTexto(t), 0); },
  async grpub(t) {
    if (await publicarGratidao(t.checked)) toast(t.checked ? 'Gratidão 21 dias visível para todos.' : 'Gratidão 21 dias: só o root vê.');
    else t.checked = !t.checked;
  },
};
