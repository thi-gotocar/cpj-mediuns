// Aba Reformas: pendências de obra da casa (itens com valor estimado), aportes recebidos e o saldo entre os dois.
//   Config (tabela sistema, chave 'reformas'): Visível para todos, mensagem do topo e administradores da aba.
//   Editor = o root ou quem está na lista de administradores da aba (não entra na tabela de abas dos perfis).
//   Itens (nome, valor estimado, data, status, responsável): o editor adiciona, edita e remove.
//   Materiais de um item (nome, quantidade, valor unitário): com algum, o valor do item é a soma deles; o digitado fica guardado.
//   Aportes (valor, nome, data), administradores da aba: só o root.
//   Saldo = soma dos aportes − soma do valor de todos os itens (qualquer status); pode ficar negativo.
//
//   GET  /api/giras?lista=reformas
//   POST /api/giras { acao: 'reformas', op: 'publicar', publicada } · { op: 'mensagem', texto } (editor)
//                   · { op: 'adminAdd', pessoaId } · { op: 'adminRem', pessoaId } · { op: 'aporteAdd', valor, nome, data } · { op: 'aporteRem', id } (root)
//                   · { op: 'itemAdd', nome, valor?, data, status, responsavelId? } · { op: 'itemEditar', id, nome?, valor?, data?, status?, responsavelId? }
//                     · { op: 'itemRem', id } (editor)
//                   · { op: 'materialAdd', itemId, nome, quantidade, valorUnit } · { op: 'materialEditar', id, nome?, quantidade?, valorUnit? }
//                     · { op: 'materialRem', id } (editor)
//   Todas respondem o mesmo objeto do GET. Quem não vê (aba oculta e sem ser editor) recebe 403.

import { HttpError, validarId, validarData } from './http.js';
import { db } from './db.js';
import { pode } from '../../shared/permissoes.js';
import { centavosItem } from '../../shared/reformas.js';

const STATUS = ['andamento', 'backlog', 'concluido'];
const MAX_MENSAGEM = 1000;
const centavos = (v) => Math.round(Number(v || 0) * 100);
const reais = (c) => c / 100;

const ehRoot = (eu) => pode(eu, 'usuarios:gerenciar');
const ehEditor = (eu, E) => ehRoot(eu) || (!!eu.pessoaId && (E.config?.admins || []).includes(eu.pessoaId));

function montar(eu, E) {
  const root = ehRoot(eu);
  const editor = ehEditor(eu, E);
  const totalAportes = reais(E.aportes.reduce((s, a) => s + centavos(a.valor), 0));
  const itens = E.itens.map((i) => ({ ...i, valor: reais(centavosItem(i)) }));
  const totalItens = reais(itens.reduce((s, i) => s + centavos(i.valor), 0));
  return {
    publicada: !!E.config?.publicada,
    mensagem: E.config?.mensagem || '',
    podeEditar: editor,
    ehRoot: root,
    admins: E.admins,
    ...(root ? { aportes: E.aportes } : {}),
    itens,
    totalAportes,
    totalItens,
    saldo: reais(centavos(totalAportes) - centavos(totalItens)),
    ...(editor ? { pessoas: E.pessoas } : {}),
  };
}

export async function reformas(eu) {
  const E = await db.rpc('reformas_estado');
  if (!ehEditor(eu, E) && !E.config?.publicada) throw new HttpError(403, 'A aba Reformas não está visível no momento.');
  return montar(eu, E);
}

const valorOk = (v, rotulo, minimoExclusivo) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  if (!String(v ?? '').trim() || !Number.isFinite(n) || n > 10000000 || (minimoExclusivo ? centavos(n) <= 0 : n < 0)) {
    throw new HttpError(400, `${rotulo}: valor inválido${minimoExclusivo ? ' (maior que zero)' : ''}.`);
  }
  return reais(centavos(n));
};
const textoOk = (v, rotulo, max) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!t || t.length > max) throw new HttpError(400, `${rotulo}: escreva o texto (até ${max} letras).`);
  return t;
};
const statusOk = (s) => {
  if (!STATUS.includes(s)) throw new HttpError(400, 'Status inválido.');
  return s;
};

export async function acaoReformas(eu, b) {
  if (eu.verComo) throw new HttpError(403, 'Vendo como outra pessoa: só para olhar. Volte para a visão Root para alterar.');
  const E = await db.rpc('reformas_estado');
  const root = ehRoot(eu);
  const editor = ehEditor(eu, E);
  const exigirEditor = () => { if (!editor) throw new HttpError(403, 'Você não edita a aba Reformas.'); };
  const exigirRoot = () => { if (!root) throw new HttpError(403, 'Só o admin root faz isso na aba Reformas.'); };
  const cfg = { publicada: false, mensagem: '', admins: [], ...E.config };
  const pessoaAtiva = (id, rotulo) => {
    validarId(id, rotulo);
    if (!E.pessoas.some((p) => p.id === id)) throw new HttpError(400, rotulo + ' não está ativa na corrente.');
    return id;
  };
  const responsavelOk = (id) => (id == null || id === '' ? null : pessoaAtiva(id, 'Responsável'));
  let novo;

  switch (b.op) {
    case 'publicar':
      exigirEditor();
      if (typeof b.publicada !== 'boolean') throw new HttpError(400, 'Informe se a aba fica visível para todos.');
      novo = await db.rpc('reformas_config_salvar', { config: { ...cfg, publicada: b.publicada } });
      break;
    case 'mensagem': {
      exigirEditor();
      const texto = String(b.texto ?? '').replace(/\r\n/g, '\n').trim();
      if (texto.length > MAX_MENSAGEM) throw new HttpError(400, `Mensagem: até ${MAX_MENSAGEM} letras.`);
      novo = await db.rpc('reformas_config_salvar', { config: { ...cfg, mensagem: texto } });
      break;
    }
    case 'adminAdd': {
      exigirRoot();
      const id = pessoaAtiva(b.pessoaId, 'Pessoa');
      const admins = cfg.admins.includes(id) ? cfg.admins : [...cfg.admins, id];
      novo = await db.rpc('reformas_config_salvar', { config: { ...cfg, admins } });
      break;
    }
    case 'adminRem': {
      exigirRoot();
      const id = validarId(b.pessoaId, 'Pessoa');
      novo = await db.rpc('reformas_config_salvar', { config: { ...cfg, admins: cfg.admins.filter((x) => x !== id) } });
      break;
    }
    case 'aporteAdd':
      exigirRoot();
      novo = await db.rpc('reformas_aporte_add', {
        valor: valorOk(b.valor, 'Aporte', true), nome: textoOk(b.nome, 'Nome', 80), data: validarData(b.data),
      });
      break;
    case 'aporteRem':
      exigirRoot();
      novo = await db.rpc('reformas_aporte_rem', { id: validarId(b.id, 'Aporte') });
      break;
    case 'itemAdd':
      exigirEditor();
      novo = await db.rpc('reformas_item_salvar', {
        nome: textoOk(b.nome, 'Nome', 120), valor: b.valor == null || b.valor === '' ? 0 : valorOk(b.valor, 'Valor estimado'), data: validarData(b.data),
        status: statusOk(b.status), responsavelId: responsavelOk(b.responsavelId),
      });
      break;
    case 'itemEditar': {
      exigirEditor();
      const id = validarId(b.id, 'Item');
      const atual = E.itens.find((i) => i.id === id);
      if (!atual) throw new HttpError(404, 'Item não encontrado.');
      if ('valor' in b && atual.materiais.length) throw new HttpError(400, 'O valor deste item é a soma dos materiais.');
      novo = await db.rpc('reformas_item_salvar', {
        id,
        nome: 'nome' in b ? textoOk(b.nome, 'Nome', 120) : atual.nome,
        valor: 'valor' in b ? valorOk(b.valor, 'Valor estimado') : atual.valor,
        data: 'data' in b ? validarData(b.data) : atual.data,
        status: 'status' in b ? statusOk(b.status) : atual.status,
        responsavelId: 'responsavelId' in b ? responsavelOk(b.responsavelId) : atual.responsavelId,
      });
      break;
    }
    case 'itemRem':
      exigirEditor();
      novo = await db.rpc('reformas_item_rem', { id: validarId(b.id, 'Item') });
      break;
    case 'materialAdd': {
      exigirEditor();
      const itemId = validarId(b.itemId, 'Item');
      if (!E.itens.some((i) => i.id === itemId)) throw new HttpError(404, 'Item não encontrado.');
      novo = await db.rpc('reformas_material_salvar', {
        itemId, nome: textoOk(b.nome, 'Material', 120), quantidade: valorOk(b.quantidade, 'Quantidade', true), valorUnit: valorOk(b.valorUnit, 'Valor unitário'),
      });
      break;
    }
    case 'materialEditar': {
      exigirEditor();
      const id = validarId(b.id, 'Material');
      const atual = E.itens.flatMap((i) => i.materiais).find((m) => m.id === id);
      if (!atual) throw new HttpError(404, 'Material não encontrado.');
      novo = await db.rpc('reformas_material_salvar', {
        id,
        nome: 'nome' in b ? textoOk(b.nome, 'Material', 120) : atual.nome,
        quantidade: 'quantidade' in b ? valorOk(b.quantidade, 'Quantidade', true) : atual.quantidade,
        valorUnit: 'valorUnit' in b ? valorOk(b.valorUnit, 'Valor unitário') : atual.valorUnit,
      });
      break;
    }
    case 'materialRem':
      exigirEditor();
      novo = await db.rpc('reformas_material_rem', { id: validarId(b.id, 'Material') });
      break;
    default:
      throw new HttpError(400, 'Ação inválida.');
  }
  return montar(eu, novo);
}
