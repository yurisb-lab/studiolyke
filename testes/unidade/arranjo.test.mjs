// Contas de alinhar, encostar, distância, repetir e a outra metade (aba Criar, C1d e C3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { formasDoGrupo } from '../../js/base/formas3d/tabela.js';
import { FORMAS_COM_RISCO } from '../../js/oficina/ui/painel-criar.js';
import { alinhar, andarAte, distancias, emCirculo, emGrade, emLinha, grudarNaGrade, JEITOS_DE_ALINHAR, LADOS, lugarNaFace, outraMetade } from '../../js/oficina/nucleo/arranjo.js';

const andar = (c, d) => ({ min: c.min.map((x, e) => x + d[e]), max: c.max.map((x, e) => x + d[e]) });
const levar = (M, p) => [0, 1, 2].map((e) => p[0] * M[e] + p[1] * M[3 + e] + p[2] * M[6 + e] + M[9 + e]);
const perto = (a, b, texto) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-9, `${texto || ''} ${a} ≠ ${b}`));

const placa = { min: [10, 20, 0], max: [110, 80, 5] };
const furo = { min: [50, 50, -2], max: [55, 55, 8] };

test('toda forma da tabela tem desenho no botão', () => {
  assert.deepEqual([...FORMAS_COM_RISCO].sort(), ['volume', 'contorno', 'encaixe', 'ferragem', 'livre'].flatMap(formasDoGrupo).map((f) => f.id).sort());
});

test('alinhar e encostar: os 5 jeitos nas 3 direções', () => {
  for (const eixo of [0, 1, 2]) {
    const r = Object.fromEntries(JEITOS_DE_ALINHAR.map(([id]) => [id, andar(furo, alinhar(furo, placa, eixo, id))]));
    assert.equal(r.antes.max[eixo], placa.min[eixo]);
    assert.equal(r.inicio.min[eixo], placa.min[eixo]);
    assert.equal(r.meio.min[eixo] + r.meio.max[eixo], placa.min[eixo] + placa.max[eixo]);
    assert.equal(r.fim.max[eixo], placa.max[eixo]);
    assert.equal(r.depois.min[eixo], placa.max[eixo]);
    for (const outro of [0, 1, 2]) if (outro !== eixo) assert.equal(r.antes.min[outro], furo.min[outro], 'só anda na direção pedida');
  }
});

test('distância digitada vale exata dos 6 lados', () => {
  for (const { id } of LADOS) assert.equal(distancias(andar(furo, andarAte(furo, placa, id, 8)), placa)[id], 8);
});

test('placa de 100 × 60: a grade põe os 4 furos a 8 mm das bordas', () => {
  let c = andar(furo, andarAte(furo, placa, 'esquerda', 8));
  c = andar(c, andarAte(c, placa, 'frente', 8));
  const todos = [c, ...emGrade(2, 2, 100 - 16 - 5, 60 - 16 - 5).map((M) => andar(c, M.slice(9)))];
  assert.equal(todos.length, 4);
  for (const f of todos) {
    const d = distancias(f, placa);
    assert.equal(Math.min(d.esquerda, d.direita), 8);
    assert.equal(Math.min(d.frente, d.tras), 8);
  }
});

test('em linha e em círculo', () => {
  assert.deepEqual(emLinha(3, 'y', 7).map((M) => M.slice(9)), [[0, 7, 0], [0, 14, 0], [0, 21, 0]]);
  const volta = emCirculo(4, [100, 100]);
  assert.equal(volta.length, 3);
  [[100, 110, 3], [90, 100, 3], [100, 90, 3]].forEach((p, i) => perto(levar(volta[i], [110, 100, 3]), p, 'volta'));
});

test('outra metade: espelha na beira, com o vão no meio', () => {
  const direita = outraMetade(placa, 'direita');
  perto(levar(direita, [110, 20, 0]), [110, 20, 0], 'a beira fica no lugar');
  perto(levar(direita, [10, 30, 5]), [210, 30, 5]);
  perto(levar(outraMetade(placa, 'esquerda', 4), [10, 30, 5]), [6, 30, 5], 'vão de 4 mm');
});

test('forma na face: em pé para fora; o furo entra e passa 0,5 mm', () => {
  for (const n of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0.6, 0, 0.8]]) {
    const solido = lugarNaFace([5, 6, 7], n), vaza = lugarNaFace([5, 6, 7], n, { furo: true, altura: 10 });
    perto(levar(solido, [0, 0, 0]), [5, 6, 7]);
    perto(levar(solido, [0, 0, 10]), [5, 6, 7].map((x, e) => x + 10 * n[e]));
    perto(levar(vaza, [0, 0, 10]), [5, 6, 7].map((x, e) => x + 0.5 * n[e]));
    const [a, b, c] = [solido.slice(0, 3), solido.slice(3, 6), solido.slice(6, 9)];
    const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    assert.ok(Math.abs(det - 1) < 1e-9, 'só gira, não espelha');
  }
});

test('grade: o meio da peça cai no ponto', () => {
  perto(grudarNaGrade([12.3, 7.7], [1, 1], 5), [2.7, 2.3]);
  perto(grudarNaGrade([12.3, 7.7], [1.04, -1.06], 0.1), [1, -1.1]);
});
