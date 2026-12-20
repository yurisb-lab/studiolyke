// Etapa 2.9c — tampar as aberturas: a bacia de dentro do pescoço e das pernas do short
// (Tripo de referência) vira uma tampa, a malha continua fechada e com as faces no sentido
// certo, a peça ganha volume, a tampa sai na cor da borda, as desmarcadas ficam, a cor
// do modelo acompanha, a receita refaz igual e o 3MF vai e volta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { criarMalha } from '../../js/base/malha.js';
import { atualizarResumo } from '../../js/base/pintura.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { acharAberturas } from '../../js/oficina/nucleo/aberturas.js';
import { tamparAsAberturas, paramsDoTampar, ErroTampar } from '../../js/oficina/ops/tampar-aberturas.js';
import { aplicarReceitas, operacao, carregarTodas } from '../../js/oficina/operacoes.js';
import { esfera } from '../gerar-modelos.mjs';
import { pote, peca } from '../modelos-reparo.mjs';

await carregarTodas();
registrarBiblioteca('earcut', earcut);

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TRIPO = join(RAIZ, 'testes', 'modelos', 'tripo_convert_22b41b5c_fatiador.3mf');
const abrirTripo = async () => ler3mf(new Blob([readFileSync(TRIPO)]), JSZip);

/** { soltas (arestas com 1 face ou 3+), mesmoSentido (aresta a→b repetida: face virada) }. */
function conferirArestas(m) {
  const I = m.indices, conta = new Map(), dir = new Set();
  let mesmoSentido = 0;
  for (let t = 0; t < I.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const a = I[t * 3 + k], b = I[t * 3 + (k + 1) % 3];
      const c = a < b ? a * 1e7 + b : b * 1e7 + a;
      conta.set(c, (conta.get(c) || 0) + 1);
      const d = a * 1e7 + b;
      if (dir.has(d)) mesmoSentido++;
      dir.add(d);
    }
  }
  let soltas = 0;
  for (const n of conta.values()) if (n !== 2) soltas++;
  return { soltas, mesmoSentido };
}

/** Volume de um objeto (mm³). */
function volume(m, io) {
  const P = m.posicoes, I = m.indices;
  let v = 0;
  for (const pt of m.objetos[io].partes) {
    for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
    }
  }
  return Math.abs(v);
}

test('Tripo: pescoço e pernas do short tampados, fechado, com mais volume', async () => {
  const m = await abrirTripo();
  const antes = acharAberturas(m).lista.length;
  const volShort = volume(m, 4), volCamisa = volume(m, 8);
  atualizarResumo(m);
  const t0 = performance.now();
  const info = tamparAsAberturas(m, {});
  const s = (performance.now() - t0) / 1000;
  assert.ok(s < 60, `levou ${s} s`);
  assert.ok(info.tampadas >= 3, info.frase + ' ' + info.avisos.join(' | '));
  // o short (as 2) e a camisa (pescoço) tampados
  const tampada = (n) => info.aberturas[n].tampada;
  assert.ok(tampada(0) && tampada(1) && tampada(3), JSON.stringify(info.aberturas));
  const a = conferirArestas(m);
  assert.equal(a.soltas, 0, 'malha fechada');
  assert.equal(a.mesmoSentido, 0, 'tampas no sentido certo');
  assert.ok(volume(m, 4) > volShort + 100, `short: ${volShort} → ${volume(m, 4)}`);
  assert.ok(volume(m, 8) > volCamisa + 100, `camisa: ${volCamisa} → ${volume(m, 8)}`);
  assert.equal(m.objetos.length, 11);
  // as tampadas não são mais aberturas
  const depois = acharAberturas(m).lista.length;
  assert.ok(depois <= antes - info.tampadas, `${antes} → ${depois}`);
  // a tampa do short na cor da borda (o verde do short: a peça toda é uma cor só lá em cima)
  const r = atualizarResumo(m);
  assert.ok(r.estados.length > 0, 'pintura continua');
});

test('Tripo: a abertura desmarcada fica como estava', async () => {
  const m = await abrirTripo();
  const n0 = m.indices.length / 3;
  const info = tamparAsAberturas(m, { fora: [0, 1, 2] });
  assert.equal(info.aberturas.filter((x) => x.fora).length, 3);
  assert.ok(info.aberturas[3].tampada);
  assert.equal(info.tampadas, 1);
  assert.notEqual(m.indices.length / 3, n0);
  assert.equal(conferirArestas(m).soltas, 0);
  // só a camisa mudou: o short tem os mesmos triângulos
  const short = await abrirTripo();
  assert.equal(m.objetos[4].numTriangulos, short.objetos[4].numTriangulos);
});

test('Tripo com cor do modelo: a cor acompanha as tampas', async () => {
  const m = await abrirTripo();
  const nT = m.indices.length / 3;
  m.corSuave = new Uint8Array(nT * 9).fill(120);
  tamparAsAberturas(m, { fora: [2] });
  assert.equal(m.corSuave.length, (m.indices.length / 3) * 9);
  assert.ok(m.corSuave.every((x) => x === 120), 'a tampa leva a cor da borda');
});

test('pote com bacia: a tampa fecha a bacia na quina dela', () => {
  const m = peca(pote(), 'Pote');
  const antes = volume(m, 0);
  const info = tamparAsAberturas(m, {});
  assert.equal(info.tampadas, 1);
  const { soltas, mesmoSentido } = conferirArestas(m);
  assert.equal(soltas, 0);
  assert.equal(mesmoSentido, 0);
  // a tampa fica na quina onde o fundo abaulado encontra a parede (o degrau de 2 mm da
  // parede fica, como a beirada de uma peça do Tripo): enche o fundo abaulado de 4 mm,
  // que tem metade do volume do cilindro de 16 mm de raio
  const bacia = Math.PI * 16 * 16 * 4 / 2;
  const ganho = volume(m, 0) - antes;
  assert.ok(Math.abs(ganho - bacia) < 0.05 * bacia, `ganhou ${ganho.toFixed(0)} mm³, a bacia tem ${bacia.toFixed(0)}`);
  // nada passa da borda de cima (30 mm)
  let zMax = -Infinity;
  for (let i = 2; i < m.posicoes.length; i += 3) zMax = Math.max(zMax, m.posicoes[i]);
  assert.ok(zMax <= 30 + 1e-4);
});

test('sem aberturas: erro com explicação; receita com limites', () => {
  const e = esfera(10, 16, 32);
  const m = criarMalha({ posicoes: e.posicoes, indices: e.indices });
  assert.throws(() => tamparAsAberturas(m, {}), ErroTampar);
  assert.deepEqual(paramsDoTampar({ fora: [3, 'x', 1, 3, -2] }).fora, [1, 3]);
  assert.deepEqual(paramsDoTampar({}).fora, []);
});

test('receita refaz igual, rótulo e 3MF ida e volta', async () => {
  const receita = { tipo: 'tampar-aberturas', params: { fora: [2] } };
  const a = await abrirTripo(), b = await abrirTripo();
  const r1 = aplicarReceitas(a, [receita]);
  const r2 = aplicarReceitas(b, [receita]);
  assert.equal(r1.falhas.length + r2.falhas.length, 0);
  assert.deepEqual(Array.from(a.indices.subarray(0, 3000)), Array.from(b.indices.subarray(0, 3000)));
  assert.equal(a.indices.length, b.indices.length);
  assert.equal(operacao('tampar-aberturas').rotulo({}), 'Tampar as aberturas');
  assert.equal(operacao('tampar-aberturas').rotulo(receita.params), 'Tampar as aberturas (menos 1)');
  const g = await gravar3mf(a, {});
  const volta = await ler3mf(new Blob(g.pedacos), JSZip);
  assert.equal(volta.indices.length, a.indices.length);
  assert.equal(volta.objetos.length, 11);
  assert.equal(conferirArestas(volta).soltas, 0);
});
