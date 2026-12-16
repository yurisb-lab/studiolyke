// Alisar a superfície (etapa 1.11c2), escrito do zero.
//
// Tira o "ruído" e as ondinhas que o gerador (Tripo, Meshy) deixa na pele da peça, sem
// encolher a peça e sem mexer nos triângulos (a pintura, a cor suave e a seleção ficam
// iguais, triângulo por triângulo):
//   - cada ponto anda só na direção da normal (a linha da cor não escorrega pela pele);
//   - alisamento que não murcha: um passo para o meio dos vizinhos e outro, um pouco
//     maior, para fora (Taubin, λ = 0,5 e μ = −0,53);
//   - nenhum ponto anda mais que o limite (padrão 0,15 mm) do lugar de antes;
//   - quinas (ângulo entre as faces acima do escolhido, padrão 40°), bordas abertas e
//     pontos fora da seleção (quando há seleção) ficam parados.
// Pontos repetidos na mesma posição (costuras entre partes ou entre pedaços) andam juntos,
// para a malha não abrir.

import { LIMITE_PADRAO, LIMITE_MIN, LIMITE_MAX, INTENSIDADE_PADRAO, QUINA_PADRAO } from '../padroes.js';

export { LIMITE_PADRAO, LIMITE_MIN, LIMITE_MAX, INTENSIDADE_PADRAO, QUINA_PADRAO };
const LAMBDA = 0.5;
const MU = -0.53;

export class ErroAlisar extends Error {}

/**
 * Alisa as posições P (muda P). T: índices dos triângulos.
 * opcoes: { intensidade 1..10, limite mm, quina graus, mascara (Uint8Array por triângulo:
 * só o que está marcado anda), aoProgresso(f) }.
 * Devolve { andou: Float32Array (mm, por ponto de P), pontos (quantos andaram), maximo,
 * medio, parados (quinas e bordas) }.
 */
export function alisarPosicoes(P, T, opcoes = {}) {
  const intensidade = Math.round(Number(opcoes.intensidade ?? INTENSIDADE_PADRAO));
  const limite = Number(opcoes.limite ?? LIMITE_PADRAO);
  const quina = Number(opcoes.quina ?? QUINA_PADRAO);
  if (!(intensidade >= 1 && intensidade <= 10)) throw new ErroAlisar('A intensidade vai de 1 a 10.');
  if (!(limite >= LIMITE_MIN - 1e-9 && limite <= LIMITE_MAX + 1e-9)) throw new ErroAlisar('O limite vai de 0,02 a 0,5 mm.');
  if (!(quina >= 10 && quina <= 90)) throw new ErroAlisar('O ângulo das quinas vai de 10° a 90°.');
  const { mascara = null, aoProgresso = null } = opcoes;
  const nV = P.length / 3, nT = T.length / 3;

  // 1. pontos na mesma posição viram um só (c = ponto canônico de cada ponto)
  const { canon, nC, rep } = soldarPorPosicao(P);
  const X = new Float64Array(nC * 3);
  for (let c = 0; c < nC; c++) { const v = rep[c] * 3; X[c * 3] = P[v]; X[c * 3 + 1] = P[v + 1]; X[c * 3 + 2] = P[v + 2]; }
  const X0 = X.slice();
  const Tc = new Uint32Array(T.length);
  for (let i = 0; i < T.length; i++) Tc[i] = canon[T[i]];

  // 2. normal de cada face e de cada ponto (pela área)
  const NF = new Float64Array(nT * 3);
  const N = new Float64Array(nC * 3);
  for (let t = 0; t < nT; t++) {
    const a = Tc[t * 3] * 3, b = Tc[t * 3 + 1] * 3, c = Tc[t * 3 + 2] * 3;
    const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2];
    const vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const p of [a, b, c]) { N[p] += nx; N[p + 1] += ny; N[p + 2] += nz; }
    const l = Math.hypot(nx, ny, nz) || 1;
    NF[t * 3] = nx / l; NF[t * 3 + 1] = ny / l; NF[t * 3 + 2] = nz / l;
  }
  for (let c = 0; c < nC; c++) {
    const l = Math.hypot(N[c * 3], N[c * 3 + 1], N[c * 3 + 2]) || 1;
    N[c * 3] /= l; N[c * 3 + 1] /= l; N[c * 3 + 2] /= l;
  }

  // 3. arestas: vizinhos de cada ponto, quinas e bordas
  const parado = new Uint8Array(nC);
  const arestas = new Map(); // chave a*nC+b (a<b) -> [triângulo, outro triângulo ou -1, quantos]
  for (let t = 0; t < nT; t++) {
    for (let k = 0; k < 3; k++) {
      const a = Tc[t * 3 + k], b = Tc[t * 3 + ((k + 1) % 3)];
      if (a === b) continue;
      const chave = a < b ? a * nC + b : b * nC + a;
      const e = arestas.get(chave);
      if (!e) arestas.set(chave, [t, -1, 1]);
      else { if (e[2] === 1) e[1] = t; e[2]++; }
    }
  }
  const cosQuina = Math.cos((quina * Math.PI) / 180);
  const grau = new Uint32Array(nC + 1);
  for (const [chave, e] of arestas) {
    const a = Math.floor(chave / nC), b = chave - a * nC;
    grau[a]++; grau[b]++;
    let quebra = e[2] !== 2;
    if (!quebra) {
      const t1 = e[0] * 3, t2 = e[1] * 3;
      const cos = NF[t1] * NF[t2] + NF[t1 + 1] * NF[t2 + 1] + NF[t1 + 2] * NF[t2 + 2];
      quebra = cos < cosQuina;
    }
    if (quebra) { parado[a] = 1; parado[b] = 1; }
  }
  // vizinhos em lista compacta
  const inicio = new Uint32Array(nC + 1);
  for (let c = 0; c < nC; c++) inicio[c + 1] = inicio[c] + grau[c];
  const viz = new Uint32Array(inicio[nC]);
  const cheio = inicio.slice(0, nC);
  for (const chave of arestas.keys()) {
    const a = Math.floor(chave / nC), b = chave - a * nC;
    viz[cheio[a]++] = b; viz[cheio[b]++] = a;
  }
  // fora da seleção: parado (um ponto anda só se todos os triângulos dele estão marcados)
  if (mascara) {
    const fora = new Uint8Array(nC);
    for (let t = 0; t < nT; t++) if (!mascara[t]) { fora[Tc[t * 3]] = 1; fora[Tc[t * 3 + 1]] = 1; fora[Tc[t * 3 + 2]] = 1; }
    for (let c = 0; c < nC; c++) if (fora[c]) parado[c] = 2;
  }
  let parados = 0;
  for (let c = 0; c < nC; c++) if (parado[c] === 1) parados++;

  // 4. passos: para o meio (λ) e para fora (μ), só na normal; depois o limite
  const passos = intensidade * 2;
  const desl = new Float64Array(nC); // quanto andou na normal (com sinal)
  const novo = new Float64Array(nC);
  for (let it = 0; it < passos * 2; it++) {
    const f = it % 2 === 0 ? LAMBDA : MU;
    for (let c = 0; c < nC; c++) {
      if (parado[c] || inicio[c + 1] === inicio[c]) { novo[c] = desl[c]; continue; }
      let sx = 0, sy = 0, sz = 0;
      const n = inicio[c + 1] - inicio[c];
      for (let j = inicio[c]; j < inicio[c + 1]; j++) { const w = viz[j] * 3; sx += X[w]; sy += X[w + 1]; sz += X[w + 2]; }
      const p = c * 3;
      const d = (sx / n - X[p]) * N[p] + (sy / n - X[p + 1]) * N[p + 1] + (sz / n - X[p + 2]) * N[p + 2];
      let s = desl[c] + f * d;
      if (s > limite) s = limite; else if (s < -limite) s = -limite;
      novo[c] = s;
    }
    for (let c = 0; c < nC; c++) {
      if (novo[c] === desl[c]) continue;
      desl[c] = novo[c];
      const p = c * 3;
      X[p] = X0[p] + desl[c] * N[p]; X[p + 1] = X0[p + 1] + desl[c] * N[p + 1]; X[p + 2] = X0[p + 2] + desl[c] * N[p + 2];
    }
    if (aoProgresso && it % 4 === 3) aoProgresso((it + 1) / (passos * 2));
  }

  // 5. de volta para os pontos da malha
  const andou = new Float32Array(nV);
  let pontos = 0, maximo = 0, soma = 0;
  for (let c = 0; c < nC; c++) {
    const a = Math.abs(desl[c]);
    if (a > 1e-6) { pontos++; soma += a; if (a > maximo) maximo = a; }
  }
  for (let v = 0; v < nV; v++) {
    const c = canon[v];
    P[v * 3] = X[c * 3]; P[v * 3 + 1] = X[c * 3 + 1]; P[v * 3 + 2] = X[c * 3 + 2];
    andou[v] = Math.abs(desl[c]);
  }
  return { andou, pontos, maximo, medio: pontos ? soma / pontos : 0, parados, total: nC };
}

/** Ponto canônico de cada ponto (mesma posição exata = mesmo ponto). */
function soldarPorPosicao(P) {
  const nV = P.length / 3;
  const canon = new Uint32Array(nV);
  const rep = [];
  const mapa = new Map();
  for (let v = 0; v < nV; v++) {
    const chave = `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`;
    let c = mapa.get(chave);
    if (c === undefined) { c = rep.length; mapa.set(chave, c); rep.push(v); }
    canon[v] = c;
  }
  return { canon, nC: rep.length, rep: Uint32Array.from(rep) };
}
