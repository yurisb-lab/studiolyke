// Conta de sólidos (somar, tirar, cruzar) nos triângulos de um corte, com o manifold-3d
// (Apache 2.0), sem perder a pintura (etapas 2.5b e 2.5c).
//
// Entra uma lista de triângulos do trabalho do corte (ids de vértices, triângulo de
// origem e cor de cada um, como os "lados" do corte) e sai outra lista no mesmo
// formato. O que o manifold não mexe volta igual: os mesmos vértices, na mesma ordem e
// com a pintura inteira (a árvore da pintura do Bambu continua). O que ele cortou vira
// pedaço com a cor do triângulo de onde veio; as faces novas (do cortador) saem na cor
// do filamento da parte.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { coord, criarVertice } from './recortar.js';
import { novoLado } from './conectores.js';

/** Erro com texto para o Yuri (a malha não é fechada, por exemplo). */
export class ErroBooleana extends Error {}

/**
 * Triângulos (T: ids do trabalho, 3 por triângulo; n triângulos) viram um Manifold.
 * inverter: a malha está do avesso (STL com as normais para dentro). comChaves: false para
 * quem não usa deVolta (poupa memória em malha grande).
 * Devolve { m, id0, chaves (posição → id do trabalho), T, n, inverter }.
 */
export function paraManifold(wasm, trab, T, n, { inverter = false, comChaves = true, junto = null, faces = null } = {}) {
  const { Manifold, Mesh } = wasm;
  const ids = new Map(), verts = [];
  const tri = new Uint32Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    const v = T[i];
    let k = ids.get(v);
    if (k === undefined) { k = verts.length; ids.set(v, k); verts.push(v); }
    tri[i] = k;
  }
  if (inverter) for (let i = 0; i < n; i++) { const a = tri[i * 3 + 1]; tri[i * 3 + 1] = tri[i * 3 + 2]; tri[i * 3 + 2] = a; }
  const P = new Float32Array(verts.length * 3);
  const chaves = junto ? junto.chaves : new Map();
  verts.forEach((v, k) => {
    for (let e = 0; e < 3; e++) P[k * 3 + e] = coord(trab, v, e);
    if (!comChaves) return;
    const ch = chave(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
    if (!chaves.has(ch)) chaves.set(ch, v);
  });
  const faceID = new Uint32Array(n);
  for (let i = 0; i < n; i++) faceID[i] = faces ? faces[i] : i;
  const id0 = junto ? junto.id0 : Manifold.reserveIDs(1);
  const mesh = new Mesh({ numProp: 3, vertProperties: P, triVerts: tri, faceID, runOriginalID: Uint32Array.of(id0), runIndex: Uint32Array.of(0, n * 3) });
  mesh.merge();
  let m;
  try {
    m = new Manifold(mesh);
  } catch (e) {
    throw new ErroBooleana(`a malha não é fechada (${e && e.message ? e.message : e})`);
  }
  if (m.status() !== 'NoError') {
    const st = m.status();
    m.delete();
    throw new ErroBooleana(`a malha não é fechada (${st})`);
  }
  return { m, id0, chaves, T, n, inverter };
}

const chave = (x, y, z) => `${x},${y},${z}`;

/**
 * Resultado do manifold → lista de triângulos do trabalho (novoLado).
 * entrada: o que paraManifold devolveu; O, E: origem e cor de cada triângulo da
 * entrada; corDe(i): cor (filamento, 0 = o da parte) de um pedaço do triângulo i;
 * corNova: cor das faces que vieram do cortador.
 */
export function deVolta(trab, res, entrada, { O, E, corDe, corNova = 0 }) {
  const out = res.getMesh();
  const np = out.numProp, VP = out.vertProperties, TV = out.triVerts;
  const nV = VP.length / np, nT = TV.length / 3;
  const ids = new Int32Array(nV);
  for (let k = 0; k < nV; k++) {
    const x = VP[k * np], y = VP[k * np + 1], z = VP[k * np + 2];
    const ja = entrada.chaves.get(chave(x, y, z));
    ids[k] = ja !== undefined ? ja : criarVertice(trab, x, y, z, false);
  }
  const lado = novoLado(nT);
  const T = entrada.T;
  const run = out.runOriginalID, ri = out.runIndex;
  for (let r = 0; r < run.length; r++) {
    const doCorpo = run[r] === entrada.id0;
    for (let t = ri[r] / 3; t < ri[r + 1] / 3; t++) {
      let a = ids[TV[t * 3]], b = ids[TV[t * 3 + 1]], c = ids[TV[t * 3 + 2]];
      if (entrada.inverter) { const x = b; b = c; c = x; }
      if (a === b || b === c || a === c) continue;
      if (!doCorpo) { lado.push(a, b, c, -1, corNova); continue; }
      const i = out.faceID ? out.faceID[t] : -1;
      if (i >= 0 && i < entrada.n) {
        const A = T[i * 3], B = T[i * 3 + 1], C = T[i * 3 + 2];
        // o mesmo triângulo (mesmos vértices): volta como era, com a pintura inteira
        if ((a === A || a === B || a === C) && (b === A || b === B || b === C) && (c === A || c === B || c === C)) {
          lado.push(A, B, C, O[i], E[i]);
          continue;
        }
        lado.push(a, b, c, -1, corDe(i));
        continue;
      }
      lado.push(a, b, c, -1, corNova);
    }
  }
  return lado;
}

/** Matriz 4 × 4 (colunas, como o manifold quer) que leva x, y, z locais para e1, e2, e3 + origem. */
export function matrizDe(e1, e2, e3, o) {
  return [e1[0], e1[1], e1[2], 0, e2[0], e2[1], e2[2], 0, e3[0], e3[1], e3[2], 0, o[0], o[1], o[2], 1];
}
