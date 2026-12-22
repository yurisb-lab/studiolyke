// Operação: mudar o tamanho da peça (etapa 1.9a).
// Usada ao abrir um modelo com tamanho estranho (um GLB de IA vem com 1 a 2 metros;
// um OBJ às vezes com 1 a 2 mm): o app pergunta a medida certa e escala tudo.
//
// Receita: { fator, antes (maior medida antes, mm), depois (maior medida pedida, mm), juntas }
// Cada objeto cresce/encolhe em volta do centro da base dele (a peça continua no lugar,
// apoiada na mesa). Com juntas (v0.1.50), os objetos sem posição na placa (o boneco em peças
// de um GLB ou OBJ) crescem em volta de um centro só, senão ele desmontaria. Operação pesada: roda no worker e refaz a tela.
// (Peças cortadas com conector, no modo Peças: a Oficina refaz o corte no tamanho novo,
// etapa 2.1c, e os conectores saem no tamanho final, sem escalar a folga.)

const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export const FATOR_MIN = 1e-4;
export const FATOR_MAX = 1e4;

export const escalar = {
  tipo: 'escalar',
  editavel: true,
  pesada: true,

  rotulo(p) {
    return p.depois ? `Tamanho: maior medida ${fmt(p.depois)} mm` : `Tamanho × ${fmt(p.fator)}`;
  },

  aplicar(malha, p) {
    escalarMalha(malha, fatorDaReceita(p), { juntas: !!p.juntas });
    return { volta: null, tela: 'refazer', info: { fator: fatorDaReceita(p) } };
  },
};

/** O fator da receita (pela medida pedida, quando houver). */
export function fatorDaReceita(p) {
  let f = Number(p.fator);
  if (p.antes > 0 && p.depois > 0) f = p.depois / p.antes;
  if (!(f >= FATOR_MIN && f <= FATOR_MAX)) throw new Error('Tamanho fora do possível: confira a medida.');
  return f;
}

/** Escala cada objeto em volta do centro da base dele (juntas: ver a receita). Muda a malha. */
export function escalarMalha(malha, f, { juntas = false } = {}) {
  const p = malha.posicoes, idx = malha.indices;
  const feito = new Uint8Array(p.length / 3);
  const grupo = juntas ? malha.objetos.filter((o) => !o.matriz) : [];
  const grupos = [...(grupo.length ? [grupo] : []), ...malha.objetos.filter((o) => !grupo.includes(o)).map((o) => [o])];
  for (const g of grupos) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const cada = (fazer) => { for (const o of g) for (let i = o.primeiroTriangulo * 3; i < (o.primeiroTriangulo + o.numTriangulos) * 3; i++) fazer(idx[i]); };
    cada((q) => {
      const v = q * 3;
      if (p[v] < x0) x0 = p[v]; if (p[v] > x1) x1 = p[v];
      if (p[v + 1] < y0) y0 = p[v + 1]; if (p[v + 1] > y1) y1 = p[v + 1];
      if (p[v + 2] < z0) z0 = p[v + 2];
    });
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    cada((v) => {
      if (feito[v]) return;
      feito[v] = 1;
      p[v * 3] = cx + (p[v * 3] - cx) * f;
      p[v * 3 + 1] = cy + (p[v * 3 + 1] - cy) * f;
      p[v * 3 + 2] = z0 + (p[v * 3 + 2] - z0) * f;
    });
  }
  // vértices fora de todos os objetos (não deveria haver): escala em volta da origem
  for (let v = 0; v < feito.length; v++) {
    if (feito[v]) continue;
    p[v * 3] *= f; p[v * 3 + 1] *= f; p[v * 3 + 2] *= f;
  }
}

/**
 * O tamanho parece errado? Devolve null (está bom) ou a sugestão de maior medida em mm.
 * maior = maior medida da peça (mm) como abriu.
 */
export function tamanhoSuspeito(maior) {
  if (!(maior > 0)) return null;
  if (maior < 3) return { motivo: 'pequena', sugestao: 100 };
  if (maior > 999.9) return { motivo: 'grande', sugestao: 100 }; // 1 metro certinho também: é a medida dos GLB do Tripo
  return null;
}
