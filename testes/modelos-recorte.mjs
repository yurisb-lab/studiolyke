// Modelos de teste do recorte pela cor (etapa 1.6): uma "perna" (cilindro fechado)
// com a pintura do Bambu dada por uma função.
import { criarMalha } from '../js/core/malha.js';
import { atualizarResumo } from '../js/core/pintura.js';
import { pintarPorRegiao, folha } from '../js/io/pintura-bambu.js';


/** Cilindro fechado (raio r, altura h), em pé sobre a mesa. */
export function cilindro(r = 6, h = 40, seg = 48, aneis = 40, centro = [0, 0]) {
  const pos = [], idx = [];
  for (let k = 0; k <= aneis; k++) {
    for (let s = 0; s < seg; s++) {
      const a = (2 * Math.PI * s) / seg;
      pos.push(centro[0] + r * Math.cos(a), centro[1] + r * Math.sin(a), (h * k) / aneis);
    }
  }
  const v = (k, s) => k * seg + (s % seg);
  for (let k = 0; k < aneis; k++) {
    for (let s = 0; s < seg; s++) idx.push(v(k, s), v(k, s + 1), v(k + 1, s + 1), v(k, s), v(k + 1, s + 1), v(k + 1, s));
  }
  const baixo = pos.length / 3; pos.push(centro[0], centro[1], 0);
  const cima = pos.length / 3; pos.push(centro[0], centro[1], h);
  for (let s = 0; s < seg; s++) {
    idx.push(baixo, v(0, s + 1), v(0, s));
    idx.push(cima, v(aneis, s), v(aneis, s + 1));
  }
  return { posicoes: new Float64Array(pos), indices: new Uint32Array(idx) };
}

/** Malha com a pintura dada por corDe(x, y, z) (0 = sem pintura), em pintura fina até "profundidade". */
export function pintada(geo, corDe, profundidade = 0, filamento = 1) {
  const m = criarMalha({ ...geo, objetos: [{ nome: 'Perna', primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora: filamento }] });
  m.filamentos = [{ cor: '#FFFFFF', tipo: 'PLA' }, { cor: '#1B2A6B', tipo: 'PLA' }, { cor: '#1A1A1A', tipo: 'PLA' }];
  const p = m.posicoes, idx = m.indices, n = idx.length / 3;
  const cods = [], ini = [0];
  for (let t = 0; t < n; t++) {
    const P = [0, 1, 2].map((q) => [p[idx[t * 3 + q] * 3], p[idx[t * 3 + q] * 3 + 1], p[idx[t * 3 + q] * 3 + 2]]);
    const c = profundidade ? pintarPorRegiao(P[0], P[1], P[2], corDe, profundidade) : (() => {
      const e = corDe((P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][1] + P[1][1] + P[2][1]) / 3, (P[0][2] + P[1][2] + P[2][2]) / 3);
      return e ? folha(e) : [];
    })();
    cods.push(...c);
    ini.push(cods.length);
  }
  m.pinturaCor = { codigos: Uint8Array.from(cods), inicio: Uint32Array.from(ini) };
  atualizarResumo(m);
  return m;
}


/** Boneco de duas pernas (cilindros) inclinado "inc" graus em volta de Y (para o pôr de pé). */
export function bonecoInclinado(inc = 6) {
  const a = cilindro(4, 30, 32, 30, [-8, 0]), b = cilindro(4, 30, 32, 30, [8, 0]);
  const nv = a.posicoes.length / 3;
  const pos = new Float64Array(a.posicoes.length + b.posicoes.length);
  pos.set(a.posicoes);
  pos.set(b.posicoes, a.posicoes.length);
  const idx = new Uint32Array(a.indices.length + b.indices.length);
  idx.set(a.indices);
  for (let i = 0; i < b.indices.length; i++) idx[a.indices.length + i] = b.indices[i] + nv;
  const r = (inc * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  for (let i = 0; i < pos.length; i += 3) { const x = pos[i], z = pos[i + 2]; pos[i] = c * x + s * z; pos[i + 2] = -s * x + c * z; }
  return { posicoes: pos, indices: idx };
}
