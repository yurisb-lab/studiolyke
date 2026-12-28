// Personalização, bloco 4.11b: o nome solto na mesa, entre outras peças (o do estojo).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, arestasRuins } from '../ajuda/planos.mjs';
import { ligarManifold, estojo, JSZip } from '../ajuda/arquivos.mjs';
import { area, inflar, intersecao, subtrair, unir } from '../../js/base/formas2d.js';
import { filamentosDaMalha } from '../../js/base/filamentos-ams.js';
import { caixaDoObjeto, origemPlaca } from '../../js/base/placas.js';
import { filamentoDaParte } from '../../js/base/projeto.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { reconhecer, textoDoAchado } from '../../js/personalizacao/reconhecer.js';
import { fontesParecidas } from '../../js/personalizacao/fonte-parecida.js';
import { preparar, personalizar } from '../../js/personalizacao/trocar.js';
import { juntarPlacas } from '../../js/personalizacao/foto.js';
import { paraTela, placasDaPeca } from '../../js/personalizacao/para-tela.js';

before(ligarManifold);
function abrir(m, nome) {
  const a = reconhecer(m).achados.find((x) => x.tipo === 'solta' && x.lado === 'cima'), dentro = (f) => area(intersecao(f, inflar(nome, 0.2))) > 0.9 * area(f);
  const achado = { ...a, pedacos: a.pedacos.filter((p) => dentro(p.forma)).map((p) => ({ ...p, marcado: true })) }; // (marcado à mão)
  const [{ id, nota, ...medida }] = fontesParecidas(textoDoAchado(achado), 0, 'Sofia', new Map([['titanone', fontes.get('titanone')]]));
  return preparar(m, { achado, texto: 'Sofia', fonte: id, nota, medida });
}

test('nome solto entre as peças: não encosta em nenhuma, e o comprido diminui', () => {
  const { m, bolas, caixaDele, nome } = estojo(), p = abrir(m, nome);
  assert.ok(p.solto && p.livre && !p.modelo);
  for (const texto of ['Sofia', 'Ana', 'João', 'Guilherme', 'Maria Eduarda']) {
    const r = personalizar(p, { texto }, fontes);
    assert.ok(area(intersecao(inflar(r.forma, 1.8), unir(bolas, caixaDele))) < 0.05, `${texto}: longe das outras peças`);
    assert.equal(r.escala < 1, texto.length > 5, `${texto}: ${r.escala}`);
    if (r.escala < 1) assert.match(r.avisos.join(), /para caber/);
    for (const o of r.malha.objetos) for (const q of o.partes) assert.equal(arestasRuins(r.malha, q), 0, `${texto}: ${o.nome}`);
    assert.deepEqual(r.malha.objetos.map((o) => o.nome), m.objetos.map((o) => o.nome));
    assert.equal(r.malha.objetos[r.objeto].nome, 'Nome');
  }
  assert.ok(area(subtrair(personalizar(p, { texto: 'Sofia' }, fontes).forma, inflar(nome, 0.3))) < 1, 'o mesmo lugar');
  // aumentar também respeita as bolinhas
  assert.ok(area(intersecao(inflar(personalizar(p, { texto: 'Sofia', tamanho: 150 }, fontes).forma, 1), bolas)) < 0.05); // (uma pontinha pode entrar na folga de 2 mm)
});

test('cores do AMS: a tampa de uma cor; o nome, a caixa e as bolinhas de outra', () => {
  const { m, nome } = estojo(), p = abrir(m, nome);
  assert.deepEqual([p.filBase, p.filLetras], [2, 1]);
  const { malha } = personalizar(p, { texto: 'Ana', ams: { filamentos: filamentosDaMalha(), corBase: 4, corLetras: 2 } }, fontes);
  assert.deepEqual(malha.objetos.map((o) => filamentoDaParte(o.partes[0], o)), malha.objetos.map((o) => (o.nome === 'Tampa' ? 4 : 2)));
});

test('várias placas: na tela, a do nome primeiro e a tampa do lado; a opcional vai só no 3MF', async () => {
  const { m, nome } = estojo([-14, 14], true), r = personalizar(abrir(m, nome), { texto: 'Ana' }, fontes), v = placasDaPeca(r.malha, r.objeto);
  assert.deepEqual(v.placas.map((x) => x.objetos.map((io) => v.objetos[io].nome).join()), ['Caixa,Nome,Bolinha 1,Bolinha 2,Bolinha 3,Bolinha 4', 'Tampa']);
  const c = caixaDoObjeto(v, v.objetos.findIndex((o) => o.nome === 'Caixa')), t = caixaDoObjeto(v, v.objetos.findIndex((o) => o.nome === 'Tampa')), [x] = origemPlaca(1, 2);
  for (const [tem, quer] of [[c.min, [48, 30, 0]], [t.min, [x + 48, 98, 0]], [t.max, [x + 208, 158, 3]]]) tem.forEach((q, e) => assert.ok(Math.abs(q - quer[e]) < 0.01, `${tem} / ${quer}`));
  for (const o of v.objetos) for (const q of o.partes) assert.equal(arestasRuins(v, q), 0, o.nome);
  const g = await gravar3mf(r.malha, {}), volta = await ler3mf(new Blob(g.pedacos), JSZip);
  assert.deepEqual(volta.placas.map((y) => y.objetos.length), [1, 6, 1]);
  assert.equal(volta.placas[2].nome, 'Opcional - Estrela', 'o nome da placa fica no arquivo');
});

test('uma placa só: a própria malha, na tela e na foto', () => {
  const { m } = estojo(), so = { ...m, placas: [m.placas[0]] }, t = { layout: { placas: 1, espacoDaPlaca: true } };
  assert.equal(placasDaPeca(so, 0), so);
  assert.equal(juntarPlacas(t), t);
});

test('na foto, a tampa fica encostada na caixa, na mesma altura', async () => {
  const { m, nome } = estojo([-14, 14], true), r = personalizar(abrir(m, nome), { texto: 'Ana' }, fontes);
  const t = await paraTela(placasDaPeca(r.malha, r.objeto), 1e6), antes = t.posicoes.slice(), f = juntarPlacas(t);
  assert.equal(t.layout.placas, 2);
  assert.equal(f.layout.placas, 1);
  const larg = f.caixa.max[0] - f.caixa.min[0];
  assert.ok(Math.abs(larg - (160 + 12 + 160)) < 0.01, `${larg} mm`);
  assert.deepEqual(Object.keys(f.caixa), Object.keys(t.caixa), 'a vista 3D usa todos os campos');
  assert.deepEqual(t.posicoes, antes, 'a peça da tela não muda');
});
