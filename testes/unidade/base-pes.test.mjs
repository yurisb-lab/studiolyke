// Etapa 3.6 — base para os pés: rebaixo no formato do pé, tamanho pela estabilidade, pino e nome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fechado, volume, idaEVolta, tudoFechado } from '../cortar-boneco-comum.mjs';
import { bonecoSimples, bonecoDeOlhos, bonecoDoArquivo } from '../modelos-boneco.mjs';
import { biblioteca } from '../../js/base/bibliotecas.js';
import { criarMalha } from '../../js/base/malha.js';
import { caixaDoObjeto } from '../../js/base/placas.js';
import { corSimples } from '../../js/base/pintura.js';
import { menorBase, contornoDaBase, anguloDeTombar, FORMATOS_DA_BASE } from '../../js/oficina/nucleo/base-pes.js';
import { porBase, verBase } from '../../js/oficina/ops/base-pes.js';
import { BASE_PES, PAREDE, FOLGA } from '../../js/oficina/padroes.js';

const W = () => biblioteca('manifold').Manifold;
function peca(s, nome = 'Peça') {
  const g = s.getMesh();
  return criarMalha({ posicoes: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: g.triVerts.length / 3, extrusora: 1 }] });
}
/** O objeto io como sólido, andando d. */
function solido(m, io, d = [0, 0, 0]) {
  const { Mesh } = biblioteca('manifold'), o = m.objetos[io], T = m.indices.slice(o.primeiroTriangulo * 3, (o.primeiroTriangulo + o.numTriangulos) * 3);
  const mesh = new Mesh({ numProp: 3, vertProperties: Float32Array.from(m.posicoes, (x, i) => x + d[i % 3]), triVerts: T });
  mesh.merge();
  const s = new (W())(mesh);
  assert.equal(s.status(), 'NoError');
  return s;
}
const F = (r, lado) => [0, 1].map((e) => (caixaDoObjeto(r, lado).max[e] + caixaDoObjeto(r, lado).min[e]) / 2);

test('formatos: o menor tamanho guarda todos os pontos com a beirada, e nada menor serve', () => {
  const pontos = [[-20, 3, 4], [14, -9, 2], [5, 30, 6], [2, 2, 12]];
  for (const { id } of FORMATOS_DA_BASE) {
    const b = menorBase(id, pontos, 0), c = contornoDaBase(id, b);
    const sobra = (k) => Math.min(...pontos.map(([x, y, m]) => {
      let d = Infinity;
      for (let i = 0; i < k.length; i++) { const p = k[i], q = k[(i + 1) % k.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > 1e-9) d = Math.min(d, ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / l); }
      return d - m;
    }));
    assert.ok(sobra(c) > -1e-6, `${id}: cabe`);
    assert.ok(sobra(contornoDaBase(id, { ...b, largura: b.largura * 0.97 })) < 0, `${id}: é o menor`);
  }
});

test('ângulo de tombar: o do quadrado é o da conta à mão', () => {
  const q = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
  assert.ok(Math.abs(anguloDeTombar(q, [0, 0, 10]) - 45) < 1e-9);
  assert.ok(anguloDeTombar(q, [12, 0, 10]) < 0);
});

test('boneco que tomba ganha base que o segura: o pé entra com folga e não bate', () => {
  for (const formato of FORMATOS_DA_BASE.map((f) => f.id)) {
    const m = bonecoSimples(), antes = m.posicoes.slice(), n = m.indices.length, v = verBase(m, { objeto: 0, formato });
    assert.deepEqual(m.posicoes, antes, 'a prévia não muda a peça');
    const r = porBase(m, { objeto: 0, formato, nome: 'Boneco' });
    assert.equal(r.encaixe, 'pe');
    assert.equal(m.objetos.length, 2);
    assert.ok(m.indices.length > n && v.base.length / 9 * 3 === m.indices.length - n, 'a prévia é a peça que sai');
    tudoFechado(m);
    assert.ok(r.depois >= BASE_PES.firmeza - 1e-6, `${formato}: aguenta ${r.depois.toFixed(1)}°`);
    const c = caixaDoObjeto(m, 1);
    assert.ok(Math.abs(c.max[0] - c.min[0] - r.largura) < 0.1 && Math.abs(c.max[1] - c.min[1] - r.fundo) < 0.1, `${formato}: ${r.largura} × ${r.fundo.toFixed(1)}`);
    assert.ok(Math.abs(c.min[2]) < 1e-6 && Math.abs(c.max[2] - BASE_PES.espessura) < 1e-4);
  }
  // a peça posta na base: não encosta com a folga, e encosta se andar mais que ela
  const m = bonecoSimples(), r = porBase(m, { objeto: 0, formato: 'quadrada' });
  // (o lugar da base na prévia é o da peça; a diferença diz quanto ela andou para a placa)
  const a = bonecoSimples(), p = verBase(a, { objeto: 0, formato: 'quadrada' }), x = [0, 1].map((e) => { let lo = Infinity, hi = -Infinity; for (let i = e; i < p.base.length; i += 3) { lo = Math.min(lo, p.base[i]); hi = Math.max(hi, p.base[i]); } return (lo + hi) / 2; });
  const d = F(m, 1).map((q, e) => x[e] - q), base = solido(m, 1, [d[0], d[1], 0]);
  const bate = (dx, dy, dz) => base.intersect(solido(m, 0, [dx, dy, BASE_PES.espessura - r.entra + dz])).volume();
  assert.ok(bate(0, 0, 0) < 1e-3, 'entra');
  assert.ok(bate(FOLGA * 0.8, 0, 0) < 1e-3 && bate(0, FOLGA * 0.8, 0) < 1e-3, 'com folga');
  assert.ok(bate(FOLGA * 2, 0, 0) > 0.1 && bate(0, FOLGA * 2, 0) > 0.1, 'mas presa');
  assert.ok(bate(0, 0, -1) > 1, 'apoia no fundo');
});

test('nome na frente: parte própria, na cor pedida, em cima da base e sem bater no pé', async () => {
  const m = bonecoDeOlhos(), pintados = () => { let n = 0; for (let t = 0; t < m.objetos[0].numTriangulos; t++) n += corSimples(m.pinturaCor, t) === 2; return n; }, olhos = pintados();
  const contornos = [[-30, -4, 30, -4, 30, 4, -30, 4]], r = porBase(m, { objeto: 0, formato: 'redonda', filamento: 3, corNome: 4, texto: 'PATRICK', contornos });
  const [base, nome] = m.objetos[1].partes;
  assert.deepEqual([base.extrusora, nome.extrusora], [3, 4]);
  assert.equal(nome.nome, 'Nome "PATRICK"');
  assert.ok(m.filamentos.length >= 4);
  assert.equal(pintados(), olhos, 'os olhos continuam pintados');
  const cx = (pt) => { const r0 = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = pt.primeiroTriangulo * 3; i < (pt.primeiroTriangulo + pt.numTriangulos) * 3; i++) for (let e = 0; e < 3; e++) { const x = m.posicoes[m.indices[i] * 3 + e]; r0[e] = Math.min(r0[e], x); r0[e + 3] = Math.max(r0[e + 3], x); } return r0; };
  const b = cx(base), n = cx(nome);
  assert.ok(Math.abs(n[2] - b[5]) < 1e-4 && Math.abs(n[5] - n[2] - BASE_PES.relevo) < 1e-4);
  assert.ok(n[0] > b[0] && n[3] < b[3] && n[1] > b[1]);
  assert.ok(r.largura > 60 + 2 * BASE_PES.beiraNome);
  const v = await idaEVolta(m);
  assert.equal(v.objetos[1].partes.length, 2);
});

test('pé fino leva pino: furo no pé e na base, com parede, e o pino entra nos dois', () => {
  const M = W(), corpo = M.union([M.cylinder(30, 3.6, 4, 40), M.sphere(14, 48).translate([0, 0, 42])]), m = peca(corpo, 'Bailarina'), v0 = volume(m, m.objetos[0]);
  const r = porBase(m, { objeto: 0, formato: 'redonda' });
  assert.equal(r.encaixe, 'pino');
  assert.equal(r.pinos, 1);
  assert.equal(r.espessura, BASE_PES.comPino);
  assert.equal(m.objetos.length, 3);
  tudoFechado(m);
  assert.ok(r.D / 2 + FOLGA + PAREDE <= 3.6, `pino Ø${r.D}`);
  const tirou = v0 - volume(m, m.objetos[0]), R = r.D / 2 + FOLGA;
  assert.ok(tirou > Math.PI * R * R * 5.5 && tirou < Math.PI * R * R * 11, `furo de ${tirou.toFixed(0)} mm³`);
  assert.match(m.objetos[2].nome, /^Pino Ø\d · Bailarina na base$/);
  const c = caixaDoObjeto(m, 2);
  assert.ok(Math.abs(c.min[2]) < 1e-6, 'pino apoiado na mesa');
  // ponta de agulha: nem pino, nem fio; só o rebaixo e o aviso da cola
  const fino = peca(M.union([M.cylinder(20, 1, 1.2, 24), M.sphere(8, 32).translate([0, 0, 26])])), f = porBase(fino, { objeto: 0, formato: 'redonda' });
  assert.equal(f.encaixe, 'pe');
  assert.match(f.avisos.join(' '), /colado/);
  // pedir pelo pino num pé largo
  const g = porBase(bonecoSimples(), { objeto: 0, formato: 'oval', encaixe: 'pino' });
  assert.equal(g.pinos, 2);
});

test('tamanho pedido: respeita, avisa quando tomba e não deixa o pé sair da base', () => {
  const r = porBase(bonecoSimples(), { objeto: 0, formato: 'redonda', largura: 120 });
  assert.equal(r.largura, 120);
  const s = porBase(bonecoSimples(), { objeto: 0, formato: 'redonda', largura: 10 });
  assert.ok(s.largura > 30 && /sairia/.test(s.avisos.join(' ')), `${s.largura} ${s.avisos}`);
  assert.throws(() => porBase(peca(W().cube([250, 250, 5], true)), { objeto: 0, formato: 'redonda' }), /não cabe na mesa/);
});

test('boneco do Tripo e smile: base fechada, rápida, sem mexer na peça', async () => {
  for (const nome of ['boneco_smile_azul_branco.3mf', 'cartoon boy 3d model(1).3mf', 'tripo_convert_22b41b5c_fatiador.3mf']) {
    const m = await bonecoDoArquivo(nome), n = m.indices.length, t0 = performance.now(), r = porBase(m, { objeto: 0, formato: 'redonda' }), s = (performance.now() - t0) / 1000;
    console.log(`${nome}: ${s.toFixed(1)} s, ${r.encaixe}, ${r.largura} × ${r.fundo.toFixed(0)}, tomba com ${r.antes.toFixed(1)}° → ${r.depois.toFixed(1)}°, ${r.avisos}`);
    assert.ok(fechado(m, m.objetos[1]));
    assert.ok(r.depois >= 10);
    if (r.encaixe === 'pe') assert.equal(m.objetos[0].numTriangulos * 3, n);
  }
});
