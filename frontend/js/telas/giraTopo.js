// Cards pessoais e de informação das abas Geral e Gira.

import { estado, pode, visaoAtiva, carregarOferendas, acaoOracoes, avisar, veGuiasCompras, carregarVitrine } from '../estado.js';
import { centavos, reais } from '/shared/ervas.js';
import { esc, dDM, toast, hoje, pd } from '../util.js';
import { eventosDoTopo, proximosEventos, orixasDoDia, dataCurta, rotuloTipo, aniversariantesDoDia } from '/shared/eventos.js';
import { corDaFaixa } from './curimba.js';
import { textoEntrega, dataBR, ROTULO_MEDIUM, compromissosDe, qtdTxt } from '/shared/oferendas.js';
import { abertos, cabDobra, ICONE_WHATS } from './giraComum.js';
import { blocosEventos, blocoTipos } from './eventos.js';
import { amacisEmDestaque, caixaAmaci } from './giraAmaci.js';

// Aba Gira: gira dos próximos 30 dias; amaci, evento, aviso e os tipos novos, todos os futuros.
// amaci: os amacis (até 3) viram uma caixa de destaque no lugar da linha, com ✓ ✕ (corrente) ou a presença (alunos).
export function cardSemana({ ocultarAvisos = false, amaci = false } = {}) {
  const hj = hoje();
  const eventos = ocultarAvisos ? estado.eventos.filter((e) => e.tipo !== 'aviso') : estado.eventos;
  // Orixás (DIAS_ORIXAS): só no próprio dia. Aniversariantes (dia/mês do Perfil, com 🎈🎂 antes do nome): de ontem, hoje e amanhã.
  // No mesmo dia: eventos, depois orixás, depois aniversários.
  const ordem = (e) => (e.niver ? 2 : e.orixa ? 1 : 0);
  const prox = proximosEventos(eventos, hj);
  const evs = ocultarAvisos
    ? [...new Set([...eventosDoTopo(eventos, hj), ...prox])].sort((a, b) => a.data.localeCompare(b.data))
    : [...new Set([...eventosDoTopo(eventos, hj), ...prox]), ...orixasDoDia(hj), ...aniversariosPerto(hj)].sort((a, b) => a.data.localeCompare(b.data) || ordem(a) - ordem(b));
  // Cada evento: "folhinha" com o dia da semana (ou HOJE) e a data, o nome e o tipo num selo à direita.
  const semana = (d) => (d === hj ? 'Hoje' : pd(d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').replace(/^./, (c) => c.toUpperCase()));
  const tipo = (e) => (e.niver ? ['niver', 'Aniversário'] : e.orixa ? ['orixa', 'Orixá'] : [e.tipo || 'evento', rotuloTipo(e)]);
  // Mostra os três próximos (e o próximo amaci em destaque, se vier depois); "Ver mais" mostra todos e "Ver menos" volta.
  const destaque = amaci ? amacisEmDestaque(evs, hj) : new Set();
  const todos = !!estado.evsTodos;
  const primeiroAmaci = evs.find((e) => destaque.has(e.id));
  const lista = todos ? evs : evs.filter((e, i) => i < 3 || e === primeiroAmaci);
  const mais = (todos ? evs.length > 3 : evs.length > lista.length) ? `<button class="btn link small evs-mais" data-act="evsmais" aria-expanded="${todos}">${todos ? 'Ver menos' : 'Ver mais'}</button>` : '';
  // Root: WhatsApp com a imagem dos aniversariantes de hoje (só aparece quando há algum).
  const niver = !ocultarAvisos && pode('usuarios:gerenciar') && aniversariantesDoDia(estado.pessoas, hj).length
    ? `<button class="btn small or-wa" data-act="niverabrir" title="Mandar os aniversariantes de hoje no WhatsApp"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> Parabéns</button>` : '';
  // Root: ＋ Evento abre aqui mesmo o cadastro (os mesmos blocos que ficavam no Admin root): cadastrar, eventos
  // cadastrados e tipos de evento. O servidor só aceita o root.
  const cadastra = !ocultarAvisos && pode('usuarios:gerenciar') && !estado.verComo;
  const cadAberto = cadastra && !!estado.evCadastro;
  const btCad = cadastra ? `<button class="btn small evs-cad" data-act="evcadastro" aria-expanded="${cadAberto}">${cadAberto ? 'Fechar' : '＋ Evento'}</button>` : '';
  return `<div class="card ev-semana"><div class="grp-h"><h2 class="evs-tit"><span aria-hidden="true">📅</span> Eventos</h2><span class="or-cab-d">${niver}${mais}${btCad}${evs.length ? `<span class="evs-qtd">${evs.length}</span>` : ''}</span></div>
    ${cadAberto ? `<div class="evs-cadastro ev-grupo" data-tela="eventos">${blocosEventos(true)}${blocoTipos()}</div>` : ''}
    ${lista.length ? `<div class="evs-lista">${lista.map((e) => { if (destaque.has(e.id)) return caixaAmaci(e, hj); const [k, rot] = tipo(e); return `<div class="evs-l${e.data === hj ? ' hoje' : ''}">
        <span class="evs-data"><span class="evs-sem">${semana(e.data)}</span><b>${dataCurta(e.data)}</b></span>
        <span class="evs-nome">${e.niver ? '<span class="evs-niver" aria-hidden="true">🎈🎂</span> ' : ''}${esc(e.nome)}</span>
        <span class="evs-tipo ${k}">${rot}</span></div>`; }).join('')}</div>`
      : '<p class="muted" style="margin:0;font-size:.88rem">Nenhum evento cadastrado.</p>'}
    ${estado.verComo ? '' : calendarioCelular()}</div>`;
}

// No fim do card (com ou sem o Ver mais): assinar os eventos no calendário do celular (o link é de quem está logado: alunos veem os da turma).
export const linkEventosCal = (L, proto = location.protocol) => `${proto}//${location.host}/api/giras?lista=eventos-ics&p=${L.p}&chave=${L.chave}`;
function calendarioCelular() {
  if (!estado.evsCal) return '<button class="btn small evs-cal" data-act="evscal" aria-expanded="false">📲 Pôr os eventos no calendário do celular</button>';
  const L = estado.evsLink;
  const corpo = !L ? '<p class="muted evs-cal-dica">Gerando o link…</p>' : `
    <a class="btn small" href="${linkEventosCal(L, 'webcal:')}">iPhone (app Calendário)</a>
    <a class="btn small" href="https://calendar.google.com/calendar/render?cid=${encodeURIComponent(linkEventosCal(L, 'webcal:'))}" target="_blank" rel="noopener">Android (Google Agenda)</a>
    <button class="btn small" data-act="evscalcopiar">Copiar o link</button>
    <p class="muted evs-cal-dica">Os eventos aparecem no calendário do celular e se atualizam sozinhos; lá é só para ver. O iPhone busca de tempos em tempos; o Google Agenda pode levar algumas horas. Se o botão do iPhone não abrir o Calendário: copie o link e vá em Ajustes → Apps → Calendário → Contas → Adicionar Conta → Outra → Adicionar Calendário Assinado.</p>`;
  return `<div class="evs-cal-box"><button class="btn link small evs-cal" data-act="evscal" aria-expanded="true">Fechar o calendário do celular</button>${corpo}</div>`;
}

// Orações (logo abaixo dos Eventos): qualquer pessoa logada pede; cada uma vale 7 dias e depois some.
// Quem pediu (ou o admin dos eventos) exclui, com confirmação.
// aluno: o acesso dos alunos (e a visão Alunos do root) só pede e só vê os próprios pedidos, sem vela nem excluir.
// Borda: azul no pedido que veio de aluno, roxa no da corrente.
export function cardOracoes({ aluno = false } = {}) {
  const L = (estado.oracoes || []).filter((o) => !aluno || o.meu);
  const aberto = !!estado.oraNova;
  const expandido = abertos.has('oracoes');
  // Admin da aba Gira: WhatsApp com a imagem dos pedidos (abre uma janela com a prévia).
  const wa = !aluno && L.length && pode('giras:editar') ? `<button class="btn small or-wa" data-act="oraabrir" title="Mandar os pedidos de oração no WhatsApp"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> WhatsApp</button>` : '';
  let h = `<div class="card ev-semana or-card"><div class="or-cab"><button class="grp-h dobra or-dobra" data-act="dobrarcard" data-k="oracoes" aria-expanded="${expandido}">
    <h2 class="evs-tit"><span aria-hidden="true">❤️</span> Orações</h2><span class="count">${L.length} <span class="seta" aria-hidden="true">${expandido ? '▾' : '▸'}</span></span></button>${wa}</div>`;
  if (expandido && L.length) {
    h += `<div class="evs-lista or-lista">${L.map((o) => {
      const conf = estado.confirm === 'or:' + o.id;
      const borda = o.deAluno ? ' or-aluno' : ' or-corrente';
      if (aluno) return `<div class="evs-l or-l${borda}"><span class="evs-nome or-txt">${esc(o.texto)}</span></div>`;
      const bt = !o.apagar ? '' : conf
        ? `<button class="btn danger or-bt" data-act="oraexcluir" data-id="${o.id}">Confirmar</button>`
        : `<button class="btn or-bt" data-act="askdel" data-k="or:${o.id}">Excluir</button>`;
      const n = o.reacoes || 0;
      const vela = `<button class="btn or-bt or-vela${o.reagi ? ' on' : ''}" data-act="orareagir" data-id="${o.id}" aria-pressed="${!!o.reagi}"
          title="${o.reagi ? 'Apagar minha vela' : 'Acender uma vela por este pedido'}"><span aria-hidden="true">🕯️</span> ${n}</button>`;
      return `<div class="evs-l or-l${borda}"><span class="evs-nome or-txt">${esc(o.texto)}</span>
        <span class="or-dir">${vela}${bt}</span></div>`;
    }).join('')}</div>`;
  } else if (expandido) h += `<p class="muted" style="margin:0;font-size:.88rem">${aluno ? 'Você não tem pedido de oração na lista.' : 'Nenhum pedido de oração no momento.'}</p>`;
  if (expandido) h += aberto
    ? `<form id="f-oracao" class="or-form" autocomplete="off"><textarea id="or-texto" rows="3" maxlength="200" placeholder="Por quem ou pelo que rezar (até 3 linhas)">${esc(estado.oraTexto || '')}</textarea>
        <span class="row"><button class="btn primary" type="submit">Pedir oração</button><button class="btn" type="button" data-act="oranova">Cancelar</button></span>
        <p class="muted" style="margin:0;font-size:.8rem">Fica até 4 dias na lista; toda sexta-feira a lista recomeça.</p></form>`
    : '<button class="btn small or-nova" data-act="oranova">＋ Pedir oração</button>';
  return h + '</div>';
}

export async function enviarOracao(form) {
  const texto = form.querySelector('textarea').value.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!texto.length) { toast('Escreva a oração.'); return; }
  if (texto.length > 3) { toast('A oração pode ter até 3 linhas.'); return; }
  if (await acaoOracoes('oracao', { texto: texto.join('\n') })) { estado.oraNova = false; estado.oraTexto = ''; toast('Pedido de oração publicado.'); avisar(); }
}

// Aniversários de ontem, hoje e amanhã, cada um na própria data.
function aniversariosPerto(hj) {
  const d = pd(hj);
  const dias = [-1, 0, 1].map((k) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  });
  return dias.flatMap((data) => estado.pessoas.filter((p) => p.aniversario === data.slice(5)).map((p) => ({ data, nome: p.nome, niver: true })))
    .sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// Aula de curimba (só para quem está nos alunos da aba Curimba): presença e faltas nas aulas até hoje.
// Mesmo padrão de "Seus compromissos" (faixa à esquerda, aqui na cor da % de presença); fica logo acima de "Sua presença".
// A % conta só as aulas marcadas, como na aba Curimba.
export function cardAulaCurimba() {
  if (!estado.minhaCurimba) {
    if (estado.me?.papel === 'root' && estado.visaoRoot === 'curimba') {
      return '<div class="card comp-of cur-gira"><h2>🥁 Aula de curimba</h2><p class="muted" style="margin:0;font-size:.92rem">A presença individual aparece ao entrar com o acesso de um aluno.</p></div>';
    }
    return '';
  }
  const hj = hoje();
  const aulas = estado.minhaCurimba.aulas.filter((a) => a.data <= hj && a.status).reverse();
  // Sempre começa recolhido (só o título, com a % ao lado); tocar no título expande e recolhe.
  const ab = abertos.has('aula');
  const pres = aulas.filter((a) => a.status === 'p').length;
  const pct = aulas.length ? Math.round((pres / aulas.length) * 100) : 0;
  const cor = aulas.length ? corDaFaixa(pct) : '';
  const tit = cabDobra('aula', '<span aria-hidden="true">🥁</span> Aula de curimba', aulas.length ? `<b class="cur-gira-pct">${pct}%</b>` : '');
  if (!ab) return `<div class="card comp-of cur-gira ${cor}">${tit}</div>`;
  if (!aulas.length) return `<div class="card comp-of cur-gira">${tit}<p class="muted" style="margin:0;font-size:.92rem">Nenhuma aula marcada ainda.</p></div>`;
  return `<div class="card comp-of cur-gira ${cor}">${tit}
    <div class="comp-of-g"><div><b class="cur-gira-pct">${pct}%</b> de presença <span class="muted">· ${pres} de ${aulas.length} aula${aulas.length > 1 ? 's' : ''}</span></div>
      <div class="mp-barra ${cor}"><span style="width:${pct}%"></span></div>
      <div class="mp-lista">${aulas.map((a) => `<div class="mp-l"><span class="mp-dia">${dDM(a.data)}</span><span class="mp-gira">${esc(a.nome) || 'Aula'}</span><span class="mp-st ${a.status}">${a.status === 'p' ? 'Presente' : 'Falta'}</span></div>`).join('')}</div></div></div>`;
}

// Na aba Gira: os itens das oferendas que a pessoa se comprometeu a doar e ainda não foram entregues,
// e, na oferenda com uma linha por pessoa, o pagamento ou a entrega que faltam. Só aparece quando há algum.
export function cardCompromissos() {
  if (!pode('oferendas:doar') && !pode('oferendas:ver')) return '';
  if (estado.oferendas === null) {
    carregarOferendas();
    return '';
  }
  const eu = estado.oferendas.eu || {};
  if (!eu.chave) return '';
  const grupos = compromissosDe(estado.oferendas.oferendas, eu.chave, hoje());
  if (!grupos.length) return '';
  const etq = (k) => `<span class="st-med ${k}">${ROTULO_MEDIUM[k] || k}</span>`;
  return `<div class="card comp-of"><div class="grp-h"><h2><span aria-hidden="true">⚠️</span> Seus compromissos</h2></div>
    ${grupos.map(({ of, itens, linha }) => `<div class="comp-of-g"><div><b>${esc(of.titulo)}</b> <span class="muted">· ${dataBR(of.data)}</span></div>
      ${linha ? `<div class="comp-of-med"><span><span class="muted">Pagamento:</span> ${etq(linha.pagamento)}</span><span><span class="muted">Entrega:</span> ${etq(linha.entrega)}</span></div>` : ''}
      ${itens.length ? `<ul>${itens.map(({ i, q, todos }) => `<li>${esc(i.nome)} <b>${qtdTxt(q, i.unidade)}</b> <span class="muted">· ${todos ? 'com todos da lista · ' : ''}entrega ${textoEntrega(i)}</span></li>`).join('')}</ul>` : ''}</div>`).join('')}
    <button class="btn link small" data-act="goto" data-tab="oferendas">Ver oferendas ›</button></div>`;
}

// Vitrine (aba Geral): os itens da aba Compras marcados "Na aba Geral", visíveis, com estoque e com o pedido do grupo
// aberto. Um cartão grande por item, de lado (o próximo aparece na borda); Comprar leva à confirmação na aba Compras.
// Quem não tem a aba Compras (ou ainda não criou a senha) não vê o card.
const fotoVitrine = (i) => (i.fotoV ? `/api/oferendas?lista=guiaFoto&id=${encodeURIComponent(i.id)}&v=${encodeURIComponent(i.fotoV)}` : '');
export function cardVitrine() {
  const me = estado.me || {};
  if (estado.verComo || !veGuiasCompras() || ((me.corrente || me.grupo === 'alunos') && !me.temSenha && visaoAtiva() !== 'root')) return '';
  if (estado.guias === null) { carregarVitrine(); return ''; }
  const itens = (estado.guias.grupos || []).filter((g) => g.visivel && g.aberto)
    .flatMap((g) => g.itens.filter((i) => i.visivel && i.geral && (i.doacao || i.quantidade > 0)));
  if (!itens.length) return '';
  const R = (v) => reais(centavos(v));
  const cartao = (i) => {
    const src = fotoVitrine(i);
    const preco = i.doacao ? (Number(i.valor) > 0 ? `${R(i.valor)} <small>sugerido</small>` : 'Você escolhe o valor') : R(i.valor);
    const resta = i.doacao ? 'Doação' : i.quantidade <= 5 ? `Últimas ${i.quantidade === 1 ? 'unidade' : i.quantidade + ' unidades'}` : `${i.quantidade} disponíveis`;
    return `<article class="vt-card"><div class="vt-foto">${src ? `<img src="${src}" alt="" loading="lazy" decoding="async">` : '<span aria-hidden="true">📿</span>'}
        ${i.cpj ? '<span class="vt-selo">Exclusivo CPJ</span>' : ''}</div>
      <div class="vt-info"><h3 class="vt-nome">${esc(i.descricao)}</h3><p class="vt-preco">${preco}</p><p class="vt-resta${!i.doacao && i.quantidade <= 5 ? ' pouco' : ''}">${resta}</p></div>
      <button class="btn primary vt-bt" data-act="vitrinecomprar" data-id="${i.id}">${i.doacao ? 'Doar' : 'Comprar'}</button></article>`;
  };
  return `<div class="card vt"><div class="grp-h"><h2 class="evs-tit"><span aria-hidden="true">🛍️</span> Na lojinha da Casa</h2><span class="evs-qtd">${itens.length}</span></div>
    <div class="vt-car${itens.length === 1 ? ' vt-car-1' : ''}">${itens.map(cartao).join('')}</div></div>`;
}
