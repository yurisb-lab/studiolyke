// Parede fina numa peça montada com formas (C2d): de pontos espalhados pelas faces sai um raio
// para dentro, até a face do outro lado. Só conta quando as duas faces são quase paralelas
// (ponta de cone e fio de cunha não são parede).
//
//   paredesFinas(solido do manifold, limite) → { minima (mm), area (mm²) } ou null
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { PAREDE } from '../padroes.js';

const MAX_PONTOS = 6000;
const AREA_MINIMA = 3; // mm²: menos que isso não merece aviso

export function paredesFinas(solido, limite = PAREDE) {
  const g = solido.getMesh(), np = g.numProp, P = g.vertProperties, T = g.triVerts, n = T.length / 3;
  if (!n || n > 60000) return null; // peça de arquivo pesada: o mapa de espessura faz isso melhor
  const total = solido.surfaceArea(), cada = Math.max(1.5, total / MAX_PONTOS);
  const ponto = (t, e) => { const v = T[t * 3 + e] * np; return [P[v], P[v + 1], P[v + 2]]; };
  let area = 0, minima = Infinity;
  for (let t = 0; t < n; t++) {
    const a = ponto(t, 0), b = ponto(t, 1), c = ponto(t, 2);
    const u = b.map((x, e) => x - a[e]), v = c.map((x, e) => x - a[e]);
    const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...w);
    if (!(l > 1e-9)) continue;
    const s = l / 2, normal = w.map((x) => x / l), lado = Math.min(12, Math.max(1, Math.ceil(Math.sqrt(s / cada))));
    // o triângulo em lado² pedaços iguais, um ponto no meio de cada um
    for (let i = 0; i < lado; i++) for (let j = 0; j < 2 * (lado - i) - 1; j++) {
      const k = j >> 1, f = j & 1 ? 2 / 3 : 1 / 3, x = (i + f) / lado, y = (k + f) / lado;
      const q = a.map((p, e) => p + u[e] * x + v[e] * y);
      const batidas = solido.rayCast(q.map((p, e) => p - normal[e] * 0.01), q.map((p, e) => p - normal[e] * (limite + 0.01)));
      for (const h of batidas) {
        const d = q.reduce((r, p, e) => r + (p - h.position[e]) * normal[e], 0), frente = h.normal.reduce((r, p, e) => r + p * normal[e], 0);
        if (frente > -0.9 || d < 0.02 || d >= limite - 0.02) continue;
        area += s / (lado * lado);
        minima = Math.min(minima, d);
        break;
      }
    }
  }
  return area >= AREA_MINIMA ? { minima, area } : null;
}
