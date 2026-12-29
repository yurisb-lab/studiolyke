// Personalização, bloco 4.11d: a letra grande muda junto com o nome, e a peça é desenhada de novo.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, arestasRuins } from '../ajuda/planos.mjs';
import { letraGrande, ligarManifold, JSZip } from '../ajuda/arquivos.mjs';
import { filamentosDaMalha } from '../../js/base/filamentos-ams.js';
import { area, pecasSoltas, poligonos } from '../../js/base/formas2d.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { volumeDe } from '../../js/base/extrudar.js';
import { preparar, personalizar } from '../../js/personalizacao/modos.js';
import { inicialDe } from '../../js/personalizacao/letra-grande.js';
import { pontes } from '../../js/base/pontes.js';
import { escrever } from '../../js/personalizacao/fonte-parecida.js';

let cima, vazado;
before(async () => { await ligarManifold(); const a = letraGrande(false), b = letraGrande(true); cima = preparar(a.m, a); vazado = preparar(b.m, { ...b, fonte: 'fredoka' }); });
const inteira = (m) => { for (const o of m.objetos) for (const q of o.partes) assert.equal(arestasRuins(m, q), 0, q.nome); };

/** Quantos pedaços soltos (que não dividem ponto) tem a parte. */
function pedacos(m, q) {
  const pai = new Map(), chave = (v) => [0, 1, 2].map((k) => Math.round(m.posicoes[v * 3 + k] * 1000)).join(), raiz = (a) => { while (pai.get(a) !== a) a = pai.get(a); return a; };
  for (let i = q.primeiroTriangulo * 3; i < (q.primeiroTriangulo + q.numTriangulos) * 3; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const v = chave(m.indices[i + k]); if (!pai.has(v)) pai.set(v, v); return v; });
    pai.set(raiz(a), raiz(b)); pai.set(raiz(b), raiz(c));
  }
  return [...pai.keys()].filter((k) => pai.get(k) === k).length;
}

test('a inicial sai do nome, sem acento', () => {
  assert.deepEqual(['ana', 'Érica', ' "Íris"', '3 anos', '!!'].map(inicialDe), ['A', 'E', 'I', '3', '']);
});

test('nome por cima: três camadas nas cores do arquivo, e a de baixo é uma peça só', () => {
  for (const texto of ['Martin', 'João', 'Érica', 'Ty', 'Lívia', 'Yuri']) {
    const r = personalizar(cima, { texto }, fontes), [o] = r.malha.objetos;
    assert.deepEqual(o.partes.map((q) => [q.nome, q.extrusora]), [['Letra grande', 1], ['Contorno', 3], ['Nome', 2]]);
    inteira(r.malha);
    assert.equal(pedacos(r.malha, o.partes[0]), 1, `${texto}: nada solto na placa`);
    assert.equal(r.escala, 1);
    assert.equal(r.medidas.espessura, 4.6);
  }
});

test('nome comprido encolhe para caber, com aviso; vazio e símbolo explicam', () => {
  const r = personalizar(cima, { texto: 'Maria Eduarda' }, fontes);
  assert.ok(r.escala < 0.9 && r.medidas.largura < 62 * 1.35 + 8);
  assert.match(r.avisos.join(), /para caber/);
  assert.throws(() => personalizar(cima, { texto: ' ' }, fontes), /Escreva o nome/);
  assert.throws(() => personalizar(cima, { texto: '!!' }, fontes), /começar com uma letra/);
});

test('as cores do AMS: letra, nome e um contorno diferente do nome', async () => {
  const r = personalizar(cima, { texto: 'Bia', ams: { filamentos: filamentosDaMalha(), corBase: 2, corLetras: 4 } }, fontes), e = r.malha.objetos[0].partes.map((q) => q.extrusora);
  assert.equal(e[0], 2); assert.equal(e[2], 4); assert.notEqual(e[1], 4);
  const volta = await ler3mf(new Blob((await gravar3mf(r.malha, {})).pedacos), JSZip);
  assert.deepEqual(volta.objetos[0].partes.map((q) => q.extrusora), e);
});

test('nome vazado: atravessa a letra, cabe com margem e nenhum miolo cai', () => {
  for (const texto of ['Melissa', 'João', 'Ana', 'Otávio', 'Igor', 'Wesley', 'Pedro', 'Bia']) {
    const r = personalizar(vazado, { texto }, fontes), [o] = r.malha.objetos;
    assert.equal(o.partes.length, 1);
    inteira(r.malha);
    assert.equal(pedacos(r.malha, o.partes[0]), 1, `${texto}: uma peça só`);
    const letra = escrever(fontes.get('titanone'), inicialDe(texto), { altura: 48 }), v = volumeDe(r.malha.posicoes, r.malha.indices, 0, r.malha.indices.length / 3) / 2.4;
    assert.ok(Math.abs(area(letra) - v - area(r.forma) - Math.PI * 2.4 ** 2) < 1, `${texto}: o nome inteiro e o furo saíram da letra`);
  }
});

test('nome que não cabe na letra pede um mais curto', () => assert.throws(() => personalizar(vazado, { texto: 'Isabella Cristina Vasconcelos de Albuquerque' }, fontes), /não cabe na letra I/));

test('as pontes seguram os miolos', () => {
  const f = escrever(fontes.get('fredoka'), 'Boa', { altura: 6 });
  assert.ok(poligonos(f).some((p) => p.furos.length));
  assert.ok(poligonos(pontes(f)).every((p) => !p.furos.length));
  assert.ok(pecasSoltas(pontes(f)) > 0);
});
