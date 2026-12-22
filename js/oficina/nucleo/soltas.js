// Partes soltas (etapa 2.10c): pedaços de uma peça que não encostam no resto dela (a folhinha
// a 0,3 mm do cabelo, nos modelos do Tripo). Impressos, cairiam. Só mede, não muda a malha.
//
// Vale por objeto: as cascas que se tocam, se atravessam ou ficam uma dentro da outra são uma
// coisa só; o grupo da maior é a peça; os outros são partes soltas, menos os que já nascem
// apoiados na mesa, os que encostam em outra peça do modelo montado e as sujeirinhas (essas
// têm o conserto delas).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { extrair, soldar, cascas, ehSujeira, triangulosCruzam, Uniao } from './reparo.js';
import { GradeDeTriangulos } from './membrana.js';
import { distanciaPontoTriangulo } from './selecao.js';

const ENCOSTA = 0.05; // mm: o fatiador fecha vão menor que isso
const NA_MESA = 0.3; // mm da base da peça: o pedaço está apoiado na mesa
const MAXIMO = 300; // cascas por peça (as maiores)

/** Partes soltas: [{ objeto, nome, lado (mm), tris (triângulos da malha) }], da maior para a menor. */
export function acharSoltas(malha) {
  const achadas = [];
  malha.objetos.forEach((o, io) => {
    if (o.pino) return;
    const partes = o.partes.filter((p) => !p.subtipo || p.subtipo === 'normal_part');
    if (umaCascaSo(malha, partes)) return;
    const quais = new Uint32Array(partes.reduce((s, p) => s + p.numTriangulos, 0));
    let k = 0;
    for (const p of partes) for (let t = 0; t < p.numTriangulos; t++) quais[k++] = p.primeiroTriangulo + t;
    const local = extrair(malha.posicoes, malha.indices, quais);
    soldar(local);
    const lista = cascas(local).lista.filter((c) => c.tris.length >= 4 && !ehSujeira(c)).sort((a, b) => b.area - a.area).slice(0, MAXIMO);
    if (lista.length < 2) return;
    const u = new Uniao(lista.length);
    for (let i = 0; i < lista.length; i++) {
      for (let j = i + 1; j < lista.length; j++) if (u.achar(i) !== u.achar(j) && encostam(local, lista[i], lista[j])) u.unir(i, j);
    }
    const base = Math.min(...lista.map((c) => c.min[2])), grupos = new Map();
    lista.forEach((c, i) => { const r = u.achar(i); if (!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(c); });
    for (const [r, g] of grupos) {
      if (r === u.achar(0) || Math.min(...g.map((c) => c.min[2])) < base + NA_MESA) continue;
      const tris = Uint32Array.from(g.flatMap((c) => Array.from(c.tris, (t) => quais[t])));
      if (malha.objetos.some((x, j) => j !== io && !x.pino && encostaNoObjeto(malha, tris, x))) continue;
      achadas.push({
        objeto: io, nome: o.nome,
        lado: Math.max(...[0, 1, 2].map((e) => Math.max(...g.map((c) => c.max[e])) - Math.min(...g.map((c) => c.min[e])))),
        tris: [...tris],
      });
    }
  });
  return achadas.sort((a, b) => b.lado - a.lado);
}

/** Conta barata: os triângulos já estão todos ligados pelos vértices? (o caso comum) */
function umaCascaSo(malha, partes) {
  const I = malha.indices, u = new Uniao(malha.posicoes.length / 3);
  let primeiro = -1;
  for (const p of partes) {
    for (let t = p.primeiroTriangulo * 3; t < (p.primeiroTriangulo + p.numTriangulos) * 3; t += 3) {
      if (primeiro < 0) primeiro = I[t];
      u.unir(I[t], I[t + 1]);
      u.unir(I[t], I[t + 2]);
    }
  }
  if (primeiro < 0) return true;
  const r = u.achar(primeiro);
  for (const p of partes) for (let t = p.primeiroTriangulo * 3; t < (p.primeiroTriangulo + p.numTriangulos) * 3; t += 3) if (u.achar(I[t]) !== r) return false;
  return true;
}

/** O pedaço (triângulos da malha) encosta em outra peça do modelo? */
function encostaNoObjeto(malha, tris, o) {
  const todos = new Uint32Array(tris.length + o.numTriangulos);
  todos.set(tris);
  for (let t = 0; t < o.numTriangulos; t++) todos[tris.length + t] = o.primeiroTriangulo + t;
  const local = extrair(malha.posicoes, malha.indices, todos);
  const casca = (de, ate) => {
    const c = { tris: new Int32Array(ate - de), min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (let t = de; t < ate; t++) {
      c.tris[t - de] = t;
      for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) { const x = local.V[local.T[t * 3 + k] * 3 + e]; if (x < c.min[e]) c.min[e] = x; if (x > c.max[e]) c.max[e] = x; }
    }
    return c;
  };
  return encostam(local, casca(tris.length, todos.length), casca(0, tris.length));
}

/** As duas cascas (A maior que B) se tocam, se atravessam ou uma está dentro da outra? */
function encostam({ V, T }, A, B) {
  const lo = [0, 1, 2].map((e) => Math.max(A.min[e], B.min[e]) - ENCOSTA), hi = [0, 1, 2].map((e) => Math.min(A.max[e], B.max[e]) + ENCOSTA);
  if (lo.some((x, e) => x > hi[e])) return false;
  const ponto = (v) => [V[v * 3], V[v * 3 + 1], V[v * 3 + 2]];
  if (dentro(V, T, A, ponto(T[B.tris[0] * 3])) || dentro(V, T, B, ponto(T[A.tris[0] * 3]))) return true;
  const naRegiao = (c) => {
    const l = [];
    for (const t of c.tris) {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, d = T[t * 3 + 2] * 3;
      let fora = false;
      for (let e = 0; e < 3 && !fora; e++) fora = Math.max(V[a + e], V[b + e], V[d + e]) < lo[e] || Math.min(V[a + e], V[b + e], V[d + e]) > hi[e];
      if (!fora) l.push(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]);
    }
    return Uint32Array.from(l);
  };
  const a = naRegiao(A), b = naRegiao(B);
  if (!a.length || !b.length) return false;
  const grade = new GradeDeTriangulos(a, (v, e) => V[v * 3 + e], { maxCelulas: 2e6 });
  const longe = (p, X) => distanciaPontoTriangulo(p, ...X[0], ...X[1], ...X[2]) > ENCOSTA * ENCOSTA;
  let achou = false;
  for (let k = 0; k < b.length && !achou; k += 3) {
    const Y = [ponto(b[k]), ponto(b[k + 1]), ponto(b[k + 2])];
    const c = [0, 1, 2].map((e) => (Y[0][e] + Y[1][e] + Y[2][e]) / 3);
    const r = Math.max(...Y.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
    let pontos = null;
    grade.perto(c[0], c[1], c[2], r + ENCOSTA, (t) => {
      if (achou) return;
      const X = [ponto(a[t * 3]), ponto(a[t * 3 + 1]), ponto(a[t * 3 + 2])];
      pontos = pontos || espalhar(Y, r);
      achou = triangulosCruzam(X, Y) || X.some((p) => !longe(p, Y)) || pontos.some((p) => !longe(p, X));
    });
  }
  return achou;
}

/** Pontos no triângulo, a cada 1 mm mais ou menos (sempre com os três cantos). */
function espalhar(Y, r) {
  const n = Math.min(20, Math.max(1, Math.ceil(r))), l = [];
  for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) l.push([0, 1, 2].map((e) => Y[0][e] + ((Y[1][e] - Y[0][e]) * i + (Y[2][e] - Y[0][e]) * j) / n));
  return l;
}

const RAIOS = [[0.5774, 0.5773, 0.5775], [-0.6123, 0.3536, 0.7072], [0.2673, -0.8018, 0.5345]];

/** O ponto está dentro da casca? (voto de três raios) */
function dentro(V, T, c, p) {
  if ([0, 1, 2].some((e) => p[e] < c.min[e] || p[e] > c.max[e])) return false;
  let votos = 0;
  for (const d of RAIOS) {
    let n = 0;
    for (const t of c.tris) {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, q = T[t * 3 + 2] * 3;
      const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[q] - V[a], vy = V[q + 1] - V[a + 1], vz = V[q + 2] - V[a + 2];
      const hx = d[1] * vz - d[2] * vy, hy = d[2] * vx - d[0] * vz, hz = d[0] * vy - d[1] * vx, det = ux * hx + uy * hy + uz * hz;
      if (Math.abs(det) < 1e-14) continue;
      const sx = p[0] - V[a], sy = p[1] - V[a + 1], sz = p[2] - V[a + 2], x = (sx * hx + sy * hy + sz * hz) / det;
      if (x < 0 || x > 1) continue;
      const kx = sy * uz - sz * uy, ky = sz * ux - sx * uz, kz = sx * uy - sy * ux, y = (d[0] * kx + d[1] * ky + d[2] * kz) / det;
      if (y >= 0 && x + y <= 1 && (vx * kx + vy * ky + vz * kz) / det > 0) n++;
    }
    votos += n & 1;
  }
  return votos >= 2;
}
