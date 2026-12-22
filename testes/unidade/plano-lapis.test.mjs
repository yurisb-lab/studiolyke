// Balcão, bloco A2: nome no lápis e teste de furo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerar, conferirPeca, noAr, grupo } from '../ajuda/planos.mjs';
import { circulo, area, intersecao, subtrair, mover } from '../../js/base/formas2d.js';
import { LAPIS } from '../../js/balcao/planos/lapis.js';

/** O furo está aberto na medida e tem parede de 1,2 mm em toda a volta. */
function conferirFuro(base, x, y, r, rotulo) {
  assert.ok(area(intersecao(base, circulo(x, y, r - 0.01))) < 0.05, `${rotulo}: furo aberto`);
  const volta = subtrair(circulo(x, y, r + 1.2), circulo(x, y, r + 0.02));
  assert.ok(area(subtrair(volta, base)) < 0.05, `${rotulo}: parede de 1,2 mm em volta do furo`);
}

test('nome no lápis: peça inteira, furo certo, letras fora do furo', () => {
  for (const [rotulo, muda] of [
    ['padrão', {}], ['acento e espaço', { texto: 'Zé Luís' }], ['uma letra', { texto: 'I' }], ['comprido', { texto: 'Maria Aparecida Conceição' }],
    ['começa redondo', { texto: 'Otávio', ...grupo('letras', { fonte: 'pacifico' }) }], ['Júlia', { texto: 'júlia', ...grupo('letras', { fonte: 'grandhotel' }) }],
    ['espaçado ao máximo', { texto: 'Ana Bia', ...grupo('letras', { letras: 60, palavras: 150 }) }], ['apertado', { texto: 'Ana Bia', ...grupo('letras', { letras: -20, palavras: -20 }) }],
    ['com enfeite', { enfeite: 'flor' }], ['letra pequena', { altura: 6, borda: 1.2 }], ['lápis grosso', { furo: 14, altura: 8 }],
    ['fontes misturadas', { texto: 'Ana Luz', ...grupo('letras', { porPalavra: true, itens: { 'texto:1': { fonte: 'lobster', letras: 3 } } }) }],
  ]) {
    const s = gerar(LAPIS, muda);
    conferirPeca(s, rotulo);
    conferirFuro(s.base, s.furo.x, s.furo.y, s.furo.r, rotulo);
    assert.ok(noAr(s.letras, s.base) < 0.01, `${rotulo}: nada no ar`);
  }
  assert.ok(Math.abs(gerar(LAPIS).furo.r * 2 - 7.4) < 1e-9);
});

test('teste de furo: três medidas em volta da escolhida', () => {
  const s = gerar(LAPIS, { fazer: 'teste', furo: 7.4 });
  assert.deepEqual(s.medidasDosFuros, [7.2, 7.4, 7.6]);
  conferirPeca(s, 'teste');
  const passo = 7.4 + 2 * 2.4 + 5, meio = (7.4 + 2 * 2.4) / 2;
  s.medidasDosFuros.forEach((d, i) => conferirFuro(s.base, (i - 1) * passo, meio, d / 2, `furo ${d}`));
  conferirPeca(gerar(LAPIS, { fazer: 'teste', furo: 14, anel: 1.6 }), 'teste grande');
  assert.ok(area(mover(s.letras, 0, 0)) > 5, 'medidas escritas');
});
