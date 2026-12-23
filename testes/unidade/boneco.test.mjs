// Dividir boneco (7.1a): achar as partes e onde cortar cada uma.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acharBoneco } from '../../js/oficina/nucleo/boneco.js';
import { prepararGrade, repartir, planoAjustado, celulasDosTriangulos, triangulosDasPartes, pinturaNoCorte, planoDaMarca, LARGURA_PINO, LARGURA_FIO } from '../../js/oficina/nucleo/boneco-cortes.js';
import { celulaPerto } from '../../js/oficina/nucleo/esqueleto.js';
import { pinoQueCabe } from '../../js/oficina/ui/painel-boneco.js';
import { bonecoSimples, bonecoDoArquivo } from '../modelos-boneco.mjs';

const achar = async (m) => {
  const r = await acharBoneco(m, 0), g = prepararGrade(r.grade);
  return { r, g, rep: repartir(g, r.tronco, r.cortes), de: (nome) => r.cortes.find((c) => c.nome === nome) };
};
const ligadas = (r) => r.cortes.filter((c) => c.ligado).map((c) => c.nome).sort();
const perto = (a, b, mm, o) => assert.ok(Math.hypot(...a.map((x, e) => x - b[e])) <= mm, `${o}: ${a.map((x) => x.toFixed(1))} longe de ${b}`);

test('boneco simples: cabeça, tronco, 2 braços e 2 pernas, cada corte na junta', async () => {
  const { r, rep, de } = await achar(bonecoSimples());
  assert.equal(r.corpo, 'Tronco');
  assert.deepEqual(ligadas(r), ['Braço direito', 'Braço esquerdo', 'Cabeça', 'Perna direita', 'Perna esquerda']);
  assert.ok(r.cortes.every((c) => rep.cortes.get(c.id).solta), 'todos soltam');
  // esquerda do boneco = +X (ele olha para −Y)
  assert.ok(de('Braço esquerdo').origem[0] > 128 && de('Perna esquerda').origem[0] > 128 && de('Braço direito').origem[0] < 128);
  const [x, , z] = de('Braço esquerdo').origem;
  assert.ok(x > 142 && x < 156 && Math.abs(z - 70) < 3, `ombro em ${x}, ${z}`);
  assert.ok(Math.abs(de('Braço esquerdo').normal[0]) > 0.95);
  const pescoco = de('Cabeça').origem[2];
  assert.ok(pescoco > 79 && pescoco < 88, `pescoço em ${pescoco}`);
  for (const n of ['Perna esquerda', 'Perna direita']) assert.ok(de(n).origem[2] > 24 && de(n).origem[2] < 41 && de(n).normal[2] < -0.95, `${n} em ${de(n).origem}`);
  assert.equal(r.avisos.length, 0, JSON.stringify(r.avisos));
});

test('mãos, pés e quadril vêm desligados; ligar o pé tira ele da perna', async () => {
  const { r, g, de } = await achar(bonecoSimples());
  const q = r.cortes.find((c) => c.tipo === 'quadril');
  assert.ok(q && !q.ligado && r.cortes.filter((c) => c.tipo === 'pe' || c.tipo === 'mao').every((c) => !c.ligado));
  const pe = de('Pé esquerdo');
  assert.ok(pe && pe.dentroDe === de('Perna esquerda').id && pe.origem[2] > 6 && pe.origem[2] < 20);
  const vol = (rep, c) => rep.partes.find((p) => p.corte === c.id)?.volume || 0;
  const antes = repartir(g, r.tronco, r.cortes);
  pe.ligado = true;
  const depois = repartir(g, r.tronco, r.cortes);
  assert.equal(depois.partes.length, antes.partes.length + 1);
  assert.ok(Math.abs(vol(antes, de('Perna esquerda')) - vol(depois, de('Perna esquerda')) - vol(depois, pe)) < 0.002);
  // pernas juntas: um corte só leva as duas
  const juntas = repartir(g, r.tronco, r.cortes.map((c) => ({ ...c, ligado: c === q })));
  assert.equal(juntas.partes.length, 2);
  assert.ok(juntas.cortes.get(q.id).solta && vol(juntas, q) > 2 * vol(antes, de('Perna esquerda')));
});

test('braços colados e pernas numa base: avisa e não inventa corte', async () => {
  const a = await achar(bonecoSimples({ bracos: 'colados' }));
  assert.deepEqual(ligadas(a.r), ['Cabeça', 'Perna direita', 'Perna esquerda']);
  assert.ok(a.r.avisos.some((x) => x.tipo === 'bracos'));
  const b = await achar(bonecoSimples({ juntas: true }));
  assert.ok(!b.r.cortes.some((c) => c.tipo === 'perna'), JSON.stringify(ligadas(b.r)));
  assert.ok(b.r.avisos.some((x) => x.tipo === 'pernas'));
});

test('mover e inclinar o corte; plano que não solta avisa', async () => {
  const base = { origem: [1, 2, 3], normal: [0, 0, 1] };
  assert.deepEqual(planoAjustado(base, { mover: 4 }).origem, [1, 2, 7]);
  const n = planoAjustado(base, { lado: 5 }).normal, f = planoAjustado(base, { frente: 5 }).normal;
  assert.ok(Math.abs(Math.abs(n[1]) - Math.sin(Math.PI / 36)) < 1e-9 && Math.abs(n[0]) < 1e-9);
  assert.ok(Math.abs(Math.abs(f[0]) - Math.sin(Math.PI / 36)) < 1e-9 && Math.abs(f[1]) < 1e-9);
  // corte de um braço (normal em X): inclinar "de lado" também mexe
  assert.ok(Math.abs(planoAjustado({ origem: [0, 0, 0], normal: [1, 0, 0] }, { lado: 5 }).normal[0]) < 0.9999);
  const { r, g, de } = await achar(bonecoSimples());
  const c = de('Cabeça'), v0 = repartir(g, r.tronco, r.cortes).partes.find((p) => p.corte === c.id).volume;
  const movido = r.cortes.map((x) => (x === c ? { ...x, ...planoAjustado(c, { mover: 6 }) } : x));
  assert.ok(repartir(g, r.tronco, movido).partes.find((p) => p.corte === c.id).volume < v0);
  // um plano em pé no meio do corpo leva o tronco junto: não solta
  const ruim = { ...c, origem: [128, 128, 100], normal: [1, 0, 0], ponta: celulaPerto(g, [140, 128, 100]) };
  const rep = repartir(g, r.tronco, [ruim]);
  assert.equal(rep.cortes.get(c.id).solta, false);
  assert.equal(rep.partes.length, 1);
});

test('prévia: todo triângulo tem parte, e na emenda vale o lado do plano', async () => {
  const m = bonecoSimples(), { r, g, rep, de } = await achar(m);
  const donos = celulasDosTriangulos(g, m.posicoes, m.indices, [{ t0: 0, t1: m.indices.length / 3 }]);
  const t = triangulosDasPartes(rep, donos, m.posicoes, m.indices);
  assert.equal([...t.values()].reduce((s, l) => s + l.length / 9, 0), m.indices.length / 3);
  assert.equal(t.size, 6);
  const c = de('Cabeça'), l = t.get(rep.partes.find((p) => p.corte === c.id).numero);
  for (let i = 0; i < l.length; i += 9) assert.ok((l[i + 2] + l[i + 5] + l[i + 8]) / 3 > c.origem[2] - 2 * g.h);
  assert.ok(r.cortes.length);
});

test('corte que passa por pintura e pino que cabe', async () => {
  const m = bonecoSimples(), { rep, de } = await achar(m), c = de('Cabeça'), i = rep.cortes.get(c.id);
  const faixas = [{ t0: 0, t1: m.indices.length / 3 }];
  assert.equal(pinturaNoCorte(m, faixas, c, i.centro, i.lado, () => 1), false);
  assert.equal(pinturaNoCorte(m, faixas, c, i.centro, i.lado, (t) => 1 + (t % 2)), true);
  assert.equal(pinturaNoCorte(m, faixas, c, i.centro, i.lado, () => -1), true);
  assert.equal(pinoQueCabe(LARGURA_FIO - 0.1), null);
  assert.match(pinoQueCabe(LARGURA_PINO - 0.1), /filamento/);
  assert.match(pinoQueCabe(6), /3 mm/);
  assert.match(pinoQueCabe(20), /5 mm/);
});

test('marcar à mão uma casca inteira: o plano sai da beira dela, na grade', async () => {
  const m = bonecoSimples(), { r, g } = await achar(m), n = m.indices.length / 3, faixas = [{ t0: 0, t1: n }];
  // o braço esquerdo e a mão são cascas inteiras (partes 7 e 8), entrando no tronco
  const marca = new Uint8Array(n);
  for (const q of m.objetos[0].partes.slice(7, 9)) marca.fill(1, q.primeiroTriangulo, q.primeiroTriangulo + q.numTriangulos);
  const p = planoDaMarca(g, m.posicoes, m.indices, faixas, marca);
  assert.ok(p.normal[0] > 0.9 && p.origem[0] > 140 && p.origem[0] < 158, JSON.stringify(p));
  const rep = repartir(g, r.tronco, [{ id: 1, ligado: true, ...p, ponta: celulaPerto(g, [174, 128, 70]) }]);
  assert.ok(rep.cortes.get(1).solta);
  assert.equal(planoDaMarca(g, m.posicoes, m.indices, faixas, new Uint8Array(n)), null);
});

test('cancelar no meio para a conta', async () => {
  let n = 0;
  await assert.rejects(acharBoneco(bonecoSimples(), 0, { respirar: async () => { if (++n === 2) throw new Error('cancelado'); } }), /cancelado/);
  assert.equal(n, 2);
});

test('smile: corpo, 2 braços e 2 pernas (a cabeça é o corpo)', async () => {
  const { r, rep } = await achar(await bonecoDoArquivo('boneco_smile_azul_branco.3mf'));
  assert.equal(r.corpo, 'Corpo');
  assert.deepEqual(ligadas(r), ['Braço direito', 'Braço esquerdo', 'Perna direita', 'Perna esquerda']);
  assert.ok(r.cortes.filter((c) => c.ligado).every((c) => rep.cortes.get(c.id).solta));
});

test('cartoon boy numa peça: cabeça, tronco e 2 pernas; braços colados com aviso', async () => {
  const { r, rep, de } = await achar(await bonecoDoArquivo('cartoon boy 3d model(1).3mf'));
  assert.deepEqual(ligadas(r), ['Cabeça', 'Perna direita', 'Perna esquerda']);
  assert.ok(Math.abs(de('Cabeça').origem[2] - 109) < 3, 'no pescoço');
  assert.ok(r.avisos.some((x) => x.tipo === 'bracos'));
  assert.ok(r.cortes.every((c) => !c.ligado || rep.cortes.get(c.id).solta));
});

test('Patrick montado: cabeça, 2 braços e 2 pernas perto das emendas do Tripo', async () => {
  const { r, de } = await achar(await bonecoDoArquivo('tripo_convert_22b41b5c_fatiador.3mf'));
  assert.deepEqual(ligadas(r), ['Braço direito', 'Braço esquerdo', 'Cabeça', 'Perna direita', 'Perna esquerda']);
  // o meio das emendas originais (medido em 22/12/2026); o boneco tem ~190 mm
  perto(de('Perna esquerda').origem, [155, 128, 18], 6, 'perna esquerda');
  perto(de('Perna direita').origem, [109, 128, 18], 6, 'perna direita');
  perto(de('Braço direito').origem, [89, 128, 95], 6, 'braço direito');
  perto(de('Braço esquerdo').origem, [168, 132, 90], 12, 'braço esquerdo');
  perto(de('Cabeça').origem, [131, 127, 89], 20, 'cabeça');
});
