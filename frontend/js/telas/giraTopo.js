// Cards pessoais e de informação das abas Geral e Gira.

import { estado, pode, eventosFechados, visaoAtiva, carregarOferendas, acaoOracoes, avisar, veGuiasCompras, carregarVitrine, carregarCvGeral } from '../estado.js';
import { esc, dDM, dLong, toast, hoje, pd, corDaFaixa } from '../util.js';
import { eventosDoTopo, proximosEventos, orixasDoDia, dataCurta, linkGoogleEvento, rotuloTipo, aniversariantesDoDia, mensagensAniversario } from '/shared/eventos.js';
import { moduloLigado } from '/shared/config.js';
import { textoEntrega, dataBR, ROTULO_MEDIUM, compromissosDe, qtdTxt } from '/shared/oferendas.js';
import { abertos, cabDobra, ICONE_WHATS } from './giraComum.js';
import { amacisEmDestaque, caixaAmaci } from './giraAmaci.js';

// Botões do cabeçalho de Eventos: o mesmo traço, na cor do texto.
const icone = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONE_EVENTO = icone('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18M12 13v5M9.5 15.5h5"/>');
const ICONE_FECHAR = icone('<path d="M6 6l12 12M18 6L6 18"/>');
const ICONE_CELULAR = icone('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 7v7M9 11.5l3 3 3-3M11 18.5h2"/>');

let evMod = null;
function carregarEventosMod() {
  if (evMod) return evMod;
  import('./eventos.js').then((m) => { evMod = m; avisar(); }).catch(() => {});
  return null;
}

// Aba Gira: gira dos próximos 30 dias; amaci, evento, aviso e os tipos novos, todos os futuros.
// amaci: os amacis (até 3) viram uma caixa de destaque no lugar da linha, com ✓ ✕ (corrente) ou a presença (alunos).
// gira ({ g, html }): o "Você nesta gira" entra como caixa de destaque na data da gira, no lugar do evento Gira do mesmo
// dia, e aparece sempre (mesmo fora dos três primeiros e dos 30 dias).
export function cardSemana({ ocultarAvisos = false, amaci = false, gira = null } = {}) {
  const hj = hoje();
  const eventos = ocultarAvisos ? estado.eventos.filter((e) => e.tipo !== 'aviso') : estado.eventos;
  // Orixás (DIAS_ORIXAS): só no próprio dia. Aniversariantes (dia/mês do Perfil): de ontem, hoje e amanhã; o de hoje vira um cartão de festa.
  // No mesmo dia: eventos, depois orixás, depois aniversários.
  const ordem = (e) => (e.niver ? 2 : e.orixa ? 1 : 0);
  const prox = proximosEventos(eventos, hj);
  const itemGira = gira && { data: gira.g.data, giraEu: true };
  const evs = ocultarAvisos
    ? [...new Set([...eventosDoTopo(eventos, hj), ...prox])].sort((a, b) => a.data.localeCompare(b.data))
    : [...[...new Set([...eventosDoTopo(eventos, hj), ...prox])].filter((e) => !(itemGira && e.tipo === 'gira' && e.data === itemGira.data)),
      ...(itemGira ? [itemGira] : []), ...orixasDoDia(hj), ...aniversariosPerto(hj)].sort((a, b) => a.data.localeCompare(b.data) || ordem(a) - ordem(b));
  // Cada evento: "folhinha" com o dia da semana (ou HOJE) e a data, o nome e o tipo num selo à direita.
  const semana = (d, niver) => (niver && d !== hj ? (d < hj ? 'Ontem' : 'Amanhã') : d === hj ? 'Hoje' : pd(d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').replace(/^./, (c) => c.toUpperCase()));
  const tipo = (e) => (e.niver ? ['niver', 'Aniversário'] : e.orixa ? ['orixa', 'Orixá'] : [e.tipo || 'evento', rotuloTipo(e)]);
  // Mostra os três próximos (e, se vierem depois, o próximo amaci em destaque e os aniversários de hoje); "Ver mais" (embaixo da lista) mostra todos e "Ver menos" volta.
  const destaque = amaci ? amacisEmDestaque(evs, hj) : new Set();
  const todos = !!estado.evsTodos;
  const primeiroAmaci = evs.find((e) => destaque.has(e.id));
  const lista = todos ? evs : evs.filter((e, i) => i < 3 || e === primeiroAmaci || e === itemGira || (e.niver && e.data === hj));
  const mais = (todos ? evs.length > 3 : evs.length > lista.length) ? `<button class="btn small evs-mais" data-act="evsmais" aria-expanded="${todos}">${todos ? 'Ver menos' : `Ver mais ${evs.length - lista.length}`} <span class="seta" aria-hidden="true">${todos ? '▴' : '▾'}</span></button>` : '';
  // Root: WhatsApp com a imagem dos aniversariantes de hoje (só aparece quando há algum).
  const niver = !ocultarAvisos && pode('usuarios:gerenciar') && aniversariantesDoDia(estado.pessoas, hj).length
    ? `<button class="btn small evs-bt" data-act="niverabrir" title="Mandar os aniversariantes de hoje no WhatsApp"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> Parabéns</button>` : '';
  // Root: ＋ Evento abre aqui mesmo o cadastro (os mesmos blocos que ficavam no Admin root): cadastrar, eventos
  // cadastrados e tipos de evento. O servidor só aceita o root.
  const cadastra = !ocultarAvisos && pode('usuarios:gerenciar') && !estado.verComo;
  const cadAberto = cadastra && !!estado.evCadastro;
  const btCad = cadastra ? `<button class="btn small evs-bt${cadAberto ? ' ativo' : ''}" data-act="evcadastro" aria-expanded="${cadAberto}">${cadAberto ? `${ICONE_FECHAR} Fechar` : `${ICONE_EVENTO} Evento`}</button>` : '';
  // Agenda abre, no fim do card, o link para assinar os eventos no calendário do celular.
  const btCal = `<button class="btn small evs-bt${estado.evsCal ? ' ativo' : ''}" data-act="evscal" aria-expanded="${!!estado.evsCal}" title="Pôr os eventos no calendário do celular" aria-label="Agenda: pôr os eventos no calendário do celular">${ICONE_CELULAR} Agenda</button>`;
  // Root: os botões ficam numa linha só deles, todos do mesmo tamanho; quem só tem o Agenda vê no próprio cabeçalho.
  const linhaBts = !!(niver || btCad);
  return `<div class="card ev-semana"><div class="grp-h"><h2 class="evs-tit"><span aria-hidden="true">📅</span> Eventos</h2><span class="or-cab-d">${linhaBts ? '' : btCal}${evs.length ? `<span class="evs-qtd">${evs.length}</span>` : ''}</span></div>
    ${linhaBts ? `<div class="evs-bts">${niver}${btCad}${btCal}</div>` : ''}
    ${cadAberto ? `<div class="evs-cadastro ev-grupo" data-tela="eventos">${evMod ? evMod.blocosEventos(true) + evMod.blocoTipos() : (carregarEventosMod(), '<p class="muted">Carregando…</p>')}</div>` : ''}
    ${lista.length ? `<div class="evs-lista">${lista.map((e) => { if (e === itemGira) return gira.html; if (destaque.has(e.id)) return caixaAmaci(e, hj); if (e.niver && e.data === hj) return festaNiver(e); const [k, rot] = tipo(e); return `<div class="evs-l${e.data === hj ? ' hoje' : ''}${e.niver ? ' evs-l-niver' : ''}">
        <span class="evs-data"><span class="evs-sem">${semana(e.data, e.niver)}</span><b>${dataCurta(e.data)}</b></span>
        <span class="evs-nome">${e.niver ? '<span class="evs-niver" aria-hidden="true">🎈🎂</span> ' : ''}${esc(e.nome)}${verConvite(e)}</span>
        <span class="evs-tipo ${k}">${rot}</span></div>`; }).join('')}</div>`
      : '<p class="muted" style="margin:0;font-size:.88rem">Nenhum evento cadastrado.</p>'}
    ${mais}${estado.verComo ? '' : calendarioCelular(eventos.filter((e) => e.data >= hj).sort((a, b) => a.data.localeCompare(b.data)))}</div>`;
}

// Evento com convite na sub-aba Eventos na mesma data (ex.: a confraternização): "Ver mais ›" abre o convite lá
// (o mesmo + infos do bloco do convite). Usa os convites já lidos para a Geral; sem eles, não aparece.
function verConvite(e) {
  if (e.niver || e.orixa) return '';
  const cs = (estado.cvGeral?.eventos || []).filter((c) => c.data === e.data);
  const c = cs.find((x) => x.nome.trim().toLowerCase() === String(e.nome).trim().toLowerCase()) || cs[0];
  return c ? `<button type="button" class="btn link small evs-conv" data-act="cvgmais" data-id="${esc(c.id)}">Ver mais ›</button>` : '';
}

// No fim do card (aberto pelo botão Agenda, com ou sem o Ver mais): os eventos no calendário do celular. Android: baixa o arquivo
// com todos (&baixar=1) ou, se ele não abrir na agenda, um toque por evento (linkGoogleEvento); iPhone: assina o link (o link é de quem está logado: alunos veem os da turma).
export const linkEventosCal = (L, proto = location.protocol) => `${proto}//${location.host}/api/giras?lista=eventos-ics&p=${L.p}&chave=${L.chave}`;
function calendarioCelular(futuros) {
  if (!estado.evsCal) return '';
  const L = estado.evsLink;
  const corpo = !L ? '<p class="muted evs-cal-dica">Gerando o link…</p>' : `
    <a class="btn small" href="${linkEventosCal(L, 'webcal:')}">iPhone (app Calendário)</a>
    <button class="btn small" data-act="evscalcopiar">Copiar o link</button>
    <p class="muted evs-cal-dica">No iPhone, os eventos aparecem no Calendário e se atualizam sozinhos; lá é só para ver. Se o botão não abrir o Calendário: copie o link e vá em Ajustes → Apps → Calendário → Contas → Adicionar Conta → Outra → Adicionar Calendário Assinado.</p>
    ${futuros.length ? `<b class="evs-cal-tit">Android (Samsung e outros)</b>
    <a class="btn small" href="${linkEventosCal(L)}&baixar=1" download="eventos.ics">Adicionar todos de uma vez</a>
    <p class="muted evs-cal-dica">Baixa um arquivo: abra-o, escolha o Calendário e confirme. Faça uma vez só, para não repetir os eventos; se uma data mudar aqui, corrija lá também.</p>
    <p class="muted evs-cal-dica">Não abriu na agenda? Adicione um por um: toque no evento e depois em Salvar no Google Agenda.</p>
    <div class="evs-cal-lista">${futuros.map((e) => `<a class="btn small" href="${esc(linkGoogleEvento(e))}" target="_blank" rel="noopener"><b>${dataCurta(e.data)}</b> ${esc(e.nome)}</a>`).join('')}</div>` : ''}`;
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
    <h2 class="evs-tit"><span aria-hidden="true">❤️</span> Orações</h2><span class="count"><span class="evs-qtd">${L.length}</span> <span class="seta" aria-hidden="true">${expandido ? '▾' : '▸'}</span></span></button>${wa}</div>`;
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
      // A vela fica embaixo da mensagem (à esquerda); o Excluir, na mesma linha, do outro lado.
      return `<div class="evs-l or-l${borda}"><span class="evs-nome or-txt">${esc(o.texto)}</span>
        <span class="or-acoes">${vela}${bt}</span></div>`;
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

// Aniversário de hoje no card 📅 Eventos: cartão de festa, com a mesma mensagem do cartão da aba Gira e da imagem.
const festaNiver = (e) => `<div class="evs-festa"><span class="evs-festa-bolo" aria-hidden="true">🎂</span>
    <div class="evs-festa-c"><span class="evs-festa-rot">Hoje é aniversário de</span><b>${esc(e.nome)}</b><p>${esc(e.msg)}</p></div><span class="evs-festa-balao" aria-hidden="true">🎈</span></div>`;

// Aniversários de ontem, hoje e amanhã, cada um na própria data.
function aniversariosPerto(hj) {
  const d = pd(hj);
  const dias = [-1, 0, 1].map((k) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  });
  return dias.flatMap((data) => {
    const L = aniversariantesDoDia(estado.pessoas, data), msgs = data === hj ? mensagensAniversario(L.length, data) : [];
    return L.map((p, i) => ({ data, nome: p.nome, niver: true, msg: msgs[i] }));
  });
}

// Aula de curimba (só para quem está nos alunos da aba Curimba): presença e faltas nas aulas até hoje.
// Mesmo padrão de "Seus compromissos" (faixa à esquerda, aqui na cor da % de presença); fica logo acima de "Sua presença".
// A % conta só as aulas marcadas, como na aba Curimba.
export function cardAulaCurimba() {
  if (!moduloLigado('curimba')) return '';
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
    carregarOferendas({ naGeral: true });
    return '';
  }
  const eu = estado.oferendas.eu || {};
  if (!eu.chave) return '';
  const grupos = compromissosDe(estado.oferendas.oferendas, eu.chave, hoje());
  if (!grupos.length) return '';
  const etq = (k) => `<span class="st-med ${k}">${ROTULO_MEDIUM[k] || k}</span>`;
  // Começa recolhido, com o mesmo resumo da aba Eventos: quantos são, o que falta pagar e o próximo.
  const devendo = grupos.filter(({ linha }) => linha?.pagamento === 'nao_pago').length;
  const prox = grupos.reduce((a, b) => (b.of.data < a.of.data ? b : a)).of;
  const cab = cabDobra('comp', '<span aria-hidden="true">🙋</span> Seus compromissos', `${devendo ? `<span class="st-med nao_pago">${devendo} não ${devendo === 1 ? 'pago' : 'pagos'}</span> ` : ''}${grupos.length}`);
  if (!abertos.has('comp')) {
    return `<div class="card comp-of">${cab}<p class="comp-of-prox"><span class="muted">Próximo:</span> <b>${esc(prox.titulo)}</b> <span class="muted">· ${dataBR(prox.data)}</span></p></div>`;
  }
  return `<div class="card comp-of">${cab}
    ${grupos.map(({ of, itens, linha }) => `<div class="comp-of-g"><div><b>${esc(of.titulo)}</b> <span class="muted">· ${dataBR(of.data)}</span></div>
      ${linha ? `<div class="comp-of-med"><span><span class="muted">Pagamento:</span> ${etq(linha.pagamento)}</span><span><span class="muted">Entrega:</span> ${etq(linha.entrega)}</span></div>` : ''}
      ${itens.length ? `<ul>${itens.map(({ i, q, todos }) => `<li>${esc(i.nome)} <b>${qtdTxt(q, i.unidade)}</b> <span class="muted">· ${todos ? 'com todos da lista · ' : ''}entrega ${textoEntrega(i)}</span></li>`).join('')}</ul>` : ''}</div>`).join('')}
    <button class="btn link small" data-act="goto" data-tab="oferendas">Ver oferendas ›</button></div>`;
}

// Eventos da sub-aba Eventos marcados "Mostrar na aba Geral" (ex.: a confraternização), de hoje em diante: um bloco
// com ícone, data, nome, a descrição do evento, Vou / Não vou (só quem é da corrente responde) e + infos, que abre o
// evento na aba Eventos. Quem não vê a sub-aba Eventos não vê o bloco.
// Quem já confirmou (Vou) não vê mais o bloco aqui (o evento continua na sub-aba Eventos).
export function cardEventosGeral() {
  if (eventosFechados()) return '';
  const C = estado.cvGeral;
  if (C == null) { carregarCvGeral(); return ''; }
  const hj = hoje();
  return (C.eventos || []).filter((e) => e.geral && e.data >= hj).map((e) => {
    const minha = C.eu && e.pessoas.find((p) => p.chave === C.eu.chave);
    const r = minha?.resposta === 'desisti' ? 'nao' : minha?.resposta || '';
    if (r === 'vou') return '';
    const quando = e.data === hj ? 'Hoje' : dLong(e.data).replace(/^./, (c) => c.toUpperCase());
    const bt = (k, rot) => `<button type="button" class="btn cvg-bt ${k}${r === k ? ' sel' : ''}" data-act="cvgresp" data-id="${e.id}" data-v="${k}" aria-pressed="${r === k}">${rot}</button>`;
    const status = r === 'nao' ? '<p class="cvg-st nao">Você avisou que não vai.</p>' : '';
    return `<div class="card cvg"><div class="cvg-top"><span class="cvg-ico" aria-hidden="true">🎉</span>
        <div class="cvg-tit"><p class="cvg-data">${esc(quando)}</p><h2 class="cvg-nome">${esc(e.nome)}</h2></div></div>
      ${e.descricao ? `<p class="cvg-desc">${esc(e.descricao)}</p>` : ''}
      ${C.eu ? `<div class="cvg-bts">${bt('vou', '🙌 Vou')}${bt('nao', 'Não vou')}</div>${status}` : ''}
      <button type="button" class="btn link cvg-mais" data-act="cvgmais" data-id="${e.id}">+ infos</button></div>`;
  }).join('');
}

// Vitrine (aba Geral): os itens da aba Compras marcados "Na aba Geral", visíveis, com estoque e com o pedido do grupo
// aberto. Primeira coisa da aba, sem card nem título: um bloquinho por item, com a miniatura da foto (sem foto, um ícone
// pelo nome do grupo), o grupo em letra pequena, a descrição cadastrada e o botão; Comprar leva à confirmação na aba Compras.
// Quem não tem a aba Compras (ou ainda não criou a senha) não vê.
const fotoVitrine = (i) => (i.fotoV ? `/api/oferendas?lista=guiaFoto&id=${encodeURIComponent(i.id)}&v=${encodeURIComponent(i.fotoV)}` : '');
const ICONES_VITRINE = [[/doa/i, '💛'], [/guia|colar|conta/i, '📿'], [/roupa|camis|saia|cal[cç]a|vest/i, '👕'], [/vela|defuma|incenso/i, '🕯️'], [/erva|banho/i, '🌿'], [/livro|apostila/i, '📖']];
const iconeVitrine = (i, grupo) => (i.doacao ? '💛' : ICONES_VITRINE.find(([re]) => re.test(grupo))?.[1] || '🛍️');
export function cardVitrine() {
  const me = estado.me || {};
  if (!veGuiasCompras() || ((me.corrente || me.grupo === 'alunos') && !me.temSenha && visaoAtiva() !== 'root')) return '';
  if (estado.guias === null) { carregarVitrine(); return ''; }
  const itens = (estado.guias.grupos || []).filter((g) => g.visivel && g.aberto)
    // A doação tem bloco próprio, para todos (cardDoacaoVitrine, em giraFilaGeral.js).
    .flatMap((g) => g.itens.filter((i) => i.visivel && i.geral && !i.doacao && i.quantidade > 0).map((i) => ({ i, grupo: g.descricao })));
  if (!itens.length) return '';
  return `<ul class="vt-lista" aria-label="Itens à venda">${itens.map(({ i, grupo }) => {
    const src = fotoVitrine(i);
    return `<li class="vt-l"><span class="vt-foto${src ? '' : ' vt-sem'}">${src ? `<img src="${src}" alt="" loading="lazy" decoding="async">` : `<span aria-hidden="true">${iconeVitrine(i, grupo)}</span>`}</span>
      <span class="vt-txt"><small class="vt-grupo">${esc(grupo)}</small><span class="vt-nome">${esc(i.descricao)}</span></span>
      <button class="btn primary small vt-bt" data-act="vitrinecomprar" data-id="${i.id}">${i.doacao ? 'Doar' : 'Comprar'}</button></li>`;
  }).join('')}</ul>`;
}
