// As peças guardadas nos produtos do Balcão (um nome só, sem as listas), para usar em outro lugar:
// completar a bandeja e montar o kit.

import * as armazenamento from '../base/armazenamento.js';

const PREFIXOS = [['__balcao:', () => 'chaveiro'], ['__balcao-plano:', (g) => g.produto]];

/** [{ id, tipo ('chaveiro' ou o id do produto), receita, rotulo }], o mais novo primeiro. */
export async function pecasGuardadas() {
  const saida = [];
  for (const k of await armazenamento.listar('projetos')) for (const [prefixo, tipo] of PREFIXOS) {
    if (typeof k !== 'string' || !k.startsWith(prefixo)) continue;
    const g = await armazenamento.ler('projetos', k, null);
    if (g && g.receita && !g.lote && !g.lista) saida.push({ id: k, tipo: tipo(g), receita: g.receita, rotulo: g.nome || g.receita.texto || 'Peça', alterado: g.alterado || 0 });
  }
  return saida.sort((a, b) => b.alterado - a.alterado).map(({ alterado, ...x }) => x);
}
