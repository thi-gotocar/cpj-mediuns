// Assinaturas → dados de uma assinatura, na lista de alunos, e o Editar dela (op 'editar' em api/_lib/assinaturas.js). Só vai o que
// mudou; a pessoa revisa antes → depois e confirma, e o servidor confere se a assinatura ainda está como a tela mostrava.
//   telaEditar({ ui, editar, ocupado, guardar }) → { ficha, enviar, cliques, mudancas }; ui() devolve o estado de assinaturas.js.

import { acaoAssinaturas, avisar } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { NOME_CONTA } from '/shared/formato.js';
import { lerPct, lerReais, pct, R, textoMulta } from './assinaturasJuros.js';

const dia = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : 'sem data');
const CICLO = { WEEKLY: 'por semana', BIWEEKLY: 'a cada 2 semanas', MONTHLY: 'por mês', BIMONTHLY: 'a cada 2 meses', QUARTERLY: 'por trimestre', SEMIANNUALLY: 'por semestre', YEARLY: 'por ano' };
const FORMA = { PIX: 'Pix', BOLETO: 'Boleto', CREDIT_CARD: 'Cartão de crédito', UNDEFINED: 'Quem paga escolhe' };
const STATUS = { ACTIVE: 'Ativa', INACTIVE: 'Suspensa', EXPIRED: 'Terminou' };
const juros = (n) => (n ? `${pct(n)} ao mês` : 'zero');
// campo → [rótulo, como mostrar o valor da assinatura s]
const CAMPOS = {
  valor: ['Valor', (s) => R(s.valor)], proximo: ['Próximo vencimento', (s) => dia(s.proximo)], descricao: ['Descrição', (s) => esc(s.descricao || 'sem descrição')],
  juros: ['Juros', (s) => juros(s.juros)], multa: ['Multa', (s) => textoMulta(s)],
};
const noCampo = (n) => Number(n).toFixed(2).replace('.', ',');

// u.ed: { chave, aluno, s, conta, form, pendentes, novo (à espera do Confirmar) } · u.edRes: { chave, ok, texto } do último salvar.
export function telaEditar({ ui, editar, ocupado, guardar }) {
  const chaveDe = (aluno, conta, s) => `${aluno}:${conta}:${s.id}`;

  function ficha(aluno, conta, s) {
    const u = ui(), chave = chaveDe(aluno, conta, s);
    const dados = [
      `<b>${R(s.valor)}</b> ${CICLO[s.ciclo] || ''} · ${STATUS[s.status] || esc(s.status)}`,
      s.descricao && esc(s.descricao),
      s.proximo && s.status === 'ACTIVE' && `Próximo vencimento: <b>${dia(s.proximo)}</b>`,
      s.juros !== undefined && `Juros: ${juros(s.juros)} · Multa: ${textoMulta(s)}`,
      [s.forma && (FORMA[s.forma] || esc(s.forma)), s.parcelas ? `${s.parcelas} ${s.parcelas === 1 ? 'parcela' : 'parcelas'} no total` : s.juros !== undefined && !s.fim && 'sem fim', s.fim && `até ${dia(s.fim)}`].filter(Boolean).join(' · '),
      s.criada && `Criada em ${dia(s.criada)}`,
    ].filter(Boolean).map((t) => `<span class="as-l2">${t}</span>`).join('');
    const r = u.edRes?.chave === chave ? `<span class="as-l2" role="status">${u.edRes.ok ? '✅' : '⚠️'} ${esc(u.edRes.texto)}</span>` : '';
    const aberta = u.ed?.chave === chave;
    // Sem os juros, é a recém-criada que o ASAAS ainda não lista: não há o que comparar.
    const podeEditar = editar() && s.status === 'ACTIVE' && s.juros !== undefined;
    return `<div class="as-ficha"><span class="as-l2 muted">Conta ${NOME_CONTA[conta]} · ${esc(s.id)}</span>${dados}${r}
      ${aberta ? (u.ed.novo ? confirmar(u) : formulario(u)) : podeEditar ? `<div class="cp-bts"><button type="button" class="btn" data-act="assineditar" data-aluno="${aluno}" data-conta="${conta}" data-id="${esc(s.id)}" ${ocupado() || u.confirmar || u.ed ? 'disabled' : ''}>Editar</button></div>` : ''}</div>`;
  }

  function formulario({ ed: { form: F, s, pendentes } }) {
    const campo = (k, rotulo, extra) => `<label class="field">${rotulo}<input id="assin-ed-${k}" data-act="assinedcampo" data-k="${k}" value="${esc(F[k])}" ${extra}></label>`;
    return `<form id="f-assin-editar" class="as-busca" autocomplete="off" novalidate>
      ${campo('valor', 'Valor (R$)', 'type="text" inputmode="decimal" maxlength="12"')}
      ${campo('proximo', 'Próximo vencimento', 'type="date"')}
      ${campo('descricao', 'Descrição', 'type="text" maxlength="500"')}
      ${campo('juros', 'Juros por atraso (% ao mês)', 'type="text" inputmode="decimal" maxlength="5"')}
      ${campo('multa', 'Multa por atraso (R$, valor fixo)', `type="text" inputmode="decimal" maxlength="10" placeholder="Hoje: ${esc(textoMulta(s))}"`)}
      <p class="muted as-dica">Juros ou multa em branco ficam como estão. O vencimento vale para a próxima cobrança que ainda vai ser gerada.</p>
      <label class="of-sw"><input type="checkbox" role="switch" data-act="assinedpend" ${pendentes ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Mudar também as cobranças já geradas</b> <span class="muted">as que ainda não foram pagas; o vencimento delas não muda</span></label>
      <div class="cp-bts"><button type="button" class="btn" data-act="assinedfechar">Cancelar</button><button class="btn primary">Revisar</button></div></form>`;
  }

  function confirmar(u) {
    const { s, novo, pendentes } = u.ed;
    const depois = { ...s, ...novo, ...(novo.multa === undefined ? {} : { multaTipo: 'FIXED' }) };
    return `<ul class="as-cfg">${Object.keys(novo).map((k) => `<li>${CAMPOS[k][0]}: ${CAMPOS[k][1](s)} → <b>${CAMPOS[k][1](depois)}</b></li>`).join('')}</ul>
      ${novo.proximo ? '<p class="as-dica">⚠️ A cobrança já gerada continua com a data dela. Se a data nova cair num mês que já tem cobrança, a pessoa pode receber duas.</p>' : ''}
      <p class="as-dica">${pendentes ? 'Vale para as <b>próximas cobranças e também para as já geradas</b> que ainda não foram pagas.' : 'Vale <b>só para as próximas cobranças</b>.'} Muda no ASAAS (<b>${esc(u.base.ambiente)}</b>).</p>
      ${u.editando ? '<p class="as-dica" role="status">Salvando… Não feche o app.</p>' : '<div class="cp-bts"><button type="button" class="btn" data-act="assinedvoltar">Voltar</button><button type="button" class="btn primary" data-act="assinedsalvar">Salvar no ASAAS</button></div>'}`;
  }

  // Revisar: só o que mudou.
  function enviar() {
    const u = ui(), E = u.ed;
    if (!E || ocupado()) return;
    document.querySelectorAll('#f-assin-editar [data-k]').forEach((el) => { E.form[el.dataset.k] = el.value.trim(); });
    const { form: F, s } = E;
    const valor = lerReais(F.valor), j = lerPct(F.juros), multa = lerReais(F.multa), descricao = F.descricao.replace(/\s+/g, ' ').trim();
    const novo = {};
    if (valor !== s.valor) novo.valor = valor;
    if (F.proximo !== s.proximo) novo.proximo = F.proximo;
    if (descricao !== s.descricao.replace(/\s+/g, ' ').trim()) novo.descricao = descricao;
    if (j !== null && j !== s.juros) novo.juros = j;
    if (multa !== null && (multa !== s.multa || (multa && s.multaTipo !== 'FIXED'))) novo.multa = multa;
    const falta = !valor ? 'Valor inválido. Ex.: 110 ou 110,50.'
      : novo.proximo !== undefined && !(novo.proximo >= hoje()) ? 'Escolha o próximo vencimento, de hoje em diante.'
        : novo.descricao === '' ? 'Escreva a descrição.'
          : Number.isNaN(j) ? 'Juros de 0 a 10% ao mês. Ex.: 1 ou 0,5.'
            : Number.isNaN(multa) ? 'Multa inválida. Ex.: 5 ou 5,50.'
              : (novo.multa ?? (s.multaTipo === 'FIXED' ? s.multa : 0)) > valor ? 'A multa é maior que o valor da assinatura.'
                : !Object.keys(novo).length ? 'Nada mudou.' : '';
    if (falta) { toast(falta); return; }
    E.novo = novo;
    avisar();
  }

  async function salvar() {
    const u = ui(), { chave, aluno, conta, s, novo, pendentes } = u.ed;
    u.editando = true;
    avisar();
    let r;
    try {
      const antes = Object.fromEntries(Object.keys(novo).map((k) => [k, s[k]]));
      const { itens, resultados } = await acaoAssinaturas('editar', { turma: u.turma, id: aluno, assinatura: { id: s.id, conta }, antes, novo, pendentes });
      itens.forEach((x) => guardar(u, [x.id], [{ ...x, parecidos: u.itens.get(x.id)?.parecidos ?? [] }]));
      r = resultados[s.id] || { ok: false, texto: 'Não está mais nesta turma.' };
    } catch (e) { r = { ok: false, texto: `${e.message} Toque em Conferir de novo para ver como ficou.` }; }
    u.editando = false;
    u.ed = null;
    u.edRes = { chave, ok: r.ok, texto: r.texto };
    toast(r.ok ? 'Assinatura mudada.' : r.texto);
    avisar();
  }

  return {
    ficha, enviar,
    cliques: {
      assineditar(el) {
        const u = ui(), { aluno, conta, id } = el.dataset, x = u.itens.get(aluno);
        const s = (conta === 'B' ? x?.mensalidade : x?.assinaturas)?.find((y) => y.id === id);
        if (!s || ocupado()) return;
        u.edRes = null;
        u.ed = { chave: chaveDe(aluno, conta, s), aluno, conta, s, pendentes: false, novo: null, form: { valor: noCampo(s.valor), proximo: s.proximo, descricao: s.descricao, juros: String(s.juros).replace('.', ','), multa: s.multa && s.multaTipo !== 'FIXED' ? '' : noCampo(s.multa) } };
        avisar();
      },
      assinedfechar() { ui().ed = null; avisar(); },
      assinedvoltar() { if (ui().ed && !ocupado()) { ui().ed.novo = null; avisar(); } },
      assinedsalvar() { if (ui().ed?.novo && !ocupado()) salvar(); },
    },
    mudancas: {
      assinedcampo(t) { if (ui().ed) ui().ed.form[t.dataset.k] = t.value; },
      assinedpend(t) { if (ui().ed) { ui().ed.pendentes = t.checked; avisar(); } },
    },
  };
}
