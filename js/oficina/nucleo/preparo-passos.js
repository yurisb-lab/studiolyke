// Os passos do "Preparar boneco" (bloco 2.13), na ordem de fazer. Num arquivo leve: a página
// usa esta lista sem baixar as contas (nucleo/preparo.js, que só roda no worker).

export const CORES_DO_AMS = 4;

/**
 * op: os passos do histórico que contam como "já feito"; ajustar: a ferramenta do passo.
 * conta: false = não precisa procurar nada antes (proporções e placas).
 */
const PASSOS = Object.freeze({
  malha: { nome: 'Consertar a malha', op: ['consertar', 'fundir', 'tampar-aberturas'], ajustar: 'conferir' },
  cores: { nome: `Até ${CORES_DO_AMS} cores`, op: ['cores-filamentos'], ajustar: 'cores' },
  pe: { nome: 'Pôr de pé', op: ['por-de-pe'], ajustar: 'pe' },
  prop: { nome: 'Proporções e pose', op: ['proporcoes'], ajustar: 'proporcoes', conta: false },
  base: { nome: 'Base para os pés', op: ['base-pes'], ajustar: 'base' },
  faixas: { nome: 'Faixas maciças', op: ['faixas-macicas'], ajustar: 'faixas' },
  dividir: { nome: 'Dividir com pinos', op: ['cortar', 'encaixar-pecas'], ajustar: 'boneco' },
  detalhes: { nome: 'Destacar detalhes', op: ['destacar-detalhe'], ajustar: 'detalhe' },
  placas: { nome: 'Arrumar nas placas', op: ['placas'], ajustar: 'arrumar', conta: false },
});

/** Os passos em ordem: [{ id, nome, op, ajustar, conta }]. Em peças, o encaixe vem antes das faixas. */
export function passosDoPreparo(emPecas = false) {
  const ordem = emPecas ? ['malha', 'cores', 'pe', 'prop', 'base', 'dividir', 'faixas', 'detalhes', 'placas'] : ['malha', 'cores', 'pe', 'prop', 'base', 'faixas', 'dividir', 'detalhes', 'placas'];
  return ordem.map((id) => ({ id, conta: true, ...PASSOS[id], ...(id === 'dividir' && emPecas ? { nome: 'Encaixar as peças', ajustar: 'encontros' } : {}) }));
}
