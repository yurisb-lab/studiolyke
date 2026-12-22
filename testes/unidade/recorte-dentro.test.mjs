// Etapas 1.11c4 a 1.11c6 — recorte pela cor quando a tampa reta não fecha:
//   1.11c4 face de encaixe por dentro (voxels + manifold): peças fechadas, volume somando,
//          a face entra reta na pele, o cartoon boy sai recortado;
//   1.11c5 pinos na face do recorte (plana ou curva): furo nas duas peças, pino solto;
//   1.11c6 corte reto perto da cor: as cores da linha e a troca de cor no corte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import Manifold from 'manifold-3d';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { corSimples } from '../../js/base/pintura.js';
import { todasAsPartes, filamentoDaParte } from '../../js/base/projeto.js';
import { criarContexto, compactar } from '../../js/oficina/nucleo/selecao.js';
import { coresDaLinha, planoDaSelecao } from '../../js/oficina/nucleo/corte.js';
import { cortadorPorDentro } from '../../js/oficina/nucleo/face-dentro.js';
import { recortarMalha } from '../../js/oficina/ops/recortar.js';
import { fundirMalha } from '../../js/oficina/ops/fundir.js';
import { carregarTodas, operacaoPronta } from '../../js/oficina/operacoes.js';
import { cilindro, pintada } from '../modelos-recorte.mjs';

await carregarTodas();
registrarBiblioteca('earcut', earcut);
const wasm = await Manifold();
wasm.setup();
registrarBiblioteca('manifold', wasm);

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BOY = join(RAIZ, 'testes', 'modelos', 'cartoon boy 3d model(1).3mf');

async function gravarEReler(malha) {
  const modeloProjeto = JSON.parse(readFileSync(join(RAIZ, 'assets', 'presets', 'projeto-a1.json'), 'utf8'));
  const r = await gravar3mf(malha, { modeloProjeto });
  const buf = Buffer.concat(r.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
  return ler3mf(buf, JSZip);
}

/** Cada objeto fechado (aresta em 2 triângulos, sentidos opostos); devolve o volume de cada um. */
function conferirFechados(m) {
  return m.objetos.map((o) => {
    const ar = new Map();
    let vol = 0;
    const P = m.posicoes, I = m.indices;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
      for (let k = 0; k < 3; k++) {
        const a = v[k], b = v[(k + 1) % 3];
        const ch = a < b ? a * 4194304 + b : b * 4194304 + a;
        const x = ar.get(ch) || { n: 0, s: 0 };
        x.n++; x.s += a < b ? 1 : -1;
        ar.set(ch, x);
      }
      const [A, B, C] = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
      vol += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
    }
    for (const [k, x] of ar) assert.ok(x.n === 2 && x.s === 0, `aresta ${k} de "${o.nome}" com ${x.n} triângulos`);
    assert.ok(vol > 0, `volume de "${o.nome}" positivo`);
    return vol;
  });
}

/** Seleção (por triângulo) de uma cor: pintura de uma cor só ou o filamento da parte. */
function mascaraDaCor(m, c, so = null) {
  const n = m.indices.length / 3, mk = new Uint8Array(n);
  for (const { parte, objeto } of todasAsPartes(m)) {
    if (so && objeto !== so) continue;
    const fil = filamentoDaParte(parte, objeto);
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const e = m.pinturaCor ? corSimples(m.pinturaCor, t) : 0;
      if (e === -1) mk[t] = c; else if ((e > 0 ? e : fil) === c) mk[t] = 255;
    }
  }
  return mk;
}

// perna (cilindro r 6, 60 mm) com a cor 2 acima de z = 30
const perna = () => pintada(cilindro(6, 60, 64, 120), (x, y, z) => (z > 30 ? 2 : 0), 0);
const VOL_CIMA = Math.PI * 36 * 30;

// ---------- 1.11c4 ----------

test('1.11c4: cortador por dentro de um cilindro com a cor de cima é fechado e passa na linha da cor', () => {
  const g = cilindro(6, 60, 64, 120);
  const P = Float64Array.from(g.posicoes), T = g.indices, n = T.length / 3;
  const sel = new Uint8Array(n);
  for (let t = 0; t < n; t++) sel[t] = (P[T[t * 3] * 3 + 2] + P[T[t * 3 + 1] * 3 + 2] + P[T[t * 3 + 2] * 3 + 2]) / 3 > 30 ? 1 : 0;
  const m = pintada(g, () => 0, 0);
  const viz = criarContexto(m).viz;
  const c = cortadorPorDentro(P, T, n, sel, viz);
  assert.ok(c.T.length > 100);
  // fechado e virado para fora
  const mf = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: c.V, triVerts: c.T }));
  assert.equal(mf.status(), 'NoError');
  assert.ok(mf.volume() > 0);
  // dentro do cilindro, a face fica em z = 30 (± meia célula)
  let pertos = 0, total = 0;
  for (let i = 0; i < c.V.length; i += 3) {
    const r = Math.hypot(c.V[i], c.V[i + 1]);
    if (r > 4 || c.V[i + 2] > 45 || c.V[i + 2] < 15) continue;
    total++;
    if (Math.abs(c.V[i + 2] - 30) < c.h) pertos++;
  }
  assert.ok(total > 20 && pertos / total > 0.95, `${pertos}/${total} pontos da face perto de z = 30`);
  mf.delete();
});

test('1.11c4: recorte com a face por dentro sai fechado e com o volume certo', () => {
  const m = perna();
  const r = recortarMalha(m, mascaraDaCor(m, 2), { faceDentro: 'sempre' });
  assert.ok(r.avisos.some((a) => /por dentro da peça/.test(a)), r.avisos.join(' | '));
  const vols = conferirFechados(m);
  assert.equal(vols.length, 2);
  const total = vols[0] + vols[1];
  assert.ok(Math.abs(total - Math.PI * 36 * 60) / total < 0.01, `volume total ${total}`);
  assert.ok(Math.abs(vols[1] - VOL_CIMA) / VOL_CIMA < 0.03, `peça de cima ${vols[1]} x ${VOL_CIMA}`);
  assert.equal(m.objetos[1].extrusora, 2);
  // a face é reta (nada prende)
  assert.ok(!r.avisos.some((a) => /prender/.test(a)));
});

test('1.11c4: refazer dá o mesmo resultado e o 3MF volta fechado', async () => {
  const a = perna();
  recortarMalha(a, mascaraDaCor(a, 2), { faceDentro: 'sempre' });
  const b = perna();
  recortarMalha(b, mascaraDaCor(b, 2), { faceDentro: 'sempre' });
  assert.equal(b.indices.length, a.indices.length, 'o mesmo resultado nas duas vezes');
  const volta = await gravarEReler(a);
  assert.equal(volta.objetos.length, 2);
  conferirFechados(volta);
});

// ---------- 1.11c5 ----------

test('1.11c5: pino na face do recorte: furo nas duas peças, pino solto, tudo fechado', () => {
  const m = perna();
  const r = recortarMalha(m, mascaraDaCor(m, 2), { encaixe: 'pino', folga: 0.15 });
  assert.ok(r.avisos.some((a) => /1 pino \(Ø5\)/.test(a)), r.avisos.join(' | '));
  const vols = conferirFechados(m);
  assert.equal(vols.length, 3, 'corpo, peça e pino');
  // os furos tiram volume das duas peças (Ø5,3 com chanfro, ~6,4 mm de cada lado)
  const furo = Math.PI * 2.65 * 2.65 * 6.4;
  assert.ok(vols[0] < Math.PI * 36 * 30 - furo * 0.9, `corpo ${vols[0]}`);
  assert.ok(vols[1] < VOL_CIMA - furo * 0.9, `peça ${vols[1]}`);
  // o pino: Ø5 × 12, achatado embaixo (um pouco menos que o cilindro inteiro)
  const pino = Math.PI * 6.25 * 12;
  assert.ok(vols[2] < pino && vols[2] > pino * 0.8, `pino ${vols[2]} x ${pino}`);
  const caixa = [Infinity, -Infinity];
  const o = m.objetos[2];
  for (let i = o.primeiroTriangulo * 3; i < (o.primeiroTriangulo + o.numTriangulos) * 3; i++) {
    const z = m.posicoes[m.indices[i] * 3 + 2];
    caixa[0] = Math.min(caixa[0], z); caixa[1] = Math.max(caixa[1], z);
  }
  assert.ok(Math.abs(caixa[0]) < 1e-6, 'o pino deita na mesa');
});

test('1.11c5: peça fina demais para o pino avisa e sai sem pino', () => {
  const m = pintada(cilindro(2.6, 30, 48, 60), (x, y, z) => (z > 15 ? 2 : 0), 0);
  const r = recortarMalha(m, mascaraDaCor(m, 2), { encaixe: 'pino' });
  assert.ok(r.avisos.some((a) => /sem pino/.test(a)), r.avisos.join(' | '));
  assert.equal(conferirFechados(m).length, 2);
});

test('1.11c5: receitas antigas (sem "encaixe") continuam sem pino', () => {
  const m = perna();
  const op = operacaoPronta('recortar');
  op.aplicar(m, { selecao: compactar(mascaraDaCor(m, 2)), linha: 'seguir', posicao: 'deitada' });
  assert.equal(conferirFechados(m).length, 2);
  assert.ok(!m.objetos.some((o) => /pino/.test(o.nome)));
});

// ---------- 1.11c6 ----------

test('1.11c6: corte reto perto da cor acha as duas cores, o lado da peça e a faixa', () => {
  // a linha da cor ondula 1 mm em volta de z = 30
  const m = pintada(cilindro(6, 60, 64, 120), (x, y, z) => (z > 30 + Math.sin(3 * Math.atan2(y, x)) ? 2 : 1), 0);
  const ctx = criarContexto(m);
  const mk = new Uint8Array(m.indices.length / 3);
  for (let t = 0; t < mk.length; t++) if (corSimples(m.pinturaCor, t) === 2) mk[t] = 255;
  const pl = planoDaSelecao(m, ctx.viz, mk);
  const corDe = (t) => { const e = corSimples(m.pinturaCor, t); return e > 0 ? e : 0; };
  const l = coresDaLinha(m, ctx.viz, mk, pl, corDe);
  assert.deepEqual(l.cores, [2, 1]);
  assert.ok(l.faixa >= 1 && l.faixa <= 2, `faixa ${l.faixa}`);
  // a seleção (cima) fica do lado para onde a normal aponta
  const lado = Math.sign(pl.normal[2]) * l.lado;
  assert.equal(lado, 1);
  // o ponto do contorno fica na pele (r = 6) e no plano
  assert.ok(Math.abs(Math.hypot(l.ponto[0], l.ponto[1]) - 6) < 0.5);
  const d = (l.ponto[0] - pl.origem[0]) * pl.normal[0] + (l.ponto[1] - pl.origem[1]) * pl.normal[1] + (l.ponto[2] - pl.origem[2]) * pl.normal[2];
  assert.ok(Math.abs(d) < 1e-6);
});

test('1.11c6: o corte com "faixas" deixa a troca de cor exatamente no corte', () => {
  const m = pintada(cilindro(6, 60, 64, 120), (x, y, z) => (z > 30 + Math.sin(3 * Math.atan2(y, x)) ? 2 : 1), 0);
  const op = operacaoPronta('cortar');
  op.aplicar(m, {
    planos: [{ origem: [0, 0, 30.2], normal: [0, 0, 1], cores: [2, 1], faixa: 1.5 }],
    objetos: [0], posicao: 'no-lugar', faixas: true, limite: { ponto: [6, 0, 30.2], lado: 1 }, nome: 'Perna',
  });
  assert.equal(m.objetos.length, 2);
  // cada parte de uma cor só
  for (const o of m.objetos) {
    const cores = new Set();
    for (const { parte, objeto } of todasAsPartes(m)) {
      if (objeto !== o) continue;
      for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
        const e = corSimples(m.pinturaCor, t);
        cores.add(e > 0 ? e : e === 0 ? filamentoDaParte(parte, objeto) : -1);
      }
    }
    assert.equal(cores.size, 1, `"${o.nome}": cores ${[...cores]}`);
  }
});

// ---------- cartoon boy ----------

test('cartoon boy fundido: tênis, mangas, braços, cabeça e calça saem recortados, fechados e com pinos', async () => {
  const m = await ler3mf(readFileSync(BOY), JSZip);
  fundirMalha(m, { modo: 'auto' });
  const antes = conferirFechados(m).reduce((a, b) => a + b, 0);
  const t0 = performance.now();
  // 7 tênis, 1 mangas, 5 braços e mãos, 6 cabeça (o cabelo fica pintado nela), 9 calça
  for (const c of [7, 1, 5, 6, 9]) {
    const corpo = m.objetos.reduce((a, b) => (b.numTriangulos > a.numTriangulos ? b : a));
    const r = recortarMalha(m, mascaraDaCor(m, c, corpo), { linha: 'alisar', encaixe: 'pino' });
    assert.ok(r.pecas.length >= 1, `cor ${c}`);
  }
  const seg = (performance.now() - t0) / 1000;
  const vols = conferirFechados(m);
  const pinos = m.objetos.filter((o) => /· pino \d/.test(o.nome)).length;
  // o que saiu (sem os pinos) soma o volume de antes, menos os furos e mais os pinos
  assert.ok(m.objetos.length >= 12, `${m.objetos.length} objetos`);
  assert.ok(pinos >= 4, `${pinos} pinos`);
  const total = vols.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - antes) / antes < 0.02, `volume ${total} x ${antes}`);
  // 3MF ida e volta
  const volta = await gravarEReler(m);
  assert.equal(volta.objetos.length, m.objetos.length);
  console.log(`  cartoon boy recortado em ${m.objetos.length} objetos (${pinos} pinos) em ${seg.toFixed(0)} s`);
});
