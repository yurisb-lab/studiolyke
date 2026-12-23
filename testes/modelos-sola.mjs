// Modelos da etapa 3.3c (desenho da sola em cor): blocos com a sola em relevo ou pintada.
import { criarMalha } from '../js/base/malha.js';
import { garantirEstrutura } from '../js/base/projeto.js';
import { folha } from '../js/base/io/pintura-bambu.js';

/** Bloco com a sola em relevo: embaixo z = altura(x, y) numa grade de "passo" mm; em cima, plano. */
export function solado(altura, { L = 40, A = 24, topo = 12, passo = 0.25, cor = null } = {}) {
  const nx = Math.round(L / passo), ny = Math.round(A / passo), w = nx + 1;
  const pos = [], idx = [], id = (i, j, c) => (j * w + i) * 2 + c;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = i * passo, y = j * passo; pos.push(x, y, altura(x, y), x, y, topo); }
  const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    quad(id(i, j, 0), id(i, j + 1, 0), id(i + 1, j + 1, 0), id(i + 1, j, 0));
    quad(id(i, j, 1), id(i + 1, j, 1), id(i + 1, j + 1, 1), id(i, j + 1, 1));
  }
  for (let i = 0; i < nx; i++) { quad(id(i, 0, 0), id(i + 1, 0, 0), id(i + 1, 0, 1), id(i, 0, 1)); quad(id(i + 1, ny, 0), id(i, ny, 0), id(i, ny, 1), id(i + 1, ny, 1)); }
  for (let j = 0; j < ny; j++) { quad(id(0, j + 1, 0), id(0, j, 0), id(0, j, 1), id(0, j + 1, 1)); quad(id(nx, j, 0), id(nx, j + 1, 0), id(nx, j + 1, 1), id(nx, j, 1)); }
  const m = criarMalha({ posicoes: Float64Array.from(pos), indices: Uint32Array.from(idx), objetos: [{ nome: 'Tênis', primeiroTriangulo: 0, numTriangulos: idx.length / 3 }] });
  garantirEstrutura(m);
  m.filamentos = ['#FFFFFF', '#C81E28', '#1E5AC8'].map((c) => ({ cor: c, tipo: 'PLA', perfil: '', marca: '', definido: true }));
  if (cor) {
    const cod = [], ini = new Uint32Array(idx.length / 3 + 1);
    for (let t = 0; t < idx.length / 3; t++) {
      ini[t] = cod.length;
      const c = [0, 1, 2].map((e) => (pos[idx[t * 3] * 3 + e] + pos[idx[t * 3 + 1] * 3 + e] + pos[idx[t * 3 + 2] * 3 + e]) / 3);
      const f = c[2] < 2 ? cor(c[0], c[1]) : 0;
      if (f) cod.push(...folha(f));
    }
    ini[idx.length / 3] = cod.length;
    m.pinturaCor = { codigos: Uint8Array.from(cod), inicio: ini, resumo: null };
  }
  return m;
}
export const listra = (x) => ((x % 8) + 8) % 8 >= 5; // sulcos de 3 mm a cada 8
export const comSulcos = (f = 0.6) => (x, y) => (listra(x) && y > 2 && y < 22 ? f : 0);

/** Sola um pouco abaulada e pintada: bola vermelha no meio, ponta azul (o app sugere um corte). */
export const pintaDaSola = (x, y) => (Math.hypot(x - 20, y - 12) < 6 ? 2 : x < 8 ? 3 : 0);
export const soladoPintado = () => solado((x, y) => ((x - 20) ** 2 + (y - 12) ** 2) / 4000, { cor: pintaDaSola });
