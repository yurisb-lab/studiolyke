// Etapa 7.6 — deixar oco: parede escolhida, teto de dentro sem suporte, nervuras e furo embaixo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fechado, volume, idaEVolta } from '../cortar-boneco-comum.mjs';
import { bonecoSimples, bonecoDeOlhos, bonecoDoArquivo } from '../modelos-boneco.mjs';
import { biblioteca } from '../../js/base/bibliotecas.js';
import { corSimples } from '../../js/base/pintura.js';
import { criarMalha } from '../../js/base/malha.js';
import { MaisPerto } from '../../js/oficina/nucleo/fundir.js';
import { distanciaPontoTriangulo } from '../../js/oficina/nucleo/selecao.js';
import { distancias, acharVao } from '../../js/oficina/nucleo/oco.js';
import { deixarOco, verOco } from '../../js/oficina/ops/oco.js';

const maior = (m, f) => { for (let i = 0; i < m.posicoes.length; i++) m.posicoes[i] *= f; return m; };
/** Uma peça a partir de um sólido do manifold (apoiada em z = 0). */
function peca(s, nome = 'Peça') {
  const g = s.getMesh();
  return criarMalha({ posicoes: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: g.triVerts.length / 3, extrusora: 1 }] });
}
const W = () => biblioteca('manifold').Manifold;

/** Distância de um ponto à casca. */
function distanciaDe(mp, x, y, z) {
  const t = mp.mais(x, y, z);
  if (t < 0) return Infinity;
  const [a, b, c] = [0, 1, 2].map((k) => mp.tris[t * 3 + k] * 3), V = mp.V;
  return Math.sqrt(distanciaPontoTriangulo([x, y, z], V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2]));
}

/** Nenhum pedaço da grade cheia começa no ar: tudo o que é cheio tem cheio embaixo, a até um passo. */
function semTetoQueCai({ vao, dentro, n: [nx, ny, nz] }) {
  const A = nx * ny;
  let soltos = 0;
  for (let z = 2; z < nz - 1; z++) for (let q = nx + 1; q < A - nx - 1; q++) {
    const i = z * A + q;
    if (!dentro[i] || vao[i] || !vao[i - A]) continue; // só o teto de dentro
    let apoio = false;
    for (const d of [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1]) if (!vao[i - A + d]) { apoio = true; break; }
    if (!apoio) soltos++;
  }
  return soltos;
}
const faixas = (m, io = 0) => m.objetos[io].partes.map((p) => [p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos]);

test('distância exata na grade', () => {
  const n = [9, 8, 7], d = new Uint8Array(9 * 8 * 7).fill(1), fora = [[0, 0, 0], [8, 3, 6], [4, 7, 2]];
  for (const [x, y, z] of fora) d[z * 72 + y * 9 + x] = 0;
  const D = distancias(d, n);
  for (let z = 0; z < 7; z++) for (let y = 0; y < 8; y++) for (let x = 0; x < 9; x++) {
    const certo = Math.min(...fora.map((f) => Math.hypot(f[0] - x, f[1] - y, f[2] - z)));
    assert.ok(Math.abs(D[z * 72 + y * 9 + x] - certo) < 1e-4);
  }
});

test('caixa oca: parede pedida, telhado de 45°, furo embaixo e fechada', async () => {
  const cubo = W().cube([40, 30, 50]), m = peca(cubo), r = deixarOco(m, { objetos: [0], parede: 2, furo: 5 });
  assert.ok(fechado(m, m.objetos[0]));
  assert.equal(r.furos, 1);
  assert.equal(r.vaos, 1);
  // o vão: a caixa de dentro menos o telhado
  assert.ok(r.volume > 0.7 * 36 * 26 * 46 && r.volume < 36 * 26 * 46, String(r.volume));
  assert.ok(Math.abs(40 * 30 * 50 - volume(m, m.objetos[0]) - r.volume) < 100);
  // nenhum ponto de dentro a menos de 2 mm da casca (fora o furo)
  let perto = Infinity;
  for (let i = 0; i < m.posicoes.length; i += 3) {
    const [x, y, z] = m.posicoes.subarray(i, i + 3), d = Math.min(x, 40 - x, y, 30 - y, 50 - z, z);
    if (d > 0.01 && Math.hypot(x - 20, y - 15) > 6) perto = Math.min(perto, d);
  }
  assert.ok(perto >= 1.9 && perto < 2.6, `parede de ${perto}`);
  await idaEVolta(m);
});

test('o teto de dentro nunca começa no ar, com e sem nervuras', async () => {
  const cone = W().cylinder(40, 22, 14, 48), orelhas = W().union([cone, W().cylinder(30, 8, 6, 32).translate([-9, 0, 35]), W().cylinder(30, 8, 6, 32).translate([9, 0, 35])]);
  for (const [nome, m] of [['boneco', maior(bonecoSimples(), 1.5)], ['caixa larga', peca(W().cube([90, 70, 40]))], ['orelhas', peca(orelhas)], ['bola', peca(W().sphere(25, 64).translate([0, 0, 24]).trimByPlane([0, 0, 1], 0))]]) {
    for (const nervuras of [false, true]) {
      const v = acharVao(m.posicoes, m.indices, faixas(m), { parede: 1.6, nervuras, furo: 5 });
      assert.equal(semTetoQueCai(v), 0, `${nome}${nervuras ? ' com nervuras' : ''}`);
      assert.ok(v.volume > 500, `${nome}: ${v.volume}`);
    }
  }
});

test('nervuras: o vão continua ligado pelas passagens', () => {
  const m = peca(W().cube([90, 70, 40])), sem = acharVao(m.posicoes, m.indices, faixas(m), { parede: 2, furo: 5 }), com = acharVao(m.posicoes, m.indices, faixas(m), { parede: 2, nervuras: true, furo: 5 });
  assert.equal(com.vaos, 1, 'um vão só');
  assert.equal(com.furos.length, 1);
  assert.ok(com.volume > 0.5 * sem.volume, `${com.volume} de ${sem.volume}`);
  deixarOco(m, { objetos: [0], parede: 2, nervuras: true, furo: 5 });
  assert.ok(fechado(m, m.objetos[0]));
});

test('boneco pintado: a casca, a pintura e as cores de fora não mudam', async () => {
  const antes = maior(bonecoDeOlhos(), 1.4), m = maior(bonecoDeOlhos(), 1.4), conta = (x) => { const c = new Map(); for (let t = 0; t < x.indices.length / 3; t++) { const k = corSimples(x.pinturaCor, t); c.set(k, (c.get(k) || 0) + 1); } return c; };
  const a = conta(antes), r = deixarOco(m, { objetos: [0], parede: 2, furo: 5 }), b = conta(m);
  assert.ok(fechado(m, m.objetos[0]));
  for (const [c, n] of a) if (c > 0) assert.equal(b.get(c), n, `cor ${c}`);
  assert.ok(r.volume > 5000);
  // a parede, medida ponto a ponto até a casca de fora (as peças juntas numa só)
  const x = maior(bonecoDeOlhos(), 1.4), M = W(), casca = M.union(x.objetos[0].partes.map((p) => {
    const ids = new Map(), P = [], T = [];
    for (let i = p.primeiroTriangulo * 3; i < (p.primeiroTriangulo + p.numTriangulos) * 3; i++) { const v = x.indices[i]; if (!ids.has(v)) { ids.set(v, P.length / 3); P.push(...x.posicoes.subarray(v * 3, v * 3 + 3)); } T.push(ids.get(v)); }
    const malha = new (biblioteca('manifold').Mesh)({ numProp: 3, vertProperties: Float32Array.from(P), triVerts: Uint32Array.from(T) });
    malha.merge();
    return new M(malha);
  })).getMesh();
  const mp = new MaisPerto(casca.vertProperties, casca.triVerts), { pos } = verOco(x, { objetos: [0], parede: 2, furo: 0 });
  let menor = Infinity;
  for (let i = 0; i < pos.length; i += 27) menor = Math.min(menor, distanciaDe(mp, pos[i], pos[i + 1], pos[i + 2]));
  assert.ok(menor > 1.8 && menor < 2.5, `parede de ${menor}`);
  await idaEVolta(m);
});

test('boneco de verdade: oco, com furo embaixo e fechado', async () => {
  const m = await bonecoDoArquivo('Menino_da_maca_sem_AMS.3mf'), r = deixarOco(m, { objetos: [0], parede: 2, furo: 5 });
  assert.ok(fechado(m, m.objetos[0]));
  assert.ok(r.volume > 0.2 * r.peca, JSON.stringify(r));
});

test('peça fina: recusa com um texto claro', () => {
  assert.throws(() => deixarOco(peca(W().cube([40, 40, 3])), { objetos: [0], parede: 2, furo: 5 }), /fina demais/);
});

test('várias peças: a fina vira aviso e as outras saem', () => {
  const m = peca(W().cube([40, 40, 40]), 'Cubo'), f = peca(W().cube([40, 40, 3]).translate([60, 0, 0]), 'Placa'), n = m.posicoes.length / 3, t = m.indices.length / 3;
  const dois = criarMalha({ posicoes: Float32Array.from([...m.posicoes, ...f.posicoes]), indices: Uint32Array.from([...m.indices, ...f.indices.map((v) => v + n)]), objetos: [{ nome: 'Cubo', primeiroTriangulo: 0, numTriangulos: t, extrusora: 1 }, { nome: 'Placa', primeiroTriangulo: t, numTriangulos: f.indices.length / 3, extrusora: 1 }] });
  const r = deixarOco(dois, { objetos: [0, 1], parede: 2, nervuras: true, furo: 5 });
  assert.equal(r.pecas, 1);
  assert.match(r.avisos.join(' '), /Placa: .*fina demais/);
  for (const o of dois.objetos) assert.ok(fechado(dois, o), o.nome);
  assert.equal(dois.objetos[1].numTriangulos, f.indices.length / 3);
});

test('oca duas vezes: recusa', () => {
  const m = peca(W().cylinder(120, 10, 10, 48));
  deixarOco(m, { objetos: [0], parede: 2, furo: 0 });
  assert.throws(() => deixarOco(m, { objetos: [0], parede: 2, furo: 0 }), /já está oca/);
});
