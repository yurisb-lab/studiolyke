// Conserto de malha (bloco 1.11): as contas de base do diagnóstico e do conserto leve.
//
// Modelos do Meshy e do Tripo chegam com furos, faces viradas, pontos repetidos,
// arestas "em leque" (mais de duas faces na mesma aresta), sujeira solta e peças
// cortadas em pedaços que deveriam ser uma pele só. Aqui ficam as contas sobre UMA
// malha local (uma parte do modelo, ou várias partes costuradas):
//
//   local = {
//     V:    Float64Array  posições (3 por vértice, mm)
//     T:    Uint32Array   triângulos (3 índices em V)
//     src:  Int32Array    de que triângulo da malha original cada um veio (-1 = novo)
//     vira: Uint8Array    1 = a ordem dos cantos foi invertida (desvirado)
//     cor:  Int16Array    para triângulos novos: a cor da pintura (-1 = sem pintura)
//   }
//
// Tudo em typed arrays, sem objetos por triângulo (regra do modo leve).
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { GradeDeTriangulos, triangulosCruzam, membranaPlana, membranaHarmonica, vetorDeArea } from './membrana.js';
import { ehFolha, engrossar, ESPESSURA_FOLHA } from './folhas.js';

export const TOL_SOLDA = 0.001; // mm: pontos mais perto que isso são o mesmo ponto
export const TOL_COSTURA = 0.02; // mm: borda de uma peça encostada na borda de outra
// sujeira solta: casca minúscula (o olho de 30 mm³ NÃO é sujeira)
export const SUJEIRA = { volume: 0.5, lado: 2.5, triangulos: 24, area: 1.5 };
export const FURO_GRANDE = 6; // mm de diâmetro (perímetro / π): acima disso o furo ganha uma tampa

// ---------------------------------------------------------------------------
// malha local

/** Malha local de uma lista de triângulos da malha (vértices em ordem crescente). */
export function extrair(P, idx, tris) {
  const n = tris.length;
  // menor e maior vértice usados (as partes costumam ter os vértices em sequência)
  let vMin = Infinity, vMax = -1;
  for (let i = 0; i < n; i++) {
    const t = tris[i] * 3;
    for (let k = 0; k < 3; k++) { const v = idx[t + k]; if (v < vMin) vMin = v; if (v > vMax) vMax = v; }
  }
  if (vMax < 0) return { V: new Float64Array(0), T: new Uint32Array(0), src: new Int32Array(0), vira: new Uint8Array(0), cor: new Int16Array(0), glob: new Uint32Array(0) };
  const mapa = new Int32Array(vMax - vMin + 1).fill(-1);
  for (let i = 0; i < n; i++) {
    const t = tris[i] * 3;
    for (let k = 0; k < 3; k++) mapa[idx[t + k] - vMin] = 0;
  }
  let nv = 0;
  for (let i = 0; i < mapa.length; i++) if (mapa[i] === 0) mapa[i] = nv++;
  const glob = new Uint32Array(nv);
  const V = new Float64Array(nv * 3);
  for (let i = 0; i < mapa.length; i++) {
    const l = mapa[i];
    if (l < 0) continue;
    const v = i + vMin;
    glob[l] = v;
    V[l * 3] = P[v * 3]; V[l * 3 + 1] = P[v * 3 + 1]; V[l * 3 + 2] = P[v * 3 + 2];
  }
  const T = new Uint32Array(n * 3);
  const src = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const t = tris[i];
    T[i * 3] = mapa[idx[t * 3] - vMin];
    T[i * 3 + 1] = mapa[idx[t * 3 + 1] - vMin];
    T[i * 3 + 2] = mapa[idx[t * 3 + 2] - vMin];
    src[i] = t;
  }
  return { V, T, src, vira: new Uint8Array(n), cor: new Int16Array(n).fill(-1), glob };
}

/** Fica só com os triângulos marcados em "manter" (Uint8Array), na mesma ordem. */
export function filtrar(local, manter) {
  const n = local.src.length;
  let m = 0;
  for (let t = 0; t < n; t++) if (manter[t]) m++;
  if (m === n) return local;
  const T = new Uint32Array(m * 3), src = new Int32Array(m), vira = new Uint8Array(m), cor = new Int16Array(m);
  let j = 0;
  for (let t = 0; t < n; t++) {
    if (!manter[t]) continue;
    T[j * 3] = local.T[t * 3]; T[j * 3 + 1] = local.T[t * 3 + 1]; T[j * 3 + 2] = local.T[t * 3 + 2];
    src[j] = local.src[t]; vira[j] = local.vira[t]; cor[j] = local.cor[t];
    j++;
  }
  return { ...local, T, src, vira, cor };
}

/** Acrescenta vértices (Float64Array, 3 por vértice) e triângulos novos (com a cor). */
export function acrescentar(local, novosV, novosT, cor = -1, src = -1) {
  const nV = local.V.length / 3;
  let V = local.V;
  if (novosV && novosV.length) {
    V = new Float64Array(local.V.length + novosV.length);
    V.set(local.V);
    V.set(novosV, local.V.length);
  }
  const n0 = local.src.length, n1 = novosT.length / 3;
  const T = new Uint32Array((n0 + n1) * 3);
  T.set(local.T);
  T.set(novosT, n0 * 3);
  const s = new Int32Array(n0 + n1); s.set(local.src); s.fill(src, n0);
  const vira = new Uint8Array(n0 + n1); vira.set(local.vira);
  const c = new Int16Array(n0 + n1); c.set(local.cor); c.fill(cor, n0);
  return { ...local, V, T, src: s, vira, cor: c, nVantes: nV };
}

/** Inverte a ordem dos cantos dos triângulos marcados (b <-> c). */
export function inverter(local, marcados) {
  const T = local.T;
  for (let t = 0; t < local.src.length; t++) {
    if (!marcados[t]) continue;
    const b = T[t * 3 + 1];
    T[t * 3 + 1] = T[t * 3 + 2];
    T[t * 3 + 2] = b;
    local.vira[t] ^= 1;
  }
  mudou(local);
}

// ---------------------------------------------------------------------------
// arestas

/**
 * Mapa das arestas. Cada "meia-aresta" h = 3t + k anda de T[h] para T[3t + (k+1)%3].
 * Devolve { nE, ea, eb, cont, h0, h1, extras, deH }:
 *   ea/eb: os dois vértices da aresta (ea < eb); cont: quantas faces a usam
 *   h0/h1: as duas primeiras meias-arestas; extras: Map aresta -> [as outras]
 *   deH:   meia-aresta -> aresta (-1 = triângulo com o mesmo vértice duas vezes)
 */
export function arestas(T) {
  const nH = T.length;
  let cap = 16;
  while (cap < nH * 1.3) cap <<= 1;
  const mask = cap - 1;
  const tab = new Int32Array(cap).fill(-1);
  const ea = new Uint32Array(nH), eb = new Uint32Array(nH);
  const h0 = new Int32Array(nH).fill(-1), h1 = new Int32Array(nH).fill(-1);
  const cont = new Uint32Array(nH);
  const deH = new Int32Array(nH);
  let extras = null;
  let nE = 0;
  for (let h = 0; h < nH; h++) {
    const k = h % 3;
    const u = T[h], w = T[h - k + (k + 1) % 3];
    if (u === w) { deH[h] = -1; continue; }
    const a = u < w ? u : w, b = u < w ? w : u;
    let s = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77)) >>> 0;
    s = (s ^ (s >>> 15)) & mask;
    let e;
    for (;;) {
      e = tab[s];
      if (e === -1) {
        e = nE++;
        tab[s] = e;
        ea[e] = a; eb[e] = b;
        break;
      }
      if (ea[e] === a && eb[e] === b) break;
      s = (s + 1) & mask;
    }
    deH[h] = e;
    const c = cont[e]++;
    if (c === 0) h0[e] = h;
    else if (c === 1) h1[e] = h;
    else {
      if (!extras) extras = new Map();
      if (!extras.has(e)) extras.set(e, []);
      extras.get(e).push(h);
    }
  }
  return { nE, ea, eb, cont, h0, h1, extras, deH };
}

/**
 * Arestas da malha local, guardadas enquanto os triângulos não mudam (quem muda T no
 * lugar chama mudou(local)).
 */
export function arestasDe(local) {
  if (local._A && local._AT === local.T && local._Av === (local._v || 0)) return local._A;
  local._A = arestas(local.T);
  local._AT = local.T;
  local._Av = local._v || 0;
  return local._A;
}

export function mudou(local) {
  local._v = (local._v || 0) + 1;
}

/** Todas as meias-arestas de uma aresta. */
export function meiasDe(A, e) {
  const l = [];
  if (A.h0[e] >= 0) l.push(A.h0[e]);
  if (A.h1[e] >= 0) l.push(A.h1[e]);
  if (A.extras && A.extras.has(e)) l.push(...A.extras.get(e));
  return l;
}

const proxima = (h) => h - (h % 3) + ((h % 3) + 1) % 3;
const fimDe = (T, h) => T[proxima(h)];

// ---------------------------------------------------------------------------
// união de conjuntos (typed array)

export class Uniao {
  constructor(n) {
    this.pai = new Int32Array(n);
    for (let i = 0; i < n; i++) this.pai[i] = i;
  }

  achar(x) {
    const p = this.pai;
    let r = x;
    while (p[r] !== r) r = p[r];
    while (p[x] !== r) { const y = p[x]; p[x] = r; x = y; }
    return r;
  }

  /** Junta; o menor índice fica como representante. */
  unir(a, b) {
    const ra = this.achar(a), rb = this.achar(b);
    if (ra === rb) return false;
    if (ra < rb) this.pai[rb] = ra;
    else this.pai[ra] = rb;
    return true;
  }
}

// ---------------------------------------------------------------------------
// pontos perto uns dos outros

/**
 * Junta (na união u) os vértices da lista que estão a menos de tol uns dos outros.
 * Grade de espalhamento com células do tamanho de tol (olha as 27 vizinhas).
 * Devolve quantos pares foram juntados.
 */
export function juntarPerto(V, lista, tol, u) {
  const celula = Math.max(tol, 1e-9);
  const grade = new Map();
  const chave = (i, j, k) => `${i},${j},${k}`;
  let juntou = 0;
  const t2 = tol * tol;
  for (const v of lista) {
    const x = V[v * 3], y = V[v * 3 + 1], z = V[v * 3 + 2];
    const i = Math.floor(x / celula), j = Math.floor(y / celula), k = Math.floor(z / celula);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const l = grade.get(chave(i + a, j + b, k + c));
      if (!l) continue;
      for (const w of l) {
        const dx = V[w * 3] - x, dy = V[w * 3 + 1] - y, dz = V[w * 3 + 2] - z;
        if (dx * dx + dy * dy + dz * dz <= t2 && u.unir(v, w)) juntou++;
      }
    }
    const ch = chave(i, j, k);
    if (!grade.has(ch)) grade.set(ch, []);
    grade.get(ch).push(v);
  }
  return juntou;
}

/** Vértices que estão em alguma borda aberta (aresta com uma face só). */
export function verticesDeBorda(A) {
  const s = new Set();
  for (let e = 0; e < A.nE; e++) if (A.cont[e] === 1) { s.add(A.ea[e]); s.add(A.eb[e]); }
  return [...s].sort((a, b) => a - b);
}

/** Troca cada vértice pelo representante (soldar). */
export function aplicarUniao(local, u) {
  const T = local.T;
  for (let i = 0; i < T.length; i++) T[i] = u.achar(T[i]);
  mudou(local);
}

// ---------------------------------------------------------------------------
// medidas

export function areaDe(V, T, t) {
  const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
  const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
  const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  return 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
}

/** Volume com sinal do triângulo (contra a origem dada): soma > 0 = casca virada para fora. */
function volumeDe(V, T, t, o) {
  const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
  const ax = V[a] - o[0], ay = V[a + 1] - o[1], az = V[a + 2] - o[2];
  const bx = V[b] - o[0], by = V[b + 1] - o[1], bz = V[b + 2] - o[2];
  const cx = V[c] - o[0], cy = V[c + 1] - o[1], cz = V[c + 2] - o[2];
  return (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
}

/** Menor lado do triângulo (mm). */
function menorLado(V, T, t) {
  let m = Infinity;
  for (let k = 0; k < 3; k++) {
    const a = T[t * 3 + k] * 3, b = T[t * 3 + (k + 1) % 3] * 3;
    const d = Math.hypot(V[a] - V[b], V[a + 1] - V[b + 1], V[a + 2] - V[b + 2]);
    if (d < m) m = d;
  }
  return m;
}

// ---------------------------------------------------------------------------
// limpeza: soldar, achatados, repetidos

/**
 * Solda os pontos repetidos da borda (costuras de UV, emendas entre pedaços): pontos
 * de borda aberta a menos de tol uns dos outros viram um só. Lados minúsculos de uma
 * superfície fechada (textura fina) NÃO são mexidos. Muda local.T. Devolve { soldados }.
 */
export function soldar(local, tol = TOL_SOLDA) {
  const nV = local.V.length / 3;
  const u = new Uniao(nV);
  const A = arestasDe(local);
  const soldados = juntarPerto(local.V, verticesDeBorda(A), tol, u);
  if (soldados) aplicarUniao(local, u);
  return { soldados, colapsados: 0 };
}

/**
 * Marca para tirar: triângulos com um ponto repetido (achatados) e
 * triângulos repetidos (os mesmos três pontos). Dois triângulos iguais virados um
 * para cada lado (uma "folha dupla") saem os dois.
 * Devolve { tirar: Uint8Array, achatados, repetidos }.
 */
export function marcarSujeiraDeTriangulos(local) {
  const { T } = local;
  const n = T.length / 3;
  const tirar = new Uint8Array(n);
  let achatados = 0, repetidos = 0;
  let cap = 16;
  while (cap < n * 1.5) cap <<= 1;
  const mask = cap - 1;
  const tab = new Int32Array(cap).fill(-1);
  for (let t = 0; t < n; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2];
    // achatado = um ponto repetido (depois de soldar). Triângulo sem área com três pontos
    // diferentes fica: tirar abriria uma fresta (e o Bambu aceita).
    if (a === b || b === c || a === c) { tirar[t] = 1; achatados++; continue; }
    // chave sem ordem: os três pontos ordenados
    const x = Math.min(a, b, c), z = Math.max(a, b, c), y = a + b + c - x - z;
    let s = (Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ Math.imul(z, 0xc2b2ae3d)) >>> 0;
    s = (s ^ (s >>> 13)) & mask;
    for (;;) {
      const o = tab[s];
      if (o === -1) { tab[s] = t; break; }
      const p = T[o * 3], q = T[o * 3 + 1], r = T[o * 3 + 2];
      if (Math.min(p, q, r) === x && Math.max(p, q, r) === z && p + q + r - x - z === y) {
        if (!tirar[o]) {
          // mesma volta (a, b, c) = (p, q, r) girado? então é cópia; senão, folha dupla
          const mesma = (a === p && b === q) || (a === q && b === r) || (a === r && b === p);
          tirar[t] = 1;
          repetidos++;
          if (!mesma) { tirar[o] = 1; repetidos++; }
        } else {
          tirar[t] = 1;
          repetidos++;
        }
        break;
      }
      s = (s + 1) & mask;
    }
  }
  return { tirar, achatados, repetidos };
}

// ---------------------------------------------------------------------------
// arestas em leque e pontos em "gravata"

/**
 * Desfaz as arestas em leque (3 ou mais faces) e os pontos onde duas cascas só se
 * tocam por um ponto: cada face de uma aresta em leque fica com a vizinha do outro
 * lado do material (pelo ângulo em volta da aresta) e os pontos são duplicados onde
 * a superfície não continua. Depois disso toda aresta tem no máximo duas faces.
 * Devolve { leques, gravatas, novosVertices }.
 */
export function desfazerLeques(local) {
  const { V, T } = local;
  const nT = T.length / 3;
  let A = arestasDe(local);
  // par de cada meia-aresta (-1 = fica solta)
  const par = new Int32Array(T.length).fill(-1);
  let leques = 0;
  const nV = V.length / 3;
  const tocaLeque = new Uint8Array(nV);
  for (let e = 0; e < A.nE; e++) {
    const c = A.cont[e];
    if (c === 2) { par[A.h0[e]] = A.h1[e]; par[A.h1[e]] = A.h0[e]; continue; }
    if (c < 3) continue;
    leques++;
    tocaLeque[A.ea[e]] = 1;
    tocaLeque[A.eb[e]] = 1;
    parearEmLeque(V, T, A, e, par);
  }
  if (!leques) return { leques: 0, gravatas: 0, novosVertices: 0, nT };
  // os cantos de cada vértice ficam juntos quando a superfície continua por uma aresta pareada
  const u = new Uniao(T.length);
  for (let h = 0; h < T.length; h++) {
    const g = par[h];
    if (g < h) continue;
    const ph = proxima(h), pg = proxima(g);
    if (T[g] === T[ph]) { u.unir(h, pg); u.unir(ph, g); }
    else { u.unir(h, g); u.unir(ph, pg); }
  }
  // só os pontos das arestas em leque se dividem (pontos em "gravata" que o Bambu aceita ficam)
  const grupoDoVertice = new Int32Array(nV).fill(-1);
  const novoDoGrupo = new Map();
  const novos = [];
  let gravatas = 0;
  const visto = new Uint8Array(nV);
  const dividir = (h, nvBase) => {
    const v = T[h], r = u.achar(h);
    if (grupoDoVertice[v] === -1) { grupoDoVertice[v] = r; return; }
    if (grupoDoVertice[v] === r) return;
    let nv = novoDoGrupo.get(r);
    if (nv === undefined) {
      nv = nvBase + novos.length / 3;
      novos.push(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]);
      novoDoGrupo.set(r, nv);
      if (!visto[v]) { visto[v] = 1; gravatas++; }
    }
    T[h] = nv;
  };
  for (let h = 0; h < T.length; h++) if (tocaLeque[T[h]]) dividir(h, nV);
  mudou(local);
  let Vf = V;
  if (novos.length) {
    Vf = new Float64Array(V.length + novos.length);
    Vf.set(V);
    Vf.set(novos, V.length);
    local.V = Vf;
  }
  // o que ainda ficou em leque (faces sem par ligadas ao resto por outro caminho):
  // a face sobrando ganha pontos próprios nessa aresta (vira borda, fechada depois)
  A = arestas(T);
  const extra = [];
  for (let e = 0; e < A.nE; e++) {
    if (A.cont[e] < 3) continue;
    const hs = meiasDe(A, e);
    // fica o par que anda em sentidos opostos (o primeiro achado); as outras se soltam
    let ficam = null;
    for (let i = 0; i < hs.length && !ficam; i++) for (let j = i + 1; j < hs.length; j++) if (T[hs[i]] !== T[hs[j]]) { ficam = [hs[i], hs[j]]; break; }
    if (!ficam) ficam = [hs[0], hs[1]];
    for (const h of hs) {
      if (h === ficam[0] || h === ficam[1]) continue;
      const ph = proxima(h);
      for (const q of [h, ph]) {
        const v = T[q];
        extra.push(Vf[v * 3], Vf[v * 3 + 1], Vf[v * 3 + 2]);
        T[q] = Vf.length / 3 + extra.length / 3 - 1;
      }
    }
  }
  if (extra.length) {
    const V2 = new Float64Array(Vf.length + extra.length);
    V2.set(Vf);
    V2.set(extra, Vf.length);
    local.V = V2;
  }
  return { leques, gravatas, novosVertices: (novos.length + extra.length) / 3, soltas: extra.length / 6, nT };
}

/**
 * Pareia as faces de uma aresta em leque pelo ângulo em volta dela: faces vizinhas
 * no giro formam par, escolhendo o jeito com mais pares coerentes (andando a aresta
 * em sentidos opostos) e com o material entre as duas.
 */
function parearEmLeque(V, T, A, e, par) {
  const hs = meiasDe(A, e);
  const a = A.ea[e] * 3, b = A.eb[e] * 3;
  const d = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]];
  const ld = Math.hypot(d[0], d[1], d[2]) || 1;
  d[0] /= ld; d[1] /= ld; d[2] /= ld;
  const ref = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  let x = [ref[1] * d[2] - ref[2] * d[1], ref[2] * d[0] - ref[0] * d[2], ref[0] * d[1] - ref[1] * d[0]];
  const lx = Math.hypot(x[0], x[1], x[2]);
  x = [x[0] / lx, x[1] / lx, x[2] / lx];
  const y = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]];
  const faces = hs.map((h) => {
    const t = (h / 3) | 0;
    let o = -1;
    for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (v !== A.ea[e] && v !== A.eb[e]) o = v; }
    const w = [V[o * 3] - V[a], V[o * 3 + 1] - V[a + 1], V[o * 3 + 2] - V[a + 2]];
    const ang = Math.atan2(w[0] * y[0] + w[1] * y[1] + w[2] * y[2], w[0] * x[0] + w[1] * x[1] + w[2] * x[2]);
    return { h, ang, frente: T[h] === A.ea[e] };
  });
  faces.sort((p, q) => p.ang - q.ang);
  const n = faces.length;
  // Face que anda de ea para eb: com a normal para fora, o material fica girando no
  // sentido positivo em volta de d (a partir dela). Par "certo": a face i (frente) e a
  // seguinte no giro (de trás), ou a face i (de trás) e a anterior.
  let melhor = null, melhorNota = -1;
  for (let r = 0; r < n; r++) {
    let nota = 0;
    const pares = [];
    for (let q = 0; q + 1 < n; q += 2) {
      const i = (r + q) % n, j = (r + q + 1) % n;
      pares.push([i, j]);
      if (faces[i].frente !== faces[j].frente) nota += 10;
      if (faces[i].frente && !faces[j].frente) nota += 1;
    }
    if (nota > melhorNota) { melhorNota = nota; melhor = pares; }
  }
  for (const [i, j] of melhor) {
    par[faces[i].h] = faces[j].h;
    par[faces[j].h] = faces[i].h;
  }
}

// ---------------------------------------------------------------------------
// orientação (faces viradas)

/**
 * Deixa as faces de cada pedaço ligado viradas para o mesmo lado (o lado da maioria,
 * pela área). Supõe arestas com no máximo duas faces (rode desfazerLeques antes).
 * Devolve { viradas, componente: Int32Array, nComp }.
 */
export function orientar(local) {
  const { V, T } = local;
  const n = T.length / 3;
  const A = arestasDe(local);
  const comp = new Int32Array(n).fill(-1);
  const sinal = new Int8Array(n); // +1 fica, -1 vira (em relação à semente)
  const fila = new Int32Array(n);
  let nComp = 0;
  const marcar = new Uint8Array(n);
  let viradas = 0;
  for (let s = 0; s < n; s++) {
    if (comp[s] !== -1) continue;
    let ini = 0, fim = 0;
    fila[fim++] = s;
    comp[s] = nComp;
    sinal[s] = 1;
    let areaMais = 0, areaMenos = 0;
    const membros = [];
    while (ini < fim) {
      const t = fila[ini++];
      membros.push(t);
      const ar = areaDe(V, T, t);
      if (sinal[t] > 0) areaMais += ar; else areaMenos += ar;
      for (let k = 0; k < 3; k++) {
        const h = t * 3 + k, e = A.deH[h];
        if (e < 0 || A.cont[e] !== 2) continue;
        const g = A.h0[e] === h ? A.h1[e] : A.h0[e];
        const o = (g / 3) | 0;
        // vizinhos coerentes andam a aresta em sentidos opostos
        const coerente = T[g] !== T[h];
        const s2 = coerente ? sinal[t] : -sinal[t];
        if (comp[o] === -1) { comp[o] = nComp; sinal[o] = s2; fila[fim++] = o; }
      }
    }
    const virarMais = areaMais < areaMenos;
    for (const t of membros) {
      if ((sinal[t] > 0) === virarMais) { marcar[t] = 1; viradas++; }
    }
    nComp++;
  }
  if (viradas) inverter(local, marcar);
  return { viradas, componente: comp, nComp, marcadas: marcar };
}

// ---------------------------------------------------------------------------
// cascas

/**
 * Cascas soltas (triângulos ligados por arestas). Devolve uma lista de
 * { tris: Int32Array, area, volume (com sinal), min, max, aberta (tem borda), bordas }.
 */
export function cascas(local, A = arestasDe(local)) {
  const { V, T } = local;
  const n = T.length / 3;
  const u = new Uniao(n);
  for (let e = 0; e < A.nE; e++) if (A.h1[e] >= 0) u.unir((A.h0[e] / 3) | 0, (A.h1[e] / 3) | 0);
  if (A.extras) for (const [e, l] of A.extras) for (const h of l) u.unir((A.h0[e] / 3) | 0, (h / 3) | 0);
  const id = new Map();
  const conta = [];
  const de = new Int32Array(n);
  for (let t = 0; t < n; t++) {
    const r = u.achar(t);
    let c = id.get(r);
    if (c === undefined) { c = conta.length; id.set(r, c); conta.push(0); }
    de[t] = c;
    conta[c]++;
  }
  const lista = conta.map((q) => ({ tris: new Int32Array(q), n: 0, area: 0, volume: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], bordas: 0 }));
  for (let t = 0; t < n; t++) { const c = lista[de[t]]; c.tris[c.n++] = t; }
  for (const c of lista) {
    for (const t of c.tris) {
      for (let k = 0; k < 3; k++) {
        const v = T[t * 3 + k] * 3;
        for (let e = 0; e < 3; e++) { if (V[v + e] < c.min[e]) c.min[e] = V[v + e]; if (V[v + e] > c.max[e]) c.max[e] = V[v + e]; }
      }
    }
    const o = [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, (c.min[2] + c.max[2]) / 2];
    for (const t of c.tris) {
      c.area += areaDe(V, T, t);
      c.volume += volumeDe(V, T, t, o);
      for (let k = 0; k < 3; k++) {
        const e = A.deH[t * 3 + k];
        if (e >= 0 && A.cont[e] === 1) c.bordas++;
      }
    }
    c.aberta = c.bordas > 0;
    c.lado = Math.max(c.max[0] - c.min[0], c.max[1] - c.min[1], c.max[2] - c.min[2]);
    delete c.n;
  }
  return { lista, de };
}

/** A casca é "sujeira" (minúscula)? */
export function ehSujeira(c) {
  if (c.lado < SUJEIRA.lado && Math.abs(c.volume) < SUJEIRA.volume) return true;
  if (c.aberta && c.area < SUJEIRA.area && c.tris.length <= SUJEIRA.triangulos) return true;
  return false;
}

/**
 * O ponto (x, y, z) está dentro da casca? (raio inclinado, conta quantas vezes atravessa)
 * grade: GradeDeTriangulos com os triângulos da casca.
 */
export function dentroDe(grade, pos, ponto, longe) {
  const dir = [0.5773, 0.5774, 0.5772];
  let n = 0;
  const q = [ponto[0] + dir[0] * longe, ponto[1] + dir[1] * longe, ponto[2] + dir[2] * longe];
  grade.segmento(pos, ponto, q, -1, () => { n++; });
  return (n & 1) === 1;
}

/**
 * Quais cascas estão inteiras dentro de outra (paredes de dentro de uma peça oca)?
 * Só cascas fechadas contam como "de fora". Devolve, para cada casca, quantas a
 * envolvem (0 = de fora; ímpar = parede de dentro, um vazio).
 */
export function profundidades(local, lista) {
  const { V, T } = local;
  const pos = (v, e) => V[v * 3 + e];
  const prof = new Int32Array(lista.length);
  const fechadas = lista.map((c, i) => i).filter((i) => !lista[i].aberta && lista[i].tris.length >= 4);
  if (fechadas.length < 2) return prof;
  const grades = new Map();
  const grade = (i) => {
    if (!grades.has(i)) {
      const c = lista[i];
      const tris = new Uint32Array(c.tris.length * 3);
      c.tris.forEach((t, j) => { tris[j * 3] = T[t * 3]; tris[j * 3 + 1] = T[t * 3 + 1]; tris[j * 3 + 2] = T[t * 3 + 2]; });
      grades.set(i, new GradeDeTriangulos(tris, pos));
    }
    return grades.get(i);
  };
  for (let i = 0; i < lista.length; i++) {
    const c = lista[i];
    for (const j of fechadas) {
      if (j === i) continue;
      const d = lista[j];
      // a caixa de i precisa estar dentro da caixa de j
      if (![0, 1, 2].every((e) => c.min[e] >= d.min[e] && c.max[e] <= d.max[e])) continue;
      if (Math.abs(d.volume) <= Math.abs(c.volume)) continue;
      // todos os pontos de amostra dentro
      const passo = Math.max(1, Math.floor(c.tris.length / 24));
      const longe = Math.hypot(d.max[0] - d.min[0], d.max[1] - d.min[1], d.max[2] - d.min[2]) * 2 + 1;
      let dentro = true;
      for (let q = 0; q < c.tris.length && dentro; q += passo) {
        const t = c.tris[q];
        const p = [0, 0, 0];
        for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) p[e] += V[T[t * 3 + k] * 3 + e] / 3;
        if (!dentroDe(grade(j), pos, p, longe)) dentro = false;
      }
      if (dentro) prof[i]++;
    }
  }
  return prof;
}

// ---------------------------------------------------------------------------
// furos

/**
 * Laços da borda aberta, cada um na ordem das meias-arestas soltas (o furo fica à
 * esquerda de quem anda). Devolve [{ vertices: Int32Array, meias: Int32Array,
 * perimetro, diametro }].
 */
export function lacosDaBorda(local, A = arestasDe(local)) {
  const { V, T } = local;
  const saindo = new Map(); // vértice -> meias-arestas soltas que saem dele
  for (let e = 0; e < A.nE; e++) {
    if (A.cont[e] !== 1) continue;
    const h = A.h0[e];
    const u = T[h];
    if (!saindo.has(u)) saindo.set(u, []);
    saindo.get(u).push(h);
  }
  const usada = new Set();
  const lacos = [];
  for (const [inicio, lista] of saindo) {
    for (const h0 of lista) {
      if (usada.has(h0)) continue;
      const vs = [], hs = [];
      let h = h0, guarda = 0;
      while (h >= 0 && !usada.has(h) && guarda++ < 1e7) {
        usada.add(h);
        vs.push(T[h]);
        hs.push(h);
        const w = fimDe(T, h);
        const l = saindo.get(w);
        h = -1;
        if (l) for (const x of l) if (!usada.has(x)) { h = x; break; }
        if (w === inicio && h === h0) break;
      }
      // pontos repetidos no laço (dois laços que se tocam num ponto): separa
      for (const laco of separarLaco(vs, hs)) {
        if (laco.vertices.length < 3) continue;
        let per = 0;
        const m = laco.vertices.length;
        for (let i = 0; i < m; i++) {
          const a = laco.vertices[i] * 3, b = laco.vertices[(i + 1) % m] * 3;
          per += Math.hypot(V[a] - V[b], V[a + 1] - V[b + 1], V[a + 2] - V[b + 2]);
        }
        lacos.push({ vertices: Int32Array.from(laco.vertices), meias: Int32Array.from(laco.meias), perimetro: per, diametro: per / Math.PI });
      }
    }
  }
  return lacos;
}

/** Um laço que passa duas vezes pelo mesmo ponto vira dois laços. */
function separarLaco(vs, hs) {
  const pos = new Map();
  for (let i = 0; i < vs.length; i++) {
    const j = pos.get(vs[i]);
    if (j !== undefined) {
      const a = { vertices: vs.slice(j, i), meias: hs.slice(j, i) };
      const resto = { vertices: [...vs.slice(0, j), ...vs.slice(i)], meias: [...hs.slice(0, j), ...hs.slice(i)] };
      return [...separarLaco(a.vertices, a.meias), ...separarLaco(resto.vertices, resto.meias)];
    }
    pos.set(vs[i], i);
  }
  return [{ vertices: vs, meias: hs }];
}

/** Quanto o laço foge do plano que mais se ajusta a ele (mm). */
export function foraDoPlano(V, vertices) {
  const n = vertices.length;
  const pts = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) pts[i * 3 + e] = V[vertices[i] * 3 + e];
  const nr = vetorDeArea(pts);
  const l = Math.hypot(nr[0], nr[1], nr[2]);
  if (!(l > 0)) return Infinity;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += pts[i * 3]; cy += pts[i * 3 + 1]; cz += pts[i * 3 + 2]; }
  cx /= n; cy /= n; cz /= n;
  let m = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(((pts[i * 3] - cx) * nr[0] + (pts[i * 3 + 1] - cy) * nr[1] + (pts[i * 3 + 2] - cz) * nr[2]) / l);
    if (d > m) m = d;
  }
  return m;
}

/**
 * Fecha um furo. Furo pequeno ou plano: tampa plana (earcut). Furo curvo: disco que
 * acompanha a curva em volta (bolha de sabão alisada com a curvatura da vizinhança).
 * Devolve { V: Float64Array (pontos novos), T: Uint32Array (índices: < nV = da malha,
 * >= nV = pontos novos), jeito } — já virados para fora (contrários à borda).
 */
export function tamparFuro(local, laco, earcut, vizinhos, existeAresta = null) {
  const { V } = local;
  const nV = V.length / 3;
  const vs = laco.vertices;
  const n = vs.length;
  const pts = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) pts[i * 3 + e] = V[vs[i] * 3 + e];
  let r = null, jeito = 'plana';
  if (n === 3) r = { tris: Uint32Array.from([0, 1, 2]), novos: new Float64Array(0) };
  const desvio = foraDoPlano(V, vs);
  const pequeno = laco.diametro < 1.5 || n <= 6;
  const plano = desvio <= Math.max(0.05, laco.perimetro * 0.004);
  if (!r && (pequeno || plano)) r = membranaPlana(pts, earcut);
  // a tampa plana liga pontos do laço entre si: se uma dessas ligações já existe na malha
  // (do outro lado), a aresta ficaria com 3 faces. Aí a tampa ganha um ponto no meio.
  if (r && existeAresta && n > 3 && usaArestaExistente(r.tris, vs, existeAresta)) r = leque(pts, n);
  if (!r) {
    r = membranaHarmonica(pts);
    jeito = 'curva';
    if (r && vizinhos) alisarComVizinhanca(local, vs, r, vizinhos);
  }
  if (!r) {
    // último recurso: leque a partir do primeiro ponto
    const tris = [];
    for (let i = 1; i + 1 < n; i++) tris.push(0, i, i + 1);
    r = { tris: Uint32Array.from(tris), novos: new Float64Array(0) };
    jeito = 'leque';
  }
  // índices na malha local
  const T = new Uint32Array(r.tris.length);
  for (let i = 0; i < r.tris.length; i++) {
    const x = r.tris[i];
    T[i] = x < n ? vs[x] : nV + (x - n);
  }
  // a tampa anda a borda ao contrário das faces que já existem
  const pos = new Map();
  for (let i = 0; i < n; i++) pos.set(vs[i], i);
  let mesmo = 0, contra = 0;
  for (let t = 0; t < T.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = T[t + k], b = T[t + (k + 1) % 3];
      const ia = pos.get(a), ib = pos.get(b);
      if (ia === undefined || ib === undefined) continue;
      if ((ia + 1) % n === ib) mesmo++;
      else if ((ib + 1) % n === ia) contra++;
    }
  }
  if (mesmo > contra) for (let t = 0; t < T.length; t += 3) { const b = T[t + 1]; T[t + 1] = T[t + 2]; T[t + 2] = b; }
  return { V: r.novos, T, jeito };
}

function usaArestaExistente(tris, vs, existe) {
  const n = vs.length;
  for (let t = 0; t < tris.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = tris[t + k], b = tris[t + (k + 1) % 3];
      if (a >= n || b >= n) continue;
      if ((a + 1) % n === b || (b + 1) % n === a) continue; // lado do próprio laço
      if (existe(vs[a], vs[b])) return true;
    }
  }
  return false;
}

/** Tampa em leque a partir de um ponto novo no meio do laço. */
function leque(pts, n) {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < n; i++) { x += pts[i * 3]; y += pts[i * 3 + 1]; z += pts[i * 3 + 2]; }
  const tris = [];
  for (let i = 0; i < n; i++) tris.push(i, (i + 1) % n, n);
  return { tris: Uint32Array.from(tris), novos: Float64Array.from([x / n, y / n, z / n]), jeito: 'leque' };
}

/**
 * Alisa os pontos de dentro do disco para a tampa continuar a curva da superfície
 * em volta (bi-harmônico: a borda e o anel de vizinhos ficam parados).
 * vizinhos(v) -> vértices ligados a v na malha (sem a tampa).
 */
function alisarComVizinhanca(local, vs, r, vizinhos) {
  const n = vs.length;
  const P0 = local.V;
  const nNovos = r.novos.length / 3;
  if (!nNovos) return;
  // nós: 0..n-1 = borda, n..n+nNovos-1 = novos, depois os vizinhos de fora
  const id = new Map();
  vs.forEach((v, i) => id.set(`m${v}`, i));
  const listas = Array.from({ length: n + nNovos }, () => new Set());
  for (let t = 0; t < r.tris.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = r.tris[t + k], b = r.tris[t + (k + 1) % 3];
      listas[a].add(b); listas[b].add(a);
    }
  }
  const fora = [];
  for (let i = 0; i < n; i++) {
    for (const w of vizinhos(vs[i])) {
      let j = id.get(`m${w}`);
      if (j === undefined) { j = n + nNovos + fora.length; id.set(`m${w}`, j); fora.push(w); }
      listas[i].add(j);
    }
  }
  const total = n + nNovos + fora.length;
  const X = new Float64Array(total * 3);
  for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) X[i * 3 + e] = P0[vs[i] * 3 + e];
  X.set(r.novos, n * 3);
  fora.forEach((w, q) => { for (let e = 0; e < 3; e++) X[(n + nNovos + q) * 3 + e] = P0[w * 3 + e]; });
  const viz = listas.map((s) => Int32Array.from(s));
  const lap = new Float64Array((n + nNovos) * 3);
  const calcLap = (i) => {
    const l = viz[i];
    let x = 0, y = 0, z = 0;
    for (let q = 0; q < l.length; q++) { x += X[l[q] * 3]; y += X[l[q] * 3 + 1]; z += X[l[q] * 3 + 2]; }
    lap[i * 3] = x / l.length - X[i * 3];
    lap[i * 3 + 1] = y / l.length - X[i * 3 + 1];
    lap[i * 3 + 2] = z / l.length - X[i * 3 + 2];
  };
  for (let it = 0; it < 300; it++) {
    for (let i = 0; i < n + nNovos; i++) calcLap(i);
    let maior = 0;
    for (let i = n; i < n + nNovos; i++) {
      const l = viz[i];
      // L²(i) = média dos L dos vizinhos - L(i); os vizinhos de fora (parados) têm L ~ 0
      let x = 0, y = 0, z = 0, diag = 1;
      for (let q = 0; q < l.length; q++) {
        const j = l[q];
        if (j < n + nNovos) { x += lap[j * 3]; y += lap[j * 3 + 1]; z += lap[j * 3 + 2]; diag += 1 / (viz[j].length * l.length); }
      }
      const gx = x / l.length - lap[i * 3], gy = y / l.length - lap[i * 3 + 1], gz = z / l.length - lap[i * 3 + 2];
      const dx = gx / diag, dy = gy / diag, dz = gz / diag;
      X[i * 3] -= dx * 0.8; X[i * 3 + 1] -= dy * 0.8; X[i * 3 + 2] -= dz * 0.8;
      const d = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
      if (d > maior) maior = d;
    }
    if (maior < 1e-5) break;
  }
  r.novos = X.slice(n * 3, (n + nNovos) * 3);
}

// ---------------------------------------------------------------------------
// cruzamentos entre cascas

/**
 * Pares de cascas que se atravessam. cascasG: [{ tris (índices em P, 3 por triângulo),
 * min, max, nome }]. Para quando o orçamento de testes acaba (devolve completo: false).
 * Devolve { pares: [[i, j, pontoNoMeio]], completo }.
 */
export function cruzamentos(P, cascasG, { orcamento = 4e6 } = {}) {
  const pos = (v, e) => P[v * 3 + e];
  const pares = [];
  let gasto = 0, completo = true;
  for (let i = 0; i < cascasG.length && completo; i++) {
    for (let j = i + 1; j < cascasG.length && completo; j++) {
      const A = cascasG[i], B = cascasG[j];
      if (![0, 1, 2].every((e) => A.min[e] <= B.max[e] && B.min[e] <= A.max[e])) continue;
      const [peq, gde] = A.tris.length <= B.tris.length ? [A, B] : [B, A];
      const grade = new GradeDeTriangulos(gde.tris, pos);
      gasto += gde.tris.length / 3;
      const min = gde.min, max = gde.max;
      for (let t = 0; t < peq.tris.length; t += 3) {
        const a = peq.tris[t], b = peq.tris[t + 1], c = peq.tris[t + 2];
        let fora = false;
        for (let e = 0; e < 3 && !fora; e++) {
          const lo = Math.min(pos(a, e), pos(b, e), pos(c, e)), hi = Math.max(pos(a, e), pos(b, e), pos(c, e));
          if (hi < min[e] || lo > max[e]) fora = true;
        }
        if (fora) continue;
        gasto++;
        if (grade.cruza(pos, a, b, c)) {
          pares.push([i, j, [(pos(a, 0) + pos(b, 0) + pos(c, 0)) / 3, (pos(a, 1) + pos(b, 1) + pos(c, 1)) / 3, (pos(a, 2) + pos(b, 2) + pos(c, 2)) / 3]]);
          break;
        }
      }
      if (gasto > orcamento) completo = false;
    }
  }
  return { pares, completo };
}

export { triangulosCruzam };

// ---------------------------------------------------------------------------
// o conserto leve de uma malha local, passo a passo

/** O que o conserto leve faz (cada item pode ser desligado). */
export const ITENS_PADRAO = Object.freeze({
  costurar: true, // pedaços cortados pelo gerador (borda com borda) viram uma pele só
  folhas: true, // superfícies sem espessura (cabelo, capa) ganham espessura (1.11b)
  partes: true, // peças que se encostam/atravessam viram partes de um objeto (1.11b)
  soldar: true, // pontos repetidos na borda
  limpar: true, // triângulos achatados e repetidos
  sujeira: true, // cascas minúsculas soltas
  leques: true, // arestas com 3 ou mais faces
  virar: true, // faces viradas e peça do avesso
  furos: true, // fechar furos (os grandes ganham tampa)
  macica: true, // tirar as paredes de dentro de peça oca
});

/**
 * Roda o conserto leve numa malha local. Devolve { local (o novo), relatorio, marcas }.
 *   relatorio: contagens de cada problema achado (e consertado, se o item estava ligado)
 *   marcas:    para a tela: { furos: [Float64Array de segmentos], leques: [x,y,z,...],
 *               viradas: Set(src), sujeira: Set(src), oca: Set(src) }
 * corDoVizinho(src) -> cor da pintura de um triângulo original (para as tampas; -1 = sem).
 */
export function processarLocal(localEntrada, itens, { earcut, corDoVizinho = () => -1, comMarcas = false, tolSolda = TOL_SOLDA, espessura = ESPESSURA_FOLHA, lado = 'dentro' } = {}) {
  let local = localEntrada;
  const rel = {
    soldados: 0, colapsados: 0, achatados: 0, repetidos: 0, leques: 0, viradas: 0, avesso: 0,
    sujeira: 0, sujeiraTriangulos: 0, furos: 0, furosGrandes: 0, maiorFuro: 0, tampas: [],
    oca: 0, ocaTriangulos: 0, bordasDepois: 0, lequesDepois: 0, cascas: 0, fechada: false,
    folhas: 0, folhasTriangulos: 0,
  };
  const marcas = comMarcas ? { furos: [], leques: [], viradas: new Set(), sujeira: new Set(), oca: new Set(), folhas: new Set() } : null;

  // achatados e repetidos: tirados antes da solda (um triângulo repetido esconde a borda
  // que precisa ser soldada) e depois dela (a solda cria repetidos)
  const limparTriangulos = () => {
    const s = marcarSujeiraDeTriangulos(local);
    rel.achatados += s.achatados;
    rel.repetidos += s.repetidos;
    if (!(s.achatados + s.repetidos)) return;
    if (itens.limpar || s.achatados) {
      // (triângulo com ponto repetido nunca fica: atrapalha todas as contas seguintes)
      const manter = new Uint8Array(s.tirar.length);
      const T = local.T;
      for (let t = 0; t < manter.length; t++) {
        const degenerado = T[t * 3] === T[t * 3 + 1] || T[t * 3 + 1] === T[t * 3 + 2] || T[t * 3] === T[t * 3 + 2];
        manter[t] = s.tirar[t] && (itens.limpar || degenerado) ? 0 : 1;
      }
      local = filtrar(local, manter);
    }
  };
  limparTriangulos();

  // 1. soldar pontos repetidos da borda (sempre conta; só muda se o item estiver ligado)
  if (itens.soldar) {
    const s = soldar(local, tolSolda);
    rel.soldados = s.soldados;
    rel.colapsados = s.colapsados;
  } else {
    // só contar: numa cópia
    const c = { ...local, T: local.T.slice() };
    rel.soldados = soldar(c, tolSolda).soldados;
  }

  // 2. achatados e repetidos (os que a solda criou)
  limparTriangulos();

  // 3. arestas em leque
  {
    if (comMarcas) {
      const A = arestasDe(local);
      for (let e = 0; e < A.nE; e++) {
        if (A.cont[e] < 3) continue;
        const a = A.ea[e] * 3, b = A.eb[e] * 3;
        marcas.leques.push(local.V[a], local.V[a + 1], local.V[a + 2], local.V[b], local.V[b + 1], local.V[b + 2]);
      }
    }
    if (itens.leques) rel.leques = desfazerLeques(local).leques;
    else {
      const A = arestasDe(local);
      for (let e = 0; e < A.nE; e++) if (A.cont[e] > 2) rel.leques++;
    }
  }

  // 4. faces viradas (cada pedaço para o lado da maioria)
  {
    const c = itens.virar ? local : { ...local, T: local.T.slice(), vira: local.vira.slice() };
    const o = orientar(c);
    rel.viradas = o.viradas;
    if (comMarcas) for (let t = 0; t < o.marcadas.length; t++) if (o.marcadas[t]) marcas.viradas.add(local.src[t]);
  }

  // 5. sujeira solta
  {
    const { lista } = cascas(local);
    const tirar = new Uint8Array(local.src.length);
    for (const c of lista) {
      if (!ehSujeira(c)) continue;
      rel.sujeira++;
      rel.sujeiraTriangulos += c.tris.length;
      for (const t of c.tris) { tirar[t] = 1; if (comMarcas) marcas.sujeira.add(local.src[t]); }
    }
    if (itens.sujeira && rel.sujeira) local = filtrar(local, tirar.map((x) => 1 - x));
  }

  // 5b. folhas (superfícies sem espessura): não são furos; ganham espessura
  let naoEFuro = null; // triângulos de folhas que ficaram como estão (a borda delas não é furo)
  {
    const { lista } = cascas(local);
    const folhas = lista.filter((c) => c.aberta && !ehSujeira(c) && ehFolha(local, c));
    rel.folhas = folhas.length;
    for (const c of folhas) {
      rel.folhasTriangulos += c.tris.length;
      if (comMarcas) for (const t of c.tris) if (local.src[t] >= 0) marcas.folhas.add(local.src[t]);
    }
    if (folhas.length && itens.folhas) local = engrossar(local, folhas, { espessura, lado, corDoVizinho });
    else if (folhas.length) {
      naoEFuro = new Uint8Array(local.src.length);
      for (const c of folhas) for (const t of c.tris) naoEFuro[t] = 1;
    }
  }

  // 6. furos
  {
    const A = arestasDe(local);
    const lacos = lacosDaBorda(local, A).filter((l) => !naoEFuro || !naoEFuro[(l.meias[0] / 3) | 0]);
    rel.furos = lacos.length;
    for (const l of lacos) {
      if (l.diametro > rel.maiorFuro) rel.maiorFuro = l.diametro;
      if (l.diametro > FURO_GRANDE) rel.furosGrandes++;
      if (comMarcas) {
        const seg = new Float64Array(l.vertices.length * 6);
        const m = l.vertices.length;
        for (let i = 0; i < m; i++) {
          const a = l.vertices[i] * 3, b = l.vertices[(i + 1) % m] * 3;
          seg.set([local.V[a], local.V[a + 1], local.V[a + 2], local.V[b], local.V[b + 1], local.V[b + 2]], i * 6);
        }
        marcas.furos.push({ segmentos: seg, diametro: l.diametro, grande: l.diametro > FURO_GRANDE });
      }
    }
    if (itens.furos && lacos.length) {
      // vizinhos de cada ponto da borda (para a tampa continuar a curva)
      const naBorda = new Set();
      for (const l of lacos) for (const v of l.vertices) naBorda.add(v);
      const viz = new Map();
      const T = local.T;
      for (let t = 0; t < T.length / 3; t++) {
        for (let k = 0; k < 3; k++) {
          const v = T[t * 3 + k];
          if (!naBorda.has(v)) continue;
          if (!viz.has(v)) viz.set(v, new Set());
          viz.get(v).add(T[t * 3 + (k + 1) % 3]);
          viz.get(v).add(T[t * 3 + (k + 2) % 3]);
        }
      }
      const vizinhos = (v) => viz.get(v) || [];
      const existeAresta = (a, b) => { const l = viz.get(a); return !!(l && l.has(b)); };
      const novosV = [];
      const novosT = [];
      const coresT = [];
      let nV = local.V.length / 3;
      for (const l of lacos) {
        // a tampa usa os pontos novos depois dos que já existem (e dos das outras tampas)
        const tampa = tamparFuro({ V: local.V }, l, earcut, vizinhos, existeAresta);
        const base = nV + novosV.length / 3;
        for (let i = 0; i < tampa.V.length; i++) novosV.push(tampa.V[i]);
        for (let i = 0; i < tampa.T.length; i++) novosT.push(tampa.T[i] >= nV ? tampa.T[i] - nV + base : tampa.T[i]);
        // cor: a que mais aparece nas faces em volta do furo
        const votos = new Map();
        for (const h of l.meias) {
          const s = local.src[(h / 3) | 0];
          const c = s >= 0 ? corDoVizinho(s) : local.cor[(h / 3) | 0];
          votos.set(c, (votos.get(c) || 0) + 1);
        }
        let cor = -1, mais = 0;
        for (const [c, n] of votos) if (n > mais) { mais = n; cor = c; }
        for (let i = 0; i < tampa.T.length / 3; i++) coresT.push(cor);
        rel.tampas.push({ diametro: l.diametro, triangulos: tampa.T.length / 3, jeito: tampa.jeito, grande: l.diametro > FURO_GRANDE });
      }
      const n0 = local.src.length;
      local = acrescentar(local, Float64Array.from(novosV), Uint32Array.from(novosT));
      for (let i = 0; i < coresT.length; i++) local.cor[n0 + i] = coresT[i];
      void nV;
    }
  }

  // 7. cascas: paredes de dentro (peça oca) e peça do avesso
  {
    const A = arestasDe(local);
    const { lista } = cascas(local, A);
    const prof = profundidades(local, lista);
    const tirar = new Uint8Array(local.src.length);
    const virar = new Uint8Array(local.src.length);
    lista.forEach((c, i) => {
      if (prof[i] % 2 === 1) {
        rel.oca++;
        rel.ocaTriangulos += c.tris.length;
        if (comMarcas) for (const t of c.tris) if (local.src[t] >= 0) marcas.oca.add(local.src[t]);
        if (itens.macica) for (const t of c.tris) tirar[t] = 1;
        // vazio que fica: virado para dentro (volume negativo)
        else if (itens.virar && c.volume > 0 && !c.aberta) for (const t of c.tris) virar[t] = 1;
        return;
      }
      if (!c.aberta && c.volume < 0) {
        rel.avesso++;
        if (comMarcas) for (const t of c.tris) if (local.src[t] >= 0) marcas.viradas.add(local.src[t]);
        if (itens.virar) for (const t of c.tris) virar[t] = 1;
      }
    });
    if (itens.virar) inverter(local, virar);
    if (itens.macica && rel.oca) local = filtrar(local, tirar.map((x) => 1 - x));
  }

  // como ficou
  {
    const A = arestasDe(local);
    for (let e = 0; e < A.nE; e++) {
      if (A.cont[e] === 1) rel.bordasDepois++;
      else if (A.cont[e] > 2) rel.lequesDepois++;
    }
    rel.cascas = cascas(local, A).lista.length;
    rel.fechada = rel.bordasDepois === 0 && rel.lequesDepois === 0;
  }
  return { local, relatorio: rel, marcas };
}
