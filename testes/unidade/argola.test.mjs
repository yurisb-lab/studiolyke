// Argola que nasce da peça e furo para o cordão.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fechado, volume, idaEVolta } from '../cortar-boneco-comum.mjs'; // (liga o manifold e o earcut)
import { criarMalha } from '../../js/base/malha.js';
import { garantirEstrutura } from '../../js/base/projeto.js';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';
import { lugarDaArgola, medirFuro } from '../../js/oficina/nucleo/argola.js';
import { bandeira, placa } from '../modelos-marchetaria.mjs';
import { esferaFechada, pintada } from '../modelos-recorte.mjs';

await carregarOperacoes(['argola']);
const op = operacaoPronta('argola');
const lisa = (geo) => { const m = criarMalha({ ...geo, objetos: [{ nome: 'Peça', primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3 }] }); garantirEstrutura(m); return m; };
const faixaZ = (m, p, e = 2) => { let a = Infinity, b = -Infinity; for (let i = p.primeiroTriangulo * 3; i < (p.primeiroTriangulo + p.numTriangulos) * 3; i++) { const z = m.posicoes[m.indices[i] * 3 + e]; a = Math.min(a, z); b = Math.max(b, z); } return [a, b]; };

test('argola no alto de uma bola: de pé, presa, fechada, sem mexer na bola', async () => {
  const m = pintada(esferaFechada(20), () => 0), n = m.indices.length, v0 = volume(m, m.objetos[0]);
  const r = op.aplicar(m, { ponto: [0, 0, 40], normal: [0, 0, 1], furo: 4, parede: 2, espessura: 3, filamento: 2, nome: 'Bola' }).info;
  const [corpo, a] = m.objetos[0].partes;
  assert.ok(fechado(m, a) && fechado(m, corpo) && corpo.numTriangulos === n / 3 && Math.abs(volume(m, corpo) - v0) < 1e-6);
  assert.equal(a.extrusora, 2);
  const [z0, z1] = faixaZ(m, a), [x0, x1] = faixaZ(m, a, 0), [y0, y1] = faixaZ(m, a, 1);
  assert.ok(Math.abs(z1 - 46.8) < 0.05 && z0 > 39 && Math.abs(x1 - x0 - 8) < 0.05 && Math.abs(y1 - y0 - 3) < 1e-3, `${[x0, x1, y0, y1, z0, z1]}`);
  assert.deepEqual(r.avisos, []);
  await idaEVolta(m);
});

test('argola na lateral da placa: deitada e assentada na mesa', () => {
  const m = lisa(placa(60, 40, 5, 12, 8)), l = lugarDaArgola(m, { ponto: [30, 40, 2], normal: [0, 1, 0] }, [0, m.indices.length / 3]);
  assert.ok(l.deitada && !l.noAr && Math.abs(l.centro[2] - 1.5) < 1e-9);
  const r = op.aplicar(m, { ponto: [30, 40, 2], normal: [0, 1, 0], furo: 4, parede: 2, espessura: 3 }).info, a = m.objetos[0].partes[1];
  assert.ok(fechado(m, a) && !r.avisos.length);
  assert.deepEqual(faixaZ(m, a).map((z) => Math.round(z * 1000) / 1000 + 0), [0, 3]);
  const [y0, y1] = faixaZ(m, a, 1);
  assert.ok(Math.abs(y0 - 40) < 1e-3 && Math.abs(y1 - 46.8) < 0.02);
});

test('argola alta na lateral avisa que fica no ar; parede nunca abaixo de 1,2 mm', () => {
  const m = lisa(placa(60, 40, 20, 12, 8)), r = op.aplicar(m, { ponto: [30, 40, 15], normal: [0, 1, 0], furo: 4, parede: 0.3, espessura: 3 }).info;
  assert.match(r.avisos.join(), /no ar/);
  const [x0, x1] = faixaZ(m, m.objetos[0].partes[1], 0);
  assert.ok(Math.abs(x1 - x0 - (4 + 2.4)) < 0.05, `${x1 - x0}`);
});

test('furo na placa pintada: atravessa, fechado, pintura de volta; perto da borda recusa', async () => {
  const m = bandeira(), v0 = volume(m, m.objetos[0]), p = { ponto: [5, 35, 5], normal: [0, 0, 1], modo: 'furo', furo: 4 };
  const f = medirFuro(m, p, [0, m.indices.length / 3]);
  assert.ok(Math.abs(f.espessura - 5) < 1e-6 && f.fora === 0);
  op.aplicar(m, p);
  assert.ok(fechado(m, m.objetos[0]) && m.objetos[0].partes.length === 1);
  assert.ok(Math.abs(v0 - volume(m, m.objetos[0]) - Math.PI * 4 * 5) < 0.5);
  await idaEVolta(m);
  const n = bandeira(), t = n.indices.length;
  assert.throws(() => op.aplicar(n, { ...p, ponto: [2.5, 35, 5] }), /perto demais da borda/);
  assert.equal(n.indices.length, t);
});

test('furo na bola: a boca e a saída acompanham a curva', () => {
  const m = lisa(esferaFechada(20)), v0 = volume(m, m.objetos[0]);
  op.aplicar(m, { ponto: [0, 0, 40], normal: [0, 0, 1], modo: 'furo', furo: 6 });
  assert.ok(fechado(m, m.objetos[0]));
  assert.ok(Math.abs(v0 - volume(m, m.objetos[0]) - Math.PI * 9 * 39.8) < 8, `${v0 - volume(m, m.objetos[0])}`);
});
