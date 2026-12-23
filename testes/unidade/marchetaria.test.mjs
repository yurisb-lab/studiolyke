// Bloco 3.5: marchetaria (a pintura de uma face plana vira peças que se encaixam na base).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { fechado, volume } from '../cortar-boneco-comum.mjs'; // (liga o manifold e o earcut)
import { biblioteca } from '../../js/base/bibliotecas.js';
import { filamentoDaParte } from '../../js/base/projeto.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { corPrincipal } from '../../js/oficina/nucleo/selecao.js';
import { acharFaces, MOTIVOS } from '../../js/oficina/nucleo/marchetaria.js';
import { acharDetalhes } from '../../js/oficina/nucleo/detalhes.js';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';
import { pintada, esferaFechada, corDaCara } from '../modelos-recorte.mjs';
import { comoGastarMenos } from '../../js/oficina/nucleo/economia.js';
import { medirPurga } from '../../js/oficina/nucleo/purga.js';
import { caixaDoObjeto, origemPlaca } from '../../js/base/placas.js';
import { placa, bandeira, corDaBandeira, deformar } from '../modelos-marchetaria.mjs';

await carregarOperacoes(['marchetaria']);
const op = operacaoPronta('marchetaria'), wasm = biblioteca('manifold');
const receita = (f, mais = {}) => ({ ponto: f.ponto, normal: f.normal, altura: f.altura, base: f.base, folga: 0.15, ...mais });
const cores = (m, o) => { const s = new Set(); for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) s.add(corPrincipal(m.pinturaCor || null, t, filamentoDaParte(o.partes[0], o))); return [...s].sort(); };
const tudoFechado = (m) => assert.deepEqual(m.objetos.filter((o) => !fechado(m, o)).map((o) => o.nome), []);

/** Os sólidos com as peças de volta no lugar delas (desfaz o giro para a placa). */
function montados(m, info) {
  return m.objetos.map((o) => {
    const x = info.pecas.find((q) => q.nome === o.nome), G = x && x.giro, P = Float32Array.from(m.posicoes);
    if (G) for (let i = o.primeiroTriangulo * 3; i < (o.primeiroTriangulo + o.numTriangulos) * 3; i++) {
      const v = m.indices[i] * 3, q = [0, 1, 2].map((e) => m.posicoes[v + e] - G[9 + e]);
      for (let e = 0; e < 3; e++) P[v + e] = G[e * 3] * q[0] + G[e * 3 + 1] * q[1] + G[e * 3 + 2] * q[2];
    }
    const mesh = new wasm.Mesh({ numProp: 3, vertProperties: P, triVerts: m.indices.slice(o.primeiroTriangulo * 3, (o.primeiroTriangulo + o.numTriangulos) * 3) });
    mesh.merge();
    return new wasm.Manifold(mesh);
  });
}
/** Menor distância entre os sólidos, dois a dois (as peças não podem se atravessar). */
function folgas(solidos) {
  const r = [];
  for (let i = 0; i < solidos.length; i++) for (let j = 0; j < i; j++) {
    assert.ok(solidos[i].intersect(solidos[j]).volume() < 1e-3, `${i} atravessa ${j}`);
    r.push(solidos[i].minGap(solidos[j], 5));
  }
  return r;
}

test('achar: a face de cima, as cores, a base sugerida e quanto pode entrar', () => {
  const m = bandeira(), antes = m.posicoes.slice(), { faces } = acharFaces(m);
  assert.equal(faces.length, 1);
  const f = faces[0];
  assert.equal(f.motivo, '');
  assert.deepEqual(f.normal, [0, 0, 1]);
  assert.deepEqual(f.cores.map((c) => c.cor), [1, 2, 3]);
  assert.equal(f.base, 1); // a cor dos lados
  assert.ok(Math.abs(f.area - 2400) < 1 && f.profundidade === 3.5 && !f.lados);
  assert.deepEqual(m.posicoes, antes);
});

test('cores encostadas e na beirada: 3 peças e a base, fechadas, com a folga entre todas', () => {
  const m = bandeira(), v0 = volume(m, m.objetos[0].partes[0]), f = acharFaces(m).faces[0];
  const { info } = op.aplicar(m, receita(f));
  assert.equal(info.pecas.length, 3);
  assert.deepEqual(info.pecas.map((x) => x.filamento).sort(), [2, 2, 3]);
  tudoFechado(m);
  for (const x of m.objetos.slice(1)) assert.equal(cores(m, x).length, 1, x.nome);
  assert.deepEqual(cores(m, m.objetos[0]), [1, 3]); // o traço de 0,6 mm fica pintado
  assert.ok(info.avisos.some((a) => /menos de 1 mm/.test(a)), info.avisos.join());
  const s = montados(m, info), d = folgas(s);
  assert.ok(Math.min(...d) > 0.08 && Math.min(...d) < 0.16, d.join());
  // o que some é só a folga e a cola: a base e as peças quase somam a placa
  const soma = m.objetos.reduce((a, o) => a + volume(m, o.partes[0]), 0);
  assert.ok(soma < v0 && soma > 0.97 * v0, `${soma} de ${v0}`);
  // na beirada, as peças levam a lateral: chegam até x = 0 e x = 60
  const caixa = s[info.pecas.findIndex((x) => x.volume === Math.max(...info.pecas.map((y) => y.volume))) + 1].boundingBox();
  assert.ok(caixa.min[0] < 0.01 && caixa.max[0] > 59.99 && caixa.min[1] < 0.01, JSON.stringify(caixa));
});

test('base de uma cor só: nada pintado sobra; e o 3MF vai e volta', async () => {
  const lados = corDaBandeira(5), m = bandeira(5, (x, y, z) => (z < 4.999 && z > 0.01 && y < 5 ? 2 : lados(x, y, z))), f = acharFaces(m).faces[0];
  assert.ok(f.lados);
  const { info } = op.aplicar(m, receita(f, { umaCor: true }));
  assert.deepEqual(cores(m, m.objetos[0]), [1]);
  tudoFechado(m);
  const r = await gravar3mf(m), v = await ler3mf(Buffer.concat(r.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length))), JSZip);
  assert.equal(v.objetos.length, 1 + info.pecas.length);
  assert.deepEqual(v.objetos.map((o) => cores(v, o).join()), m.objetos.map((o) => cores(m, o).join()));
});

test('outra cor na base: o branco vira peça, com o círculo furando ele', () => {
  const m = bandeira(), f = acharFaces(m).faces[0], { info } = op.aplicar(m, receita(f, { base: 3 }));
  assert.ok(info.pecas.some((x) => x.filamento === 1));
  tudoFechado(m);
  folgas(montados(m, info));
});

test('beirada chanfrada, relevo de 0,8 mm e face em pé também saem', () => {
  const quina = deformar(placa(), ([x, y, z]) => (z > 1 && (x === 0 || y === 0 || x === 60 || y === 40) ? [x, y, 4] : [x, y, z]));
  const relevo = deformar(placa(), ([x, y, z]) => (z > 1 && Math.hypot(x - 20, y - 29) < 6 ? [x, y, 5.8] : [x, y, z]));
  const pe = deformar(placa(), ([x, y, z]) => [x, -z, y]); // a face olha para −y
  const cor = corDaBandeira(3.9);
  for (const [nome, geo, corDe] of [['chanfro', quina, cor], ['relevo', relevo, cor], ['em pé', pe, (x, y, z) => cor(x, z, -y)]]) {
    const m = pintada(geo, corDe, 3), f = acharFaces(m).faces[0];
    assert.ok(f && !f.motivo, `${nome}: ${f && f.motivo}`);
    const { info } = op.aplicar(m, receita(f));
    assert.equal(info.pecas.length, 3, nome);
    tudoFechado(m);
    folgas(montados(m, info));
  }
});

test('peça fina: entra menos e avisa; fina demais: não dá', () => {
  const m = bandeira(2.8), f = acharFaces(m).faces[0];
  assert.equal(f.profundidade, 1.5);
  const { info } = op.aplicar(m, receita(f, { profundidade: 3 }));
  assert.equal(info.profundidade, 1.5);
  assert.ok(info.avisos.some((a) => /fina/.test(a)));
  const fina = bandeira(2), g = acharFaces(fina).faces[0], antes = fina.indices.length;
  assert.equal(g.motivo, MOTIVOS.fina);
  assert.throws(() => op.aplicar(fina, receita(g)), /fina/);
  assert.equal(fina.indices.length, antes);
});

test('superfície curva não entra: ali vale o Destacar detalhe', () => {
  const m = pintada(esferaFechada(20, 128, 96), corDaCara, 3);
  assert.deepEqual(acharFaces(m).faces.filter((f) => !f.motivo), []);
  assert.ok(acharDetalhes(m).detalhes.length > 0);
});

/** Toda peça dentro da placa dela, sem encostar em outra. */
function placasCertas(m) {
  assert.deepEqual(m.placas.flatMap((p) => p.objetos).sort((a, b) => a - b), m.objetos.map((_, i) => i));
  m.placas.forEach((p, ip) => {
    const o = origemPlaca(ip, m.placas.length), cx = p.objetos.map((io) => caixaDoObjeto(m, io));
    cx.forEach((c, i) => {
      assert.ok(c.min[0] >= o[0] && c.min[1] >= o[1] && c.max[0] <= o[0] + 256 && c.max[1] <= o[1] + 256 && Math.abs(c.min[2]) < 1e-3, `placa ${ip + 1}: ${m.objetos[p.objetos[i]].nome}`);
      for (const d of cx.slice(0, i)) assert.ok(c.min[0] > d.max[0] || d.min[0] > c.max[0] || c.min[1] > d.max[1] || d.min[1] > c.max[1], `placa ${ip + 1}: peças juntas`);
    });
  });
}

test('uma placa para cada cor: a purga some, e a Purga já sugere a marchetaria', () => {
  const m = bandeira();
  m.placas = [{ id: 1, nome: '', objetos: [0], config: [] }];
  const antes = medirPurga(m).gramas, dica = comoGastarMenos(m, 0).opcoes.find((o) => o.tipo === 'marchetaria');
  assert.ok(antes > 2 && dica && dica.objeto === 0 && dica.cores === 3, JSON.stringify(dica));
  assert.ok(dica.economia > 0.95 * antes, `${dica.economia} de ${antes}`);
  const { info } = op.aplicar(m, receita(acharFaces(m).faces[0], { umaCor: true, placas: true }));
  assert.equal(info.placas, 2);
  assert.deepEqual(m.placas.map((p) => [...new Set(p.objetos.map((io) => filamentoDaParte(m.objetos[io].partes[0], m.objetos[io])))].join()), ['1', '3', '2']);
  placasCertas(m);
  assert.equal(medirPurga(m).gramas, 0);
});

test('placa de 200 mm com muitas peças: nada fica por cima de nada', () => {
  const m = pintada(placa(200, 200, 5, 80, 80), (x, y, z) => (z < 4.99 ? 0 : Math.abs((x % 50) - 25) < 20 ? 2 : 0), 2);
  const { info } = op.aplicar(m, receita(acharFaces(m).faces[0], { placas: true }));
  assert.equal(info.pecas.length, 4);
  tudoFechado(m);
  placasCertas(m);
});

test('a face que não está mais lá dá erro com explicação', () => {
  const m = bandeira(), f = acharFaces(m).faces[0];
  assert.throws(() => op.aplicar(m, receita(f, { ponto: [30, 20, 60] })), /não está mais na peça/);
  assert.throws(() => op.aplicar(m, {}), /Escolha a face/);
});
