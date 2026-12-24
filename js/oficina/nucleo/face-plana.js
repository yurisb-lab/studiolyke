// A face plana em volta de um ponto tocado (aba Criar: desenhar numa face e vazar): os
// triângulos ligados que estão no mesmo plano, e o contorno deles visto de frente.
//
//   regiaoDaFace(malha, t, sinal) → { E, origem, contornos, area, objeto } ou null
//     E          [direita, em cima, para fora], como em superficie.js: numa parede, em pé
//     origem     o meio da caixa da face, no plano dela (mm, na malha)
//     contornos  [[x, y, x, y…]…] em relação à origem (o de fora e os buracos)
//
// Nada aqui muda a malha. Escrito do zero para o Fatiador L.Y.K.E 3D.

import { eixosDaFace, normalDoTriangulo } from './superficie.js';

const PLANO = 0.02; // mm fora do plano
const RETO = Math.cos((0.5 * Math.PI) / 180);

const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function regiaoDaFace(malha, semente, sinal = 1) {
  const P = malha.posicoes, I = malha.indices, objeto = malha.objetos.findIndex((o) => semente >= o.primeiroTriangulo && semente < o.primeiroTriangulo + o.numTriangulos);
  if (objeto < 0) return null;
  const o = malha.objetos[objeto], n0 = normalDoTriangulo(malha, semente, sinal), l0 = Math.hypot(...n0);
  if (!(l0 > 0)) return null;
  const n = n0.map((x) => x / l0), ponto = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], d0 = escalar(ponto(I[semente * 3]), n);
  // os triângulos do plano, com os cantos juntados pelo lugar (partes coladas contam como uma)
  const perto = [], ids = new Map(), lugar = [], canto = new Map();
  const idDe = (v) => {
    let k = canto.get(v);
    if (k === undefined) {
      const p = ponto(v), ch = p.map((x) => Math.round(x * 1000)).join();
      k = ids.get(ch);
      if (k === undefined) { k = lugar.length; ids.set(ch, k); lugar.push(p); }
      canto.set(v, k);
    }
    return k;
  };
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    let fora = false;
    for (let q = 0; q < 3 && !fora; q++) { const v = I[t * 3 + q] * 3; fora = Math.abs(P[v] * n[0] + P[v + 1] * n[1] + P[v + 2] * n[2] - d0) > PLANO; }
    if (fora) continue;
    const m = normalDoTriangulo(malha, t, sinal), l = Math.hypot(...m);
    if (!(l > 0) || escalar(m, n) < RETO * l) continue;
    const c = [idDe(I[t * 3]), idDe(I[t * 3 + 1]), idDe(I[t * 3 + 2])];
    if (sinal < 0) c.reverse();
    if (c[0] !== c[1] && c[1] !== c[2] && c[2] !== c[0]) perto.push({ t, c, area: l / 2 });
  }
  const arestas = new Map(), chave = (a, b) => `${a},${b}`;
  perto.forEach((x, i) => x.c.forEach((a, q) => arestas.set(chave(a, x.c[(q + 1) % 3]), i)));
  const i0 = perto.findIndex((x) => x.t === semente);
  if (i0 < 0) return null;
  const vistos = new Set([i0]), fila = [i0];
  for (let i = 0; i < fila.length; i++) {
    const { c } = perto[fila[i]];
    for (let q = 0; q < 3; q++) {
      const j = arestas.get(chave(c[(q + 1) % 3], c[q]));
      if (j !== undefined && !vistos.has(j)) { vistos.add(j); fila.push(j); }
    }
  }
  // a borda: arestas sem vizinho no mesmo plano, em voltas
  const seguinte = new Map();
  let area = 0;
  for (const i of fila) {
    const { c } = perto[i];
    area += perto[i].area;
    for (let q = 0; q < 3; q++) {
      const a = c[q], b = c[(q + 1) % 3], j = arestas.get(chave(b, a));
      if (j === undefined || !vistos.has(j)) { if (!seguinte.has(a)) seguinte.set(a, []); seguinte.get(a).push(b); }
    }
  }
  const E = eixosDaFace(n), voltas = [];
  for (const a0 of seguinte.keys()) {
    while (seguinte.get(a0).length) {
      const l = [a0];
      let a = seguinte.get(a0).pop();
      for (let passo = 0; a !== a0 && passo < 1e6; passo++) { l.push(a); const s = seguinte.get(a); if (!s || !s.length) break; a = s.pop(); }
      if (a === a0 && l.length > 2) voltas.push(l.map((k) => [escalar(lugar[k], E[0]), escalar(lugar[k], E[1])]));
    }
  }
  if (!voltas.length) return null;
  const xs = voltas.flat().map((p) => p[0]), ys = voltas.flat().map((p) => p[1]);
  const min = (l) => l.reduce((a, b) => Math.min(a, b), Infinity), max = (l) => l.reduce((a, b) => Math.max(a, b), -Infinity);
  const x0 = min(xs), x1 = max(xs), y0 = min(ys), y1 = max(ys), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const origem = [0, 1, 2].map((e) => mx * E[0][e] + my * E[1][e] + d0 * n[e]);
  return { objeto, E, origem, area, largura: x1 - x0, altura: y1 - y0, contornos: voltas.map((l) => semAlinhados(l).flatMap(([x, y]) => [Math.round((x - mx) * 1000) / 1000, Math.round((y - my) * 1000) / 1000])) };
}

/** Sem os pontos no meio de uma reta. */
function semAlinhados(l) {
  const r = l.filter((p, i) => {
    const a = l[(i + l.length - 1) % l.length], b = l[(i + 1) % l.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return !(L > 0) || Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / L > 1e-4;
  });
  return r.length > 2 ? r : l;
}
