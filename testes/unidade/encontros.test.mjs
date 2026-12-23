// Etapa 2.10a — encaixar peças separadas: a lista de encontros (só mede).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { transformarVertices } from '../../js/base/pecas.js';
import { acharEncontros, conselho, posicoesDeMontagem } from '../../js/oficina/nucleo/encontros.js';
import { textoDoEncontro, htmlEncontros } from '../../js/oficina/ui/painel-encontros.js';
import { papeis } from '../../js/oficina/nucleo/encontros-escolha.js';
import { caixa, cano, bola, modelo } from '../modelos-encontros.mjs';

const MODELOS = join(dirname(fileURLToPath(import.meta.url)), '..', 'modelos');
const abrir = (f) => ler3mf(new Uint8Array(readFileSync(join(MODELOS, f))), JSZip);
const perto = (a, b, tol, texto) => assert.ok(Math.abs(a - b) <= tol, `${texto}: ${a} (esperado ${b} ± ${tol})`);
const resumo = (r) => r.encontros.map((e) => `${r.pecas[e.filho].nome}>${r.pecas[e.filho === e.a ? e.b : e.a].nome}`);

test('braço enterrado no corpo: quem entra, quanto, para que lado e a parede que sobra', () => {
  // corpo 30 × 30 × 20 (topo em z = 20); braço Ø 8 que entra 10 mm, a 3 mm do lado do corpo
  const m = modelo([['Corpo', caixa([0, 0, 0], [30, 30, 20])], ['Braço', cano([7, 15], 4, 10, 40)]]);
  const antes = [m.posicoes.slice(), m.indices.slice()];
  const r = acharEncontros(m);
  assert.deepEqual([m.posicoes, m.indices], antes, 'a malha não muda');
  assert.deepEqual(resumo(r), ['Braço>Corpo']);
  assert.equal(r.montagem, false);
  assert.deepEqual(r.soltas, []);
  assert.ok(r.pecas.every((p) => !p.aberta));
  const e = r.encontros[0], md = e.medidas[e.filho];
  assert.equal(e.tipo, 'atravessa');
  assert.equal(conselho(md), 'formato');
  perto(md.fundo, 10, 0.6, 'quanto entra');
  assert.ok(md.direcao[2] > 0.95, `sai para cima (${md.direcao})`);
  assert.ok(md.prende < 0.02);
  perto(md.area, 2 * Math.PI * 4 * 10 + Math.PI * 16, 15, 'área do encontro');
  perto(md.parede, 3, 0.4, 'parede');
  assert.equal(md.areaFina, 0);
});

test('a ordem das peças não muda quem entra; as medidas são sempre as mesmas', () => {
  const m = () => modelo([['Braço', cano([15, 15], 4, 10, 40)], ['Corpo', caixa([0, 0, 0], [30, 30, 20])]]);
  const r = acharEncontros(m());
  assert.deepEqual(resumo(r), ['Braço>Corpo']);
  assert.deepEqual(acharEncontros(m()), r);
});

test('parede fina: avisa a área e o ponto', () => {
  const m = modelo([['Corpo', caixa([0, 0, 0], [30, 30, 20])], ['Braço', cano([4.7, 15], 4, 10, 40)]]);
  const e = acharEncontros(m).encontros[0], md = e.medidas[e.filho];
  assert.ok(md.parede < 1.2, `parede ${md.parede}`);
  assert.ok(md.areaFina > 15, `área fina ${md.areaFina}`);
  assert.ok(md.pontoFino[0] < 2, `do lado certo (${md.pontoFino})`);
  assert.match(textoDoEncontro(e, md).avisos.join(), /parede fina/);
});

test('só encostam: pino ou cola; 1 mm de vão: solta', () => {
  const r = acharEncontros(modelo([
    ['Base', caixa([0, 0, 0], [30, 30, 10])], ['Bloco', caixa([5, 5, 10], [25, 25, 30])],
    ['Botão', caixa([0, 14, 20], [5, 17, 23])], ['Folha', caixa([10, 10, 31], [14, 14, 35])],
  ]));
  assert.deepEqual(resumo(r), ['Bloco>Base', 'Botão>Bloco']);
  assert.deepEqual(r.encontros.map((e) => e.tipo), ['encosta', 'encosta']);
  assert.deepEqual(r.encontros.map((e) => conselho(e.medidas[e.filho])), ['pino', 'colar']);
  perto(r.encontros[0].medidas[r.encontros[0].filho].area, 400, 10, 'área encostada');
  assert.deepEqual(r.soltas.map((i) => r.pecas[i].nome), ['Folha']);
});

test('bola enterrada além do meio: fica presa', () => {
  const r = acharEncontros(modelo([['Corpo', caixa([0, 0, 0], [40, 40, 40])], ['Bola', bola([20, 20, 32], 12)]]));
  const e = r.encontros[0], md = e.medidas[e.filho];
  assert.deepEqual(resumo(r), ['Bola>Corpo']);
  assert.equal(conselho(md), 'presa');
  assert.match(textoDoEncontro(e, md).avisos.join(), /prende/);
  // menos da metade enterrada: sai
  const r2 = acharEncontros(modelo([['Corpo', caixa([0, 0, 0], [40, 40, 40])], ['Bola', bola([20, 20, 43], 12)]]));
  assert.equal(conselho(r2.encontros[0].medidas[r2.encontros[0].filho]), 'formato');
});

test('peça inteira por dentro da outra', () => {
  const r = acharEncontros(modelo([['Corpo', caixa([0, 0, 0], [40, 40, 40])], ['Pino', cano([20, 20], 3, 10, 25)]]));
  assert.equal(r.encontros[0].tipo, 'dentro');
  assert.deepEqual(resumo(r), ['Pino>Corpo']);
});

test('peça aberta é apontada; uma peça só não tem encontro', () => {
  const c = caixa([0, 0, 0], [30, 30, 20]);
  c.indices = c.indices.slice(6); // sem uma face
  const r = acharEncontros(modelo([['Corpo', c], ['Braço', cano([15, 15], 4, 10, 40)]]));
  assert.deepEqual(r.pecas.map((p) => p.aberta), [true, false]);
  const um = acharEncontros(modelo([['Corpo', caixa([0, 0, 0], [30, 30, 20])]]));
  assert.equal(um.encontros.length, 0);
  assert.match(htmlEncontros({ encontros: { analise: um, trocados: new Set(), ver: null } }), /uma peça só/);
});

test('peças espalhadas nas placas: mede na montagem do 3MF; empilhada, usa a origem', () => {
  const m = modelo([['Corpo', caixa([0, 0, 0], [30, 30, 20])], ['Braço', cano([15, 15], 4, 10, 40)]]);
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  m.objetos.forEach((o) => { o.matriz = I.slice(); });
  const parado = acharEncontros(m).encontros[0];
  // o braço vai deitado para longe (gira 90° em X e anda 200 mm)
  const marca = new Uint8Array(m.posicoes.length / 3);
  const o = m.objetos[1];
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) marca[m.indices[k]] = 1;
  transformarVertices(m, [1], [1, 0, 0, 0, 0, 1, 0, -1, 0, 200, 0, 0], marca);
  assert.equal(acharEncontros(m).encontros.length, 0, 'espalhadas e sem montagem: nada');
  m.objetos.forEach((x) => { x.montagem = { transform: I.join(' '), offset: '0 0 0' }; });
  const r = acharEncontros(m);
  assert.equal(r.montagem, true);
  const e = r.encontros[0];
  perto(e.medidas[e.filho].fundo, parado.medidas[parado.filho].fundo, 0.05, 'a mesma medida de montado');
  assert.ok(e.medidas[e.filho].direcao[2] > 0.95);
  // montagem igual à placa: mede onde está
  m.objetos.forEach((x) => { x.montagem = { transform: x.matriz.join(' '), offset: '0 0 0' }; });
  assert.equal(posicoesDeMontagem(m), null);
});

test('trocar quem entra', () => {
  const r = acharEncontros(modelo([['Corpo', caixa([0, 0, 0], [30, 30, 20])], ['Braço', cano([15, 15], 4, 10, 40)]]));
  const e = r.encontros[0];
  assert.deepEqual(papeis(e, new Set()), { entra: 1, recebe: 0, trocado: false });
  assert.deepEqual(papeis(e, new Set(['0-1'])), { entra: 0, recebe: 1, trocado: true });
});

test('cartoon boy (Tripo): os encontros certos e as duas folhas soltas', async () => {
  const r = acharEncontros(await abrir('cartoon boy 3d model(1).3mf'));
  // 2 mangas, 3 cabelo, 4 camisa, 5 e 9 folhas, 6 braços, 7 rosto, 8 tênis, 10 calça
  const n = (x) => x.replace(/Objeto /g, '');
  assert.deepEqual(resumo(r).map(n).sort(), ['10>6', '10>8', '3>7', '4>10', '4>2', '4>6', '6>2', '7>4']);
  assert.deepEqual(r.soltas.map((i) => n(r.pecas[i].nome)), ['5', '9']);
});

test('Patrick (Tripo, peças separadas pelo Bambu e espalhadas): mede montado', async () => {
  const r = acharEncontros(await abrir('tripo_convert_22b41b5c_fatiador.3mf'));
  assert.equal(r.montagem, true);
  const n = (x) => x.replace(/tripo_convert\S* · parte 2/g, 'braço').replace(/tripo_part_/g, '');
  // 0 camisa, 1 cabeça, 2 calção, 3 e 4 olhos, 5 língua, 6 manga, 7 braço com manga, 8 e 9 pernas
  assert.deepEqual(resumo(r).map(n).sort(), ['1>0', '2>0', '3>1', '4>1', '4>3', '5>0', '5>1', '6>0', '7>0', '8>2', '9>2', 'braço>6'].sort());
  // a cabeça já assenta num buraco da camisa, face com face: isso também é "entrar"
  const cabeca = r.encontros.find((e) => n(resumo({ ...r, encontros: [e] })[0]) === '1>0');
  assert.equal(conselho(cabeca.medidas[cabeca.filho]), 'formato');
  perto(cabeca.medidas[cabeca.filho].fundo, 14.5, 1, 'a cabeça entra');
  assert.deepEqual(r.soltas, []);
});
