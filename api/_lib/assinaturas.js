// Assinaturas (sub-aba do Financeiro): cria no ASAAS, na conta Compras, a assinatura mensal por Pix dos alunos de uma turma.
//   GET  ?lista=assinaturas                → { ambiente, configurada, turmas: [{ id, nome, total }] }
//   GET  ?lista=assinaturas&turma=<id>     → { alunos: [{ id, nome }] } (só o banco)
//   POST { acao: 'assinaturas', op: 'conferir', turma, ids } → { itens } (ver situar)
//   POST { acao: 'assinaturas', op: 'gerar', turma, itens: [{ id, cliente?, vistas? }], valor, vencimento, descricao, parcelas | semFim }  (ASAAS → Editar)
// A tela pede poucos alunos por vez (a função tem 15 s).
//
// O ASAAS não recusa assinatura repetida: quem impede é o app. Antes de criar, confere no ASAAS todos os clientes com o CPF
// da pessoa; reserva a linha no banco (uma em aberto por aluno e por CPF) e manda a referência 'assin:<id da reserva>'.
// Sem resposta do ASAAS, a reserva continua presa até uma conferência achar (ou não) a assinatura por essa referência.
import { HttpError, validarId, validarData, hojeBR } from './http.js';
import { db } from './db.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { chamarAsaas, guardarClientes, valorDaBusca } from './asaas.js';
import { pode } from '../../shared/permissoes.js';
import { cpfValido } from '../../shared/perfil.js';
import { soDigitos } from '../../shared/formato.js';
import { decifrar, hashCpf } from './cpf.js';

const CONTA = PREFIXO.A;
const MAX_CONFERIR = 5;
const MAX_GERAR = 3;
const MAX_CLIENTES = 10;
const MAX_PARCELAS = 120;
const ESPERA_LEITURA_MS = 3000;
const ESPERA_CRIAR_MS = 7000;
// A lista do ASAAS pode atrasar. Só depois deste tempo a reserva sem resposta é dada como não criada, e a criada que não
// aparece na lista, como removida.
const ESPERA_LISTA_S = 600;

const ESPERANDO = 'O ASAAS não confirmou. Confira de novo em 1 minuto; se ele não criou, libera em 10 minutos (não vai sair repetida).';

export const refAssinatura = (id) => 'assin:' + id;
const enxuta = (s) => ({ id: s.id, valor: Number(s.value) || 0, descricao: String(s.description || ''), proximo: s.nextDueDate || '', status: s.status || '', ciclo: s.cycle || '' });
const ler = (caminho) => chamarAsaas(CONTA, 'GET', caminho, null, ESPERA_LEITURA_MS);
// Resposta 200 sem a lista não pode passar por "não tem nada".
async function lista(caminho) {
  const r = await ler(caminho);
  if (!Array.isArray(r?.data)) throw new HttpError(502, 'O ASAAS respondeu de um jeito inesperado. Tente de novo em instantes.');
  return r.data.filter((x) => !x.deleted);
}

// Situação de um aluno. situacao:
//   sem_cpf · sem_cliente · varios (mais de um cliente: escolher) · pronto · terminada (a que tinha já acabou) · tem (assinatura
//   feita fora do app) · criada · conferindo (o ASAAS não confirmou) · erro (recusou na última vez) · falha (não deu para conferir)
// pode: dá para gerar agora. lidos: recebe os clientes que o ASAAS devolveu (a conferência os guarda).
async function situar(aluno, lidos = []) {
  const base = { id: aluno.id, nome: aluno.nome, detalhe: '', clientes: [], assinaturas: [], pode: false };
  try {
    let reg = aluno.registro;
    // A linha em aberto pode ser de outro cadastro com o mesmo CPF.
    const deOutro = reg?.outro ? `Feita no cadastro de ${reg.outro}, com o mesmo CPF.` : '';
    if (reg?.status === 'criando') {
      const achada = (await lista(`/subscriptions?externalReference=${encodeURIComponent(refAssinatura(reg.id))}&limit=10`))
        .find((s) => s.externalReference === refAssinatura(reg.id));
      if (achada) {
        await db.rpc('assinatura_resultado', { id: reg.id, status: 'criada', asaasId: achada.id });
        return { ...base, situacao: 'criada', detalhe: deOutro, assinaturas: [enxuta(achada)] };
      }
      if (reg.idade < ESPERA_LISTA_S) return { ...base, situacao: 'conferindo', detalhe: `${ESPERANDO}${deOutro ? ' ' + deOutro : ''}` };
      const erro = 'O ASAAS não respondeu e a assinatura não foi criada.';
      await db.rpc('assinatura_resultado', { id: reg.id, status: 'erro', erro });
      reg = { ...reg, status: 'erro', erro };
    }

    const cpf = aluno.cifrado ? cpfValido(decifrar(aluno.cifrado, aluno.id)) : null;
    // O ASAAS pode ignorar o filtro e devolver clientes quaisquer: o CPF tem de ser o dela.
    const clientes = cpf ? (await lista(`/customers?cpfCnpj=${cpf}&limit=100`)).filter((c) => soDigitos(c.cpfCnpj) === cpf) : [];
    lidos.push(...clientes);
    if (clientes.length > MAX_CLIENTES) return { ...base, situacao: 'falha', detalhe: `Este CPF tem ${clientes.length} clientes no ASAAS. Resolva no painel do ASAAS.` };
    const minha = reg?.status === 'criada' ? reg : null;
    const ids = [...new Set([...clientes.map((c) => c.id), ...(minha ? [minha.cliente] : [])])];
    const todas = (await Promise.all(ids.map((id) => lista(`/subscriptions?customer=${encodeURIComponent(id)}&limit=100`)))).flat();
    const vivas = todas.filter((s) => s.status !== 'EXPIRED');
    const r = { ...base, clientes: clientes.map((c) => ({ id: c.id, nome: String(c.name || ''), email: String(c.email || '') })) };

    if (minha) {
      const dela = todas.find((s) => s.id === minha.asaasId);
      if (dela && dela.status !== 'EXPIRED') return { ...r, situacao: 'criada', detalhe: deOutro, assinaturas: [enxuta(dela)] };
      if (!dela && minha.idade < ESPERA_LISTA_S) return { ...r, situacao: 'criada', detalhe: deOutro, assinaturas: [{ id: minha.asaasId, valor: Number(minha.valor), descricao: minha.descricao, proximo: minha.vencimento, status: 'ACTIVE', ciclo: 'MONTHLY' }] };
      await db.rpc('assinatura_resultado', { id: minha.id, status: 'encerrada' });
    }
    if (vivas.length) return { ...r, situacao: 'tem', assinaturas: vivas.map(enxuta) };
    if (!cpf) return { ...r, situacao: 'sem_cpf', detalhe: 'Cadastre o CPF em Pessoas → Alunos.' };
    if (!clientes.length) return { ...r, situacao: 'sem_cliente', detalhe: 'Nenhum cliente com este CPF na conta Compras do ASAAS.' };
    if (todas.length) return { ...r, situacao: 'terminada', assinaturas: todas.map(enxuta), pode: true };
    if (reg?.status === 'erro') return { ...r, situacao: 'erro', detalhe: reg.erro, pode: true };
    return { ...r, situacao: clientes.length > 1 ? 'varios' : 'pronto', pode: true };
  } catch (e) {
    if (!(e instanceof HttpError)) console.error('[assinaturas] conferir', e?.message || e);
    return { ...base, situacao: 'falha', detalhe: e instanceof HttpError ? e.message : 'Não deu para conferir. Tente de novo.' };
  }
}

// vistas: os ids das assinaturas terminadas que a tela mostrava. Uma terminada que ela não tinha visto pode ter acabado de
// sair em outra tela (com poucas parcelas, o ASAAS encerra cedo): não cria outra sem a pessoa ver.
async function gerarUma(aluno, { cliente, vistas }, d, eu) {
  const s = await situar(aluno);
  if (!s.pode) return s;
  if (s.assinaturas.some((x) => !vistas.includes(x.id))) return { ...s, detalhe: 'Já teve assinatura, que terminou. Para criar outra, marque de novo.' };
  const escolhido = cliente ? s.clientes.find((c) => c.id === cliente) : s.clientes.length === 1 ? s.clientes[0] : null;
  if (!escolhido) return { ...s, detalhe: 'Escolha qual cliente do ASAAS usar.' };
  const { id: alunoId, nome } = aluno;
  const hash = hashCpf(cpfValido(decifrar(aluno.cifrado, alunoId)));
  const reserva = await db.rpc('assinatura_reservar', { alunoId, nome, hash, cliente: escolhido.id, ...d, por: eu.nome || '' });
  if (!reserva?.id) return { ...s, pode: false, situacao: 'conferindo', detalhe: 'Já há uma assinatura em aberto para este aluno ou para este CPF. Confira de novo.' };

  let criada = null;
  try {
    criada = await chamarAsaas(CONTA, 'POST', '/subscriptions', {
      customer: escolhido.id, billingType: 'PIX', cycle: 'MONTHLY', value: d.valor, nextDueDate: d.vencimento, description: d.descricao,
      ...(d.parcelas ? { maxPayments: d.parcelas } : {}), externalReference: refAssinatura(reserva.id),
    }, ESPERA_CRIAR_MS);
  } catch (e) {
    // 400: o ASAAS recusou, nada foi criado. Qualquer outra falha (e o 408, tempo esgotado) é dúvida: a reserva fica presa.
    if (e instanceof HttpError && e.status === 400 && e.asaas !== 408) {
      await db.rpc('assinatura_resultado', { id: reserva.id, status: 'erro', erro: e.message });
      return { ...s, situacao: 'erro', detalhe: e.message };
    }
  }
  if (!criada?.id) return { ...s, pode: false, situacao: 'conferindo', detalhe: ESPERANDO };
  await db.rpc('assinatura_resultado', { id: reserva.id, status: 'criada', asaasId: criada.id });
  return { ...s, pode: false, situacao: 'criada', detalhe: '', assinaturas: [enxuta(criada)] };
}

function dadosAssinatura(b) {
  const valor = valorDaBusca(String(b.valor ?? '').trim());
  if (!valor || valor > 100000) throw new HttpError(400, 'Valor inválido. Ex.: 110 ou 110,50.');
  const vencimento = validarData(b.vencimento);
  if (vencimento < hojeBR()) throw new HttpError(400, 'O primeiro vencimento já passou.');
  const descricao = String(b.descricao || '').replace(/\s+/g, ' ').trim();
  if (!descricao || descricao.length > 200) throw new HttpError(400, 'Escreva a descrição (até 200 letras).');
  if (b.semFim === true) return { valor, vencimento, descricao, parcelas: null };
  const parcelas = Number(b.parcelas);
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > MAX_PARCELAS) throw new HttpError(400, `Informe quantas parcelas (1 a ${MAX_PARCELAS}) ou marque Sem fim.`);
  return { valor, vencimento, descricao, parcelas };
}

function exigirChave() {
  if (!varAsaas(CONTA, 'API_KEY')) throw new HttpError(400, 'Configure ASAAS_COMPRAS_API_KEY na Vercel.');
}

export async function respostaAssinaturas(eu, query) {
  if (!pode(eu, 'asaas:ver')) throw new HttpError(403, 'Seu perfil não tem a aba Financeiro.');
  if (query.turma) {
    const alunos = await db.rpc('assinaturas_alunos', { turmaId: validarId(query.turma, 'Turma') });
    return { alunos: alunos.map(({ id, nome }) => ({ id, nome })) };
  }
  const url = varAsaas(CONTA, 'API_URL');
  return { ambiente: url && !/sandbox/i.test(url) ? 'Produção' : 'Sandbox (testes)', configurada: !!varAsaas(CONTA, 'API_KEY'), turmas: await db.rpc('assinaturas_turmas') };
}

export async function acaoAssinaturas(eu, b) {
  if (!pode(eu, 'asaas:ver')) throw new HttpError(403, 'Seu perfil não tem a aba Financeiro.');
  if (!['conferir', 'gerar'].includes(b.op)) throw new HttpError(400, 'Ação inválida.');
  if (b.op === 'gerar' && !pode(eu, 'asaas:editar')) throw new HttpError(403, 'Seu perfil só pode olhar as assinaturas.');
  exigirChave();
  const turmaId = validarId(b.turma, 'Turma');
  const pedidos = b.op === 'gerar' ? b.itens : Array.isArray(b.ids) ? b.ids.map((id) => ({ id })) : null;
  const max = b.op === 'gerar' ? MAX_GERAR : MAX_CONFERIR;
  if (!Array.isArray(pedidos) || !pedidos.length || pedidos.length > max) throw new HttpError(400, `Envie de 1 a ${max} alunos por vez.`);
  const pedidoDe = new Map(pedidos.map((x) => [validarId(x?.id, 'Aluno'), { cliente: typeof x.cliente === 'string' ? x.cliente : '', vistas: Array.isArray(x.vistas) ? x.vistas : [] }]));
  const d = b.op === 'gerar' ? dadosAssinatura(b) : null;
  const alunos = await db.rpc('assinaturas_alunos', { turmaId, ids: [...pedidoDe.keys()] });
  const lidos = [];
  const itens = await Promise.all(alunos.map((a) => (d ? gerarUma(a, pedidoDe.get(a.id), d, eu).catch((e) => {
    // Falha depois da reserva: pode ter sido criada; quem diz é a próxima conferência.
    console.error('[assinaturas] gerar', e?.message || e);
    return { id: a.id, nome: a.nome, situacao: 'conferindo', detalhe: ESPERANDO, clientes: [], assinaturas: [], pode: false };
  }) : situar(a, lidos))));
  // Para as outras buscas do Financeiro. Quem decide se gera é sempre a leitura do ASAAS na hora, nunca o que está guardado.
  await guardarClientes('A', lidos).catch((e) => console.error('[assinaturas] guardar clientes', e?.message || e));
  return { itens };
}
