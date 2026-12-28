// Como a peça apoia na mesa: o que encosta e o que fica pendurado em cada posição, e quantas
// cópias cabem na placa. Usado pela Oficina (Como gastar menos) e pelo Economizar. Só lê a malha.

import { IMPRESSORA } from '../config.js';
import { caixaDoObjeto, AFASTAMENTO, MARGEM_MESA } from './placas.js';

export const APOIO_MIN = 60; // mm² na mesa
const COPIAS_MAX = 6;

/** Os giros de 90° e 180°: d = o lado que passa a ficar para cima. */
export const GIROS = Object.freeze([
  { eixo: 'x', graus: 90, d: [0, 1, 0], nome: 'deitar com a frente para baixo' },
  { eixo: 'x', graus: -90, d: [0, -1, 0], nome: 'deitar de costas' },
  { eixo: 'x', graus: 180, d: [0, 0, -1], nome: 'virar de cabeça para baixo' },
  { eixo: 'y', graus: 90, d: [-1, 0, 0], nome: 'deitar de lado' },
  { eixo: 'y', graus: -90, d: [1, 0, 0], nome: 'deitar do outro lado' },
].map(Object.freeze));

/** Quanto a peça apoia na mesa e quanto fica pendurado (mm²), com d para cima. */
export function apoioDaPeca(malha, io, d) {
  const o = malha.objetos[io], P = malha.posicoes, I = malha.indices;
  const alt = (v) => P[v] * d[0] + P[v + 1] * d[1] + P[v + 2] * d[2];
  const t0 = o.primeiroTriangulo, t1 = t0 + o.numTriangulos;
  let lo = Infinity, apoio = 0, pendurado = 0;
  for (let k = t0 * 3; k < t1 * 3; k++) { const z = alt(I[k] * 3); if (z < lo) lo = z; }
  for (let t = t0; t < t1; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz), n = nx * d[0] + ny * d[1] + nz * d[2];
    if (!(n < -0.72 * l)) continue; // só o que olha para baixo, mais deitado que ~45°
    if (Math.max(alt(a), alt(b), alt(c)) < lo + 0.3) apoio -= n / 2; else pendurado -= n / 2;
  }
  return { apoio, pendurado };
}

/** Quantas cópias da placa inteira cabem na mesa. */
export function copiasQueCabem(malha, objetos) {
  const lado = (e) => { let lo = Infinity, hi = -Infinity; for (const io of objetos) { const c = caixaDoObjeto(malha, io); lo = Math.min(lo, c.min[e]); hi = Math.max(hi, c.max[e]); } return hi - lo; };
  const x = lado(0), y = lado(1), X = IMPRESSORA.mesaX - 2 * MARGEM_MESA, Y = IMPRESSORA.mesaY - 2 * MARGEM_MESA;
  const n = (a, b) => Math.floor((X + AFASTAMENTO) / (a + AFASTAMENTO)) * Math.floor((Y + AFASTAMENTO) / (b + AFASTAMENTO));
  return Math.min(COPIAS_MAX, Math.max(n(x, y), n(y, x)));
}
