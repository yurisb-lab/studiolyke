// Bloco 3.4b: como gastar menos purga (simulação das opções).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comoGastarMenos, GIROS, apoioDaPeca, diferencaDeCor } from '../../js/oficina/nucleo/economia.js';
import { medirPurga, torreDispensavel } from '../../js/oficina/nucleo/purga.js';
import { rotacao } from '../../js/base/pecas.js';
import { cilindro, pintada, esferaFechada, corDaCara } from '../modelos-recorte.mjs';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';

await carregarOperacoes(['placas', 'pintura-trocar']);
const naPlaca = (m) => ({ ...m, placas: [{ id: 1, nome: '', objetos: m.objetos.map((_, i) => i), config: [] }] });
const tipo = (r, t) => r.opcoes.find((o) => o.tipo === t);

/** Várias malhas numa só, uma por objeto. */
function juntas(...l) {
  const pos = [], idx = [], objetos = [];
  l.forEach((m, k) => {
    const v0 = pos.length / 3, t0 = idx.length / 3;
    for (let i = 0; i < m.posicoes.length; i += 3) pos.push(m.posicoes[i] + 50 * k, m.posicoes[i + 1], m.posicoes[i + 2]);
    for (const i of m.indices) idx.push(i + v0);
    const n = m.indices.length / 3;
    objetos.push({ nome: `peça ${k + 1}`, extrusora: m.extrusora, primeiroTriangulo: t0, numTriangulos: n, partes: [{ nome: 'p', subtipo: 'normal_part', primeiroTriangulo: t0, numTriangulos: n, extrusora: m.extrusora }] });
  });
  return { posicoes: Float32Array.from(pos), indices: Uint32Array.from(idx), objetos, avisos: [], filamentos: [] };
}

test('os giros da lista são os mesmos da ferramenta Girar', () => {
  for (const g of GIROS) {
    const T = rotacao(g.eixo, g.graus, [0, 0, 0]), d = g.d;
    const z = d[0] * T[2] + d[1] * T[5] + d[2] * T[8]; // z de T·d (vetor linha)
    assert.ok(Math.abs(z - 1) < 1e-9, `${g.nome}: ${z}`);
  }
});

test('cano metade de cada cor: em pé troca em toda camada; girar só entra se apoiar', () => {
  const m = naPlaca(pintada(cilindro(15, 40, 96, 80), (x, y) => (y < 0 ? 2 : 0)));
  const r = comoGastarMenos(m, 0);
  assert.equal(tipo(r, 'girar'), undefined, 'o cilindro deitado rola: não é sugestão');
  assert.ok(r.notas.some((n) => n.tipo === 'suporte' && n.economia > 0.8 * r.gramas));
  const c = tipo(r, 'copias');
  assert.ok(c.vezes === 6 && Math.abs(c.porPeca - r.gramas / 6) < 1e-9);
  assert.ok(apoioDaPeca(m, 0, [0, 0, 1]).apoio > 600);
});

test('bloco metade de cada cor: girar resolve, e a conta bate com a peça girada de verdade', () => {
  // caixa 20 × 20 × 40 com a metade da frente de outra cor (malha fina para a borda ficar reta)
  const n = 20, L = [20, 20, 40], pos = [], idx = [];
  const face = (o, u, v) => { const b = pos.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) for (let e = 0; e < 3; e++) pos.push(o[e] + (u[e] * i) / n + (v[e] * j) / n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = b + i * (n + 1) + j; idx.push(a, a + n + 1, a + n + 2, a, a + n + 2, a + 1); } };
  const [x, y, z] = L;
  face([0, 0, 0], [0, y, 0], [x, 0, 0]); face([0, 0, z], [x, 0, 0], [0, y, 0]);
  face([0, 0, 0], [x, 0, 0], [0, 0, z]); face([0, y, 0], [0, 0, z], [x, 0, 0]);
  face([0, 0, 0], [0, 0, z], [0, y, 0]); face([x, 0, 0], [0, y, 0], [0, 0, z]);
  const m = naPlaca(pintada({ posicoes: Float64Array.from(pos), indices: Uint32Array.from(idx) }, (a, b) => (b < 10 ? 2 : 0)));
  const r = comoGastarMenos(m, 0), g = tipo(r, 'girar');
  assert.ok(g && g.eixo === 'x' && Math.abs(g.graus) === 90, JSON.stringify(r.opcoes));
  assert.ok(g.economia > 0.9 * r.gramas);
  const T = rotacao(g.eixo, g.graus, [0, 0, 0]), q = m.posicoes.slice();
  for (let i = 0; i < q.length; i += 3) for (let e = 0; e < 3; e++) q[i + e] = m.posicoes[i] * T[e] + m.posicoes[i + 1] * T[3 + e] + m.posicoes[i + 2] * T[6 + e];
  assert.ok(Math.abs(medirPurga({ ...m, posicoes: q }).gramas - g.agora) < 0.5);
});

test('rosto pintado: destacar os detalhes poupa quase tudo; cores parecidas se juntam', () => {
  const m = { ...naPlaca(pintada(esferaFechada(20, 128, 96), corDaCara, 3)), filamentos: [{ cor: '#FFFFFF' }, { cor: '#C12E1F' }, { cor: '#1B2A6B' }] }, r = comoGastarMenos(m, 0), d = tipo(r, 'detalhes');
  assert.equal(d.quantos, 6);
  assert.ok(d.economia > 0.5 * r.gramas && d.agora > 0, `${d.economia} de ${r.gramas}`);
  assert.equal(tipo(r, 'juntar'), undefined, 'cores bem diferentes');
  const p = comoGastarMenos({ ...m, filamentos: [{ cor: '#FFFFFF' }, { cor: '#C12E1F' }, { cor: '#D1402F' }] }, 0), j = tipo(p, 'juntar');
  assert.deepEqual([j.de, j.para].sort(), [2, 3]);
  assert.ok(diferencaDeCor('#000000', '#FFFFFF') > 0.9 && diferencaDeCor('#123456', '#123456') === 0);
});

test('listras onduladas: faixas maciças retas poupam', () => {
  const m = naPlaca(pintada(cilindro(15, 40, 160, 120), (x, y, z) => { const a = Math.atan2(y, x), o = 1.5 * Math.sin(5 * a); return z > 10 + o && z < 25 + o ? 2 : 0; }));
  const r = comoGastarMenos(m, 0), f = tipo(r, 'faixas');
  assert.ok(f && f.quantas === 3 && f.economia > 0.7 * r.gramas, JSON.stringify(r.opcoes));
});

test('peças de uma cor só misturadas: uma placa para cada cor zera a purga, e o passo faz e desfaz', () => {
  const m = naPlaca(juntas({ ...cilindro(15, 40, 24, 4), extrusora: 1 }, { ...cilindro(15, 40, 24, 4), extrusora: 2 }, { ...cilindro(15, 40, 24, 4), extrusora: 1 }));
  for (const o of m.objetos) o.matriz = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  const r = comoGastarMenos(m, 0), p = tipo(r, 'placas');
  assert.deepEqual(p.grupos, [[0, 2], [1]]);
  assert.ok(p.agora < 1e-9 && r.gramas > 60);
  const antes = m.posicoes.slice(), op = operacaoPronta('placas'), params = { acao: 'repartir', placa: 0, grupos: p.grupos };
  const x = op.aplicar(m, params);
  assert.deepEqual(m.placas.map((q) => q.objetos), [[0, 2], [1]]);
  assert.equal(medirPurga(m).trocas, 0);
  op.desfazer(m, params, x.volta);
  assert.deepEqual(m.placas.map((q) => q.objetos), [[0, 1, 2]]);
  for (let i = 0; i < antes.length; i++) assert.ok(Math.abs(antes[i] - m.posicoes[i]) < 1e-3);
});

test('uma cor só: nada a sugerir', () => {
  const r = comoGastarMenos(naPlaca(juntas({ ...cilindro(15, 40, 24, 4), extrusora: 1 })), 0);
  assert.deepEqual([r.opcoes.length, r.notas.length, r.trocas], [0, 0, 0]);
});

test('juntar duas cores leva a pintura e as partes, e o desfazer volta igual', () => {
  const m = naPlaca(juntas({ ...cilindro(15, 40, 24, 4), extrusora: 1 }, { ...cilindro(15, 40, 24, 4), extrusora: 2 }));
  m.filamentos = [{ cor: '#FFFFFF' }, { cor: '#111111' }, { cor: '#1A1A1A' }];
  const r = comoGastarMenos({ ...m, filamentos: [{ cor: '#101010' }, { cor: '#111111' }] }, 0), j = tipo(r, 'juntar');
  assert.ok(j && j.agora === 0);
  const op = operacaoPronta('pintura-trocar'), p = { de: 2, para: 1, parteIndice: null, base: true };
  const foto = () => JSON.stringify(m.objetos.map((o) => [o.extrusora, o.partes.map((x) => x.extrusora)])), antes = foto();
  const x = op.aplicar(m, p, { guardarVolta: true });
  assert.equal(x.mudaram, 1);
  assert.equal(medirPurga(m).trocas, 0);
  op.desfazer(m, p, x.volta);
  assert.equal(foto(), antes);
  assert.ok(op.aplicar(m, { ...p, de: 3 }, { guardarVolta: true }).nada, 'cor que ninguém usa: não vira passo');
});

test('torre: só é dispensável quando toda camada tem uma cor só', () => {
  const listra = (f) => naPlaca(pintada(cilindro(15, 40, 48, 80), f)); // 0,5 mm por anel
  assert.ok(torreDispensavel(medirPurga(listra((x, y, z) => (z > 20 ? 2 : 0)))) > 0);
  assert.equal(torreDispensavel(medirPurga(listra((x, y) => (y < 0 ? 2 : 0)))), 0);
  assert.equal(torreDispensavel(medirPurga(listra(() => 0))), 0);
});
