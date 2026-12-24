// O lugar do carimbo: a face que encosta na mesa, e o maior tamanho em que as letras cabem nela.
//
// A face vira uma grade de casas de meio milímetro, e o retângulo das letras (com uma beirada
// em volta) procura onde cabe inteiro, o mais perto possível do meio.
//
// Nada aqui muda a malha. Escrito do zero para o Fatiador L.Y.K.E 3D.

import { caixaDosContornos } from './superficie.js';

const CASA = 0.5; // mm
const RENTE = 0.06; // mm: até quanto acima do ponto mais baixo ainda é a face da mesa
const BEIRADA = 0.8; // mm livres em volta das letras
const PASSO = 0.5; // mm: de quanto em quanto a altura diminui
const BEM_MAIOR = 1.4; // só vale quebrar o nome em linhas se a letra crescer isto

/**
 * A face da mesa do objeto: a parte com mais área rente à mesa. fundo: quanto subir a mais (um
 * carimbo já feito não pode virar buraco). Devolve { objeto, parte, z, area, tris } ou null.
 */
export function faceDaMesa(malha, objeto, fundo = 0) {
  const P = malha.posicoes, I = malha.indices, t0 = objeto.primeiroTriangulo, t1 = t0 + objeto.numTriangulos;
  let z = Infinity, melhor = null;
  for (let i = t0 * 3; i < t1 * 3; i++) z = Math.min(z, P[I[i] * 3 + 2]);
  const teto = z + RENTE + fundo;
  for (const parte of objeto.partes) {
    if (parte.subtipo && parte.subtipo !== 'normal_part') continue;
    const tris = [];
    let area = 0;
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      if (P[a + 2] > teto || P[b + 2] > teto || P[c + 2] > teto) continue;
      const d = Math.abs((P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a])) / 2;
      if (d < 1e-9) continue; // (de pé: a lateral de um rebaixo)
      tris.push(t);
      area += d;
    }
    if (area > 0 && (!melhor || area > melhor.area)) melhor = { objeto, parte, z, area, tris };
  }
  return melhor;
}

/** A face em casas: { nx, ny, x0, y0, soma (tabela de somas), meio: [x, y] }. */
function grade(malha, { tris }) {
  const P = malha.posicoes, I = malha.indices, c = [Infinity, Infinity, -Infinity, -Infinity];
  for (const t of tris) for (let k = 0; k < 3; k++) { const v = I[t * 3 + k] * 3; c[0] = Math.min(c[0], P[v]); c[1] = Math.min(c[1], P[v + 1]); c[2] = Math.max(c[2], P[v]); c[3] = Math.max(c[3], P[v + 1]); }
  const nx = Math.max(1, Math.ceil((c[2] - c[0]) / CASA)), ny = Math.max(1, Math.ceil((c[3] - c[1]) / CASA)), cheia = new Uint8Array(nx * ny);
  for (const t of tris) {
    const [a, b, d] = [0, 1, 2].map((k) => { const v = I[t * 3 + k] * 3; return [(P[v] - c[0]) / CASA - 0.5, (P[v + 1] - c[1]) / CASA - 0.5]; });
    const D = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    const i0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], d[0]))), i1 = Math.min(nx - 1, Math.floor(Math.max(a[0], b[0], d[0])));
    const j0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], d[1]))), j1 = Math.min(ny - 1, Math.floor(Math.max(a[1], b[1], d[1])));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const u = ((i - a[0]) * (d[1] - a[1]) - (j - a[1]) * (d[0] - a[0])) / D, w = ((b[0] - a[0]) * (j - a[1]) - (b[1] - a[1]) * (i - a[0])) / D;
      if (u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6) cheia[j * nx + i] = 1;
    }
  }
  const soma = new Uint32Array((nx + 1) * (ny + 1));
  let sx = 0, sy = 0, n = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = cheia[j * nx + i];
    soma[(j + 1) * (nx + 1) + i + 1] = q + soma[j * (nx + 1) + i + 1] + soma[(j + 1) * (nx + 1) + i] - soma[j * (nx + 1) + i];
    if (q) { sx += i; sy += j; n++; }
  }
  return { nx, ny, x0: c[0], y0: c[1], soma, meio: n ? [sx / n + 0.5, sy / n + 0.5] : [0, 0] };
}

/** O retângulo w × h (mm) inteiro dentro da face, com o meio mais perto de "alvo" (casas). null: não cabe. */
function encaixar({ nx, ny, soma }, w, h, alvo) {
  const a = Math.ceil(w / CASA), b = Math.ceil(h / CASA), L = nx + 1;
  let melhor = null;
  for (let j = 0; j + b <= ny; j++) for (let i = 0; i + a <= nx; i++) {
    if (soma[(j + b) * L + i + a] - soma[j * L + i + a] - soma[(j + b) * L + i] + soma[j * L + i] !== a * b) continue;
    const d = Math.hypot(i + a / 2 - alvo[0], j + b / 2 - alvo[1]);
    if (!melhor || d < melhor.d) melhor = { d, x: i + a / 2, y: j + b / 2 };
  }
  return melhor;
}

/** O ponto mais folgado da face: o meio do maior quadrado que cabe nela. { x, y, lado } em mm, ou null. */
export function meioDaFace(malha, face) {
  const g = grade(malha, face);
  let de = 1, ate = Math.min(g.nx, g.ny), melhor = null;
  while (de <= ate) {
    const n = (de + ate) >> 1, l = encaixar(g, n * CASA, n * CASA, g.meio);
    if (l) { melhor = { x: g.x0 + l.x * CASA, y: g.y0 + l.y * CASA, lado: n * CASA }; de = n + 1; } else ate = n - 1;
  }
  return melhor;
}

/**
 * Onde o carimbo cabe. jeitos: os contornos de cada arrumação das linhas, na altura "base". A
 * primeira (como foi escrita) só perde a vez quando outra sai bem maior. perto: [x, y] em mm, ou
 * nada (o meio da face). Devolve { ponto, giro, altura, jeito, contornos } ou null.
 */
export function lugarDoCarimbo(malha, face, jeitos, { base, maior, menor, perto = null }) {
  const g = grade(malha, face), alvo = perto ? [(perto[0] - g.x0) / CASA, (perto[1] - g.y0) / CASA] : g.meio;
  const maximo = (contornos, jeito) => {
    const c = caixaDosContornos(contornos);
    for (let h = maior; h >= menor - 1e-9; h -= PASSO) {
      const e = h / base, w = (c[2] - c[0]) * e + 2 * BEIRADA, a = (c[3] - c[1]) * e + 2 * BEIRADA;
      for (const giro of [0, 90]) {
        const r = giro ? encaixar(g, a, w, alvo) : encaixar(g, w, a, alvo);
        if (r) return { ponto: [g.x0 + r.x * CASA, g.y0 + r.y * CASA, face.z], giro, altura: h, jeito, contornos: contornos.map((l) => l.map((x) => Math.round(x * e * 1000) / 1000)) };
      }
    }
    return null;
  };
  let melhor = null;
  jeitos.forEach((c, k) => { const r = maximo(c, k); if (r && (!melhor || r.altura > melhor.altura * BEM_MAIOR)) melhor = r; });
  return melhor;
}

/** As arrumações das linhas: como foi escrito e, se o nome tem mais de uma palavra, uma embaixo da outra. */
export function arrumacoes(linhas) {
  const l = linhas.map((x) => String(x || '').trim()).filter(Boolean), nome = String(linhas[0] || '').trim().split(/\s+/);
  return !l.length ? [] : nome.length > 1 ? [l, [...nome, ...l.slice(1)]] : [l];
}
