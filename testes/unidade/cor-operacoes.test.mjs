// Etapa 1.9a: a cor suave (modelos coloridos) acompanha as operações que mudam a malha:
// cortar, recortar, separar (incrustação), pôr de pé e simplificar ao abrir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import earcut from 'earcut';
import { MeshoptSimplifier } from 'meshoptimizer';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { lerGltf } from '../../js/base/io/gltf.js';
import { operacao } from '../../js/oficina/operacoes.js';
import { recortarMalha } from '../../js/oficina/ops/recortar.js';
import { incrustarMalha } from '../../js/oficina/ops/incrustar.js';
import { simplificarMalha } from '../../js/base/simplificar.js';
import { comCoresSuaves, coresPorVertice, corNoPontoDoTriangulo, labDe, LevarCores } from '../../js/base/cor-suave.js';
import { lerPng } from '../png.mjs';
import * as M from '../modelos-cor.mjs';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

registrarBiblioteca('earcut', earcut);
const abrir = async () => lerGltf(M.glbDegrade(), { decodificarImagem: lerPng });

/** Pior diferença entre a cor de cada canto e o degradê, nos triângulos da superfície (fora do plano z0). */
function piorNaSuperficie(m, fora = () => false) {
  const p = m.posicoes, idx = m.indices, c = m.corSuave;
  let pior = 0, conferidos = 0;
  for (let t = 0; t < idx.length / 3; t++) {
    const vs = [0, 1, 2].map((k) => idx[t * 3 + k]);
    if (vs.some((v) => fora(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]))) continue;
    // só triângulos em cima da esfera (raio 20)
    if (vs.some((v) => Math.abs(Math.hypot(p[v * 3], p[v * 3 + 1], p[v * 3 + 2] - 20) - 20) > 0.3)) continue;
    conferidos++;
    for (let k = 0; k < 3; k++) {
      const v = vs[k];
      const e = M.corDegrade(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
      for (let q = 0; q < 3; q++) pior = Math.max(pior, Math.abs(c[t * 9 + k * 3 + q] - e[q]));
    }
  }
  return { pior, conferidos };
}

test('cortar no lugar: a cor da superfície continua no lugar certo e a tampa pega a cor da borda', async () => {
  const m = await abrir();
  operacao('cortar').aplicar(m, { planos: [{ origem: [0, 0, 22.5], normal: [0, 0, 1] }], objetos: null, posicao: 'no-lugar', pino: null });
  assert.equal(m.objetos.length, 2);
  assert.equal(m.corSuave.length, m.indices.length * 3);
  // pontos novos no plano: cor interpolada (o degradê não é linear dentro do triângulo: folga de 12)
  const { pior, conferidos } = piorNaSuperficie(m);
  assert.ok(conferidos > 8000);
  assert.ok(pior <= 14, `pior diferença ${pior}`);
  // a tampa (no plano z = 22,5) tem a cor da faixa azul em volta dela
  const p = m.posicoes, idx = m.indices, c = m.corSuave;
  let azulados = 0, tampa = 0;
  for (let t = 0; t < idx.length / 3; t++) {
    const vs = [0, 1, 2].map((k) => idx[t * 3 + k]);
    if (!vs.every((v) => Math.abs(p[v * 3 + 2] - 22.5) < 1e-4)) continue;
    tampa++;
    if (c[t * 9 + 2] > c[t * 9] + 60) azulados++;
  }
  assert.ok(tampa > 0 && azulados / tampa > 0.9, `${azulados}/${tampa}`);
});

test('cortar deitado com pino: a cor vai junto com a peça girada', async () => {
  const m = await abrir();
  operacao('cortar').aplicar(m, { planos: [{ origem: [0, 0, 20], normal: [0, 0, 1] }], objetos: null, posicao: 'deitada', pino: { diametro: 5, comprimento: 10 } });
  assert.equal(m.corSuave.length, m.indices.length * 3);
  // a parte de cima (girada, deitada) ainda tem a bochecha vermelha
  let vermelhos = 0;
  for (let i = 0; i < m.corSuave.length; i += 3) if (m.corSuave[i] > 200 && m.corSuave[i + 1] < 110) vermelhos++;
  assert.ok(vermelhos > 10);
});

test('recortar a calota de cima: peça e corpo com a cor', async () => {
  const m = await abrir();
  const n = m.indices.length / 3;
  const mascara = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    const z = [0, 1, 2].map((k) => m.posicoes[m.indices[t * 3 + k] * 3 + 2]);
    if (Math.min(...z) > 31) mascara[t] = 255;
  }
  recortarMalha(m, mascara, { completar: false, posicao: 'no-lugar' });
  assert.equal(m.objetos.length, 2);
  assert.equal(m.corSuave.length, m.indices.length * 3);
  const { pior } = piorNaSuperficie(m);
  assert.ok(pior <= 3, `pior diferença ${pior}`);
});

test('separar (incrustação) num modelo colorido: o corpo e a camada continuam com a cor', async () => {
  const m = await abrir();
  const n = m.indices.length / 3;
  const mascara = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    const z = [0, 1, 2].map((k) => m.posicoes[m.indices[t * 3 + k] * 3 + 2]);
    if (Math.min(...z) > 33) mascara[t] = 255;
  }
  incrustarMalha(m, mascara, { profundidade: 1, completar: false });
  assert.equal(m.corSuave.length, m.indices.length * 3);
  assert.ok(m.objetos[0].partes.length >= 2);
  const { pior, conferidos } = piorNaSuperficie(m);
  assert.ok(conferidos > 8000);
  assert.ok(pior <= 3, `pior diferença ${pior}`);
});

test('pôr de pé leva a cor junto', async () => {
  const m = await abrir();
  operacao('por-de-pe').aplicar(m, { objeto: 0, normal: [0, 0, -1], corte: 1 });
  assert.equal(m.corSuave.length, m.indices.length * 3);
});

test('simplificar ao abrir mantém a cor (pela média de cada vértice)', async () => {
  await MeshoptSimplifier.ready;
  const m = await abrir();
  const s = simplificarMalha(MeshoptSimplifier, m, 3000);
  assert.ok(s.indices.length / 3 <= 3500);
  assert.equal(s.corSuave.length, s.indices.length * 3);
  let azuis = 0;
  for (let i = 0; i < s.corSuave.length; i += 3) if (s.corSuave[i + 2] > s.corSuave[i] + 80) azuis++;
  assert.ok(azuis > 100);
});

test('tela: cor por vértice (média dos cantos) e, sem malha leve, sem copiar a malha', async () => {
  const m = await abrir();
  const t = comCoresSuaves(m, null);
  assert.equal(t.posicoes, null);
  assert.equal(t.indices, m.indices);
  assert.equal(t.cores.length, m.posicoes.length);
  const pv = coresPorVertice(m);
  assert.deepEqual([...t.cores.subarray(0, 30)], [...pv.subarray(0, 30)]);
  // com malha leve (posições próprias), a cor vem do vértice de origem
  const leve = { posicoes: new Float32Array(6), origem: new Uint32Array([5, 7]), indices: new Uint32Array(0), faixas: [] };
  comCoresSuaves(m, leve);
  assert.deepEqual([...leve.cores], [...pv.subarray(15, 18), ...pv.subarray(21, 24)]);
});

test('contas de cor: Lab e cor num ponto do triângulo', () => {
  const lab = labDe(255, 255, 255);
  assert.ok(Math.abs(lab[0] - 100) < 0.1 && Math.abs(lab[1]) < 0.5 && Math.abs(lab[2]) < 0.5);
  const preto = labDe(0, 0, 0);
  assert.ok(Math.abs(preto[0]) < 0.1);
  const vermelho = labDe(255, 0, 0);
  assert.ok(Math.abs(vermelho[0] - 53.2) < 0.5 && Math.abs(vermelho[1] - 80.1) < 1 && Math.abs(vermelho[2] - 67.2) < 1);
  // triângulo com cantos vermelho, verde e azul
  const P = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]);
  const cor = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255]);
  const q = [0, 0, 0];
  corNoPontoDoTriangulo(cor, P, [0, 1, 2], 0, 5, 0, 3, q); // meio do lado AB (z fora do plano é projetado)
  assert.deepEqual(q, [128, 128, 0]);
  corNoPontoDoTriangulo(cor, P, [0, 1, 2], 0, -5, -5, 0, q); // fora: fica no canto A
  assert.deepEqual(q, [255, 0, 0]);
  // LevarCores: triângulo sem origem pega a cor dos vizinhos
  const lev = new LevarCores({ corSuave: cor, posicoes: P, indices: new Uint32Array([0, 1, 2]) });
  lev.copiar(0);
  lev.semOrigem();
  const r = lev.final(new Uint32Array([0, 1, 2, 0, 2, 1]), 3);
  assert.deepEqual([...r.subarray(9)], [255, 0, 0, 0, 0, 255, 0, 255, 0]);
});

test('tamanho: escala em volta da base, pela maior medida pedida, e reconhece tamanhos estranhos', async () => {
  const { escalar, tamanhoSuspeito, fatorDaReceita } = await import('../../js/base/mesa/escalar.js');
  const { caixaDaMalha } = await import('../../js/base/malha.js');
  const m = await abrir();
  const cor = m.corSuave.slice();
  escalar.aplicar(m, { antes: 40, depois: 100, fator: 2.5 });
  const c = caixaDaMalha(m);
  assert.ok(Math.abs(c.tamanho[2] - 100) < 1e-3 && Math.abs(c.min[2]) < 1e-6, JSON.stringify(c));
  assert.ok(Math.abs(c.centro[0]) < 1e-3 && Math.abs(c.centro[1]) < 1e-3);
  assert.deepEqual(m.corSuave, cor, 'a cor não muda');
  assert.equal(fatorDaReceita({ fator: 3, antes: 10, depois: 50 }), 5, 'a medida pedida manda');
  assert.throws(() => fatorDaReceita({ fator: 0 }));
  assert.equal(tamanhoSuspeito(40), null);
  assert.equal(tamanhoSuspeito(1800).motivo, 'grande');
  assert.equal(tamanhoSuspeito(1.5).motivo, 'pequena');
});
