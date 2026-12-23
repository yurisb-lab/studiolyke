// O que fica no ar ao imprimir (7.2b): os lugares que "nascem" soltos (a camada começa sem nada
// embaixo, como a ponta de uma mão para baixo) e a área virada para baixo sem apoio.

import { centroDaCelula } from './esqueleto.js';

export const NORMAL_SEM_APOIO = -0.72; // mais deitado que uns 45°

/**
 * Sobe a peça camada por camada, juntando as células vizinhas: um pedaço novo que começa longe
 * da mesa e só depois encontra o resto nasceu no ar. mover (opcional): a deformação da prévia.
 * Devolve [{ i (célula), pos, altura (mm acima da mesa), livre (mm até encostar no resto) }],
 * do mais comprido ao mais curto. Dentinhos menores que a grade enxerga ficam de fora.
 */
export function partesNoAr(g, mover = null, { minimo = Math.max(1.5, 2.2 * g.h) } = {}) {
  const { N, h, cel, id, desl } = g, P = new Float64Array(N * 3), s = [0, 0, 0];
  let chao = Infinity;
  for (let i = 0; i < N; i++) {
    const c = centroDaCelula(g, i);
    if (mover) { mover(c[0], c[1], c[2], s); P.set(s, i * 3); } else P.set(c, i * 3);
    if (P[i * 3 + 2] < chao) chao = P[i * 3 + 2];
  }
  const ordem = Uint32Array.from({ length: N }, (_, i) => i).sort((a, b) => P[a * 3 + 2] - P[b * 3 + 2]);
  const pai = new Int32Array(N).fill(-1); // −1: ainda não chegou; a raiz é a célula onde nasceu
  const raiz = (i) => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
  const saida = [];
  for (const i of ordem) {
    pai[i] = i;
    const z = P[i * 3 + 2];
    let r = i;
    for (let v = 0; v < desl.length; v++) {
      const j = id[cel[i] + desl[v]];
      if (j < 0 || pai[j] < 0) continue;
      const q = raiz(j);
      if (q === r) continue;
      const velha = P[q * 3 + 2] <= P[r * 3 + 2] ? q : r, nova = velha === q ? r : q, nasceu = P[nova * 3 + 2];
      if (z - nasceu > minimo && nasceu > chao + 1.5 * h) saida.push({ i: nova, pos: [P[nova * 3], P[nova * 3 + 1], nasceu], altura: nasceu - chao, livre: z - nasceu });
      pai[nova] = velha;
      r = velha;
    }
  }
  return saida.sort((a, b) => b.livre - a.livre);
}

/**
 * A área virada para baixo e longe da mesa. listas: [{ pos, idx (ou null: 9 números por
 * triângulo), faixas: [{ primeiroTriangulo, numTriangulos }] }]. Devolve { area (mm²), pos
 * (os triângulos, 9 números cada, para pintar na tela) }.
 */
export function semApoio(listas) {
  let chao = Infinity, area = 0;
  const cada = (faz) => {
    for (const { pos, idx, faixas } of listas) for (const f of faixas) for (let t = f.primeiroTriangulo * 3, fim = t + f.numTriangulos * 3; t < fim; t += 3) faz(pos, (idx ? idx[t] : t) * 3, (idx ? idx[t + 1] : t + 1) * 3, (idx ? idx[t + 2] : t + 2) * 3);
  };
  cada((P, a, b, c) => { chao = Math.min(chao, P[a + 2], P[b + 2], P[c + 2]); });
  const saida = [];
  cada((P, a, b, c) => {
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(nz < NORMAL_SEM_APOIO * l) || Math.max(P[a + 2], P[b + 2], P[c + 2]) < chao + 0.3) return;
    area += l / 2;
    for (const v of [a, b, c]) saida.push(P[v], P[v + 1], P[v + 2]);
  });
  return { area, pos: Float32Array.from(saida) };
}
