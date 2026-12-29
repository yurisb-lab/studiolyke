// Personalização, bloco 4.9: lista de nomes, fontes enviadas e cópia de segurança (4.9d).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, arestasRuins } from '../ajuda/planos.mjs';
import { ligarManifold, chaveiroOSS, nomeEm, placa, soldada, gravada, malhaDe, solido, emStl, JSZip } from '../ajuda/arquivos.mjs';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { corSimples } from '../../js/base/pintura.js';
import { filamentosDaMalha } from '../../js/base/filamentos-ams.js';
import { caixaDoObjeto, origemPlaca, placaDeCadaObjeto } from '../../js/base/placas.js';
import * as armazenamento from '../../js/base/armazenamento.js';
import { reconhecer, textoDoAchado } from '../../js/personalizacao/reconhecer.js';
import { fontesParecidas } from '../../js/personalizacao/fonte-parecida.js';
import { preparar, personalizar } from '../../js/personalizacao/trocar.js';
import { juntarLista } from '../../js/personalizacao/lista.js';
import { fazerCopia, lerCopia } from '../../js/personalizacao/copia.js';
import { guardarArquivo, lerArquivo, listarArquivos, tirarArquivo, trazerArquivo } from '../../js/personalizacao/guardar.js';
import { guardarFonte, listarFontes, tirarFonte, verFonte } from '../../js/personalizacao/fontes-proprias.js';

before(ligarManifold);
const partes = (m) => m.objetos.flatMap((o) => o.partes);
function fichaDe(m, texto, fonte, quais = new Map([[fonte, fontes.get(fonte)]])) {
  const [a] = reconhecer(m).achados, [{ id, nota, ...medida }] = fontesParecidas(textoDoAchado(a), a.angulo, texto, quais);
  return { achado: { ...a, pedacos: a.pedacos.filter((p) => p.marcado) }, texto, fonte: id, nota, medida };
}
const fazer = (p, nomes, extra = {}) => nomes.map((texto) => ({ malha: personalizar(p, { texto, ...extra }, fontes).malha, nome: texto }));
/** Cada objeto dentro da placa dele, apoiado na mesa e sem encostar nos outros conjuntos. */
function bemArrumada(m) {
  const de = placaDeCadaObjeto(m), cs = m.objetos.map((_, io) => caixaDoObjeto(m, io));
  cs.forEach((c, i) => {
    const o = origemPlaca(de[i], m.placas.length);
    assert.ok(c.min[0] >= o[0] + 4.9 && c.max[0] <= o[0] + 251.1 && c.min[1] >= o[1] + 4.9 && c.max[1] <= o[1] + 251.1, `objeto ${i} dentro da placa ${de[i]}`);
    for (let j = 0; j < i; j++) assert.ok(c.min[0] > cs[j].max[0] + 3.9 || cs[j].min[0] > c.max[0] + 3.9 || c.min[1] > cs[j].max[1] + 3.9 || cs[j].min[1] > c.max[1] + 3.9, `${i} e ${j} afastados`);
  });
}

test('lista do chaveiro do arquivo: um objeto por nome, com pintura, filamentos e ajustes; passa para a segunda placa', async () => {
  const m = await chaveiroOSS(), nomes = Array.from({ length: 34 }, (_, i) => `ANA ${i + 1}`), pecas = fazer(preparar(m, fichaDe(m, 'OSS', 'fredoka')), nomes);
  const { malha, placas, grandes } = juntarLista(pecas);
  assert.deepEqual([malha.objetos.length, grandes.length], [34, 0]);
  assert.ok(placas >= 2 && malha.placas.length === placas);
  bemArrumada(malha);
  for (const p of partes(malha)) assert.equal(arestasRuins(malha, p), 0);
  for (const o of malha.objetos) {
    const [b, l] = o.partes;
    assert.equal(l.extrusora, 2);
    for (let t = b.primeiroTriangulo; t < b.primeiroTriangulo + b.numTriangulos; t += 7) assert.equal(corSimples(malha.pinturaCor, t), 1);
    for (let t = l.primeiroTriangulo; t < l.primeiroTriangulo + l.numTriangulos; t += 7) assert.equal(corSimples(malha.pinturaCor, t), 0);
  }
  const g = await gravar3mf(malha, {}), v = await ler3mf(new Blob(g.pedacos), JSZip);
  assert.deepEqual(v.objetos.map((o) => o.nome), malha.objetos.map((o) => o.nome));
  assert.ok(new Set(v.objetos.map((o) => o.nome)).size === 34 && v.objetos[4].nome.includes('ANA 5'));
  assert.deepEqual(v.filamentos, m.filamentos);
  assert.deepEqual(v.placas.map((p) => p.objetos.length), malha.placas.map((p) => p.objetos.length));
  bemArrumada(v);
});

test('lista de um STL (sem posição nem pintura) com as cores do AMS, e nome grande demais para a mesa', () => {
  const L = nomeEm('Maria', 'lilitaone'), m = gravada(placa(L), L), p = preparar(m, fichaDe(m, 'Maria', 'lilitaone'));
  const { malha } = juntarLista(fazer(p, ['Bia', 'João'], { ams: { filamentos: filamentosDaMalha(), corBase: 4, corLetras: 2 } }));
  assert.deepEqual(malha.objetos.map((o) => o.nome), ['Bia', 'João']);
  assert.ok(malha.objetos.every((o) => o.matriz) && malha.pinturaCor && malha.filamentos.length === 4);
  bemArrumada(malha);
  const G = nomeEm('Maria', 'lilitaone', { altura: 95 }), g = soldada(placa(G, 5), G), q = juntarLista(fazer(preparar(g, fichaDe(g, 'Maria', 'lilitaone')), ['Bia', 'Ana']));
  assert.deepEqual(q.grandes, ['Bia', 'Ana']);
  assert.equal(q.placas, 2);
});

test('arquivo com duas placas: cada nome leva as duas partes do pedido, sem desarrumar o conjunto', () => {
  const L = nomeEm('Ana', 'fredoka'), pe = placa(L, 2), V = solido([[pe, 0, 6]]).V.map((x, i) => (i % 3 === 0 ? x + 307.2 : x));
  const m = malhaDe([{ nome: 'Base', fil: 1, ...solido([[placa(L), 0, 3]]) }, { nome: 'Ana', fil: 2, ...solido([[L, 3, 5]]) }, { nome: 'Pé', fil: 1, V, T: solido([[pe, 0, 6]]).T }]);
  const [b, l, p] = m.objetos[0].partes, id = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  const ob = (nome, ps) => ({ ...m.objetos[0], nome, matriz: [...id], primeiroTriangulo: ps[0].primeiroTriangulo, numTriangulos: ps.reduce((s, x) => s + x.numTriangulos, 0), partes: ps });
  m.objetos = [ob('Nome Ana', [b, l]), ob('Pé', [p])];
  m.placas = [0, 1].map((i) => ({ id: i + 1, nome: '', bloqueada: false, objetos: [i], config: [] }));
  const { malha } = juntarLista(fazer(preparar(m, fichaDe(m, 'Ana', 'fredoka')), ['Bia', 'Leo']));
  assert.deepEqual(malha.objetos.map((o) => o.nome), ['Nome Bia', 'Bia - Pé', 'Nome Leo', 'Leo - Pé']);
  bemArrumada(malha);
});

test('cópia de segurança: ida e volta idêntica, com fonte enviada; não repete o que já está aqui', async () => {
  armazenamento.usarAdaptador(null);
  const L = nomeEm('Maria', 'pacifico'), m = soldada(placa(L), L), dados = { arquivo: new Blob([emStl(m)]), nomeDoArquivo: 'Placa Maria.STL', receita: {}, ...fichaDe(m, 'Maria', 'pacifico') };
  const oss = { arquivo: new Blob([new Uint8Array([80, 75, 3, 4])]), nomeDoArquivo: 'x.3mf', ...fichaDe(await chaveiroOSS(), 'OSS', 'fredoka') };
  const a = await guardarArquivo({ nome: 'Placa', texto: 'Maria', miniatura: 'data:image/png;base64,AAAA', dados }), b = await guardarArquivo({ nome: 'Chaveiro', texto: 'OSS', miniatura: null, dados: oss });
  const f = await guardarFonte({ nome: 'Minha Letra', arquivo: new Blob([new Uint8Array([1, 2, 3])]) });
  assert.equal((await guardarFonte({ nome: 'Minha Letra', arquivo: new Blob([new Uint8Array([1, 2, 3])]) })).id, f.id, 'a mesma fonte não repete');
  const itens = [];
  for (const ficha of await listarArquivos()) itens.push({ ficha, dados: await lerArquivo(ficha.id) });
  const zip = await fazerCopia({ itens, fontes: await listarFontes() });
  // outro aparelho
  const antes = { a: await lerArquivo(a.id), b: await lerArquivo(b.id), lista: await listarArquivos() };
  await tirarArquivo(a.id); await tirarArquivo(b.id); await tirarFonte(f.id);
  assert.equal((await listarArquivos()).length + (await listarFontes()).length, 0);
  const c = await lerCopia(zip, JSZip);
  assert.equal(c.ruins, 0);
  for (const x of c.fontes) await guardarFonte(x);
  for (const x of c.itens) assert.equal(await trazerArquivo(x.ficha, x.dados), true);
  for (const k of ['a', 'b']) {
    const { arquivo: x, ...resto } = await lerArquivo(k === 'a' ? a.id : b.id), { arquivo: y, ...certo } = antes[k];
    assert.deepEqual(resto, JSON.parse(JSON.stringify(certo)));
    assert.deepEqual(resto.achado.pedacos.map((p) => p.forma), certo.achado.pedacos.map((p) => p.forma));
    assert.deepEqual(new Uint8Array(await x.arrayBuffer()), new Uint8Array(await y.arrayBuffer()));
  }
  assert.deepEqual(await listarArquivos(), antes.lista.map(({ mandar, ...x }) => x)); // (a marca da nuvem é de cada aparelho)
  assert.equal((await listarFontes())[0].id, f.id);
  assert.equal(verFonte(f.id, await listarFontes()).nome, 'Minha Letra');
  for (const x of c.itens) assert.equal(await trazerArquivo(x.ficha, x.dados), false);
  // a ficha que voltou ainda troca o nome
  const p = preparar(m, await lerArquivo(a.id));
  assert.equal(personalizar(p, { texto: 'João' }, fontes).escala, 1);
});

test('ZIP errado ou mexido: explica ou deixa de fora, sem trazer nada estranho', async () => {
  await assert.rejects(lerCopia(new Blob([new Uint8Array([1, 2, 3])]), JSZip), /não é uma cópia/);
  const z = new JSZip(); z.file('foto.png', 'x');
  await assert.rejects(lerCopia(await z.generateAsync({ type: 'blob' }), JSZip), /não é uma cópia/);
  const L = nomeEm('Ana', 'fredoka'), dados = { arquivo: new Blob(['x']), nomeDoArquivo: 'a.stl', ...fichaDe(soldada(placa(L), L), 'Ana', 'fredoka') };
  const boa = await JSZip.loadAsync(await fazerCopia({ itens: [{ ficha: { id: 'a-1', nome: 'A', texto: 'Ana', miniatura: 'https://exemplo.com/x.png' }, dados }, { ficha: { id: 'a-2', nome: 'B', texto: 'Ana' }, dados: { ...dados, achado: { ...dados.achado, pedacos: [] } } }], fontes: [] }));
  const r = await lerCopia(await boa.generateAsync({ type: 'blob' }), JSZip);
  assert.deepEqual([r.itens.length, r.ruins, r.itens[0].ficha.miniatura], [1, 1, null]);
  const j = JSON.parse(await boa.file('copia.json').async('string')); j.versao = 99; boa.file('copia.json', JSON.stringify(j));
  await assert.rejects(lerCopia(await boa.generateAsync({ type: 'blob' }), JSZip), /mais nova/);
});
