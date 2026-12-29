// Etapa 4.7c: flor, coração, nuvem, estrela… com a inicial, em camadas ou na bandeja.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerar, conferirPeca, noAr } from '../ajuda/planos.mjs';
import { area, inflar, pecasSoltas, caixa, circulo, intersecao, subtrair } from '../../js/base/formas2d.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { FLOR } from '../../js/balcao/planos/flor.js';
import { FORMAS_DE_BASE, formaDeBase, nuvem } from '../../js/balcao/planos/formas-de-base.js';
import { montarMesa } from '../../js/base/lote.js';
import { ErroPlano } from '../../js/balcao/planos/comum.js';

const FORMAS = Object.keys(FORMAS_DE_BASE);

test('as formas: uma peça só, centrada, no tamanho pedido', () => {
  for (const id of FORMAS) for (const T of [25, 44, 150]) {
    const f = formaDeBase(id, T), c = caixa(f);
    assert.equal(pecasSoltas(f), 1, id);
    assert.equal(f.length, 1, `${id}: sem furo por dentro`);
    assert.ok(Math.max(c.largura, c.altura) > T * 0.94 && Math.max(c.largura, c.altura) < T * 1.13, `${id} ${T}: ${c.largura.toFixed(1)} × ${c.altura.toFixed(1)}`);
    assert.ok(Math.abs(c.x0 + c.x1) < T * 0.02, `${id}: no meio`);
  }
  const larga = caixa(nuvem(150, 45));
  assert.ok(Math.abs(larga.largura - 150) < 6 && Math.abs(larga.altura - 45) < 4, 'nuvem comprida');
});

test('três camadas: cada uma apoiada na de baixo, em todas as formas', () => {
  for (const forma of FORMAS) for (const texto of ['Marina', 'Ícaro', 'Will', 'Júlia']) for (const macia of [true, false]) {
    const s = gerar(FLOR, { forma, texto, macia }), o = `${texto} em ${forma}`;
    conferirPeca(s, o);
    assert.equal(s.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`).join('|'), 'Contorno:4|Flor:2|Letra:4');
    assert.ok(noAr(s.letra, s.flor) < 0.03 && noAr(s.flor, s.base) < 0.03, `${o}: nada no ar`);
    assert.ok(noAr(inflar(s.letra, 0.6), s.flor) < 0.5, `${o}: a letra tem margem`);
    assert.ok(s.alturaLetra > 9, `${o}: letra com ${s.alturaLetra}`);
    assert.ok(area(intersecao(circulo(s.furo.x, s.furo.y, s.furo.r - 0.05), s.base)) < 0.01, `${o}: furo livre`);
    assert.ok(Math.abs(caixaDaMalha(s.malha).max[2] - 5.6) < 1e-4);
  }
});

test('bandeja: duas peças que encaixam, cada uma na placa das cores dela', () => {
  for (const forma of FORMAS) {
    const s = gerar(FLOR, { jeito: 'bandeja', forma });
    conferirPeca(s, forma);
    assert.deepEqual(s.malha.objetos.map((o) => o.nome), ['Bandeja Marina', 'Flor Marina']);
    assert.equal(s.placas, 2);
    // a flor entra na beirada com a folga da cola, e não sobra um vão grande
    assert.ok(area(subtrair(inflar(s.flor, 0.2), s.dentro)) < 0.05, `${forma}: a flor entra`);
    assert.ok(area(subtrair(s.dentro, inflar(s.flor, 0.6))) < area(s.dentro) * 0.02, `${forma}: sem vão`);
    assert.ok(s.previa && caixaDaMalha(s.previa).max[2] <= 6 + 1e-4, 'montada: nada passa da beirada');
    assert.equal(gerar(FLOR, { jeito: 'bandeja', forma, ver: 'mesa' }).previa, undefined);
  }
});

test('placas por combinação de cores: peças iguais nas cores ficam juntas', () => {
  const um = (muda) => gerar(FLOR, { jeito: 'bandeja', ...muda }).pecas;
  const iguais = montarMesa([...um({}), ...um({ texto: 'Bia' }), ...um({ texto: 'Caio' })], { porCor: true });
  assert.deepEqual([iguais.placas, iguais.combinacoes], [2, 2]);
  assert.deepEqual(iguais.malha.placas.map((p) => p.objetos), [[0, 2, 4], [1, 3, 5]]);
  const outras = montarMesa([...um({}), ...um({ texto: 'Bia', filFlor: 3 })], { porCor: true });
  assert.equal(outras.combinacoes, 3); // a mesma bandeja, duas flores
  assert.equal(um({ filFlor: 3 })[1].malha.objetos[0].partes.map((p) => p.extrusora).join('|'), '3|4');
  assert.equal(montarMesa(um({})).placas, 1, 'sem pedir, como sempre foi');
});

test('erros claros', () => {
  assert.throws(() => gerar(FLOR, { texto: '' }), ErroPlano);
  assert.throws(() => gerar(FLOR, { tamanho: 25, borda: 8, forma: 'estrela' }), ErroPlano);
  assert.match(gerar(FLOR, { filLetra: 2 }).avisos.join(), /mesmo filamento/);
});
