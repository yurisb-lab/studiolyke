// Balcão, etapa 4.6c: jeitos do contorno e formatos da base.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, conferirPeca } from '../ajuda/planos.mjs';
import { caixa, area, subtrair, intersecao, inflar, unir, circulo } from '../../js/base/formas2d.js';
import { JEITOS, FORMATOS, nomeDoDetalhe, alturaDoDetalhe, iconeDoContorno, avisosDoDetalhe } from '../../js/balcao/contornos.js';
import { desenhar, gerarChaveiro, normalizar } from '../../js/balcao/chaveiro.js';

const sobra = (a, b) => area(subtrair(a, b)); // o que de a fica fora de b
const juntos = (a, b) => area(intersecao(a, b));

/** O que vale para todo chaveiro: peça fechada e inteira, o desenho dentro da base, cores sem se misturar, parede. */
function conferir(p, rotulo) {
  const s = gerarChaveiro(p, fontes), d = desenhar(p, fontes);
  conferirPeca({ ...s, base: d.base }, rotulo);
  assert.ok(sobra(inflar(d.letras, 1.15), unir(d.base, d.furo ? circulo(d.furo.x, d.furo.y, d.furo.r + 0.01) : [])) < 0.1, `${rotulo}: 1,2 mm de base em volta das letras`);
  if (d.detalhe) {
    assert.ok(sobra(d.detalhe, d.base) < 0.02, `${rotulo}: o detalhe fica na base`);
    assert.ok(juntos(d.detalhe, d.letras) < 0.02, `${rotulo}: o detalhe não entra nas letras`);
    if (d.aro) assert.ok(juntos(d.detalhe, d.aro) < 0.02, `${rotulo}: nem na borda colorida`);
    if (d.enfeite) assert.ok(juntos(d.detalhe, d.enfeite) < 0.02, `${rotulo}: nem no enfeite`);
    if (d.furo) assert.ok(juntos(d.detalhe, circulo(d.furo.x, d.furo.y, d.furo.r + 0.5)) < 0.02, `${rotulo}: nem no furo`);
    assert.ok(sobra(d.detalhe, inflar(inflar(d.detalhe, -0.19), 0.2)) < 0.02 * area(d.detalhe) + 0.05, `${rotulo}: nada mais fino que o bico`);
  }
  return { s, d };
}

test('os padrões não mudam a peça de antes', () => {
  assert.equal(normalizar({}).contorno, 'liso');
  assert.equal(normalizar({ contorno: 'nada', formato: 'nada' }).contorno, 'liso');
  assert.equal(normalizar({ formato: 'nada' }).formato, 'contorno');
  const { s } = conferir({ texto: 'Ana' }, 'liso');
  assert.deepEqual(s.malha.objetos[0].partes.map((x) => x.nome), ['Base', 'Letras']);
});

for (const j of JEITOS) {
  test(`contorno ${j.nome}: no relevo e no embutido, com tudo junto`, () => {
    for (const texto of ['Maria', 'João Pê']) for (const fonte of ['lilitaone', 'cookie', 'pressstart2p']) for (const estilo of ['relevo', 'embutido']) {
      conferir({ texto, fonte, estilo, contorno: j.id }, `${j.nome} ${texto} ${fonte} ${estilo}`);
    }
    const { s } = conferir({ texto: 'Lívia', texto2: '2026', contorno: j.id, aro: true, enfeite: 'coracao', furo: 'cordao', filDetalhe: 3 }, `${j.nome} completo`);
    const parte = s.malha.objetos[0].partes.find((x) => x.nome === (nomeDoDetalhe(j.id) || 'nenhum'));
    assert.equal(parte ? parte.extrusora : 0, j.detalhe ? 3 : 0, 'o detalhe é uma parte com a cor dela');
  });
}

for (const f of FORMATOS) {
  test(`formato ${f.nome}: cobre o nome, com qualquer furo e contorno`, () => {
    for (const furo of ['esquerda', 'direita', 'cima', 'cordao', 'nenhum']) conferir({ texto: 'Bia', formato: f.id, furo }, `${f.nome} ${furo}`);
    for (const j of JEITOS.slice(1)) conferir({ texto: 'Duda', texto2: 'mãe', fonte: 'lilitaone', formato: f.id, contorno: j.id }, `${f.nome} ${j.nome}`);
    const s = gerarChaveiro({ texto: 'Bia', formato: f.id, medida: 'largura', largura: 60 }, fontes);
    assert.ok(Math.abs(s.medidas.largura - 60) < 1.5, `${f.nome}: comprimento pedido (${s.medidas.largura.toFixed(1)})`);
  });
}

test('nome comprido no círculo avisa que ficou grande', () => {
  const s = gerarChaveiro({ texto: 'Maria Eduarda', formato: 'circulo' }, fontes);
  assert.ok(s.avisos.some((a) => /O círculo ficou grande .*No círculo ficam melhor nomes curtos/.test(a)), s.avisos.join(' | '));
});

test('altura do detalhe: em camadas de 0,2 mm, mais baixo que as letras quando dá', () => {
  assert.deepEqual([0.4, 1, 1.2, 2].map((x) => +alturaDoDetalhe(x).toFixed(2)), [0.4, 0.6, 0.6, 1]);
});

test('avisa quando o detalhe some na cor da base ou das letras', () => {
  const r = { contorno: 'sombra', filBase: 1, filLetras: 4, filDetalhe: 1 };
  assert.match(avisosDoDetalhe(r)[0], /Sombra no mesmo filamento da base/);
  assert.match(avisosDoDetalhe({ ...r, filDetalhe: 4 })[0], /mesmo filamento das letras/);
  assert.deepEqual(avisosDoDetalhe({ ...r, filDetalhe: 2 }), []);
  assert.deepEqual(avisosDoDetalhe({ ...r, contorno: 'liso' }), []);
});

test('ícones dos botões cabem na caixinha', () => {
  for (const [tipo, lista] of [['contorno', JEITOS], ['formato', FORMATOS]]) for (const { id } of lista) {
    const n = iconeDoContorno(tipo, id).d.match(/-?\d+\.\d+/g).map(Number);
    assert.ok(n.length > 10 && n.every((v, i) => Math.abs(v) <= (i % 2 ? 13 : 20)), `${tipo} ${id}`);
  }
});
