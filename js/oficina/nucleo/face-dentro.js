// Face de encaixe por dentro (etapa 1.11c4).
//
// Quando a linha da cor não fecha com uma tampa reta nem com uma "bolha" sem atravessar
// a peça (o braço encostado no tronco, a mão no bolso, o tênis embaixo da calça), a face
// do corte é calculada por dentro da peça:
//
//   1. O espaço em volta da parte vira uma grade de pontos (0,3 a 0,8 mm, pelo tamanho).
//      Cada ponto sabe se está dentro (voltas da reta vertical, como no 1.11c1).
//   2. Perto da pele (até a "casca", 1,2 mm), cada ponto recebe o valor do ponto da pele
//      mais perto: 1 do lado da cor recortada, 0 do outro, e um degradê de "largura" mm
//      em volta da linha da cor. Assim a face sai da linha da cor e entra reta para
//      dentro da pele nos primeiros 1,2 mm: nunca fica uma beirada fina.
//   3. Mais para dentro, o valor é alisado como calor espalhando (média dos vizinhos,
//      sobre-relaxação), a partir do lado mais perto: a face fica lisa e nunca sai da
//      peça, então não atravessa outra parte.
//   4. A superfície do valor 0,5 (tetraedros em marcha, como no 1.11c1) é o "cortador":
//      uma forma fechada que pega a região da cor. O corte de verdade é a conta de
//      sólidos (manifold-3d) da peça com ele, então as duas peças têm a mesma face.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { ArrayCrescente } from '../../base/malha.js';

export const CASCA_PADRAO = 1.2; // mm: parede mínima na borda da face
const LARGURA = 0.6; // mm: meia largura do degradê em volta da linha da cor
const CELULAS_MAX = 3e6;

const TETRAS = [
  [0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7],
];

/** Resolução da grade pelo tamanho da caixa (mm). */
export function resolucaoDaGrade(caixa, casca = CASCA_PADRAO) {
  const pad = 2 * (casca + 2);
  const vol = (caixa[3] - caixa[0] + pad) * (caixa[4] - caixa[1] + pad) * (caixa[5] - caixa[2] + pad);
  return Math.min(0.8, Math.max(0.3, Math.cbrt(vol / CELULAS_MAX)));
}

/**
 * Ponto mais perto do triângulo: devolve a distância² e escreve os pesos (a, b, c) em bc.
 * (Ericson, "Real-Time Collision Detection", 5.1.5)
 */
function maisPerto(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, bc) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let u, v, w;
  if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; } else {
    const bpx = px - bx, bpy = py - by, bpz = pz - bz;
    const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
    const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; } else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const s = d1 / (d1 - d3); u = 1 - s; v = s; w = 0;
    } else if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const s = d2 / (d2 - d6); u = 1 - s; v = 0; w = s;
    } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const s = (d4 - d3) / ((d4 - d3) + (d5 - d6)); u = 0; v = 1 - s; w = s;
    } else {
      const den = 1 / (va + vb + vc);
      v = vb * den; w = vc * den; u = 1 - v - w;
    }
  }
  bc[0] = u; bc[1] = v; bc[2] = w;
  const qx = u * ax + v * bx + w * cx - px, qy = u * ay + v * by + w * cy - py, qz = u * az + v * bz + w * cz - pz;
  return qx * qx + qy * qy + qz * qz;
}

/** Distância² do ponto ao segmento. */
function dist2Segmento(px, py, pz, ax, ay, az, bx, by, bz) {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const l = ux * ux + uy * uy + uz * uz;
  let s = l > 0 ? ((px - ax) * ux + (py - ay) * uy + (pz - az) * uz) / l : 0;
  s = s < 0 ? 0 : s > 1 ? 1 : s;
  const dx = ax + s * ux - px, dy = ay + s * uy - py, dz = az + s * uz - pz;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Valor de cada vértice: 1 longe da linha do lado selecionado, 0 do outro, degradê de
 * ±LARGURA em volta da linha (distância até a linha mais perto). Devolve Float32Array
 * indexado pelo vértice local.
 */
function valoresDosVertices(nV, P, T, n, sel, viz) {
  const lado = new Int8Array(nV); // +1 selecionado, -1 não
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) lado[T[t * 3 + k]] = sel[t] ? 1 : -1;
  // segmentos da linha da cor (lado entre um triângulo selecionado e um não)
  const seg = [];
  for (let t = 0; t < n; t++) {
    if (!sel[t]) continue;
    for (let k = 0; k < 3; k++) {
      const u = viz[t * 3 + k];
      if (u >= 0 && !sel[u]) seg.push(T[t * 3 + k], T[t * 3 + (k + 1) % 3]);
    }
  }
  const noLado = new Uint8Array(nV);
  for (const v of seg) noLado[v] = 1;
  // grade dos segmentos (célula = LARGURA)
  const cel = LARGURA;
  const grade = new Map();
  const ch = (i, j, k) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791);
  for (let s = 0; s < seg.length; s += 2) {
    const a = seg[s], b = seg[s + 1];
    const i0 = Math.floor(Math.min(P[a * 3], P[b * 3]) / cel), i1 = Math.floor(Math.max(P[a * 3], P[b * 3]) / cel);
    const j0 = Math.floor(Math.min(P[a * 3 + 1], P[b * 3 + 1]) / cel), j1 = Math.floor(Math.max(P[a * 3 + 1], P[b * 3 + 1]) / cel);
    const k0 = Math.floor(Math.min(P[a * 3 + 2], P[b * 3 + 2]) / cel), k1 = Math.floor(Math.max(P[a * 3 + 2], P[b * 3 + 2]) / cel);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
      const c = ch(i, j, k);
      let l = grade.get(c);
      if (!l) { l = []; grade.set(c, l); }
      l.push(s);
    }
  }
  const val = new Float32Array(nV);
  for (let v = 0; v < nV; v++) {
    if (noLado[v]) { val[v] = 0.5; continue; }
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    const i = Math.floor(x / cel), j = Math.floor(y / cel), k = Math.floor(z / cel);
    let melhor = LARGURA * LARGURA;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) {
      const l = grade.get(ch(i + di, j + dj, k + dk));
      if (!l) continue;
      for (const s of l) {
        const a = seg[s] * 3, b = seg[s + 1] * 3;
        const d = dist2Segmento(x, y, z, P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2]);
        if (d < melhor) melhor = d;
      }
    }
    const d = Math.sqrt(melhor) / LARGURA; // 0 a 1
    val[v] = lado[v] > 0 ? 0.5 + 0.5 * d : 0.5 - 0.5 * d;
  }
  return val;
}

/**
 * Cortador por dentro da peça fechada (P: posições locais, T: triângulos locais, n
 * triângulos, sel: 1 = selecionado, viz: vizinhos por lado).
 * Devolve { V: Float32Array, T: Uint32Array (fechada, virada para fora), h }.
 */
export function cortadorPorDentro(P, T, n, sel, viz, { casca = CASCA_PADRAO, h = 0, iteracoes = 160, alisar = 20 } = {}) {
  const nV = P.length / 3;
  const caixa = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n * 3; i++) {
    const v = T[i];
    for (let e = 0; e < 3; e++) { const x = P[v * 3 + e]; if (x < caixa[e]) caixa[e] = x; if (x > caixa[e + 3]) caixa[e + 3] = x; }
  }
  if (!(h > 0)) h = resolucaoDaGrade(caixa, casca);
  const pad = casca + 6 * h;
  const o = [caixa[0] - pad + h * 0.0137, caixa[1] - pad + h * 0.0211, caixa[2] - pad + h * 0.0173];
  const nx = Math.ceil((caixa[3] + pad - o[0]) / h) + 1;
  const ny = Math.ceil((caixa[4] + pad - o[1]) / h) + 1;
  const nz = Math.ceil((caixa[5] + pad - o[2]) / h) + 1;
  const nCol = nx * ny, N = nCol * nz;
  if (N > 4 * CELULAS_MAX) throw new Error('peça grande demais para a face por dentro');
  const id = (i, j, k) => i + nx * (j + ny * k);

  // 1. dentro/fora: voltas da reta vertical em cada coluna
  const dentro = new Uint8Array(N);
  {
    const listas = new Array(nCol);
    for (let t = 0; t < n; t++) {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
      const ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1];
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (det === 0) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - o[0]) / h)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - o[0]) / h));
      const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - o[1]) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - o[1]) / h));
      for (let j = j0; j <= j1; j++) {
        const y = o[1] + j * h;
        for (let i = i0; i <= i1; i++) {
          const x = o[0] + i * h;
          const l1 = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / det;
          const l2 = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / det;
          const l0 = 1 - l1 - l2;
          if (l0 < 0 || l1 < 0 || l2 < 0) continue;
          const col = i + j * nx;
          (listas[col] || (listas[col] = [])).push(l0 * P[a + 2] + l1 * P[b + 2] + l2 * P[c + 2], det > 0 ? -1 : 1);
        }
      }
    }
    for (let col = 0; col < nCol; col++) {
      const l = listas[col];
      if (!l) continue;
      const ordem = [];
      for (let q = 0; q < l.length; q += 2) ordem.push(q);
      ordem.sort((p, q) => l[p] - l[q]);
      let g = 0, q = 0;
      for (let k = 0; k < nz; k++) {
        const z = o[2] + k * h;
        while (q < ordem.length && l[ordem[q]] <= z) { g += l[ordem[q] + 1]; q++; }
        if (g > 0) dentro[col + nCol * k] = 1;
      }
    }
  }

  // 2. casca: valor da pele perto (até "casca" de distância). Cada triângulo perto
  // contribui com o valor do seu ponto mais perto, com peso que cai rápido com a
  // distância: longe das dobras manda o ponto mais perto; numa dobra (duas peles a menos
  // de 1,2 mm, como a axila) os dois lados se misturam e a face não fica em escadinha.
  const val = valoresDosVertices(nV, P, T, n, sel, viz);
  const dist = new Float32Array(N).fill(Infinity);
  const soma = new Float32Array(N), peso = new Float32Array(N);
  const alcance = casca + h;
  const s2 = 1 / (2 * (0.6 * h) * (0.6 * h));
  const bc = [0, 0, 0];
  for (let t = 0; t < n; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2];
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2];
    const cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
    const area = 0.5 * Math.hypot((by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az), (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) + 1e-9;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - alcance - o[0]) / h)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) + alcance - o[0]) / h));
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - alcance - o[1]) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) + alcance - o[1]) / h));
    const k0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - alcance - o[2]) / h)), k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) + alcance - o[2]) / h));
    const va = val[a], vb = val[b], vc = val[c];
    for (let k = k0; k <= k1; k++) {
      const z = o[2] + k * h;
      for (let j = j0; j <= j1; j++) {
        const y = o[1] + j * h;
        for (let i = i0; i <= i1; i++) {
          const x = o[0] + i * h;
          const g = id(i, j, k);
          const d2 = maisPerto(x, y, z, ax, ay, az, bx, by, bz, cx, cy, cz, bc);
          if (d2 > alcance * alcance) continue;
          if (d2 < dist[g]) dist[g] = d2;
          // peso relativo a 0 (o mais perto ainda não é conhecido): a escala some na divisão
          const wgt = area * Math.exp(-d2 * s2) + 1e-30;
          soma[g] += wgt * (bc[0] * va + bc[1] * vb + bc[2] * vc);
          peso[g] += wgt;
        }
      }
    }
  }
  const f = new Float32Array(N);
  const c2 = casca * casca;
  // fixos: a casca (dentro e fora); livres: o miolo e o resto de fora (só para o
  // cortador ficar fechado longe da pele); a última camada da grade é 0
  const fixo = new Uint8Array(N);
  let nLivres = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const g = id(i, j, k);
    if (dist[g] <= c2) { fixo[g] = 1; f[g] = peso[g] > 0 ? soma[g] / peso[g] : 0; }
    else if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) { fixo[g] = 2; f[g] = 0; } else if (dentro[g]) nLivres++;
  }
  // de fora: o valor do fixo mais perto (busca em largura), sem alisar
  {
    let fila = [];
    const visto = new Uint8Array(N);
    for (let g = 0; g < N; g++) if (fixo[g] === 1 && !dentro[g]) { visto[g] = 1; fila.push(g); }
    const passos = [1, -1, nx, -nx, nCol, -nCol];
    while (fila.length) {
      const prox = [];
      for (const g of fila) for (const p of passos) {
        const u = g + p;
        if (u < 0 || u >= N || visto[u] || fixo[u] || dentro[u]) continue;
        visto[u] = 1; f[u] = f[g]; prox.push(u);
      }
      fila = prox;
    }
  }
  // 3. miolo: começa pelo valor do fixo de dentro mais perto (busca em largura) e é
  // alisado (média dos 6 vizinhos de dentro, sobre-relaxação)
  if (nLivres) {
    const livres = new Int32Array(nLivres);
    const visto = new Uint8Array(N);
    let fila = [];
    for (let g = 0, q = 0; g < N; g++) {
      if (!fixo[g] && dentro[g]) { livres[q++] = g; continue; }
      if (fixo[g] === 1 && dentro[g]) { visto[g] = 1; fila.push(g); }
    }
    const passos = [1, -1, nx, -nx, nCol, -nCol];
    while (fila.length) {
      const prox = [];
      for (const g of fila) {
        for (const p of passos) {
          const u = g + p;
          if (u < 0 || u >= N || visto[u] || !dentro[u]) continue;
          visto[u] = 1;
          f[u] = f[g];
          prox.push(u);
        }
      }
      fila = prox;
    }
    const w = 1.85;
    for (let it = 0; it < iteracoes; it++) {
      for (let q = 0; q < nLivres; q++) {
        const g = livres[q];
        let s = 0, c = 0;
        for (let p = 0; p < 6; p++) {
          const u = g + passos[p];
          if (dentro[u] || fixo[u]) { s += f[u]; c++; }
        }
        if (c) f[g] += w * (s / c - f[g]);
      }
    }
  }

  // 4. superfície do valor 0,5 (tetraedros em marcha); a borda da grade é 0 (fechada)
  const saidaV = new ArrayCrescente(Float32Array, 3 * 65536);
  const saidaT = new ArrayCrescente(Uint32Array, 3 * 131072);
  const arestas = new Map();
  const cD = new Float64Array(8), cX = new Float64Array(8), cY = new Float64Array(8), cZ = new Float64Array(8);
  const cG = new Float64Array(8);
  const ponto = (p, q) => {
    const gp = cG[p], gq = cG[q];
    const chave = gp < gq ? gp * N + gq : gq * N + gp;
    let r = arestas.get(chave);
    if (r !== undefined) return r;
    const t = cD[p] / (cD[p] - cD[q]);
    r = saidaV.tamanho / 3;
    saidaV.push3(cX[p] + (cX[q] - cX[p]) * t, cY[p] + (cY[q] - cY[p]) * t, cZ[p] + (cZ[q] - cZ[p]) * t);
    arestas.set(chave, r);
    return r;
  };
  const tri = (a, b, c, pin, pout) => {
    const A = a * 3, B = b * 3, C = c * 3, S = saidaV.dados;
    const ux = S[B] - S[A], uy = S[B + 1] - S[A + 1], uz = S[B + 2] - S[A + 2];
    const vx = S[C] - S[A], vy = S[C + 1] - S[A + 1], vz = S[C + 2] - S[A + 2];
    const mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx;
    const dx = cX[pout] - cX[pin], dy = cY[pout] - cY[pin], dz = cZ[pout] - cZ[pin];
    if (mx * dx + my * dy + mz * dz >= 0) saidaT.push3(a, b, c); else saidaT.push3(a, c, b);
  };
  // > 0: dentro do cortador; perto de 0,5 empurra um pouco (sem pontos colados no canto da grade)
  const valor = (g) => { const d = f[g] - 0.5; return d > -1e-3 && d < 1e-3 ? (d >= 0 ? 1e-3 : -1e-3) : d; };
  for (let k = 0; k + 1 < nz; k++) {
    for (let j = 0; j + 1 < ny; j++) {
      for (let i = 0; i + 1 < nx; i++) {
        let mais = 0;
        for (let q = 0; q < 8; q++) {
          const g = id(i + (q & 1), j + ((q >> 1) & 1), k + ((q >> 2) & 1));
          cG[q] = g;
          cD[q] = valor(g);
          if (cD[q] > 0) mais++;
        }
        if (mais === 0 || mais === 8) continue;
        for (let q = 0; q < 8; q++) {
          cX[q] = o[0] + (i + (q & 1)) * h; cY[q] = o[1] + (j + ((q >> 1) & 1)) * h; cZ[q] = o[2] + (k + ((q >> 2) & 1)) * h;
        }
        for (const vs of TETRAS) {
          const den = vs.filter((q) => cD[q] > 0), fora = vs.filter((q) => cD[q] <= 0);
          if (den.length === 0 || den.length === 4) continue;
          if (den.length === 1 || den.length === 3) {
            const s = den.length === 1 ? den[0] : fora[0];
            const outros = den.length === 1 ? fora : den;
            tri(ponto(s, outros[0]), ponto(s, outros[1]), ponto(s, outros[2]), den[0], fora[0]);
          } else {
            const [d0, d1] = den, [f0, f1] = fora;
            const a = ponto(d0, f0), b = ponto(d0, f1), c = ponto(d1, f1), d = ponto(d1, f0);
            tri(a, b, c, d0, f0);
            tri(a, c, d, d0, f0);
          }
        }
      }
    }
  }
  let Vn = saidaV.final(), Tn = saidaT.final();
  Tn = semDegenerados(Tn);
  // (sem simplificar: o meshoptimizer deixava a face amassada em triângulos grandes)
  alisarCortador(Vn, Tn, alisar);
  return { V: Vn, T: Tn, h, grade: [nx, ny, nz] };
}

/**
 * Alisa o cortador sem murchar (passos de Taubin, λ 0,5 / μ −0,53): tira a escadinha da
 * grade nas dobras da pele. Os vértices andam pouco (menos de uma célula).
 */
function alisarCortador(V, T, passos) {
  if (!passos) return;
  const nV = V.length / 3;
  const ini = new Uint32Array(nV + 1);
  for (let i = 0; i < T.length; i++) ini[T[i] + 1] += 2;
  for (let v = 0; v < nV; v++) ini[v + 1] += ini[v];
  const pos = ini.slice(0, nV);
  const viz = new Uint32Array(ini[nV]);
  for (let i = 0; i < T.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = T[i + k];
      viz[pos[a]++] = T[i + (k + 1) % 3];
      viz[pos[a]++] = T[i + (k + 2) % 3];
    }
  }
  const D = new Float32Array(V.length);
  const passo = (fator) => {
    for (let v = 0; v < nV; v++) {
      let sx = 0, sy = 0, sz = 0;
      const n = ini[v + 1] - ini[v];
      if (!n) { D[v * 3] = D[v * 3 + 1] = D[v * 3 + 2] = 0; continue; }
      for (let q = ini[v]; q < ini[v + 1]; q++) { const u = viz[q] * 3; sx += V[u]; sy += V[u + 1]; sz += V[u + 2]; }
      D[v * 3] = (sx / n - V[v * 3]) * fator; D[v * 3 + 1] = (sy / n - V[v * 3 + 1]) * fator; D[v * 3 + 2] = (sz / n - V[v * 3 + 2]) * fator;
    }
    for (let i = 0; i < V.length; i++) V[i] += D[i];
  };
  for (let it = 0; it < passos; it++) { passo(0.5); passo(-0.53); }
}

function semDegenerados(T) {
  const out = new ArrayCrescente(Uint32Array, T.length);
  for (let i = 0; i < T.length; i += 3) {
    const a = T[i], b = T[i + 1], c = T[i + 2];
    if (a === b || b === c || a === c) continue;
    out.push3(a, b, c);
  }
  return out.final();
}
