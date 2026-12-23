// Destacar detalhe (2.12): a ordem da lista e o que vem marcado. Num arquivo leve, sem tela:
// o painel e o "Preparar boneco" (2.13) usam a mesma escolha.

const GRANDE = 30; // mm: maior que isso não vem marcado (é roupa, não detalhe)

/** Os detalhes que dão para destacar, cada um seguido dos que estão dentro dele: [{ d, nivel }]. */
export function emOrdem(analise) {
  const bons = analise.detalhes.filter((d) => !d.motivo), ids = new Set(bons.map((d) => d.id)), saida = [];
  const por = (pai, nivel) => { for (const d of bons) if ((ids.has(d.dentro) ? d.dentro : null) === pai) { saida.push({ d, nivel }); por(d.id, nivel + 1); } };
  por(null, 0);
  return saida;
}

/** Os que vêm marcados: do tamanho de um detalhe. */
export function sugeridos(analise) {
  const s = new Set();
  for (const { d } of emOrdem(analise)) if (Math.max(...d.tamanho) <= GRANDE) marcar(analise, s, d.id, true);
  return s;
}

/** Marca ou desmarca. Quem está dentro vai junto (cada peça tem uma cor só); sem ele, o de fora também sai. */
export function marcar(analise, marcados, id, sim) {
  const lista = emOrdem(analise).map((x) => x.d), pai = (d) => analise.detalhes[d.dentro];
  const cerca = (a, b) => { for (let p = pai(b); p; p = pai(p)) if (p.id === a.id) return true; return false; };
  const este = analise.detalhes[id];
  for (const d of lista) {
    if (d.id !== id && !(sim ? cerca(este, d) : cerca(d, este))) continue;
    if (sim) marcados.add(d.id); else marcados.delete(d.id);
  }
}
