// Aba Reformas: mensagem, administradores, aportes, saldo e pendências da reforma da casa.
// Editor = root ou administrador da aba; os outros só leem, e só quando o editor liga Visível para todos.
import { estado, avisar, pode } from './estado.js';
import { api } from './api.js';
import { toast } from './util.js';

export const veReformas = () => pode('usuarios:gerenciar') || !!estado.me?.reformasAdmin || !!estado.me?.reformasPublicada;

export async function carregarReformas() {
  try { estado.reformas = await api('GET', '/giras?lista=reformas'); } catch (e) { estado.reformas = { erro: e.message }; }
  avisar();
}

// Toda operação devolve o mesmo objeto do GET (a tela não busca de novo).
export async function acaoReformas(op, dados = {}) {
  try {
    estado.reformas = await api('POST', '/giras', { acao: 'reformas', op, ...dados });
    if (op === 'publicar') estado.me = { ...estado.me, reformasPublicada: !!estado.reformas.publicada };
    avisar();
    return true;
  } catch (e) {
    toast(e.message);
    avisar();
    return false;
  }
}
