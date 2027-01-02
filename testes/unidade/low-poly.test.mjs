// Fase 4, item 5 — low poly: poucas facetas, peça fechada, sem murchar e com a cor trocando na quina.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fechado, volume, idaEVolta, tudoFechado } from '../cortar-boneco-comum.mjs';
import { bonecoSimples, bonecoListrado, bonecoDeOlhos, bonecoDoArquivo } from '../modelos-boneco.mjs';
import { biblioteca } from '../../js/base/bibliotecas.js';
import { criarMalha } from '../../js/base/malha.js';
import { caixaDoObjeto } from '../../js/base/placas.js';
import { corSimples } from '../../js/base/pintura.js';
import { filamentoDaParte } from '../../js/base/projeto.js';
import { compactar } from '../../js/oficina/nucleo/selecao.js';
import { facetar, mosaico, degrade } from '../../js/oficina/nucleo/lowpoly.js';
import { fazerLowPoly, verLowPoly, paramsDoLowPoly } from '../../js/oficina/ops/low-poly.js';

const W = () => biblioteca('manifold').Manifold;
function peca(s, nome = 'Peça') {
  const g = s.getMesh();
  return criarMalha({ posicoes: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: g.triVerts.length / 3, extrusora: 1 }] });
}
const esfera = (r = 30) => peca(W().sphere(r, 128).translate([0, 0, r]), 'Bola');
/** A cor de cada triângulo do objeto; −1 = pintura fina (não pode sobrar). */
function cores(m, io = 0) {
  const o = m.objetos[io], r = [];
  for (const p of o.partes) for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) { const e = m.pinturaCor ? corSimples(m.pinturaCor, t) : 0; r.push(e > 0 ? e : e < 0 ? -1 : filamentoDaParte(p, o)); }
  return r;
}
const medida = (m, io = 0) => { const c = caixaDoObjeto(m, io); return [0, 1, 2].map((e) => c.max[e] - c.min[e]); };
const perto = (a, b, d, t) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) <= d, `${t}: ${a.map((y) => y.toFixed(2))} × ${b.map((y) => y.toFixed(2))}`));

test('bola: o número pedido de facetas, fechada, com a medida e quase o volume de antes', () => {
  for (const [estilo, minimo] of [['classico', 0.96], ['iguais', 0.96], ['cristal', 0.93]]) for (const facetas of [100, 600, 2000]) {
    const m = esfera(), antes = medida(m), v = volume(m, m.objetos[0]), r = fazerLowPoly(m, { objetos: [0], facetas, estilo });
    assert.ok(Math.abs(r.facetas - facetas) <= 2, `${estilo} ${facetas}: ${r.facetas}`);
    assert.ok(fechado(m, m.objetos[0]), `${estilo} ${facetas} fechada`);
    perto(medida(m), antes, 0.01, `${estilo} ${facetas}`);
    const sobra = volume(m, m.objetos[0]) / v;
    assert.ok(sobra > (facetas === 100 ? 0.88 : minimo) && sobra < 1.06, `${estilo} ${facetas}: volume ${sobra.toFixed(3)}`);
    const s = new (W())(new (biblioteca('manifold').Mesh)({ numProp: 3, vertProperties: m.posicoes, triVerts: m.indices }));
    assert.equal(s.status(), 'NoError');
  }
});

test('triângulos iguais: lados parecidos, e o cubo continua cubo', () => {
  const m = peca(W().cube([40, 40, 40], true).translate([0, 0, 20])), v = volume(m, m.objetos[0]);
  const r = fazerLowPoly(m, { objetos: [0], facetas: 300, estilo: 'iguais' });
  assert.ok(Math.abs(r.facetas - 300) <= 2);
  assert.ok(volume(m, m.objetos[0]) / v > 0.985);
  const lados = [], P = m.posicoes, I = m.indices;
  for (let i = 0; i < I.length; i++) { const a = I[i] * 3, b = I[i % 3 === 2 ? i - 2 : i + 1] * 3; lados.push(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2])); }
  lados.sort((x, y) => x - y);
  assert.ok(lados[Math.floor(lados.length * 0.95)] / lados[Math.floor(lados.length * 0.05)] < 2.6, 'lados parecidos');
  // no clássico o cubo já é simples, e o app avisa
  const c = peca(W().cube([40, 40, 40], true).translate([0, 0, 20]));
  assert.match(fazerLowPoly(c, { objetos: [0], facetas: 300, estilo: 'classico' }).avisos.join(' '), /já tinha poucas faces/);
});

test('cores da peça: a troca cai na quina (faceta de uma cor só) e a mancha não some', () => {
  const m = bonecoDeOlhos(), antes = new Set(cores(m)), r = fazerLowPoly(m, { objetos: [0], facetas: 1200, estilo: 'classico', cores: 'peca' });
  tudoFechado(m);
  const c = cores(m);
  assert.ok(!c.includes(-1), 'nenhuma faceta com duas cores');
  assert.ok(new Set(c).size >= 2 && [...new Set(c)].every((x) => x === 1 || x === 2 || antes.has(x)), `cores ${[...new Set(c)]}`);
  assert.equal(r.cores.length, new Set(c).size);
  const l = bonecoListrado();
  fazerLowPoly(l, { objetos: [0], facetas: 800, cores: 'peca' });
  assert.ok(new Set(cores(l)).size >= 2, 'as listras continuam');
});

test('degradê e mosaico: as cores pedidas, com a troca na quina, e o 3MF vai e volta', async () => {
  const m = esfera(), r = fazerLowPoly(m, { objetos: [0], facetas: 600, cores: 'degrade', filamentos: [3, 1, 2] });
  assert.deepEqual(r.cores, [1, 2, 3]);
  const c = cores(m), P = m.posicoes, I = m.indices, alto = new Map();
  c.forEach((x, t) => { const z = (P[I[t * 3] * 3 + 2] + P[I[t * 3 + 1] * 3 + 2] + P[I[t * 3 + 2] * 3 + 2]) / 3; const a = alto.get(x) || [0, 0]; a[0] += z; a[1]++; alto.set(x, a); });
  const h = (x) => alto.get(x)[0] / alto.get(x)[1];
  assert.ok(h(3) < h(1) && h(1) < h(2), 'de baixo para cima, na ordem pedida');
  const volta = await idaEVolta(m);
  const conta = (l) => l.reduce((a, x) => ({ ...a, [x]: (a[x] || 0) + 1 }), {});
  assert.deepEqual(conta(cores(volta)), conta(c));

  const q = esfera(), s = fazerLowPoly(q, { objetos: [0], facetas: 600, cores: 'mosaico', filamentos: [1, 2, 3, 4] });
  assert.deepEqual(s.cores, [1, 2, 3, 4]);
  const d = cores(q), lados = new Map();
  let iguais = 0;
  d.forEach((x, t) => { for (let e = 0; e < 3; e++) { const a = q.indices[t * 3 + e], b = q.indices[t * 3 + ((e + 1) % 3)], k = a < b ? `${a},${b}` : `${b},${a}`; if (lados.has(k)) { if (lados.get(k) === x) iguais++; } else lados.set(k, x); } });
  assert.equal(iguais, 0, 'vizinhas de cores diferentes');
  assert.match(s.avisos.join(' '), /purga/);
});

test('o que foi marcado com a varinha não muda', () => {
  const m = esfera(), nT = m.indices.length / 3, mascara = new Uint8Array(nT), P = m.posicoes, I = m.indices, z = (t) => Math.min(P[I[t * 3] * 3 + 2], P[I[t * 3 + 1] * 3 + 2], P[I[t * 3 + 2] * 3 + 2]);
  const chave = (q, t) => [0, 1, 2].map((e) => { const v = q.indices[t * 3 + e] * 3; return [0, 1, 2].map((k) => q.posicoes[v + k].toFixed(3)).join(' '); }).sort().join('|');
  const guardados = [];
  for (let t = 0; t < nT; t++) if (z(t) > 52) { mascara[t] = 255; guardados.push(chave(m, t)); }
  assert.ok(guardados.length > 100);
  const r = fazerLowPoly(m, { objetos: [0], facetas: 300, selecao: compactar(mascara), cores: 'uma', filamentos: [2] });
  tudoFechado(m);
  const agora = new Set(Array.from({ length: m.indices.length / 3 }, (_, t) => chave(m, t)));
  assert.equal(guardados.filter((g) => !agora.has(g)).length, 0, 'todos os triângulos marcados continuam');
  assert.ok(r.facetas <= guardados.length + 302, `${r.facetas} no total`);
});

test('aramado: hastes unidas, fechado, plano embaixo, na medida, e avisa haste fina', () => {
  const m = esfera(25), antes = medida(m), t0 = performance.now(), r = fazerLowPoly(m, { objetos: [0], facetas: 200, estilo: 'aramado', haste: 2.4, filamentos: [2] });
  assert.ok(performance.now() - t0 < 15000);
  tudoFechado(m);
  perto(medida(m), antes, 0.15, 'medida');
  assert.equal(r.hastes, 300);
  assert.ok(r.volume < 0.5);
  assert.deepEqual(r.cores, [2]);
  assert.match(r.avisos.join(' '), /suporte/);
  assert.ok(!/quebra fácil/.test(r.avisos.join(' ')));
  const f = fazerLowPoly(esfera(25), { objetos: [0], facetas: 100, estilo: 'aramado', haste: 1.2 });
  assert.match(f.avisos.join(' '), /quebra fácil/);
});

test('a prévia não muda a malha, e a receita tem limites', () => {
  const m = bonecoSimples(), I = m.indices, n = m.objetos[0].partes.length, r = verLowPoly(m, { objetos: [0], facetas: 400, cores: 'degrade', filamentos: [1, 2] });
  assert.equal(m.indices, I);
  assert.equal(m.objetos[0].partes.length, n);
  assert.equal(r.solidos.reduce((s, x) => s + x.pos.length / 9, 0), r.facetas);
  const q = paramsDoLowPoly({ facetas: 9, estilo: 'x', haste: 99, cores: 'mosaico', filamentos: [3] });
  assert.deepEqual([q.facetas, q.estilo, q.haste, q.cores], [100, 'classico', 8, 'uma']);
  assert.equal(paramsDoLowPoly({ facetas: 5000, estilo: 'aramado' }).facetas, 1000);
});

for (const arquivo of ['boneco_smile_azul_branco.3mf', 'cartoon boy 3d model(1).3mf', 'tripo_convert_22b41b5c_fatiador.3mf']) {
  test(`boneco de verdade, ${arquivo}: fechado, com a medida de antes, em 3 cores`, async () => {
    const m = await bonecoDoArquivo(arquivo), antes = medida(m), nT = m.indices.length / 3, t0 = performance.now();
    const r = fazerLowPoly(m, { objetos: [0], facetas: 1500, cores: 'degrade', filamentos: [1, 2, 3] });
    console.log(`# ${arquivo}: ${nT} → ${r.facetas} em ${((performance.now() - t0) / 1000).toFixed(1)} s, volume ${(r.volume * 100).toFixed(1)} %`);
    tudoFechado(m);
    perto(medida(m), antes, 0.05, arquivo);
    assert.deepEqual(r.cores, [1, 2, 3]);
    assert.ok(Math.abs(r.facetas - 1500) < 60, `${r.facetas} facetas`);
    assert.ok(r.volume > 0.93 && r.volume < 1.07, 'não murcha');
  });
}

test('peça oca: o vão de dentro não gasta facetas', () => {
  const M = W(), m = peca(M.sphere(30, 96).subtract(M.sphere(27, 96)).translate([0, 0, 30])), r = fazerLowPoly(m, { objetos: [0], facetas: 400 });
  assert.ok(Math.abs(r.facetas - 400) <= 2);
  tudoFechado(m);
  assert.ok(volume(m, m.objetos[0]) > 0.95 * (4 / 3) * Math.PI * 27000 * 0.98, 'ficou cheia');
});

test('contas soltas: facetar, degradê e mosaico repetem igual', () => {
  const m = esfera(), f = () => facetar(m.posicoes, m.indices, new Uint8Array(m.indices.length / 3).fill(1), { alvo: 200 });
  const a = f(), b = f();
  assert.deepEqual(a.V, b.V);
  assert.deepEqual(mosaico(a.T, [1, 2, 3]), mosaico(b.T, [1, 2, 3]));
  assert.deepEqual(degrade(a.V, a.T, [1, 2]), degrade(b.V, b.T, [1, 2]));
});
