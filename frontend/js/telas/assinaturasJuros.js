// Assinaturas → Juros: mostra os juros e a multa de cada assinatura ativa da turma e muda os de todas de uma vez (op 'juros' em
// api/_lib/assinaturas.js). A pessoa revisa a lista antes → depois e confirma; o servidor confere cada uma de novo.
//   telaJuros({ ui, editar, ocupado, trocar, lotes }) → { card, enviar, cliques, mudancas }; ui() devolve o estado de assinaturas.js.

import { acaoAssinaturas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { NOME_CONTA } from '/shared/formato.js';
import { centavos, reais } from '/shared/ervas.js';

const LOTE = 3;
const MAX_JUROS = 10;
export const pct = (n) => `${String(n).replace('.', ',')}%`;
export const textoJuros = (s) => (s.juros === undefined ? '' : `juros ${s.juros ? `${pct(s.juros)} ao mês` : 'zero'}${s.multa ? ` · multa ${textoMulta(s)}` : ''}`);
// O que foi digitado, em %: null = em branco; NaN = inválido.
export function lerPct(t) {
  const s = String(t).replace(/\s*%$/, '').trim();
  if (!s) return null;
  const n = /^\d{1,2}([.,]\d{1,2})?$/.test(s) ? Number(s.replace(',', '.')) : NaN;
  return n <= MAX_JUROS ? n : NaN;
}
// O que foi digitado, em R$: null = em branco; NaN = inválido.
export function lerReais(t) {
  const s = String(t).replace(/^\s*r\$\s*/i, '').trim();
  if (!s) return null;
  return /^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(s) ? Number(s.replace(/\./g, '').replace(',', '.')) : NaN;
}
export const R = (v) => reais(centavos(v));
// A multa pode ter sido feita em % no painel; sem o tipo na resposta do ASAAS, mostra só o número.
export const textoMulta = (s) => (!s.multa ? 'zero' : s.multaTipo === 'FIXED' ? R(s.multa) : s.multaTipo === 'PERCENTAGE' ? pct(s.multa) : `${String(s.multa).replace('.', ',')} (o ASAAS não diz se é % ou R$)`);
const quantas = (n) => `${n} ${n === 1 ? 'assinatura' : 'assinaturas'}`;
const dia = (d) => String(d).slice(0, 10).split('-').reverse().join('/');
// aberto: o bloco começa minimizado (nem sempre é usado) e só monta a lista quando abre; conta: à mostra quando a turma tem assinatura nas duas; fora: ids desmarcados; res: id → { ok, texto }; confirmar: { alvos, juros, multa, pendentes } (null: não muda).
export const jurosVazio = () => ({ aberto: false, valor: '', multa: '', pendentes: false, conta: '', fora: new Set(), res: new Map(), confirmar: null });

export function telaJuros({ ui, editar, ocupado, trocar, lotes }) {
  const todas = () => (ui().alunos || []).flatMap((a) => {
    const x = ui().itens.get(a.id);
    return x ? [...x.assinaturas.map((s) => ({ ...s, conta: 'A' })), ...(x.mensalidade || []).map((s) => ({ ...s, conta: 'B' }))].filter((s) => s.status === 'ACTIVE' && s.juros !== undefined).map((s) => ({ ...s, aluno: a.id, nome: a.nome })) : [];
  });
  // Dois cadastros com o mesmo CPF mostram a mesma assinatura: entra uma vez só.
  const ativas = () => [...new Map(todas().map((s) => [s.id, s])).values()];
  function daConta() {
    const L = ativas(), contas = ['A', 'B'].filter((c) => L.some((s) => s.conta === c));
    const conta = contas.includes(ui().juros.conta) ? ui().juros.conta : contas[0];
    return { contas, conta, L: L.filter((s) => s.conta === conta) };
  }
  const marcadas = () => daConta().L.filter((s) => !ui().juros.fora.has(s.id));

  function card() {
    const u = ui(), J = u.juros;
    if (!u.turma || u.erro || !u.alunos || u.lendo || !u.itens.size) return '';
    const { contas, conta, L } = daConta();
    if (!L.length) return '';
    const cab = (n) => `<div class="grp-h"><h2><span aria-hidden="true">💰</span> Juros e multa das assinaturas</h2><span class="count">${quantas(n)}</span></div>`;
    if (u.ajustando) return `<div class="card adm adm-financeiro">${cab(L.length)}<p class="as-dica" role="status">${esc(u.ajustando)} Não feche o app.</p></div>`;
    if (J.confirmar) {
      const { alvos, juros, multa, pendentes } = J.confirmar;
      const de = (a, b) => `${a ? pct(a) : 'zero'} → <b>${b ? pct(b) : 'zero'}</b>`;
      const novos = [juros !== null && `juros de <b>${pct(juros)} ao mês</b>`, multa !== null && `multa fixa de <b>${R(multa)}</b>`].filter(Boolean).join(' e ');
      return `<div class="card adm adm-financeiro">${cab(alvos.length)}
        <p class="as-dica">Mudar no ASAAS (<b>${esc(u.base.ambiente)}</b>), na conta ${NOME_CONTA[alvos[0].conta]}, <b>${quantas(alvos.length)}</b> para ${novos}.</p>
        <p class="as-dica">${pendentes ? 'Vale para as <b>próximas cobranças e também para as já geradas</b> que ainda não foram pagas.' : 'Vale <b>só para as próximas cobranças</b>. As já geradas ficam como estão.'} Valor e vencimento não mudam${juros === null ? ', nem os juros' : multa === null ? ', nem a multa' : ''}.</p>
        <ul class="as-lista">${alvos.map((s) => `<li><b>${esc(s.nome)}</b><span class="as-l2">${[juros !== null && `juros ${de(s.juros, juros)}`, multa !== null && `multa ${textoMulta(s)} → <b>${R(multa)}</b>`].filter(Boolean).join(' · ')}</span><span class="as-l2 muted">${reais(centavos(s.valor))}${s.descricao ? ` · ${esc(s.descricao)}` : ''}</span></li>`).join('')}</ul>
        <div class="cp-bts"><button class="btn" data-act="assinjvoltar">Voltar</button><button class="btn primary" data-act="assinjmudar">Mudar ${quantas(alvos.length)}</button></div></div>`;
    }
    const topo = (n) => `<button type="button" class="as-sub-h" data-act="assinjabrir" aria-expanded="${J.aberto}"><b><span aria-hidden="true">💰</span> Juros e multa das assinaturas</b><span class="as-sub-x">${quantas(n)} <span aria-hidden="true">${J.aberto ? '▾' : '▸'}</span></span></button>`;
    if (!J.aberto) return `<div class="card adm adm-financeiro">${topo(ativas().length)}</div>`;
    const conte = new Map();
    L.forEach((s) => conte.set(s.juros, (conte.get(s.juros) || 0) + 1));
    const resumo = [...conte].sort((a, b) => a[0] - b[0]).map(([j, n]) => `<b>${j ? `${pct(j)} ao mês` : 'Sem juros'}</b>: ${n}`).join(' · ');
    const n = marcadas().length, trava = ocupado() || u.confirmar ? 'disabled' : '';
    const linha = (s) => {
      const r = J.res.get(s.id);
      return `<li class="as-res"><label class="as-res-m"><input type="checkbox" data-act="assinjmarcar" data-id="${esc(s.id)}" aria-label="Incluir ${esc(s.nome)}" ${J.fora.has(s.id) ? '' : 'checked'} ${editar() && !trava ? '' : 'disabled'}></label>
        <div class="as-res-c"><b>${esc(s.nome)}</b><span class="as-l2">${textoJuros(s)}</span><span class="as-l2 muted">${reais(centavos(s.valor))}${s.descricao ? ` · ${esc(s.descricao)}` : ''}${s.proximo ? ` · próximo ${dia(s.proximo)}` : ''}</span>
        ${r ? `<span class="as-l2">${r.ok ? '✅' : '⚠️'} ${esc(r.texto)}</span>` : ''}</div></li>`;
    };
    return `<div class="card adm adm-financeiro">${topo(L.length)}
      ${contas.length > 1 ? `<div class="as-tipos" role="group" aria-label="Conta do ASAAS">${contas.map((c) => `<button type="button" class="chip${c === conta ? ' on' : ''}" data-act="assinjconta" data-k="${c}" aria-pressed="${c === conta}" ${trava}>Conta ${NOME_CONTA[c]}</button>`).join('')}</div>` : `<p class="muted as-dica">Conta ${NOME_CONTA[conta]}. Só as assinaturas ativas.</p>`}
      <p class="as-dica">Hoje: ${resumo}</p>
      <ul class="as-lista as-res-lista">${L.map(linha).join('')}</ul>
      ${!editar() ? '' : `<form id="f-assin-juros" class="as-busca" autocomplete="off">
        <label class="field">Novos juros (% ao mês)<input type="text" id="assin-juros" data-act="assinjvalor" inputmode="decimal" maxlength="5" placeholder="Ex.: 1" value="${esc(J.valor)}"></label>
        <label class="field">Nova multa (R$, valor fixo)<input type="text" id="assin-multa" data-act="assinjmulta" inputmode="decimal" maxlength="10" placeholder="Ex.: 5,00" value="${esc(J.multa)}"></label>
        <p class="muted as-dica">Em branco, fica como está.</p>
        <label class="of-sw"><input type="checkbox" role="switch" data-act="assinjpend" ${J.pendentes ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Mudar também as cobranças já geradas</b> <span class="muted">as que ainda não foram pagas</span></label>
        <button class="btn primary" ${n && !trava ? '' : 'disabled'}>Revisar ${quantas(n)}</button></form>`}</div>`;
  }

  // Revisar: mostra antes → depois.
  function enviar() {
    const u = ui(), J = u.juros;
    if (ocupado() || u.confirmar) return;
    J.valor = (document.getElementById('assin-juros')?.value ?? J.valor).trim();
    J.multa = (document.getElementById('assin-multa')?.value ?? J.multa).trim();
    const juros = lerPct(J.valor), multa = lerReais(J.multa);
    if (Number.isNaN(juros)) { toast(`Juros de 0 a ${MAX_JUROS}% ao mês. Ex.: 1 ou 0,5.`); return; }
    if (Number.isNaN(multa)) { toast('Multa inválida. Ex.: 5 ou 5,50.'); return; }
    if (juros === null && multa === null) { toast('Informe os novos juros ou a nova multa.'); return; }
    // Quem já está assim só entra se as cobranças já geradas também mudam.
    const alvos = marcadas().filter((s) => J.pendentes || (juros !== null && s.juros !== juros) || (multa !== null && (s.multa !== multa || (multa && s.multaTipo !== 'FIXED'))));
    const menor = alvos.find((s) => multa > s.valor);
    if (menor) { toast(`A multa é maior que a assinatura de ${menor.nome} (${R(menor.valor)}).`); return; }
    if (!alvos.length) { toast('Todas as marcadas já estão assim.'); return; }
    J.confirmar = { alvos, juros, multa, pendentes: J.pendentes };
    avisar();
  }

  async function mudar() {
    const u = ui(), J = u.juros, { alvos, juros, multa, pendentes } = J.confirmar;
    J.confirmar = null;
    J.res.clear();
    const porAluno = [...new Set(alvos.map((s) => s.aluno))].map((id) => [id, alvos.filter((s) => s.aluno === id)]);
    let feitas = 0, certas = 0, parou = '';
    for (const lote of lotes(porAluno, LOTE)) {
      u.ajustando = `Mudando ${feitas + 1} de ${alvos.length}…`;
      avisar();
      const delas = lote.flatMap(([, L]) => L);
      try {
        const { resultados } = await acaoAssinaturas('juros', { turma: u.turma, juros, multaFixa: multa, pendentes, itens: lote.map(([id, L]) => ({ id, assinaturas: L.map((s) => ({ id: s.id, conta: s.conta, antes: s.juros, antesMulta: s.multa })) })) });
        delas.forEach((s) => { const r = resultados[s.id] || { ok: false, texto: 'Não está mais nesta turma.' }; J.res.set(s.id, r); trocar(u, s.aluno, r.nova); });
        const bloqueada = delas.map((s) => J.res.get(s.id)).find((r) => r.bloqueado);
        certas += delas.filter((s) => J.res.get(s.id).ok).length;
        // Algo além do pedido mudou, ou o lote inteiro falhou (chave sem permissão, por exemplo): não segue para os outros.
        if (delas.some((s) => J.res.get(s.id).parar)) parou = 'o ASAAS mudou algo além do pedido.';
        else if (bloqueada) parou = bloqueada.texto;
        else if (!delas.some((s) => J.res.get(s.id).ok)) parou = J.res.get(delas[0].id).texto;
      } catch (e) {
        delas.forEach((s) => J.res.set(s.id, { ok: false, texto: `${e.message} Toque em Atualizar para ver como ficou.` }));
        parou = e.message;
      }
      feitas += delas.length;
      if (parou) break;
    }
    u.ajustando = '';
    toast(parou ? `Parou (${certas} de ${alvos.length} mudadas): ${parou}` : certas === alvos.length ? `Pronto: ${quantas(certas)}.` : `Mudadas ${certas} de ${alvos.length}. Veja as outras na lista.`);
    avisar();
  }

  return {
    card, enviar,
    cliques: {
      assinjabrir() { const J = ui().juros; J.aberto = !J.aberto; avisar(); },
      assinjconta(el) { ui().juros.conta = el.dataset.k; avisar(); },
      assinjvoltar() { ui().juros.confirmar = null; avisar(); },
      assinjmudar() { if (ui().juros.confirmar && !ocupado()) mudar(); },
    },
    mudancas: {
      assinjmarcar(t) { const { fora } = ui().juros; if (t.checked) fora.delete(t.dataset.id); else fora.add(t.dataset.id); avisar(); },
      assinjvalor(t) { ui().juros.valor = t.value.trim(); },
      assinjmulta(t) { ui().juros.multa = t.value.trim(); },
      assinjpend(t) { ui().juros.pendentes = t.checked; avisar(); },
    },
  };
}
