// Diário: Sino de Exu e Pomba Gira (balançar o celular ou tocar o sino abre uma carta de choque de realidade do dia).

import { avisar, publicarSino } from '../estado.js';
import { token } from '../auth.js';
import { esc, toast, hoje } from '../util.js';
import { conselhoSinoDe, sortearConselhoSino, detectarChacoalho } from '/shared/sino.js';
import { ui } from './diarioComum.js';

// Guardado só neste aparelho até o fim do dia (como a Carta do dia), vinculado ao fim do token.
const CHAVE_SINO = 'cpj.sino';

let sinoMem = null;
let ouvindoSensor = false;
let sensorEstado = 'idle'; // 'idle' | 'ok' | 'negado'
const estChacoalho = { picos: 0, ultimoPico: 0, ultimoDisparo: 0 };

const fimToken = () => String(token() || '').slice(-16);

function conselhoDeHoje() {
  let v = sinoMem;
  try { v = JSON.parse(localStorage.getItem(CHAVE_SINO) || 'null') || sinoMem; } catch { /* fica na memória */ }
  return v && v.t === fimToken() && v.data === hoje() ? conselhoSinoDe(v.id) : null;
}

function guardarConselho(id) {
  sinoMem = { t: fimToken(), data: hoje(), id };
  try { localStorage.setItem(CHAVE_SINO, JSON.stringify(sinoMem)); } catch { /* fica na memória */ }
}

const temSensor = () => typeof window !== 'undefined' && typeof window.DeviceMotionEvent !== 'undefined';
const precisaPermissaoSensor = () => temSensor() && typeof window.DeviceMotionEvent.requestPermission === 'function';

function aoMover(ev) {
  if (document.hidden || !document.getElementById('di-sino-fechado')) {
    pararSensor();
    return;
  }
  const acc = ev.accelerationIncludingGravity || ev.acceleration;
  if (detectarChacoalho(acc, estChacoalho)) {
    tocarSino();
  }
}

function iniciarSensor() {
  if (ouvindoSensor || !temSensor()) return;
  window.addEventListener('devicemotion', aoMover);
  ouvindoSensor = true;
}

function pararSensor() {
  if (!ouvindoSensor) return;
  window.removeEventListener('devicemotion', aoMover);
  ouvindoSensor = false;
}

function tocarSino() {
  if (conselhoDeHoje()) return;
  pararSensor();
  guardarConselho(sortearConselhoSino());
  try { navigator.vibrate?.([40, 35, 65]); } catch { /* nem todo aparelho vibra */ }
  ui.sinoTocou = true;
  avisar();
  ui.sinoTocou = false;
}

// Sino central ladeado pelo tridente reto de Exu (esq.) e pelo tridente curvo de Pomba Gira (dir.).
function svgSinoTridentes() {
  return `<svg class="di-sino-svg" viewBox="0 0 148 92" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g class="di-sino-tri-esq">
      <path d="M24 76 V20 M14 34 V24 L14 20 M34 34 V24 L34 20 M14 34 H34"/>
      <path d="M20 24 L24 16 L28 24 M11 25 L14 18 L17 25 M31 25 L34 18 L37 25"/>
    </g>
    <g class="di-sino-corpo">
      <path d="M74 14 V20"/>
      <circle cx="74" cy="12" r="3"/>
      <path class="f" d="M54 62 C54 38 60 22 74 22 C88 22 94 38 94 62 L99 68 H49 L54 62 Z"/>
      <path d="M68 68 C68 74 80 74 80 68"/>
      <path d="M44 42 C41 47 41 53 44 58 M104 42 C107 47 107 53 104 58" opacity=".55"/>
    </g>
    <g class="di-sino-tri-dir">
      <path d="M124 76 V20 M112 22 C112 36 136 36 136 22"/>
      <path d="M120 24 L124 16 L128 24 M109 26 L112 18 L116 25 M132 25 L136 18 L139 26"/>
    </g>
  </svg>`;
}

// Tridente da linha na carta aberta: reto (Exu) ou curvo (Pomba Gira).
function svgTridenteLinha(linha) {
  if (linha === 'pomba-gira') {
    return `<svg class="di-sino-emblema" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M32 56 V14 M16 18 C16 36 48 36 48 18"/>
      <path d="M27 19 L32 10 L37 19 M12 23 L16 14 L21 22 M43 22 L48 14 L52 23"/>
      <path d="M24 56 H40" opacity=".6"/>
    </svg>`;
  }
  return `<svg class="di-sino-emblema" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M32 56 V14 M18 32 V18 M46 32 V18 M18 32 H46"/>
    <path d="M27 19 L32 10 L37 19 M14 23 L18 14 L22 23 M42 23 L46 14 L50 23"/>
    <path d="M24 56 H40" opacity=".6"/>
  </svg>`;
}

// Recado sincero, uma linha das Mensagens do dia (diario.js): com o Sino no ar (ou para o root). O sensor de balançar só
// liga com a linha aberta (fechada, aoMover não acha o sino na tela e desliga).
export const veSino = (D) => !!(D.sino || D.root);
export const resumoSino = () => (conselhoDeHoje() ? 'Seu recado de hoje' : 'Toque o sino');
export function corpoSino(D) {
  const chave = D.root ? `<label class="of-sw"><input type="checkbox" role="switch" data-act="disinopub" ${D.sino ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Recado sincero visível para todos</b></label>
    ${D.sino ? '' : '<p class="muted" style="margin:0;font-size:.85rem">Desligado: só o root vê o Recado sincero.</p>'}` : '';
  const C = conselhoDeHoje();
  if (C) {
    pararSensor();
    const titulo = C.linha === 'pomba-gira' ? 'Conselho de Pomba Gira' : 'Conselho de Exu';
    return `<div class="di-sino-card">
      <div class="di-sino-carta${ui.sinoTocou ? ' badala' : ''}">
        ${svgTridenteLinha(C.linha)}
        <p class="di-sino-l">${titulo}</p>
        <p class="di-sino-t">${esc(C.texto)}</p>
        <p class="muted di-sino-nota">Volte amanhã para tocar o sino novamente.</p>
      </div>
      ${chave}
    </div>`;
  }

  // Em Android/navegadores sem requestPermission (ou no iOS após permissão concedida), religa o detector.
  if (temSensor() && (!precisaPermissaoSensor() || sensorEstado === 'ok')) {
    iniciarSensor();
  }

  const btSensor = precisaPermissaoSensor() && sensorEstado !== 'ok'
    ? `<button type="button" class="btn small" data-act="disinosensor">📱 Ativar balançar</button>`
    : '';
  const dica = precisaPermissaoSensor() && sensorEstado === 'ok'
    ? 'Balançar ativado — chacoalhe o celular ou toque no sino para receber o recado sincero de hoje.'
    : precisaPermissaoSensor() && sensorEstado === 'negado'
      ? 'Toque no sino abaixo para receber o recado sincero de hoje.'
      : 'Balance o celular ou toque no sino para receber o recado sincero de hoje.';

  return `<div id="di-sino-fechado" class="di-sino-card">
    <p class="muted di-sino-p">${dica}</p>
    <button type="button" class="di-sino-bt" data-act="disino" aria-label="Tocar o sino do Recado sincero">
      ${svgSinoTridentes()}
    </button>
    <div class="di-sino-acoes">
      <button type="button" class="btn small primary" data-act="disino">🔔 Tocar o sino</button>
      ${btSensor}
    </div>
    ${chave}
  </div>`;
}

export const cliquesSino = {
  disino() {
    tocarSino();
  },
  async disinosensor() {
    if (!precisaPermissaoSensor()) return;
    try {
      const r = await window.DeviceMotionEvent.requestPermission();
      if (r === 'granted') {
        sensorEstado = 'ok';
        iniciarSensor();
        toast('Pronto! Balance o celular para tocar o sino.');
      } else {
        sensorEstado = 'negado';
        toast('Permissão do sensor negada. Você pode tocar no sino para abrir.');
      }
    } catch {
      sensorEstado = 'negado';
      toast('Não foi possível ativar o sensor. Toque no sino para abrir.');
    }
    avisar();
  },
};

export const mudancasSino = {
  async disinopub(t) {
    if (await publicarSino(t.checked)) toast(t.checked ? 'Recado sincero visível para todos.' : 'Recado sincero: só o root vê.');
    else t.checked = !t.checked;
  },
};
