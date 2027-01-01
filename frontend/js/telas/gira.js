// Aba Geral: os cards do dia (eventos, orações, fila, vitrine, conduta…). A sub-aba Gira fica em giraAgenda.js.

import { veGuias, veReformas, estado, prefs, salvarPrefs, visaoAtiva, nome, declararAusencia, acaoOracoes, escolherEntidade, avisar } from '../estado.js';
import { esc, toast, hoje, ajustarRolagem } from '../util.js';
import { config, daCasa } from '/shared/config.js';
import { abertos } from './giraComum.js';
import { blocoEu } from './giraEu.js';
import { cardSemana, cardOracoes, cardAulaCurimba, cardCompromissos, cardVitrine, cardEventosGeral, linkEventosCal } from './giraTopo.js';
import { api } from '../api.js';
import { cardConduta, cliquesConduta, mudancasConduta } from './giraConduta.js';
import { cardFilaGeral, cardFilaCorrente, cardDoacaoVitrine, cliquesFilaGeral } from './giraFilaGeral.js';
import { cardFestaGeral } from './festaGeral.js';
import { cardAtrasos, cardAVencer, cliquesAtrasos } from './giraAtrasos.js';
import { cardGaleria, cliquesGaleria, mudancasGaleria } from './giraGaleria.js';
import { cliquesAmaci } from './giraAmaci.js';
export { digitarGaleria } from './giraGaleria.js';
export { enviarOracao } from './giraTopo.js';
export { enviarConduta, digitarConduta } from './giraConduta.js';

// A gira da aba Geral: a de hoje ou a próxima, ainda não encerrada (gira nova cadastrada ou em andamento).
function giraDaGeral() {
  const d = Object.keys(estado.giras).filter((x) => x >= hoje() && !estado.giras[x].encerrada).sort()[0];
  return d ? estado.giras[d] : null;
}

export function render() {
  // Quem não é da corrente (alunos, consulentes, grupo Oferenda) não tem a aba Gira: a fila de senhas aparece aqui no dia.
  if (visaoAtiva() === 'alunos' && estado.me?.aguardando) return `<section class="panel geral">${cardDoacaoVitrine()}${cardFilaGeral()}${cardAguardando()}${cardSemana()}${cardOracoes({ aluno: true })}</section>`;
  // Grupo Oferenda: os compromissos que o admin atribuiu (cardCompromissos só aparece com oferendas:doar ou :ver).
  if (visaoAtiva() === 'alunos') return `<section class="panel geral">${cardVitrine()}${cardDoacaoVitrine()}${cardFestaGeral()}${cardEventosGeral()}${cardFilaGeral()}${cardAtrasos()}${cardAVencer()}${cardCompromissos()}${cardSemana({ amaci: true })}${cardGaleria()}${cardOracoes({ aluno: true })}${cardAulaCurimba()}</section>`;
  // O bloco da gira (Você nesta gira) mostra sempre a gira de hoje ou a próxima, ainda não encerrada, sem depender da
  // data escolhida no calendário da aba Gira. As ações do bloco (presença, ausência, entidade) gravam na data em uso,
  // então ela passa a ser a desta gira (a aba Gira volta para hoje ao abrir).
  const g = giraDaGeral();
  if (g && prefs.data !== g.data) prefs.data = g.data;
  const eu = g && estado.me?.pessoaId ? blocoEu(g) : '';
  // A gira (Você nesta gira) fica dentro do card 📅 Eventos, na data dela.
  return `<section class="panel geral">${cardVitrine()}${cardDoacaoVitrine()}${cardFestaGeral()}${cardEventosGeral()}${cardAtrasos()}${cardAVencer()}${cardFilaCorrente()}${cardCompromissos()}${cardSemana({ amaci: true, gira: eu ? { g, html: eu } : null })}${cardGaleria()}${cardOracoes()}${cardAulaCurimba()}${cardConduta()}</section>`;
}

// Cadastro novo pelo login (aluno sem turma): boas-vindas enquanto a administração libera o acesso.
function cardAguardando() {
  const nome = String(estado.me?.nome || '').split(/\s+/)[0];
  const abas = [veGuias() && '<b>Compras</b>', veReformas() && '<b>Reformas</b>'].filter(Boolean);
  return `<div class="card aguardando"><div class="aguardando-h"><span aria-hidden="true">🌿</span><h2>Que bom ter você aqui${nome ? `, ${esc(nome)}` : ''}!</h2></div>
    <p>Seu cadastro foi recebido com carinho. Agora é só aguardar: a administração ${esc(daCasa())} vai liberar o seu acesso em breve.</p>
    <p class="muted">Enquanto isso, você já pode ver os próximos eventos${abas.length ? `, conhecer ${abas.length > 1 ? 'as abas' : 'a aba'} ${abas.join(' e ')}` : ''} e pedir uma oração. Axé! 🙏</p></div>`;
}

// ---------- ações ----------
export const cliques = {
  ...cliquesConduta,
  ...cliquesFilaGeral,
  ...cliquesAtrasos,
  ...cliquesGaleria,
  ...cliquesAmaci,
  dobrarcard(el) { const k = el.dataset.k; if (abertos.has(k)) abertos.delete(k); else abertos.add(k); avisar(); },
  oranova() { estado.oraNova = !estado.oraNova; avisar(); if (estado.oraNova) document.getElementById('or-texto')?.focus(); },
  async oraexcluir(el) { estado.confirm = null; if (await acaoOracoes('excluirOracao', { id: el.dataset.id })) toast('Oração excluída.'); },
  // A vela muda na hora; a resposta do servidor corrige a contagem.
  async orareagir(el) {
    const o = (estado.oracoes || []).find((x) => x.id === el.dataset.id);
    if (!o) return;
    o.reacoes = (o.reacoes || 0) + (o.reagi ? -1 : 1); o.reagi = !o.reagi; avisar();
    await acaoOracoes('reagirOracao', { id: o.id });
  },
  // Bloco Eventos: só os de hoje ↔ todos.
  evsmais() { estado.evsTodos = !estado.evsTodos; avisar(); },
  // Vitrine: Comprar/Doar abre a aba Compras já na confirmação do item (guias.js lê estado.guiaAbrir).
  // Evento na aba Geral: Vou / Não vou (o mesmo responder da sub-aba Eventos) e + infos (abre o evento lá).
  async cvgresp(el) {
    if (estado.cvgEnviando) return;
    estado.cvgEnviando = true;
    try {
      const r = await api('POST', '/oferendas', { acao: 'convites', op: 'responder', eventoId: el.dataset.id, resposta: el.dataset.v });
      estado.cvGeral = { ...estado.cvGeral, ...r };
      if (estado.convites?.eventos) estado.convites = { ...estado.convites, ...r };
      toast(el.dataset.v === 'vou' ? 'Que bom! Você está na lista.' : 'Anotado: você não vai.');
    } catch (e) { toast(e.message); } finally { estado.cvgEnviando = false; avisar(); }
  },
  cvgmais(el) {
    Object.assign(estado, { cvAbrir: el.dataset.id, ofAbaConvites: true });
    const aba = document.querySelector('[data-tab="oferendas"]');
    if (aba) aba.click(); else { prefs.tab = 'oferendas'; salvarPrefs(); avisar(); }
    window.scrollTo(0, 0);
  },
  vitrinecomprar(el) { estado.guiaAbrir = el.dataset.id; prefs.tab = 'guias'; salvarPrefs(); avisar(); window.scrollTo(0, 0); },
  // Agenda, no card 📅 Eventos: abre e fecha, no fim do card, o link para assinar os eventos no calendário do celular.
  async evscal() {
    estado.evsCal = !estado.evsCal; avisar();
    if (estado.evsCal && !estado.evsLink) {
      try { estado.evsLink = await api('GET', '/giras?lista=eventosLink'); } catch (e) { estado.evsCal = false; toast(e.message); }
      avisar();
    }
  },
  evscalcopiar() { navigator.clipboard?.writeText(linkEventosCal(estado.evsLink)).then(() => toast('Link copiado.'), () => toast('Não deu para copiar.')); },
  // Root: abre e fecha o cadastro de eventos (e tipos) dentro do card 📅 Eventos.
  evcadastro() { estado.evCadastro = !estado.evCadastro; avisar(); setTimeout(ajustarRolagem, 0); },
};

export const mudancas = {
  ...mudancasConduta,
  ...mudancasGaleria,
  // “Não poderei ir” usa o valor de presença 'a' (Ausente) no cadastro da gira.
  // A própria pessoa só pode declarar até a véspera.
  async ausencia(t) {
    if (t.value !== 'a') return;
    if (!confirm('Registrar ausência antecipada?\nSua presença será marcada como “Ausente” no cadastro desta gira. Depois disso, só a ' + config().responsavel + ' consegue alterar.')) { t.value = 'pend'; return; }
    await declararAusencia();
  },
  minhaentidade(t) { t.blur(); escolherEntidade(t.value); },
};
