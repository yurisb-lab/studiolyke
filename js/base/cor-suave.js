// Cor suave: a cor de modelos coloridos (GLB/glTF, OBJ, PLY, 3MF de outros programas) que não é pintura do Bambu.
//
// Fica em malha.corSuave = Uint8Array com 9 bytes por triângulo: a cor (sRGB, 0–255)
// de cada canto do triângulo, na ordem dos vértices (r0 g0 b0 r1 g1 b1 r2 g2 b2).
// Por canto (e não por vértice) para guardar emendas de textura e bordas duras de cor
// sem duplicar vértices: 1 milhão de triângulos = 9 MB.
//
// Este arquivo tem as contas de cor (sRGB ↔ linear ↔ Lab) e o que é preciso para a
// cor acompanhar a malha quando uma operação cria triângulos novos.

import { ArrayCrescente } from './malha.js';
import { faixasDasPartes } from './projeto.js';

/** sRGB (byte) -> linear (0..1). */
export const LINEAR = (() => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    t[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  return t;
})();

/** linear (0..1) -> sRGB (byte). */
export function paraSrgb(l) {
  if (!(l > 0)) return 0;
  if (l >= 1) return 255;
  const c = l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055;
  return Math.round(c * 255);
}

/** "#RRGGBB" de três bytes. */
export function hexDe(r, g, b) {
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1).toUpperCase()}`;
}

/** Três bytes de "#RRGGBB". */
export function bytesDeHex(hex) {
  const n = parseInt(String(hex || '#DFE3E8').slice(1, 7), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// ---------------------------------------------------------------------------
// Lab (CIE 1976, luz D65): a distância entre duas cores em Lab acompanha a
// diferença que o olho enxerga (ΔE ≈ 1 mal se nota; ΔE ≈ 50 é outra cor).

const XN = 0.95047, YN = 1, ZN = 1.08883;
const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

/** Lab de uma cor sRGB (bytes), em out[o..o+2]. */
export function labDe(r, g, b, out = [0, 0, 0], o = 0) {
  const R = LINEAR[r], G = LINEAR[g], B = LINEAR[b];
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / XN;
  const y = (0.2126 * R + 0.7152 * G + 0.0722 * B) / YN;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / ZN;
  const fx = f(x), fy = f(y), fz = f(z);
  out[o] = 116 * fy - 16;
  out[o + 1] = 500 * (fx - fy);
  out[o + 2] = 200 * (fy - fz);
  return out;
}

/** Tabela de Lab para as cores de cada canto (Float32Array, 9 por triângulo). */
export function labDosCantos(corSuave) {
  const n = corSuave.length / 3;
  const lab = new Float32Array(n * 3);
  // cache por cor: modelos com textura repetem muito as mesmas cores
  const cache = new Map();
  const tmp = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const r = corSuave[i * 3], g = corSuave[i * 3 + 1], b = corSuave[i * 3 + 2];
    const k = (r << 16) | (g << 8) | b;
    let v = cache.get(k);
    if (v === undefined) {
      labDe(r, g, b, tmp);
      v = [tmp[0], tmp[1], tmp[2]];
      if (cache.size < 200000) cache.set(k, v);
    }
    lab[i * 3] = v[0]; lab[i * 3 + 1] = v[1]; lab[i * 3 + 2] = v[2];
  }
  return lab;
}

// ---------------------------------------------------------------------------
// Cor num ponto de um triângulo (para a cor acompanhar as operações)

/**
 * Cor (sRGB, em out[0..2]) no ponto (x, y, z) do triângulo t da malha de antes,
 * pelas coordenadas baricêntricas do ponto projetado no triângulo (limitadas à
 * área dele). P e idx são os da malha de antes.
 */
export function corNoPontoDoTriangulo(cor, P, idx, t, x, y, z, out) {
  const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
  const ax = P[a], ay = P[a + 1], az = P[a + 2];
  const v0x = P[b] - ax, v0y = P[b + 1] - ay, v0z = P[b + 2] - az;
  const v1x = P[c] - ax, v1y = P[c + 1] - ay, v1z = P[c + 2] - az;
  const v2x = x - ax, v2y = y - ay, v2z = z - az;
  const d00 = v0x * v0x + v0y * v0y + v0z * v0z;
  const d01 = v0x * v1x + v0y * v1y + v0z * v1z;
  const d11 = v1x * v1x + v1y * v1y + v1z * v1z;
  const d20 = v2x * v0x + v2y * v0y + v2z * v0z;
  const d21 = v2x * v1x + v2y * v1y + v2z * v1z;
  const den = d00 * d11 - d01 * d01;
  let wb = 0, wc = 0;
  if (den > 1e-30) {
    wb = (d11 * d20 - d01 * d21) / den;
    wc = (d00 * d21 - d01 * d20) / den;
  }
  if (wb < 0) wb = 0;
  if (wc < 0) wc = 0;
  if (wb + wc > 1) { const s = wb + wc; wb /= s; wc /= s; }
  const wa = 1 - wb - wc;
  const o = t * 9;
  out[0] = Math.round(wa * cor[o] + wb * cor[o + 3] + wc * cor[o + 6]);
  out[1] = Math.round(wa * cor[o + 1] + wb * cor[o + 4] + wc * cor[o + 7]);
  out[2] = Math.round(wa * cor[o + 2] + wb * cor[o + 5] + wc * cor[o + 8]);
  return out;
}

/**
 * Acompanha a cor suave enquanto uma operação monta a malha nova.
 *   const lev = new LevarCores(malhaAntes)   (null se a malha não tem cor suave)
 *   lev.copiar(t)                       triângulo t igual ao de antes
 *   lev.de(t, xa,ya,za, xb,yb,zb, xc,yc,zc)  triângulo novo em cima do triângulo t de antes
 *                                       (posições ANTES de girar ou mover a peça)
 *   lev.semOrigem(a, b, c)              triângulo novo fora da superfície (tampa, fundo):
 *                                       a cor vem dos vértices vizinhos (índices finais)
 *   lev.final(indicesFinais, mapa)      Uint8Array para malha.corSuave
 * Os triângulos são registrados na MESMA ordem em que a malha nova é montada.
 */
export class LevarCores {
  constructor(malha) {
    this.cor = malha.corSuave;
    this.P = malha.posicoes;
    this.idx = malha.indices;
    this.saida = new ArrayCrescente(Uint8Array, this.cor.length + 9 * 4096);
    this.pendentes = new ArrayCrescente(Uint32Array, 1024); // triângulos sem origem
    this.tmp = [0, 0, 0];
  }

  copiar(t) {
    const c = this.cor, o = t * 9, s = this.saida;
    s.garantir(s.tamanho + 9);
    for (let i = 0; i < 9; i++) s.dados[s.tamanho + i] = c[o + i];
    s.tamanho += 9;
  }

  de(t, xa, ya, za, xb, yb, zb, xc, yc, zc) {
    const s = this.saida, q = this.tmp;
    corNoPontoDoTriangulo(this.cor, this.P, this.idx, t, xa, ya, za, q);
    s.push3(q[0], q[1], q[2]);
    corNoPontoDoTriangulo(this.cor, this.P, this.idx, t, xb, yb, zb, q);
    s.push3(q[0], q[1], q[2]);
    corNoPontoDoTriangulo(this.cor, this.P, this.idx, t, xc, yc, zc, q);
    s.push3(q[0], q[1], q[2]);
  }

  semOrigem() {
    this.pendentes.push1(this.saida.tamanho / 9);
    const s = this.saida;
    s.push3(0, 0, 0); s.push3(0, 0, 0); s.push3(0, 0, 0);
  }

  /** indices: os índices FINAIS da malha nova (para achar a cor dos vértices vizinhos). */
  final(indices, nVertices) {
    const cor = this.saida.final();
    const nTri = cor.length / 9;
    if (this.pendentes.tamanho) {
      const pend = this.pendentes.final();
      const ehPendente = new Uint8Array(nTri);
      for (let i = 0; i < pend.length; i++) ehPendente[pend[i]] = 1;
      // cor média de cada vértice nos triângulos com origem
      const soma = new Float32Array(nVertices * 3);
      const conta = new Uint32Array(nVertices);
      for (let t = 0; t < nTri; t++) {
        if (ehPendente[t]) continue;
        for (let k = 0; k < 3; k++) {
          const v = indices[t * 3 + k];
          soma[v * 3] += cor[t * 9 + k * 3]; soma[v * 3 + 1] += cor[t * 9 + k * 3 + 1]; soma[v * 3 + 2] += cor[t * 9 + k * 3 + 2];
          conta[v]++;
        }
      }
      // espalha para dentro das tampas (vértices só de tampa ficam com a média dos vizinhos)
      for (let volta = 0; volta < 6; volta++) {
        let faltou = 0;
        for (let i = 0; i < pend.length; i++) {
          const t = pend[i];
          let r = 0, g = 0, b = 0, n = 0;
          for (let k = 0; k < 3; k++) {
            const v = indices[t * 3 + k];
            if (conta[v]) { r += soma[v * 3] / conta[v]; g += soma[v * 3 + 1] / conta[v]; b += soma[v * 3 + 2] / conta[v]; n++; }
          }
          if (!n) { faltou++; continue; }
          for (let k = 0; k < 3; k++) {
            const v = indices[t * 3 + k];
            if (!conta[v]) { soma[v * 3] = r / n; soma[v * 3 + 1] = g / n; soma[v * 3 + 2] = b / n; conta[v] = 1; }
          }
        }
        if (!faltou) break;
      }
      for (let i = 0; i < pend.length; i++) {
        const t = pend[i];
        for (let k = 0; k < 3; k++) {
          const v = indices[t * 3 + k];
          const n = conta[v] || 1;
          const o = t * 9 + k * 3;
          cor[o] = conta[v] ? Math.round(soma[v * 3] / n) : 223;
          cor[o + 1] = conta[v] ? Math.round(soma[v * 3 + 1] / n) : 227;
          cor[o + 2] = conta[v] ? Math.round(soma[v * 3 + 2] / n) : 232;
        }
      }
    }
    return cor;
  }
}

/** Cor média (sRGB) de uma lista de triângulos, pesada pela área. */
export function corMedia(malha, triangulos) {
  const cor = malha.corSuave, P = malha.posicoes, idx = malha.indices;
  let r = 0, g = 0, b = 0, peso = 0;
  for (const t of triangulos) {
    const a = idx[t * 3] * 3, bb = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = P[bb] - P[a], uy = P[bb + 1] - P[a + 1], uz = P[bb + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    for (let k = 0; k < 3; k++) {
      const o = t * 9 + k * 3;
      r += LINEAR[cor[o]] * area; g += LINEAR[cor[o + 1]] * area; b += LINEAR[cor[o + 2]] * area;
    }
    peso += area * 3;
  }
  if (!(peso > 0)) return [223, 227, 232];
  return [paraSrgb(r / peso), paraSrgb(g / peso), paraSrgb(b / peso)];
}

// ---------------------------------------------------------------------------
// tela

/**
 * Cor de cada vértice da malha completa (média dos cantos que tocam nele), em bytes sRGB.
 * A tela usa cor por vértice: numa emenda de cor dura, a passagem fica num triângulo só.
 */
export function coresPorVertice(malha) {
  const cor = malha.corSuave, idx = malha.indices;
  const nV = malha.posicoes.length / 3;
  const soma = new Float32Array(nV * 3);
  const conta = new Uint16Array(nV);
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    soma[v * 3] += cor[i * 3]; soma[v * 3 + 1] += cor[i * 3 + 1]; soma[v * 3 + 2] += cor[i * 3 + 2];
    if (conta[v] < 65535) conta[v]++;
  }
  const saida = new Uint8Array(nV * 3);
  for (let v = 0; v < nV; v++) {
    const n = conta[v];
    if (!n) { saida[v * 3] = 223; saida[v * 3 + 1] = 227; saida[v * 3 + 2] = 232; continue; }
    saida[v * 3] = Math.round(soma[v * 3] / n);
    saida[v * 3 + 1] = Math.round(soma[v * 3 + 1] / n);
    saida[v * 3 + 2] = Math.round(soma[v * 3 + 2] / n);
  }
  return saida;
}

/**
 * Põe a cor suave na malha da tela (tela.cores: 3 bytes por vértice da tela).
 * tela = null (a tela usaria a própria malha): cria uma tela que usa as posições e os
 * índices da própria malha (sem cópia), só com as cores.
 */
export function comCoresSuaves(malha, tela) {
  const porVertice = coresPorVertice(malha);
  if (!tela) {
    return {
      posicoes: null,
      indices: malha.indices,
      indicesDaMalha: true, // (o medidor de memória não conta duas vezes)
      faixas: faixasDasPartes(malha),
      cores: porVertice,
    };
  }
  if (!tela.posicoes) {
    tela.cores = porVertice;
    return tela;
  }
  const origem = tela.origem;
  const n = tela.posicoes.length / 3;
  const cores = new Uint8Array(n * 3);
  for (let v = 0; v < n; v++) {
    const o = origem[v] * 3;
    cores[v * 3] = porVertice[o]; cores[v * 3 + 1] = porVertice[o + 1]; cores[v * 3 + 2] = porVertice[o + 2];
  }
  tela.cores = cores;
  return tela;
}
