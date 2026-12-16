// Etapa 1.6 — recortar pela cor: membrana, corte na linha da cor (inclusive na
// pintura fina), peças fechadas, volumes, cores e 3MF ida e volta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { membranaPlana, membranaHarmonica, algumCruzamento } from '../../js/oficina/nucleo/membrana.js';
import { recortar, recortarMalha } from '../../js/oficina/ops/recortar.js';
import { criarMalha } from '../../js/base/malha.js';
import { todasAsPartes, filamentoDaParte } from '../../js/base/projeto.js';
import { atualizarResumo, corSimples } from '../../js/base/pintura.js';
import { pintarPorRegiao, folha, pedacos, analisar } from '../../js/base/io/pintura-bambu.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import * as S from '../../js/oficina/nucleo/selecao.js';
import { cilindro, pintada } from '../modelos-recorte.mjs';

registrarBiblioteca('earcut', earcut);
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SMILE = join(RAIZ, 'testes', 'modelos', 'boneco_smile_conectores.3mf');

// ---------- conferências ----------

/** Cada objeto é fechado: cada lado aparece uma vez em cada sentido. */
function conferirFechada(m) {
  for (const o of m.objetos) {
    const lados = new Map();
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      for (let e = 0; e < 3; e++) {
        const a = m.indices[t * 3 + e], b = m.indices[t * 3 + (e + 1) % 3];
        const k = `${a},${b}`;
        lados.set(k, (lados.get(k) || 0) + 1);
      }
    }
    for (const [k, n] of lados) {
      const [a, b] = k.split(',');
      assert.equal(n, 1, `"${o.nome}": lado ${k} aparece ${n} vezes no mesmo sentido`);
      assert.equal(lados.get(`${b},${a}`), 1, `"${o.nome}": lado ${k} sem o par (a malha tem furo)`);
    }
  }
}

function volumeObjeto(m, o) {
  const p = m.posicoes, idx = m.indices;
  let v = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

/** Área de cada filamento na superfície de um objeto (pintura fina incluída). */
function areasDoObjeto(m, io) {
  const o = m.objetos[io];
  const fil = o.extrusora;
  const p = m.posicoes, idx = m.indices, cor = m.pinturaCor;
  const areas = {};
  const ar = (A, B, C) => {
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    return 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  };
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const P = [0, 1, 2].map((q) => [p[idx[t * 3 + q] * 3], p[idx[t * 3 + q] * 3 + 1], p[idx[t * 3 + q] * 3 + 2]]);
    const a = ar(...P);
    const e = cor ? corSimples(cor, t) : 0;
    if (e === -1) {
      const an = analisar(cor.codigos, cor.inicio[t], cor.inicio[t + 1]);
      for (let s = 0; s < an.areas.length; s++) if (an.areas[s] > 0) { const f = s || fil; areas[f] = (areas[f] || 0) + a * an.areas[s]; }
    } else { const f = e || fil; areas[f] = (areas[f] || 0) + a; }
  }
  return areas;
}

function selecionarCor(m, F) {
  const ctx = S.criarContexto(m);
  // semente: um triângulo todo da cor F
  let semente = -1;
  for (let t = 0; t < m.indices.length / 3; t++) {
    const e = corSimples(m.pinturaCor, t);
    if (e === F) { semente = t; break; }
    if (e === -1 && semente < 0 && analisar(m.pinturaCor.codigos, m.pinturaCor.inicio[t], m.pinturaCor.inicio[t + 1]).areas[F] > 0) semente = t;
  }
  return S.varinha(m, ctx, semente, { modo: 'cor', cor: F, contiguo: true });
}

// ---------- membrana ----------

test('membrana plana e harmônica fecham o laço sem furo e sem se cruzar', () => {
  const laco = (n, f) => { const p = new Float64Array(n * 3); for (let i = 0; i < n; i++) p.set(f((2 * Math.PI * i) / n), i * 3); return p; };
  const casos = {
    circulo: laco(200, (a) => [10 * Math.cos(a), 10 * Math.sin(a), 0]),
    sela: laco(120, (a) => [10 * Math.cos(a), 10 * Math.sin(a), 4 * Math.cos(2 * a)]),
  };
  // quadrado com pontos alinhados (o earcut pula esses; a membrana tem que passar por todos)
  const q = [];
  for (let i = 0; i < 10; i++) q.push(i, 0, 0);
  for (let i = 0; i < 10; i++) q.push(10, i, 0);
  for (let i = 10; i > 0; i--) q.push(i, 10, 0);
  for (let i = 10; i > 0; i--) q.push(0, i, 0);
  casos.quadrado = new Float64Array(q);
  for (const [nome, pts] of Object.entries(casos)) {
    for (const r of [membranaPlana(pts, earcut), membranaHarmonica(pts)]) {
      assert.ok(r, `${nome}: membrana`);
      const n = pts.length / 3;
      const lados = new Map();
      for (let k = 0; k < r.tris.length; k += 3) for (let e = 0; e < 3; e++) {
        const key = `${r.tris[k + e]},${r.tris[k + (e + 1) % 3]}`;
        lados.set(key, (lados.get(key) || 0) + 1);
      }
      for (let i = 0; i < n; i++) assert.equal(lados.get(`${i},${(i + 1) % n}`), 1, `${nome} (${r.jeito}): borda ${i} no sentido do laço`);
      for (const [key, c] of lados) {
        const [a, b] = key.split(',').map(Number);
        const borda = a < n && b < n && ((a + 1) % n === b || (b + 1) % n === a);
        if (!borda) assert.ok(c === 1 && lados.get(`${b},${a}`) === 1, `${nome} (${r.jeito}): lado de dentro ${key}`);
      }
      const P = new Float64Array([...pts, ...r.novos]);
      assert.equal(algumCruzamento(P, r.tris, new Uint32Array(0), { entreSi: true }), 0, `${nome} (${r.jeito}): sem se cruzar`);
    }
  }
});

// ---------- recorte ----------

test('perna com sapato pintado: o sapato sai maciço, o corpo fecha o corte, volumes somam', () => {
  const m = pintada(cilindro(), (x, y, z) => (z < 10 ? 2 : 0));
  const v0 = volumeObjeto(m, m.objetos[0]);
  const azul0 = areasDoObjeto(m, 0)[2];
  const sel = selecionarCor(m, 2);
  const r = recortarMalha(m, sel, { posicao: 'no-lugar' });
  assert.equal(m.objetos.length, 2);
  assert.equal(r.pecas.length, 1);
  conferirFechada(m);
  const [corpo, sapato] = m.objetos;
  assert.equal(filamentoDaParte(sapato.partes[0], sapato), 2, 'o sapato fica no filamento dele');
  assert.equal(filamentoDaParte(corpo.partes[0], corpo), 1, 'o corpo fica no filamento original');
  const v1 = volumeObjeto(m, corpo), v2 = volumeObjeto(m, sapato);
  assert.ok(v1 > 0 && v2 > 0);
  assert.ok(Math.abs(v1 + v2 - v0) < v0 * 1e-9, `volumes ${v1} + ${v2} = ${v0}`);
  assert.ok(Math.abs(v2 - Math.PI * 36 * 10 * 0.997) < 20, `sapato ~ 10 mm de altura (${v2})`);
  // o sapato inteiro é azul (sem pintura sobrando) e o corpo não tem azul
  const aS = areasDoObjeto(m, 1), aC = areasDoObjeto(m, 0);
  assert.ok(!aC[2], 'corpo sem azul');
  const tampa = Math.PI * 36; // as duas tampas (a de baixo e a do corte), aproximadas
  assert.ok(Math.abs(aS[2] - (azul0 + tampa * 0.997)) < 3, `área azul do sapato ${aS[2]} vs ${azul0} + corte`);
  assert.equal(Object.keys(aS).length, 1, 'o sapato tem uma cor só');
});

test('pintura fina: o corte segue o contorno exato da pintura e a área de cada cor não muda', () => {
  // linha da cor torta (onda), passando por dentro dos triângulos
  const corDe = (x, y, z) => (z < 10.3 + 1.2 * Math.sin(Math.atan2(y, x) * 3) ? 2 : 0);
  const m = pintada(cilindro(6, 40, 32, 20), corDe, 4);
  assert.ok(m.pinturaCor.resumo.subdivididos > 0, 'o modelo tem pintura fina');
  const a0 = areasDoObjeto(m, 0);
  const sel = selecionarCor(m, 2);
  assert.ok([...sel].some((v) => v > 0 && v < 255), 'a seleção tem pedaços da pintura fina');
  recortarMalha(m, sel, { posicao: 'no-lugar' });
  conferirFechada(m);
  assert.equal(m.objetos.length, 2);
  const aC = areasDoObjeto(m, 0), aS = areasDoObjeto(m, 1);
  // a membrana entra nas duas peças (área igual): tira ela da conta
  const membrana = (aC[1] || 0) + (aS[2] || 0) - (a0[1] || 0) - (a0[2] || 0);
  assert.ok(membrana > 0);
  assert.ok(!aC[2], 'corpo sem azul');
  assert.ok(Math.abs((aS[2] - membrana / 2) - a0[2]) < 1e-6 * a0[2] + 1e-6, `azul ${aS[2] - membrana / 2} = ${a0[2]}`);
  assert.ok(Math.abs((aC[1] - membrana / 2) - a0[1]) < 1e-6 * a0[1] + 1e-6, `branco ${aC[1] - membrana / 2} = ${a0[1]}`);
});

test('faixa no meio da perna: vira um anel com dois cortes, e o pé de baixo vira outra peça na cor original', () => {
  const m = pintada(cilindro(), (x, y, z) => (z > 12 && z < 20 ? 3 : 0));
  const v0 = volumeObjeto(m, m.objetos[0]);
  const r = recortarMalha(m, selecionarCor(m, 3), { posicao: 'deitada', fecharBuracos: false });
  conferirFechada(m);
  assert.equal(m.objetos.length, 3);
  const fil = m.objetos.map((o) => o.extrusora);
  assert.deepEqual(fil, [1, 3, 1]);
  const soma = m.objetos.reduce((s, o) => s + volumeObjeto(m, o), 0);
  assert.ok(Math.abs(soma - v0) < v0 * 1e-6);
  assert.ok(r.pecas.every((p) => p.deitada));
  // deitadas: apoiadas na mesa (z mínimo 0) e ao lado do corpo
  for (const o of m.objetos.slice(1)) {
    let z0 = Infinity, x0 = Infinity;
    for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) {
      z0 = Math.min(z0, m.posicoes[m.indices[t] * 3 + 2]);
      x0 = Math.min(x0, m.posicoes[m.indices[t] * 3]);
    }
    assert.ok(Math.abs(z0) < 1e-6, `${o.nome} na mesa (${z0})`);
    assert.ok(x0 > 6, `${o.nome} ao lado do corpo (${x0})`);
  }
  // a placa tem as três
  assert.deepEqual(m.placas[0].objetos, [0, 1, 2]);
});

test('mancha pequena de outra cor dentro da seleção vai junto (fechar buracos)', () => {
  // sapato azul com um "logo" preto no meio
  const corDe = (x, y, z) => (z < 14 ? (z > 5 && z < 8 && x > 4 ? 3 : 2) : 0);
  const com = pintada(cilindro(), corDe);
  recortarMalha(com, selecionarCor(com, 2), { posicao: 'no-lugar', fecharBuracos: true });
  conferirFechada(com);
  assert.equal(com.objetos.length, 2);
  const aS = areasDoObjeto(com, 1);
  assert.ok(aS[3] > 0, 'o logo preto foi junto com o sapato');
  assert.equal(com.objetos[1].extrusora, 2);
  // sem fechar buracos: o logo vira um furo; como é fino (casquinha), também vai junto
  const sem = pintada(cilindro(), corDe);
  recortarMalha(sem, selecionarCor(sem, 2), { posicao: 'no-lugar', fecharBuracos: false });
  conferirFechada(sem);
  assert.equal(sem.objetos.length, 2);
});

test('olho pintado numa face plana: fino demais, pede a incrustação', () => {
  const corDe = (x, y, z) => (z > 39.9 && Math.hypot(x - 2, y) < 2.5 ? 2 : 0);
  const geo = cilindro(6, 40, 48, 40);
  const m = pintada(geo, corDe, 5);
  const sel = selecionarCor(m, 2);
  assert.throws(() => recortarMalha(m, sel, {}), /incrustação/);
});

test('peça solta e seleção da peça inteira', () => {
  const m = pintada(cilindro(), () => 2);
  assert.throws(() => recortarMalha(m, selecionarCor(m, 2), {}), /inteiro/);
});

/** Objeto com duas partes (dois cilindros soltos), como os modelos do Tripo. */
function duasPartes({ abrir = false } = {}) {
  const a = cilindro(4, 30, 32, 30, [-8, 0]), b = cilindro(4, 20, 32, 20, [8, 0]);
  const nv = a.posicoes.length / 3;
  const pos = new Float64Array(a.posicoes.length + b.posicoes.length);
  pos.set(a.posicoes); pos.set(b.posicoes, a.posicoes.length);
  let ib = Array.from(b.indices, (v) => v + nv);
  if (abrir) ib = ib.slice(3); // malha da segunda parte com um furo (comum em modelos de IA)
  const idx = Uint32Array.from([...a.indices, ...ib]);
  const na = a.indices.length / 3, nb = ib.length / 3;
  const m = criarMalha({
    posicoes: pos, indices: idx,
    objetos: [{ nome: 'tripo', primeiroTriangulo: 0, numTriangulos: na + nb, extrusora: 1, partes: [
      { nome: 'tripo_part_1', subtipo: 'normal_part', primeiroTriangulo: 0, numTriangulos: na, matriz: null, extrusora: 1, config: [] },
      { nome: 'tripo_part_7', subtipo: 'normal_part', primeiroTriangulo: na, numTriangulos: nb, matriz: null, extrusora: 2, config: [] },
    ] }],
  });
  m.filamentos = [{ cor: '#FFFFFF', tipo: 'PLA' }, { cor: '#1B2A6B', tipo: 'PLA' }];
  return { m, na, nb };
}

test('parte inteira selecionada (peça solta pela casca): sai como objeto separado', () => {
  const { m, na, nb } = duasPartes();
  const sel = new Uint8Array(na + nb);
  sel.fill(S.INTEIRO, na);
  const antes = [...m.indices.subarray(na * 3)].map((v) => [m.posicoes[v * 3], m.posicoes[v * 3 + 1], m.posicoes[v * 3 + 2]]);
  const info = recortarMalha(m, sel, {});
  assert.equal(m.objetos.length, 2);
  assert.equal(m.objetos[0].partes.length, 1);
  assert.equal(m.objetos[0].partes[0].nome, 'tripo_part_1');
  assert.equal(m.objetos[0].numTriangulos, na);
  const o = m.objetos[1];
  assert.equal(o.nome, 'tripo_part_7');
  assert.equal(o.numTriangulos, nb);
  assert.equal(filamentoDaParte(o.partes[0], o), 2, 'a peça continua no filamento dela');
  // mesma forma, no mesmo lugar
  const depois = [...m.indices.subarray(o.primeiroTriangulo * 3, (o.primeiroTriangulo + nb) * 3)].map((v) => [m.posicoes[v * 3], m.posicoes[v * 3 + 1], m.posicoes[v * 3 + 2]]);
  assert.deepEqual(depois, antes);
  conferirFechada(m);
  assert.ok(m.placas[0].objetos.includes(1), 'na mesma placa');
  assert.equal(info.pecas.length, 1);
  assert.ok(info.pecas[0].volume > 0);
  assert.ok(info.avisos.some((a) => /peça solta/.test(a)));
});

test('parte inteira com furo na malha também sai (não precisa cortar)', () => {
  const { m, na, nb } = duasPartes({ abrir: true });
  const sel = new Uint8Array(na + nb);
  sel.fill(S.INTEIRO, na);
  recortarMalha(m, sel, {});
  assert.equal(m.objetos.length, 2);
  assert.equal(m.objetos[1].numTriangulos, nb);
});

test('parte de uma cor só: completar pela cor não engole a parte', () => {
  const { m, na, nb } = duasPartes();
  // o "laço" marca a ponta de baixo da tripo_part_7 (z < 6)
  const sel = new Uint8Array(na + nb);
  for (let t = na; t < na + nb; t++) {
    let z = 0;
    for (let q = 0; q < 3; q++) z += m.posicoes[m.indices[t * 3 + q] * 3 + 2] / 3;
    if (z < 6) sel[t] = S.INTEIRO;
  }
  const vol = volumeObjeto(m, m.objetos[0]);
  const info = recortarMalha(m, sel, { completar: true, posicao: 'no-lugar' });
  assert.equal(m.objetos.length, 2);
  conferirFechada(m);
  assert.equal(m.objetos[0].partes.length, 2, 'a tripo_part_7 continua no objeto, sem a ponta');
  assert.ok(Math.abs(volumeObjeto(m, m.objetos[0]) + volumeObjeto(m, m.objetos[1]) - vol) < 0.5, 'volume soma o de antes');
  assert.ok(volumeObjeto(m, m.objetos[1]) > 0.2 * Math.PI * 16 * 6, 'a ponta virou peça');
  assert.ok(info.avisos.some((a) => /uma cor só/.test(a)));
  // a seleção completa (helper) mantém a seleção de antes nessa parte
  const { m: m2 } = duasPartes();
  const c = S.completarSemEngolir(m2, S.criarContexto(m2), sel);
  assert.deepEqual([...c.mascara], [...sel]);
  assert.deepEqual(c.mantidas, [1]);
});

test('o objeto inteiro selecionado: avisa que já é uma peça separada', () => {
  const { m, na, nb } = duasPartes();
  const sel = new Uint8Array(na + nb).fill(S.INTEIRO);
  assert.throws(() => recortarMalha(m, sel, {}), /já é uma peça separada/);
});

test('a receita (histórico) refaz igual', () => {
  const corDe = (x, y, z) => (z < 10.3 + 1.2 * Math.sin(Math.atan2(y, x) * 3) ? 2 : 0);
  const a = pintada(cilindro(6, 40, 32, 20), corDe, 4);
  const b = pintada(cilindro(6, 40, 32, 20), corDe, 4);
  const params = { selecao: S.compactar(selecionarCor(a, 2)), completar: true, fecharBuracos: true, posicao: 'deitada', nome: 'sapato' };
  recortar.aplicar(a, params);
  recortar.aplicar(b, params);
  assert.deepEqual([...a.indices], [...b.indices]);
  assert.deepEqual([...a.posicoes], [...b.posicoes]);
  assert.deepEqual([...a.pinturaCor.codigos], [...b.pinturaCor.codigos]);
  assert.match(recortar.rotulo(params), /Recortar sapato/);
});

test('3MF: depois do recorte exporta, reabre igual e cada peça continua fechada', async () => {
  const corDe = (x, y, z) => (z < 10.3 + 1.2 * Math.sin(Math.atan2(y, x) * 3) ? 2 : 0);
  const m = pintada(cilindro(6, 40, 32, 20), corDe, 4);
  recortarMalha(m, selecionarCor(m, 2), { posicao: 'deitada' });
  const { pedacos: zip } = await gravar3mf(m);
  const bytes = new Uint8Array(zip.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of zip) { bytes.set(p, o); o += p.length; }
  const v = await ler3mf(bytes, JSZip);
  atualizarResumo(v);
  assert.equal(v.objetos.length, 2);
  assert.deepEqual(v.objetos.map((x) => x.extrusora), [1, 2]);
  conferirFechada(v);
  for (let i = 0; i < 2; i++) {
    const a = areasDoObjeto(m, i), b = areasDoObjeto(v, i);
    for (const k of Object.keys(a)) assert.ok(Math.abs(a[k] - b[k]) < 1e-3 * a[k], `objeto ${i}, cor ${k}`);
    assert.ok(Math.abs(volumeObjeto(m, m.objetos[i]) - volumeObjeto(v, v.objetos[i])) < 1e-3);
  }
});

test('smile: pernas cortadas na altura do encaixe oco do pino (membrana com furo), peças fechadas', { skip: !existsSync(SMILE) }, async () => {
  const m = await ler3mf(readFileSync(SMILE), JSZip);
  atualizarResumo(m);
  const pernas = m.objetos[1];
  const v0 = volumeObjeto(m, pernas);
  const n0 = m.objetos.length;
  const outros = m.objetos.map((o) => ({ n: o.numTriangulos, v: volumeObjeto(m, o) }));
  // seleção "à mão" (como o laço): tudo acima de 15 mm
  const sel = new Uint8Array(m.indices.length / 3);
  for (let t = pernas.primeiroTriangulo; t < pernas.primeiroTriangulo + pernas.numTriangulos; t++) {
    let z = 0;
    for (let q = 0; q < 3; q++) z += m.posicoes[m.indices[t * 3 + q] * 3 + 2];
    if (z / 3 > 15) sel[t] = 255;
  }
  const t0 = performance.now();
  const r = recortarMalha(m, sel, { posicao: 'deitada', completar: false });
  console.log(`  smile: pernas cortadas em ${((performance.now() - t0) / 1000).toFixed(2)} s: ${r.pecas.map((p) => `${p.nome} (${Math.round(p.volume)} mm³)`).join(', ')}`);
  assert.equal(r.pecas.length, 2, 'uma peça por perna');
  assert.equal(m.objetos.length, n0 + 2);
  conferirFechada({ ...m, objetos: [m.objetos[1], ...m.objetos.slice(n0)] });
  const soma = volumeObjeto(m, m.objetos[1]) + m.objetos.slice(n0).reduce((s2, o) => s2 + volumeObjeto(m, o), 0);
  assert.ok(Math.abs(soma - v0) < v0 * 1e-6, `volume das pernas ${soma} vs ${v0}`);
  // os outros objetos não mudaram, e a pintura dos tênis continua igual
  outros.forEach((o, i) => {
    if (i === 1) return;
    assert.equal(m.objetos[i].numTriangulos, o.n);
    assert.ok(Math.abs(volumeObjeto(m, m.objetos[i]) - o.v) < 1e-6);
  });
  assert.equal(Math.round(m.pinturaCor.resumo.partes[2].areas[2]), 2024);
  assert.equal(Math.round(m.pinturaCor.resumo.partes[3].areas[2]), 1676);
});

test('smile: tênis pintado por cima (cabedal azul em "L" com o bico) não trava: recorta ou explica', { skip: !existsSync(SMILE) }, async () => {
  const m = await ler3mf(readFileSync(SMILE), JSZip);
  atualizarResumo(m);
  const ctx = S.criarContexto(m);
  const tenis = m.objetos[2];
  // a maior região azul (pela área) do tênis esquerdo
  let semente = -1, melhor = 0;
  const visto = new Uint8Array(m.indices.length / 3);
  for (let t = tenis.primeiroTriangulo; t < tenis.primeiroTriangulo + tenis.numTriangulos; t++) {
    if (visto[t] || corSimples(m.pinturaCor, t) !== 2) continue;
    const s = S.varinha(m, ctx, t, { modo: 'cor', cor: 2, contiguo: true });
    for (let k = 0; k < s.length; k++) if (s[k]) visto[k] = 1;
    const n = S.resumir(m, ctx, s).area;
    if (n > melhor) { melhor = n; semente = t; }
  }
  const sel = S.varinha(m, ctx, semente, { modo: 'cor', cor: 2, contiguo: true });
  const t0 = performance.now();
  let r = null, erro = null;
  try { r = recortarMalha(m, sel, { posicao: 'deitada' }); } catch (e) { erro = e; }
  const s = (performance.now() - t0) / 1000;
  console.log(`  smile, tênis: ${erro ? `explicou em ${s.toFixed(2)} s: ${erro.message}` : `recortou em ${s.toFixed(2)} s`}`);
  assert.ok(s < 20, 'não demora demais');
  if (erro) assert.match(erro.message, /torta demais|fina demais|encosta/);
  else conferirFechada({ ...m, objetos: [m.objetos[2], ...m.objetos.slice(16)] });
});
