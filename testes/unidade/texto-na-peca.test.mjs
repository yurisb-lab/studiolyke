// Texto na peça: letras saltadas (parte nova) e gravadas (sulco), em face plana e em curva.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import opentype from 'opentype.js';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import { fechado, volume, idaEVolta } from '../cortar-boneco-comum.mjs'; // (liga o manifold e o earcut)
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { textoEmForma, poligonos, mover, caixa, area } from '../../js/base/formas2d.js';
import { criarMalha } from '../../js/base/malha.js';
import { garantirEstrutura } from '../../js/base/projeto.js';
import { eixosDaFace, normalEmVolta } from '../../js/oficina/nucleo/superficie.js';
import { raioNaMalha } from '../../js/oficina/nucleo/selecao.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';
import { bandeira, placa } from '../modelos-marchetaria.mjs';
import { pintada, esferaFechada, cilindro } from '../modelos-recorte.mjs';

registrarBiblioteca('clipper', clipper);
await carregarOperacoes(['texto']);
const op = operacaoPronta('texto');
const b = readFileSync(new URL('../../assets/fontes/TitanOne-Regular.ttf', import.meta.url));
const fonte = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));

function letras(t, altura) {
  const { forma } = textoEmForma(fonte, t, { altura }), c = caixa(forma), f = mover(forma, -(c.x0 + c.x1) / 2, -(c.y0 + c.y1) / 2);
  return { contornos: poligonos(f).flatMap((p) => [p.fora, ...p.furos]).map((l) => Array.from(l)), area: area(f) };
}
const parteFechada = (m, p) => fechado(m, p);
const lisa = (geo) => { const m = criarMalha({ ...geo, objetos: [{ nome: 'Peça', primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3 }] }); garantirEstrutura(m); return m; };

test('eixos: de frente o texto fica de pé, e não sai espelhado em nenhuma face', () => {
  assert.deepEqual(eixosDaFace([0, -1, 0]).map((v) => v.map((x) => Math.round(x) + 0)), [[1, 0, 0], [0, 0, 1], [0, -1, 0]]);
  assert.deepEqual(eixosDaFace([0, 0, 1]).map((v) => v.map((x) => Math.round(x) + 0)), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  for (const n of [[1, 0, 0], [0, 0, -1], [0.3, -0.8, 0.4], [-0.5, 0.5, -0.7]]) for (const g of [0, 35, 180]) {
    const [a, c, d] = eixosDaFace(n, g), x = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
    for (let e = 0; e < 3; e++) assert.ok(Math.abs(x[e] - d[e]) < 1e-9);
  }
});

test('saltado numa placa pintada: parte nova fechada, com a cor pedida, e o resto igual', async () => {
  const m = bandeira(), antes = { P: m.posicoes.slice(), I: m.indices.slice(), c: m.pinturaCor.codigos.slice() }, L = letras('Lia', 10);
  const r = op.aplicar(m, { ponto: [40, 28, 5], normal: [0, 0, 1], contornos: L.contornos, relevo: 0.8, filamento: 3, texto: 'Lia', nome: 'Bandeira' }).info;
  const o = m.objetos[0];
  assert.equal(o.partes.length, 2);
  assert.equal(o.partes[1].extrusora, 3);
  assert.ok(o.partes.every((p) => parteFechada(m, p)));
  assert.ok(Math.abs(volume(m, o.partes[1]) - L.area * 0.8) < 0.01 * L.area, `volume ${volume(m, o.partes[1])} e ${L.area * 0.8}`);
  assert.deepEqual(m.posicoes.slice(0, antes.P.length), antes.P);
  assert.deepEqual(m.indices.slice(0, antes.I.length), antes.I);
  assert.deepEqual(m.pinturaCor.codigos, antes.c);
  assert.equal(m.pinturaCor.inicio.length, m.indices.length / 3 + 1);
  assert.ok(r.cobre > 0.99 && !r.avisos.length);
  await idaEVolta(m);
});

test('objeto no meio da lista: os que vêm depois continuam certos', () => {
  const g = placa(30, 30, 5, 3, 3), n = g.indices.length / 3, V = g.posicoes.length / 3, P = [], I = [];
  for (let k = 0; k < 3; k++) { for (let i = 0; i < V; i++) P.push(g.posicoes[i * 3] + 40 * k, g.posicoes[i * 3 + 1], g.posicoes[i * 3 + 2]); for (const v of g.indices) I.push(v + V * k); }
  const m = criarMalha({ posicoes: Float32Array.from(P), indices: Uint32Array.from(I), objetos: [0, 1, 2].map((k) => ({ nome: `P${k}`, primeiroTriangulo: n * k, numTriangulos: n })) });
  garantirEstrutura(m);
  op.aplicar(m, { ponto: [55, 15, 5], normal: [0, 0, 1], contornos: letras('A', 8).contornos, texto: 'A' });
  assert.deepEqual(m.objetos.map((o) => o.partes.length), [1, 2, 1]);
  assert.ok(Math.abs(volume(m, m.objetos[2]) - 4500) < 0.1 && Math.abs(volume(m, m.objetos[0]) - 4500) < 0.1);
  assert.ok(m.objetos.every((o) => o.partes.every((p) => parteFechada(m, p))));
});

test('gravado: sulco na profundidade pedida, peça fechada, pintura de volta e cor no fundo', async () => {
  const m = bandeira(), v0 = volume(m, m.objetos[0]), L = letras('Lia', 10);
  const r = op.aplicar(m, { ponto: [40, 28, 5], normal: [0, 0, 1], contornos: L.contornos, modo: 'gravado', relevo: 0.6, filamento: 2, texto: 'Lia' }).info;
  assert.equal(m.objetos.length, 1);
  assert.equal(m.objetos[0].partes.length, 1);
  assert.ok(fechado(m, m.objetos[0]));
  assert.ok(Math.abs(v0 - volume(m, m.objetos[0]) - L.area * 0.6) < 0.01 * L.area);
  assert.equal(r.relevo, 0.6);
  await idaEVolta(m);
});

test('gravado em peça fina: fica mais raso, com aviso; fina demais, recusa e não muda nada', () => {
  const L = letras('Oi', 8).contornos, p = (e) => ({ ponto: [30, 20, e], normal: [0, 0, 1], contornos: L, modo: 'gravado', relevo: 1, texto: 'Oi' });
  const m = lisa(placa(60, 40, 1.8, 12, 8)), r = op.aplicar(m, p(1.8)).info;
  assert.ok(r.relevo <= 0.61 && r.relevo >= 0.5, `ficou ${r.relevo}`);
  assert.match(r.avisos[0], /fina/);
  const f = lisa(placa(60, 40, 1, 12, 8)), antes = f.indices.length;
  assert.throws(() => op.aplicar(f, p(1)), /fina ali/);
  assert.equal(f.indices.length, antes);
});

test('em curva: a letra acompanha a esfera, com a mesma altura no meio e nas pontas', () => {
  const m = pintada(esferaFechada(30, 128, 96, null, [0, 0, 30]), () => 0), L = letras('Yuri', 8);
  const r = op.aplicar(m, { ponto: [0, -30, 30], normal: [0, -1, 0], contornos: L.contornos, relevo: 0.8, filamento: 2, texto: 'Yuri' }).info;
  const p = m.objetos[0].partes[1], R = [];
  assert.ok(parteFechada(m, p));
  for (let t = p.primeiroTriangulo * 3; t < (p.primeiroTriangulo + p.numTriangulos) * 3; t++) { const v = m.indices[t] * 3; R.push(Math.hypot(m.posicoes[v], m.posicoes[v + 1], m.posicoes[v + 2] - 30)); }
  assert.ok(Math.min(...R) > 29.8 && Math.max(...R) < 30.85, `${Math.min(...R)} a ${Math.max(...R)}`);
  assert.ok(r.cobre > 0.98);
});

test('curva forte demais: recusa com explicação', () => {
  const m = lisa(cilindro(6, 40));
  assert.throws(() => op.aplicar(m, { ponto: [0, -6, 20], normal: [0, -1, 0], contornos: letras('Fortaleza', 8).contornos, texto: 'Fortaleza' }), /curva demais/);
});

test('o lado de trás e o que está longe não entram: placa fina de pé', () => {
  const m = lisa(placa(60, 40, 2, 12, 8)), L = letras('Bia', 8);
  op.aplicar(m, { ponto: [30, 20, 0], normal: [0, 0, -1], contornos: L.contornos, relevo: 0.6, texto: 'Bia' });
  const p = m.objetos[0].partes[1];
  let z0 = Infinity, z1 = -Infinity;
  for (let t = p.primeiroTriangulo * 3; t < (p.primeiroTriangulo + p.numTriangulos) * 3; t++) { const z = m.posicoes[m.indices[t] * 3 + 2]; z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  assert.ok(Math.abs(z0 + 0.6) < 1e-4 && Math.abs(z1) < 1e-4, `${z0} a ${z1}`);
});

test('nome no peito do smile: malha fechada, partes de antes iguais, saltado e gravado', async () => {
  const abrir = async () => ler3mf(new Uint8Array(readFileSync(new URL('../modelos/boneco_smile_azul_branco.3mf', import.meta.url))), JSZip);
  const m = await abrir();
  garantirEstrutura(m);
  // o peito: o raio que vem da frente, a 65 % da altura (o smile é cabeça e corpo juntos)
  let z0 = Infinity, z1 = -Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity;
  for (let v = 0; v < m.posicoes.length; v += 3) { x0 = Math.min(x0, m.posicoes[v]); x1 = Math.max(x1, m.posicoes[v]); y0 = Math.min(y0, m.posicoes[v + 1]); z0 = Math.min(z0, m.posicoes[v + 2]); z1 = Math.max(z1, m.posicoes[v + 2]); }
  const a = raioNaMalha(m, [(x0 + x1) / 2, y0 - 20, z0 + 0.65 * (z1 - z0)], [0, 1, 0]);
  const o = m.objetos.findIndex((q) => a.triangulo >= q.primeiroTriangulo && a.triangulo < q.primeiroTriangulo + q.numTriangulos), p = m.objetos[o].partes.find((q) => a.triangulo >= q.primeiroTriangulo && a.triangulo < q.primeiroTriangulo + q.numTriangulos);
  const normal = normalEmVolta(m, a.triangulo, a.ponto, 3, [p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos]);
  assert.ok(normal[1] < -0.8, `o peito olha para a frente: ${normal}`);
  const receita = { ponto: a.ponto, normal, contornos: letras('Lia', 6).contornos, relevo: 0.8, filamento: 3, texto: 'Lia' };
  const antes = m.objetos[o].partes.map((q) => volume(m, q)), n = m.indices.length;
  const r = op.aplicar(m, receita).info;
  assert.deepEqual(m.objetos[o].partes.slice(0, -1).map((q) => volume(m, q)), antes);
  assert.ok(m.indices.length > n && parteFechada(m, m.objetos[o].partes.at(-1)) && r.cobre > 0.9, JSON.stringify(r));
  const g = await abrir();
  garantirEstrutura(g);
  const v0 = volume(g, g.objetos[o]);
  const s = op.aplicar(g, { ...receita, modo: 'gravado', relevo: 0.6 }).info;
  assert.ok(fechado(g, g.objetos[o]));
  assert.ok(Math.abs(v0 - volume(g, g.objetos[o]) - s.volume) < 0.05 * s.volume + 0.5);
});
