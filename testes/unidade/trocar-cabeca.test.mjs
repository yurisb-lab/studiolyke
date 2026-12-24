// Etapa 7.3 — cabeças trocáveis: guardar a cabeça de um boneco e pôr em outro, com o
// encaixe da bola na medida fixa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { receita, volume, tudoFechado, idaEVolta } from '../cortar-boneco-comum.mjs';
import { bonecoSimples, bonecoDeOlhos } from '../modelos-boneco.mjs';
import { caixa, modelo } from '../modelos-encontros.mjs';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { corSimples } from '../../js/base/pintura.js';
import { biblioteca } from '../../js/base/bibliotecas.js';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { separarCabeca, porCabeca, trocarCabeca } from '../../js/oficina/ops/trocar-cabeca.js';
import { extrairObjeto } from '../../js/oficina/ops/fatia-teste.js';
import { pescocosDeBola, giroParaCima, aplicarGiro, tamanhoSugerido, paraOPescoco } from '../../js/oficina/nucleo/cabecas.js';
import { voltaParaMontagem } from '../../js/oficina/nucleo/montagem.js';
import { medidasDaBola } from '../../js/oficina/nucleo/encaixes.js';

const maior = (m, f) => { for (let i = 0; i < m.posicoes.length; i++) m.posicoes[i] *= f; return m; };
/** Triângulos inteiros pintados com o filamento 2, no objeto io. */
const pintados = (m, io) => { const o = m.objetos[io]; let n = 0; for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) n += corSimples(m.pinturaCor, t) === 2; return n; };
const comBola = (cortes) => { for (const c of cortes) if (c.tipo === 'cabeca') c.conector = 'bola'; };
async function dividido(f = 1.3, fazer = bonecoSimples) {
  const m = maior(fazer(), f);
  cortarComPlanos(m, await receita(m, {}, comBola));
  return m;
}
/** Como o app: a cabeça vira um 3MF e volta. */
async function guardada(m, io) {
  const s = separarCabeca(m, io), { pedacos } = await gravar3mf(s.malha);
  return { ...s, lida: await ler3mf(new Uint8Array(Buffer.concat(pedacos)), JSZip) };
}
const solido = (m, io, T = { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }) => {
  const W = biblioteca('manifold'), s = extrairObjeto(m, io, T), mesh = new W.Mesh({ numProp: 3, vertProperties: Float32Array.from(s.posicoes), triVerts: s.indices });
  mesh.merge();
  return new W.Manifold(mesh);
};

test('o giro do pescoço: a normal vai para cima e o tamanho sugerido iguala as faces', () => {
  for (const n of [[0, 0, 1], [0, 0, -1], [0.6, 0, 0.8], [0, -1, 0]]) {
    const q = aplicarGiro(giroParaCima(n), n);
    assert.ok(Math.hypot(q[0], q[1], q[2] - 1) < 1e-9, `${n}`);
  }
  assert.deepEqual([tamanhoSugerido(12, 18), tamanhoSugerido(12, 12.2), tamanhoSugerido(1, 100)], [1.5, 1, 4]);
});

test('a mesma cabeça em outro boneco: encaixe na medida, no lugar, tudo fechado', async () => {
  const a = await dividido(1.3, bonecoDeOlhos), b = await dividido(1.6);
  const [pa] = pescocosDeBola(a), [pb] = pescocosDeBola(b);
  assert.ok(pa && pb && /Cabeça/.test(a.objetos[pa.cabeca].nome) && /Tronco/.test(a.objetos[pa.corpo].nome));
  const g = await guardada(a, pa.cabeca), fator = tamanhoSugerido(g.dados.largura, pb.largura), n = b.objetos.length;
  assert.ok(Math.abs(fator - 1.6 / 1.3) < 0.04, `tamanho ${fator}`);
  assert.ok(Math.abs(g.dados.padrao.min[2]) < 1e-3, 'a face do pescoço em z = 0');
  const olhos = pintados(a, pa.cabeca);
  assert.ok(olhos > 10);
  const r = porCabeca(b, g.lida, { nome: 'Olhuda', grupo: pb.grupo, cabeca: pb.numeroDaCabeca, fator, folga: 0.15, padrao: g.dados.padrao });
  tudoFechado(b);
  assert.equal(b.objetos.length, n, 'a antiga saiu');
  assert.equal(b.objetos[r.novos[0]].nome, 'Boneco · Olhuda');
  assert.equal(pintados(b, r.novos[0]), olhos, 'os olhos continuam pintados');
  const [novo] = pescocosDeBola(b);
  assert.ok(novo && novo.cabeca === r.novos[0], 'o mapa de montagem conhece a cabeça nova');
  // montada: não invade o corpo, e a bola de 8 mm cabe e fica presa
  const W = biblioteca('manifold'), cab = solido(b, novo.cabeca, voltaParaMontagem(b, b.objetos[novo.cabeca])), corpo = solido(b, novo.corpo, voltaParaMontagem(b, b.objetos[novo.corpo]));
  assert.ok(cab.intersect(corpo).volume() < 0.5, `invade ${cab.intersect(corpo).volume()}`);
  const md = medidasDaBola(8, 0.15), centro = novo.centro.map((x, e) => x + md.centro * novo.normal[e]);
  const bola = W.Manifold.sphere(4, 48).translate(centro);
  assert.ok(bola.intersect(cab).volume() < 0.05, 'a bola cabe no encaixe');
  assert.ok(bola.translate(novo.normal.map((x) => -1.5 * x)).intersect(cab).volume() > 0.05, 'e a boca segura');
  await idaEVolta(b);
});

test('manter a antiga, girar e trocar de novo (a nova também dá para guardar)', async () => {
  const m = await dividido(), [p] = pescocosDeBola(m), g = await guardada(m, p.cabeca), n = m.objetos.length;
  const receitaDe = (q, extra) => ({ chave: 'c', nome: 'Dois', grupo: q.grupo, cabeca: q.numeroDaCabeca, fator: 1, folga: 0.15, padrao: g.dados.padrao, ...extra });
  trocarCabeca.aplicar(m, receitaDe(p, { manter: true, giro: 90 }), { anexos: { c: g.lida } });
  tudoFechado(m);
  assert.equal(m.objetos.length, n + 1);
  const [q] = pescocosDeBola(m), v0 = volume(m, m.objetos[q.cabeca]);
  const R = paraOPescoco(p, 90).R, frente = aplicarGiro(R, [0, -1, 0]);
  assert.ok(Math.abs(frente[1]) < 1e-6 && Math.abs(Math.abs(frente[0]) - 1) < 1e-6, 'girou um quarto de volta');
  // guardar a nova e pôr de novo: o encaixe não cresce nem some
  const g2 = await guardada(m, q.cabeca);
  porCabeca(m, g2.lida, { ...receitaDe(q, {}), padrao: g2.dados.padrao });
  tudoFechado(m);
  const [q2] = pescocosDeBola(m);
  assert.ok(Math.abs(volume(m, m.objetos[q2.cabeca]) - v0) < 0.01 * v0, `${v0} → ${volume(m, m.objetos[q2.cabeca])}`);
});

test('cabeça solta com base plana, tamanho pequeno demais e furo de pino', async () => {
  const m = await dividido(), [p] = pescocosDeBola(m), solta = modelo([['Bloco', caixa([0, 0, 0], [20, 20, 20])]]);
  const g = await guardada(solta, 0), base = { chave: 'c', nome: 'Bloco', grupo: p.grupo, cabeca: p.numeroDaCabeca, folga: 0.15, padrao: g.dados.padrao };
  assert.ok(Math.abs(g.dados.largura - 20) < 0.1 && !g.dados.padrao.conector);
  const antes = m.objetos.length;
  assert.throws(() => porCabeca(m, g.lida, { ...base, fator: 0.4 }), /pequeno para a bola/);
  assert.equal(m.objetos.length, antes, 'o boneco fica como estava');
  porCabeca(m, g.lida, { ...base, fator: 1 });
  tudoFechado(m);
  assert.throws(() => trocarCabeca.aplicar(m, { ...base, chave: 'sumiu' }, { anexos: {} }), /não está mais guardada/);
  const pinos = maior(bonecoSimples(), 1.3);
  cortarComPlanos(pinos, await receita(pinos));
  assert.equal(pescocosDeBola(pinos).length, 0);
  assert.throws(() => separarCabeca(pinos, pinos.objetos.findIndex((o) => /Cabeça/.test(o.nome))), /furo de pino/);
});
