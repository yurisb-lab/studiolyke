// Etapa 1.9b: varinha por cor com tolerância (cor suave), contorno exato no meio dos triângulos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerGltf } from '../../js/base/io/gltf.js';
import * as sel from '../../js/oficina/nucleo/selecao.js';
import * as S from '../../js/oficina/nucleo/selecao-suave.js';
import { corNoPontoDoTriangulo, labDe } from '../../js/base/cor-suave.js';
import { lerPng } from '../png.mjs';
import * as M from '../modelos-cor.mjs';

const abrir = async (glb = M.glbDegrade()) => lerGltf(glb, { decodificarImagem: lerPng });

/** Triângulo mais perto de um ponto (centro) e a cor ali. */
function tocar(m, x, y, z) {
  const p = m.posicoes, idx = m.indices;
  let melhor = Infinity, tm = -1;
  for (let t = 0; t < idx.length / 3; t++) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k] * 3; cx += p[v]; cy += p[v + 1]; cz += p[v + 2]; }
    const d = Math.hypot(cx / 3 - x, cy / 3 - y, cz / 3 - z);
    if (d < melhor) { melhor = d; tm = t; }
  }
  const cor = corNoPontoDoTriangulo(m.corSuave, p, idx, tm, x, y, z, [0, 0, 0]);
  return { t: tm, cor };
}

const ehAzulado = ([r, , b]) => b > r + 60;

test('tolerância: limite em ΔE cresce com a porcentagem', () => {
  assert.ok(S.limiteDaTolerancia(0) < 1);
  let antes = -1;
  for (let t = 0; t <= 100; t += 10) { const l = S.limiteDaTolerancia(t); assert.ok(l > antes); antes = l; }
  assert.ok(S.limiteDaTolerancia(100) > 150);
});

test('varinha suave na faixa: com tolerância pega a faixa toda (azul → ciano), sem o branco', async () => {
  const m = await abrir();
  const ctx = sel.criarContexto(m);
  // no meio do degradê (y = −20): azul e ciano ficam à mesma distância (ΔE ≈ 40); o branco, a ~70
  const { t, cor } = tocar(m, 0, -20, 20);
  const pouca = S.varinhaSuave(m, ctx, t, cor, { tolerancia: 5 });
  const muita = S.varinhaSuave(m, ctx, t, cor, { tolerancia: 36 });
  const area = (s) => sel.resumir(m, ctx, s).area;
  // a faixa inteira tem 2π·20·12 ≈ 1508 mm²; com a borda suave (2 mm de cada lado) até ≈ 2010
  assert.ok(area(pouca) < area(muita) / 2, `${area(pouca)} ${area(muita)}`);
  perto(area(muita), 1760, 255);
  // nada branco entrou
  const p = m.posicoes, idx = m.indices;
  for (let q = 0; q < idx.length / 3; q++) {
    if (muita[q] !== 255) continue;
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(p[idx[q * 3 + k] * 3 + 2] - 20) < 8.5, 'triângulo fora da faixa');
  }
  // bordas cortadas pela linha da cor (valor 200)
  assert.ok([...muita].some((v) => v === S.SUAVE));
  assert.equal(muita.regras.length, 1);
  assert.ok(ehAzulado(cor));
});

function perto(a, b, tol) { assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b} (±${tol})`); }

test('contorno exato: a área cortada no meio dos triângulos segue a linha da cor', async () => {
  // quadrado com um degradê linear em x (preto em x=0, branco em x=10): a linha da
  // tolerância cai numa reta x = constante, no meio dos triângulos
  const posicoes = new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  const { criarMalha } = await import('../../js/base/malha.js');
  const m = criarMalha({ posicoes, indices, objetos: null });
  const cinza = (x) => Math.round(25.5 * x);
  m.corSuave = new Uint8Array(18);
  [0, 1, 2, 0, 2, 3].forEach((v, i) => { const g = cinza(posicoes[v * 3]); m.corSuave.set([g, g, g], i * 3); });
  const ctx = sel.criarContexto(m);
  const s = S.varinhaSuave(m, ctx, 0, [0, 0, 0], { tolerancia: 25 });
  const regra = s.regras[0];
  // a linha da cor: ΔE linear entre os cantos; acha onde cruza o limite no lado de baixo (y = 0)
  const L0 = labDe(0, 0, 0), L1 = labDe(255, 255, 255);
  const dE = Math.hypot(L1[0] - L0[0], L1[1] - L0[1], L1[2] - L0[2]);
  const xLinha = (regra.limite / dE) * 10;
  perto(sel.resumir(m, ctx, s).area, xLinha * 10, 1e-6);
  assert.deepEqual([...s], [S.SUAVE, S.SUAVE]);
  // o destaque desenha exatamente essa área
  const d = sel.destaque(m, ctx, s, null);
  let areaD = 0;
  for (let i = 0; i < d.pedacos.length; i += 9) {
    const q = d.pedacos;
    areaD += Math.abs((q[i + 3] - q[i]) * (q[i + 7] - q[i + 1]) - (q[i + 6] - q[i]) * (q[i + 4] - q[i + 1])) / 2;
  }
  perto(areaD, xLinha * 10, 1e-6);
});

test('somar, tirar e inverter com regras', async () => {
  const m = await abrir();
  const ctx = sel.criarContexto(m);
  const az = tocar(m, -20, 0, 20);
  const bo = tocar(m, 0, -12, 35); // bochecha vermelha
  const a = S.varinhaSuave(m, ctx, az.t, az.cor, { tolerancia: 30 });
  const b = S.varinhaSuave(m, ctx, bo.t, bo.cor, { tolerancia: 25 });
  const area = (s) => sel.resumir(m, ctx, s).area;
  const soma = sel.combinar(a, b, 'somar');
  assert.equal(soma.regras.length, 2);
  perto(area(soma), area(a) + area(b), 1);
  const tirada = sel.combinar(soma, b, 'tirar');
  perto(area(tirada), area(a), 1);
  // inverter duas vezes volta igual; inverter + original = tudo
  const inv = sel.inverter(a);
  assert.deepEqual([...sel.inverter(inv)], [...a]);
  let total = 0;
  for (let t = 0; t < m.indices.length / 3; t++) total += sel.areaTriangulo(m.posicoes, m.indices, t);
  perto(area(inv) + area(a), total, 1);
  // tirar a cor de um "tudo": sobra o resto, cortado na linha da cor
  const resto = sel.combinar(sel.tudo(m.indices.length / 3), a, 'tirar');
  perto(area(resto), total - area(a), 1);
});

test('a seleção suave vai e volta do formato compacto (histórico e projeto)', async () => {
  const m = await abrir();
  const ctx = sel.criarContexto(m);
  const az = tocar(m, -20, 0, 20);
  const a = S.varinhaSuave(m, ctx, az.t, az.cor, { tolerancia: 30 });
  const c = sel.compactar(a);
  const json = JSON.parse(JSON.stringify({ ...c, trechos: c.trechos ? [...c.trechos] : undefined, bruto: c.bruto ? [...c.bruto] : undefined }));
  const volta = sel.expandir({ ...json, trechos: json.trechos ? Uint32Array.from(json.trechos) : undefined, bruto: json.bruto ? Uint8Array.from(json.bruto) : undefined }, m.indices.length / 3);
  assert.deepEqual([...volta], [...a]);
  assert.equal(volta.regras.length, 1);
  perto(sel.resumir(m, ctx, volta).area, sel.resumir(m, ctx, a).area, 1e-6);
});

test('só a região tocada x tudo da mesma cor; triângulos pintados ficam de fora', async () => {
  const m = await abrir();
  const ctx = sel.criarContexto(m);
  const az = tocar(m, -20, 0, 20);
  const contigua = S.varinhaSuave(m, ctx, az.t, az.cor, { tolerancia: 30 });
  const global = S.varinhaSuave(m, ctx, az.t, az.cor, { tolerancia: 30, contiguo: false });
  // a faixa é uma região só: dá o mesmo
  perto(sel.resumir(m, ctx, global).area, sel.resumir(m, ctx, contigua).area, 1);
  // o ponto tocado entra sempre
  assert.ok(contigua[az.t]);
});

test('arredondar a seleção suave em triângulos inteiros (para as operações)', async () => {
  const m = await abrir();
  const ctx = sel.criarContexto(m);
  const az = tocar(m, -20, 0, 20);
  const a = S.varinhaSuave(m, ctx, az.t, az.cor, { tolerancia: 30 });
  const r = sel.arredondarSuave(m, a);
  assert.ok([...r].every((v) => v === 0 || v === 255));
  perto(sel.resumir(m, ctx, r).area, sel.resumir(m, ctx, a).area, 60);
});
