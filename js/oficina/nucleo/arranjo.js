// Contas de arrumar uma peça em relação à outra (aba Criar, C1d e C3): pôr numa face, alinhar,
// encostar, distância até a borda, cópias em linha, grade e círculo, e a outra metade.
// Só números: nada aqui mexe na malha nem na tela. Caixas { min, max } em mm; as matrizes são
// as de js/base/pecas.js (12 números).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { translacao, rotacao, espelho } from '../../base/pecas.js';

const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unitario = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

export const meioDe = (c) => [0, 1, 2].map((e) => (c.min[e] + c.max[e]) / 2);
export const tamanhoDe = (c) => [0, 1, 2].map((e) => c.max[e] - c.min[e]);

/**
 * O lugar de uma forma nova com a base encostada numa face (ponto e normal para fora). Um furo
 * vai para o lado de dentro e passa 0,5 mm da face, para abrir de verdade.
 */
export function lugarNaFace(ponto, normal, { furo = false, altura = 0 } = {}) {
  const n = unitario(normal), u = unitario(cruz(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [-Math.sign(n[1]), 0, 0], n)), v = cruz(n, u);
  const p = furo ? ponto.map((x, e) => x - n[e] * (altura - 0.5)) : ponto;
  return [...u, ...v, ...n, ...p];
}

/** Onde a peça pode ficar em cada direção: [id, nome para X, para Y, para Z]. */
export const JEITOS_DE_ALINHAR = Object.freeze([
  ['antes', 'À esquerda', 'Na frente', 'Embaixo'],
  ['inicio', 'Beira esquerda', 'Beira da frente', 'Base'],
  ['meio', 'Meio', 'Meio', 'Meio'],
  ['fim', 'Beira direita', 'Beira de trás', 'Topo'],
  ['depois', 'À direita', 'Atrás', 'Em cima'],
]);

/** Quanto a caixa c anda no eixo (0, 1 ou 2) para ficar assim em relação à ref. */
export function alinhar(c, ref, eixo, jeito) {
  const d = [0, 0, 0];
  d[eixo] = {
    antes: ref.min[eixo] - c.max[eixo], inicio: ref.min[eixo] - c.min[eixo],
    meio: (ref.min[eixo] + ref.max[eixo] - c.min[eixo] - c.max[eixo]) / 2,
    fim: ref.max[eixo] - c.max[eixo], depois: ref.max[eixo] - c.min[eixo],
  }[jeito];
  return d;
}

/** As distâncias que se pode digitar: do lado da peça até a borda do mesmo lado da outra. */
export const LADOS = Object.freeze([
  { id: 'esquerda', nome: 'Esquerda', eixo: 0, fim: false },
  { id: 'direita', nome: 'Direita', eixo: 0, fim: true },
  { id: 'frente', nome: 'Frente', eixo: 1, fim: false },
  { id: 'tras', nome: 'Trás', eixo: 1, fim: true },
  { id: 'embaixo', nome: 'Embaixo', eixo: 2, fim: false },
  { id: 'emcima', nome: 'Em cima', eixo: 2, fim: true },
]);

/** { esquerda, direita, … } em mm. Positivo = para dentro da outra; negativo = passa dela. */
export function distancias(c, ref) {
  return Object.fromEntries(LADOS.map((l) => [l.id, l.fim ? ref.max[l.eixo] - c.max[l.eixo] : c.min[l.eixo] - ref.min[l.eixo]]));
}

/** Quanto a peça anda para a distância daquele lado ser mm. */
export function andarAte(c, ref, lado, mm) {
  const l = LADOS.find((x) => x.id === lado), d = [0, 0, 0];
  const falta = mm - distancias(c, ref)[lado];
  d[l.eixo] = l.fim ? -falta : falta;
  return d;
}

/** Cópias em linha: quantas (sem a original) e a distância de centro a centro. */
export function emLinha(copias, eixo, passo) {
  const e = { x: 0, y: 1, z: 2 }[eixo];
  return Array.from({ length: copias }, (_, i) => { const d = [0, 0, 0]; d[e] = passo * (i + 1); return translacao(d); });
}

/** Cópias em grade: colunas × linhas no total (a original é a primeira). */
export function emGrade(colunas, linhas, passoX, passoY) {
  const r = [];
  for (let j = 0; j < linhas; j++) for (let i = 0; i < colunas; i++) if (i || j) r.push(translacao([i * passoX, j * passoY, 0]));
  return r;
}

/** Cópias em círculo: quantas no total, em volta do centro [x, y]. Cada uma gira junto. */
export function emCirculo(total, centro) {
  return Array.from({ length: total - 1 }, (_, i) => rotacao('z', (360 * (i + 1)) / total, [centro[0], centro[1], 0]));
}

/** A cópia espelhada do outro lado da caixa: lado de LADOS, com um vão no meio (mm; negativo entra uma na outra). */
export function outraMetade(c, lado, vao = 0) {
  const l = LADOS.find((x) => x.id === lado), p = [0, 0, 0];
  p[l.eixo] = l.fim ? c.max[l.eixo] + vao / 2 : c.min[l.eixo] - vao / 2;
  return espelho('xyz'[l.eixo], p);
}

/** Quanto falta para o meio cair num ponto da grade, a partir de um deslocamento [dx, dy]. */
export function grudarNaGrade(meio, d, grade) {
  if (!(grade > 0.1)) return d.map((x) => Math.round(x * 10) / 10);
  return d.map((x, e) => Math.round((meio[e] + x) / grade) * grade - meio[e]);
}

