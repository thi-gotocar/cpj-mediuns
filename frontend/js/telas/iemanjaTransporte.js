// Iemanjá: transporte do evento (vagas, valor, quem vai em cada um) — cards, formulário e cliques.

import { estado, avisar, acaoIemanja } from '../estado.js';
import { esc, toast } from '../util.js';
import { porListaIemanja } from '/shared/iemanja.js';
import { ui, seta, moeda, icone, eventoAberto } from './iemanjaComum.js';

// ---------- 🚗 Transporte: aparece quando o evento tem algum. Todos veem nomes e status; os admins editam. ----------
export function blocoTransporte(ev, adm) {
  const L = ev.transportes || [];
  if (!L.length) return '';
  return `<div class="card iem-topo"><div class="of-sec"><h2><span aria-hidden="true">🚗</span> Transporte</h2><span class="of-sec-n">${L.length}</span></div>
    <div class="iem-grupos">${L.map((t) => cardTransporte(ev, t, adm && !ev.encerradoEm)).join('')}</div></div>`;
}

function cardTransporte(ev, t, adm) {
  const k = 't:' + t.id;
  const aberto = ui.abertos.has(k);
  const cab = `<button class="grp-h dobra iem-cab" data-act="iemdobra" data-k="${k}" aria-expanded="${aberto}"><span class="iem-tit"><b>${esc(t.descricao)}</b><small class="muted">${t.responsavel ? 'Responsável: ' + esc(t.responsavel) : 'Sem responsável'}</small>${resumoVagas(t)}</span><span class="of-res iem-pct"><b>${t.pessoas.length}${t.vagas ? '/' + t.vagas : ''}</b></span>${seta(k)}</button>`;
  const vaga = ev.encerradoEm ? '' : blocoVaga(ev, t);
  if (ui.novoTransp?.id === t.id) return `<div class="card iem-grupo">${cab}${formTransporte()}</div>`;
  if (!aberto) return `<div class="card iem-grupo">${cab}${vaga}</div>`;
  const kp = 'tp:' + t.id;   // presente = lista de pessoas fechada (começa aberta)
  const pessoasAbertas = !ui.abertos.has(kp);
  const st = (p, campo, sim, nao, cls) => {
    const v = !!p[campo];
    const rot = `${campo === 'pago' ? '💰' : '🎟️'} ${v ? sim : nao}`;
    return adm ? `<button class="st-med tr-st ${v ? cls[0] : cls[1]}" data-act="iemtrst" data-t="${t.id}" data-c="${esc(p.chave)}" data-campo="${campo}" data-v="${v ? 0 : 1}" title="Tocar para mudar">${rot}</button>`
      : `<span class="st-med ${v ? cls[0] : cls[1]}">${rot}</span>`;
  };
  const linha = (p) => `<div class="tr-p"><span class="tr-nome">${esc(p.nome)}</span><span class="tr-sts">${st(p, 'pago', 'Pago', 'Não pago', ['pago', 'nao_pago'])}${st(p, 'pulseira', 'Entregue', 'Pendente', ['entregue', 'pendente'])}</span>
    ${adm ? `<button class="btn small tr-x" data-act="iemtrretirar" data-t="${t.id}" data-c="${esc(p.chave)}" aria-label="Tirar ${esc(p.nome)} do transporte">✕</button>` : ''}</div>`;
  const listas = porListaIemanja(t.pessoas).map(([lista, ps]) => `<div class="iem-pg-l"><h4 class="iem-pg-t">${esc(lista)} <span>· ${ps.length}</span></h4><div class="tr-lista">${ps.map(linha).join('')}</div></div>`).join('');
  const add = adm ? `<div class="tr-add"><span class="ofg-tit">Adicionar pessoas</span>
      <div class="cp-bts"><button class="btn small" data-act="iemtrpuxar" data-t="${t.id}" data-g="corrente">${icone('＋', 'Corrente + curimba')}</button><button class="btn small" data-act="iemtrpuxar" data-t="${t.id}" data-g="alunos">${icone('＋', 'Alunos')}</button></div>
      <div class="iem-add"><input type="text" id="tr-nome-${t.id}" maxlength="60" placeholder="Ou digite o nome de uma pessoa" aria-label="Nome da pessoa"><button class="btn small primary" data-act="iemtrmanual" data-t="${t.id}">Adicionar</button></div></div>` : '';
  const editar = adm ? `<div class="cp-bts"><button class="btn small" data-act="iemtreditar" data-t="${t.id}">${icone('✎', 'Editar transporte')}</button></div>` : '';
  const det = t.detalhes ? `<p class="tr-det">${esc(t.detalhes)}</p>` : '';
  return `<div class="card iem-grupo">${cab}${det}${vaga}${editar}${add}
    <div class="iem-mini"><button class="iem-itens-bt" data-act="iemdobra" data-k="${kp}" aria-expanded="${pessoasAbertas}"><span><span aria-hidden="true">👥</span> Pessoas <span class="iem-itens-n">${t.pessoas.length}</span></span><span class="iem-itens-acao">${pessoasAbertas ? 'Fechar ▾' : 'Ver pessoas ▸'}</span></button>
      ${pessoasAbertas ? (listas ? `<div class="iem-pg">${listas}</div>` : '<p class="muted" style="margin:0">Ninguém neste transporte ainda.</p>') : ''}</div></div>`;
}

// Linha pequena do cabeçalho: vagas e valor, quando o admin definiu.
function resumoVagas(t) {
  const partes = [];
  if (t.vagas) partes.push(t.pessoas.length >= t.vagas ? 'Lotado' : `${t.vagas - t.pessoas.length} de ${t.vagas} vagas livres`);
  if (t.valor != null) partes.push(t.valor > 0 ? moeda(t.valor) + ' por pessoa' : 'Gratuito');
  return partes.length ? `<small class="muted">${partes.join(' · ')}</small>` : '';
}

// Pedir vaga: quem está logado pede uma vaga (até o limite, uma por evento) e desiste enquanto não pagou.
function blocoVaga(ev, t) {
  const eu = estado.iemanja.eu?.chave;
  const minha = eu && t.pessoas.find((p) => p.chave === eu);
  if (!minha && !t.vagas) return '';
  if (minha) {
    const sair = minha.candidato && !minha.pago ? `<button class="btn small" data-act="iemtrsair" data-t="${t.id}">Desistir da vaga</button>` : '';
    return `<div class="tr-vaga"><span class="tr-vaga-ok">✓ Você está neste transporte${minha.pago ? ' · pago' : ''}</span>${sair}</div>`;
  }
  if ((ev.transportes || []).some((x) => x.pessoas.some((p) => p.chave === eu))) return '';
  if (t.pessoas.length >= t.vagas) return '<div class="tr-vaga"><span class="muted">As vagas acabaram.</span></div>';
  return `<div class="tr-vaga"><button class="btn small primary" data-act="iemtrvaga" data-t="${t.id}">${icone('🙋', 'Quero uma vaga')}</button></div>`;
}

// Formulário do transporte (ADMIN OFERENDAS): nome, responsável da corrente, vagas, valor e descrição.
// Novo: em ⚙️ Configurações; editar: no próprio card do transporte.
export function formTransporte() {
  const C = estado.iemanja.candidatos;
  const N = ui.novoTransp;
  const pessoas = [...(C?.corrente || []), ...(C?.curimba || [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return `<div class="iem-cfg-sec tr-form"><span class="ofg-tit">${N.id ? 'Editar transporte' : 'Novo transporte'}</span>
    <label class="field">Nome<input type="text" data-act="iemtrcampo" data-campo="descricao" maxlength="80" value="${esc(N.descricao || '')}" placeholder="Ex.: Van 1, Ônibus da manhã"></label>
    <label class="field">Responsável<select data-act="iemtrcampo" data-campo="responsavelId"><option value="">— escolha da corrente —</option>${pessoas.map((p) => `<option value="${p.pessoaId}" ${p.pessoaId === N.responsavelId ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
    <div class="tr-num"><label class="field">Vagas<input type="number" inputmode="numeric" min="1" max="999" data-act="iemtrcampo" data-campo="vagas" value="${esc(N.vagas ?? '')}" placeholder="Ex.: 15"></label>
      <label class="field">Valor por pessoa (R$)<input type="text" inputmode="decimal" data-act="iemtrcampo" data-campo="valor" maxlength="12" value="${esc(N.valor ?? '')}" placeholder="Ex.: 50,00"></label></div>
    <p class="muted iem-dica">Com vagas, quem está logado pede uma vaga até lotar. Sem vagas, só o admin põe as pessoas.</p>
    <label class="field">Descrição<textarea data-act="iemtrcampo" data-campo="detalhes" rows="3" maxlength="500" placeholder="Ex.: Saída 5h30 da casa, volta às 13h. Pagar no Pix do responsável.">${esc(N.detalhes || '')}</textarea></label>
    <div class="cp-bts"><button class="btn" data-act="iemnovotransp">Cancelar</button><button class="btn primary" data-act="iemtrcriar">${N.id ? 'Salvar' : 'Criar'}</button></div></div>`;
}

// Valor digitado: aceita 50, 50,00 ou 1.250,00; vazio = sem valor. undefined = inválido.
function valorTransporte(txt) {
  let t = String(txt ?? '').replace(/\s|R\$/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Math.round(Number(t) * 100) / 100;
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? n : undefined;
}

export const cliquesTransporte = {
  // ---------- Transporte ----------
  iemnovotransp() { ui.novoTransp = ui.novoTransp ? null : { descricao: '', responsavelId: '', vagas: '', valor: '', detalhes: '' }; avisar(); },
  iemtreditar(el) {
    const t = (eventoAberto()?.transportes || []).find((x) => x.id === el.dataset.t);
    if (!t) return;
    ui.novoTransp = { id: t.id, descricao: t.descricao, responsavelId: t.responsavelId || '', vagas: t.vagas ?? '', valor: t.valor == null ? '' : String(t.valor).replace('.', ','), detalhes: t.detalhes || '' };
    avisar();
  },
  async iemtrcriar() {
    const N = ui.novoTransp || {};
    const campo = (c) => document.querySelector(`[data-act="iemtrcampo"][data-campo="${c}"]`)?.value ?? N[c];
    const [descricao, responsavelId, vagas, detalhes] = ['descricao', 'responsavelId', 'vagas', 'detalhes'].map(campo);
    const valor = valorTransporte(campo('valor'));
    if (!String(descricao || '').trim()) { toast('Informe o nome do transporte.'); return; }
    if (!responsavelId) { toast('Escolha o responsável.'); return; }
    if (String(vagas || '').trim() && !(Number.isInteger(Number(vagas)) && Number(vagas) >= 1 && Number(vagas) <= 999)) { toast('Vagas: um número de 1 a 999.'); return; }
    if (valor === undefined) { toast('Valor inválido. Ex.: 50,00'); return; }
    const vg = String(vagas || '').trim() ? Number(vagas) : null;
    if (await acaoIemanja('transporteSalvar', { id: eventoAberto().id, transporteId: N.id, descricao, responsavelId, vagas: vg, valor, detalhes })) {
      toast(N.id ? 'Transporte salvo.' : 'Transporte criado.');
      ui.novoTransp = null;
      avisar();
    }
  },
  iemtrvaga(el) { ui.janela = { t: 'trVaga', tr: el.dataset.t }; avisar(); },
  iemtrsair(el) { ui.janela = { t: 'trSair', tr: el.dataset.t }; avisar(); },
  async iemtrpuxar(el) {
    if (await acaoIemanja('transporteIncluir', { id: eventoAberto().id, transporteId: el.dataset.t, grupo: el.dataset.g })) toast(el.dataset.g === 'alunos' ? 'Alunos adicionados.' : 'Corrente e curimba adicionadas.');
  },
  async iemtrmanual(el) {
    const campo = document.getElementById('tr-nome-' + el.dataset.t);
    const nome = campo?.value.trim();
    if (!nome) { toast('Digite o nome da pessoa.'); return; }
    if (await acaoIemanja('transporteIncluir', { id: eventoAberto().id, transporteId: el.dataset.t, nome })) toast('Pessoa adicionada.');
  },
  iemtrst(el) { acaoIemanja('transportePessoa', { id: eventoAberto().id, transporteId: el.dataset.t, chave: el.dataset.c, [el.dataset.campo]: el.dataset.v === '1' }); },
  iemtrretirar(el) { ui.janela = { t: 'trRetirar', tr: el.dataset.t, c: el.dataset.c }; avisar(); },
};
