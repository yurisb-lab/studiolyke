// As formas de base dos produtos de letra (blocos 4.7 e 4.8): flor de seis pétalas, coração,
// nuvem, estrela gordinha e círculo. Centradas em (0, 0), em mm.

import { circulo, capsula, retangulo, unir, inflar, arredondar, semFuros, caixa, escalar } from '../../base/formas2d.js';
import { desenhar } from '../../base/desenhos.js';
import { centrar } from './pecas-de-letra.js';

const flor = (n, raio, petala) => (T) => {
  const R = T / 2 - petala * T;
  return semFuros(unir(circulo(0, 0, raio * T), ...Array.from({ length: n }, (_, k) => { const a = Math.PI / 2 + (2 * Math.PI * k) / n; return capsula(0, 0, R * Math.cos(a), R * Math.sin(a), petala * T); })));
};

/** Nuvem L × A: gominhos de tamanhos alternados em volta de um miolo. */
export function nuvem(L, A) {
  const r = Math.min(A * 0.3, L * 0.22), x = L / 2 - r, y = A / 2 - r, bolas = [];
  const cima = Math.max(1, Math.round((2 * x) / (r * 1.45))), lado = Math.max(1, Math.round((2 * y) / (r * 1.45)));
  for (let i = 0; i <= cima; i++) for (const s of [1, -1]) {
    const px = -x + (2 * x * i) / cima, meio = i > 0 && i < cima;
    // os do meio saltam um pouco, um sim, um não (a nuvem não fica com cara de régua)
    bolas.push(circulo(px, s * y, meio && (i + (s < 0 ? 1 : 0)) % 2 ? r : r * 0.9));
  }
  for (let j = 1; j < lado; j++) for (const s of [1, -1]) bolas.push(circulo(s * x, -y + (2 * y * j) / lado, r));
  return centrar(semFuros(unir(retangulo(-x, -y, x, y), ...bolas)));
}

export const FORMAS_DE_BASE = Object.freeze({
  flor: { nome: 'Flor', fazer: flor(6, 0.24, 0.2) },
  margarida: { nome: 'Margarida', fazer: flor(10, 0.3, 0.135) },
  coracao: { nome: 'Coração', fazer: (T) => centrar(arredondar(desenhar('coracao', T).corpo, T * 0.05)) },
  nuvem: { nome: 'Nuvem', fazer: (T) => nuvem(T * 1.12, T * 0.82) },
  estrela: { nome: 'Estrela', fazer: (T) => { const e = arredondar(inflar(desenhar('estrela', T).corpo, T * 0.07), T * 0.06), c = caixa(e); return centrar(escalar(e, T / Math.max(c.largura, c.altura))); } },
  circulo: { nome: 'Círculo', fazer: (T) => circulo(0, 0, T / 2) },
});
/** A forma com T mm no lado maior (a nuvem é um pouco mais larga). */
export const formaDeBase = (id, T) => (FORMAS_DE_BASE[id] || FORMAS_DE_BASE.flor).fazer(T);
