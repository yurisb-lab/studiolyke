// Personalização, bloco 4.11b: o nome solto na mesa, entre outras peças (o do estojo).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, arestasRuins } from '../ajuda/planos.mjs';
import { ligarManifold, estojo, JSZip } from '../ajuda/arquivos.mjs';
import { area, inflar, intersecao, subtrair, unir } from '../../js/base/formas2d.js';
import { filamentosDaMalha } from '../../js/base/filamentos-ams.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { filamentoDaParte } from '../../js/base/projeto.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { reconhecer, textoDoAchado } from '../../js/personalizacao/reconhecer.js';
import { fontesParecidas } from '../../js/personalizacao/fonte-parecida.js';
import { preparar, personalizar } from '../../js/personalizacao/trocar.js';
import { soAPlaca } from '../../js/personalizacao/para-tela.js';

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

test('várias placas: na tela só a do nome, no lugar da primeira; o 3MF leva todas', async () => {
  const { m, nome } = estojo(), r = personalizar(abrir(m, nome), { texto: 'Ana' }, fontes), v = soAPlaca(r.malha, r.objeto), c = caixaDaMalha(v);
  assert.equal(v.placas.length, 1);
  assert.deepEqual(v.objetos.map((o) => o.nome), r.malha.objetos.slice(1).map((o) => o.nome));
  assert.deepEqual(v.placas[0].objetos, v.objetos.map((_, i) => i));
  assert.ok(Math.abs(c.min[0] - 48) < 0.01 && Math.abs(c.min[1] - 30) < 0.01 && c.min[2] === 0, JSON.stringify(c));
  assert.equal(soAPlaca(v, 0), v, 'uma placa: a própria malha');
  const g = await gravar3mf(r.malha, {}), volta = await ler3mf(new Blob(g.pedacos), JSZip);
  assert.deepEqual(volta.placas.map((x) => x.objetos.length), [1, 8]);
});
