// Amaci: presença — cartão Hoje (confirmar pela localização), Minha presença e a lista do admin.

import { estado, carregarAmaci, acaoAmaci, confirmarPresencaAmaci, avisar } from '../estado.js';
import { esc, toast, dLong, dDM, dShort } from '../util.js';
import { emDemo } from '../auth.js';
import { terreiro, raioTerreiro, MSG_SEM_LOCAL, noTerreiro, distanciaM } from '/shared/amaci.js';
import { config, temLocal } from '/shared/config.js';
import { ui, ehAluno, plural, lista } from './amaciComum.js';
import { formEditar, blocoNovoAmaci } from './amaciEditar.js';

const SITUACAO = { p: ['Presente', 'pleno'], f: ['Falta', 're'] };

const selo = (st) => { const [t, c] = SITUACAO[st] || ['Ausente', 'neu']; return `<span class="badge ${c}">${t}</span>`; };

export const ehDiaDeAmaci = (A) => ehAluno() && !!A.presenca?.amacis?.some((a) => a.data === A.presenca.hoje);

// Aluno: o cartão Hoje (só no dia de amaci da turma) com o botão de confirmar no terreiro; sem amaci hoje, a linha do
// próximo.
export function cardHoje(A) {
  const P = A.presenca;
  if (!ehAluno() || !P) return '';
  const doDia = P.amacis.find((a) => a.data === P.hoje);
  if (!doDia) {
    const prox = P.amacis.find((a) => a.data > P.hoje);
    return prox ? `<p class="muted am-prox">Próximo amaci: <b>${dDM(prox.data)}</b> · ${esc(prox.nome)}</p>` : '';
  }
  const acao = doDia.status === 'p'
    ? '<div class="am-hoje-ok"><span aria-hidden="true">✓</span> Presença confirmada</div>'
    : `<button class="btn primary am-hoje-bt" data-act="amconfirmarja" data-id="${doDia.id}"${ui.confirmando ? ' disabled' : ''}>${ui.confirmando ? 'Conferindo a localização…' : '📍 Estou no terreiro: confirmar presença'}</button>
      <small class="muted">O app confere a localização do celular.</small>`;
  return `<div class="am-hoje"><span class="am-hoje-d">Hoje · ${esc(dLong(P.hoje))}</span><b class="am-hoje-n">${esc(doDia.nome)}</b>${acao}</div>`;
}

// Root: confere se o celular está pegando a localização e se, daqui, o aluno conseguiria confirmar (dentro do terreiro).
export function testeLocalizacao() {
  const G = ui.geo;
  const res = !G || G.pegando ? ''
    : G.erro ? `<p class="erro am-pres-nota">${esc(G.erro)}</p>`
    : `<p class="am-geo ${G.ok ? 'ok' : 'fora'}">${G.ok ? '✅ Localização ok: dentro do terreiro' : '📍 Fora do terreiro'} · ${fmtDist(G.dist)} do terreiro (limite ${raioTerreiro()} m)${G.prec ? ` · precisão ±${G.prec} m` : ''}</p>`;
  return `<div class="am-geo-t"><button class="btn small" data-act="amtestargeo"${G?.pegando ? ' disabled' : ''}>${G?.pegando ? 'Pegando a localização…' : '📍 Testar localização'}</button>${res}</div>`;
}

const fmtDist = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`);

const pegarLocalizacao = () => new Promise((ok, erro) => {
  if (!navigator.geolocation) { erro({ code: 0 }); return; }
  navigator.geolocation.getCurrentPosition(ok, erro, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
});

const msgGeo = (e) => (e?.code === 1 ? 'Permita a localização para o app no navegador.' : e?.code === 0 ? 'Este aparelho não informa a localização.' : 'Não deu para pegar a localização. Tente de novo.');

// Aluno: o percentual nos amacis já realizados e, aberto, cada amaci com a situação; no amaci que já passou e foi
// cadastrado pelo root (retroativo), o Marcar presente (de qualquer lugar).
export function cardPresenca(A) {
  const P = A.presenca;
  if (!ehAluno() || !P) return '';
  const feitos = P.amacis.filter((a) => a.data <= P.hoje).reverse();
  const presentes = feitos.filter((a) => a.status === 'p').length;
  const pct = feitos.length ? Math.round((presentes / feitos.length) * 100) : null;
  const turma = A.turmaNome ? esc(A.turmaNome) : 'Sem turma';
  const cab = `<button class="am-mp-h" data-act="ampres" aria-expanded="${ui.pres}"><span class="am-mp-t"><b>Minha presença</b><small class="muted">${turma} · ${feitos.length ? `${presentes} de ${plural(feitos.length, 'amaci', 'amacis')}` : 'sem amaci ainda'}</small></span>
    ${pct === null ? '' : `<b class="am-mp-pct">${pct}%</b>`}<span class="seta" aria-hidden="true">${ui.pres ? '▾' : '▸'}</span></button>`;
  if (!ui.pres) return `<div class="am-mp">${cab}</div>`;
  const barra = pct === null ? '' : `<div class="am-pres-barra" role="img" aria-label="${pct}% de presença"><span style="width:${pct}%"></span></div>`;
  const linha = (a) => {
    const marca = a.status !== 'p' && a.retroativo && a.data < P.hoje;
    return `<li><div class="am-mp-row"><span class="am-pres-n"><b>${esc(a.nome)}</b><small class="muted">${a.data === P.hoje ? 'Hoje · ' : ''}${dDM(a.data)}</small></span>${selo(a.status)}</div>
      ${marca ? `<button class="btn small am-mp-marcar" data-act="amconfirmarja" data-id="${a.id}"${ui.confirmando ? ' disabled' : ''}>Marcar presente</button>` : ''}</li>`;
  };
  const lista = feitos.length ? `<ul class="am-mp-l">${feitos.map(linha).join('')}</ul>` : '<p class="muted" style="margin:0">Nenhum amaci realizado ainda.</p>';
  const prox = P.amacis.find((a) => a.data > P.hoje);
  return `<div class="am-mp">${cab}<div class="am-mp-c">${barra}${lista}${prox ? `<p class="muted am-pres-nota">Próximo: ${esc(prox.nome)} · ${dDM(prox.data)}</p>` : ''}</div></div>`;
}

// Root: escolhe a turma ao lado do título; cada amaci realizado com os quadradinhos Presentes e Ausentes (falta e sem
// registro); tocar abre a lista dos alunos da turma (cadastro de alunos), onde o root marca presença, falta ou ausente.
export function cardPresencaAdmin(A) {
  const P = A.presencaAdmin;
  if (!P) return '';
  const turma = P.turmas.find((t) => t.id === ui.presTurma) || P.turmas[0];
  const amacis = turma ? P.amacis.filter((ev) => !ev.turmas || ev.turmas.includes(turma.id)) : [];
  const sub = turma ? `${esc(turma.nome)} · ${plural(amacis.length, 'amaci', 'amacis')}` : 'Nenhum tipo de amaci com evento ainda';
  const cab = `<button class="grp-h dobra am-cfg-h" data-act="ampresadm" aria-expanded="${ui.presAdm}"><span class="am-cfg-t"><h3><span aria-hidden="true">📋</span> Presenças</h3>${ui.presAdm ? '' : `<small class="am-cfg-sub">${sub}</small>`}</span><span class="seta" aria-hidden="true">${ui.presAdm ? '▴' : '▾'}</span></button>`;
  if (!ui.presAdm) return `<div class="card am-adm-sec">${cab}</div>`;
  if (!turma) return `<div class="card am-adm-sec">${cab}<p class="muted" style="margin:0">Cadastre um tipo de evento com Amaci no nome (ex.: T09 - Amaci), marque a turma nele (Geral → ＋ Evento → Tipos de evento) e os alunos aparecem aqui.</p></div>`;
  if (ui.abrirNovo) {
    const n = amacis.find((ev) => ev.data === ui.abrirNovo.data && ev.nome === ui.abrirNovo.nome);
    if (n) ui.presEv = n.id;
    ui.abrirNovo = null;
  }
  const alunos = P.alunos.filter((a) => a.turmaId === turma.id);
  const sel = `<select class="am-padm-t" data-act="ampresturma" aria-label="Turma">${P.turmas.map((t) => `<option value="${t.id}"${t.id === turma.id ? ' selected' : ''}>${esc(t.nome)}</option>`).join('')}</select>`;
  const barra = `<div class="am-padm-bar">${sel}<span class="muted am-pres-nota">${plural(alunos.length, 'aluno', 'alunos')} · ${plural(amacis.length, 'amaci', 'amacis')}</span></div>`;
  const novo = blocoNovoAmaci(turma);
  if (!amacis.length) return `<div class="card am-adm-sec">${cab}${barra}${novo}<p class="muted" style="margin:0">Nenhum amaci da ${esc(turma.nome)} realizado ainda.</p></div>`;
  if (!alunos.length) return `<div class="card am-adm-sec">${cab}${barra}<p class="muted" style="margin:0">Nenhum aluno cadastrado na ${esc(turma.nome)}.</p></div>`;
  const corpo = amacis.map((ev) => {
    const m = P.marcas[ev.id] || {};
    const grupos = { p: alunos.filter((a) => m[a.id] === 'p'), a: alunos.filter((a) => m[a.id] !== 'p') };
    const quad = (k, rot, cls) => {
      const ab = ui.presQ === `${ev.id}:${k}`;
      return `<button type="button" class="pf-of-total ${cls}${ab ? ' selecionado' : ''}" data-act="ampresq" data-q="${ev.id}:${k}" aria-expanded="${ab}" ${grupos[k].length ? '' : 'disabled'}><b>${grupos[k].length}</b><span>${rot}</span></button>`;
    };
    const aberto = ui.presQ?.startsWith(ev.id + ':') ? grupos[ui.presQ.slice(-1)] : null;
    const lista = !aberto ? '' : `<div class="am-pres-t">${aberto.map((a) => `<label class="am-pres-a"><span>${esc(a.nome)}</span>
      <select data-act="ampresmarcar" data-ev="${ev.id}" data-aluno="${a.id}" aria-label="Presença de ${esc(a.nome)} em ${esc(ev.nome)}">
        <option value=""${!m[a.id] ? ' selected' : ''}>Ausente</option><option value="p"${m[a.id] === 'p' ? ' selected' : ''}>Presente</option><option value="f"${m[a.id] === 'f' ? ' selected' : ''}>Falta</option></select></label>`).join('')}</div>`;
    // Minimizado: uma linha limpa com o nome, a data e presentes/total; aberto: quadradinhos, lista e ações de editar/excluir.
    const ab = ui.presEv === ev.id;
    const linha = `<button class="am-turma-h" data-act="ampresev" data-id="${ev.id}" aria-expanded="${ab}">
      <span class="am-padm-ev-n">${esc(ev.nome)}</span>
      <span class="am-turma-x"><small>${ev.data === P.hoje ? 'Hoje' : dShort(ev.data)}</small><span class="am-padm-cont" aria-label="${grupos.p.length} de ${alunos.length} presentes"><b>${grupos.p.length}</b>/${alunos.length}</span><span class="seta" aria-hidden="true">${ab ? '▴' : '▾'}</span></span></button>`;
    if (!ab) return `<div class="am-turma">${linha}</div>`;
    const conf = ui.excluir === ev.id ? `<div class="am-padm-conf" role="alert"><span>Excluir <b>${esc(ev.nome)}</b> e as presenças marcadas nele?</span>
      <span class="am-padm-conf-b"><button type="button" class="btn small" data-act="amexcluircancel"${ui.excluindo ? ' disabled' : ''}>Cancelar</button><button type="button" class="btn small danger" data-act="amexcluirok" data-id="${ev.id}"${ui.excluindo ? ' disabled' : ''}>${ui.excluindo ? 'Excluindo…' : 'Confirmar'}</button></span></div>` : '';
    const acoes = `<div class="am-padm-acts"><button type="button" class="btn small link" data-act="ameditar" data-id="${ev.id}">✎ Editar nome e data</button>${ev.retroativo ? `<button type="button" class="btn small link am-padm-x" data-act="amexcluir" data-id="${ev.id}">✕ Excluir</button>` : ''}</div>`;
    return `<div class="am-turma">${linha}<div class="am-padm-ev">
      <div class="pf-of-totais am-padm-q">${quad('p', 'Presentes', 'am-q-p')}${quad('a', 'Ausentes', 'am-q-a')}</div>${lista}${acoes}${conf}${ui.editar?.id === ev.id ? formEditar(ev) : ''}</div></div>`;
  }).join('');
  return `<div class="card am-adm-sec">${cab}${barra}${novo}<div class="am-padm-lista">${corpo}</div></div>`;
}

export const cliquesPresenca = {
  // Cartão Hoje e Marcar presente (retroativo): um toque já é Presente; o amconfirmar confere dia e localização.
  amconfirmarja(el) { ui.escolha[el.dataset.id] = 'p'; return cliquesPresenca.amconfirmar(el); },
  amir(el) { document.getElementById('am-s-' + el.dataset.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  amgeoabrir() { ui.geoAberto = !ui.geoAberto; avisar(); },
  ampres() { ui.pres = !ui.pres; avisar(); },
  ampresadm() { ui.presAdm = !ui.presAdm; avisar(); },
  async amtestargeo() {
    if (!temLocal()) { toast('Cadastre a localização em Admin root → Identidade da casa.'); return; }
    ui.geo = { pegando: true };
    avisar();
    try {
      const pos = await pegarLocalizacao();
      const { latitude: lat, longitude: lon, accuracy } = pos.coords;
      const ok = noTerreiro(lat, lon, accuracy);
      ui.geo = { ok, dist: Math.round(distanciaM(terreiro(), { lat, lon })), prec: Math.round(accuracy || 0) };
      toast(ok ? 'Localização ok: dentro do terreiro.' : 'Fora do terreiro.');
    } catch (e) {
      ui.geo = { erro: msgGeo(e) };
      toast(ui.geo.erro);
    }
    avisar();
  },
  ampresq(el) { ui.presQ = ui.presQ === el.dataset.q ? null : el.dataset.q; avisar(); },
  ampresev(el) { ui.presEv = ui.presEv === el.dataset.id ? null : el.dataset.id; ui.presQ = null; ui.editar = null; ui.excluir = null; avisar(); },
  async amconfirmar(el) {
    const id = el.dataset.id;
    if ((ui.escolha[id] || 'a') !== 'p') { toast('Escolha Presente para confirmar.'); return; }
    const P = estado.amaci?.presenca;
    const a = P?.amacis.find((x) => x.id === id);
    ui.confirmando = true;
    avisar();
    try {
      let lat, lon, prec;
      if (a && a.data < P.hoje) {
        // Amaci que já passou, cadastrado pelo root: sem localização.
        if (await confirmarPresencaAmaci(id)) { delete ui.escolha[id]; toast('Presença registrada.'); }
        return;
      }
      if (emDemo()) {
        ({ lat, lon } = terreiro());
        toast('Demonstração: localização simulada no terreiro.');
      } else {
        if (!navigator.geolocation) { toast('Este aparelho não informa a localização.'); return; }
        const pos = await new Promise((ok, erro) => navigator.geolocation.getCurrentPosition(ok, erro, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }));
        ({ latitude: lat, longitude: lon, accuracy: prec } = pos.coords);
        if (!temLocal()) { toast(MSG_SEM_LOCAL); return; }
        if (!noTerreiro(lat, lon, prec)) {
          toast(`Você precisa estar no terreiro (${config().casa.nome}) para confirmar a presença (o celular indicou ${fmtDist(distanciaM(terreiro(), { lat, lon }))} do terreiro, precisão ±${Math.round(prec || 0)} m). Se estiver lá, ligue o GPS e tente de novo.`);
          return;
        }
      }
      if (await confirmarPresencaAmaci(id, lat, lon, prec)) { delete ui.escolha[id]; toast('Presença confirmada. Bom amaci!'); }
    } catch (e) {
      toast(e?.code === 1 ? 'Permita a localização para confirmar a presença.' : 'Não deu para pegar a localização. Tente de novo.');
    } finally {
      ui.confirmando = false;
      avisar();
    }
  },
};

export const mudancasPresenca = {
  ampresturma(t) { ui.presTurma = t.value; ui.presEv = null; ui.presQ = null; ui.novoMsg = null; avisar(); },
  async ampresmarcar(t) {
    // Na hora: os quadradinhos e o contador mudam antes da resposta; se der erro, busca de novo do servidor.
    const P = estado.amaci?.presencaAdmin;
    if (P) {
      const m = (P.marcas[t.dataset.ev] ||= {});
      if (t.value) m[t.dataset.aluno] = t.value; else delete m[t.dataset.aluno];
      avisar();
    }
    if (await acaoAmaci('presenca', { eventoId: t.dataset.ev, alunoId: t.dataset.aluno, status: t.value })) toast('Presença salva.');
    else carregarAmaci();
  },
};
