// Peças simples, fechadas e com medida conhecida, para os testes de "Encaixar peças" (2.10).
import { criarMalha } from '../js/base/malha.js';
import { garantirEstrutura } from '../js/base/projeto.js';
import { revolucao } from './modelos-recorte.mjs';

export function caixa(a, b) {
  const p = [];
  for (let i = 0; i < 8; i++) p.push(i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]);
  return { posicoes: Float64Array.from(p), indices: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) };
}

const andar = (g, d) => ({ posicoes: Float64Array.from(g.posicoes, (x, i) => x + d[i % 3]), indices: g.indices });

/** Cilindro em pé: centro [x, y], raio, de z0 a z1. */
export const cano = ([x, y], r, z0, z1) => andar(revolucao([[z0, 0], [z0, r], [z1, r], [z1, 0]]), [x, y, 0]);

/** Bola: centro e raio. */
export const bola = (c, r, n = 24) => andar(revolucao(Array.from({ length: n + 1 }, (_, i) => {
  const a = (Math.PI * i) / n;
  return [-r * Math.cos(a), r * Math.sin(a)];
})), c);

/** Uma malha com um objeto por peça: [[nome, { posicoes, indices }], …]. */
export function modelo(pecas) {
  const nP = pecas.reduce((s, [, g]) => s + g.posicoes.length, 0), nI = pecas.reduce((s, [, g]) => s + g.indices.length, 0);
  const posicoes = new Float64Array(nP), indices = new Uint32Array(nI), objetos = [];
  let v = 0, t = 0;
  for (const [nome, g] of pecas) {
    posicoes.set(g.posicoes, v);
    indices.set(Array.from(g.indices, (x) => x + v / 3), t);
    objetos.push({ nome, primeiroTriangulo: t / 3, numTriangulos: g.indices.length / 3, extrusora: 1 });
    v += g.posicoes.length;
    t += g.indices.length;
  }
  return garantirEstrutura(criarMalha({ posicoes, indices, objetos }));
}
