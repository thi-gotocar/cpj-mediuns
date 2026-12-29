// Perfil → Corrente, último bloco: aviso no aparelho quando chega cadastro novo pelo login e o Atualizar página.
// Só para quem edita Alunos (é quem recebe os Cadastros pelo login).

import { estado, pode, avisar, temPendencia } from '../estado.js';
import { api } from '../api.js';
import { emDemo } from '../auth.js';
import { toast } from '../util.js';

const CHAVE_AVISO = 'cpj-cadastro-aviso';
const avisoLigado = () => { try { return localStorage.getItem(CHAVE_AVISO) === '1'; } catch { return false; } };
const guardarAviso = (v) => { try { localStorage.setItem(CHAVE_AVISO, v ? '1' : ''); } catch { /* sem armazenamento */ } };
const base64Url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const gravar = (dados) => api('POST', '/pessoas', { acao: 'avisoCadastro', ...dados });
const recebeAvisos = () => !!navigator.serviceWorker && 'PushManager' in globalThis;
let conferido = false;
let ocupado = false;

async function alternarAviso() {
  if (emDemo()) { toast('Modo demonstração: os avisos não ligam.'); return; }
  if (!recebeAvisos()) { toast('Este aparelho não recebe avisos. No iPhone, instale o app na tela inicial.'); return; }
  if (ocupado) return;
  ocupado = true;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (avisoLigado()) {
      // A inscrição do navegador fica: o Oráculo, o amaci e o Convite para o grupo podem estar usando a mesma.
      if (sub) await gravar({ endpoint: sub.endpoint, remover: true });
      guardarAviso(false);
      toast('Avisos desligados neste aparelho.');
    } else {
      if ((await Notification.requestPermission()) !== 'granted') { toast('Sem permissão, o aparelho não mostra os avisos.'); return; }
      sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64Url(estado.alunos.cadastros.push) });
      await gravar({ endpoint: sub.endpoint });
      guardarAviso(true);
      toast('Pronto: este aparelho avisa quando chegar um cadastro novo.');
    }
  } catch (e) { toast(e.message || 'Não foi possível mudar o aviso.'); } finally { ocupado = false; avisar(); }
}

// O Oráculo pode ter cancelado a inscrição do navegador: sem ela, o botão volta a desligado; com ela, o servidor fica com a atual.
async function conferirAviso() {
  if (!recebeAvisos() || emDemo()) return;
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { await gravar({ endpoint: sub.endpoint }); return; }
    guardarAviso(false);
    avisar();
  } catch { /* sem conexão: confere na próxima abertura */ }
}

export function cardAvisos() {
  if (!pode('alunos:editar')) return '';
  const ligado = avisoLigado();
  if (ligado && !conferido) { conferido = true; setTimeout(conferirAviso); }
  const C = estado.alunos?.cadastros;
  const aviso = !C ? '' : C.push || emDemo()
    ? `<button type="button" class="btn" data-act="pfavisar" aria-pressed="${ligado}">${ligado ? '🔔 Avisos ligados neste aparelho · Desligar' : '🔕 Me avisar quando chegar um cadastro novo'}</button>`
    : '<p class="muted" style="margin:0;font-size:.85rem">Os avisos no celular não estão configurados no servidor.</p>';
  return `<div class="card pf-c-avisos"><div class="grp-h"><h2><span aria-hidden="true">🔔</span> Novos cadastros</h2></div>
    <p class="muted" style="margin:0;font-size:.85rem">Receba uma notificação neste aparelho quando alguém se cadastrar pelo login.</p>
    ${aviso}<button type="button" class="btn" data-act="pfatualizar">🔄 Atualizar página</button></div>`;
}

export const cliquesAvisos = {
  pfavisar: () => alternarAviso(),
  pfatualizar() {
    if (temPendencia()) { toast('Aguarde terminar de salvar e toque de novo.'); return; }
    location.assign('/?aviso=cadastro');   // recarrega tudo e volta para esta sub-aba (main.js)
  },
};
