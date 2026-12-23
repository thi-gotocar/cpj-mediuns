// Aba Reformas: conta do custo de um item pela lista de materiais. Tudo em centavos (inteiros).

const inteiro = (v) => Math.round(Number(v || 0) * 100);

// Quantidade (até 2 casas) × valor unitário, arredondado para o centavo.
export const centavosMaterial = (m) => Math.round((inteiro(m.quantidade) * inteiro(m.valorUnit)) / 100);
// Com materiais, o item custa a soma deles; sem nenhum, vale o valor estimado digitado no cadastro.
export const centavosItem = (item) => (item.materiais?.length
  ? item.materiais.reduce((s, m) => s + centavosMaterial(m), 0)
  : inteiro(item.valor));
