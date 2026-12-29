// Aba Oráculo: agenda das consultas do Oráculo (regras em shared/oraculo.js).
//   GET  /api/oferendas?lista=oraculo[&conferir=1]   a tela; conferir=1 pergunta ao ASAAS se o link pendente já foi pago
//   POST /api/oferendas { acao: 'oraculo', op, ... }
//     todos:  reservar { data, hora, consultaId? (reagendar a paga) } · pagar { id, nome, nascimento, mae, whatsapp, presencial, cpf? }
//             editarDados { id, nome, nascimento, mae, whatsapp } (reservada, marcada ou em conflito: corrige os próprios dados)
//             desistir { id } (reserva ainda não paga) · presencial { id } (pedir atendimento presencial)
//             pagarPresencial { id, cpf? } · push { endpoint, remover? } (só quem administra inscreve o aparelho)
//     admin:  publicar { publicado } (Visível para todos; nasce desligado) · config { config } · semana { semana, duracao? } (null volta à agenda antiga) · dia { data, pausas, extras } · bloquear { data, hora ('' = dia todo), bloquear } · cancelar { id, motivo }
//             bloquearPeriodo { de, ate, bloquear } (o dia todo, em cada dia do período)
//             responderPresencial { id, aceitar, valor }
//             evento { id?, data, inicio, fim, nome, telefone, nota } · eventoExcluir { id }  (compromissos da agenda da admin)
//             agendaLink { nova? } → { agendaChave } (a chave do link do calendário; nova: true troca e o link antigo para)
//   GET  /api/oferendas?lista=oraculo-ics&chave=<chave>   a agenda em iCalendar, sem sessão (o calendário do celular assina)
// Qualquer pessoa logada agenda (inclusive quem acabou de criar o cadastro), quando a aba está Visível para todos;
// desligada, só quem tem o Oráculo no perfil (Ver ou Editar) entra. Quem administra: oraculo:gerenciar.
import { HttpError, validarId, validarData } from './http.js';
import { db } from './db.js';
import { pode } from '../../shared/permissoes.js';
import { chavePessoa } from '../../shared/ervas.js';
import { randomBytes } from 'node:crypto';
import { configOraculo, validarConfig, validarSemana, validarAjuste, lerDuracao, ERRO_DURACAO, somarDias, validarEvento, horariosDoDia, agoraBR, nascimentoValido, telefoneValido, mensagemCancelamento, icsAgenda, descricaoCobranca } from '../../shared/oraculo.js';
import { definirConfig } from '../../shared/config.js';
import { configurado as asaasConfigurado, cobrarAvulso, conferirPagamento, segundosConferir, cancelarNoAsaas, conferirReservas } from './asaas.js';
import { avisarMarcadas } from './oraculoWhats.js';
import { enviarPush, enviarUm, pushConfigurado, chavePublicaPush, endpointValido } from './push.js';

const ehAdmin = (eu) => pode(eu, 'oraculo:gerenciar');
const veTodas = (eu) => ehAdmin(eu) || pode(eu, 'oraculo:ver');

async function tela(eu, extra = {}) {
  const t = await db.rpc('oraculo_tela', { chave: chavePessoa(eu), admin: veTodas(eu) });
  return { ...t, config: configOraculo(t.config), pagamento: asaasConfigurado(), push: ehAdmin(eu) ? chavePublicaPush() : '', admin: ehAdmin(eu), veTodas: veTodas(eu), ...extra };
}

const configGuardada = async (eu) => (await db.rpc('oraculo_tela', { chave: chavePessoa(eu) })).config;
const configAtual = async (eu) => configOraculo(await configGuardada(eu));

// Consultas pagas que ainda não foram avisadas: notificação nos aparelhos de quem administra e o WhatsApp do cliente.
export async function avisarPagos() {
  try {
    const r = await db.rpc('oraculo_avisos');
    if (r.pagos) await Promise.all([enviarPush(r.inscricoes), avisarMarcadas()]);
  } catch (e) { console.error('[oraculo] avisar', e?.message || e); }
}

// A tela esperando o pagamento: pergunta ao ASAAS pelos links pendentes da pessoa.
async function conferir(chave, segundos) {
  await conferirReservas(chave).catch(() => {});
  let pago = false;
  for (const p of await db.rpc('oraculo_pendentes', { chave, segundos })) {
    try { pago = (await conferirPagamento(p.asaasId)) || pago; } catch (e) { console.error('[oraculo] conferir', p.asaasId, e?.message || e); }
  }
  if (pago) await avisarPagos();
}

// Calendário assinado no celular: sem sessão, a chave secreta do link é a senha. Chave errada responde 404.
export async function agendaIcs(req, res) {
  const chave = String(req.query.chave ?? '');
  const a = /^[A-Za-z0-9_-]{32}$/.test(chave) ? await db.rpc('oraculo_agenda_ics', { chave }) : null;
  if (!a) throw new HttpError(404, 'Agenda não encontrada.');
  definirConfig(await db.rpc('config_casa'));
  const txt = icsAgenda(a);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'inline; filename="oraculo.ics"');
  res.end(txt);
}

const FECHADO = 'O Oráculo ainda não está aberto para agendamentos.';
async function exigirAberto(eu) {
  if (!veTodas(eu) && !(await db.rpc('oraculo_publicado'))) throw new HttpError(403, FECHADO);
}

export async function respostaOraculo(eu, query) {
  if (query.conferir) { await exigirAberto(eu); await conferir(chavePessoa(eu), segundosConferir(query.conferir)); }
  const t = await tela(eu);
  if (!t.publicado && !t.veTodas) throw new HttpError(403, FECHADO);
  return t;
}

function texto(v, oque, min = 3, max = 120) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (s.length < min || s.length > max) throw new HttpError(400, `Informe ${oque}.`);
  return s;
}
const hora = (v) => { if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(v))) throw new HttpError(400, 'Horário inválido.'); return v; };

async function reservar(eu, b) {
  const chave = chavePessoa(eu);
  const data = validarData(b.data);
  const h = hora(b.hora);
  const consultaId = b.consultaId ? validarId(b.consultaId, 'Consulta') : null;
  const t = await db.rpc('oraculo_tela', { chave });
  // O horário que a própria pessoa já segura (ou a consulta que está reagendando) não conta como ocupado.
  const minha = consultaId ? t.minhas.find((c) => c.id === consultaId) : t.minhas.find((c) => c.status === 'reservada');
  const livre = horariosDoDia(t, data, agoraBR(), minha && (minha.status !== 'conflito') ? minha : null).find((x) => x.hora === h);
  if (!livre) throw new HttpError(400, 'Este dia não está aberto para consultas.');
  if (!livre.livre) throw new HttpError(409, livre.motivo === 'passou' ? 'Este horário já passou.' : 'Este horário não está disponível. Escolha outro.');
  await db.rpc('oraculo_reservar', { chave, data, hora: h, consultaId, nome: t.contato.nome || eu.nome, whatsapp: t.contato.celular || '' });
  if (consultaId) await avisarMarcadas();
  return tela(eu);
}

// Os dados do formulário, validados (pagar e editarDados).
function dados(b) {
  const nascimento = nascimentoValido(b.nascimento);
  if (!nascimento) throw new HttpError(400, 'Data de nascimento inválida (use dd/mm/aa).');
  const whatsapp = telefoneValido(b.whatsapp);
  if (!whatsapp) throw new HttpError(400, 'Informe o WhatsApp com DDD.');
  return { nome: texto(b.nome, 'o nome completo'), nascimento, mae: texto(b.mae, 'o nome completo da mãe'), whatsapp };
}

async function pagar(eu, b) {
  const chave = chavePessoa(eu);
  const id = validarId(b.id, 'Consulta');
  await db.rpc('oraculo_dados', { id, chave, ...dados(b), presencial: b.presencial === true });
  await cobrar(eu, chave, id, 'consulta', '', b);
  return tela(eu);
}

async function cobrar(eu, chave, id, tipo, complemento, b) {
  if (!asaasConfigurado()) throw new HttpError(503, 'O pagamento ainda não está configurado. Fale com a casa.');
  await conferirReservas(chave, true);
  const r = await db.rpc('oraculo_cobranca_reservar', { id, chave, nome: eu.nome, tipo });
  if (r.existe) return;
  definirConfig(await db.rpc('config_casa'));
  await cobrarAvulso(eu, chave, r, descricaoCobranca() + complemento, b);
}

export async function acaoOraculo(eu, b) {
  const chave = chavePessoa(eu);
  if (!(b.op === 'push' && b.remover)) await exigirAberto(eu);
  switch (b.op) {
    case 'reservar': return reservar(eu, b);
    case 'pagar': return pagar(eu, b);
    case 'editarDados':
      await db.rpc('oraculo_dados_editar', { id: validarId(b.id, 'Consulta'), chave, ...dados(b) });
      return tela(eu);
    case 'pagarPresencial':
      await cobrar(eu, chave, validarId(b.id, 'Consulta'), 'presencial', ' · atendimento presencial', b);
      return tela(eu);
    case 'desistir': {
      const r = await db.rpc('oraculo_cancelar', { id: validarId(b.id, 'Consulta'), chave, motivo: 'Desistiu antes de pagar' });
      for (const p of r.pendentes) await cancelarNoAsaas(p);
      return tela(eu);
    }
    case 'presencial':
      await db.rpc('oraculo_presencial_pedir', { id: validarId(b.id, 'Consulta'), chave });
      return tela(eu);
    case 'push': {
      const endpoint = endpointValido(b.endpoint);
      if (!endpoint) throw new HttpError(400, 'Aparelho inválido.');
      if (b.remover) await db.rpc('push_inscrever', { endpoint, remover: true });
      else {
        if (!ehAdmin(eu)) throw new HttpError(403, 'Só quem administra o Oráculo recebe os avisos.');
        await db.rpc('push_inscrever', { endpoint, chave });
      }
      return { ok: true };
    }
    // Aviso de teste só para o aparelho que pediu: reinscreve (se tinha saído da lista, volta) e devolve o que o
    // serviço de push respondeu, para a tela explicar o erro.
    case 'pushTeste': {
      if (!ehAdmin(eu)) throw new HttpError(403, 'Só quem administra o Oráculo recebe os avisos.');
      if (!pushConfigurado()) throw new HttpError(503, 'Faltam as chaves VAPID na Vercel.');
      const endpoint = endpointValido(b.endpoint);
      if (!endpoint) throw new HttpError(400, 'Aparelho inválido.');
      await db.rpc('push_inscrever', { endpoint, chave });
      const r = await enviarUm(endpoint);
      if (r.status === 404 || r.status === 410) await db.rpc('push_inscrever', { endpoint, remover: true });
      if (!r.ok) console.error('[push] teste', r.status, r.texto);
      return { teste: r };
    }
  }
  if (!ehAdmin(eu)) throw new HttpError(403, 'Só quem administra o Oráculo pode fazer isso.');
  switch (b.op) {
    case 'publicar':
      await db.rpc('oraculo_publicar', { publicado: b.publicado === true });
      return tela(eu);
    case 'config': {
      // Os horários por dia têm ações próprias (semana e dia): aqui continuam os que já estavam.
      const atual = await configAtual(eu);
      const v = validarConfig({ ...atual, ...b.config, duracao: atual.duracao, semana: atual.semana, datas: atual.datas });
      if (v.erro) throw new HttpError(400, v.erro);
      await db.rpc('oraculo_config_salvar', { config: v.config });
      return tela(eu);
    }
    case 'semana': {
      const guardada = await configGuardada(eu), atual = configOraculo(guardada);
      const duracao = b.duracao === undefined ? atual.duracao : lerDuracao(b.duracao);
      if (duracao === null) throw new HttpError(400, ERRO_DURACAO);
      const v = b.semana === null ? { semana: null } : validarSemana(b.semana, duracao);
      if (v.erro) throw new HttpError(400, v.erro);
      // Os ajustes de data vão como estavam: o horário extra que não cabe na duração nova volta se ela for desfeita.
      await db.rpc('oraculo_config_salvar', { config: { ...atual, datas: guardada.datas || {}, duracao, semana: v.semana } });
      return tela(eu);
    }
    case 'dia': {
      const data = validarData(b.data), hoje = agoraBR().data;
      if (data < hoje || data > somarDias(hoje, 366)) throw new HttpError(400, 'Escolha um dia de hoje até 1 ano à frente.');
      const c = await configAtual(eu);
      const v = validarAjuste(b, c.duracao);
      if (v.erro) throw new HttpError(400, v.erro);
      const datas = Object.fromEntries(Object.entries(c.datas).filter(([d]) => d >= hoje && d !== data));
      if (v.ajuste) datas[data] = v.ajuste;
      await db.rpc('oraculo_config_salvar', { config: { ...c, datas } });
      return tela(eu);
    }
    case 'bloquear':
      await db.rpc('oraculo_bloqueio', { data: validarData(b.data), hora: b.hora ? hora(b.hora) : '', bloquear: b.bloquear === true });
      return tela(eu);
    case 'bloquearPeriodo': {
      const de = validarData(b.de), ate = validarData(b.ate);
      if (ate < de) throw new HttpError(400, 'O fim do período precisa ser depois do começo.');
      if ((Date.parse(ate) - Date.parse(de)) / 86400000 > 366) throw new HttpError(400, 'Período longo demais (até 1 ano).');
      await db.rpc('oraculo_bloqueio_periodo', { de, ate, bloquear: b.bloquear === true });
      return tela(eu);
    }
    case 'cancelar': {
      const motivo = String(b.motivo ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
      const r = await db.rpc('oraculo_cancelar', { id: validarId(b.id, 'Consulta'), motivo });
      for (const p of r.pendentes) await cancelarNoAsaas(p);
      const c = r.consulta;
      definirConfig(await db.rpc('config_casa'));
      return tela(eu, { cancelada: { id: c.id, whatsapp: c.whatsapp, mensagem: mensagemCancelamento({ ...c, pago: !!c.pagoEm }, motivo) } });
    }
    case 'evento': {
      const v = validarEvento(b);
      if (v.erro) throw new HttpError(400, v.erro);
      await db.rpc('oraculo_evento_salvar', { ...v.evento, id: b.id ? validarId(b.id, 'Compromisso') : null });
      return tela(eu);
    }
    case 'eventoExcluir':
      await db.rpc('oraculo_evento_excluir', { id: validarId(b.id, 'Compromisso') });
      return tela(eu);
    case 'agendaLink': {
      let agendaChave = await db.rpc('oraculo_agenda_chave');
      if (b.nova === true || !agendaChave) agendaChave = await db.rpc('oraculo_agenda_chave', { nova: randomBytes(24).toString('base64url') });
      return { agendaChave };
    }
    case 'responderPresencial': {
      const aceitar = b.aceitar === true;
      const valor = Number(String(b.valor ?? '').replace(',', '.'));
      if (aceitar && (!Number.isFinite(valor) || valor < 5 || valor > 100000)) throw new HttpError(400, 'Informe o valor da taxa do presencial.');
      await db.rpc('oraculo_presencial_responder', { id: validarId(b.id, 'Consulta'), aceitar, valor: aceitar ? Math.round(valor * 100) / 100 : null });
      return tela(eu);
    }
  }
  throw new HttpError(400, 'Ação inválida.');
}
