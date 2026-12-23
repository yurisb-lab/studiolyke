// Bonecos para os testes do "Dividir boneco" (7.1a): um de formas simples, com as juntas em
// lugares conhecidos, e os de testes/modelos/ juntados numa peça só.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { ler3mf } from '../js/base/io/3mf.js';
import { posicoesDeMontagem, pecasDaMalha } from '../js/oficina/nucleo/encontros.js';
import { caixa, cano, bola, modelo } from './modelos-encontros.mjs';
import { folha } from '../js/base/io/pintura-bambu.js';
import { atualizarResumo } from '../js/base/pintura.js';

/** Todos os objetos num só (como "Juntar num objeto"). */
export function numaPeca(m) {
  m.objetos = [{ ...m.objetos[0], nome: 'Boneco', primeiroTriangulo: 0, numTriangulos: m.indices.length / 3, partes: m.objetos.flatMap((o) => o.partes) }];
  m.placas = [{ ...m.placas[0], objetos: [0] }];
  return m;
}

/** Cada triângulo em 4, "vezes" vezes (os pontos do meio são os mesmos dos dois lados da aresta). */
function repartir4(g, vezes) {
  if (!vezes) return g;
  const P = [...g.posicoes], I = [], meios = new Map();
  const meio = (a, b) => {
    const k = a < b ? `${a},${b}` : `${b},${a}`;
    if (!meios.has(k)) { meios.set(k, P.length / 3); for (let e = 0; e < 3; e++) P.push((P[a * 3 + e] + P[b * 3 + e]) / 2); }
    return meios.get(k);
  };
  for (let t = 0; t < g.indices.length; t += 3) {
    const [a, b, c] = g.indices.slice(t, t + 3), ab = meio(a, b), bc = meio(b, c), ca = meio(c, a);
    I.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  return repartir4({ posicoes: Float64Array.from(P), indices: Uint32Array.from(I) }, vezes - 1);
}

/**
 * Boneco em pé, olhando para −Y, centro em (128, 128): pernas até z 40, tronco 38 a 80,
 * pescoço 80 a 86, cabeça em volta de 100. bracos: 'abertos' (saem em x ±15, z 70) ou
 * 'colados' (dentro do tronco); juntas: pernas numa base só; fino: quantas vezes repartir os
 * triângulos do tronco em 4 (para pintar listras).
 */
export function bonecoSimples({ bracos = 'abertos', juntas = false, fino = 0 } = {}) {
  const cx = 128, cy = 128, pecas = [];
  const p = (nome, tris) => pecas.push([nome, tris]);
  p('tronco', repartir4(caixa([cx - 16, cy - 10, 38], [cx + 16, cy + 10, 80]), fino));
  for (const s of [-1, 1]) {
    p('perna', cano([cx + s * 9, cy], 5, 0, 40));
    p('pe', caixa([cx + s * 9 - 6, cy - 14, 0], [cx + s * 9 + 6, cy + 7, 8]));
    if (bracos === 'abertos') {
      p('braco', caixa([s < 0 ? cx - 44 : cx + 14, cy - 5, 65], [s < 0 ? cx - 14 : cx + 44, cy + 5, 75]));
      p('mao', bola([cx + s * 46, cy, 70], 8));
    }
  }
  if (juntas) p('base', caixa([cx - 20, cy - 16, 0], [cx + 20, cy + 10, 6]));
  p('pescoco', cano([cx, cy], 5, 78, 90));
  p('cabeca', bola([cx, cy, 101], 17));
  return numaPeca(modelo(pecas));
}

/** Boneco de testes/modelos/ montado (cada peça no lugar) e juntado numa peça só. */
export async function bonecoDoArquivo(nome) {
  const pasta = join(dirname(fileURLToPath(import.meta.url)), 'modelos');
  const m = await ler3mf(new Uint8Array(readFileSync(join(pasta, nome))), JSZip);
  const V = posicoesDeMontagem(m);
  if (V) {
    const novo = m.posicoes.slice(), feito = new Uint8Array(m.posicoes.length / 3);
    for (const q of pecasDaMalha(m, V)) {
      if (!q.T) continue;
      const { R, t } = q.T;
      for (let i = q.t0 * 3; i < q.t1 * 3; i++) {
        const v = m.indices[i];
        if (feito[v]) continue;
        feito[v] = 1;
        for (let e = 0; e < 3; e++) novo[v * 3 + e] = R[e][0] * m.posicoes[v * 3] + R[e][1] * m.posicoes[v * 3 + 1] + R[e][2] * m.posicoes[v * 3 + 2] + t[e];
      }
    }
    m.posicoes = novo;
  }
  return m.objetos.length > 1 ? numaPeca(m) : m;
}

/** Pinta os triângulos: corDe([x, y, z] do meio) devolve o filamento (0 = o da peça). */
export function pintarBoneco(m, corDe) {
  const n = m.indices.length / 3, codigos = [], inicio = new Uint32Array(n + 1);
  for (let t = 0; t < n; t++) {
    const c = [0, 1, 2].map((e) => [0, 1, 2].reduce((s, k) => s + m.posicoes[m.indices[t * 3 + k] * 3 + e], 0) / 3), cor = corDe(c);
    if (cor) codigos.push(...folha(cor));
    inicio[t + 1] = codigos.length;
  }
  m.pinturaCor = { codigos: Uint8Array.from(codigos), inicio, resumo: null };
  atualizarResumo(m);
  return m;
}

/** O boneco simples com dois olhos pintados no filamento 2. */
export const bonecoDeOlhos = () => pintarBoneco(bonecoSimples(), ([x, y, z]) => (y < 118 && z > 98 && z < 110 && Math.abs(Math.abs(x - 128) - 7) < 4 ? 2 : 0));

/** O boneco simples de camisa listrada (filamentos 2 e 3) e olhos pintados (4), numa peça só. */
export const bonecoListrado = () => pintarBoneco(bonecoSimples({ fino: 4 }), ([x, y, z]) => {
  if (z > 98 && z < 106 && y < 120 && Math.abs(Math.abs(x - 128) - 6) < 3) return 4;
  return z > 42 && z < 63 && Math.abs(x - 128) < 19 ? (Math.floor((z - 42) / 7) % 2 ? 2 : 3) : 0;
});
