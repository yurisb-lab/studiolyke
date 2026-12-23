// Conferências dos testes do corte do boneco (7.1b).
import assert from 'node:assert/strict';
import earcut from 'earcut';
import JSZip from 'jszip';
import Manifold from 'manifold-3d';
import { registrarBiblioteca } from '../js/base/bibliotecas.js';
import { ler3mf } from '../js/base/io/3mf.js';
import { gravar3mf } from '../js/base/io/3mf-gravar.js';
import { acharBoneco } from '../js/oficina/nucleo/boneco.js';
import { prepararGrade, repartir, receitaDoBoneco } from '../js/oficina/nucleo/boneco-cortes.js';
import { distanciaABorda } from '../js/oficina/nucleo/encaixes.js';
import { gruposDeMontagem } from '../js/oficina/nucleo/montagem.js';
import { criarFatiaDeTeste } from '../js/oficina/ops/fatia-teste.js';
import { PAREDE, FIO } from '../js/oficina/padroes.js';

registrarBiblioteca('earcut', earcut);
const W = await Manifold();
W.setup();
registrarBiblioteca('manifold', W);

/** A receita do corte como o painel monta (mudar: (cortes) => troca o que quiser). */
export async function receita(m, opcoes = {}, mudar = () => {}) {
  const r = await acharBoneco(m, 0);
  mudar(r.cortes);
  const rep = repartir(prepararGrade(r.grade), r.tronco, r.cortes);
  const { params, fora } = receitaDoBoneco({ objeto: 0, nome: m.objetos[0].nome, corpo: r.corpo, cortes: r.cortes, rep, ...opcoes });
  assert.deepEqual(fora, []);
  return { ...params, biscoito: { comprimento: 'auto', quantos: 'auto', folga: 0.15 }, pino: { diametro: 5, comprimento: 12, quantos: 'auto', folga: 0.15 } };
}

export function volume(m, o) {
  const P = m.posicoes, I = m.indices;
  let v = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => I[t * 3 + k] * 3);
    v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return v / 6;
}

/** Todo lado de triângulo tem o seu par ao contrário. */
export function fechado(m, o) {
  const lados = new Map(), I = m.indices;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) for (let k = 0; k < 3; k++) {
    const a = I[t * 3 + k], b = I[t * 3 + (k + 1) % 3], q = a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a;
    lados.set(q, (lados.get(q) || 0) + (a < b ? 1 : -1));
  }
  for (const n of lados.values()) if (n) return false;
  return true;
}
export const tudoFechado = (m) => { for (const o of m.objetos) assert.ok(fechado(m, o), `"${o.nome}" fechada`); };

/** Todo furo tem 1,2 mm de parede em volta, na face da emenda. */
export function conferirParede(r) {
  let n = 0;
  for (const c of r.painel.conectores.filter((x) => (x.tipo === 'pino' || x.tipo === 'fio') && x.cabe)) {
    const d = Math.max(...r.painel.planos[c.plano].regioes.map((R) => distanciaABorda(R, c.x, c.y)));
    assert.ok(d >= (c.D || FIO) / 2 + c.folga + PAREDE - 0.05, `parede do pino ${c.n}: ${(d - (c.D || FIO) / 2 - c.folga).toFixed(2)} mm`);
    if (c.tipo === 'pino') n++;
  }
  return n;
}

/** Uma fatia de teste fechada para cada emenda do mapa. */
export function conferirFatias(m) {
  const [g] = gruposDeMontagem(m);
  for (const e of g.emendas) {
    const f = criarFatiaDeTeste(m, { grupo: g.id, a: e.a, b: e.b }).malha;
    assert.ok(f.objetos.length >= 2, `fatia ${e.a}-${e.b}`);
    tudoFechado(f);
  }
  return g;
}

export async function idaEVolta(m) {
  const { pedacos } = await gravar3mf(m);
  const v = await ler3mf(new Uint8Array(Buffer.concat(pedacos)), JSZip);
  assert.deepEqual(v.objetos.map((o) => o.nome), m.objetos.map((o) => o.nome));
  tudoFechado(v);
  return v;
}
