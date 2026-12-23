// Etapa 2.10b — encaixar peças separadas no formato da peça.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import Manifold from 'manifold-3d';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { corSimples } from '../../js/base/pintura.js';
import { folha, pintarPorRegiao } from '../../js/base/io/pintura-bambu.js';
import { acharEncontros, posicoesDeMontagem, pecasDaMalha } from '../../js/oficina/nucleo/encontros.js';
import { encaixarAsPecas, paramsDoEncaixe } from '../../js/oficina/ops/encaixar-pecas.js';
import { paraManifold } from '../../js/oficina/ops/booleana.js';
import { htmlEncontros } from '../../js/oficina/ui/painel-encontros.js';
import { escolhaDe } from '../../js/oficina/nucleo/encontros-escolha.js';
import { carregarTodas, operacao, aplicarReceitas } from '../../js/oficina/operacoes.js';
import { caixa, cano, bola, modelo } from '../modelos-encontros.mjs';

const wasm = await Manifold();
wasm.setup();
registrarBiblioteca('manifold', wasm);
await carregarTodas();
const MODELOS = join(dirname(fileURLToPath(import.meta.url)), '..', 'modelos');
const FOLGA = 0.15;

/** A receita que a tela montaria: o aconselhado em cada encontro. */
function receita(r, quais = () => true, muda = {}) {
  const s = { analise: r, trocados: new Set(), escolhas: new Map() }, de = (i) => [r.pecas[i].objeto, r.pecas[i].parte];
  return {
    folga: FOLGA, montagem: r.montagem,
    pares: r.encontros.filter(quais).flatMap((e) => {
      const c = escolhaDe(s, e), outro = e.filho === e.a ? e.b : e.a;
      return c.modo === 'nenhum' ? [] : [{ entra: de(e.filho), recebe: de(outro), modo: c.modo, direcao: e.medidas[e.filho].direcao, ...muda }];
    }),
  };
}

/** As peças como sólidos, na posição montada. */
function solidos(m) {
  const V = posicoesDeMontagem(m);
  return pecasDaMalha(m, V).map((q) => {
    const e = paraManifold(wasm, { P0: m.posicoes, nV0: m.posicoes.length / 3 }, m.indices.subarray(q.t0 * 3, q.t1 * 3), q.t1 - q.t0);
    if (!q.T) return e.m;
    const { R, t } = q.T;
    return e.m.transform([R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, ...t, 1]);
  });
}
const junto = (a, b) => a.intersect(b).volume();
const bonecoSimples = () => modelo([['Corpo', caixa([0, 0, 0], [30, 30, 20])], ['Braço', cano([15, 15], 4, 10, 40)]]);
const perto = (a, b, tol, texto) => assert.ok(Math.abs(a - b) <= tol, `${texto}: ${a} (esperado ${b} ± ${tol})`);

test('braço enterrado: fecha, não se atravessa, folga certa e sai reto', () => {
  const m = bonecoSimples(), r = acharEncontros(m);
  const info = encaixarAsPecas(m, receita(r));
  assert.equal(info.feitos, 1);
  assert.deepEqual(info.avisos, []);
  const [corpo, braco] = solidos(m); // (paraManifold recusa malha aberta)
  assert.equal(junto(corpo, braco), 0);
  perto(corpo.minGap(braco, 2), FOLGA, 0.05, 'a menor folga');
  perto(info.encontros[0].folga, FOLGA, 0.02, 'a folga medida');
  // para a saída nada bate, em nenhum ponto do caminho; de lado bate
  for (const z of [0.5, 2, 5, 9]) assert.equal(junto(corpo, braco.translate([0, 0, z])), 0, `saindo ${z} mm`);
  assert.ok(junto(corpo, braco.translate([0.6, 0, 0])) > 1);
  // a raiz afina para dentro; fora do corpo o braço é o de antes
  const largura = (z) => braco.slice(z).area();
  assert.ok(largura(10.9) < largura(18) - 5, `${largura(10.9)} < ${largura(18)}`);
  perto(largura(25), largura(39), 1e-3, 'fora do corpo');
  // lugar da cola: mais fundo que só a folga
  const buraco = 20 * 900 - corpo.volume(), raiz = braco.trimByPlane([0, 0, -1], -20).volume();
  assert.ok(buraco > raiz + 40, `buraco ${buraco}, raiz ${raiz}`);
});

test('chanfro: abre a boca; sem ele, a boca só tem a folga', () => {
  const area = (chanfro) => { const m = bonecoSimples(); encaixarAsPecas(m, { ...receita(acharEncontros(m)), chanfro }); return 900 - solidos(m)[0].slice(19.95).area(); };
  const com = area(true), sem = area(false);
  perto(sem, Math.PI * 4.15 ** 2, 1, 'só a folga');
  assert.ok(com > sem + 5, `com chanfro ${com}, sem ${sem}`);
});

test('profundidade: a raiz para onde foi pedido e o corpo fica inteiro abaixo dela', () => {
  const m = bonecoSimples();
  encaixarAsPecas(m, receita(acharEncontros(m), undefined, { profundidade: 5 }));
  const [corpo, braco] = solidos(m);
  perto(braco.boundingBox().min[2], 15, 0.1, 'ponta da raiz');
  perto(corpo.slice(13).area(), 900, 1e-3, 'corpo maciço embaixo');
  assert.equal(junto(corpo, braco), 0);
});

test('peça já assentada, sem folga: só a de fora muda, e a segunda vez não aconselha de novo', () => {
  // um bloco com um poço, e outro bloco assentado nele, face com face
  const poco = wasm.Manifold.cube([30, 30, 20]).subtract(wasm.Manifold.cube([10, 10, 10]).translate([10, 10, 12])).getMesh();
  const m = modelo([['Poço', { posicoes: Float64Array.from(poco.vertProperties), indices: Uint32Array.from(poco.triVerts) }], ['Bloco', caixa([10, 10, 12], [20, 20, 40])]]);
  const r = acharEncontros(m);
  assert.equal(r.encontros[0].tipo, 'encosta');
  const antes = solidos(m)[1].volume();
  const info = encaixarAsPecas(m, receita(r));
  const [fora, bloco] = solidos(m);
  assert.equal(info.encontros[0].afinou, false);
  perto(bloco.volume(), antes, 1e-3, 'o bloco é o mesmo');
  perto(fora.minGap(bloco, 2), FOLGA, 0.05, 'a menor folga');
  const r2 = acharEncontros(m);
  assert.deepEqual(receita(r2).pares, [], 'já tem folga');
  assert.match(htmlEncontros({ encontros: { analise: r2, trocados: new Set(), escolhas: new Map(), ver: null } }), /já encaixada/);
});

test('peça que não sai reto fica como estava, com o motivo', () => {
  const m = modelo([['Corpo', caixa([0, 0, 0], [40, 40, 40])], ['Bola', bola([20, 20, 30], 12)]]);
  const r = acharEncontros(m), e = r.encontros[0];
  assert.equal(escolhaDe({ analise: r, trocados: new Set(), escolhas: new Map() }, e).modo, 'nenhum', 'presa: não aconselha');
  // um gancho: a peça tem um ressalto que passa por baixo do corpo
  const g = wasm.Manifold.union([wasm.Manifold.cube([6, 6, 30]).translate([12, 12, 10]), wasm.Manifold.cube([6, 30, 4]).translate([12, 12, -6]), wasm.Manifold.cube([6, 4, 50]).translate([12, 38, -6])]).getMesh();
  const h = modelo([['Corpo', caixa([0, 0, 0], [30, 30, 20])], ['Gancho', { posicoes: Float64Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }]]);
  const antes = [h.posicoes.slice(), h.indices.slice()];
  assert.throws(() => encaixarAsPecas(h, { folga: FOLGA, pares: [{ entra: [1, 0], recebe: [0, 0], direcao: [0, 0, 1] }] }), /não sai reto/);
  assert.deepEqual([h.posicoes, h.indices], antes, 'o modelo não mudou');
});

test('peça aberta: recusa e não muda nada', () => {
  const c = caixa([0, 0, 0], [30, 30, 20]);
  c.indices = c.indices.slice(6);
  const m = modelo([['Corpo', c], ['Braço', cano([15, 15], 4, 10, 40)]]);
  const antes = m.indices.slice(), r = acharEncontros(m);
  assert.deepEqual(receita(r).pares, []);
  assert.throws(() => encaixarAsPecas(m, { folga: FOLGA, pares: [{ entra: [1, 0], recebe: [0, 0], direcao: [0, 0, 1] }] }), /não é fechada/);
  assert.deepEqual(m.indices, antes);
});

/** Área de cada cor na pele da peça, só com z acima de "zMin" (pedaços da pintura fina ficam de fora). */
function coresAcima(m, io, zMin) {
  const o = m.objetos[io], P = m.posicoes, I = m.indices, r = {};
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => I[t * 3 + k] * 3);
    if (Math.min(P[a + 2], P[b + 2], P[c + 2]) < zMin) continue;
    const e = m.pinturaCor ? corSimples(m.pinturaCor, t) : 0;
    const u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), v = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
    r[e] = (r[e] || 0) + Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return r;
}

test('cores: a pintura continua igual, também a fina no triângulo cortado; receita e 3MF ida e volta', async () => {
  const pintado = () => {
    const m = bonecoSimples(), P = m.posicoes, I = m.indices, cods = [], ini = [];
    for (let t = 0; t < I.length / 3; t++) {
      ini.push(cods.length);
      const q = [0, 1, 2].map((k) => [0, 1, 2].map((e) => P[I[t * 3 + k] * 3 + e]));
      // corpo: metade de cima (x > 15) no filamento 3, num triângulo só com pintura fina; braço: 2
      const c = t < 12 ? pintarPorRegiao(...q, (x) => (x > 15 ? 3 : 0), 5, 2) : folha(2);
      cods.push(...c);
    }
    ini.push(cods.length);
    m.pinturaCor = { codigos: Uint8Array.from(cods), inicio: Uint32Array.from(ini), resumo: null };
    return m;
  };
  const m = pintado(), p = receita(acharEncontros(m));
  const antes = coresAcima(m, 1, 20.5);
  encaixarAsPecas(m, p);
  const depois = coresAcima(m, 1, 20.5);
  // (o cilindro é feito de triângulos compridos: os de fora do corpo são refeitos na mesma cor)
  assert.deepEqual(Object.keys(depois), ['2']);
  assert.ok(Object.keys(antes).every((k) => k === '2'));
  // o tampo do corpo (z = 20) foi cortado: a divisa das cores continua em x = 15
  const { pedacos } = await import('../../js/base/io/pintura-bambu.js');
  const area = { 0: 0, 3: 0 };
  let errado = 0;
  const o = m.objetos[0];
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const q = [0, 1, 2].map((k) => [0, 1, 2].map((e) => m.posicoes[m.indices[t * 3 + k] * 3 + e]));
    if (q.some((v) => v[2] < 19.999)) continue;
    const conta = (e, ax, ay, az, bx, by, bz, cx, cy) => {
      const a = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2, x = (ax + bx + cx) / 3;
      area[e] += a;
      if ((x > 15.8 && e !== 3) || (x < 14.2 && e !== 0)) errado += a;
    };
    // (triângulo sem código nenhum = sem pintura)
    const i0 = m.pinturaCor.inicio[t], i1 = m.pinturaCor.inicio[t + 1];
    if (i0 === i1) conta(0, ...q.flat());
    else pedacos(m.pinturaCor.codigos, i0, i1, ...q, conta);
  }
  perto(area[3], area[0], 25, 'metade de cada cor');
  assert.ok(errado < 6, `fora do lugar: ${errado} mm²`);
  // a mesma receita pelo histórico dá a mesma malha
  const outro = pintado(), res = aplicarReceitas(outro, [{ tipo: 'encaixar-pecas', params: p }]);
  assert.deepEqual(res.falhas, []);
  assert.deepEqual(outro.posicoes, m.posicoes);
  assert.deepEqual(outro.pinturaCor.codigos, m.pinturaCor.codigos);
  assert.match(operacao('encaixar-pecas').rotulo(p), /1 encaixe, folga 0,15 mm/);
  // 3MF
  const g = await gravar3mf(m);
  const lido = await ler3mf(new Uint8Array(await new Blob(g.pedacos).arrayBuffer()), JSZip);
  assert.equal(lido.indices.length, m.indices.length);
  assert.equal(junto(...solidos(lido)), 0);
});

test('receita: limites e valores que faltam', () => {
  const p = paramsDoEncaixe({ folga: 9, pares: [{ entra: ['1', 0], recebe: [0, 0], direcao: [0, 0, 5], profundidade: 0.5 }] });
  assert.equal(p.folga, 0.5);
  assert.deepEqual(p.pares[0], { entra: [1, 0], recebe: [0, 0], modo: 'formato', direcao: [0, 0, 1], profundidade: 2 });
  assert.equal(paramsDoEncaixe({}).folga, FOLGA);
  assert.throws(() => encaixarAsPecas(bonecoSimples(), { pares: [] }), /Nenhum encontro/);
});

test('Patrick (espalhado nas placas): braço na manga e pernas no calção', async () => {
  const m = await ler3mf(new Uint8Array(readFileSync(join(MODELOS, 'tripo_convert_22b41b5c_fatiador.3mf'))), JSZip);
  const r = acharEncontros(m);
  const nome = (e) => `${e.filho}>${e.filho === e.a ? e.b : e.a}`;
  const quais = ['1>10', '2>4', '3>4']; // braço na manga (se atravessam) e pernas (assentadas)
  const p = receita(r, (e) => quais.includes(nome(e)));
  assert.equal(p.pares.length, 3);
  const cores = m.pinturaCor.codigos.length;
  const info = encaixarAsPecas(m, p);
  assert.equal(info.feitos, 3, info.avisos.join(' '));
  // a manga (2.10c): a raiz recua e sobra parede; fina, só a beirada junto da emenda
  assert.ok(info.encontros[0].recuou && info.encontros.every((e) => e.fina < 5), JSON.stringify(info.encontros));
  assert.ok(!info.avisos.some((a) => /lasca|pedaço|a parede em volta/.test(a)), info.avisos.join(' '));
  for (const e of info.encontros) {
    perto(e.folga, FOLGA, 0.05, `folga de ${e.entra}`);
    perto(e.folgaMin, FOLGA, 0.05, `menor folga de ${e.entra}`);
  }
  const s = solidos(m);
  for (const [a, b] of [[1, 10], [2, 4], [3, 4]]) assert.ok(junto(s[a], s[b]) < 0.01, `${a} e ${b} não se atravessam`);
  assert.ok(m.pinturaCor.codigos.length > cores * 0.9, 'a pintura continua');
});
