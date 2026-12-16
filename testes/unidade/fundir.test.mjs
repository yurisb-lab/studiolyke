// Etapa 1.11c1 — conserto forte: fundir as partes num corpo só (união do manifold-3d)
// ou refazer a malha por voxels. A malha sai fechada, o volume é o da união, a pintura
// passa (igual, árvore por árvore, onde o triângulo não mudou) e o 3MF volta igual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import Manifold from 'manifold-3d';
import { MeshoptSimplifier } from 'meshoptimizer';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { atualizarResumo, corSimples } from '../../js/base/pintura.js';
import { todasAsPartes, filamentoDaParte } from '../../js/base/projeto.js';
import { diagnosticar, frasesDoResumo } from '../../js/oficina/nucleo/diagnostico.js';
import { fundirMalha, darCoresAsPartes } from '../../js/oficina/ops/fundir.js';
import { refazerPorVoxels, estimarFundir, ErroFundir } from '../../js/oficina/nucleo/fundir.js';
import { aplicarReceitas } from '../../js/oficina/operacoes.js';
import { pintarPorRegiao } from '../../js/base/io/pintura-bambu.js';
import * as M from '../modelos-reparo.mjs';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

registrarBiblioteca('earcut', earcut);
const wasm = await Manifold();
wasm.setup();
registrarBiblioteca('manifold', wasm);
await MeshoptSimplifier.ready;
registrarBiblioteca('meshopt', MeshoptSimplifier);

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODELOS = join(RAIZ, 'testes', 'modelos');
const BOY = join(MODELOS, 'cartoon boy 3d model(1).3mf');
const lerBoy = async () => ler3mf(readFileSync(BOY), JSZip);

/** Cada parte fechada (aresta em 2 triângulos, sentidos opostos); devolve o volume de cada parte. */
function conferirFechada(m) {
  const volumes = [];
  for (const { parte } of todasAsPartes(m)) {
    const ar = new Map();
    let vol = 0;
    const P = m.posicoes, I = m.indices;
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
      for (let k = 0; k < 3; k++) {
        const a = v[k], b = v[(k + 1) % 3];
        const chave = a < b ? a * 4194304 + b : b * 4194304 + a;
        const x = ar.get(chave) || { n: 0, s: 0 };
        x.n++;
        x.s += a < b ? 1 : -1;
        ar.set(chave, x);
      }
      const [a, b, c] = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
      vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    for (const [k, x] of ar) assert.ok(x.n === 2 && x.s === 0, `aresta ${k} com ${x.n} triângulos (sentido ${x.s}) em "${parte.nome}"`);
    assert.ok(vol > 0, `volume de "${parte.nome}" positivo (${vol})`);
    volumes.push(vol);
  }
  return volumes;
}

/** Área de cada cor (filamento) na malha (pela pintura de uma cor só ou pela parte). */
function areasPorCor(m) {
  const areas = new Map();
  const P = m.posicoes, I = m.indices;
  for (const { parte, objeto } of todasAsPartes(m)) {
    const fil = filamentoDaParte(parte, objeto);
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const e = m.pinturaCor ? corSimples(m.pinturaCor, t) : 0;
      const cor = e > 0 ? e : e === 0 ? fil : -1;
      const [a, b, c] = [0, 1, 2].map((k) => I[t * 3 + k] * 3);
      const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const area = 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
      areas.set(cor, (areas.get(cor) || 0) + area);
    }
  }
  return areas;
}

async function gravarEReler(malha) {
  // como o app: um modelo que não veio do Bambu leva a configuração da A1
  const modeloProjeto = JSON.parse(readFileSync(join(RAIZ, 'assets', 'presets', 'projeto-a1.json'), 'utf8'));
  const r = await gravar3mf(malha, { modeloProjeto });
  const buf = Buffer.concat(r.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
  return ler3mf(buf, JSZip);
}

/** Dois cubos de 20 mm que se atravessam (um canto dentro do outro), cada um um objeto. */
function cubosQueSeAtravessam({ pintarA = false } = {}) {
  const A = M.cuboGrade(20, 8, [0, 0, 0]);
  const B = M.cuboGrade(20, 8, [10, 10, 10]);
  const m = M.juntarObjetos([{ geo: A, nome: 'A' }, { geo: B, nome: 'B' }]);
  if (pintarA) {
    // um círculo azul (filamento 2) pintado fino na face de baixo de A (longe do B)
    const P = m.posicoes, I = m.indices, n = I.length / 3;
    const cods = [], ini = [0];
    for (let t = 0; t < n; t++) {
      const pts = [0, 1, 2].map((k) => [P[I[t * 3 + k] * 3], P[I[t * 3 + k] * 3 + 1], P[I[t * 3 + k] * 3 + 2]]);
      const embaixo = t < A.indices.length / 3 && pts.every((p) => p[2] === 0);
      const c = embaixo ? pintarPorRegiao(pts[0], pts[1], pts[2], (x, y) => (Math.hypot(x - 8, y - 8) < 5 ? 2 : 0), 5) : [];
      cods.push(...c);
      ini.push(cods.length);
    }
    m.pinturaCor = { codigos: Uint8Array.from(cods), inicio: Uint32Array.from(ini) };
    atualizarResumo(m);
  }
  return m;
}

// ---------- cores ----------

test('cada parte vira uma cor só quando todas estão no mesmo filamento', async () => {
  const boy = await lerBoy();
  assert.equal(darCoresAsPartes(boy, 'auto'), 8, 'as 9 partes brancas do Tripo ganham 8 filamentos novos');
  const fils = todasAsPartes(boy).map(({ parte, objeto }) => filamentoDaParte(parte, objeto));
  assert.equal(new Set(fils).size, 9);
  assert.ok(boy.filamentos.length >= 9);
  // de novo: já são diferentes, nada muda
  assert.equal(darCoresAsPartes(boy, 'auto'), 0);
  // desligado
  const outro = await lerBoy();
  assert.equal(darCoresAsPartes(outro, false), 0);
});

// ---------- união ----------

test('dois cubos que se atravessam viram um corpo só, fechado, com o volume da união', () => {
  const m = cubosQueSeAtravessam();
  const r = fundirMalha(m, { modo: 'auto' });
  assert.equal(r.objetos.length, 1);
  assert.equal(r.objetos[0].jeito, 'uniao');
  assert.equal(m.objetos.length, 1);
  assert.equal(m.objetos[0].partes.length, 1);
  const [vol] = conferirFechada(m);
  assert.ok(Math.abs(vol - 15000) < 1, `volume ${vol} (8000 + 8000 - 1000)`);
  // as duas cores continuam: A no filamento do corpo, B pintado
  const areas = areasPorCor(m);
  assert.equal(r.coresNovas, 1);
  assert.ok(areas.get(1) > 2000 && areas.get(2) > 2000, JSON.stringify([...areas]));
  const d = diagnosticar(m, { earcut });
  assert.deepEqual(frasesDoResumo(d.total).map((f) => f.chave), []);
});

test('a pintura fina longe do encontro passa igual, árvore por árvore', () => {
  const m = cubosQueSeAtravessam({ pintarA: true });
  const P = m.posicoes, I = m.indices, cor = m.pinturaCor;
  // códigos de antes, pela posição dos três cantos
  // a peça pode ir para o meio da mesa: compara a partir do canto da caixa
  const canto = (P) => [0, 1, 2].map((e) => { let m = Infinity; for (let i = e; i < P.length; i += 3) m = Math.min(m, P[i]); return m; });
  const chave = (P, I, t, c = canto(P)) => [0, 1, 2].map((k) => { const v = I[t * 3 + k] * 3; return `${P[v] - c[0]},${P[v + 1] - c[1]},${P[v + 2] - c[2]}`; }).join('|');
  const antes = new Map();
  const c0 = canto(P);
  for (let t = 0; t < I.length / 3; t++) {
    const c = cor.codigos.subarray(cor.inicio[t], cor.inicio[t + 1]);
    if (c.length > 2) antes.set(chave(P, I, t, c0), Array.from(c));
  }
  assert.ok(antes.size > 10, 'tem pintura fina');
  fundirMalha(m, { modo: 'uniao', cores: false });
  const c2 = m.pinturaCor;
  let iguais = 0;
  const c1 = canto(m.posicoes);
  for (let t = 0; t < m.indices.length / 3; t++) {
    const k = chave(m.posicoes, m.indices, t, c1);
    if (!antes.has(k)) continue;
    assert.deepEqual(Array.from(c2.codigos.subarray(c2.inicio[t], c2.inicio[t + 1])), antes.get(k), 'mesma árvore');
    iguais++;
  }
  assert.equal(iguais, antes.size, 'todos os triângulos pintados continuam lá');
});

test('modo união sem nada para fundir avisa', () => {
  const m = M.peca(M.cuboGrade(20, 4));
  assert.throws(() => fundirMalha(m, { modo: 'uniao' }), ErroFundir);
  // no automático, uma parte só: nada muda
  const m2 = M.peca(M.cuboGrade(20, 4));
  const n = m2.indices.length;
  const r = fundirMalha(m2, { modo: 'auto' });
  assert.equal(r.objetos.length, 0);
  assert.equal(m2.indices.length, n);
});

// ---------- voxels ----------

test('voxels: peça que atravessa ela mesma sai fechada, sem cruzar, com o volume da união', () => {
  const geo = M.somar(M.cuboGrade(20, 6, [0, 0, 0]), M.cuboGrade(20, 6, [10, 10, 10]));
  const m = M.peca(geo, 'Torta');
  const r = fundirMalha(m, { modo: 'voxels', resolucao: 0.25 });
  assert.equal(r.objetos[0].jeito, 'voxels');
  const [vol] = conferirFechada(m);
  assert.ok(Math.abs(vol - 15000) / 15000 < 0.01, `volume ${vol}`);
  const d = diagnosticar(m, { earcut });
  assert.equal(d.total.cruzamentos, 0, 'nada se atravessa');
  assert.ok(r.avisos.some((a) => /detalhes menores/.test(a)), 'avisa do detalhe');
});

test('voxels: resolução fora de 0,1 a 0,3 mm é recusada', () => {
  const geo = M.cuboGrade(20, 4);
  assert.throws(() => refazerPorVoxels(geo.posicoes, geo.indices, 0.05), ErroFundir);
  assert.throws(() => fundirMalha(M.peca(geo), { modo: 'voxels', resolucao: 0.5 }), ErroFundir);
});

// ---------- cartoon boy (Tripo cru) ----------

test('cartoon boy: as 9 partes brancas viram cores e o corpo é fundido pela união, fechado', async () => {
  const m = await lerBoy();
  const t0 = performance.now();
  const r = fundirMalha(m, { modo: 'auto' });
  const seg = (performance.now() - t0) / 1000;
  assert.equal(r.coresNovas, 8);
  const fundido = r.objetos.find((o) => o.partes > 1);
  assert.ok(fundido && fundido.jeito === 'uniao', JSON.stringify(r.objetos));
  conferirFechada(m);
  // as 9 cores continuam na peça (como filamento da parte ou pintura)
  const areas = areasPorCor(m);
  for (let f = 1; f <= 9; f++) assert.ok((areas.get(f) || 0) > 20, `cor ${f}: ${areas.get(f)}`);
  // sem furo, leque nem face virada (pode sobrar a mão atravessando o bolso: avisado)
  const d = diagnosticar(m, { earcut });
  assert.ok(!d.bambuPedeReparo, frasesDoResumo(d.total).map((f) => f.texto).join('; '));
  if (d.total.cruzamentos) assert.ok(r.avisos.some((a) => /atravessa ela mesma/.test(a)));
  console.log(`  cartoon boy pela união: ${seg.toFixed(1)} s, ${m.indices.length / 3} triângulos`);
});

test('cartoon boy: refeito por voxels de 0,3 mm sai fechado, sem cruzar, com volume perto da união', async () => {
  const u = await lerBoy();
  fundirMalha(u, { modo: 'auto' });
  const volUniao = conferirFechada(u).reduce((a, b) => a + b, 0);
  const m = await lerBoy();
  const est = estimarFundir(m, 0.3);
  const t0 = performance.now();
  const r = fundirMalha(m, { modo: 'voxels', resolucao: 0.3 });
  const seg = (performance.now() - t0) / 1000;
  assert.ok(r.objetos.every((o) => o.jeito === 'voxels'));
  const vol = conferirFechada(m).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(vol - volUniao) / volUniao < 0.02, `volume ${vol} x união ${volUniao}`);
  const d = diagnosticar(m, { earcut });
  assert.equal(d.total.cruzamentos, 0);
  assert.ok(!d.bambuPedeReparo);
  const areas = areasPorCor(m);
  for (let f = 1; f <= 9; f++) assert.ok((areas.get(f) || 0) > 5, `cor ${f}: ${areas.get(f)}`);
  // a estimativa tem a ordem de grandeza certa (entre 1/4 e 4 vezes o tempo de verdade)
  assert.ok(est.segundos > seg / 4 && est.segundos < seg * 4, `estimativa ${est.segundos.toFixed(1)} s x ${seg.toFixed(1)} s`);
  console.log(`  cartoon boy por voxels (0,3 mm): ${seg.toFixed(1)} s (estimativa ${est.segundos.toFixed(1)} s), ${m.indices.length / 3} triângulos`);
});

test('receita: refazer pelos passos dá o mesmo resultado, e o 3MF volta igual', async () => {
  const a = await lerBoy();
  fundirMalha(a, { modo: 'auto', cores: 'auto' });
  const b = await lerBoy();
  const { falhas } = aplicarReceitas(b, [{ tipo: 'fundir', params: { modo: 'auto', cores: 'auto' } }]);
  assert.deepEqual(falhas, []);
  assert.equal(b.indices.length, a.indices.length);
  assert.equal(b.objetos.length, a.objetos.length);
  const volta = await gravarEReler(a);
  assert.equal(volta.indices.length, a.indices.length);
  assert.deepEqual(volta.objetos.map((o) => o.extrusora), a.objetos.map((o) => o.extrusora));
  const ea = [...areasPorCor(a)].filter(([k]) => k > 0).sort((x, y) => x[0] - y[0]);
  const eb = [...areasPorCor(volta)].filter(([k]) => k > 0).sort((x, y) => x[0] - y[0]);
  assert.deepEqual(eb.map(([k]) => k), ea.map(([k]) => k));
  for (let i = 0; i < ea.length; i++) assert.ok(Math.abs(ea[i][1] - eb[i][1]) < 0.5, `área da cor ${ea[i][0]}`);
  assert.ok(volta.filamentos.length >= 9, 'os filamentos novos vão no 3MF');
});
