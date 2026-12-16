// Etapa 2.3 — sugestões de corte (pontos estreitos) e "separar isto" (melhor plano para
// soltar a parte marcada e corte só no contorno dela).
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
import { vizinhanca } from '../../js/oficina/nucleo/selecao.js';
import * as C from '../../js/oficina/nucleo/corte.js';
import { sugerirCortes, planoParaSeparar, perfilDeArea, valesDoPerfil, eixosPrincipais } from '../../js/oficina/nucleo/sugestoes.js';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { operacao, carregarTodas } from '../../js/oficina/operacoes.js';
import { revolucao, perfilLiso, cubinhos } from '../modelos-recorte.mjs';

await carregarTodas();
registrarBiblioteca('earcut', earcut);
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SMILE = join(RAIZ, 'testes', 'modelos', 'boneco_smile_conectores.3mf');
const ARCO = join(RAIZ, 'testes', 'modelos', 'arco_rendilhado_A.3mf');

const malhaDe = (geo, nome = 'Boneco') => criarMalha({ ...geo, objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora: 1 }] });

// boneco redondo: corpo, cintura (z ≈ 45, r 8), peito, pescoço (z = 76, r 5), cabeça
const PERFIL = [[0, 14], [35, 15], [45, 8], [55, 14], [70, 13], [76, 5], [80, 6], [90, 12], [100, 10], [104, 3]];
const boneco = () => malhaDe(revolucao(perfilLiso(PERFIL, 1)));

// "calça": duas pernas (5 × 10 × 20 mm… em cubinhos de 5 mm) ligadas pelo corpo em cima
const calca = () => malhaDe(cubinhos((i, j, k) => k >= 4 || i <= 1 || i >= 3, [5, 2, 7], 5), 'Calça');

function girarY(geo, graus) {
  const r = (graus * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const p = geo.posicoes.slice();
  for (let i = 0; i < p.length; i += 3) { const x = p[i], z = p[i + 2]; p[i] = c * x + s * z; p[i + 2] = -s * x + c * z; }
  return { posicoes: p, indices: geo.indices };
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

function volume(m, o) {
  const p = m.posicoes, idx = m.indices;
  let v = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

function caixaDe(m, o) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    for (let e = 0; e < 3; e++) { const x = m.posicoes[m.indices[k] * 3 + e]; lo[e] = Math.min(lo[e], x); hi[e] = Math.max(hi[e], x); }
  }
  return { min: lo, max: hi };
}

/** Marca os triângulos cujo centro passa no teste. */
function marcar(m, teste) {
  const r = new Uint8Array(m.indices.length / 3);
  for (let t = 0; t < r.length; t++) {
    const c = [0, 1, 2].map((e) => (m.posicoes[m.indices[t * 3] * 3 + e] + m.posicoes[m.indices[t * 3 + 1] * 3 + e] + m.posicoes[m.indices[t * 3 + 2] * 3 + e]) / 3);
    if (teste(...c)) r[t] = 255;
  }
  return r;
}

const angulo = (a, b) => (Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

// ---------- sugestões (2.3a) ----------

test('perfil de área: a seção medida bate com a do círculo, inclusive num plano que passa pelos pontos', () => {
  const m = boneco();
  const p = perfilDeArea(m, [{ t0: 0, t1: m.indices.length / 3 }], [0, 0, 1]);
  for (let i = 1; i < p.N; i++) assert.ok(p.area[i] > 0, `plano ${i} sem área`);
  // perto de z = 20 (r ≈ 14,4): área do polígono de 64 lados
  const i = Math.round((20 - p.h0) / p.passo);
  const sc = C.secao(m, { origem: [0, 0, p.h0 + i * p.passo], normal: [0, 0, 1] });
  assert.ok(Math.abs(p.area[i] - sc.area) < 1e-6 * sc.area + 1e-6, `${p.area[i]} ≠ ${sc.area}`);
});

test('sugestões no boneco redondo: o pescoço primeiro e a cintura depois, em Z, com o texto e sem avisos', () => {
  const m = boneco();
  const s = sugerirCortes(m, 0);
  assert.ok(s.length >= 2, `só ${s.length} sugestões`);
  const [pescoco, cintura] = s;
  assert.equal(pescoco.eixo, 'z');
  assert.ok(Math.abs(pescoco.plano.origem[2] - 76) < 1.5, `pescoço em z = ${pescoco.plano.origem[2]}`);
  assert.equal(cintura.eixo, 'z');
  assert.ok(Math.abs(cintura.plano.origem[2] - 45) < 1.5, `cintura em z = ${cintura.plano.origem[2]}`);
  assert.ok(pescoco.razao < cintura.razao);
  assert.equal(pescoco.contornos, 1);
  assert.deepEqual(pescoco.avisos, []);
  assert.match(pescoco.texto, /^Z = 7\d(,\d)? mm · 0,\d+ cm² · \d+ % mais estreito$/);
  // só os vales de verdade (o corpo e a cabeça lisos não dão sugestão)
  for (const x of s) assert.ok(Math.abs(x.plano.origem[2] - 76) < 2 || Math.abs(x.plano.origem[2] - 45) < 2, `sugestão a mais em z = ${x.plano.origem[2]}`);
});

test('sugestões: peça sem ponto estreito (cilindro) não tem sugestão; boneco inclinado acha o pescoço inclinado', () => {
  const cil = malhaDe(revolucao(perfilLiso([[0, 10], [60, 10]], 1)));
  assert.deepEqual(sugerirCortes(cil, 0), []);
  const m = malhaDe(girarY(revolucao(perfilLiso(PERFIL, 1)), 35));
  const s = sugerirCortes(m, 0);
  assert.ok(s.length >= 1);
  const eixo = [Math.sin((35 * Math.PI) / 180), 0, Math.cos((35 * Math.PI) / 180)];
  assert.equal(s[0].eixo, 'livre');
  assert.ok(angulo(s[0].plano.normal, eixo) < 3, `normal a ${angulo(s[0].plano.normal, eixo)}° do eixo do boneco`);
  // o plano passa pelo pescoço (76 mm ao longo do eixo, a partir do pé)
  const o = s[0].plano.origem;
  assert.ok(Math.abs(o[0] * eixo[0] + o[2] * eixo[2] - 76) < 1.5);
  assert.equal(s[0].contornos, 1);
});

test('vales: lasca na ponta e vale raso ficam de fora; eixos principais de um charuto', () => {
  const area = new Float64Array(41);
  for (let i = 1; i < 40; i++) area[i] = 100;
  area[20] = 80; // só 20 % mais estreito
  area[1] = 10; // ponta
  assert.deepEqual(valesDoPerfil({ N: 40, area, passo: 1, h0: 0 }), []);
  area[20] = 10;
  const v = valesDoPerfil({ N: 40, area, passo: 1, h0: 0 });
  assert.equal(v.length, 1);
  assert.equal(v[0].i, 20);
  const [e1] = eixosPrincipais([1, 0, 0, 1, 0, 9]);
  assert.ok(angulo(e1.vetor, [0, 0, 1]) < 1e-6);
});

test('cortar nas sugestões marcadas (vários planos pela receita): peças fechadas e volume igual', () => {
  const m = boneco();
  const v0 = volume(m, m.objetos[0]);
  const s = sugerirCortes(m, 0).slice(0, 2);
  const info = cortarComPlanos(m, { planos: s.map((x) => x.plano), objetos: [0], posicao: 'no-lugar', biscoito: { comprimento: 'auto', espessura: 3, quantos: 'auto', folga: 0.15 } });
  assert.equal(info.pecas.length, 3);
  conferirFechada(m);
  assert.ok(info.biscoitos + info.pinos >= 1, 'sem conector no corte');
  assert.ok(Math.abs(m.objetos.reduce((a, o) => a + volume(m, o), 0) - v0) < 0.02 * v0);
});

test('sugestões no smile e no arco de verdade: rápidas e com seção', { skip: !existsSync(SMILE) || !existsSync(ARCO) }, async () => {
  for (const arq of [SMILE, ARCO]) {
    const m = await ler3mf(readFileSync(arq), JSZip);
    let maior = 0;
    m.objetos.forEach((o, i) => { if (o.numTriangulos > m.objetos[maior].numTriangulos) maior = i; });
    const t0 = performance.now();
    const s = sugerirCortes(m, maior);
    const ms = performance.now() - t0;
    assert.ok(ms < 5000, `${arq}: ${ms} ms`);
    for (const x of s) assert.ok(x.area > 0 && x.texto);
  }
});

// ---------- separar isto (2.3b) ----------

test('separar a cabeça marcada: plano em Z perto da borda marcada, quase tudo do lado certo', () => {
  const m = boneco();
  const mascara = marcar(m, (x, y, z) => z > 82);
  const r = planoParaSeparar(m, mascara, vizinhanca(m));
  assert.equal(r.erro, undefined);
  assert.ok(angulo(r.plano.normal, [0, 0, 1]) < 5, `normal a ${angulo(r.plano.normal, [0, 0, 1])}° de Z`);
  assert.ok(r.plano.normal[2] > 0, 'a cabeça fica do lado +');
  assert.ok(r.plano.origem[2] > 74 && r.plano.origem[2] < 84, `plano em z = ${r.plano.origem[2]}`);
  assert.ok(r.dentro > 0.95);
  assert.ok(r.bom);
  assert.equal(r.contornos, 1);
});

test('separar isto: erros claros (nada marcado, quase tudo, peça solta)', () => {
  const m = boneco();
  const viz = vizinhanca(m);
  assert.match(planoParaSeparar(m, new Uint8Array(m.indices.length / 3), viz).erro, /Marque/);
  assert.match(planoParaSeparar(m, new Uint8Array(m.indices.length / 3).fill(255), viz).erro, /Quase a peça inteira/);
});

test('calça: separar uma perna corta só ela (a outra fica inteira no corpo), tudo fechado, volume igual', () => {
  const m = calca();
  const v0 = volume(m, m.objetos[0]);
  const mascara = marcar(m, (x, y, z) => x < 12 && z < 9);
  const r = planoParaSeparar(m, mascara, vizinhanca(m));
  assert.equal(r.erro, undefined);
  assert.ok(angulo(r.plano.normal, [0, 0, 1]) < 10, `normal ${r.plano.normal}`);
  // a prévia mostra só o contorno da perna marcada
  const sc = C.secao(m, r.plano, { perto: r.limite.ponto });
  assert.equal(sc.contornos, 1);
  assert.ok(Math.abs(sc.area - 100) < 1, `seção ${sc.area} mm²`);
  const info = cortarComPlanos(m, { planos: [r.plano], objetos: [0], posicao: 'no-lugar', limite: { ponto: r.limite.ponto, lado: 1 } });
  assert.equal(info.pecas.length, 2);
  conferirFechada(m);
  const vols = m.objetos.map((o) => volume(m, o));
  assert.ok(Math.abs(vols[0] + vols[1] - v0) < 1e-6 * v0);
  // a perna solta: 10 × 10 × altura do plano, só do lado x < 10
  const pe = m.objetos.findIndex((o) => caixaDe(m, o).max[2] < 15);
  assert.ok(pe >= 0, 'a perna não saiu');
  const cx = caixaDe(m, m.objetos[pe]);
  assert.ok(cx.max[0] <= 10 + 1e-6, 'levou a outra perna junto');
  assert.ok(Math.abs(vols[pe] - 100 * cx.max[2]) < 1e-6 * v0);
  // a outra perna continua inteira no corpo (até o chão)
  const corpo = m.objetos[1 - pe];
  assert.ok(caixaDe(m, corpo).min[2] < 1e-9);
});

test('corte só no contorno pela receita (operação "cortar"): um conector só nesse contorno, receita refaz igual', () => {
  const m = calca();
  const p = { planos: [{ origem: [5, 5, 10.3], normal: [0, 0, 1] }], objetos: [0], posicao: 'deitada', limite: { ponto: [20, 0, 10.3], lado: -1 }, biscoito: { comprimento: 'auto', espessura: 3, quantos: 'auto', folga: 0.15 }, nome: 'Calça perna' };
  const r = operacao('cortar').aplicar(m, p);
  assert.equal(r.info.pecas.length, 2); // corpo e perna
  assert.equal(m.objetos.length, 3); // e o biscoito solto
  assert.equal(r.info.biscoitos + r.info.pinos, 1); // a perna é fina: vira pino
  assert.equal(r.info.painel.planos[0].regioes.length, 1);
  conferirFechada(m);
  const m2 = calca();
  operacao('cortar').aplicar(m2, p);
  assert.deepEqual(Array.from(m2.indices), Array.from(m.indices));
});

test('corte só no contorno que não solta a parte (encosta no resto em outro lugar): explica', () => {
  // argola: um quadrado vazado; cortar só um lado não solta nada
  const m = malhaDe(cubinhos((i, j, k) => i === 0 || i === 3 || k === 0 || k === 3, [4, 1, 4], 5), 'Argola');
  assert.throws(() => cortarComPlanos(m, { planos: [{ origem: [0, 2.5, 10.3], normal: [0, 0, 1] }], objetos: [0], limite: { ponto: [0, 2.5, 10.3], lado: 1 } }), /encosta no resto/);
  // o ponto longe de qualquer contorno
  assert.throws(() => cortarComPlanos(malhaDe(cubinhos(() => true, [2, 2, 2], 5)), { planos: [{ origem: [5, 5, 5.3], normal: [0, 0, 1] }], objetos: [0], limite: { ponto: [40, 40, 5.3] } }), /contorno escolhido/);
});

test('3MF ida e volta depois de separar a perna: objetos e malha fechada', async () => {
  const m = calca();
  cortarComPlanos(m, { planos: [{ origem: [5, 5, 7.3], normal: [0, 0, 1] }], objetos: [0], posicao: 'deitada', limite: { ponto: [0, 5, 7.3], lado: -1 } });
  const { pedacos } = await gravar3mf(m);
  const bytes = new Uint8Array(pedacos.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of pedacos) { bytes.set(x, o); o += x.length; }
  const v = await ler3mf(bytes, JSZip);
  assert.equal(v.objetos.length, 2);
  conferirFechada(v);
});

test('separar isto com só a frente pintada (só faces visíveis): completa o lado de trás e corta a perna na altura', () => {
  const m = calca();
  // só a face da frente (y = 0) da perna da esquerda, até z = 10
  const mascara = marcar(m, (x, y, z) => x < 10 && z < 10 && y < 1e-6);
  const r = planoParaSeparar(m, mascara, vizinhanca(m));
  assert.equal(r.erro, undefined);
  assert.ok(angulo(r.plano.normal, [0, 0, 1]) < 10, `normal ${r.plano.normal}`);
  assert.ok(r.dentro > 0.9, `dentro ${r.dentro}`);
  // braço deitado de um boneco redondo, pintado só por cima: o corte fica no ombro, de pé
  const braco = malhaDe(girarY(revolucao(perfilLiso([[0, 6], [30, 6], [36, 3], [42, 12], [70, 12]], 1)), 90));
  const mb = marcar(braco, (x, y, z) => x < 33 && z > 0);
  const rb = planoParaSeparar(braco, mb, vizinhanca(braco));
  assert.ok(angulo(rb.plano.normal, [1, 0, 0]) < 15, `normal do braço ${rb.plano.normal}`);
  assert.ok(rb.dentro > 0.85, `dentro ${rb.dentro}`);
});
