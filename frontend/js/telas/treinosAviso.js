// Aviso no aparelho dos pedidos de treino: adm = o root (chegou pedido); senão, quem pediu (chegou o treino).
// Ligado fica guardado no aparelho com a conta e o endereço da inscrição: se o navegador trocou ou perdeu a inscrição (o Oráculo pode
// cancelar), o botão volta a desligado sem perguntar nada ao servidor.

import { estado, avisar, acaoPedidoTreino } from '../estado.js';
import { emDemo } from '../auth.js';
import { toast } from '../util.js';

const chave = (adm) => `cpj-treino-aviso${adm ? '-adm' : ''}`;
const ler = (adm) => { try { return localStorage.getItem(chave(adm)) || ''; } catch { return ''; } };
const guardar = (adm, v) => { try { localStorage.setItem(chave(adm), v); } catch { /* sem armazenamento */ } };
const dono = () => `${estado.me?.id || estado.me?.pessoaId || estado.me?.nome}|`;
const ligado = (adm) => ler(adm).startsWith(dono());
const base64Url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const recebe = () => !!navigator.serviceWorker && 'PushManager' in globalThis;
const conferido = new Set();
async function conferir(adm) {
  if (conferido.has(adm) || !recebe()) return;
  conferido.add(adm);
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription().catch(() => null);
  if (ligado(adm) && ler(adm) !== dono() + sub?.endpoint) { guardar(adm, ''); avisar(); }
}

export function botaoAviso(adm) {
  if (!estado.diario?.push && !emDemo()) return adm ? '<p class="muted di-ac-nota">Os avisos no celular não estão configurados no servidor.</p>' : '';
  const sim = ligado(adm);
  if (sim) setTimeout(() => conferir(adm));
  return `<button type="button" class="btn small di-mais" data-act="tnpdaviso" data-v="${adm ? 'adm' : ''}" aria-pressed="${sim}">${sim ? '🔔 Aviso ligado neste aparelho · Desligar' : adm ? '🔕 Me avisar quando chegar um pedido' : '🔕 Me avisar quando o treino chegar'}</button>`;
}

let ocupado = false;
export async function alternarAviso(adm) {
  if (emDemo()) { toast('Modo demonstração: os avisos não ligam.'); return; }
  if (!recebe()) { toast('Este aparelho não recebe avisos. No iPhone, instale o app na tela inicial.'); return; }
  if (ocupado) return;
  ocupado = true;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (ligado(adm)) {
      // A inscrição do navegador fica: os outros avisos usam a mesma.
      if (sub && !(await acaoPedidoTreino('avisoTreino', { endpoint: sub.endpoint, adm, remover: true }))) return;
      guardar(adm, '');
      toast('Aviso desligado neste aparelho.');
      return;
    }
    if ((await Notification.requestPermission()) !== 'granted') { toast('Sem permissão, o aparelho não mostra os avisos.'); return; }
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64Url(estado.diario.push) });
    if (!(await acaoPedidoTreino('avisoTreino', { endpoint: sub.endpoint, adm }))) return;
    guardar(adm, dono() + sub.endpoint);
    toast('Pronto: este aparelho vai avisar.');
  } catch (e) { toast(e.message || 'Não foi possível mudar o aviso.'); } finally { ocupado = false; avisar(); }
}
