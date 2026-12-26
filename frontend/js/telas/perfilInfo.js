// Perfil: Informações (leitura e edição), foto e CPF (mascarado, Mostrar/Alterar).

import { lerNascimento, nascimentoBR, telefoneBR, soNumeros, emailValido, cpfValido, cpfBR } from '/shared/perfil.js';
import { estado, pode, avisar, carregarFoto, salvarFoto, salvarInfoDe, lerCpf, salvarCpf } from '../estado.js';
import { esc, toast, iniciais } from '../util.js';
import { abrirImagem, base64 } from '../foto.js';
import { U, admin, soAluno, naCorrente, podeEditarInfo } from './perfilComum.js';

// Foto da pessoa no canto do bloco Informações: a própria pessoa troca ou tira; o admin, de qualquer um.
// Editando: mostra a foto escolhida, que só é gravada no Salvar.
export function blocoFoto(pessoaId, nome, editando) {
  if (!pessoaId) return '';
  const F = estado.fotosPessoa;
  if (F[pessoaId] === undefined) carregarFoto(pessoaId);
  const rasc = editando ? U().infoFoto : undefined;
  const url = rasc ? (rasc.b64 ? 'data:image/jpeg;base64,' + rasc.b64 : '') : F[pessoaId];
  const img = url ? `<img src="${url}" alt="Foto de ${esc(nome)}">` : `<span aria-hidden="true">${esc(iniciais(nome))}</span>`;
  return `<div class="pf-foto">
    ${url && !editando ? `<button type="button" class="pf-foto-img" data-act="pffotover" data-id="${pessoaId}" data-nome="${esc(nome)}" aria-label="Ver a foto de ${esc(nome)}">${img}</button>`
      : `<div class="pf-foto-img">${img}</div>`}
    ${editando ? `<label class="btn small pf-foto-bt">📷 ${url ? 'Trocar' : 'Pôr foto'}<input type="file" accept="image/*" data-act="pffoto" hidden></label>
    ${url ? '<button type="button" class="btn link pf-foto-tirar" data-act="pftirafoto">Remover</button>' : ''}` : ''}
  </div>`;
}

// Foto ampliada (tocar na foto do perfil); tocar em qualquer lugar fecha.
export function janelaFoto() {
  const v = U().fotoVer;
  const url = v && estado.fotosPessoa[v.id];
  if (!url) return '';
  return `<div class="modal-fundo foto-fundo" data-act="pffotofechar" role="dialog" aria-modal="true" aria-label="Foto de ${esc(v.nome)}"><div class="foto-grande">
    <img src="${url}" alt="Foto de ${esc(v.nome)}"><b>${esc(v.nome)}</b></div></div>`;
}

// A foto vira um quadrado de 320 px (corta o centro), em JPEG: fica pequena para o banco.
async function reduzirFoto(arquivo) {
  const img = await abrirImagem(arquivo);
  const lado = Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = c.height = 320;
  c.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 320, 320);
  return base64(await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82)));
}

function normalizarBusca(texto) {
  return String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR');
}

function pessoaDoBloco(eu) {
  const id = naCorrente() ? estado.infoPessoa || '' : eu?.pessoaId || '';
  if (!id) return null;
  if (id === eu?.pessoaId) return { pessoaId: id, nome: eu.nome, info: eu.perfil.info || {}, propria: true };
  const t = admin() ? estado.perfil.todos.find((x) => x.pessoaId === id) : null;
  if (t) return { pessoaId: id, nome: t.nome, info: t.perfil.info || {} };
  const c = (estado.perfil.contatos || []).find((x) => x.pessoaId === id);
  return c ? { pessoaId: id, nome: c.nome, info: { contatoNome: c.contatoNome, contatoTelefone: c.contatoTelefone }, parcial: true } : null;
}

// Bloco Informações: a pessoa no combo; os campos só abrem em Editar e só gravam em Salvar (depois de confirmar).
export function cardInfo(eu) {
  const contatos = estado.perfil.contatos || [];
  if (!eu && !contatos.length) return '';
  const x = pessoaDoBloco(eu);
  const u = U();
  const editando = !!x && u.infoEdit === x.pessoaId;
  const I = x?.info || {};
  const atual = { nome: x?.parcial ? x.nome : I.nome, nascimento: nascimentoBR(I.nascimento), celular: telefoneBR(I.celular), email: I.email, contatoNome: I.contatoNome, contatoTelefone: telefoneBR(I.contatoTelefone) };
  // Sem a data, a pessoa da corrente não entra nos avisos de aniversário (aluno não tem esses avisos).
  const vazio = (k) => (k === 'nascimento' && !soAluno() ? '<span class="pf-falta">Falta preencher</span>' : '<span class="muted">—</span>');
  // Fora da edição: rótulo e valor (vazio, "—"); em Editar, os campos.
  const campo = (k, rotulo, attrs, dica, cls = '') => (editando
    ? `<label class="field pf-info-c${cls}">${rotulo}<input id="pf-i-${k}" data-act="pfinfo" data-k="${k}" ${attrs} placeholder="${esc(dica)}" value="${esc(u.infoRasc[k] || '')}"></label>`
    : `<div class="pf-lin"><span>${rotulo}</span>${atual[k] ? `<span>${esc(atual[k])}</span>` : vazio(k)}</div>`);
  const sv = estado.perfilSalvo;
  const sel = x?.pessoaId || '';
  const busca = normalizarBusca(u.infoBusca || '');
  const pessoas = contatos.filter((t) => t.pessoaId === sel || normalizarBusca(t.nome).includes(busca));
  const numeroContato = soNumeros(I.contatoTelefone || '');
  const escolha = `<div class="pf-info-escolha">
      <label class="field">Pessoa<select id="info-pessoa" data-act="infopessoa" aria-label="De quem são as informações" ${editando ? 'disabled' : ''}>
        ${x ? '' : '<option value="">— escolha a pessoa —</option>'}
        ${pessoas.map((t) => `<option value="${t.pessoaId}" ${t.pessoaId === sel ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>
      <button class="btn pf-info-busca-bt" type="button" data-act="infobusca" aria-label="Buscar pessoa" title="Buscar pessoa" ${editando ? 'disabled' : ''}>🔍</button>
    </div>
    <label class="pf-info-busca" id="info-busca" ${u.infoBuscaVisivel ? '' : 'hidden'}><span aria-hidden="true">🔍</span><input type="search" id="info-pessoa-busca" placeholder="Buscar pelo nome" aria-label="Buscar pessoa" value="${esc(u.infoBusca || '')}"></label>`;
  const btEditar = x && podeEditarInfo(x) && !editando ? '<button class="btn small" data-act="pfinfoeditar">Editar</button>' : '';
  const cabeca = `<div class="grp-h"><h2>Informações</h2><span class="pf-info-h"><span id="pf-salvo" class="pf-salvo ${sv || ''}">${sv === 'salvando' ? 'Salvando…' : sv === 'salvo' ? '✓ Salvo' : sv === 'erro' ? 'Não salvou' : ''}</span>${btEditar}</span></div>`;
  // Na sub-aba Corrente: o combo para escolher a pessoa (o próprio perfil fica no Meu perfil).
  const combo = naCorrente() && !soAluno();
  if (!x) return combo ? `<div class="card pf-info-card"><div class="grp-h"><h2>${admin() ? 'Ver o perfil de alguém' : 'Contato de alguém'}</h2></div>${escolha}<p class="muted" style="margin:0;font-size:.88rem">${admin() ? 'Abre as informações, os orixás e guias, os guias de atendimento e a anamnese da pessoa.' : 'Mostra a pessoa para contato de alguém da corrente.'}</p></div>` : '';
  return `${combo ? `<div class="card pf-info-card pf-escolha-card"><div class="grp-h"><h2>${admin() ? 'Ver o perfil de alguém' : 'Contato de alguém'}</h2></div>${escolha}</div>` : ''}<div class="card pf-info-card" id="pf-info">${cabeca}
    <div class="pf-info-sec"><div class="pf-dados"><div class="pf-info pf-info-1">
      ${campo('nome', 'Nome completo', 'type="text" maxlength="80" autocomplete="name"', x.nome, ' inteiro')}
      ${x.parcial ? '' : campo('nascimento', 'Data de nascimento', 'type="text" inputmode="numeric" maxlength="10" data-mascara="data" autocomplete="bday"', '31/10/1990')}
      ${x.parcial ? '' : campo('celular', 'Celular', 'type="tel" inputmode="numeric" maxlength="15" data-mascara="tel" autocomplete="tel"', '(11) 91234-5678')}
      ${x.parcial ? '' : campo('email', 'E-mail', 'type="email" inputmode="email" maxlength="120" autocomplete="email"', 'nome@exemplo.com', ' inteiro')}
    </div>${editando || !x.propria ? blocoFoto(x.pessoaId, x.nome, editando) : ''}</div></div>
    ${blocoCpf(x)}
    <div class="pf-info-sec pf-info-contato"><h3>Pessoa para contato</h3><div class="pf-info">
      ${campo('contatoNome', 'Nome', 'type="text" maxlength="80"', 'Quem chamar')}
      ${campo('contatoTelefone', 'Telefone', 'type="tel" inputmode="numeric" maxlength="15" data-mascara="tel"', '(11) 91234-5678')}
    </div>${!editando && !x.propria && numeroContato ? `<a class="btn small pf-ligar" href="tel:${numeroContato}"><span aria-hidden="true">📞</span> Ligar</a>` : ''}</div>
    ${editando ? `<div class="pf-bts">
      <button class="btn" data-act="pfinfocancelar">Cancelar</button>
      <button class="btn primary" data-act="pfinfosalvar">Salvar</button>
    </div>` : ''}</div>`;
}

// ---------- CPF (dado sensível) ----------
// Só a própria pessoa e o admin root (o servidor confere). Fica fora do estado e do bloco Editar:
// a tela recebe só o número mascarado; o inteiro vem em Mostrar e some sozinho em 30 s.
export const C = { pessoaId: '', dados: undefined, cpf: '', timer: 0, editando: false, rasc: '', conf: false, ocupado: false };

const MOSTRAR_MS = 30000;

const podeCpf = (x) => !!x && !x.parcial && !soAluno() && (x.propria || pode('usuarios:gerenciar'));

export const mascaraCpf = (v) => String(v).replace(/\D/g, '').slice(0, 11).replace(/^(\d{3})(\d{1,3})?(\d{1,3})?(\d{1,2})?$/, (_, a, b, c, d) => a + (b ? '.' + b : '') + (c ? '.' + c : '') + (d ? '-' + d : ''));

function esconderCpf() { clearTimeout(C.timer); C.cpf = ''; }

function resetCpf(pessoaId) { esconderCpf(); Object.assign(C, { pessoaId, dados: undefined, editando: false, rasc: '', conf: false, ocupado: false }); }

async function carregarCpf(pessoaId) {
  C.dados = null;
  const r = await lerCpf(pessoaId);
  if (C.pessoaId !== pessoaId) return;
  C.dados = r || { erro: true };
  avisar();
}

function blocoCpf(x) {
  if (!podeCpf(x)) return '';
  if (C.pessoaId !== x.pessoaId) resetCpf(x.pessoaId);
  if (C.dados === undefined) carregarCpf(x.pessoaId);
  const D = C.dados;
  const aviso = `<p class="muted pf-cpf-aviso">${x.propria ? 'Só você e o admin root veem.' : 'Só a pessoa e o admin root veem.'} Fica guardado cifrado.</p>`;
  let corpo;
  if (!D) corpo = '<span class="muted">Carregando…</span>';
  else if (D.erro) corpo = `<span class="muted">Não foi possível carregar.</span> <button type="button" class="btn small" data-act="pfcpftentar">Tentar de novo</button>`;
  else if (C.editando) {
    corpo = `<div class="pf-cpf-form">
      <label class="field">${D.tem ? 'Novo CPF' : 'CPF'}<input id="pf-cpf-in" data-act="pfcpf" type="text" inputmode="numeric" maxlength="14" autocomplete="off" spellcheck="false" placeholder="000.000.000-00" value="${esc(C.rasc)}"></label>
      <div class="pf-bts"><button type="button" class="btn" data-act="pfcpfcancelar" ${C.ocupado ? 'disabled' : ''}>✕ Cancelar</button>
      <button type="button" class="btn primary" data-act="pfcpfsalvar" ${C.ocupado ? 'disabled' : ''}>💾 Salvar</button></div>
      ${D.tem ? `<button type="button" class="btn link danger pf-cpf-remover" data-act="pfcpfremover" ${C.ocupado ? 'disabled' : ''}>Remover o CPF</button>` : ''}</div>`;
  } else {
    const valor = C.cpf ? `<b>${esc(cpfBR(C.cpf))}</b>` : D.tem ? `<b>${esc(D.mascarado)}</b>` : '<span class="muted">Não cadastrado</span>';
    corpo = `<div class="pf-cpf-l"><span class="pf-cpf-v">${valor}</span><span class="pf-cpf-bts">
      ${D.tem ? `<button type="button" class="btn small" data-act="${C.cpf ? 'pfcpfocultar' : 'pfcpfmostrar'}" ${C.ocupado ? 'disabled' : ''}>${C.cpf ? '🙈 Ocultar' : '👁 Mostrar'}</button>` : ''}
      <button type="button" class="btn small" data-act="pfcpfeditar">${D.tem ? '✏️ Alterar' : '＋ Cadastrar'}</button></span></div>`;
  }
  return `<div class="pf-info-sec pf-cpf"><h3><span aria-hidden="true">🔒</span> CPF</h3>${corpo}${aviso}</div>`;
}

export function janelaCpf() {
  if (!C.conf) return '';
  const x = pessoaDoBloco(estado.perfil.eu);
  const remover = C.conf === 'remover';
  const texto = remover ? `O CPF ${x?.propria ? 'guardado' : `de <b>${esc(x?.nome || '')}</b>`} será apagado.`
    : `Confira: <b>${esc(cpfBR(cpfValido(C.rasc)))}</b>${x?.propria ? '' : ` será o CPF de <b>${esc(x?.nome || '')}</b>`}.`;
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="pf-cpf-t"><div class="modal">
    <h3 id="pf-cpf-t">${remover ? 'Remover o CPF?' : 'Salvar o CPF?'}</h3><p style="margin:0">${texto}</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="pfcpfconfnao">Cancelar</button><button class="btn ${remover ? 'danger' : 'primary'}" data-act="pfcpfconfsim">Confirmar</button></div>
  </div></div>`;
}

export const cliquesCpf = {
  pfcpftentar() { C.dados = undefined; avisar(); },
  async pfcpfmostrar() {
    if (C.ocupado) return;
    C.ocupado = true; avisar();
    const id = C.pessoaId;
    const r = await lerCpf(id, true);
    C.ocupado = false;
    if (C.pessoaId !== id) return;
    if (r?.cpf) {
      esconderCpf();
      C.cpf = r.cpf;
      C.timer = setTimeout(() => { C.cpf = ''; avisar(); }, MOSTRAR_MS);
    }
    avisar();
  },
  pfcpfocultar() { esconderCpf(); avisar(); },
  pfcpfeditar() { esconderCpf(); Object.assign(C, { editando: true, rasc: '' }); avisar(); document.getElementById('pf-cpf-in')?.focus(); },
  pfcpfcancelar() { Object.assign(C, { editando: false, rasc: '' }); avisar(); },
  pfcpfsalvar() {
    if (!cpfValido(C.rasc)) { toast('CPF inválido. Confira os 11 números.'); return; }
    C.conf = 'salvar'; avisar();
  },
  pfcpfremover() { C.conf = 'remover'; avisar(); },
  pfcpfconfnao() { C.conf = false; avisar(); },
  async pfcpfconfsim() {
    const remover = C.conf === 'remover';
    const id = C.pessoaId;
    C.conf = false; C.ocupado = true; avisar();
    const r = await salvarCpf(id, remover ? '' : cpfValido(C.rasc));
    if (C.pessoaId !== id) return;
    C.ocupado = false;
    if (r) { Object.assign(C, { dados: r, editando: false, rasc: '' }); toast(remover ? 'CPF removido.' : 'CPF salvo.'); }
    avisar();
  },
};

// Rascunho de Editar, pronto para gravar; avisa e devolve null se algum campo estiver inválido.
function lerInfoRasc() {
  const r = U().infoRasc || {};
  const limpo = (k) => String(r[k] || '').replace(/\s+/g, ' ').trim();
  const nascimento = limpo('nascimento') ? lerNascimento(limpo('nascimento')) : '';
  if (limpo('nascimento') && !nascimento) { toast('Data de nascimento inválida. Use dia/mês/ano, por exemplo 31/10/1990.'); return null; }
  const [celular, contatoTelefone] = [soNumeros(limpo('celular')), soNumeros(limpo('contatoTelefone'))];
  if ((celular && celular.length < 10) || (contatoTelefone && contatoTelefone.length < 10)) { toast('Telefone incompleto: coloque o DDD e o número.'); return null; }
  const email = emailValido(limpo('email'));
  if (limpo('email') && !email) { toast('E-mail inválido. Confira, por exemplo nome@exemplo.com.'); return null; }
  return { nome: limpo('nome'), nascimento, celular, email, contatoNome: limpo('contatoNome'), contatoTelefone };
}

export const fecharEdicaoInfo = () => Object.assign(U(), { infoEdit: null, infoRasc: null, infoFoto: undefined, infoConf: false });

export function janelaInfo() {
  if (!U().infoConf) return '';
  const x = pessoaDoBloco(estado.perfil.eu);
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="pf-info-t"><div class="modal">
    <h3 id="pf-info-t">Salvar as informações?</h3><p style="margin:0">${x?.propria ? 'Suas informações serão atualizadas.' : `As informações de <b>${esc(x?.nome || '')}</b> serão atualizadas.`}</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="pfinfoconfnao">Cancelar</button><button class="btn primary" data-act="pfinfoconfsim">Confirmar</button></div>
  </div></div>`;
}

export function buscarInfo(el) {
  U().infoBusca = el.value;
  const select = document.getElementById('info-pessoa');
  const busca = normalizarBusca(el.value);
  for (const option of select.options) {
    if (option.value && option.value !== select.value) option.hidden = busca && !normalizarBusca(option.textContent).includes(busca);
  }
}

export const cliquesInfo = {
  pfinfoeditar() {
    const x = pessoaDoBloco(estado.perfil.eu);
    if (!podeEditarInfo(x)) return;
    const I = x.info;
    Object.assign(U(), { infoEdit: x.pessoaId, infoFoto: undefined, infoRasc: { nome: I.nome || '', nascimento: nascimentoBR(I.nascimento) || '', celular: telefoneBR(I.celular) || '', email: I.email || '', contatoNome: I.contatoNome || '', contatoTelefone: telefoneBR(I.contatoTelefone) || '' } });
    avisar();
  },
  pfinfocancelar() { fecharEdicaoInfo(); avisar(); },
  pfinfosalvar() { if (lerInfoRasc()) { U().infoConf = true; avisar(); } },
  pfinfoconfnao() { U().infoConf = false; avisar(); },
  async pfinfoconfsim() {
    const u = U();
    u.infoConf = false;
    const info = lerInfoRasc();
    const id = u.infoEdit;
    if (!info || !id) { avisar(); return; }
    // Se algo falhar, continua editando para tentar de novo.
    if (!(await salvarInfoDe(id, info))) return;
    if (u.infoFoto && !(await salvarFoto(id, u.infoFoto.b64))) return;
    fecharEdicaoInfo();
    toast('Informações salvas.');
    avisar();
  },
  pftirafoto() { U().infoFoto = { b64: null }; avisar(); },
  pffotover(el) { U().fotoVer = { id: el.dataset.id, nome: el.dataset.nome }; avisar(); },
  pffotofechar() { U().fotoVer = null; avisar(); },
  infobusca() {
    const busca = document.getElementById('info-pessoa-busca');
    const caixa = document.getElementById('info-busca');
    U().infoBuscaVisivel = !U().infoBuscaVisivel;
    if (!U().infoBuscaVisivel) {
      U().infoBusca = '';
      busca.value = '';
      buscarInfo(busca);
    }
    caixa.hidden = !U().infoBuscaVisivel;
    if (U().infoBuscaVisivel) busca.focus();
  },
};

export const mudancasInfo = {
  // Foto: a escolhida no aparelho vira um quadrado pequeno; é gravada no Salvar.
  async pffoto(t) {
    const arq = t.files && t.files[0];
    t.value = '';
    if (!arq) return;
    let b64;
    try { b64 = await reduzirFoto(arq); } catch { toast('Não consegui abrir essa imagem.'); return; }
    U().infoFoto = { b64 };
    avisar();
  },
  infopessoa(t) {
    estado.infoPessoa = t.value;
    U().infoBusca = '';
    U().infoBuscaVisivel = false;
    avisar();
  },
};
