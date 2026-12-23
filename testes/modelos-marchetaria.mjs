// Peças planas pintadas para a marchetaria (bloco 3.5).
import { pintada } from './modelos-recorte.mjs';

/** Placa fechada w × h × e (mm), com a face em cima dividida em nx × ny quadrados e lateral reta. */
export function placa(w = 60, h = 40, e = 5, nx = 60, ny = 40) {
  const pos = [], idx = [], v = (i, j, k) => k * (nx + 1) * (ny + 1) + j * (nx + 1) + i;
  for (const z of [0, e]) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pos.push((w * i) / nx, (h * j) / ny, z);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    idx.push(v(i, j, 0), v(i + 1, j + 1, 0), v(i + 1, j, 0), v(i, j, 0), v(i, j + 1, 0), v(i + 1, j + 1, 0));
    idx.push(v(i, j, 1), v(i + 1, j, 1), v(i + 1, j + 1, 1), v(i, j, 1), v(i + 1, j + 1, 1), v(i, j + 1, 1));
  }
  const lado = (a, b) => idx.push(a, b, b + (nx + 1) * (ny + 1), a, b + (nx + 1) * (ny + 1), a + (nx + 1) * (ny + 1));
  for (let i = 0; i < nx; i++) { lado(v(i, 0, 0), v(i + 1, 0, 0)); lado(v(i + 1, ny, 0), v(i, ny, 0)); }
  for (let j = 0; j < ny; j++) { lado(v(0, j + 1, 0), v(0, j, 0)); lado(v(nx, j, 0), v(nx, j + 1, 0)); }
  return { posicoes: Float64Array.from(pos), indices: Uint32Array.from(idx) };
}

/**
 * A bandeira de teste, 60 × 40 mm (fundo no filamento 1): faixa 2 na beirada de baixo, faixa 3
 * encostada nela, um círculo 2 no meio do branco, um traço 3 de 0,6 mm, e os lados na cor do fundo.
 */
export const corDaBandeira = (e = 5) => (x, y, z) => {
  if (z < e - 1e-6) return 0;
  if (y < 10) return 2;
  if (y < 18) return 3;
  if (Math.hypot(x - 20, y - 29) < 6) return 2;
  return Math.abs(x - 45) < 0.3 && y > 22 && y < 36 ? 3 : 0;
};

export const bandeira = (e = 5, corDe = corDaBandeira(e)) => {
  const m = pintada(placa(60, 40, e), corDe, 3);
  m.objetos[0].nome = 'Bandeira';
  return m;
};

/** Muda os pontos da peça (não a ligação deles): f([x, y, z]) → [x, y, z]. */
export function deformar(geo, f) {
  const P = Float64Array.from(geo.posicoes);
  for (let i = 0; i < P.length; i += 3) P.set(f([P[i], P[i + 1], P[i + 2]]), i);
  return { posicoes: P, indices: geo.indices };
}
