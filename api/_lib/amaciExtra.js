// Sub-aba Ex-alunos da aba Amaci. Rotas em api/pessoas:
//   GET  ?lista=amaciExtra[&conferir=1]   aluno: calendário e as compras dele; admin da aba: todos os compradores
//   POST { acao: 'amaciExtra', op, ... }
//     aluno: pagar { eventoId, cpf? } · plano { cpf? } · usarPlano { eventoId } · repor { eventoId } · desistir { id }
//     admin da aba: presenca { id, presente } · recusar { id }
//     root:  visivel { visivel } (a sub-aba para os ex-alunos) · aba { visivel } (a aba Amaci inteira: o Ver do perfil Ex-alunos) · config { valor, vagas, planoValor, planoVisivel, repor } · vagas { eventoId, vagas } · push { endpoint, remover? }
// A vaga, o valor e a cobrança saem do banco; o pagamento é confirmado pelo webhook do ASAAS (ou pela conferência).
import { HttpError, validarId, hojeBR } from './http.js';
import { db } from './db.js';
import { pode, normalizarAbas } from '../../shared/permissoes.js';
import { chavePessoa } from '../../shared/ervas.js';
import { turmaDeExAlunos, turmaDasFaltas } from '../../shared/amaci.js';
import { DESCRICAO_AVULSO, DESCRICAO_PLANO, VAGAS_MAX, amacisAbertos, faltasParaRepor, origemDaReposicao, lerValor } from '../../shared/amaciExtra.js';
import { configurado as asaasConfigurado, cobrarAvulso, conferirPagamento, cancelarNoAsaas, conferirReservas } from './asaas.js';
import { enviarPush, chavePublicaPush, endpointValido } from './push.js';

const ehAdmin = (eu) => pode(eu, 'amaci:editar');
const ehRoot = (eu) => pode(eu, 'usuarios:gerenciar');
const semSenha = (eu) => eu.grupo === 'alunos' && !eu.temSenha;

// Pagamentos ainda não avisados: notificação nos aparelhos de quem pediu o aviso.
export async function avisarAmaciPago() {
  try {
    const r = await db.rpc('amaci_extra_avisos');
    if (r.pagos) await enviarPush(r.inscricoes);
  } catch (e) { console.error('[amaci] avisar', e?.message || e); }
}

// O que o aluno pode ver e fazer, a partir do que o banco devolveu (só as compras e presenças dele).
function doAluno(eu, d) {
  const hoje = hojeBR();
  // Ex-aluno: turma concluída ou chamada Ex-alunos, ou quem está em Pessoas → Ex-alunos.
  const turma = d.turmas.find((t) => t.id === eu.turmaId);
  const concluido = !!eu.exAluno || turmaDeExAlunos(turma);
  const meus = new Set(d.compras.map((c) => c.eventoId));
  const turmaId = turmaDasFaltas(turma, d.aluno?.turmaOrigem);
  const faltas = faltasParaRepor({ eventos: d.eventos, turmaId, presencas: d.presencas, compras: d.compras, hoje });
  const abertos = new Set(amacisAbertos(d.eventos, d.turmas).map((e) => e.id));
  const eventos = d.eventos.filter((e) => abertos.has(e.id) || meus.has(e.id)).map((e) => {
    const origem = e.data >= hoje ? origemDaReposicao(e, faltas, turmaId) : null;
    const limite = e.vagas ?? d.config.vagas;
    // Paga o ex-aluno ou quem faltou (o mesmo orixá, em outra turma); o Repor, sem custo, só quem foi
    // autorizado no cadastro e com o interruptor geral ligado.
    return { id: e.id, data: e.data, nome: e.nome, livres: Math.max(0, limite - e.ocupadas), podePagar: concluido || !!origem,
      ...(origem ? { repoe: origem.nome, origemId: origem.id, podeRepor: !!d.config.repor && !!d.aluno?.repor } : {}) };
  });
  return {
    // Ex-aluno: o interruptor da Configuração; desligado, só quem já tem pedido (para não perder o Pix nem a confirmação).
    visivel: concluido ? d.config.visivel !== false || d.compras.length > 0 : eventos.some((e) => e.origemId) || d.compras.length > 0,
    hoje, concluido, eventos,
    compras: d.compras.map(({ alunoNome, turma, ...c }) => ({ ...c, valor: Number(c.valor) })),
    planoAno: d.compras.find((c) => c.tipo === 'plano' && c.status === 'paga' && c.ano === Number(hoje.slice(0, 4)))?.ano || null,
    config: { valor: d.config.valor, planoValor: d.config.planoVisivel ? d.config.planoValor : 0 },
    pagamento: asaasConfigurado(), precisaCpf: !d.cliente, semSenha: semSenha(eu),
  };
}

// A aba Amaci para os ex-alunos é a do perfil Ex-alunos (Acessos e perfis): um lugar só, com dois jeitos de mudar.
const abasExAluno = async () => normalizarAbas((await db.rpc('perfis_config')).find((f) => f.chave === 'ex_aluno')?.abas);

async function tela(eu) {
  if (eu.grupo === 'alunos') {
    const d = await db.rpc('amaci_extra_tela', { alunoId: eu.alunoId });
    if (!d.publicada) throw new HttpError(403, 'A aba Amaci ainda não está liberada.');
    return doAluno(eu, d);
  }
  if (!ehAdmin(eu)) return { visivel: false };
  const [d, abasEx] = await Promise.all([db.rpc('amaci_extra_tela'), ehRoot(eu) ? abasExAluno() : null]);
  const abertos = new Set(amacisAbertos(d.eventos, d.turmas).map((e) => e.id));
  const comprados = new Set(d.compras.map((c) => c.eventoId));
  return {
    visivel: true, admin: true, hoje: hojeBR(),
    eventos: d.eventos.filter((e) => abertos.has(e.id) || comprados.has(e.id))
      .map((e) => ({ id: e.id, data: e.data, nome: e.nome, vagas: e.vagas, limite: e.vagas ?? d.config.vagas, ocupadas: e.ocupadas })),
    compras: d.compras.map((c) => ({ ...c, valor: Number(c.valor) })),
    ...(ehRoot(eu) ? { root: true, abaExAlunos: abasEx.amaci.ver, config: d.config, push: chavePublicaPush() } : {}),
  };
}

export async function respostaAmaciExtra(eu, query = {}) {
  if (query.conferir && eu.grupo === 'alunos' && !eu.verComo) {
    await conferirReservas(chavePessoa(eu)).catch(() => {});
    for (const p of await db.rpc('amaci_extra_pendentes', { alunoId: eu.alunoId })) {
      try { await conferirPagamento(p.asaasId); } catch (e) { console.error('[amaci] conferir', p.asaasId, e?.message || e); }
    }
    await avisarAmaciPago();
  }
  return tela(eu);
}

// Gera o Pix (aula avulsa ou plano anual).
async function cobrar(eu, b, plano, origemId) {
  if (!asaasConfigurado()) throw new HttpError(503, 'O pagamento ainda não está configurado. Fale com a casa.');
  const chave = chavePessoa(eu);
  await conferirReservas(chave, true);
  const r = await db.rpc('amaci_extra_cobrar', { alunoId: eu.alunoId, nome: eu.nome, ...(plano ? { plano: true } : { eventoId: b.eventoId, origemId }) });
  if (!r.existe) await cobrarAvulso(eu, chave, r, plano ? DESCRICAO_PLANO : DESCRICAO_AVULSO, b);
}

const OPS_ADMIN = ['presenca', 'recusar', 'config', 'visivel', 'aba', 'vagas', 'push'];

async function acaoAluno(eu, b) {
  if (OPS_ADMIN.includes(b.op)) throw new HttpError(403, 'Só quem administra a aba Amaci pode mudar isso.');
  if (semSenha(eu)) throw new HttpError(403, 'Crie a sua senha para comprar ou pedir reposição.');
  const t = await tela(eu);   // confere a aba visível e o que esta pessoa pode
  const dados = { alunoId: eu.alunoId, nome: eu.nome };
  const evento = () => {
    const e = t.eventos.find((x) => x.id === b.eventoId);
    if (!e || e.data < t.hoje) throw new HttpError(404, 'Este amaci não está mais aberto.');
    return e;
  };
  const exAluno = () => { if (!t.concluido) throw new HttpError(403, 'A compra é para ex-alunos.'); };
  if (b.op === 'pagar') {
    const e = evento();
    if (!e.podePagar) throw new HttpError(403, 'A compra é para ex-alunos e para quem faltou neste orixá.');
    await cobrar(eu, b, false, e.origemId);
  }
  else if (b.op === 'plano') { exAluno(); await cobrar(eu, b, true); }
  else if (b.op === 'usarPlano') { exAluno(); await db.rpc('amaci_extra_incluir', { ...dados, eventoId: evento().id, tipo: 'plano_dia' }); }
  else if (b.op === 'repor') {
    const e = evento();
    if (!e.origemId) throw new HttpError(409, 'Você não tem falta deste orixá para repor aqui.');
    if (!e.podeRepor) throw new HttpError(409, 'A reposição sem custo não está autorizada para você. Dá para pagar pelo amaci.');
    await db.rpc('amaci_extra_incluir', { ...dados, eventoId: e.id, tipo: 'reposicao', origemId: e.origemId });
  } else if (b.op === 'desistir') {
    const r = await db.rpc('amaci_extra_cancelar', { id: validarId(b.id, 'Pedido'), alunoId: eu.alunoId });
    for (const p of r.pendentes) await cancelarNoAsaas(p);
  } else throw new HttpError(400, 'Ação inválida.');
  return tela(eu);
}

const inteiro = (v) => (Number.isInteger(v) && v >= 0 && v <= VAGAS_MAX ? v : null);

export async function acaoAmaciExtra(eu, b) {
  if (eu.grupo === 'alunos') return acaoAluno(eu, b);
  if (!ehAdmin(eu)) throw new HttpError(403, 'Só quem administra a aba Amaci pode mudar isso.');
  if (b.op === 'presenca') {
    if (typeof b.presente !== 'boolean') throw new HttpError(400, 'Situação inválida.');
    await db.rpc('amaci_extra_presenca', { id: validarId(b.id, 'Pedido'), presente: b.presente });
    return tela(eu);
  }
  if (b.op === 'recusar') {
    await db.rpc('amaci_extra_cancelar', { id: validarId(b.id, 'Pedido') });
    return tela(eu);
  }
  if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root muda a configuração do Amaci.');
  if (b.op === 'config') {
    const valor = lerValor(b.valor), planoValor = lerValor(b.planoValor), vagas = inteiro(Number(b.vagas || 0));
    if (valor === null || planoValor === null) throw new HttpError(400, 'Valor inválido.');
    if (vagas === null) throw new HttpError(400, `Vagas: de 0 a ${VAGAS_MAX}.`);
    const { visivel } = await db.rpc('amaci_extra_config');   // tem interruptor próprio: fica como está
    await db.rpc('amaci_extra_config_salvar', { valor, vagas, planoValor, planoVisivel: !!b.planoVisivel, repor: b.repor !== false, visivel: visivel !== false });
  } else if (b.op === 'visivel') {
    if (typeof b.visivel !== 'boolean') throw new HttpError(400, 'Informe se a aba fica visível.');
    await db.rpc('amaci_extra_config_salvar', { ...(await db.rpc('amaci_extra_config')), visivel: b.visivel });
  } else if (b.op === 'aba') {
    if (typeof b.visivel !== 'boolean') throw new HttpError(400, 'Informe se a aba fica visível.');
    await db.rpc('perfil_config_salvar', { chave: 'ex_aluno', abas: { ...(await abasExAluno()), amaci: { ver: b.visivel, editar: false } } });
  } else if (b.op === 'vagas') {
    const padrao = b.vagas === '' || b.vagas === null;
    const vagas = padrao ? null : inteiro(Number(b.vagas));
    if (!padrao && vagas === null) throw new HttpError(400, `Vagas: de 0 a ${VAGAS_MAX}.`);
    await db.rpc('amaci_extra_vagas_salvar', { eventoId: validarId(b.eventoId, 'Amaci'), vagas });
  } else if (b.op === 'push') {
    const endpoint = endpointValido(b.endpoint);
    if (!endpoint) throw new HttpError(400, 'Aparelho inválido.');
    await db.rpc('amaci_push_salvar', b.remover ? { endpoint, remover: true } : { endpoint, chave: chavePessoa(eu) });
  } else throw new HttpError(400, 'Ação inválida.');
  return tela(eu);
}
