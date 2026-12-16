// Etapa 1.11c2 — alisar a superfície: tira o ruído sem murchar, nenhum ponto anda mais
// que o limite, quinas ficam no lugar, os triângulos (e a pintura) não mudam, a malha
// continua fechada e a receita refaz igual.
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
import { atualizarResumo } from '../../js/base/pintura.js';
import { compactar } from '../../js/oficina/nucleo/selecao.js';
import { diagnosticar } from '../../js/oficina/nucleo/diagnostico.js';
import { pintarPorRegiao } from '../../js/base/io/pintura-bambu.js';
import { alisarMalha } from '../../js/oficina/ops/alisar.js';
import { fundirMalha } from '../../js/oficina/ops/fundir.js';
import { ErroAlisar } from '../../js/oficina/nucleo/alisar.js';
import { aplicarReceitas, operacao } from '../../js/oficina/operacoes.js';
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
const BOY = join(RAIZ, 'testes', 'modelos', 'cartoon boy 3d model(1).3mf');

/** Sorteio repetível. */
function sorteio(semente = 7) {
  let s = semente;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Bola de raio 10 com ruído na direção do raio (o mesmo para pontos na mesma posição). */
function bolaComRuido(amplitude = 0.1, semente = 7) {
  const g = M.bola(10, [0, 0, 10], 96, 64);
  const P = g.posicoes, rnd = sorteio(semente), ruido = new Map();
  for (let i = 0; i < P.length; i += 3) {
    const k = `${P[i]},${P[i + 1]},${P[i + 2]}`;
    let n = ruido.get(k);
    if (n === undefined) { n = (rnd() - 0.5) * amplitude; ruido.set(k, n); }
    const x = P[i], y = P[i + 1], z = P[i + 2] - 10, l = Math.hypot(x, y, z);
    P[i] += (x / l) * n; P[i + 1] += (y / l) * n; P[i + 2] += (z / l) * n;
  }
  return g;
}

const erroDoRaio = (P) => {
  let e = 0;
  for (let i = 0; i < P.length; i += 3) e += (Math.hypot(P[i], P[i + 1], P[i + 2] - 10) - 10) ** 2;
  return Math.sqrt(e / (P.length / 3));
};

function volume(m) {
  const P = m.posicoes, I = m.indices;
  let v = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
  }
  return v;
}

/** Maior distância entre a posição de antes e a de depois de cada ponto. */
function andouNoMaximo(antes, depois) {
  let m = 0;
  for (let i = 0; i < antes.length; i += 3) m = Math.max(m, Math.hypot(depois[i] - antes[i], depois[i + 1] - antes[i + 1], depois[i + 2] - antes[i + 2]));
  return m;
}

test('bola com ruído: fica mais redonda, sem murchar, e nenhum ponto anda mais que 0,15 mm', () => {
  const m = M.peca(bolaComRuido(0.1));
  const antes = m.posicoes.slice(), I0 = m.indices.slice();
  const e0 = erroDoRaio(m.posicoes), v0 = volume(m);
  const r = alisarMalha(m, {});
  const e1 = erroDoRaio(m.posicoes), v1 = volume(m);
  assert.ok(e1 < e0 * 0.65, `ruído ${e0.toFixed(4)} → ${e1.toFixed(4)} mm`);
  assert.ok(Math.abs(v1 - v0) / v0 < 0.005, `volume ${v0.toFixed(1)} → ${v1.toFixed(1)} (não murcha)`);
  assert.ok(andouNoMaximo(antes, m.posicoes) <= 0.15 + 1e-5);
  assert.ok(r.maximo <= 0.15 + 1e-9 && r.pontos > 1000, r.frase);
  assert.deepEqual(m.indices, I0, 'os triângulos não mudam');
});

test('o limite vale: com 0,03 mm ninguém anda mais que isso', () => {
  const m = M.peca(bolaComRuido(0.2, 3));
  const antes = m.posicoes.slice();
  alisarMalha(m, { intensidade: 10, limite: 0.03 });
  assert.ok(andouNoMaximo(antes, m.posicoes) <= 0.03 + 1e-5);
});

test('mais intensidade alisa mais', () => {
  const a = M.peca(bolaComRuido(0.1, 11)), b = M.peca(bolaComRuido(0.1, 11));
  alisarMalha(a, { intensidade: 1 });
  alisarMalha(b, { intensidade: 10 });
  assert.ok(erroDoRaio(b.posicoes) < erroDoRaio(a.posicoes), `${erroDoRaio(a.posicoes)} x ${erroDoRaio(b.posicoes)}`);
});

test('cubo com ruído: as quinas e os cantos ficam no lugar, as faces ficam mais planas', () => {
  const g = M.cuboGrade(20, 10);
  const P = g.posicoes, rnd = sorteio(5);
  const naQuina = (i) => [0, 1, 2].filter((e) => P[i + e] === 0 || P[i + e] === 20).length >= 2;
  const quinas = [];
  for (let i = 0; i < P.length; i += 3) {
    if (naQuina(i)) { quinas.push(i); continue; }
    // ruído só para fora/dentro da face
    for (let e = 0; e < 3; e++) if (P[i + e] === 0 || P[i + e] === 20) P[i + e] += (rnd() - 0.5) * 0.1;
  }
  const m = M.peca(g);
  const antes = m.posicoes.slice();
  const fora = (Q) => { let s = 0, n = 0; for (let i = 0; i < Q.length; i += 3) for (let e = 0; e < 3; e++) { const d = Math.min(Math.abs(Q[i + e]), Math.abs(Q[i + e] - 20)); if (d < 0.2) { s += d * d; n++; } } return Math.sqrt(s / n); };
  alisarMalha(m, {});
  for (const i of quinas) assert.deepEqual([m.posicoes[i], m.posicoes[i + 1], m.posicoes[i + 2]], [antes[i], antes[i + 1], antes[i + 2]], 'quina parada');
  assert.ok(fora(m.posicoes) < fora(antes) * 0.75, `faces ${fora(antes).toFixed(4)} → ${fora(m.posicoes).toFixed(4)} mm`);
});

test('a pintura fina fica igual (os triângulos não mudam)', () => {
  const m = M.peca(bolaComRuido(0.1));
  const P = m.posicoes, I = m.indices, cods = [], ini = [0];
  for (let t = 0; t < I.length / 3; t++) {
    const pts = [0, 1, 2].map((k) => [P[I[t * 3 + k] * 3], P[I[t * 3 + k] * 3 + 1], P[I[t * 3 + k] * 3 + 2]]);
    cods.push(...pintarPorRegiao(pts[0], pts[1], pts[2], (x, y, z) => (z > 14 && x > 0 ? 2 : 0), 4));
    ini.push(cods.length);
  }
  m.pinturaCor = { codigos: Uint8Array.from(cods), inicio: Uint32Array.from(ini) };
  atualizarResumo(m);
  const c0 = m.pinturaCor.codigos.slice(), i0 = m.pinturaCor.inicio.slice();
  alisarMalha(m, {});
  assert.deepEqual(m.pinturaCor.codigos, c0);
  assert.deepEqual(m.pinturaCor.inicio, i0);
});

test('só na seleção: fora dela nenhum ponto anda', () => {
  const m = M.peca(bolaComRuido(0.1));
  const nT = m.indices.length / 3;
  const sel = new Uint8Array(nT);
  for (const t of M.triangulosOnde(m, (x, y, z) => z > 12)) sel[t] = 255;
  const antes = m.posicoes.slice();
  const r = alisarMalha(m, { selecao: compactar(sel) });
  assert.ok(r.pontos > 100);
  const I = m.indices;
  const dentro = new Uint8Array(m.posicoes.length / 3);
  for (let t = 0; t < nT; t++) if (sel[t]) for (let k = 0; k < 3; k++) dentro[I[t * 3 + k]] = 1;
  for (let t = 0; t < nT; t++) if (!sel[t]) for (let k = 0; k < 3; k++) dentro[I[t * 3 + k]] = 0;
  for (let v = 0; v < dentro.length; v++) {
    if (dentro[v]) continue;
    assert.equal(m.posicoes[v * 3 + 2], antes[v * 3 + 2], `ponto ${v} fora da seleção andou`);
  }
});

test('pontos repetidos na mesma posição andam juntos (a malha não abre)', () => {
  const m = M.peca(M.soltarPontos(bolaComRuido(0.1)));
  alisarMalha(m, {});
  const P = m.posicoes, onde = new Map();
  // depois de alisar, os pontos que eram iguais continuam iguais: soldar dá a bola fechada de novo
  const original = M.soltarPontos(bolaComRuido(0.1));
  for (let v = 0; v < P.length / 3; v++) {
    const k = `${original.posicoes[v * 3]},${original.posicoes[v * 3 + 1]},${original.posicoes[v * 3 + 2]}`;
    const p = `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`;
    if (onde.has(k)) assert.equal(onde.get(k), p);
    else onde.set(k, p);
  }
});

test('valores fora do lugar são recusados', () => {
  const m = M.peca(M.cuboGrade(20, 4));
  assert.throws(() => alisarMalha(m, { intensidade: 0 }), ErroAlisar);
  assert.throws(() => alisarMalha(m, { limite: 1 }), ErroAlisar);
  assert.throws(() => alisarMalha(m, { quina: 5 }), ErroAlisar);
});

test('cartoon boy fundido e alisado: fechado, nada passa de 0,15 mm, receita igual e 3MF ida e volta', async () => {
  const ler = async () => ler3mf(readFileSync(BOY), JSZip);
  const m = await ler();
  fundirMalha(m, { modo: 'auto' });
  const antes = m.posicoes.slice();
  const t0 = performance.now();
  const r = alisarMalha(m, { intensidade: 5 });
  const ms = performance.now() - t0;
  assert.ok(andouNoMaximo(antes, m.posicoes) <= 0.15 + 1e-5);
  assert.ok(r.pontos > 10000, r.frase);
  const d = diagnosticar(m, { earcut });
  assert.ok(!d.bambuPedeReparo, 'continua fechado');
  // pelos passos (receita) dá igual
  const b = await ler();
  const { falhas } = aplicarReceitas(b, [
    { tipo: 'fundir', params: { modo: 'auto' } },
    { tipo: 'alisar', params: { intensidade: 5 } },
  ]);
  assert.deepEqual(falhas, []);
  assert.deepEqual(b.posicoes, m.posicoes);
  assert.equal(operacao('alisar').rotulo({ limite: 0.15 }), 'Alisar a superfície (0,15 mm)');
  // 3MF ida e volta
  const modeloProjeto = JSON.parse(readFileSync(join(RAIZ, 'assets', 'presets', 'projeto-a1.json'), 'utf8'));
  const g = await gravar3mf(m, { modeloProjeto });
  const volta = await ler3mf(Buffer.concat(g.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length))), JSZip);
  assert.equal(volta.indices.length, m.indices.length);
  assert.ok(andouNoMaximo(m.posicoes, volta.posicoes) < 1e-3);
  console.log(`  cartoon boy alisado em ${(ms / 1000).toFixed(2)} s: ${r.frase}`);
});
