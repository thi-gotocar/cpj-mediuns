// Perfil: Ajustes do admin (quem está sem senha, troca de senha, datas) — também usados pela aba Admin root.

import { POSICOES_ORIXA, POSICOES_GUIA, GUIAS, respondeu, soNumeros, cadastraEspiritual } from '/shared/perfil.js';
import { estado, pode } from '../estado.js';
import { esc } from '../util.js';
import { ICONE_WHATS } from './giraComum.js';
import { GUIA_LABEL } from './perfilComum.js';

// Quem ainda não criou a senha do acesso da corrente (sem ela, Perfil, CPF e pagamentos não abrem).
// Tocar no nome abre a Senha da pessoa logo abaixo; o WhatsApp leva um lembrete pronto (celular do Perfil).
function listaSemSenha(todos, A) {
  if (!estado.senhas) return '';
  const sem = estado.senhas.filter((s) => !s.temSenha);
  if (!sem.length) return '<p class="muted aj-sem-ok">✓ Todos da corrente já criaram a senha.</p>';
  const aberto = !!A.semAberto;
  const app = location.origin;
  const zap = (s) => {
    const tel = soNumeros(todos.find((t) => t.pessoaId === s.pessoaId)?.perfil?.info?.celular || '');
    if (tel.length < 10) return '';
    const txt = `Olá, ${s.nome.split(/\s+/)[0]}! Falta criar a sua senha no app da corrente: entre em ${app}, toque em Criar cadastro e digite o seu CPF (ou entre com o seu e-mail ou celular e a senha em branco) e crie a senha (6 a 8 números). Sem ela, o seu Perfil e os seus pagamentos não abrem.`;
    return `<a class="btn small wa-bt" href="https://wa.me/55${tel}?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener noreferrer" aria-label="Lembrar ${esc(s.nome)} no WhatsApp"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span></a>`;
  };
  return `<div class="aj-sem"><button class="grp-h dobra" data-act="ajsemdobrar" aria-expanded="${aberto}"><h3>🔒 Sem senha</h3>
      <span class="count">${sem.length} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>
    ${aberto ? `<div class="aj-sem-lista">${sem.map((s) => `<div class="aj-sem-l"><button class="btn link" data-act="ajsemsenha" data-id="${s.pessoaId}">${esc(s.nome)}</button>${zap(s)}</div>`).join('')}</div>` : ''}</div>`;
}

export function renderAjustesPerfil(todos) {
  const A = (estado.ajUi ||= { pessoa: '', campo: '' });
  const root = pode('usuarios:gerenciar');
  if (!root) return '';
  const x = todos.find((t) => t.pessoaId === A.pessoa);
  // Curimba: sem orixás e guias.
  const CAMPOS = [...(!x || cadastraEspiritual(x.funcao) ? [['espiritual', 'Orixás e guias']] : []),
    ['entrada', 'Entrada na corrente'], ['senha', 'Senha']];
  if (!CAMPOS.some(([k]) => k === A.campo)) A.campo = '';
  let h = listaSemSenha(todos, A) + `<div class="aj-sel">
      <label class="field">Pessoa<select data-act="ajpessoa" aria-label="Pessoa"><option value="">— escolha a pessoa —</option>${todos.map((t) => `<option value="${t.pessoaId}" ${t.pessoaId === A.pessoa ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>
      <label class="field">O que ver, incluir ou alterar<select data-act="ajcampo" aria-label="O que alterar" ${x ? '' : 'disabled'}><option value="">— escolha —</option>${CAMPOS.map(([k, l]) => `<option value="${k}" ${k === A.campo ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>`;
  if (!x || !A.campo) return h;
  if (A.campo === 'espiritual') {
      // Orixás e guias da pessoa (só para ver).
      const Pf = x.perfil;
      const linha = (rot, val, of) => `<div class="aj-v"><span class="muted">${rot}</span><b>${val ? esc(val) : '<span class="muted">—</span>'}</b>${val ? `<span class="aj-of ${of ? 'ok' : ''}">${of ? '✓ oferenda' : 'sem oferenda'}</span>` : ''}</div>`;
      const outros = GUIAS.filter(([k]) => Pf.outros[k]);
      h += `<div class="aj-ver">
        ${POSICOES_ORIXA.map(([k, rot]) => linha(rot, Pf.orixas[k].nome, Pf.orixas[k].oferenda)).join('')}
        ${POSICOES_GUIA.map(([k, rot]) => linha(rot, GUIA_LABEL[Pf.guias[k].linha], Pf.guias[k].oferenda)).join('')}
        ${outros.length ? `<div class="aj-v"><span class="muted">Guias de atendimento</span><b>${outros.map(([k, l]) => `${esc(l)}: ${esc(Pf.outros[k])}`).join(' · ')}</b></div>` : ''}
        ${respondeu(Pf) ? '' : '<p class="muted" style="margin:0">Ainda não respondeu os orixás e guias.</p>'}</div>`;
  } else if (A.campo === 'entrada') {
      // Igual era na aba Usuários: a pessoa só conta nas giras a partir dessa data.
      const p = estado.pessoas.find((y) => y.id === x.pessoaId);
      h += p ? `<p class="muted" style="margin:0;font-size:.85rem">A pessoa só conta nas giras a partir da data de entrada (presença, faltas, sorteio, limpeza e estatísticas). Sem data, conta em todas.</p>
        <div class="aj-form"><label class="field">Entrada na corrente<input type="date" id="ent-${p.id}" data-act="entrada" data-id="${p.id}" value="${p.entrada || ''}"></label>
        ${p.entrada ? `<button class="btn" data-act="limparentrada" data-id="${p.id}" aria-label="Tirar a data de entrada">✕ Tirar a data</button>` : ''}</div>` : '';
  } else if (A.campo === 'senha') {
      // Senha de números da corrente (entra com e-mail, celular ou CPF); a do e-mail fica em "Quem tem acesso".
      if (!estado.senhas) return h + '<div class="loading">Carregando…</div>';
      const s = estado.senhas.find((y) => y.pessoaId === x.pessoaId);
      const ed = estado.senhaEdit;
      h += `<div class="sn-l"><div class="sn-nome"><b>${esc(x.nome)}</b> <span class="badge ${s?.temSenha ? 'sn-com' : 'sn-sem'}">${s?.temSenha ? 'com senha' : 'sem senha'}</span></div>
        <div class="sn-bts"><button class="btn small" data-act="snabrir" data-tipo="pin" data-id="${x.pessoaId}">Senha da corrente</button>${s?.temSenha ? `<button class="btn small danger" data-act="snlimpar" data-id="${x.pessoaId}" data-nome="${esc(x.nome)}">Limpar senha</button>` : ''}</div>
        ${ed?.tipo === 'pin' && ed.id === x.pessoaId ? formSenha('pin', x.pessoaId, x.nome) : ''}</div>
        <p class="muted" style="margin:0;font-size:.82rem">As senhas ficam guardadas embaralhadas: nem o app consegue mostrá-las. Esta é a senha de números de quem entra com e-mail, celular ou CPF. <b>Limpar senha</b> apaga a senha: a pessoa cria outra ao entrar, confirmando o celular (ou o e-mail). A senha do e-mail se troca em <b>Quem tem acesso</b>.</p>`;
  }
  return h;
}

// Formulário de nova senha da aba Admin root; quem grava é confirmarSenha, em usuarios.js.
export const formSenha = (tipo, id, nome) => `<form id="f-sn" class="sn-form" data-tipo="${tipo}" data-id="${id}" autocomplete="off">
  <input type="password" id="sn-in" ${tipo === 'pin' ? 'inputmode="numeric" pattern="[0-9]{6,8}" minlength="6" maxlength="8" placeholder="Nova senha (6 a 8 números)"' : 'minlength="8" placeholder="Nova senha do e-mail (mín. 8)"'} autocomplete="new-password" required aria-label="Nova senha de ${esc(nome)}">
  <button class="btn small danger" type="submit">Confirmar alteração</button><button class="btn small" type="button" data-act="snfechar">Cancelar</button></form>`;
