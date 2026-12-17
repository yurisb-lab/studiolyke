// Etapa 2.4a — dividir para caber na A1: o planejador (menos partes, cortes nos pontos
// estreitos, deitadas), o corte pela receita "caber" (cada parte numerada, deitada e na
// placa), peças fechadas, cores e o 3MF de ida e volta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { criarMalha } from '../../js/base/malha.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { atualizarResumo, corSimples } from '../../js/base/pintura.js';
import { analisar } from '../../js/base/io/pintura-bambu.js';
import * as C from '../../js/oficina/nucleo/corte.js';
import {
  planejarDivisao, partesNaGrade, jeitoDeCaber, ladoUtil, ordemDeMontagem, rotacaoDoJeito, triangulosPorParte, cabeNoQuadrado, casco2d,
} from '../../js/oficina/nucleo/divisao.js';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { operacao, carregarTodas } from '../../js/oficina/operacoes.js';
import { cubinhos } from '../modelos-recorte.mjs';

await carregarTodas();
registrarBiblioteca('earcut', earcut);
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SMILE = join(RAIZ, 'testes', 'modelos', 'boneco_smile_conectores.3mf');
const ARCO = join(RAIZ, 'testes', 'modelos', 'arco_rendilhado_A.3mf');
const L = ladoUtil();
const BISCOITO = { comprimento: 'auto', espessura: 3, quantos: 'auto', folga: 0.15 };

const malhaDe = (geo, nome = 'Arco') => criarMalha({ ...geo, objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora: 1 }] });
const barra = (comp, lado = 10) => cubinhos(() => true, [comp / lado, 1, 1], lado);

function caixaDe(m, o) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    for (let e = 0; e < 3; e++) { const x = m.posicoes[m.indices[k] * 3 + e]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
  }
  return { min: lo, max: hi, tamanho: [0, 1, 2].map((e) => hi[e] - lo[e]) };
}

function conferirFechada(m, objetos = m.objetos) {
  for (const o of objetos) {
    const lados = new Map();
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      for (let e = 0; e < 3; e++) {
        const k = m.indices[t * 3 + e] * 4194304 + m.indices[t * 3 + (e + 1) % 3];
        lados.set(k, (lados.get(k) || 0) + 1);
      }
    }
    for (const [k, n] of lados) {
      const a = Math.floor(k / 4194304), b = k - a * 4194304;
      assert.equal(n, 1, `"${o.nome}": lado ${a},${b} repetido`);
      assert.equal(lados.get(b * 4194304 + a), 1, `"${o.nome}": lado ${a},${b} sem o par (furo)`);
    }
  }
}

/** Toda peça cabe na mesa da A1 do jeito que ficou (sem girar mais nada). */
function conferirNaMesa(m, objetos = m.objetos) {
  for (const o of objetos) {
    const t = caixaDe(m, o).tamanho;
    assert.ok(t[0] <= L + 1e-6 && t[1] <= L + 1e-6 && t[2] <= 256 + 1e-6, `"${o.nome}" ${t.map((x) => x.toFixed(1)).join(' × ')} não cabe na mesa`);
  }
}

/** Cada objeto numa placa, e dentro dela. */
function conferirPlacas(m) {
  m.objetos.forEach((o, io) => {
    const n = m.placas.filter((p) => p.objetos.includes(io)).length;
    assert.equal(n, 1, `"${o.nome}" em ${n} placas`);
  });
}

/** Área de cada filamento num objeto (pintura fina incluída). */
function areasDoObjeto(m, o) {
  const fil = o.partes[0].extrusora || o.extrusora;
  const p = m.posicoes, idx = m.indices, cor = m.pinturaCor;
  const areas = {};
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const P = [0, 1, 2].map((q) => [p[idx[t * 3 + q] * 3], p[idx[t * 3 + q] * 3 + 1], p[idx[t * 3 + q] * 3 + 2]]);
    const u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], v = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
    const a = 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    const e = cor ? corSimples(cor, t) : 0;
    if (e === -1) {
      const an = analisar(cor.codigos, cor.inicio[t], cor.inicio[t + 1]);
      for (let s = 0; s < an.areas.length; s++) if (an.areas[s] > 0) { const f = s || fil; areas[f] = (areas[f] || 0) + a * an.areas[s]; }
    } else { const f = e || fil; areas[f] = (areas[f] || 0) + a; }
  }
  return areas;
}

/** Aumenta um objeto (no lugar, a partir do canto) para ele não caber na mesa. */
function aumentar(m, io, f) {
  const o = m.objetos[io];
  const c = caixaDe(m, o);
  const p = m.posicoes, visto = new Set();
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    const v = m.indices[k];
    if (visto.has(v)) continue;
    visto.add(v);
    for (let e = 0; e < 3; e++) p[v * 3 + e] = c.min[e] + (p[v * 3 + e] - c.min[e]) * f;
  }
}

async function idaEVolta(m) {
  const { pedacos } = await gravar3mf(m);
  const bytes = new Uint8Array(pedacos.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of pedacos) { bytes.set(x, o); o += x.length; }
  const v = await ler3mf(bytes, JSZip);
  if (v.pinturaCor) atualizarResumo(v);
  return v;
}

/** Parâmetros da receita "caber" a partir do plano (como o app manda). */
function receita(plano, { biscoito = BISCOITO, deitadas = false } = {}) {
  return {
    planos: plano.planos.map((p) => ({ origem: p.origem, normal: p.normal, ponto: p.ponto })),
    objetos: [plano.objeto],
    posicao: 'deitada',
    biscoito,
    caber: { deitadas, jeitos: plano.partes.map((p) => ({ ponto: p.ponto, baixo: p.baixo })) },
    nome: 'teste',
  };
}

// ---------------------------------------------------------------------------
// o planejador

test('mesa útil da A1: 252 mm (2 mm de margem de cada lado)', () => {
  assert.equal(L, 252);
});

test('caber no quadrado: em pé, na diagonal (só quando precisa) e não cabe', () => {
  const pontos = (w, h, ang) => {
    const c = Math.cos(ang), s = Math.sin(ang);
    const xs = [], ys = [];
    for (const [x, y] of [[0, 0], [w, 0], [w, h], [0, h]]) { xs.push(c * x - s * y); ys.push(s * x + c * y); }
    return casco2d(xs, ys, 4);
  };
  const reto = cabeNoQuadrado(pontos(200, 100, 0.3), L);
  assert.ok(reto && !reto.diagonal && Math.abs(Math.max(...reto.medidas) - 200) < 1e-6);
  const diag = cabeNoQuadrado(pontos(330, 15, 0), L);
  assert.ok(diag && diag.diagonal && Math.max(...diag.medidas) <= L + 1e-6, 'barra de 330 × 15 cabe na diagonal');
  assert.equal(cabeNoQuadrado(pontos(380, 15, 0), L), null, '380 mm não cabe nem na diagonal (diagonal da mesa: 356 mm)');
});

test('peça que já cabe (ou cabe girando) não é dividida', () => {
  const m = malhaDe(barra(200));
  const r = planejarDivisao(m, 0);
  assert.ok(r.cabe && r.planos.length === 0 && r.partes.length === 0);
  const fina = planejarDivisao(malhaDe(barra(330, 15)), 0);
  assert.ok(fina.cabe && fina.jeito.diagonal, 'barra de 330 mm: cabe na diagonal');
});

test('girar para caber: a rotação do jeito achado põe a barra de 330 mm dentro da mesa', () => {
  const m = malhaDe(barra(330, 15));
  const r = planejarDivisao(m, 0);
  const R = rotacaoDoJeito(r.jeito);
  const det = R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1]) - R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0]) + R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0]);
  assert.ok(Math.abs(det - 1) < 1e-9, 'giro de verdade (sem espelhar)');
  const p = m.posicoes, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < p.length / 3; v++) {
    for (let e = 0; e < 3; e++) {
      const x = R[e][0] * p[v * 3] + R[e][1] * p[v * 3 + 1] + R[e][2] * p[v * 3 + 2];
      lo[e] = Math.min(lo[e], x); hi[e] = Math.max(hi[e], x);
    }
  }
  const t = [0, 1, 2].map((e) => hi[e] - lo[e]);
  assert.ok(t[0] <= L + 1e-6 && t[1] <= L + 1e-6 && Math.abs(t[2] - 15) < 1e-6, t.join(' × '));
});

test('barra de 600 mm: 2 partes (a grade de cortes iguais daria 3)', () => {
  const m = malhaDe(barra(600, 40));
  const r = planejarDivisao(m, 0);
  assert.equal(r.partes.length, 2);
  assert.equal(partesNaGrade(C.caixaDeObjetos(m, [0])), 3);
  assert.ok(r.partes.every((p) => p.cabe));
});

test('arco em U de 300 × 300 mm: 2 partes; "só deitadas" dá 3, todas deitadas; nunca mais que a grade', () => {
  const m = malhaDe(cubinhos((i, j, k) => i < 4 || i >= 26 || k >= 26, [30, 4, 30], 10));
  const r = planejarDivisao(m, 0);
  assert.equal(r.partes.length, 2);
  assert.ok(r.partes.length <= partesNaGrade(C.caixaDeObjetos(m, [0])));
  const d = planejarDivisao(m, 0, { deitadas: true });
  assert.equal(d.partes.length, 3);
  assert.ok(d.partes.every((p) => p.deitada && p.cabe));
});

test('placa de 360 × 340 mm com furos: 4 partes, todas deitadas, cortes retos', () => {
  const m = malhaDe(cubinhos((i, j) => (i % 4) !== 2 || (j % 4) !== 2, [90, 85, 9], 4), 'Rendilhado');
  const t0 = performance.now();
  const r = planejarDivisao(m, 0);
  const s = (performance.now() - t0) / 1000;
  assert.equal(r.partes.length, 4);
  assert.ok(r.partes.every((p) => p.deitada && p.cabe));
  for (const p of r.planos) assert.ok(Math.max(...p.normal.map(Math.abs)) > 0.999, `corte reto (${p.normal})`);
  assert.ok(s < 8, `${s.toFixed(1)} s`);
});

test('ordem de montagem: de baixo para cima, depois da esquerda para a direita', () => {
  const itens = [
    { id: 'c', min: [0, 0, 100], max: [50, 50, 150] },
    { id: 'b', min: [60, 0, 0], max: [100, 50, 50] },
    { id: 'a', min: [0, 0, 0], max: [50, 50, 50] },
  ];
  assert.deepEqual(ordemDeMontagem(itens).map((x) => x.id), ['a', 'b', 'c']);
});

test('prévia: cada triângulo da peça cai numa parte (cores por parte)', () => {
  const m = malhaDe(barra(600, 40));
  const r = planejarDivisao(m, 0);
  const tris = triangulosPorParte(r.mapa, m.posicoes, m.indices, [{ t0: 0, t1: m.indices.length / 3 }]);
  assert.equal(tris.size, 2);
  const total = [...tris.values()].reduce((s, a) => s + a.length / 9, 0);
  assert.equal(total, m.indices.length / 3);
});

test('jeito de caber: a placa fina em pé é reconhecida (não é "deitada")', () => {
  const pts = [];
  for (const x of [0, 240]) for (const y of [0, 4]) for (const z of [0, 240]) pts.push(x, y, z);
  const j = jeitoDeCaber(Float64Array.from(pts), L);
  assert.ok(j && j.deitada && Math.abs(j.medidas[2] - 4) < 1e-6, 'deita pelo lado largo');
});

// ---------------------------------------------------------------------------
// o corte pela receita "caber"

test('arco em U dividido pela receita: partes numeradas, fechadas, deitadas no melhor jeito e na mesa', () => {
  const m = malhaDe(cubinhos((i, j, k) => i < 4 || i >= 26 || k >= 26, [30, 4, 30], 10), 'Arco U');
  const plano = planejarDivisao(m, 0);
  const r = operacao('cortar').aplicar(m, receita(plano));
  const partes = m.objetos.filter((o) => /^Arco U · \d$/.test(o.nome));
  assert.deepEqual(partes.map((o) => o.nome).sort(), ['Arco U · 1', 'Arco U · 2']);
  assert.equal(r.info.pecas.length, 2);
  assert.ok(r.info.pecas.every((p) => p.cabe && p.placa >= 1));
  assert.ok(r.info.biscoitos + r.info.pinos >= 1);
  conferirFechada(m);
  conferirNaMesa(m);
  conferirPlacas(m);
  // cada objeto apoiado na mesa
  for (const o of m.objetos) assert.ok(Math.abs(caixaDe(m, o).min[2]) < 1e-6, `"${o.nome}" no chão`);
  // a receita refaz igual
  const m2 = malhaDe(cubinhos((i, j, k) => i < 4 || i >= 26 || k >= 26, [30, 4, 30], 10), 'Arco U');
  operacao('cortar').aplicar(m2, receita(plano));
  assert.deepEqual(Array.from(m2.indices), Array.from(m.indices));
});

test('o plano de um corte só vale para a parte que tem o ponto (a outra metade fica inteira)', () => {
  // L de 400 × 400: o 2º corte é só numa das metades do 1º
  const m = malhaDe(cubinhos((i, j, k) => i < 4 || k < 4, [40, 4, 40], 10), 'L');
  const plano = planejarDivisao(m, 0);
  assert.equal(plano.partes.length, 3);
  cortarComPlanos(m, receita(plano, { biscoito: null }));
  assert.equal(m.objetos.length, 3, 'três partes, nenhum pedaço a mais');
  conferirFechada(m);
  conferirNaMesa(m);
});

test('arco rendilhado A2 aumentado 2× (367 × 340 mm): 2 partes que cabem, fechadas, e o 3MF de ida e volta', { skip: !existsSync(ARCO) }, async () => {
  const m = await ler3mf(readFileSync(ARCO), JSZip);
  const io = 7;
  aumentar(m, io, 2);
  const nome = m.objetos[io].nome;
  const outros = m.objetos.length - 1;
  const t0 = performance.now();
  const plano = planejarDivisao(m, io);
  const t1 = performance.now();
  const r = cortarComPlanos(m, receita(plano));
  const t2 = performance.now();
  console.log(`  arco A2 2×: ${plano.partes.length} partes, planejado em ${((t1 - t0) / 1000).toFixed(1)} s e cortado em ${((t2 - t1) / 1000).toFixed(1)} s (${r.biscoitos} biscoitos, ${r.pinos} pinos)`);
  assert.equal(plano.partes.length, 2);
  const partes = m.objetos.filter((o) => o.nome.startsWith(`${nome} · `));
  assert.equal(partes.length, 2);
  conferirFechada(m, partes);
  conferirNaMesa(m, partes);
  assert.ok(partes.every((o) => r.pecas.find((p) => p.nome === o.nome).deitada), 'as duas deitadas');
  assert.ok(m.objetos.length >= outros + 2);
  const v = await idaEVolta(m);
  assert.equal(v.objetos.length, m.objetos.length);
  assert.deepEqual(v.objetos.map((o) => o.nome), m.objetos.map((o) => o.nome));
  conferirFechada(v, v.objetos.filter((o) => o.nome.startsWith(`${nome} · `)));
  assert.equal(v.placas.length, m.placas.length);
});

test('smile: cabeça e braços aumentados 4× (309 × 357 × 265 mm): partes que cabem, fechadas, e as cores ficam', { skip: !existsSync(SMILE) }, async () => {
  const m = await ler3mf(readFileSync(SMILE), JSZip);
  atualizarResumo(m);
  const io = 0;
  aumentar(m, io, 4);
  const nome = m.objetos[io].nome;
  const a0 = areasDoObjeto(m, m.objetos[io]);
  const t0 = performance.now();
  const plano = planejarDivisao(m, io);
  const r = cortarComPlanos(m, receita(plano));
  const s = (performance.now() - t0) / 1000;
  console.log(`  smile 4×: ${plano.partes.length} partes em ${s.toFixed(1)} s (${r.biscoitos} biscoitos, ${r.pinos} pinos; ${r.avisos.join(' ') || 'sem avisos'})`);
  assert.ok(plano.partes.length <= 4, `${plano.partes.length} partes`);
  const partes = m.objetos.filter((o) => o.nome.startsWith(`${nome} · `));
  assert.equal(partes.length, plano.partes.length);
  conferirFechada(m, partes);
  // 2.4b: o mapa de montagem tem todos os encaixes, e cada emenda ganhou o número
  const emendas = r.emendas.flatMap((g) => g.emendas);
  assert.ok(emendas.length >= plano.partes.length - 1);
  assert.equal(emendas.reduce((s, e) => s + e.biscoitos + e.pinos, 0), r.biscoitos + r.pinos);
  assert.ok(emendas.every((e) => e.gravado), emendas.filter((e) => !e.gravado).map((e) => `${e.a}-${e.b}`).join(', '));
  conferirNaMesa(m, partes);
  assert.ok(r.pecas.every((p) => p.cabe));
  // a pintura: cada cor pintada tem a mesma área (as tampas dos cortes entram só na cor da peça)
  const a1 = {};
  for (const o of partes) for (const [k, a] of Object.entries(areasDoObjeto(m, o))) a1[k] = (a1[k] || 0) + a;
  const corDaPeca = String(m.objetos[io].partes[0].extrusora || m.objetos[io].extrusora);
  for (const k of Object.keys(a0)) {
    if (k === corDaPeca) assert.ok(a1[k] >= a0[k] * (1 - 1e-6));
    else assert.ok(Math.abs(a1[k] - a0[k]) < a0[k] * 1e-3 + 1e-3, `cor ${k}: ${a1[k]} ≠ ${a0[k]}`);
  }
  const v = await idaEVolta(m);
  assert.equal(v.objetos.length, m.objetos.length);
  assert.ok(s < 30, `${s.toFixed(1)} s`);
});
