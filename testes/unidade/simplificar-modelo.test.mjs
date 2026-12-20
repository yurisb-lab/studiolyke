// Etapa 2.9a — simplificar a qualquer hora: chega perto do alvo, a forma não muda mais
// que o "pode mudar até", a malha continua fechada, a pintura (e a linha entre as cores)
// fica no lugar, a cor do modelo vai junto, só as peças escolhidas mudam, a receita
// refaz igual e o 3MF vai e volta. Também no modelo grande do Tripo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { MeshoptSimplifier } from 'meshoptimizer';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { criarMalha, caixaDaMalha } from '../../js/base/malha.js';
import { atualizarResumo } from '../../js/base/pintura.js';
import { folha } from '../../js/base/io/pintura-bambu.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { lerGltf } from '../../js/base/io/gltf.js';
import { simplificarModelo, ErroSimplificar } from '../../js/oficina/ops/simplificar.js';
import { aplicarReceitas, operacao, carregarTodas } from '../../js/oficina/operacoes.js';
import { esfera } from '../gerar-modelos.mjs';
import { lerPng } from '../png.mjs';
import * as MC from '../modelos-cor.mjs';

await carregarTodas();
registrarBiblioteca('earcut', earcut);
await MeshoptSimplifier.ready;
registrarBiblioteca('meshopt', MeshoptSimplifier);

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TRIPO = join(RAIZ, 'testes', 'modelos', 'tripo_convert_22b41b5c_fatiador.3mf');

/** Arestas com uma face só ou com mais de duas (0 = malha fechada e sem leque). */
function arestasRuins(m) {
  const I = m.indices, conta = new Map();
  for (let t = 0; t < I.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const a = I[t * 3 + k], b = I[t * 3 + (k + 1) % 3];
      const c = a < b ? `${a},${b}` : `${b},${a}`;
      conta.set(c, (conta.get(c) || 0) + 1);
    }
  }
  let ruins = 0;
  for (const n of conta.values()) if (n !== 2) ruins++;
  return ruins;
}

/** Área de cada cor da pintura (somando as partes). */
function areasDaPintura(m) {
  const r = atualizarResumo(m);
  const s = new Array(19).fill(0);
  for (const p of r.partes) p.areas.forEach((a, i) => { s[i] += a; });
  return s;
}

/** Duas esferas (objetos A e B), a de cima com o hemisfério norte pintado no filamento 2. */
function duasEsferas({ pintar = true } = {}) {
  const a = esfera(20, 120, 240, [0, 0, 20]);
  const b = esfera(15, 90, 180, [60, 0, 15]);
  const pos = new Float32Array(a.posicoes.length + b.posicoes.length);
  pos.set(a.posicoes); pos.set(b.posicoes, a.posicoes.length);
  const idx = new Uint32Array(a.indices.length + b.indices.length);
  idx.set(a.indices);
  const nv = a.posicoes.length / 3;
  for (let i = 0; i < b.indices.length; i++) idx[a.indices.length + i] = b.indices[i] + nv;
  const ta = a.indices.length / 3, tb = b.indices.length / 3;
  const m = criarMalha({ posicoes: pos, indices: idx, objetos: [
    { nome: 'A', primeiroTriangulo: 0, numTriangulos: ta },
    { nome: 'B', primeiroTriangulo: ta, numTriangulos: tb },
  ] });
  m.objetos[0].partes[0].primeiroVertice = 0; m.objetos[0].partes[0].numVertices = nv;
  if (pintar) {
    const n = idx.length / 3;
    const inicio = new Uint32Array(n + 1);
    const cod = [];
    for (let t = 0; t < n; t++) {
      inicio[t] = cod.length;
      if (t >= ta) continue;
      let z = 0;
      for (let k = 0; k < 3; k++) z += pos[idx[t * 3 + k] * 3 + 2] / 3;
      if (z > 20) cod.push(...folha(2));
    }
    inicio[n] = cod.length;
    m.pinturaCor = { codigos: Uint8Array.from(cod), inicio, resumo: null };
    m.filamentos = [{ cor: '#FFFFFF' }, { cor: '#0086D6' }];
    atualizarResumo(m);
  }
  return m;
}

/** Maior distância de um ponto da malha simplificada até a esfera de referência. */
function desvioDaEsfera(m, io, raio, centro) {
  const o = m.objetos[io], I = m.indices, P = m.posicoes;
  let pior = 0;
  for (let i = o.primeiroTriangulo * 3; i < (o.primeiroTriangulo + o.numTriangulos) * 3; i++) {
    const v = I[i] * 3;
    pior = Math.max(pior, Math.abs(Math.hypot(P[v] - centro[0], P[v + 1] - centro[1], P[v + 2] - centro[2]) - raio));
  }
  return pior;
}

test('simplifica para perto do alvo, fechada e com o tamanho igual', () => {
  const m = duasEsferas({ pintar: false });
  const antes = m.indices.length / 3;
  const caixa = caixaDaMalha(m);
  const info = simplificarModelo(m, { alvo: 20000, desvio: 0.1 });
  const depois = m.indices.length / 3;
  assert.equal(info.antes, antes);
  assert.equal(info.depois, depois);
  assert.ok(depois <= 20000 * 1.25 && depois >= 5000, `triângulos: ${depois}`);
  assert.equal(arestasRuins(m), 0);
  assert.equal(m.objetos.length, 2);
  const c2 = caixaDaMalha(m);
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(c2.tamanho[k] - caixa.tamanho[k]) < 0.2, `eixo ${k}`);
  // os pontos que ficam são pontos da superfície: o desvio vem das faces entre eles
  assert.ok(info.desvio <= 0.1 + 1e-6, `desvio ${info.desvio}`);
  assert.ok(desvioDaEsfera(m, 0, 20, [0, 0, 20]) < 1e-3);
  assert.match(info.frase, /→/);
});

test('o "pode mudar até" segura a forma (pede menos do que dá) e avisa', () => {
  const m = duasEsferas({ pintar: false });
  const info = simplificarModelo(m, { alvo: 1000, desvio: 0.01 });
  assert.ok(info.depois > 1000 * 1.25, `devia parar antes: ${info.depois}`);
  assert.ok(info.desvio <= 0.01 + 1e-6);
  assert.ok(info.avisos.some((a) => /pode mudar até/.test(a)));
  assert.equal(arestasRuins(m), 0);
});

test('a pintura fica: mesma área de cada cor e a linha entre as cores no lugar', () => {
  const m = duasEsferas();
  const areas = areasDaPintura(m);
  simplificarModelo(m, { alvo: 15000, desvio: 0.2 });
  const depois = areasDaPintura(m);
  assert.ok(Math.abs(depois[2] - areas[2]) / areas[2] < 0.01, `azul ${areas[2]} → ${depois[2]}`);
  assert.equal(arestasRuins(m), 0);
  // nenhum triângulo pintado abaixo da linha (z = 20) nem sem pintura acima dela
  const I = m.indices, P = m.posicoes, pc = m.pinturaCor, o = m.objetos[0];
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    let z = 0;
    for (let k = 0; k < 3; k++) z += P[I[t * 3 + k] * 3 + 2] / 3;
    const pintado = pc.inicio[t + 1] > pc.inicio[t];
    if (pintado) assert.ok(z > 19.9, `pintado em z=${z}`);
    else assert.ok(z < 20.1, `sem pintura em z=${z}`);
  }
});

test('só as peças escolhidas mudam', () => {
  const m = duasEsferas();
  const tb = m.objetos[1].numTriangulos;
  const pb = Array.from(m.indices.subarray(m.objetos[1].primeiroTriangulo * 3, (m.objetos[1].primeiroTriangulo + tb) * 3), (v) => [m.posicoes[v * 3], m.posicoes[v * 3 + 1], m.posicoes[v * 3 + 2]].join());
  const info = simplificarModelo(m, { alvo: 10000, desvio: 0.2, objetos: [0] });
  assert.equal(info.pecas.length, 1);
  assert.equal(info.pecas[0].nome, 'A');
  assert.equal(m.objetos[1].numTriangulos, tb);
  const pb2 = Array.from(m.indices.subarray(m.objetos[1].primeiroTriangulo * 3, (m.objetos[1].primeiroTriangulo + tb) * 3), (v) => [m.posicoes[v * 3], m.posicoes[v * 3 + 1], m.posicoes[v * 3 + 2]].join());
  assert.deepEqual(pb2, pb);
  assert.ok(m.objetos[0].numTriangulos < 12500);
  assert.equal(arestasRuins(m), 0);
});

test('a cor do modelo (textura) vai junto', async () => {
  const m = await lerGltf(MC.glbDegrade(), { decodificarImagem: lerPng });
  const antes = m.indices.length / 3;
  simplificarModelo(m, { alvo: Math.round(antes / 4), desvio: 0.3 });
  assert.equal(m.corSuave.length, m.indices.length * 3);
  // a cor de cada ponto continua a do degradê naquele lugar (tolerância de arredondamento)
  const P = m.posicoes, I = m.indices, C = m.corSuave;
  let pior = 0;
  for (let t = 0; t < I.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k];
      if (Math.abs(Math.hypot(P[v * 3], P[v * 3 + 1], P[v * 3 + 2] - 20) - 20) > 0.3) continue;
      const e = MC.corDegrade(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      for (let q = 0; q < 3; q++) pior = Math.max(pior, Math.abs(C[t * 9 + k * 3 + q] - e[q]));
    }
  }
  assert.ok(pior <= 12, `pior diferença de cor ${pior}`);
});

test('não simplifica quando já está abaixo do alvo, nem sem número', () => {
  const m = duasEsferas({ pintar: false });
  assert.throws(() => simplificarModelo(m, { alvo: 10_000_000 }), ErroSimplificar);
  assert.throws(() => simplificarModelo(m, {}), ErroSimplificar);
});

test('receita refaz igual, rótulo e 3MF ida e volta', async () => {
  const receita = { tipo: 'simplificar', params: { alvo: 12000, desvio: 0.1 } };
  const a = duasEsferas(), b = duasEsferas();
  const r1 = aplicarReceitas(a, [receita]);
  const r2 = aplicarReceitas(b, [receita]);
  assert.equal(r1.falhas.length + r2.falhas.length, 0);
  assert.deepEqual(Array.from(a.indices), Array.from(b.indices));
  assert.equal(operacao('simplificar').rotulo(receita.params), 'Simplificar para 12 mil triângulos');
  assert.equal(operacao('simplificar').rotulo({ alvo: 1e6, objetos: [0], nome: 'camisa' }), 'Simplificar camisa para 1 milhão de triângulos');
  const g = await gravar3mf(a, {});
  const volta = await ler3mf(new Blob(g.pedacos), JSZip);
  assert.equal(volta.indices.length, a.indices.length);
  const areas = areasDaPintura(a), areasVolta = areasDaPintura(volta);
  assert.ok(Math.abs(areas[2] - areasVolta[2]) < 0.01);
});

test('Tripo grande: 2,1 milhões → 500 mil, fechada e com a mesma pintura', async () => {
  const m = await ler3mf(new Blob([readFileSync(TRIPO)]), JSZip);
  atualizarResumo(m);
  const areas = areasDaPintura(m);
  const t0 = performance.now();
  const info = simplificarModelo(m, { alvo: 500000, desvio: 0.05 });
  const s = (performance.now() - t0) / 1000;
  assert.ok(info.depois <= 560000, `triângulos ${info.depois}`);
  assert.equal(arestasRuins(m), 0);
  const depois = areasDaPintura(m);
  for (let e = 1; e < areas.length; e++) {
    if (areas[e] < 1) continue;
    assert.ok(Math.abs(depois[e] - areas[e]) / areas[e] < 0.01, `cor ${e}: ${areas[e]} → ${depois[e]}`);
  }
  assert.equal(m.objetos.length, 11);
  assert.ok(s < 30, `levou ${s} s`);
});
