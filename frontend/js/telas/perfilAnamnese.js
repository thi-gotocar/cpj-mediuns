// Perfil: Anamnese (perguntas do admin, respostas de cada pessoa e a visão de todos).

import { ANAMNESE_TIPOS, ANAMNESE_PERGUNTA_MAX, ANAMNESE_TEXTO_MAX, ANAMNESE_SIMNAO, ANAMNESE_TIPO_LABEL, anamnesePreenchida, camposDoPerfil, consentiu, gruposAnamnese, obrigatoriasAnamnese, perguntaAberta, quandoPadrao, respostasComPerfil, respostasPorPessoa, respostasQueAbrem, temResposta, textoAnamnese, textoConsentimento, travadaPeloPerfil, valorAnamnese, valorDoPerfil } from '/shared/perfil.js';
import { estado, avisar, acaoAnamnese } from '../estado.js';
import { esc, toast, baixar, hoje } from '../util.js';
import { U, admin, selo } from './perfilComum.js';

// ---------- Anamnese ----------
// As Informações do Perfil respondem as perguntas ligadas a elas (q.doPerfil), sempre com o valor de agora.
const minhaInfo = () => estado.perfil?.eu?.perfil?.info || {};
const infoDe = (x) => (x.pessoaId === estado.perfil?.eu?.pessoaId ? minhaInfo() : x.perfil?.info || {});
const minhasRespostas = () => respostasComPerfil(estado.anamnese.perguntas, estado.anamnese.minhas, minhaInfo());

// Pessoa: lê a ficha como lista de pergunta e resposta; "Editar" troca pelos campos e "Salvar" grava
// (os dois pedem confirmação numa janela). O selo considera apenas perguntas obrigatórias.
function campoAnamnese(q, num, v) {
  const rot = `<span class="ana-q">${num}${esc(q.texto)}${q.obrigatoria === false ? ' <span class="muted">(opcional)</span>' : ' <span class="ana-obrig">*</span>'}</span>`;
  if (travadaPeloPerfil(q, minhaInfo())) return `<div class="ana-item">${rot}<span class="ana-doperfil">${esc(valorAnamnese(q, v))}</span><small class="muted">Vem do seu Perfil. Para mudar, edite em Informações.</small></div>`;
  if (q.tipo === 'simnao' || q.tipo === 'opcao' || q.tipo === 'multipla') {
    const opcoes = q.tipo === 'simnao' ? ANAMNESE_SIMNAO : (q.opcoes || []).map((x) => [x, x]);
    const multi = q.tipo === 'multipla';
    let marcadas = [v];
    if (multi) {
      if (Array.isArray(v)) marcadas = v;
      else try { marcadas = JSON.parse(v); } catch { marcadas = []; }
    }
    return `<fieldset class="ana-item"${multi ? ` data-multipla="${q.id}"` : ''}><legend>${rot}</legend><div class="ana-ops${q.tipo === 'simnao' ? ' sn' : ''}">${opcoes.map(([k, l]) => `<label class="ana-op"><input type="${multi ? 'checkbox' : 'radio'}" name="ana-${q.id}" value="${esc(k)}" data-act="anaresp" data-q="${q.id}" ${marcadas.includes(k) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div></fieldset>`;
  }
  if (q.tipo === 'data') return `<label class="ana-item">${rot}<input type="date" value="${esc(v)}" data-act="anaresp" data-q="${q.id}"></label>`;
  return `<label class="ana-item">${rot}<textarea rows="2" maxlength="${ANAMNESE_TEXTO_MAX}" data-act="anaresp" data-q="${q.id}" placeholder="Sua resposta">${esc(v)}</textarea></label>`;
}

// A casada fica sempre na página, escondida até a resposta de cima abrir (mudancas.anaresp mostra e esconde sem redesenhar).
const fichaEdicao = (perguntas, R) => `<div class="ana-lista">${gruposAnamnese(perguntas).map(({ q, casadas }, i) => `<div class="ana-bloco">${campoAnamnese(q, `${i + 1}. `, R[q.id] || '')}${casadas.map((c) =>
  `<div class="ana-casada" data-casada="${c.id}" ${perguntaAberta(c, perguntas, R) ? '' : 'hidden'}>${campoAnamnese(c, '', R[c.id] || '')}</div>`).join('')}</div>`).join('')}</div>`;

// Só leitura: a casada aparece se a resposta de cima abre ou se há algo escrito nela.
function fichaLeitura(perguntas, R) {
  const linha = (q, num, cls = '') => {
    const v = valorAnamnese(q, R[q.id]);
    return `<div class="ana-lin${cls}"><dt>${num}${esc(q.texto)}</dt><dd>${v ? esc(v) : q.obrigatoria === false ? '<span class="muted">—</span>' : '<span class="pf-falta">Falta preencher</span>'}</dd></div>`;
  };
  return `<dl class="ana-ficha">${gruposAnamnese(perguntas).map(({ q, casadas }, i) => linha(q, `${i + 1}. `)
    + casadas.filter((c) => temResposta(c, R[c.id]) || perguntaAberta(c, perguntas, R)).map((c) => linha(c, '', ' casada')).join('')).join('')}</dl>`;
}

function andamento(perguntas, R) {
  const xs = obrigatoriasAnamnese(perguntas, R);
  const n = xs.filter((q) => temResposta(q, R[q.id])).length;
  return `<span>${n} de ${xs.length} obrigatórias respondidas</span><progress max="${xs.length || 1}" value="${n}" aria-hidden="true"></progress>`;
}

// Autorização da pessoa: marcada uma vez na edição; depois, só a data e o Retirar.
const dataBR = (iso) => new Date(iso).toLocaleDateString('pt-BR');
function blocoConsentimento(ed) {
  const c = estado.anamnese.consentimento;
  if (consentiu(c)) return `<div class="ana-cons"><p>✓ Você autorizou a casa a guardar esta ficha em ${dataBR(c.em)}.</p>${ed ? '' : '<button class="btn link small" data-act="anaretirar">Retirar a autorização</button>'}</div>`;
  if (!ed) return '<div class="ana-cons falta"><p><b>Falta a sua autorização</b> para a casa guardar esta ficha. Toque em Editar para ler e marcar.</p></div>';
  return `<label class="ana-cons falta"><input type="checkbox" data-act="anaconsentir" ${U().anaConsente ? 'checked' : ''}><span>${esc(textoConsentimento())}</span></label>`;
}

export function cardAnamnese() {
  const A = estado.anamnese;
  if (A?.visivel === false && !admin()) return null;
  if (!A || A.erro) return { k: 'anamnese', titulo: 'Anamnese', resumo: A?.erro ? 'Não carregou' : 'Carregando…', selo: '', corpo: () => `<p class="muted" style="margin:0">${A?.erro ? esc(A.erro) : 'Carregando…'}</p>` };
  const minhas = minhasRespostas();
  const ok = consentiu(A.consentimento) && anamnesePreenchida(A.perguntas, minhas);
  const ed = !!U().anaEdit;
  const vals = ed ? U().anaRasc || {} : minhas;
  return { k: 'anamnese', titulo: 'Anamnese', resumo: 'Ficha para apoio em emergências', selo: A.perguntas.length ? selo(ok ? true : 'apreencher') : '', corpo: () => (!A.perguntas.length
    ? '<p class="muted" style="margin:0">Nenhuma pergunta cadastrada ainda.</p>'
    : `<p class="ana-instr">Contém dados pessoais e de saúde: só você e os administradores do Perfil veem as respostas.${ed ? ' As perguntas com <b class="ana-obrig">*</b> são obrigatórias.' : ''}</p>
      <div class="ana-topo"><div class="ana-and" id="ana-and">${andamento(A.perguntas, vals)}</div>${ed ? '' : '<button class="btn small" data-act="anaeditar">Editar</button>'}</div>
      ${ed ? `${fichaEdicao(A.perguntas, vals)}
      ${blocoConsentimento(true)}
      <div class="pf-bts ana-bts"><button class="btn" data-act="anacancelar">Cancelar</button><button class="btn primary" data-act="anasalvar">Salvar</button></div>` : `${blocoConsentimento(false)}${fichaLeitura(A.perguntas, vals)}`}`) };
}

const consentimentoDe = (pessoaId) => (estado.anamnese.consentimentos || []).find((c) => c.pessoaId === pessoaId);
const situacaoConsentimento = (c) => `<p class="ana-instr">${consentiu(c) ? `Autorizou a casa a guardar a ficha em ${dataBR(c.em)}.` : '<span class="pf-falta">Ainda não autorizou a casa a guardar a ficha.</span>'}</p>`;

// Anamnese de outra pessoa (admin): as respostas dela, travadas, sem Editar.
export function cardAnamneseDe(x) {
  const A = estado.anamnese;
  if (!A || A.erro) return { k: 'anamnese', titulo: 'Anamnese', resumo: A?.erro ? 'Não carregou' : 'Carregando…', selo: '', corpo: () => `<p class="muted" style="margin:0">${A?.erro ? esc(A.erro) : 'Carregando…'}</p>` };
  const R = respostasComPerfil(A.perguntas, respostasPorPessoa(A.todas)[x.pessoaId], infoDe(x));
  const c = consentimentoDe(x.pessoaId);
  return { k: 'anamnese', titulo: 'Anamnese', resumo: 'Só visualização', selo: A.perguntas.length ? selo(consentiu(c) && anamnesePreenchida(A.perguntas, R) ? true : 'apreencher') : '', corpo: () => (!A.perguntas.length
    ? '<p class="muted" style="margin:0">Nenhuma pergunta cadastrada ainda.</p>'
    : situacaoConsentimento(c) + fichaLeitura(A.perguntas, R)) };
}

// Os valores que estão na tela (antes de abrir a janela de Salvar).
function lerAnamneseTela() {
  const r = { ...(U().anaRasc || {}) };
  document.querySelectorAll('.ana-lista textarea[data-q], .ana-lista input[type=date][data-q]').forEach((t) => { r[t.dataset.q] = t.value; });
  document.querySelectorAll('.ana-lista input[type=radio][data-q]:checked').forEach((t) => { r[t.dataset.q] = t.value; });
  const multiplas = new Map();
  document.querySelectorAll('.ana-lista [data-multipla]').forEach((grupo) => {
    multiplas.set(grupo.dataset.multipla,
      [...grupo.querySelectorAll('input[type=checkbox]:checked')].map((t) => t.value));
  });
  multiplas.forEach((xs, id) => { r[id] = xs; });
  return r;
}

// O que vem do Perfil não é gravado de novo aqui (a sugestão do contato só grava se a pessoa mudou o texto).
function respostasParaGravar(perguntas, r) {
  const info = minhaInfo();
  return Object.fromEntries(perguntas.filter((q) => !travadaPeloPerfil(q, info))
    .map((q) => [q.id, q.doPerfil && r[q.id] === valorDoPerfil(q, info) ? '' : r[q.id] || '']));
}

export function janelaAnamnese() {
  const c = U().anaConf;
  if (!c) return '';
  const [t, txt, bt] = c === 'retirar'
    ? ['Retirar a autorização?', 'Todas as suas respostas da Anamnese serão apagadas agora. Não dá para desfazer. Os dados do Perfil continuam.', 'Retirar e apagar']
    : c === 'editar'
    ? ['Editar a anamnese?', 'Os campos ficam liberados para alterar. Nada muda até tocar em Salvar.', 'Editar']
    : ['Salvar as respostas?', 'As respostas da sua anamnese serão gravadas.', 'Salvar'];
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="ana-t"><div class="modal">
    <h3 id="ana-t">${t}</h3><p style="margin:0">${txt}</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="anaconfnao">Cancelar</button><button class="btn ${c === 'retirar' ? 'danger' : 'primary'}" data-act="anaconfsim">${bt}</button></div>
  </div></div>`;
}

// ---------- cadastro das perguntas (admin) ----------
const rotuloResposta = (q, k) => (q.tipo === 'simnao' ? Object.fromEntries(ANAMNESE_SIMNAO)[k] : String(k).replace(/\.$/, ''));
const abreCom = (pai, q) => (q.quando || []).map((k) => rotuloResposta(pai, k)).join(' ou ');

// Rascunho do formulário (nova ou edição), em U().anaForm: sobrevive ao redesenho da tela.
function abrirForm(q) {
  const casada = q && estado.anamnese.perguntas.find((x) => x.dependeDe === q.id);
  U().anaForm = q
    ? { id: q.id, texto: q.texto, tipo: q.tipo, obrigatoria: q.obrigatoria !== false, dependeDe: q.dependeDe || '', doPerfil: q.doPerfil || '', temCasada: !!casada, casa: !!casada, casadaTexto: casada?.texto || '', quando: casada?.quando || quandoPadrao(q) }
    : { id: '', texto: '', tipo: 'texto', obrigatoria: true, doPerfil: '', casa: false, casadaTexto: '', quando: ['sim'] };
  estado.confirm = null;
  avisar();
  document.getElementById('ana-texto')?.focus();
}

function formPergunta() {
  const F = U().anaForm;
  const A = estado.anamnese;
  const q = { tipo: F.tipo, opcoes: A.perguntas.find((x) => x.id === F.id)?.opcoes || [] };
  const respostas = F.dependeDe ? [] : respostasQueAbrem(q);
  // Descrição já cadastrada: pode passar a depender de uma pergunta de escolha que ainda não abre outro campo.
  const pais = F.id && F.tipo === 'texto'
    ? A.perguntas.filter((x) => !x.dependeDe && respostasQueAbrem(x).length && !A.perguntas.some((y) => y.dependeDe === x.id && y.id !== F.id)) : [];
  const curto = (t) => (t.length > 60 ? `${t.slice(0, 58)}…` : t);
  return `<div class="ana-nova">
    <b>${F.id ? 'Editar pergunta' : 'Nova pergunta'}</b>
    <label class="field">Pergunta<textarea id="ana-texto" rows="2" maxlength="${ANAMNESE_PERGUNTA_MAX}" data-act="anaform" data-k="texto" placeholder="Ex.: Tem alguma alergia?">${esc(F.texto)}</textarea></label>
    ${F.id ? `<p class="ana-instr">Resposta: <b>${ANAMNESE_TIPO_LABEL[F.tipo]}</b>. Para mudar o tipo, exclua e cadastre de novo.</p>`
    : `<fieldset class="ana-item"><legend class="ana-rot">Tipo da resposta</legend><div class="ana-ops sn">${ANAMNESE_TIPOS.map(([k, l]) => `<label class="ana-op"><input type="radio" name="ana-tipo" value="${k}" data-act="anaform" data-k="tipo" ${F.tipo === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>`}
    ${pais.length ? `<label class="field">Aparece<select data-act="anaform" data-k="dependeDe"><option value="">Sempre</option>${pais.map((p) => `<option value="${p.id}" ${F.dependeDe === p.id ? 'selected' : ''}>Conforme a resposta de: ${esc(curto(p.texto))}</option>`).join('')}</select></label>` : ''}
    ${!F.dependeDe && camposDoPerfil(F.tipo).length ? `<label class="field">Usar a resposta do Perfil<select data-act="anaform" data-k="doPerfil"><option value="">Não, a pessoa responde aqui</option>${camposDoPerfil(F.tipo).map(([k, l]) => `<option value="${k}" ${F.doPerfil === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
    <label class="of-sw"><input type="checkbox" role="switch" data-act="anaform" data-k="obrigatoria" ${F.obrigatoria ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span>Resposta obrigatória</label>
    ${respostas.length ? `${F.temCasada ? '' : `<label class="of-sw"><input type="checkbox" role="switch" data-act="anaform" data-k="casa" ${F.casa ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span>Abrir um campo de descrição conforme a resposta</label>`}
    ${F.casa ? `<div class="ana-casada">
      <fieldset class="ana-item"><legend class="ana-rot">Abre quando responder</legend><div class="ana-ops${F.tipo === 'simnao' ? ' sn' : ''}">${respostas.map((k) => `<label class="ana-op"><input type="checkbox" value="${esc(k)}" data-act="anaform" data-k="quando" ${F.quando.includes(k) ? 'checked' : ''}><span>${esc(rotuloResposta(q, k))}</span></label>`).join('')}</div></fieldset>
      <label class="field">Pergunta da descrição<input type="text" id="ana-casada-texto" maxlength="${ANAMNESE_PERGUNTA_MAX}" data-act="anaform" data-k="casadaTexto" placeholder="Ex.: Qual?" autocomplete="off" value="${esc(F.casadaTexto)}"></label>
    </div>` : ''}` : ''}
    <div class="pf-bts"><button class="btn" data-act="anaformcancelar">Cancelar</button><button class="btn primary" data-act="anaformsalvar">Salvar</button></div></div>`;
}

function acoesPergunta(q, casadas, A) {
  if (estado.confirm !== 'anaq:' + q.id) {
    return `<span class="ana-acoes"><button class="btn small" data-act="anaeditarpergunta" data-id="${q.id}">Editar</button><button class="btn small danger" data-act="askdel" data-k="anaq:${q.id}">Excluir</button></span>`;
  }
  const ids = [q.id, ...casadas.map((c) => c.id)];
  const n = new Set((A.todas || []).filter((r) => ids.includes(r.perguntaId)).map((r) => r.pessoaId)).size;
  return `<div class="ana-conf"><p>Excluir esta pergunta${casadas.length ? ' e o campo que ela abre' : ''}? ${n ? `As respostas de <b>${n} ${n === 1 ? 'pessoa' : 'pessoas'}</b> serão apagadas.` : 'Ninguém respondeu ainda.'}</p>
    <div class="pf-bts"><button class="btn" data-act="anaexcluirnao">Cancelar</button><button class="btn danger" data-act="anaexcluir" data-id="${q.id}">Excluir</button></div></div>`;
}

function listaPerguntas(A) {
  const u = U();
  const grupos = gruposAnamnese(A.perguntas);
  if (!grupos.length) return '<p class="muted" style="margin:0;font-size:.88rem">Nenhuma pergunta ainda.</p>';
  const etiqueta = (q) => `<span class="tag">${ANAMNESE_TIPO_LABEL[q.tipo] || 'Descrição'}${q.obrigatoria === false ? ' · opcional' : ''}${q.doPerfil ? ' · do Perfil' : ''}</span>`;
  const filha = (pai, c) => (u.anaForm?.id === c.id ? `<div class="ana-casada ana-editando">${formPergunta()}</div>`
    : `<div class="ana-casada"><span class="ana-se">Se responder ${esc(abreCom(pai, c))}</span><span class="ana-perg-t">${esc(c.texto)}</span>${etiqueta(c)}<div class="ana-perg-b">${acoesPergunta(c, [], A)}</div></div>`);
  return `<ol class="ana-perg">${grupos.map(({ q, casadas }, i) => `<li data-pergunta-id="${q.id}">${u.anaForm?.id === q.id ? `<div class="ana-editando">${formPergunta()}</div>`
    : `<span class="ana-perg-t">${i + 1}. ${esc(q.texto)}</span>${etiqueta(q)}
      <div class="ana-perg-b"><span class="ana-ordem"><button type="button" class="ana-mover" data-act="anamover" data-id="${q.id}" data-direcao="-1" aria-label="Mover pergunta ${i + 1} para cima" title="Mover para cima" ${i === 0 || u.anaReordenando ? 'disabled' : ''}>↑</button>
        <button type="button" class="ana-mover" data-act="anamover" data-id="${q.id}" data-direcao="1" aria-label="Mover pergunta ${i + 1} para baixo" title="Mover para baixo" ${i === grupos.length - 1 || u.anaReordenando ? 'disabled' : ''}>↓</button>
        <button type="button" class="ana-arrastar" data-ana-arrastar aria-label="Arrastar para reordenar" title="Arraste para reordenar">⠿</button></span>${acoesPergunta(q, casadas, A)}</div>
      ${casadas.map((c) => filha(q, c)).join('')}`}</li>`).join('')}</ol>`;
}

// Admin: % de quem já preencheu, as respostas de uma pessoa, o arquivo com todas (WhatsApp) e o cadastro das perguntas.
// Bloco Anamnese do admin (moldura ADMIN PERFIL): o resumo vai no título do bloco; corpo() é o conteúdo.
export function anamneseAdmin(todos) {
  const A = estado.anamnese;
  if (!A || A.erro) return null;
  const gravadas = respostasPorPessoa(A.todas);
  const R = Object.fromEntries(todos.map((x) => [x.pessoaId, respostasComPerfil(A.perguntas, gravadas[x.pessoaId], infoDe(x))]));
  const completa = (x) => consentiu(consentimentoDe(x.pessoaId)) && anamnesePreenchida(A.perguntas, R[x.pessoaId]);
  const responderam = todos.filter(completa);
  const faltam = todos.filter((x) => !completa(x));
  const pct = todos.length && A.perguntas.length ? Math.round((responderam.length / todos.length) * 100) : 0;
  const u = U();
  const x = todos.find((t) => t.pessoaId === u.anaPessoa);
  const grupoAberto = u.anamneseGrupo;
  const listaAberta = grupoAberto === 'responderam' ? responderam : grupoAberto === 'faltam' ? faltam : null;
  const tituloLista = grupoAberto === 'responderam' ? 'Responderam' : 'Ainda não responderam';
  return { pct, n: responderam.length, total: todos.length, corpo: () => `
    <div class="ana-adm-blocos">
    <section class="ana-adm-bloco">
      <div class="ana-adm-bloco-titulo">Acompanhamento</div>
      <label class="of-sw ana-vis-toggle"><input type="checkbox" role="switch" data-act="anavisibilidade" ${A.visivel !== false ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span>Exibir bloco para usuários</label>
      <div class="pf-of-totais pf-resp-totais" aria-label="Status das respostas da anamnese">
        <button class="pf-of-total pf-resp-total fn-respondeu${grupoAberto === 'responderam' ? ' selecionado' : ''}" type="button" data-act="pfanamnese" data-grupo="responderam" aria-expanded="${grupoAberto === 'responderam'}" aria-label="Responderam à anamnese: ${responderam.length} pessoas"${responderam.length ? '' : ' disabled'}><b>${responderam.length}</b><span>Responderam</span></button>
        <button class="pf-of-total pf-resp-total fn-faltam${grupoAberto === 'faltam' ? ' selecionado' : ''}" type="button" data-act="pfanamnese" data-grupo="faltam" aria-expanded="${grupoAberto === 'faltam'}" aria-label="Faltam responder à anamnese: ${faltam.length} pessoas"${faltam.length ? '' : ' disabled'}><b>${faltam.length}</b><span>Faltam</span></button>
      </div>
      ${listaAberta ? `<div class="pf-grupo"><div class="pf-gt">${tituloLista}<span class="count">${listaAberta.length}</span></div><ul class="pf-lista">${listaAberta.map((p) => `<li>${esc(p.nome)}</li>`).join('')}</ul></div>` : ''}
    </section>
    <section class="ana-adm-bloco">
      <div class="ana-adm-bloco-titulo">Respostas individuais</div>
      <label class="field">Ver as respostas de<select data-act="anapessoa" aria-label="De quem são as respostas">
        <option value="">— escolha a pessoa —</option>
        ${todos.map((t) => `<option value="${t.pessoaId}" ${t.pessoaId === u.anaPessoa ? 'selected' : ''}>${esc(t.nome)}${completa(t) ? ' ✓' : ''}</option>`).join('')}</select></label>
      ${x ? situacaoConsentimento(consentimentoDe(x.pessoaId)) + fichaLeitura(A.perguntas, R[x.pessoaId] || {}) : ''}
      <button class="btn" data-act="anacompartilhar"><span aria-hidden="true">📄</span> Compartilhar todas as respostas (arquivo)</button>
      <p class="ana-instr">O arquivo contém informações pessoais e de saúde. Compartilhe apenas com pessoas autorizadas.</p>
    </section>
    <section class="ana-adm-bloco">
      <div class="ana-adm-h"><span class="ana-adm-bloco-titulo">Perguntas (${A.perguntas.length})</span>
        ${u.anaForm ? '' : '<button class="btn small primary" data-act="ananova"><span aria-hidden="true">＋</span> Adicionar pergunta</button>'}</div>
      ${u.anaForm && !u.anaForm.id ? formPergunta() : ''}
      <button class="btn" type="button" data-act="anaperguntas" aria-expanded="${!!u.anamneseAdminAberta}" aria-controls="ana-adm-conteudo">${u.anamneseAdminAberta ? 'Ocultar perguntas' : 'Ver, editar e excluir perguntas'}</button>
      <div id="ana-adm-conteudo" ${u.anamneseAdminAberta ? '' : 'hidden'}>${listaPerguntas(A)}</div>
    </section>
    </div>` };
}

// ids: só as perguntas de cima, na ordem da tela; cada casada vai junto da sua.
export async function salvarOrdemAnamnese(principais) {
  const grupos = new Map(gruposAnamnese(estado.anamnese.perguntas).map(({ q, casadas }) => [q.id, [q.id, ...casadas.map((c) => c.id)]]));
  const ids = principais.flatMap((id) => grupos.get(id) || []);
  if (await acaoAnamnese('reordenar', { ids })) toast('Ordem das perguntas atualizada.');
}

export const cliquesAnamnese = {
  // Anamnese (pessoa): Editar e Salvar abrem a janela de confirmação.
  anaeditar() { U().anaConf = 'editar'; avisar(); },
  anaretirar() { U().anaConf = 'retirar'; avisar(); },
  anasalvar() {
    U().anaRasc = lerAnamneseTela();
    if (!consentiu(estado.anamnese.consentimento) && !U().anaConsente) {
      toast('Marque a autorização, no fim da ficha, para salvar.');
      document.querySelector('.ana-cons')?.scrollIntoView({ block: 'center' });
      return;
    }
    U().anaConf = 'salvar'; avisar();
  },
  anacancelar() { U().anaEdit = false; U().anaRasc = null; U().anaConsente = false; avisar(); },
  anaconfnao() { U().anaConf = null; avisar(); },
  async anaconfsim() {
    const u = U();
    const A = estado.anamnese;
    if (u.anaConf === 'editar') {
      u.anaConf = null; u.anaEdit = true; u.anaConsente = false; u.anaRasc = minhasRespostas(); u.abertos.anamnese = true;
      avisar();
      return;
    }
    if (u.anaConf === 'retirar') {
      u.anaConf = null;
      if (await acaoAnamnese('retirarConsentimento')) toast('Autorização retirada e respostas apagadas.');
      return;
    }
    u.anaConf = null;
    const r = u.anaRasc || {};
    if (await acaoAnamnese('responder', { respostas: respostasParaGravar(A.perguntas, r), ...(u.anaConsente ? { consentimento: true } : {}) })) {
      u.anaEdit = false; u.anaRasc = null;
      toast('Anamnese salva.');
      avisar();
    }
  },
  // Anamnese (admin): perguntas, respostas de uma pessoa e o arquivo para o WhatsApp.
  ananova() { abrirForm(null); },
  anaeditarpergunta(el) { abrirForm(estado.anamnese.perguntas.find((q) => q.id === el.dataset.id)); },
  anaformcancelar() { U().anaForm = null; avisar(); },
  async anaformsalvar() {
    const F = U().anaForm;
    const limpo = (v) => String(v || '').replace(/\s+/g, ' ').trim();
    const texto = limpo(document.getElementById('ana-texto')?.value ?? F.texto);
    if (!texto) { toast('Escreva a pergunta.'); return; }
    const dados = { texto, obrigatoria: F.obrigatoria };
    if (camposDoPerfil(F.tipo).length) dados.doPerfil = F.dependeDe ? null : F.doPerfil || null;
    if (F.casa && F.tipo !== 'texto') {
      dados.casada = { texto: limpo(document.getElementById('ana-casada-texto')?.value ?? F.casadaTexto), quando: F.quando };
      if (!F.quando.length) { toast('Escolha com qual resposta o campo de descrição abre.'); return; }
      if (!dados.casada.texto) { toast('Escreva a pergunta da descrição.'); return; }
    }
    if (F.id) {
      const antes = estado.anamnese.perguntas.find((q) => q.id === F.id)?.dependeDe || '';
      if (F.dependeDe !== antes) dados.dependeDe = F.dependeDe || null;
    }
    if (await acaoAnamnese(F.id ? 'editarPergunta' : 'pergunta', F.id ? { id: F.id, ...dados } : { tipo: F.tipo, ...dados })) {
      U().anaForm = null;
      U().anamneseAdminAberta = true;
      toast(F.id ? 'Pergunta atualizada.' : 'Pergunta adicionada.');
      avisar();
    }
  },
  anaexcluirnao() { estado.confirm = null; avisar(); },
  async anamover(el) {
    if (U().anaReordenando) return;
    const perguntas = gruposAnamnese(estado.anamnese?.perguntas || []).map((g) => g.q);
    const origem = perguntas.findIndex((q) => q.id === el.dataset.id);
    const destino = origem + Number(el.dataset.direcao);
    if (origem < 0 || destino < 0 || destino >= perguntas.length) return;
    const ids = perguntas.map((q) => q.id);
    [ids[origem], ids[destino]] = [ids[destino], ids[origem]];
    U().anaReordenando = true;
    avisar();
    try { await salvarOrdemAnamnese(ids); }
    finally { U().anaReordenando = false; avisar(); }
  },
  async anaexcluir(el) { estado.confirm = null; if (await acaoAnamnese('excluirPergunta', { id: el.dataset.id })) toast('Pergunta excluída.'); },
  // Um arquivo de texto com as respostas de todos: o celular oferece o WhatsApp; sem isso, baixa o arquivo.
  async anacompartilhar() {
    const A = estado.anamnese;
    const pessoas = (estado.perfil.todos || []).map((t) => ({ id: t.pessoaId, nome: t.nome }));
    // Quem só tem o Perfil preenchido fica de fora: não respondeu a Anamnese.
    const gravadas = respostasPorPessoa(A.todas);
    const R = Object.fromEntries((estado.perfil.todos || []).filter((t) => gravadas[t.pessoaId])
      .map((t) => [t.pessoaId, respostasComPerfil(A.perguntas, gravadas[t.pessoaId], infoDe(t))]));
    const txt = textoAnamnese(A.perguntas, pessoas, R, hoje());
    const nome = `anamnese-${hoje()}.txt`;
    try {
      const f = new File([txt], nome, { type: 'text/plain' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Anamnese' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    baixar(new Blob([txt], { type: 'text/plain' }), nome);
    toast('Arquivo baixado: anexe no WhatsApp.');
  },
  anaperguntas() {
    U().anamneseAdminAberta = !U().anamneseAdminAberta;
    avisar();
  },
};

export const mudancasAnamnese = {
  async anavisibilidade(t) {
    if (await acaoAnamnese('visibilidade', { visivel: t.checked })) {
      toast(t.checked ? 'Anamnese exibida para os usuários.' : 'Anamnese ocultada dos usuários.');
    }
  },
  // Anamnese: guarda o que foi escolhido/digitado (sem redesenhar).
  anaresp(t) {
    if (!U().anaEdit) return;
    const r = (U().anaRasc ||= {});
    if (t.type === 'checkbox') {
      r[t.dataset.q] = [...document.querySelectorAll(`.ana-lista input[type=checkbox][data-q="${t.dataset.q}"]:checked`)].map((x) => x.value);
    } else r[t.dataset.q] = t.value;
    const { perguntas } = estado.anamnese;
    document.querySelectorAll('.ana-lista [data-casada]').forEach((d) => {
      d.hidden = !perguntaAberta(perguntas.find((q) => q.id === d.dataset.casada), perguntas, r);
    });
    const and = document.getElementById('ana-and');
    if (and) and.innerHTML = andamento(perguntas, r);
  },
  // Formulário da pergunta: só o que muda os campos à vista redesenha.
  anaform(t) {
    const F = U().anaForm;
    const { k } = t.dataset;
    if (k === 'quando') F.quando = t.checked ? [...F.quando, t.value] : F.quando.filter((x) => x !== t.value);
    else F[k] = t.type === 'checkbox' ? t.checked : t.value;
    if (k === 'tipo' || k === 'casa' || k === 'dependeDe') avisar();
  },
  anaconsentir(t) { U().anaConsente = t.checked; },
  anapessoa(t) { U().anaPessoa = t.value; avisar(); },
};
