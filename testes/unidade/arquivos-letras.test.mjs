// Personalização, bloco 4.11e: o arquivo é um alfabeto pronto, e o app separa as letras do nome.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { arestasRuins } from '../ajuda/planos.mjs';
import { alfabeto, ligarManifold, JSZip } from '../ajuda/arquivos.mjs';
import { filamentosDaMalha } from '../../js/base/filamentos-ams.js';
import { caixaDoObjeto } from '../../js/base/placas.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { preparar, personalizar } from '../../js/personalizacao/modos.js';
import { juntarLista } from '../../js/personalizacao/lista.js';

let m, p;
before(async () => { await ligarManifold(); const a = alfabeto(); m = a.m; p = preparar(m, { texto: 'ABC', modo: a.modo }); });
const nomes = (r) => r.malha.objetos.map((o) => o.nome).join();
const caixas = (malha) => malha.objetos.map((_, i) => caixaDoObjeto(malha, i));

test('as letras do nome, na ordem, lado a lado e com a mesma medida do arquivo', () => {
  const r = personalizar(p, { texto: 'Anna' }), c = caixas(r.malha);
  assert.equal(nomes(r), 'A,N,N 2,A 2');
  assert.deepEqual(r.avisos, []);
  for (let i = 1; i < c.length; i++) assert.ok(Math.abs(c[i].min[0] - c[i - 1].max[0] - 3) < 0.01, 'na ordem, com 3 mm entre elas');
  for (const q of c) assert.ok(Math.abs(q.min[2]) < 1e-3 && Math.abs(q.max[2] - 12) < 1e-3 && q.min[0] > 0 && q.max[0] < 256);
  r.malha.objetos.forEach((o, i) => { const v = caixaDoObjeto(m, m.objetos.findIndex((x) => x.nome === `letra_${o.nome[0]}`)); for (let e = 0; e < 3; e++) assert.ok(Math.abs((c[i].max[e] - c[i].min[e]) - (v.max[e] - v.min[e])) < 0.01); });
  for (const o of r.malha.objetos) for (const q of o.partes) assert.equal(arestasRuins(r.malha, q), 0);
});

test('acento sai sem, e o que o arquivo não tem é avisado', () => {
  const r = personalizar(p, { texto: 'João 3' });
  assert.equal(nomes(r), 'J,O,A,O 2');
  assert.match(r.avisos.join(), /não têm acento/);
  assert.match(r.avisos.join(), /não tem: 3/);
  assert.throws(() => personalizar(p, { texto: '33' }), /não tem essas letras/);
});

test('a outra grossura vem das outras peças do arquivo', () => {
  assert.equal(personalizar(p, { texto: 'Ana', variante: 1 }).medidas.espessura, 10);
  assert.equal(personalizar(p, { texto: 'Ana', variante: 9 }).medidas.espessura, 12);
});

test('nome comprido passa para a linha de baixo, sem bater', () => {
  const r = personalizar(p, { texto: 'Maria Eduarda Nascimento Joaquina' }), c = caixas(r.malha);
  assert.ok(new Set(c.map((q) => Math.round(q.min[1]))).size > 1 && c.every((q) => q.min[0] > 0 && q.max[0] < 256 && q.min[1] > 0 && q.max[1] < 256));
  for (let i = 0; i < c.length; i++) for (let k = 0; k < i; k++) assert.ok(c[i].min[0] >= c[k].max[0] || c[k].min[0] >= c[i].max[0] || c[i].min[1] >= c[k].max[1] || c[k].min[1] >= c[i].max[1]);
});

test('cor do AMS, 3MF e lista: cada nome junto', async () => {
  const ams = { filamentos: filamentosDaMalha(), corBase: 2, corLetras: 1 }, r = personalizar(p, { texto: 'Bia', ams });
  assert.deepEqual(r.malha.objetos.map((o) => o.extrusora), [2, 2, 2]);
  const volta = await ler3mf(new Blob((await gravar3mf(r.malha, {})).pedacos), JSZip);
  assert.deepEqual(volta.placas.map((x) => x.objetos.length), [3]);
  caixas(volta).forEach((q, i) => q.min.forEach((x, e) => assert.ok(Math.abs(x - caixaDoObjeto(r.malha, i).min[e]) < 0.01, 'no mesmo lugar da placa')));
  const l = juntarLista(['Bia', 'Caio'].map((nome) => ({ nome, malha: personalizar(p, { texto: nome }).malha })));
  assert.deepEqual(l.malha.objetos.map((o) => o.nome), ['Bia - B', 'Bia - I', 'Bia - A', 'Caio - C', 'Caio - A', 'Caio - I', 'Caio - O']);
  assert.equal(l.placas, 1);
  const c = caixas(juntarLista(['Bia', 'Caio'].map((nome) => ({ nome, malha: personalizar(p, { texto: nome }).malha })), { folga: p.folgaNaLista }).malha), a = c.slice(0, 3), b = c.slice(3), lado = (x, y) => Math.min(...y.map((q) => q.min[0])) - Math.max(...x.map((q) => q.max[0]));
  assert.ok(Math.max(lado(a, b), lado(b, a)) > 11, 'na lista, dá para ver onde acaba um nome');
});

test('modo desconhecido explica o que fazer', () => assert.throws(() => preparar(m, { modo: { tipo: 'constructor' } }), /versão mais nova/));
