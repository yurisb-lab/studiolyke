// Quanto deve levar o "refazer por voxels" (etapa 1.11c1), num arquivo leve: a página
// mostra a estimativa sem baixar o conserto forte (js/oficina/nucleo/fundir.js).

// pontos da grade processados por segundo num PC comum (medido nos testes; só para a estimativa)
const PONTOS_POR_SEGUNDO = 1.2e6; // medido no cartoon boy (0,3 mm: ~17 s num PC comum)
const CELULAS_POR_SEGUNDO = 6e4; // cubinhos com casca (distância + tetraedros)

/** Quanto deve levar o "refazer por voxels" (segundos) e quantos pontos de grade. */
export function estimarVoxels(caixa, area, h) {
  const nx = Math.ceil((caixa.max[0] - caixa.min[0]) / h) + 5;
  const ny = Math.ceil((caixa.max[1] - caixa.min[1]) / h) + 5;
  const nz = Math.ceil((caixa.max[2] - caixa.min[2]) / h) + 5;
  const pontos = nx * ny * nz;
  const celulas = (area / (h * h)) * 1.6;
  return { pontos, celulas, segundos: pontos / PONTOS_POR_SEGUNDO + celulas / CELULAS_POR_SEGUNDO };
}

/**
 * Estimativa do "refazer por voxels" da malha inteira (objeto por objeto):
 * { segundos, pontos } num PC comum (o app corrige pela velocidade do aparelho).
 */
export function estimarFundir(malha, h) {
  const P = malha.posicoes, I = malha.indices;
  let segundos = 0, pontos = 0;
  for (const o of malha.objetos) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    let area = 0;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      for (const v of [a, b, c]) for (let e = 0; e < 3; e++) { const x = P[v + e]; if (x < min[e]) min[e] = x; if (x > max[e]) max[e] = x; }
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    }
    if (!o.numTriangulos) continue;
    const e = estimarVoxels({ min, max }, area, h);
    segundos += e.segundos;
    pontos += e.pontos;
  }
  return { segundos, pontos };
}
