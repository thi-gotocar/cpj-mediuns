// Tela "Gira": data, entidade, presença, duplas e exportação.

import { FUNCOES, STATUS, opcoesGira, giraEspecial, nomeGira, tituloGira, tituloAutomaticoGira, contaNaPresenca, ORIXAS, temOrixa, proximaTurma, status, presencaDe, papelDe, daGira, licencaEm, presente, cambonaHoje, paresPorMedium, escalaDaGira, custos, pessoasDaGira, linhaDaEntidade, entidadeNova } from '/shared/regras.js';
import { estado, prefs, salvarPrefs, pode, visaoAtiva, pessoasComSaidas, nome, nomeNaGira, girasLista, historicoCompleto, giraAtual, editarGira, sortear, remanejar, cancelarSorteio, declararAusencia, acaoAusPrevia, salvarRecadoCorrente, publicarEscala, travarEscala, acaoOracoes, doarItem, escolherEntidade, avisar } from '../estado.js';
import { esc, dDM, pd, toast, baixar, hoje, podeCompartilharImagem, compartilharImagem, ajustarRolagem } from '../util.js';
import { textoWhats } from '../exportar.js';
import { cliquesResumo } from '../compartilharResumo.js';
import { textoLimpeza } from '/shared/resumoGira.js';
import { config, daCasa, diaDaGira } from '/shared/config.js';
import { htmlStatus, abertos, cabDobra, caixaPendente } from './giraComum.js';
import { blocoEu } from './giraEu.js';
import { sugAbertas, blocoSugestao } from './giraSugestao.js';
import { cardSemana, cardOracoes, cardAulaCurimba, cardCompromissos, cardVitrine, cardEventosGeral, linkEventosCal } from './giraTopo.js';
import { api } from '../api.js';
import { blocoAusPrevia, avisoEntidade } from './giraInformacoes.js';
import { duplasAbertas, botaoDobrar, acoesSorteio, tituloSorteio, confirmaSorteio, confirmaRemenajo, titDobra } from './giraEscala.js';
import { cardConduta, cliquesConduta, mudancasConduta } from './giraConduta.js';
import { cardFilaGeral, cardFilaCorrente, cardDoacaoVitrine, cliquesFilaGeral } from './giraFilaGeral.js';
import { cardFestaGeral } from './festaGeral.js';
import { cardAtrasos, cardAVencer, cliquesAtrasos } from './giraAtrasos.js';
import { cardGaleria, cliquesGaleria, mudancasGaleria } from './giraGaleria.js';
import { cardAno, cliquesAno, mudancasAno } from './giraAno.js';
import { montarNova, cliquesNova, fecharCompartilhar } from './giraNova.js';
import { cliquesTarefas, mudancasTarefas } from './giraTarefas.js';
import { cliquesAmaci } from './giraAmaci.js';
import { imagemOracoesPronta, prepararOracoes, imagemNiverPronta, prepararNiver, botaoWhatsLimpeza, imagemPronta, imagemEventoPronta, botaoImagemEvento, prepararImagemEvento, prepararImagem, blocoImagemEscala, atualizarJanela } from './giraJanelas.js';
import { marcasDosDias, seletorData, cliquesData, mudancasData } from './giraData.js';
import { camposAtend, campoParticipantes, blocoEncerrada, botaoEncerrar, caixaEncerrar, cliquesEncerrar, mudancasEncerrar } from './giraEncerrar.js';
import { botaoFalta, confirmaFalta, htmlPapel, presencaRapida, blocoFuncoes, blocosFora, saiDoSuporte, gravarPresenca, cliquesPresenca, mudancasPresenca } from './giraPresenca.js';
export { opcoesPapel } from './giraPresenca.js';
export { digitarGaleria } from './giraGaleria.js';
export { enviarOracao } from './giraTopo.js';
export { enviarConduta, digitarConduta } from './giraConduta.js';

const classeStatus = (s) => (s === 'a' || s === 'f' || s === 'lic' ? 'aus' : s === 'na' ? 'na' : s === 'sup' ? 'nc' : s === 'pend' ? 'pend' : '');
const seletorOrixa = (g, travado = false) => `<select data-act="orixagira" aria-label="Orixá" ${travado ? 'disabled' : ''}><option value="">— escolha —</option>${ORIXAS.map((o) => `<option ${o === g.orixa ? 'selected' : ''}>${o}</option>`).join('')}</select>`;

export function chaveImg() {
  return textoWhats(estado.pessoas, giraAtual(), 'lista', girasLista());
}
export const podeCompartilhar = () => !!estado.img && podeCompartilharImagem(estado.img.blob, estado.img.nome);

// Lista das linhas; mantém um valor antigo (texto livre) se a gira já tinha um.
function seletorEntidade(atual, nomeAtual = '', travado = false) {
  const conhecida = linhaDaEntidade(atual);
  const especial = giraEspecial(atual);
  const valor = nomeGira(atual);
  const antigo = valor && !conhecida && !especial && !entidadeNova(atual) ? `<option value="${esc(valor)}" selected>${esc(valor)} (fora da lista)</option>` : '';
  return `<select id="f-ent" ${travado ? 'disabled' : ''}><option value="" ${!valor ? 'selected' : ''}>— escolha —</option>${antigo}
    ${opcoesGira(estado.entidadesApelidos).map((grp) => `<optgroup label="${grp.grupo}">${grp.itens.map(([canonico, label, alias]) => `<option value="${esc(canonico)}" data-alias="${esc(alias)}" ${canonico === valor && alias === nomeAtual ? 'selected' : ''}>${esc(label)}</option>`).join('')}</optgroup>`).join('')}
  </select>`;
}

// Quem está logado tem o bloco "Você nesta gira" (lá vai o aviso de pendente).
const temBlocoEu = () => !!(estado.me?.pessoaId && estado.pessoas.some((x) => x.id === estado.me.pessoaId));

// Acesso da corrente: com a escala publicada, a imagem dela fica em "Sorteio realizado";
// aqui só os avisos de quando ainda não há escala. (A corrente só recebe as duplas depois de publicadas.)
function resultado(g) {
  const { lista } = paresPorMedium(estado.pessoas, g);
  const comDuplas = lista.some((x) => x.cams.length || x.passes.length);
  if (comDuplas) return '';
  return temBlocoEu() ? '' : caixaPendente(g);
}

// Pedido de oração: até 3 linhas.

// A gira da aba Geral: a de hoje ou a próxima, ainda não encerrada (gira nova cadastrada ou em andamento).
function giraDaGeral() {
  const d = Object.keys(estado.giras).filter((x) => x >= hoje() && !estado.giras[x].encerrada).sort()[0];
  return d ? estado.giras[d] : null;
}

export function render() {
  if (prefs.tab === 'agenda') return renderGira();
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
  return `<div class="card aguardando"><div class="aguardando-h"><span aria-hidden="true">🌿</span><h2>Que bom ter você aqui${nome ? `, ${esc(nome)}` : ''}!</h2></div>
    <p>Seu cadastro foi recebido com carinho. Agora é só aguardar: a administração ${esc(daCasa())} vai liberar o seu acesso em breve.</p>
    <p class="muted">Enquanto isso, você já pode ver os próximos eventos e pedir uma oração. Axé! 🙏</p></div>`;
}

// A aba Gira: as peças são montadas aqui e arrumadas em giraNova.js (faixa da semana, Compartilhar, os passos do admin
// e o que a corrente vê).
function renderGira() {
  const g = giraAtual();
  // Curimba fica fora da presença; quem entrou na corrente depois desta data também.
  const ps = daGira(pessoasComSaidas(), g).filter(contaNaPresenca);
  const admin = pode('giras:editar');
  const encerrada = !!g.encerrada;
  // Gira encerrada não muda até ser reaberta.
  const editar = admin && !encerrada;
  const sortearOk = pode('giras:sortear') && !encerrada;
  const existe = !!estado.giras[g.data];
  const ano = cardAno();   // bloco do ano, no fim da tela

  // Data sem gira (admin): só o card para adicionar o evento.
  if (editar && !existe) {
    // Ausência antecipada (de hoje em diante, gira ainda não criada aqui): todo dia da semana das giras (Admin root →
    // Regras da casa), com ou sem evento na agenda, e qualquer outro dia com gira na agenda (evento do tipo Gira).
    const diaDeGira = pd(g.data).getDay() === diaDaGira();
    const giraNaAgenda = (estado.eventos || []).some((e) => e.data === g.data && e.tipo === 'gira');
    return montarNova({ g, ps, ano, semGira: true, calendario: seletorData(g), marcas: marcasDosDias(),
      ausPrevia: g.data >= hoje() && (diaDeGira || giraNaAgenda) ? blocoAusPrevia(ps, g) : '' });
  }
  const { lista, validos, passesV, semPasse } = paresPorMedium(estado.pessoas, escalaDaGira(g));
  const temDuplas = !g.evento && (validos.length || passesV.length);
  // WhatsApp da escala (desabilitado sem sorteio).
  const whats = pode('escala:completa') && existe && !g.evento;

  const htmlTrava = () => (!g.evento && ((g.pares || []).length || (g.passes || []).length) ? `<label class="of-sw" title="Com a trava, marcar falta ou ausência não muda a escala"><input type="checkbox" role="switch" data-act="travaesc" ${g.travada ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span>Trava</label>` : '');
  // A Presença do admin fica sempre aberta com a escolha da pessoa; a lista inteira abre em "+ Ver lista".
  const secaoPresenca = () => {
    const cont = (s) => ps.filter((p) => presencaDe(p, g) === s).length;
    const contPapel = (r) => ps.filter((p) => status(p, g) === r).length;
    const antesDoDia = g.pendentePadrao && g.data > hoje();
    const partes = [[cont('pend'), 'pendente', 'pendentes'], [cont('p'), 'presente', 'presentes'], [cont('f'), 'falta', 'faltas'], [cont('a'), 'ausente', 'ausentes'], [cont('lic'), 'de licença', 'de licença'], [contPapel('sup'), 'no suporte', 'no suporte'], [contPapel('na'), 'não atende', 'não atendem']]
      .filter(([n], i) => n || i === 1).map(([n, um, varios]) => `${n} ${n === 1 ? um : varios}`).join(' · ');
    let h;
    if (editar) {
      const ab = abertos.has('pres');
      // Sem moldura nem título (o passo Presença já tem); a Trava fica no passo Escala.
      h = `<div class="gira-sec">
      ${presencaRapida(ps, g, antesDoDia)}
      <button class="btn link small ver-mais" data-act="dobrarcard" data-k="pres" aria-expanded="${ab}">${ab ? '− Esconder lista' : '+ Ver lista'}</button>`;
    } else h = `<div class="gira-sec">${cabDobra('pres', 'Presença', partes)}`;
    if (abertos.has('pres')) {
      // Cada pessoa aparece no bloco da função que exerce nesta gira: Passe que vai cambonar → Cambones;
      // Extra que vai de Passe → Passe; Suporte → Suporte. O nome fica em amarelo para sinalizar a troca.
      const grupoDe = (p) => {
        if (licencaEm(p, g.data)) return p.funcao;
        const pa = papelDe(p, g);
        if (pa === 'sup') return 'suporte';
        if (pa === 'na') return 'cambone';
        if (pa === 'pas') return 'passe';
        if (pa === 'ext') return 'extra';
        if (pa === 'sen') return 'senha';
        return p.funcao;
      };
      [...FUNCOES, { k: 'suporte', pl: 'Suporte' }].forEach((f) => {
        const gp = ps.filter((p) => grupoDe(p) === f.k);
        if (!gp.length) return;
        const np = gp.filter((p) => presencaDe(p, g) === 'p').length;   // presença confirmada
        h += `<div class="grp"><div class="grp-h"><h3>${f.pl}</h3><span class="count">${np}/${gp.length}
      ${editar && !antesDoDia && f.k !== 'suporte' ? `<button class="btn link" data-act="todos" data-f="${f.k}" data-v="${np === gp.length ? 'a' : 'p'}">${np === gp.length ? 'marcar ausentes' : 'todos presentes'}</button>` : ''}</span></div>
      <div class="plist um">${gp.map((p) => {
        const s = status(p, g);
        const xp = p.experiente && p.funcao === 'medium' ? ' <span class="xp" title="Pode ter médium de passe junto" aria-label="Pode ter médium de passe junto">★</span>' : '';
        const lic = licencaEm(p, g.data);
        const ctl = lic
          ? `<span class="badge lic" title="De licença de ${dDM(lic.inicio)} a ${dDM(lic.fim)}">de licença até ${dDM(lic.fim)}</span>`
          : editar
          ? (() => {
            // 1º combo: Pendente, Presente, Falta, Ausente. 2º combo: a função do cadastro e as trocas do dia.
            const papel = papelDe(p, g);
            return `<span class="st-ctl"><select class="st" id="st-${p.id}" data-act="status" data-id="${p.id}" aria-label="Status de ${esc(p.nome)}">${htmlStatus(g, presencaDe(p, g), s, antesDoDia)}</select>
              <select class="st papel-dia ${papel}" id="pp-${p.id}" data-act="papel" data-id="${p.id}" aria-label="Como ${esc(p.nome)} trabalha nesta gira">${htmlPapel(p, papel)}</select></span>`;
          })()
          : `<span class="st-txt">${STATUS[s]}</span>`;
        const mudou = grupoDe(p) !== p.funcao;
        return `<div class="pres ${classeStatus(presencaDe(p, g))}"><span class="nm">${mudou ? `<span class="nm-mudou" title="Nesta gira não está na função do cadastro">${esc(p.nome)}</span>` : esc(p.nome)}${xp}</span>${ctl}</div>`;
      }).join('')}</div></div>`;
      });
    }
    return h + '</div>';
  };

  const secaoSorteio = () => {
    const nome = nomeNaGira(g);   // encerrada: nomes do retrato
    historicoCompleto();   // quem cambonou quem pesa o histórico inteiro
    const map = custos(girasLista(), g.data, 'pares');
    const mapP = custos(girasLista(), g.data, 'passes');
    const psg = pessoasDaGira(ps, g);
    const camsPres = psg.filter((p) => cambonaHoje(p, g));
    const passPres = psg.filter((p) => presente(p, g) && p.funcao === 'passe');
    // Quem está no Suporte também pode ser posto como cambone (sai do Suporte).
    const doSuporte = psg.filter((p) => status(p, g) === 'sup');
    const grupoSup = (itens, fn) => (itens.length ? `<optgroup label="Do Suporte">${itens.map(fn).join('')}</optgroup>` : '');
    const selo = (e) => (!e ? ''
      : e.recente ? `<span class="badge hot">repetiu da última</span>`
        : `<span class="badge rep">${e.n + 1}ª vez · última ${dDM(e.ultima)}</span>`);
    const passada = g.data < hoje();
    // Ajuste manual: em gira passada fica sempre ligado (registrar como foi);
    // nas outras, o admin liga pelo botão.
    // O Ajuste manual ligado pelo botão deixa o bloco aberto até Concluir; o da gira passada não impede recolher.
    const ajuste = editar && estado.manual === g.data;
    const manual = ajuste || (editar && passada);
    // Escala travada: quem faltou segue na escala, com um selo no lugar do combo e do botão Falta.
    const seloFora = (id) => {
      const p = estado.pessoas.find((x) => x.id === id);
      const pr = g.travada && p ? presencaDe(p, g) : '';
      return pr === 'f' ? '<span class="badge lic">faltou</span>' : pr === 'a' ? '<span class="badge lic">ausente</span>' : '';
    };
    const linha = (k, p, idx, opts, mp, rotulo) => {
      const fora = seloFora(p.c);
      const quem = fora ? `<span class="nmc">${esc(nome(p.c))}</span>${fora}` : editar
        ? `<select id="sel-${k}-${idx}" data-act="troca" data-k="${k}" data-i="${idx}" aria-label="Trocar">${opts.map((c) => `<option value="${c.id}" ${c.id === p.c ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}${k === 'pares' ? grupoSup(doSuporte, (c) => `<option value="${c.id}">${esc(c.nome)}</option>`) : ''}</select>`
        : `<span class="nmc">${esc(nome(p.c))}</span>`;
      // "Falta": marca falta na presença e refaz a escala (como Remanejar faltas), depois de confirmar.
      const falta = editar && !passada && !manual && !fora ? botaoFalta(p.c) : '';
      return `<div class="camrow">${rotulo ? `<span class="tag ${rotulo === 'Cambone' ? 'cam' : ''}">${rotulo}</span>` : ''}${quem}${selo(mp[p.m + '|' + p.c])}${p.remanejado ? '<span class="badge re">remanejado</span>' : ''}${falta}</div>${editar ? confirmaFalta(p.c) : ''}`;
    };
    const comQuem = (id, k) => (g[k] || []).filter((p) => p.c === id).map((p) => nome(p.m));
    const adicionar = (x) => {
      const naoCam = new Set(x.cams.map((p) => p.c));
      const cams = camsPres.filter((c) => c.id !== x.m.id && !naoCam.has(c.id));
      const sups = doSuporte.filter((c) => c.id !== x.m.id);
      const naoPas = new Set(x.passes.map((p) => p.c));
      const pas = passPres.filter((c) => !naoPas.has(c.id));
      const opt = (c, k, txt) => { const j = comQuem(c.id, k); return `<option value="${c.id}">${esc(c.nome)}${j.length ? ` (${txt} ${esc(j.join(', '))})` : ''}</option>`; };
      return `<div class="addrow">
      ${cams.length || sups.length ? `<select data-act="addcam" data-m="${x.m.id}" aria-label="Adicionar cambone a ${esc(x.m.nome)}"><option value="">+ cambone</option>${cams.map((c) => opt(c, 'pares', 'também com')).join('')}${grupoSup(sups, (c) => opt(c, 'pares', 'também com'))}</select>` : ''}
      ${pas.length ? `<select data-act="addpasse" data-m="${x.m.id}" aria-label="Adicionar médium de passe a ${esc(x.m.nome)}"><option value="">+ médium de passe</option>${pas.map((c) => opt(c, 'passes', 'sai de')).join('')}</select>` : ''}
    </div>`;
    };
    // Admin: o passo Escala já abre e fecha; o bloco vem sempre aberto, sem título.
    const semTitulo = editar;
    const aberto = semTitulo || ajuste || duplasAbertas.has(g.data);
    const caixa = 'gira-sec';
    // Depois do sorteio, os botões e o aviso de publicada (ou Publicar) ficam à vista; as duplas vêm recolhidas
    // e tocar no título (ou em Ver mais) expande e recolhe.
    const titDobra = (ab) => `<button class="grp-h dobra" data-act="dobrarduplas" aria-expanded="${ab}">${tituloSorteio(true)}<span class="count"><span class="seta" aria-hidden="true">${ab ? '▾' : '▸'}</span></span></button>`;
    const recolhido = temDuplas && !aberto;
    // Depois de sorteado, "Cancelar sorteio" (junto de Remanejar faltas e Ajuste manual) apaga as duplas e volta ao Sortear.
    // Com a escala publicada, o sorteio não se cancela mais (para isso, oculte a escala).
    const cancelaOk = temDuplas && sortearOk && !estado.salvando && !g.publicada;
    let h = `<div class="${caixa}">${semTitulo ? '' : recolhido ? titDobra(false) : `<div class="grp-h">${temDuplas && !ajuste ? titDobra(true) : tituloSorteio(temDuplas)}</div>`}
      ${temDuplas ? acoesSorteio(g, sortearOk && !g.travada && !estado.salvando, editar && !passada, manual, cancelaOk) : ''}
      ${estado.confirm === 'rem:' + g.data ? confirmaRemenajo() : ''}
      ${cancelaOk && estado.confirm === 'csort:' + g.data ? confirmaSorteio(`<b>Cancelar o sorteio?</b> Todas as duplas são apagadas (também as fixadas). Tudo volta a como estava antes de sortear, com o botão Sortear.`, 'cancelsort', 'Sim, cancelar') : ''}
      ${temDuplas ? '' : !sortearOk ? '' : estado.confirm === 'sort:' + g.data
        ? confirmaSorteio('<b>Tem certeza que quer sortear?</b> O app monta as duplas agora.', 'sortear', '🎲 Sortear')
        : `<button class="btn primary btn-grande" data-act="askdel" data-k="sort:${g.data}">🎲 Sortear</button>`}
      ${editar && temDuplas ? (g.publicada
        ? `<div class="pub-linha"><span class="pub-ok">📢 Escala publicada</span><button class="btn small" data-act="despublicar">Ocultar</button></div>`
        : `<button class="btn btn-grande pub-bt" data-act="publicar"><span class="pub-tit">📢 Publicar escala</span><span class="pub-sub">Só os admins veem o sorteio até publicar</span></button>`) : ''}
      ${!temDuplas && manual && !passada ? `<div class="row"><button class="btn small" data-act="manual" aria-pressed="true">Concluir ajuste</button></div>` : ''}`;
    if (recolhido) return h + `${botaoDobrar(false)}</div>`;
    if (manual) h += `<p class="muted" style="margin:0;font-size:.88rem">${passada ? '<b>Gira passada:</b> registre como foi. ' : ''}Adicione ou tire cambones e médiuns de passe de cada médium. Um médium pode ter mais de um cambone, e o médium de passe pode ir com qualquer médium.</p>`;
    if (validos.length && semPasse.length) h += `<div class="warnbox">${semPasse.map(nome).map(esc).join(', ')} ainda sem médium.${manual ? ' Adicione no médium com quem foi.' : sortearOk ? (ps.some((p) => p.funcao === 'medium' && p.experiente) ? ' Use o Ajuste manual.' : ' Marque no Perfil → Pessoas quais médiuns podem ter passe junto.') : ''}</div>`;
    if (!temDuplas && !manual) {
      // Ainda não sorteado: sem Ajuste manual e sem "Ver mais"; só o resumo e quem está fora (licença etc.).
      return h + `${!lista.length ? '<p class="muted" style="margin:0">Nenhum médium presente.</p>' : sortearOk ? '' : '<p class="muted" style="margin:0">As duplas ainda não foram sorteadas.</p>'}${semTitulo ? '' : blocosFora(ps, g)}</div>`;
    }
    if (!lista.length) h += `<p class="muted">Nenhum médium presente.</p>`;
    else {
      const tirar = (k, i) => (manual ? `<button class="lock rm" data-act="remover" data-k="${k}" data-i="${i}" title="Tirar deste médium" aria-label="Tirar">✕</button>` : '');
      h += `<div class="pairs">`;
      lista.forEach((x) => {
        h += `<div class="pair"><span class="med"><span class="tag med-t">${x.m.funcao === 'extra' ? 'At. Extra' : 'Médium'}</span>${esc(x.m.nome)} ${seloFora(x.m.id)}</span>${editar && !passada && !manual && !seloFora(x.m.id) ? botaoFalta(x.m.id) : '<span></span>'}${editar ? confirmaFalta(x.m.id) : ''}<div class="cams">`;
        x.cams.forEach((p) => { const i = (g.pares || []).indexOf(p); h += linha('pares', p, i, camsPres, map, 'Cambone').replace(/<\/div>$/, tirar('pares', i) + '</div>'); });
        if (!x.cams.length) h += `<span class="muted">Sem cambone.${manual ? '' : sortearOk ? ' Use o Ajuste manual.' : ''}</span>`;
        x.passes.forEach((p) => { const i = (g.passes || []).indexOf(p); h += linha('passes', p, i, passPres, mapP, 'Passe').replace(/<\/div>$/, tirar('passes', i) + '</div>'); });
        if (manual) h += adicionar(x);
        h += `</div></div>`;
      });
      h += `</div>`;
    }
    const sup = ps.filter((p) => status(p, g) === 'sup');
    // Trocou de função com a escala publicada: o mesmo selo de quem entrou no remanejamento.
    const trocou = (p) => ((g.trocados || []).includes(p.id) ? ' <span class="badge re">remanejado</span>' : '');
    // Suporte: cada pessoa com o botão Falta também (admin).
    if (sup.length) {
      h += `<div class="grp"><div class="grp-h"><h3>Suporte</h3><span class="count">${sup.length}</span></div>${editar && !passada && !manual
        ? `<div class="sup-lista">${sup.map((p) => `<div class="sup-l"><span>${esc(p.nome)}${trocou(p)}</span>${botaoFalta(p.id)}</div>${confirmaFalta(p.id)}`).join('')}</div>`
        : `<p style="margin:0">${sup.map((p) => esc(p.nome) + trocou(p)).join(', ')}</p>`}</div>`;
    }
    // Admin: Faltaram e Ausentes ficam só em Quem não vem.
    return h + `${semTitulo ? '' : blocosFora(ps, g)}${ajuste || semTitulo ? '' : botaoDobrar(true)}</div>`;
  };

  // O que vem entre o bloco de recados/atendimentos e os blocos informativos, conforme quem vê e o estado da gira.
  let escala = '';
  let rodape = '';
  if (!ps.length) {
    rodape = `<div class="card empty"><h2>Nenhuma pessoa cadastrada</h2><p class="muted">${pode('pessoas:editar') ? 'Cadastre a corrente no Perfil → Pessoas.' : 'Um admin precisa cadastrar a corrente.'}</p>
      ${pode('pessoas:editar') ? '<button class="btn primary" data-act="goto" data-tab="perfil">Cadastrar pessoas</button>' : ''}</div>`;
  } else if (!editar && !existe) {
    // Dia sem gira: não há escala para avisar; o cabeçalho mostra a data e o que está na agenda.
    rodape = '';
  } else if (encerrada || (g.evento && !editar)) {
    escala = '';
  } else if (!pode('escala:completa') && !g.evento) {
    escala = resultado(g);
  } else if (!editar) {
    // Quem vê a escala completa sem editar (o admin tem os passos): a presença e, antes de publicar, o sorteio.
    escala = secaoPresenca();
    if (!g.evento && !(temDuplas && g.publicada && !admin)) escala += secaoSorteio();
  }

  setTimeout(atualizarJanela, 0);
  const publicada = !!(temDuplas && g.publicada);
  const tituloEd = estado.tituloTxt?.data === g.data ? estado.tituloTxt.texto : null;
  return montarNova({
    g, ps, ano, admin, editar, existe, encerrada, temDuplas, publicada, whats, rodape,
    calendario: seletorData(g), marcas: marcasDosDias(),
    escala: editar ? '' : escala,
    presenca: editar ? secaoPresenca() : '',
    sorteio: editar && !g.evento ? secaoSorteio() : '',
    sugestao: editar && !g.evento ? blocoSugestao(ps, g) : '',
    funcoes: editar && !g.evento ? blocoFuncoes(ps, g, temDuplas) : '',
    trava: editar ? htmlTrava() : '',
    entidade: seletorEntidade(g.entidade, g.entidadeNome || '', publicada),
    orixa: temOrixa(g) ? seletorOrixa(g, publicada) : '',
    avisoEntidade: avisoEntidade(ps, g, editar, admin),
    titulo: `<input type="text" id="gira-titulo" data-act="giratitulo" data-d="${esc(g.data)}" maxlength="120" enterkeyhint="done" aria-label="Nome da gira" placeholder="${esc(tituloAutomaticoGira(g))}" value="${esc(tituloEd ?? tituloGira(g))}">`,
    atend: g.evento ? campoParticipantes(g) : camposAtend(g),
    encerrar: editar ? botaoEncerrar(g) + (estado.confirm === 'enc:' + g.data ? caixaEncerrar() : '') : '',
    encerradaQuadro: encerrada ? blocoEncerrada(ps, g, { resumo: admin ? pode('escala:completa') : whats, reabrir: admin }) : '',
    resumoOk: encerrada && (admin ? pode('escala:completa') : whats),
    realizado: !g.evento && temDuplas && (g.publicada || encerrada) ? blocoImagemEscala(false) : '',
    eventoImagem: g.evento && !encerrada && (editar || whats) ? botaoImagemEvento(g, ps) : '',
    previa: editar ? botaoWhatsLimpeza(g) : '',
  });
}

// ---------- ações ----------
export const cliques = {
  ...cliquesData,
  ...cliquesEncerrar,
  ...cliquesPresenca,
  ...cliquesResumo,
  ...cliquesConduta,
  ...cliquesFilaGeral,
  ...cliquesAtrasos,
  ...cliquesGaleria,
  ...cliquesAno,
  ...cliquesNova,
  ...cliquesTarefas,
  ...cliquesAmaci,
  // Resumo pelo Compartilhar (data-de="comp"): só abre (não fecha se já estiver aberto) e rola até ele.
  rsabrir(el) {
    if (el.dataset.de === 'comp') {
      fecharCompartilhar();
      if (estado.resumo?.data !== el.dataset.d) cliquesResumo.rsabrir(el);
      setTimeout(() => document.querySelector('.enc-quadro')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
      return;
    }
    cliquesResumo.rsabrir(el);
  },
  dobrarcard(el) { const k = el.dataset.k; if (abertos.has(k)) abertos.delete(k); else abertos.add(k); avisar(); },
  // Gira criada já vem com a próxima turma da limpeza (depois da última gira encerrada, pulando turmas vazias).
  criargira() {
    const d = giraAtual().data;
    abertos.clear(); abertos.add('oracoes'); duplasAbertas.delete(d);
    const t = proximaTurma(estado.pessoas, girasLista(), d);
    // Quem tinha ausência antecipada nesta data já entra Ausente (o servidor faz o mesmo e apaga as antecipadas).
    const aus = (estado.ausPrevias || []).filter((x) => x.data === d).map((x) => x.pessoaId);
    if (estado.ausPrevias) estado.ausPrevias = estado.ausPrevias.filter((x) => x.data !== d);
    editarGira({ entidade: '', ...(t ? { limpeza: t } : {}), ...(aus.length ? { presenca: Object.fromEntries(aus.map((id) => [id, 'a'])) } : {}) });
    if (t) toast(`Gira criada. Turma da limpeza: Turma ${t} (a próxima do rodízio).`);
    avisar();
  },
  sortear: () => { duplasAbertas.add(giraAtual().data); sortear(); },
  async ausprevadd() {
    const id = document.getElementById('ausprev-pessoa')?.value;
    if (!id) { toast('Escolha a pessoa.'); return; }
    if (await acaoAusPrevia(giraAtual().data, id, true)) toast(`Ausência de ${nome(id)} marcada.`);
  },
  async ausprevtira(el) { if (await acaoAusPrevia(giraAtual().data, el.dataset.id, false)) toast(`Ausência de ${nome(el.dataset.id)} retirada.`); },
  // Turma da limpeza (passo Preparar): escolher grava.
  limpturma(el) {
    editarGira({ limpeza: el.dataset.v ? Number(el.dataset.v) : null });
    avisar();
  },
  dobrarsug() {
    const d = giraAtual().data;
    if (sugAbertas.has(d)) sugAbertas.delete(d); else sugAbertas.add(d);
    avisar();
  },
  dobrarduplas() {
    const d = giraAtual().data;
    if (duplasAbertas.has(d)) duplasAbertas.delete(d); else duplasAbertas.add(d);
    avisar();
  },
  publicar() { publicarEscala(true); },
  despublicar() { publicarEscala(false); },
  manual() {
    const d = giraAtual().data;
    estado.manual = estado.manual === d ? null : d;
    avisar();
  },
  remover(el) {
    const k = el.dataset.k;
    const g = giraAtual();
    editarGira({ [k]: (g[k] || []).filter((_, i) => i !== +el.dataset.i) });
    avisar();
  },
  remanejar: () => { estado.confirm = null; duplasAbertas.add(giraAtual().data); remanejar(); },
  cancelsort: () => { estado.confirm = null; cancelarSorteio(); },
  // Bloco da oferenda: a pessoa assume (ou devolve) uma unidade do item.
  giraofmais(el) { doarDaGira(el.dataset.id, 1); },
  giraofmenos(el) { doarDaGira(el.dataset.id, -1); },
  fixo(el) {
    const k = el.dataset.k;
    const g = giraAtual();
    editarGira({ [k]: (g[k] || []).map((p, i) => (i === +el.dataset.i ? { ...p, fixo: !p.fixo } : p)) });
    avisar();
  },
  oranova() { estado.oraNova = !estado.oraNova; avisar(); if (estado.oraNova) document.getElementById('or-texto')?.focus(); },
  async oraexcluir(el) { estado.confirm = null; if (await acaoOracoes('excluirOracao', { id: el.dataset.id })) toast('Oração excluída.'); },
  // A vela muda na hora; a resposta do servidor corrige a contagem.
  async orareagir(el) {
    const o = (estado.oracoes || []).find((x) => x.id === el.dataset.id);
    if (!o) return;
    o.reacoes = (o.reacoes || 0) + (o.reagi ? -1 : 1); o.reagi = !o.reagi; avisar();
    await acaoOracoes('reagirOracao', { id: o.id });
  },
  eufoto(el) { estado.fotoVer = el.dataset.id; atualizarJanela(); },
  fotofechar() { estado.fotoVer = null; atualizarJanela(); },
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
  // 📲 do card 📅 Eventos: abre e fecha, no fim do card, o link para assinar os eventos no calendário do celular.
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
  async eventoimagem() {
    fecharCompartilhar();
    const g = giraAtual();
    if (!g.evento || g.encerrada) return;
    const ps = daGira(pessoasComSaidas(), g).filter(contaNaPresenca);
    if (!imagemEventoPronta(g, ps)) {
      estado.eventoImgErro = null;
      prepararImagemEvento(g, ps);
      return;
    }
    const { blob, nome: arquivo } = estado.eventoImg;
    if (!podeCompartilharImagem(blob, arquivo)) {
      baixar(blob, arquivo);
      toast('Imagem salva. Abra o WhatsApp e anexe a imagem no grupo.');
      return;
    }
    if (!(await compartilharImagem(blob, arquivo, 'Evento da gira'))) toast('Não deu para compartilhar daqui. A imagem permanece disponível para baixar.');
  },
  escimg() { estado.escImgVer = true; atualizarJanela(); },
  // Orações (admin): janela com a prévia da imagem; "Compartilhar" abre a lista do aparelho (WhatsApp); sem ela, salva.
  oraabrir() { fecharCompartilhar(); estado.oraJanela = true; atualizarJanela(); prepararOracoes(); },
  orafechar() { estado.oraJanela = null; atualizarJanela(); },
  orasalvar() {
    if (!imagemOracoesPronta()) return;
    baixar(estado.oraImg.url, estado.oraImg.nome);
    toast('Imagem salva. Abra o WhatsApp e anexe a imagem no grupo.');
  },
  async oracompartilhar() {
    if (!imagemOracoesPronta()) return;
    if (await compartilharImagem(estado.oraImg.blob, estado.oraImg.nome, 'Pedidos de oração')) cliques.orafechar();
    else toast('Não deu para compartilhar daqui. Use Salvar imagem.');
  },
  // Aniversariantes do dia (root): janela com a prévia da imagem; "Compartilhar" abre a lista do aparelho; sem ela, salva.
  niverabrir() { estado.niverJanela = true; atualizarJanela(); prepararNiver(); },
  niverfechar() { estado.niverJanela = null; atualizarJanela(); },
  niversalvar() {
    if (!imagemNiverPronta()) return;
    baixar(estado.niverImg.url, estado.niverImg.nome);
    toast('Imagem salva. Abra o WhatsApp e anexe a imagem no grupo.');
  },
  async nivercompartilhar() {
    if (!imagemNiverPronta()) return;
    if (await compartilharImagem(estado.niverImg.blob, estado.niverImg.nome, 'Aniversariantes de hoje')) cliques.niverfechar();
    else toast('Não deu para compartilhar daqui. Use Salvar imagem.');
  },
  escimgfechar() { estado.escImgVer = null; atualizarJanela(); },
  // Janela do WhatsApp (texto ou imagem).
  waabrir() { fecharCompartilhar(); estado.waJanela = true; atualizarJanela(); prepararImagem(); },
  wafechar() { estado.waJanela = null; atualizarJanela(); },
  // Prévia da gira: abre com o texto pronto; o link do Enviar acompanha o que for escrito.
  pvabrir() { fecharCompartilhar(); estado.previaGira = { texto: textoLimpeza(estado.pessoas, giraAtual(), girasLista()) }; atualizarJanela(); },
  pvfechar() { estado.previaGira = null; atualizarJanela(); },
  pvenviar() { setTimeout(cliques.pvfechar, 0); },
  // O link já abre o WhatsApp; a janela fecha logo depois (sem atrapalhar o toque no link).
  watexto() { setTimeout(cliques.wafechar, 0); },
  waimagem() {
    if (!imagemPronta()) return;
    const { blob, url, nome: arq } = estado.img;
    if (!podeCompartilhar()) {
      baixar(url, arq);
      toast('Imagem salva. Abra o WhatsApp e anexe a imagem no grupo.');
      cliques.wafechar();
      return;
    }
    compartilharImagem(blob, arq, 'Escala da gira')
      .then((ok) => (ok ? cliques.wafechar() : toast('Não deu para compartilhar daqui. Tente pelo texto.')));
  },
  wafmt(el) { prefs.fmt = el.dataset.v; salvarPrefs(); atualizarJanela(); },
  status(el) { gravarPresenca(el.dataset.id, el.value); },
  copiar() {
    const txt = textoWhats(estado.pessoas, giraAtual(), prefs.fmt, girasLista());
    // Sem acesso à área de transferência: copia por uma caixa de texto escondida.
    const fb = () => {
      const t = document.createElement('textarea');
      t.value = txt; t.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(t); t.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { /* sem cópia */ }
      t.remove();
      toast(ok ? 'Copiado. Cole no grupo do WhatsApp.' : 'Não consegui copiar. Use a opção Texto da lista.');
    };
    try { navigator.clipboard.writeText(txt).then(() => toast('Copiado. Cole no grupo do WhatsApp.'), fb); } catch { fb(); }
  },
};

function doarDaGira(itemId, delta) {
  const item = (estado.oferendas?.oferendas || []).flatMap((of) => of.itens).find((i) => i.id === itemId);
  if (!item) return;
  const minha = item.doacoes.find((d) => d.chave === estado.oferendas.eu.chave)?.quantidade || 0;
  doarItem(item.id, Math.max(0, minha + delta));
}

export const mudancas = {
  ...mudancasData,
  ...mudancasEncerrar,
  ...mudancasPresenca,
  ...mudancasConduta,
  ...mudancasGaleria,
  ...mudancasAno,
  ...mudancasTarefas,
  // “Não poderei ir” usa o valor de presença 'a' (Ausente) no cadastro da gira.
  // A própria pessoa só pode declarar até a véspera.
  async ausencia(t) {
    if (t.value !== 'a') return;
    if (!confirm('Registrar ausência antecipada?\nSua presença será marcada como “Ausente” no cadastro desta gira. Depois disso, só a ' + config().responsavel + ' consegue alterar.')) { t.value = 'pend'; return; }
    await declararAusencia();
  },
  minhaentidade(t) { t.blur(); escolherEntidade(t.value); },
  evento(t) { editarGira({ evento: t.checked }); avisar(); },
  orixagira(t) { editarGira({ orixa: t.value }); avisar(); },
  // Trocar a entidade volta o nome da gira ao automático, para não ficar o nome da entidade anterior.
  entidade(t) { estado.tituloTxt = null; editarGira({ entidade: t.value, entidadeNome: t.selectedOptions[0]?.dataset.alias || '', ...(giraAtual().titulo ? { titulo: '' } : {}) }); avisar(); },
  giratitulo(t) {
    const g = giraAtual();
    const texto = t.value.replace(/\s+/g, ' ').trim();
    const titulo = texto === tituloAutomaticoGira(g) ? '' : texto;
    estado.tituloTxt = null;
    if (titulo !== (g.titulo || '')) editarGira({ titulo });
    avisar();
  },
  // Recado da casa (topo da aba, todos os dias): grava ao sair do campo.
  async recadogira(t) {
    const texto = t.value.replace(/\r/g, '').split('\n').map((l) => l.trim()).join('\n').trim();
    if (texto !== (config().recado || '')) await salvarRecadoCorrente(texto);
    // Se não salvou, o texto fica no campo para tentar de novo.
    if ((config().recado || '') === texto) { estado.recadoTxt = null; avisar(); }
  },
  // Trava da escala (título da Presença).
  travaesc(t) { travarEscala(t.checked); },
  // Cambone pode acompanhar mais de um médium; médium de passe fica com um só (sai do anterior).
  // Com a escala já publicada, quem entra no Ajuste manual fica marcado como remanejado (como no Remanejar faltas).
  addcam(t) {
    if (!t.value) return;
    const g = giraAtual();
    editarGira({ pares: [...(g.pares || []), { m: t.dataset.m, c: t.value, fixo: false, remanejado: !!g.publicada }], ...saiDoSuporte(g, t.value) });
    avisar();
  },
  addpasse(t) {
    if (!t.value) return;
    const g = giraAtual();
    editarGira({ passes: [...(g.passes || []).filter((p) => p.c !== t.value), { m: t.dataset.m, c: t.value, fixo: false, remanejado: !!g.publicada }] });
    avisar();
  },
  troca(t) {
    const k = t.dataset.k;
    const g = giraAtual();
    editarGira({ [k]: (g[k] || []).map((p, i) => (i === +t.dataset.i && p.c !== t.value ? { ...p, c: t.value, remanejado: !!p.remanejado || !!g.publicada } : p)), ...(k === 'pares' ? saiDoSuporte(g, t.value) : {}) });
    avisar();
  },
};
