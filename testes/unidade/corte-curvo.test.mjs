// Corte curvo (7.4): a linha riscada na tela separa a peça em duas que encaixam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { biblioteca } from '../../js/base/bibliotecas.js';
import { fechado, volume, idaEVolta } from '../cortar-boneco-comum.mjs'; // (liga o manifold e o earcut)
import { criarMalha } from '../../js/base/malha.js';
import { garantirEstrutura } from '../../js/base/projeto.js';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';
import { corteDoRisco, prolongar, ladoDaLinha, marcaNaPeca, voltaParaTras, eixosDoCorte } from '../../js/oficina/nucleo/risco.js';
import { bandeira } from '../modelos-marchetaria.mjs';

await carregarOperacoes(['cortar']);
const op = operacaoPronta('cortar');
const PINO = { diametro: 5, comprimento: 12, quantos: 'auto', folga: 0.15 };
/** Uma caixa por item: [x0, y0, z0, x1, y1, z1]; juntas numa malha só, bem fechada. */
export function caixas(lista) {
  const W = biblioteca('manifold'), s = W.Manifold.union(lista.map(([a, b, c, d, e, f]) => W.Manifold.cube([d - a, e - b, f - c]).translate([a, b, c]))), g = s.getMesh();
  const m = criarMalha({ posicoes: Float64Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), objetos: [{ nome: 'Boneco', primeiroTriangulo: 0, numTriangulos: g.triVerts.length / 3 }] });
  garantirEstrutura(m);
  return m;
}
/** Risco visto de frente (−y): pontos [x, z]. */
const deFrente = (pontos) => corteDoRisco(pontos, { origem: [0, 0, 0], direita: [1, 0, 0], cima: [0, 0, 1], frente: [0, 1, 0] });
const arco = (x0, x1, z, sobe, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [x0 + t * (x1 - x0), z + sobe * Math.sin(Math.PI * t)]; });
const receita = (c, mais = {}) => ({ planos: [{ origem: c.origem, normal: c.normal }], curva: { linha: c.linha, frente: c.frente }, pino: PINO, posicao: 'no-lugar', ...mais });

test('o risco vira linha lisa, com os eixos certos e sem espelhar', () => {
  const c = deFrente(arco(-5, 45, 20, 6)), E = eixosDoCorte(c);
  const mundo = c.linha.map((p) => [0, 1, 2].map((e) => E.o[e] + p[0] * E.x[e] + p[1] * E.y[e]));
  assert.ok(Math.abs(mundo[0][0] + 5) < 0.01 && Math.abs(mundo.at(-1)[0] - 45) < 0.01 && mundo.every((p) => Math.abs(p[1]) < 1e-6));
  assert.ok(Math.abs(Math.max(...mundo.map((p) => p[2])) - 26) < 0.3 && c.linha.length < 40, `${c.linha.length} pontos`);
  const l = prolongar(c.linha, 500), meio = ladoDaLinha(l.pontos, 0, 0), longe = ladoDaLinha(l.pontos, 300, 80 * Math.sign(E.y[2]) * -1);
  assert.ok(Math.abs(meio) === 1 && Math.abs(longe) === 1);
  assert.equal(prolongar([[0, 0], [10, 0], [10, 10], [5, -10], [20, -10]], 100), null, 'cruza ela mesma');
  assert.ok(!voltaParaTras(c.linha) && voltaParaTras([[0, 0], [10, 3], [6, 8], [20, 0]]));
  assert.equal(deFrente([[0, 0], [1, 0]]), null);
});

test('bloco cortado em arco: duas partes fechadas que encaixam, com dois pinos', async () => {
  const m = caixas([[0, 0, 0, 40, 20, 60]]), v0 = volume(m, m.objetos[0]), c = deFrente(arco(-4, 44, 28, 7));
  const marca = marcaNaPeca(m, c, [[0, m.indices.length / 3]]);
  assert.ok(marca.length > 60 && marca.every(Number.isFinite));
  const r = op.aplicar(m, receita(c)).info;
  const partes = m.objetos.slice(0, 2), pinos = m.objetos.slice(2);
  assert.ok(m.objetos.every((o) => fechado(m, o)));
  assert.equal(pinos.length, 2, JSON.stringify(r.avisos));
  const furos = r.conectores.reduce((s, q) => s + Math.PI * (q.D / 2 + 0.15) ** 2 * (q.L + 0.8), 0), falta = v0 - partes.reduce((s, o) => s + volume(m, o), 0);
  // falta só o que os furos e a folga das paredes tiraram (a folga: 0,15 mm × 20 mm × o que a linha sobe e desce)
  assert.ok(falta > furos && falta < furos + 0.15 * 20 * 14 + 8, `falta ${falta.toFixed(1)}, furos ${furos.toFixed(1)}`);
  await idaEVolta(m);
});

test('braço ao lado do corpo: só o braço sai, mesmo com a linha apontando para a perna', () => {
  // tronco, perna larga embaixo e braço pendurado de lado, com vão
  const lista = [[0, 0, 0, 50, 20, 30], [10, 0, 30, 40, 20, 80], [40, 0, 66, 56, 20, 78], [48, 0, 36, 56, 20, 70]];
  const m = caixas(lista), v0 = volume(m, m.objetos[0]);
  // risco no ombro, de cima para baixo: prolongado, ele cortaria a perna
  const c = deFrente(Array.from({ length: 30 }, (_, i) => { const t = i / 29; return [44 - 2 * Math.sin(Math.PI * t), 82 - t * 19]; }));
  const r = op.aplicar(m, receita(c, { pino: { ...PINO, comprimento: 8 } })).info;
  const v = m.objetos.slice(0, 2).map((o) => volume(m, o)).sort((a, b) => a - b);
  assert.ok(m.objetos.every((o) => fechado(m, o)));
  const braco = 8 * 20 * 34 + 12 * 20 * 12 - 4 * 20 * 12; // mais ou menos: o que fica à direita de x = 44
  assert.ok(v[0] > 0.8 * braco && v[0] < 1.35 * braco, `braço ${v[0].toFixed(0)} de ~${braco}`);
  assert.ok(v[1] > v0 - v[0] - 700, 'a perna ficou inteira');
  assert.ok(r.conectores.length >= 1, JSON.stringify(r.avisos));
});

test('linha que para no meio, que não toca a peça ou que cruza: recusa e não muda nada', () => {
  const m = caixas([[0, 0, 0, 40, 20, 60]]), n = m.indices.length;
  assert.throws(() => op.aplicar(m, receita(deFrente([[-5, 30], [10, 32], [20, 30]]))), /para no meio/);
  assert.throws(() => op.aplicar(m, receita(deFrente(arco(60, 90, 30, 4)))), /não passa|não atravessa/);
  assert.equal(m.indices.length, n);
});

test('linha que volta para trás corta sem pino e avisa', () => {
  const m = caixas([[0, 0, 0, 40, 20, 60]]);
  // um S deitado: sobe, volta e segue
  const s = [[-4, 20], [26, 20], [28, 24], [26, 28], [16, 32], [14, 36], [16, 40], [44, 40]];
  const c = deFrente(s), r = op.aplicar(m, receita(c)).info;
  assert.ok(m.objetos.every((o) => fechado(m, o)));
  assert.ok(voltaParaTras(c.linha));
  assert.ok(!r.conectores.length && /de lado/.test(r.avisos.join()));
});

test('peça pintada, riscada de cima: a pintura volta e os pinos entram de lado', async () => {
  const m = bandeira(12), area = (q) => { const s = {}; for (const o of q.objetos) for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) { const p = [0, 1, 2].map((k) => q.indices[t * 3 + k] * 3); if (p.some((v) => Math.abs(q.posicoes[v + 2] - 12) > 1e-3)) continue; const c = q.pinturaCor.codigos.slice(q.pinturaCor.inicio[t], q.pinturaCor.inicio[t + 1]).join(); const [a, b, d] = p.map((v) => [q.posicoes[v], q.posicoes[v + 1]]); s[c] = (s[c] || 0) + Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])) / 2; } return s; };
  const antes = area(m);
  const c = corteDoRisco(Array.from({ length: 40 }, (_, i) => [28 + 5 * Math.sin(i / 6), -3 + (46 * i) / 39]), { origem: [0, 0, 20], direita: [1, 0, 0], cima: [0, 1, 0], frente: [0, 0, -1] });
  const r = op.aplicar(m, receita(c)).info, depois = area(m);
  assert.ok(m.objetos.every((o) => fechado(m, o)) && r.conectores.length >= 1, JSON.stringify(r.avisos));
  for (const k of Object.keys(antes)) assert.ok(Math.abs(antes[k] - (depois[k] || 0)) < 0.03 * antes[k] + 4, `cor ${k}: ${antes[k].toFixed(0)} → ${(depois[k] || 0).toFixed(0)}`);
  await idaEVolta(m);
});

test('tamanho mudado depois: a linha cresce junto, o pino não', () => {
  const m = caixas([[0, 0, 0, 40, 20, 60]]), c = deFrente(arco(-4, 44, 28, 7));
  const r = op.aplicar(m, receita(c, { escala: { fator: 1.5, objetos: [0] } })).info;
  assert.ok(m.objetos.every((o) => fechado(m, o)));
  assert.ok(r.conectores.every((q) => q.D === 5 && q.folga === 0.15));
});

test('ombro do smile: a linha curva solta o braço, fechado, com a pintura', async () => {
  const JSZip = (await import('jszip')).default, { readFileSync } = await import('node:fs'), { ler3mf } = await import('../../js/base/io/3mf.js');
  const m = await ler3mf(new Uint8Array(readFileSync(new URL('../modelos/boneco_smile_azul_branco.3mf', import.meta.url))), JSZip);
  garantirEstrutura(m);
  const v0 = volume(m, m.objetos[0]), n0 = m.objetos.length;
  // o braço que fica do lado +x: um arco no ombro, do vão de cima até embaixo do braço (prolongado, passa no pé)
  const c = corteDoRisco(Array.from({ length: 30 }, (_, i) => { const t = i / 29; return [156 + 3 * Math.sin(Math.PI * t), 53 - 21 * t]; }), { origem: [0, 80, 0], direita: [1, 0, 0], cima: [0, 0, 1], frente: [0, 1, 0] });
  const r = op.aplicar(m, receita(c)).info, corpos = m.objetos.filter((o) => volume(m, o) > 300);
  // o ombro deste boneco é fino: ou entra um pino, ou o app diz que não coube
  assert.ok(r.conectores.length >= 1 || /Não coube pino/.test(r.avisos.join()));
  assert.ok(m.objetos.length > n0 && corpos.length === 2 && m.objetos.every((o) => o.partes.every((q) => fechado(m, q))));
  assert.ok(corpos.reduce((s, o) => s + volume(m, o), 0) > 0.985 * v0);
});
