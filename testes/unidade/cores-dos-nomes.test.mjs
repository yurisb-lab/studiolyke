// Etapa 4.7d: as cores de cada nome na lista.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limparCores, proximaCor, variarCores, avisoDeIguais } from '../../js/balcao/cores-dos-nomes.js';
import { slotsDasCores, distanciaDasCores } from '../../js/balcao/cores-livres.js';
import { normalizar } from '../../js/balcao/chaveiro.js';
import { normalizarReceita } from '../../js/balcao/planos/comum.js';
import { INICIAL } from '../../js/balcao/planos/inicial.js';
import { SLOTS } from '../../js/balcao/padroes.js';

const PARTES = [{ k: 'filBase' }, { k: 'filFlor', sobre: 'filBase' }, { k: 'filLetra', sobre: 'filFlor' }];

test('só entram filamentos de 1 a 4', () => {
  assert.deepEqual(limparCores({ ana: { filBase: 2, filLetras: 9, outra: 1 }, bia: {}, caio: 'x' }), { ana: { filBase: 2 } });
  assert.deepEqual(limparCores(null), {});
  assert.deepEqual(normalizar({ coresNomes: { ana: { filBase: 3 } } }).coresNomes, { ana: { filBase: 3 } });
  assert.equal(normalizar({}).placasPorCor, true);
  const r = normalizarReceita(INICIAL, { coresNomes: { ana: { filLetra: 3 } }, placasPorCor: false });
  assert.deepEqual([r.coresNomes, r.placasPorCor], [{ ana: { filLetra: 3 } }, false]);
});

test('o toque dá a volta: geral, 1, 2, 3, 4, geral', () => {
  let c = {};
  const vistas = [];
  for (let i = 0; i < 5; i++) { c = proximaCor(c, 'ana', 'filBase'); vistas.push((c.ana || {}).filBase || 0); }
  assert.deepEqual(vistas, [1, 2, 3, 4, 0]);
  assert.deepEqual(c, {});
});

test('variar: no máximo quatro combinações, sempre com contraste', () => {
  const nomes = Array.from({ length: 30 }, (_, i) => `n${i}`);
  for (const cores of [null, ['#F2789F', '#1E63D0', '#FBD03B', '#FFFFFF']]) for (let vez = 0; vez < 6; vez++) {
    const slots = cores ? slotsDasCores(cores) : SLOTS, v = variarCores(nomes, PARTES, slots, vez);
    assert.ok(new Set(Object.values(v).map((x) => JSON.stringify(x))).size <= 4);
    for (const x of Object.values(v)) {
      assert.ok(x.filFlor !== x.filBase && x.filLetra !== x.filFlor);
      assert.ok(distanciaDasCores(slots[x.filLetra - 1].cor, slots[x.filFlor - 1].cor) > 150, JSON.stringify(x));
    }
    assert.equal(avisoDeIguais(nomes.map((nome) => ({ nome, receita: v[nome] })), PARTES), null);
  }
  assert.notDeepEqual(variarCores(nomes, PARTES, SLOTS, 0), variarCores(nomes, PARTES, SLOTS, 1));
});

test('avisa quando uma parte some em cima da outra', () => {
  const r = (nome, filBase, filFlor, filLetra) => ({ nome, receita: { filBase, filFlor, filLetra } });
  assert.equal(avisoDeIguais([r('Ana', 4, 2, 4)], PARTES), null, 'contorno e letra iguais, com a flor no meio: aparece');
  assert.match(avisoDeIguais([r('Ana', 4, 2, 4), r('Bia', 1, 1, 4), r('Caio', 1, 2, 2)], PARTES), /^Bia, Caio: /);
});
