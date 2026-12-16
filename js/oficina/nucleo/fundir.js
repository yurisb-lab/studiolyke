// Conserto forte (etapa 1.11c1): fundir as partes de um objeto num corpo só, ou
// refazer a malha por voxels quando ela está quebrada demais para isso.
//
// Dois jeitos:
//   1. união (manifold-3d, Apache 2.0): as partes fechadas viram um corpo só, com
//      o detalhe exato. Cada triângulo que sai sabe de que parte e de que triângulo
//      veio (faceID), então a pintura passa sem perder nada.
//   2. voxels (código próprio): o espaço vira uma grade de pontos (0,1 a 0,3 mm). Cada
//      ponto sabe se está dentro (contando quantas vezes a reta vertical que passa por
//      ele entra e sai das partes: dentro de qualquer uma = dentro) e, perto da casca,
//      a distância até ela. A superfície nova passa onde essa distância muda de sinal
//      (tetraedros em marcha: cada cubinho em 6 tetraedros, sem tabela e sem furos).
//      A grade é andada em fatias de altura (só duas fatias na memória), e no fim o
//      meshoptimizer tira os triângulos que não mudam a forma (erro < 1/4 da resolução).
//      A cor e a pintura passam pelo ponto mais perto da malha de antes.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { ArrayCrescente } from '../../base/malha.js';
import { GradeDeTriangulos } from './membrana.js';
import { distanciaPontoTriangulo } from './selecao.js';

export const RESOLUCAO_PADRAO = 0.2; // mm
export const RESOLUCAO_MIN = 0.1;
export const RESOLUCAO_MAX = 0.3;
// pontos da grade processados por segundo num PC comum (medido nos testes; só para a estimativa)
const PONTOS_POR_SEGUNDO = 1.2e6; // medido no cartoon boy (0,3 mm: ~17 s num PC comum)
const CELULAS_POR_SEGUNDO = 6e4; // cubinhos com casca (distância + tetraedros)

/**
 * Une pedaços fechados com o manifold-3d.
 * pedacos: [{ V (posições), T (Uint32Array, índices em V) }]
 * Devolve { V: Float32Array, T: Uint32Array, pedaco: Int32Array, tri: Int32Array }
 * (pedaço e triângulo de origem de cada triângulo que saiu) ou lança um erro com o
 * motivo (parte que não é fechada, por exemplo).
 */
export function unirComManifold(wasm, pedacos) {
  const { Manifold, Mesh } = wasm;
  const lista = [];
  const idDe = new Map(); // originalID -> índice do pedaço
  // um número de origem para cada pedaço (e faceID = o triângulo): assim cada
  // triângulo que sai sabe de onde veio
  const id0 = Manifold.reserveIDs(pedacos.length);
  try {
    pedacos.forEach((p, i) => {
      const nT = p.T.length / 3;
      const faceID = new Uint32Array(nT);
      for (let t = 0; t < nT; t++) faceID[t] = t;
      const mesh = new Mesh({
        numProp: 3, vertProperties: Float32Array.from(p.V), triVerts: Uint32Array.from(p.T), faceID,
        runOriginalID: Uint32Array.of(id0 + i), runIndex: Uint32Array.of(0, p.T.length),
      });
      let m;
      try {
        m = new Manifold(mesh);
      } catch (e) {
        throw new ErroFundir(`a parte ${i + 1} não é fechada (${e && e.message ? e.message : e})`);
      }
      if (m.status() !== 'NoError') {
        m.delete();
        throw new ErroFundir(`a parte ${i + 1} não é fechada (${m.status()})`);
      }
      lista.push(m);
      idDe.set(id0 + i, i);
    });
    const u = lista.length === 1 ? lista[0] : Manifold.union(lista);
    if (u.status() !== 'NoError') throw new ErroFundir(`a união falhou (${u.status()})`);
    const out = u.getMesh();
    if (u !== lista[0]) u.delete();
    const nT = out.triVerts.length / 3;
    const pedaco = new Int32Array(nT).fill(-1);
    const tri = new Int32Array(nT).fill(-1);
    for (let r = 0; r < out.runOriginalID.length; r++) {
      const k = idDe.has(out.runOriginalID[r]) ? idDe.get(out.runOriginalID[r]) : -1;
      for (let t = out.runIndex[r] / 3; t < out.runIndex[r + 1] / 3; t++) pedaco[t] = k;
    }
    for (let t = 0; t < nT; t++) tri[t] = out.faceID ? out.faceID[t] : -1;
    // as posições vêm com propriedades (numProp ≥ 3): só x, y, z
    const np = out.numProp;
    const nV = out.vertProperties.length / np;
    const V = new Float32Array(nV * 3);
    for (let v = 0; v < nV; v++) { V[v * 3] = out.vertProperties[v * np]; V[v * 3 + 1] = out.vertProperties[v * np + 1]; V[v * 3 + 2] = out.vertProperties[v * np + 2]; }
    return { V, T: Uint32Array.from(out.triVerts), pedaco, tri };
  } finally {
    for (const m of lista) m.delete();
  }
}

/** Erro com texto para o Yuri. */
export class ErroFundir extends Error {}

/** Quanto deve levar o "refazer por voxels" (segundos) e quantos pontos de grade. */
export function estimarVoxels(caixa, area, h) {
  const nx = Math.ceil((caixa.max[0] - caixa.min[0]) / h) + 5;
  const ny = Math.ceil((caixa.max[1] - caixa.min[1]) / h) + 5;
  const nz = Math.ceil((caixa.max[2] - caixa.min[2]) / h) + 5;
  const pontos = nx * ny * nz;
  const celulas = (area / (h * h)) * 1.6;
  return { pontos, celulas, segundos: pontos / PONTOS_POR_SEGUNDO + celulas / CELULAS_POR_SEGUNDO };
}

// Freudenthal: os 6 tetraedros do cubinho, todos com a diagonal 0 -> 7 (assim as faces
// vizinhas são divididas pela mesma diagonal e a malha sai sem furos).
// Cantos do cubinho: bit 0 = x, bit 1 = y, bit 2 = z.
const TETRAS = [
  [0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7],
];

/**
 * Refaz a malha por voxels. tris: Uint32Array (índices em V), V: posições.
 * h: resolução (mm). Devolve { V: Float32Array, T: Uint32Array } (fechada, sem
 * cruzamentos; a forma de dentro de cada parte se junta numa só).
 */
export function refazerPorVoxels(V, tris, h, { aoProgresso = null, Meshopt = null } = {}) {
  if (!(h >= RESOLUCAO_MIN - 1e-9 && h <= RESOLUCAO_MAX + 1e-9)) throw new ErroFundir('A resolução vai de 0,1 a 0,3 mm.');
  const nTri = tris.length / 3;
  const pos = (v, e) => V[v * 3 + e];
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i++) {
    const v = tris[i];
    for (let e = 0; e < 3; e++) { const x = V[v * 3 + e]; if (x < mn[e]) mn[e] = x; if (x > mx[e]) mx[e] = x; }
  }
  // a grade começa 2 pontos antes da peça (a borda fica toda do lado de fora)
  // (um deslocamento irracional pequeno evita a reta passar exatamente por uma aresta)
  const o = [mn[0] - 2 * h + h * 0.0137, mn[1] - 2 * h + h * 0.0211, mn[2] - 2 * h + h * 0.0173];
  const nx = Math.ceil((mx[0] - o[0]) / h) + 3, ny = Math.ceil((mx[1] - o[1]) / h) + 3, nz = Math.ceil((mx[2] - o[2]) / h) + 3;
  const nCol = nx * ny;
  if (nCol > 2e7 || nz > 1e5) throw new ErroFundir('A peça é grande demais para esta resolução. Use uma resolução maior (0,3 mm) ou corte antes.');

  // 1. retas verticais: onde cada uma entra e sai das partes (com o sentido)
  const conta = new Uint32Array(nCol + 1);
  const varrerColunas = (f) => {
    for (let t = 0; t < nTri; t++) {
      const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
      const ax = pos(a, 0), ay = pos(a, 1), bx = pos(b, 0), by = pos(b, 1), cx = pos(c, 0), cy = pos(c, 1);
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (det === 0) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - o[0]) / h)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - o[0]) / h));
      const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - o[1]) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - o[1]) / h));
      for (let j = j0; j <= j1; j++) {
        const y = o[1] + j * h;
        for (let i = i0; i <= i1; i++) {
          const x = o[0] + i * h;
          // coordenadas baricêntricas no plano xy
          const l1 = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / det;
          const l2 = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / det;
          const l0 = 1 - l1 - l2;
          if (l0 < 0 || l1 < 0 || l2 < 0) continue;
          // subindo, a face virada para baixo (det < 0) é a entrada na peça
          f(i + j * nx, l0 * pos(a, 2) + l1 * pos(b, 2) + l2 * pos(c, 2), det > 0 ? -1 : 1);
        }
      }
    }
  };
  varrerColunas((col) => { conta[col + 1]++; });
  for (let c = 0; c < nCol; c++) conta[c + 1] += conta[c];
  const zs = new Float64Array(conta[nCol]);
  const sinais = new Int8Array(conta[nCol]);
  const cursor = conta.slice(0, nCol);
  varrerColunas((col, z, s) => { const p = cursor[col]++; zs[p] = z; sinais[p] = s; });
  // ordena cada coluna por altura (poucas entradas: ordenação por inserção)
  for (let c = 0; c < nCol; c++) {
    for (let p = conta[c] + 1; p < conta[c + 1]; p++) {
      const z = zs[p], s = sinais[p];
      let q = p - 1;
      while (q >= conta[c] && zs[q] > z) { zs[q + 1] = zs[q]; sinais[q + 1] = sinais[q]; q--; }
      zs[q + 1] = z; sinais[q + 1] = s;
    }
  }
  if (aoProgresso) aoProgresso(0.1);

  // dentro/fora de uma fatia (k): andando cada coluna de baixo para cima
  const proxNaColuna = new Uint32Array(nCol); // próxima entrada ainda não passada
  const giro = new Int32Array(nCol); // número de voltas até aqui
  for (let c = 0; c < nCol; c++) proxNaColuna[c] = conta[c];
  const fatiaDentro = (k, saida) => {
    const z = o[2] + k * h;
    for (let c = 0; c < nCol; c++) {
      let p = proxNaColuna[c], g = giro[c];
      const fim = conta[c + 1];
      while (p < fim && zs[p] <= z) { g += sinais[p]; p++; }
      proxNaColuna[c] = p; giro[c] = g;
      saida[c] = g > 0 ? 1 : 0;
    }
  };

  // 2. distância até a casca nos pontos perto dela (com sinal: dentro < 0)
  const grade = new GradeDeTriangulos(tris, pos, { celula: Math.max(h * 2, 0.05), maxCelulas: 4e6 });
  const ponto = [0, 0, 0];
  const longe = 1.5 * h;
  const distancia = (i, j, k, dentro) => {
    ponto[0] = o[0] + i * h; ponto[1] = o[1] + j * h; ponto[2] = o[2] + k * h;
    let melhor = longe * longe;
    grade.perto(ponto[0], ponto[1], ponto[2], longe, (t) => {
      const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, c = tris[t * 3 + 2] * 3;
      const d = distanciaPontoTriangulo(ponto, V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2]);
      if (d < melhor) melhor = d;
    });
    const d = Math.max(Math.sqrt(melhor), h * 1e-4);
    return dentro ? -d : d;
  };

  // 3. tetraedros em marcha, fatia por fatia
  const saidaV = new ArrayCrescente(Float32Array, 3 * 65536);
  const saidaT = new ArrayCrescente(Uint32Array, 3 * 131072);
  let dentroA = new Uint8Array(nCol), dentroB = new Uint8Array(nCol);
  let distA = new Float32Array(nCol).fill(NaN), distB = new Float32Array(nCol).fill(NaN);
  // pontos novos nas arestas: chave = (ponto de partida na fatia) * 8 + direção
  let arestasA = new Map(), arestasB = new Map();
  fatiaDentro(0, dentroA);
  const cantoD = new Float64Array(8), cantoX = new Float64Array(8), cantoY = new Float64Array(8), cantoZ = new Float64Array(8);
  const cantoId = new Float64Array(8); // id global do ponto da grade (para a chave da aresta)
  const cantoFatia = new Uint8Array(8);
  const cantoCol = new Uint32Array(8);
  const pontoNaAresta = (p, q) => {
    // aresta de p para q (sempre "para cima" em x, y e z): a chave é pelo ponto de partida
    const dir = (q & 1) - (p & 1) + 2 * (((q >> 1) & 1) - ((p >> 1) & 1)) + 4 * (((q >> 2) & 1) - ((p >> 2) & 1));
    const mapa = cantoFatia[p] ? arestasB : arestasA;
    const chave = cantoCol[p] * 8 + dir;
    let id = mapa.get(chave);
    if (id !== undefined) return id;
    const dp = cantoD[p], dq = cantoD[q];
    const t = dp / (dp - dq);
    id = saidaV.tamanho / 3;
    saidaV.push3(cantoX[p] + (cantoX[q] - cantoX[p]) * t, cantoY[p] + (cantoY[q] - cantoY[p]) * t, cantoZ[p] + (cantoZ[q] - cantoZ[p]) * t);
    mapa.set(chave, id);
    return id;
  };
  const tri = (a, b, c, pin, pout) => {
    // virado para fora: do canto de dentro para o de fora
    const A = a * 3, B = b * 3, C = c * 3, S = saidaV.dados;
    const ux = S[B] - S[A], uy = S[B + 1] - S[A + 1], uz = S[B + 2] - S[A + 2];
    const vx = S[C] - S[A], vy = S[C + 1] - S[A + 1], vz = S[C + 2] - S[A + 2];
    const nx2 = uy * vz - uz * vy, ny2 = uz * vx - ux * vz, nz2 = ux * vy - uy * vx;
    const dx = cantoX[pout] - cantoX[pin], dy = cantoY[pout] - cantoY[pin], dz = cantoZ[pout] - cantoZ[pin];
    if (nx2 * dx + ny2 * dy + nz2 * dz >= 0) saidaT.push3(a, b, c); else saidaT.push3(a, c, b);
  };
  for (let k = 0; k + 1 < nz; k++) {
    fatiaDentro(k + 1, dentroB);
    distB.fill(NaN);
    for (let j = 0; j + 1 < ny; j++) {
      for (let i = 0; i + 1 < nx; i++) {
        // cubinho com dentro e fora misturados?
        let n = 0;
        for (let q = 0; q < 8; q++) {
          const col = (i + (q & 1)) + (j + ((q >> 1) & 1)) * nx;
          n += (q & 4 ? dentroB : dentroA)[col];
        }
        if (n === 0 || n === 8) continue;
        for (let q = 0; q < 8; q++) {
          const ii = i + (q & 1), jj = j + ((q >> 1) & 1), sup = (q >> 2) & 1;
          const col = ii + jj * nx;
          const dist = sup ? distB : distA;
          let d = dist[col];
          if (d !== d) { d = distancia(ii, jj, k + sup, (sup ? dentroB : dentroA)[col] === 1); dist[col] = d; }
          cantoD[q] = d;
          cantoX[q] = o[0] + ii * h; cantoY[q] = o[1] + jj * h; cantoZ[q] = o[2] + (k + sup) * h;
          cantoFatia[q] = sup; cantoCol[q] = col;
        }
        for (const [p0, p1, p2, p3] of TETRAS) {
          const vs = [p0, p1, p2, p3];
          const dentro = vs.filter((q) => cantoD[q] < 0), fora = vs.filter((q) => cantoD[q] >= 0);
          if (dentro.length === 0 || dentro.length === 4) continue;
          if (dentro.length === 1 || dentro.length === 3) {
            const [s] = dentro.length === 1 ? dentro : fora;
            const outros = dentro.length === 1 ? fora : dentro;
            const a = pontoNaAresta(Math.min(s, outros[0]), Math.max(s, outros[0]));
            const b = pontoNaAresta(Math.min(s, outros[1]), Math.max(s, outros[1]));
            const c = pontoNaAresta(Math.min(s, outros[2]), Math.max(s, outros[2]));
            tri(a, b, c, dentro[0], fora[0]);
          } else {
            const [d0, d1] = dentro, [f0, f1] = fora;
            const a = pontoNaAresta(Math.min(d0, f0), Math.max(d0, f0));
            const b = pontoNaAresta(Math.min(d0, f1), Math.max(d0, f1));
            const c = pontoNaAresta(Math.min(d1, f1), Math.max(d1, f1));
            const d = pontoNaAresta(Math.min(d1, f0), Math.max(d1, f0));
            tri(a, b, c, d0, f0);
            tri(a, c, d, d0, f0);
          }
        }
      }
    }
    // a fatia de cima vira a de baixo
    [dentroA, dentroB] = [dentroB, dentroA];
    [distA, distB] = [distB, distA];
    arestasA = arestasB;
    arestasB = new Map();
    if (aoProgresso && (k & 15) === 0) aoProgresso(0.1 + 0.75 * (k / nz));
  }
  let Vn = saidaV.final();
  let Tn = saidaT.final();
  Tn = semDegenerados(Vn, Tn);
  if (aoProgresso) aoProgresso(0.88);
  // 4. menos triângulos sem mudar a forma (erro de no máximo 1/4 da resolução)
  if (Meshopt && Tn.length) {
    const [res] = Meshopt.simplify(Tn, Vn, 3, 0, h * 0.25, ['ErrorAbsolute']);
    if (res.length >= 12) Tn = semDegenerados(Vn, res);
    ({ V: Vn, T: Tn } = compactarVertices(Vn, Tn));
  }
  if (aoProgresso) aoProgresso(0.95);
  return { V: Vn, T: Tn, grade: { nx, ny, nz } };
}

/** Tira triângulos com dois cantos no mesmo ponto (sobram quando a casca passa num ponto da grade). */
function semDegenerados(V, T) {
  const out = new ArrayCrescente(Uint32Array, T.length);
  for (let i = 0; i < T.length; i += 3) {
    const a = T[i], b = T[i + 1], c = T[i + 2];
    if (a === b || b === c || a === c) continue;
    out.push3(a, b, c);
  }
  return out.final();
}

/** Só os pontos usados, na ordem em que aparecem. */
export function compactarVertices(V, T) {
  const novo = new Int32Array(V.length / 3).fill(-1);
  let n = 0;
  const Tn = new Uint32Array(T.length);
  for (let i = 0; i < T.length; i++) {
    const v = T[i];
    if (novo[v] < 0) novo[v] = n++;
    Tn[i] = novo[v];
  }
  const Vn = new Float32Array(n * 3);
  for (let v = 0; v < novo.length; v++) {
    const d = novo[v];
    if (d < 0) continue;
    Vn[d * 3] = V[v * 3]; Vn[d * 3 + 1] = V[v * 3 + 1]; Vn[d * 3 + 2] = V[v * 3 + 2];
  }
  return { V: Vn, T: Tn };
}

/**
 * Para achar, para cada ponto, o triângulo mais perto da malha de antes.
 * tris: Uint32Array (índices em V). mais(x, y, z) -> índice do triângulo (em tris/3).
 */
export class MaisPerto {
  constructor(V, tris, tamanho = 0.5) {
    this.V = V;
    this.tris = tris;
    this.grade = new GradeDeTriangulos(tris, (v, e) => V[v * 3 + e], { celula: Math.max(0.05, tamanho), maxCelulas: 4e6 });
    this.p = [0, 0, 0];
    this.r0 = Math.max(0.05, tamanho);
  }

  /** Índice do triângulo mais perto do ponto (ou -1). */
  mais(x, y, z) {
    const { V, tris, p } = this;
    p[0] = x; p[1] = y; p[2] = z;
    for (let r = this.r0, volta = 0; volta < 8; r *= 2.5, volta++) {
      let melhor = r * r, achou = -1;
      this.grade.perto(x, y, z, r, (t) => {
        const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, c = tris[t * 3 + 2] * 3;
        const d = distanciaPontoTriangulo(p, V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2]);
        if (d <= melhor) { melhor = d; achou = t; }
      });
      if (achou >= 0) return achou;
    }
    return -1;
  }
}

/**
 * Estimativa do "refazer por voxels" da malha inteira (objeto por objeto):
 * { segundos, pontos } num PC comum (o app corrige pela velocidade do aparelho).
 */
export function estimarFundir(malha, h) {
  const P = malha.posicoes, I = malha.indices;
  let segundos = 0, pontos = 0;
  for (const o of malha.objetos) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    let area = 0;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      for (const v of [a, b, c]) for (let e = 0; e < 3; e++) { const x = P[v + e]; if (x < min[e]) min[e] = x; if (x > max[e]) max[e] = x; }
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    }
    if (!o.numTriangulos) continue;
    const e = estimarVoxels({ min, max }, area, h);
    segundos += e.segundos;
    pontos += e.pontos;
  }
  return { segundos, pontos };
}
