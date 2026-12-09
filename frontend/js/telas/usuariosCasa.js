// Admin root: a Casa (nome, logo, local), módulos (com senha), ensaio do banco, configurações e Regras da casa.

import { MODULOS } from '/shared/permissoes.js';
import { estado, salvarConfigCasa, salvarCasa, salvarRegrasCasa, salvarDiaGira, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { emDemo } from '../auth.js';
import { api } from '../api.js';
import { abrirImagem, base64 } from '../foto.js';
import { CAMPOS_CONFIG, CAMPOS_CASA, LIMITES_RAIO, config, logoCasa, validarCasa, moduloLigado, diaDaGira, DIAS_SEMANA, SEGUNDO_CAMBONE, LIMITES_REGRAS } from '/shared/config.js';
import { abertosRoot, cabRoot } from './usuariosComum.js';

// Identidade da casa: o que muda de um terreiro para outro (shared/config.js CASA_PADRAO). A logo grava ao escolher.
export function cardCasa() {
  const c = config().casa;
  return `<div class="card adm root">${cabRoot('casa', '🕊️ Identidade da casa')}${!abertosRoot.has('casa') ? '' : `
    <div class="casa-logo"><img src="${logoCasa()}" alt="Logo da casa"><div>
      <label class="btn small">📷 Trocar logo<input type="file" accept="image/*" data-act="casalogo" hidden></label>
      <p class="muted" style="margin:6px 0 0;font-size:.85rem">De preferência quadrada. Vira também o ícone de quem instalar o app.</p></div></div>
    <form id="f-casa" class="cfg-form" autocomplete="off">
      ${CAMPOS_CASA.map(([k, rotulo, max, dica]) => `<label class="field">${rotulo}<input type="text" name="${k}" maxlength="${max}" value="${esc(c[k])}" ${k === 'nome' ? 'required' : ''}>${dica ? `<small class="muted">${dica}</small>` : ''}</label>`).join('')}
      <label class="field">Localização (latitude, longitude)<input type="text" name="local" id="casa-local" maxlength="60" value="${c.lat == null ? '' : `${c.lat}, ${c.lon}`}" placeholder="-23.55052, -46.63331">
        <small class="muted">Confere se a pessoa está no terreiro para pegar a senha da fila e confirmar o amaci. Copie do Google Maps ou, estando na casa, use o botão.</small></label>
      <button class="btn small" type="button" data-act="casalocal">📍 Usar a localização deste aparelho</button>
      <label class="field">Distância aceita, em metros<input type="number" name="raio" min="${LIMITES_RAIO[0]}" max="${LIMITES_RAIO[1]}" required value="${c.raio}"></label>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" type="submit">Salvar</button></div>
    </form>`}</div>`;
}

export async function salvarIdentidade(form) {
  const dados = Object.fromEntries([...CAMPOS_CASA.map(([k]) => k), 'local', 'raio'].map((k) => [k, form.elements[k].value]));
  const { erro } = validarCasa(dados);
  if (erro) { toast(erro); return; }
  if (await salvarCasa({ acao: 'casa', casa: dados })) toast('Identidade da casa salva.');
}

// Senha root digitada para abrir os Módulos: vai de novo ao salvar. Fica só na memória, até recolher o bloco.
let senhaModulos = '';

const formSenhaModulos = () => `<form id="f-modsenha" class="cfg-form" autocomplete="off">
      <label class="field">Senha root<input type="password" name="senha" required autocomplete="new-password"><small class="muted">Só quem cuida do app muda os módulos.</small></label>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" type="submit">Abrir</button></div>
    </form>`;

export async function abrirModulos(form) {
  const senha = form.elements.senha.value;
  try {
    await api('POST', '/usuarios', { acao: 'modulosAbrir', senha });
    if (abertosRoot.has('modulos')) senhaModulos = senha;
    avisar();
  } catch (e) { toast(e.message); }
}

// Ensaio da atualização do banco: null, 'rodando' ou a resposta da API.
let ensaio = null;

function blocoEnsaio() {
  const r = ensaio;
  const res = !r ? '' : r === 'rodando' ? '<p class="muted" style="margin:0">Conferindo…</p>'
    : r.ok ? '<p style="margin:0">✅ A atualização do banco passa: nada trava a próxima versão.</p>'
      : `<p style="margin:0">⚠️ A atualização do banco trava com os dados de hoje. Mande este texto para quem cuida do app:</p>
        <pre class="muted" style="white-space:pre-wrap;word-break:break-word;font-size:.8rem;margin:0">${esc([r.mensagem, r.indice && 'Índice: ' + r.indice, r.tabela && 'Tabela: ' + r.tabela, r.detalhe, r.onde].filter(Boolean).join('\n'))}</pre>`;
  return `<div class="cfg-form" style="border-top:1px solid var(--line, #ddd);padding-top:10px">
      <p class="muted" style="margin:0;font-size:.85rem">Roda a atualização do banco e desfaz no fim, sem mudar nada. Leva alguns segundos.</p>
      <div class="row"><button class="btn small" type="button" data-act="ensaiobanco" ${r === 'rodando' ? 'disabled' : ''}>🩺 Conferir a atualização do banco</button></div>
      ${res}</div>`;
}

// Módulos que a casa usa. Desligar só esconde: os dados continuam guardados.
export function cardModulos() {
  return `<div class="card adm root">${cabRoot('modulos', '🧩 Módulos', `${MODULOS.filter(([k]) => moduloLigado(k)).length} de ${MODULOS.length} ligados`)}${!abertosRoot.has('modulos') ? '' : !senhaModulos ? formSenhaModulos() : `
    <p class="muted" style="margin:0;font-size:.85rem">Desligado, some para todos, inclusive para o root. Nada é apagado: ao religar, volta como estava.</p>
    <form id="f-modulos" class="cfg-form" autocomplete="off">
      ${MODULOS.map(([k, nome, dica]) => `<label class="of-sw"><input type="checkbox" role="switch" name="${k}" ${moduloLigado(k) ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><span><b>${nome}</b><br><small class="muted">${dica}</small></span></label>`).join('')}
      <div class="row" style="justify-content:flex-end"><button class="btn primary" type="submit">Salvar</button></div>
    </form>${blocoEnsaio()}`}</div>`;
}

export async function salvarModulos(form) {
  const desligados = MODULOS.map(([k]) => k).filter((k) => !form.elements[k].checked);
  // Recarrega: as permissões de quem está logado mudam junto.
  if (await salvarCasa({ acao: 'modulos', senha: senhaModulos, desligados })) location.reload();
}

// Quadrada, 512 px, com fundo branco (o ícone do iPhone não aceita transparência); PNG pesado demais sai com menos cores.
async function enviarLogo(arquivo) {
  try {
    const img = await abrirImagem(arquivo);
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 512, 512);
    const k = Math.min(512 / img.width, 512 / img.height);
    ctx.drawImage(img, (512 - img.width * k) / 2, (512 - img.height * k) / 2, img.width * k, img.height * k);
    const png = () => new Promise((ok) => c.toBlob(ok, 'image/png'));
    let blob = await png();
    for (const passo of [16, 32, 64]) {
      if (blob.size <= 600 * 1024) break;
      const d = ctx.getImageData(0, 0, 512, 512);
      for (let i = 0; i < d.data.length; i++) if (i % 4 !== 3) d.data[i] = Math.round(d.data[i] / passo) * passo;
      ctx.putImageData(d, 0, 0);
      blob = await png();
    }
    if (await salvarCasa({ acao: 'casaLogo', logo: await base64(blob) })) toast('Logo trocada.');
  } catch { toast('Não consegui abrir essa imagem.'); }
}

// Nomes e textos da casa que antes ficavam fixos no app (shared/config.js).
export function cardConfig() {
  const c = config();
  return `<div class="card adm root">${cabRoot('config', '🏠 Nomes e textos')}${!abertosRoot.has('config') ? '' : `
    <p class="muted" style="margin:0;font-size:.85rem">Campo em branco volta ao texto padrão.</p>
    <form id="f-config" class="cfg-form" autocomplete="off">
      ${CAMPOS_CONFIG.map(([k, rotulo, max, dica]) => `<label class="field">${rotulo}<input type="text" name="${k}" maxlength="${max}" value="${esc(c[k])}">${dica ? `<small class="muted">${dica}</small>` : ''}</label>`).join('')}
      <div class="row" style="justify-content:flex-end"><button class="btn primary" type="submit">Salvar</button></div>
    </form>`}</div>`;
}

export async function salvarConfig(form) {
  const dados = Object.fromEntries(CAMPOS_CONFIG.map(([k]) => [k, form.elements[k].value]));
  if (await salvarConfigCasa(dados)) toast('Configurações salvas.');
}

// Regras da casa: o jeito deste terreiro conduzir a escala e a limpeza (o sorteio e o Remanejar faltas seguem estas regras).
export function cardRegras() {
  const r = config().regras;
  const [sMin, sMax] = LIMITES_REGRAS.suporteMinimo;
  const [tMin, tMax] = LIMITES_REGRAS.turmasLimpeza;
  const numeros = (min, max, atual) => Array.from({ length: max - min + 1 }, (_, i) => min + i)
    .map((n) => `<option value="${n}" ${n === atual ? 'selected' : ''}>${n}</option>`).join('');
  return `<div class="card adm root">${cabRoot('regras', '⚖️ Regras da casa')}${!abertosRoot.has('regras') ? '' : `
    <p class="muted" style="margin:0;font-size:.85rem">As da escala valem no próximo sorteio ou Remanejar faltas. A escala já sorteada não muda.</p>
    <form id="f-regras" class="cfg-form" autocomplete="off">
      <label class="field">Dia da semana das giras<select name="diaGira">${DIAS_SEMANA.map((t, i) => `<option value="${i}" ${i === diaDaGira() ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <small class="muted">Nesse dia, a aba Gira tem a Ausência antecipada, com ou sem evento na agenda.</small></label>
      <label class="field">Mínimo de pessoas no Suporte<select name="suporteMinimo">${numeros(sMin, sMax, r.suporteMinimo)}</select>
        <small class="muted">Faltando gente no Suporte, cambones que sobram vão para lá antes do 2º cambone. Com 0, ninguém vai obrigado.</small></label>
      <label class="field">Máximo de pessoas no Suporte<select name="suporteMaximo"><option value="0" ${!r.suporteMaximo ? 'selected' : ''}>Sem limite</option>${numeros(1, LIMITES_REGRAS.suporteMaximo[1], r.suporteMaximo)}</select>
        <small class="muted">Passando disso, quem sobra vira 2º cambone de qualquer médium. O Suporte só passa do máximo com todo médium já com dois.</small></label>
      <label class="field">Quem recebe o 2º cambone primeiro<select name="segundoCambone">${SEGUNDO_CAMBONE.map(([k, t]) => `<option value="${k}" ${k === r.segundoCambone ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <small class="muted">Só quando sobra cambone depois de todo médium ter o seu. Nunca mais de dois por médium.</small></label>
      <label class="field">Turmas da limpeza<select name="turmasLimpeza">${numeros(tMin, tMax, r.turmasLimpeza)}</select>
        <small class="muted">O rodízio vai da turma 1 até esta. Para diminuir, tire antes as pessoas das turmas que vão sair.</small></label>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" type="submit">Salvar regras</button></div>
    </form>`}</div>`;
}

export async function salvarRegras(form) {
  const regras = {
    suporteMinimo: Number(form.elements.suporteMinimo.value),
    suporteMaximo: Number(form.elements.suporteMaximo.value),
    segundoCambone: form.elements.segundoCambone.value,
    turmasLimpeza: Number(form.elements.turmasLimpeza.value),
  };
  if (regras.suporteMaximo && regras.suporteMaximo < regras.suporteMinimo) { toast('O máximo no Suporte não pode ser menor que o mínimo.'); return; }
  const maior = Math.max(0, ...estado.pessoas.map((p) => Number(p.limpeza) || 0));
  if (regras.turmasLimpeza < maior) { toast(`Há gente na turma ${maior} da limpeza. Mude a turma dessas pessoas antes de diminuir.`); return; }
  // O dia das giras é gravado à parte (sistema.dia_gira), só quando muda. Lido antes: salvar as regras redesenha o formulário.
  const dia = Number(form.elements.diaGira.value);
  if (!(await salvarRegrasCasa(regras))) return;
  if (dia !== diaDaGira() && !(await salvarDiaGira(dia))) return;
  toast('Regras salvas.');
}

export const cliquesCasa = {
  dobrarroot(el) { if (emDemo() && el.dataset.k !== 'visitas') { toast('Modo demonstração: os blocos do Admin root não abrem.'); return; } const k = el.dataset.k; if (k === 'modulos') senhaModulos = ''; if (abertosRoot.has(k)) abertosRoot.delete(k); else abertosRoot.add(k); avisar(); },
  async ensaiobanco() {
    ensaio = 'rodando';
    avisar();
    try { ensaio = await api('POST', '/usuarios', { acao: 'ensaioBanco', senha: senhaModulos }); } catch (e) { ensaio = null; toast(e.message); }
    avisar();
  },
  casalocal() {
    if (!navigator.geolocation) { toast('Este aparelho não informa a localização.'); return; }
    toast('Pegando a localização…');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const campo = document.getElementById('casa-local');
      if (!campo) return;
      campo.value = `${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`;
      toast(`Localização preenchida (precisão ±${Math.round(coords.accuracy)} m). Toque em Salvar.`);
    }, () => toast('Não deu para pegar a localização. Confira a permissão.'), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  },
};

export const mudancasCasa = {
  casalogo(t) { const f = t.files?.[0]; t.value = ''; if (f) enviarLogo(f); },
};
