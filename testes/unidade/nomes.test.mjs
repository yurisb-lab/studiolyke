// Medidas com nome (C8a): contas com nomes, dependências e o que cada forma guarda.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcular, chaveDoNome } from '../../js/base/contas.js';
import { valoresDosNomes, porQueNaoNome, usaNome, temNome, aplicarContas, contasQueValem } from '../../js/base/nomes.js';

const nomes = [{ nome: 'Largura', valor: 80 }, { nome: 'parede', valor: 2 }, { nome: 'vão', valor: 'largura - 2*parede' }, { nome: 'largura de cima', valor: 'vão x 0,5' }];

test('contas com nome: acento, espaço, vezes com x e o nome mais comprido', () => {
  const { valores, erros } = valoresDosNomes(nomes);
  assert.equal(erros.size, 0);
  assert.equal(valores.get('vao'), 76);
  assert.equal(calcular('largura de cima', valores), 38);
  assert.equal(calcular('Largura x 2', valores), 160);
  assert.equal(calcular('2xlargura', valores), 160);
  assert.equal(calcular('2 x 3'), 6);
  assert.equal(calcular('80 mm'), 80);
  assert.ok(Number.isNaN(calcular('altura', valores)));
  assert.ok(Number.isNaN(calcular('largura')));
  assert.equal(chaveDoNome('Largura da Caixa'), 'larguradacaixa');
});

test('a ordem dos nomes não importa, e volta em círculo dá erro', () => {
  assert.equal(valoresDosNomes([...nomes].reverse()).valores.get('larguradecima'), 38);
  const r = valoresDosNomes([{ nome: 'a', valor: 'b+1' }, { nome: 'b', valor: 'a+1' }, { nome: 'c', valor: 5 }]);
  assert.equal(r.erros.size, 2);
  assert.equal(r.valores.get('c'), 5);
  assert.equal(usaNome('largura de cima + 1', 'largura', nomes), false);
  assert.equal(usaNome('largura + 1', 'largura', nomes), true);
  assert.ok(temNome('largura+1', valoresDosNomes(nomes).valores) && !temNome('80x2', valoresDosNomes(nomes).valores));
  assert.match(porQueNaoNome('x'), /outra coisa/);
  assert.match(porQueNaoNome('LARGURA', ['largura']), /Já existe/);
  assert.equal(porQueNaoNome('altura', ['largura']), '');
});

test('a forma acompanha a conta, e a conta cai quando a medida muda à mão', () => {
  const { valores } = valoresDosNomes(nomes), base = { largura: 30, fundo: 30, altura: 20 };
  const { medidas } = aplicarContas('caixa', base, { largura: 'largura', fundo: 'vao' }, valores);
  assert.deepEqual([medidas.largura, medidas.fundo, medidas.altura], [80, 76, 20]);
  assert.deepEqual(contasQueValem('caixa', { ...medidas, fundo: 50 }, { largura: 'largura', fundo: 'vao' }, valores), { largura: 'largura' });
  assert.deepEqual(aplicarContas('caixa', base, { largura: 'largura*10' }, valores).limitadas, ['Largura']);
  const t = aplicarContas('tampa', { jeito: 'dentro', caixa: { forma: 'caixa', medidas: { ...base, parede: 2 } } }, { 'caixa.largura': 'largura' }, valores).medidas;
  assert.equal(t.caixa.medidas.largura, 80);
});
