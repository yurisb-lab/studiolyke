// O pedaço da superfície em volta de um ponto tocado (texto, argola e carimbo): para que
// lado ele olha, a altura dele em cada lugar e até onde vai a curva.
//
// Só entram os triângulos ligados ao ponto tocado que olham para o mesmo lado: o braço na
// frente do peito e o lado de trás da peça ficam de fora.
//
// Nada aqui muda a malha. Escrito do zero para o Fatiador L.Y.K.E 3D.

const DE_FRENTE = Math.cos((70 * Math.PI) / 180); // mais inclinado que isso não é a mesma face
const FAIXAS = 48; // a grade de procura tem no máximo FAIXAS × FAIXAS casas

const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruzar = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unitario = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

/**
 * Os três eixos de um desenho posto na face: [direita, em cima, para fora]. De frente ele fica
 * de pé; numa face deitada, "em cima" é o fundo da placa. giro: graus, no sentido anti-horário.
 */
export function eixosDaFace(normal, giro = 0) {
  const n = unitario(normal), alvo = Math.abs(n[2]) > 0.94 ? [0, 1, 0] : [0, 0, 1];
  const k = escalar(alvo, n), cima = unitario(alvo.map((x, e) => x - k * n[e])), direita = cruzar(cima, n);
  const a = (giro * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [direita.map((x, e) => c * x + s * cima[e]), direita.map((x, e) => -s * x + c * cima[e]), n];
}

/** Normal (com o tamanho de duas vezes a área) do triângulo t. sinal: −1 se a malha está do avesso. */
export function normalDoTriangulo(malha, t, sinal = 1) {
  const P = malha.posicoes, I = malha.indices, a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
  return cruzar(u, v).map((x) => x * sinal);
}

/** Triângulos de [t0, t1) ligados ao triângulo "semente", olhando para d, a até "raio" mm do ponto. */
function ligados(malha, semente, d, ponto, raio, [t0, t1], sinal, solto = false) {
  const P = malha.posicoes, I = malha.indices, perto = [];
  for (let t = t0; t < t1; t++) {
    let fora = false;
    for (let e = 0; e < 3 && !fora; e++) {
      const x = P[I[t * 3] * 3 + e], y = P[I[t * 3 + 1] * 3 + e], z = P[I[t * 3 + 2] * 3 + e];
      fora = Math.min(x, y, z) > ponto[e] + raio || Math.max(x, y, z) < ponto[e] - raio;
    }
    if (fora) continue;
    const n = normalDoTriangulo(malha, t, sinal), l = Math.hypot(...n);
    if (t === semente || (l > 0 && escalar(n, d) >= DE_FRENTE * l)) perto.push(t);
  }
  if (solto) return perto;
  // ligados pelos pontos em comum
  const donos = new Map();
  for (const t of perto) for (let q = 0; q < 3; q++) { const v = I[t * 3 + q], l = donos.get(v); if (l) l.push(t); else donos.set(v, [t]); }
  const vistos = new Set([semente]), fila = [semente];
  for (let i = 0; i < fila.length; i++) for (let q = 0; q < 3; q++) {
    const v = I[fila[i] * 3 + q], l = donos.get(v);
    if (!l) continue;
    donos.delete(v); // (cada ponto só uma vez)
    for (const u of l) if (!vistos.has(u)) { vistos.add(u); fila.push(u); }
  }
  return fila;
}

/** Para onde a superfície olha em volta do ponto (média de "raio" mm: não depende de um triângulo só). */
export function normalEmVolta(malha, semente, ponto, raio, faixa, sinal = 1) {
  const d0 = unitario(normalDoTriangulo(malha, semente, sinal)), soma = [0, 0, 0];
  for (const t of ligados(malha, semente, d0, ponto, raio, faixa, sinal)) {
    const n = normalDoTriangulo(malha, t, sinal);
    for (let e = 0; e < 3; e++) soma[e] += n[e];
  }
  const r = Math.hypot(...soma) > 0 ? unitario(soma) : d0;
  // quase reta com um eixo: fica reta (uma face plana de verdade não sai torta por um triângulo)
  const e = [0, 1, 2].find((q) => Math.abs(r[q]) > 0.9998);
  return e === undefined ? r : [0, 1, 2].map((q) => (q === e ? Math.sign(r[q]) : 0));
}

/**
 * O retalho da superfície embaixo de um desenho.
 * E: os eixos (eixosDaFace); raio: do ponto até o canto mais longe do desenho; faixa: os
 * triângulos da parte [primeiro, depois do último). Devolve { altura(x, y) → mm acima do ponto,
 * medido para fora, ou null fora da face; triangulos }. solto: não exige que estejam ligados
 * (mudar um texto gravado: o fundo do sulco também é a face).
 */
export function retalho(malha, semente, ponto, E, raio, faixa, sinal = 1, solto = false) {
  const P = malha.posicoes, I = malha.indices, tris = ligados(malha, semente, E[2], ponto, raio * 1.05 + 0.5, faixa, sinal, solto);
  const passo = (2 * raio) / FAIXAS || 1, casas = new Map(), Q = [];
  const casa = (x) => Math.min(FAIXAS - 1, Math.max(0, Math.floor((x + raio) / passo)));
  for (const t of tris) {
    const q = [];
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k] * 3, p = [P[v] - ponto[0], P[v + 1] - ponto[1], P[v + 2] - ponto[2]];
      q.push(escalar(p, E[0]), escalar(p, E[1]), escalar(p, E[2]));
    }
    const i = Q.length;
    Q.push(q);
    const x0 = Math.min(q[0], q[3], q[6]), x1 = Math.max(q[0], q[3], q[6]), y0 = Math.min(q[1], q[4], q[7]), y1 = Math.max(q[1], q[4], q[7]);
    if (x0 > raio || x1 < -raio || y0 > raio || y1 < -raio) continue;
    for (let a = casa(x0); a <= casa(x1); a++) for (let b = casa(y0); b <= casa(y1); b++) {
      const k = a * FAIXAS + b;
      if (!casas.has(k)) casas.set(k, []);
      casas.get(k).push(i);
    }
  }
  const altura = (x, y) => {
    let melhor = null;
    for (const i of casas.get(casa(x) * FAIXAS + casa(y)) || []) {
      const q = Q[i], D = (q[4] - q[7]) * (q[0] - q[6]) + (q[6] - q[3]) * (q[1] - q[7]);
      if (Math.abs(D) < 1e-12) continue;
      const a = ((q[4] - q[7]) * (x - q[6]) + (q[6] - q[3]) * (y - q[7])) / D, b = ((q[7] - q[1]) * (x - q[6]) + (q[0] - q[6]) * (y - q[7])) / D, c = 1 - a - b;
      if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
      const h = a * q[2] + b * q[5] + c * q[8];
      if (melhor === null || h > melhor) melhor = h;
    }
    return melhor;
  };
  return { altura, triangulos: tris };
}

/** Distância do meio do desenho até o ponto mais longe dele (mm). */
export function raioDosContornos(contornos) {
  let r = 0;
  for (const l of contornos) for (let i = 0; i < l.length; i += 2) r = Math.max(r, Math.hypot(l[i], l[i + 1]));
  return r;
}

/** Contornos [[x, y, x, y…]] com um ponto a cada "passo" mm no máximo (para acompanhar a curva). */
export function comMaisPontos(contornos, passo = 0.8) {
  return contornos.map((l) => {
    const r = [], n = l.length / 2;
    for (let i = 0; i < n; i++) {
      const x = l[i * 2], y = l[i * 2 + 1], j = (i + 1) % n, dx = l[j * 2] - x, dy = l[j * 2 + 1] - y, k = Math.max(1, Math.ceil(Math.hypot(dx, dy) / passo));
      for (let q = 0; q < k; q++) r.push(x + (dx * q) / k, y + (dy * q) / k);
    }
    return r;
  });
}

/**
 * Os contornos pousados na superfície: { linhas (Float32Array, pares de pontos, um pouco para
 * fora), baixo, alto (mm a partir do ponto), fora (parte dos pontos que caiu fora da face, 0 a 1) }.
 */
export function pousar(contornos, ponto, E, altura, folga = 0.15) {
  const linhas = [];
  let baixo = Infinity, alto = -Infinity, total = 0, fora = 0;
  const em = (x, y, h) => [0, 1, 2].map((e) => ponto[e] + x * E[0][e] + y * E[1][e] + (h + folga) * E[2][e]);
  for (const l of comMaisPontos(contornos)) {
    const n = l.length / 2, hs = [];
    for (let i = 0; i < n; i++) {
      const h = altura(l[i * 2], l[i * 2 + 1]);
      hs.push(h);
      total++;
      if (h === null) fora++;
      else { if (h < baixo) baixo = h; if (h > alto) alto = h; }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (hs[i] === null || hs[j] === null) continue;
      linhas.push(...em(l[i * 2], l[i * 2 + 1], hs[i]), ...em(l[j * 2], l[j * 2 + 1], hs[j]));
    }
  }
  return { linhas: Float32Array.from(linhas), baixo, alto, fora: total ? fora / total : 1 };
}

/** Caixa dos contornos no plano deles: [x0, y0, x1, y1]. */
export function caixaDosContornos(contornos) {
  const c = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of contornos) for (let i = 0; i < l.length; i += 2) { c[0] = Math.min(c[0], l[i]); c[1] = Math.min(c[1], l[i + 1]); c[2] = Math.max(c[2], l[i]); c[3] = Math.max(c[3], l[i + 1]); }
  return c;
}
