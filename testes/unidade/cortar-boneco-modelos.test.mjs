// Etapa 7.1b — cortar o boneco com pinos nos bonecos de verdade: smile (pintado), cartoon boy
// (peças do Tripo que se atravessam) e Patrick (2 milhões de triângulos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receita, volume, tudoFechado, conferirParede, conferirFatias, idaEVolta } from '../cortar-boneco-comum.mjs';
import { bonecoDoArquivo } from '../modelos-boneco.mjs';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { corSimples } from '../../js/base/pintura.js';
import { filamentoDaParte } from '../../js/base/projeto.js';
import { analisar } from '../../js/base/io/pintura-bambu.js';

const doBoneco = (m) => m.objetos.filter((o) => !/^(Pino|Biscoito)/.test(o.nome));

/** Área de cada cor na pele (a árvore de pintura do Bambu contada por dentro). */
function areas(m, objetos) {
  const r = {}, P = m.posicoes, I = m.indices;
  for (const o of objetos) for (const parte of o.partes) {
    const base = filamentoDaParte(parte, o);
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => I[t * 3 + k] * 3), u = [0, 1, 2].map((e) => P[b + e] - P[a + e]), v = [0, 1, 2].map((e) => P[c + e] - P[a + e]);
      const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
      const s = m.pinturaCor ? corSimples(m.pinturaCor, t) : 0;
      if (s >= 0) r[s || base] = (r[s || base] || 0) + area;
      else analisar(m.pinturaCor.codigos, m.pinturaCor.inicio[t], m.pinturaCor.inicio[t + 1]).areas.forEach((f, cor) => { if (f > 0) r[cor || base] = (r[cor || base] || 0) + area * f; });
    }
  }
  return r;
}

test('smile: 5 partes fechadas, com a pintura no lugar', async () => {
  const m = await bonecoDoArquivo('boneco_smile_azul_branco.3mf'), v0 = m.objetos.reduce((s, o) => s + volume(m, o), 0), a0 = areas(m, m.objetos);
  const r = cortarComPlanos(m, await receita(m)), partes = doBoneco(m);
  assert.equal(partes.length, 5);
  tudoFechado(m);
  assert.equal(conferirParede(r), r.pinos);
  assert.ok(r.pinos >= 3, JSON.stringify(r.juntas));
  // 7.1c: nenhuma junta fica só na cola (no braço esquerdo, um pedaço de filamento)
  assert.ok(r.juntas.every((j) => j.conectores.length) && r.fios === 1 && r.conectores.every((c) => c.tipo !== 'pino' || c.chato), JSON.stringify(r.juntas));
  const v1 = partes.reduce((s, o) => s + volume(m, o), 0);
  assert.ok(v1 <= v0 && v0 - v1 < 0.01 * v0, `volume ${v0.toFixed(0)} → ${v1.toFixed(0)}`);
  const a1 = areas(m, partes);
  assert.deepEqual(Object.keys(a1), Object.keys(a0));
  for (const k of Object.keys(a0)) assert.ok(a1[k] > 0.98 * a0[k], `cor ${k}: ${a0[k].toFixed(0)} → ${a1[k].toFixed(0)} mm²`);
  // na cor pintada nada entra: as tampas são da cor da peça
  const pintada = Object.keys(a0).sort((x, y) => a0[x] - a0[y])[0];
  assert.ok(a1[pintada] < 1.03 * a0[pintada], `cor ${pintada}: ${a0[pintada].toFixed(0)} → ${a1[pintada].toFixed(0)} mm²`);
  conferirFatias(m);
});

test('cartoon boy: peças que se atravessam são fundidas; a cabeça solta mesmo com a malha dobrada', async () => {
  const m = await bonecoDoArquivo('cartoon boy 3d model(1).3mf'), r = cortarComPlanos(m, await receita(m));
  assert.deepEqual(r.juntas.map((j) => j.cortou), [true, true, true]);
  assert.equal(doBoneco(m).length, 4);
  tudoFechado(m);
  assert.ok(r.pinos >= 2);
  conferirParede(r);
  assert.ok(r.avisos.some((a) => /fundi num corpo só/.test(a)));
  await idaEVolta(m);
});

test('Patrick: 6 partes fechadas, com encaixe em todas as juntas', async () => {
  const m = await bonecoDoArquivo('tripo_convert_22b41b5c_fatiador.3mf'), v0 = volume(m, m.objetos[0]), r = cortarComPlanos(m, await receita(m));
  assert.equal(doBoneco(m).length, 6);
  tudoFechado(m);
  assert.ok(r.juntas.every((j) => j.cortou && j.conectores.length), JSON.stringify(r.juntas));
  conferirParede(r);
  const v1 = doBoneco(m).reduce((s, o) => s + volume(m, o), 0);
  assert.ok(Math.abs(v1 - v0) < 0.02 * v0, `volume ${v0.toFixed(0)} → ${v1.toFixed(0)}`);
});
