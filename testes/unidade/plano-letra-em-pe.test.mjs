// Etapa 4.8a: a inicial grossa que fica em pé, com o nome colado na frente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerar, conferirPeca, noAr, arestasRuins } from '../ajuda/planos.mjs';
import { area, inflar, intersecao, pecasSoltas, retangulo, caixa, circulo, subtrair } from '../../js/base/formas2d.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { LETRA_EM_PE, aplainarPe } from '../../js/balcao/planos/letra-em-pe.js';
import { gramasDaMalha } from '../../js/balcao/lote.js';
import { ErroPlano } from '../../js/balcao/planos/comum.js';

const comFonte = (fonte, x) => ({ ...x, ver: 'mesa', grupos: { letra: { fonte } } });

test('o alfabeto em Bevan: letra inteira, fechada, com pé firme, e o nome numa peça só', () => {
  for (const l of 'ABCDEFGHIJKLMNOPQRSTUVWXYZÉÃ') {
    const s = gerar(LETRA_EM_PE, comFonte('bevan', { letra: l }));
    conferirPeca(s, l);
    assert.ok(s.firme && !s.avisos.length, `${l}: ${s.avisos}`);
    assert.equal(pecasSoltas(s.fundo), 1, `${l}: nome numa peça`);
    assert.ok(noAr(s.nome, s.fundo) < 0.05);
    assert.ok(s.corte <= 120 * 0.06 + 0.01);
    assert.ok(s.cola > area(s.fundo) * 0.2, `${l}: tem onde colar`);
  }
});

test('o O encosta numa faixa, e não num ponto; a letra reta não perde nada', () => {
  const o = subtrair(circulo(0, 60, 60), circulo(0, 60, 30)), pe = aplainarPe(o), c = caixa(pe.forma);
  assert.ok(pe.firme && pe.corte > 0 && pe.corte < 4);
  assert.ok(caixa(intersecao(pe.forma, retangulo(-99, c.y0, 99, c.y0 + 0.1))).largura > 24);
  assert.equal(aplainarPe(retangulo(-20, 0, 20, 100)).corte, 0);
  assert.equal(aplainarPe([...retangulo(-40, 60, 40, 100), ...retangulo(-40, 0, -30, 60)]).firme, false, 'o P sem serifa tomba');
});

test('a barra embaixo firma as que balançam', () => {
  for (const l of ['P', 'F', 'J', 'Ç', 'Y']) {
    const s = gerar(LETRA_EM_PE, comFonte('fredoka', { letra: l, barra: true }));
    conferirPeca(s, l);
    assert.ok(s.firme, l);
  }
  assert.match(gerar(LETRA_EM_PE, comFonte('fredoka', { letra: 'P' })).avisos.join(), /balança/);
});

test('letra e nome em placas diferentes; o nome entra no rebaixo com a folga', () => {
  const s = gerar(LETRA_EM_PE, { texto: 'Natália' });
  assert.deepEqual(s.malha.objetos.map((o) => o.nome), ['Letra Natália', 'Nome Natália']);
  assert.equal(s.placas, 2);
  const [letra, nome] = s.pecas.map((p) => caixaDaMalha(p.malha));
  assert.ok(Math.abs(letra.max[2] - 25) < 1e-4 && Math.abs(nome.max[2] - 4) < 1e-4);
  // em pé: apoiada na mesa, com a altura da letra
  const c = caixaDaMalha(s.previa);
  assert.ok(Math.abs(c.min[2]) < 0.01 && Math.abs(c.max[2] - 120) < 2, `${c.min[2]} ${c.max[2]}`);
  assert.ok(Math.abs(c.min[1] + 28.4) < 0.01, 'o nome fica na frente');
  for (const o of s.previa.objetos) for (const p of o.partes) assert.equal(arestasRuins(s.previa, p), 0);
  const curto = gerar(LETRA_EM_PE, { contorno: false, ver: 'mesa' });
  assert.equal(pecasSoltas(curto.fundo), 1);
  assert.deepEqual(curto.malha.objetos[1].partes.map((p) => p.nome), ['Nome']);
});

test('gramas de peça grossa: a casca e o recheio, e não a peça cheia', () => {
  const s = gerar(LETRA_EM_PE, { ver: 'mesa' }), letra = s.pecas[0].malha;
  const p = s.letra.flat().length && s.letra.reduce((t, l) => t + l.reduce((q, a, i) => q + Math.hypot(a.x - l[(i + 1) % l.length].x, a.y - l[(i + 1) % l.length].y), 0), 0) / 1000;
  const A = area(s.letra), V = A * 25, casca = (2 * A + p * 25) * 0.9, conta = ((casca + (V - casca) * 0.12) * 1.24) / 1000;
  const g = gramasDaMalha(letra, { recheio: 0.12 }).total;
  assert.ok(Math.abs(g - conta) < conta * 0.06, `${g} × ${conta}`);
  assert.ok(g < gramasDaMalha(letra).total * 0.5);
  assert.equal(LETRA_EM_PE.ajustes.sparse_infill_density, '12%');
});

test('erros e avisos claros', () => {
  assert.throws(() => gerar(LETRA_EM_PE, { texto: '' }), ErroPlano);
  assert.throws(() => gerar(LETRA_EM_PE, { altura: 240, letra: 'W' }), /passou da mesa/);
  assert.match(gerar(LETRA_EM_PE, { altura: 200, grossura: 12, ver: 'mesa' }).avisos.join(), /tombar para a frente/);
});
