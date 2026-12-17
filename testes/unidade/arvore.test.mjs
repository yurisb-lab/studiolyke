// Balcão, árvore de palavras (bloco 4.5): a árvore cresce numa peça só, com a largura
// pedida, o chão reto, galhos de pelo menos o traço mínimo, e a mesma variação sai igual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { caixa, pecasSoltas, partesFinas, area, intersecao, retangulo } from '../../js/base/formas2d.js';
import { desenharArvore, normalizarArvore, sorteio, caminhoSvg } from '../../js/balcao/arvore.js';
import { ARVORE_PADRAO } from '../../js/balcao/padroes.js';

registrarBiblioteca('clipper', clipper);
registrarBiblioteca('earcut', earcut);

test('receita: padrão e limites', () => {
  const r = normalizarArvore({});
  assert.deepEqual(r, { ...ARVORE_PADRAO });
  const fora = normalizarArvore({ largura: 900, tracoMinimo: 0.1, densidade: 'xxx', semente: -4 });
  assert.equal(fora.largura, 240);
  assert.equal(fora.tracoMinimo, 0.8);
  assert.equal(fora.densidade, 'media');
  assert.equal(fora.semente, 1);
  assert.equal(normalizarArvore({ semente: '7', largura: '' }).semente, 7);
});

test('sorteio com semente: igual com a mesma, diferente com outra', () => {
  const a = sorteio(5), b = sorteio(5), c = sorteio(6);
  const sa = [a(), a(), a()], sb = [b(), b(), b()], sc = [c(), c(), c()];
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  assert.ok(sa.every((x) => x >= 0 && x < 1));
});

test('a mesma variação sai igual; outra variação sai diferente', () => {
  const a = desenharArvore({ semente: 3 });
  const b = desenharArvore({ semente: 3 });
  const c = desenharArvore({ semente: 4 });
  assert.equal(caminhoSvg(a.forma), caminhoSvg(b.forma));
  assert.notEqual(caminhoSvg(a.forma), caminhoSvg(c.forma));
});

for (const densidade of ['leve', 'media', 'cheia']) {
  test(`folhagem ${densidade}: peça única, largura certa, chão reto e galhos grossos o bastante (6 variações)`, () => {
    for (let semente = 1; semente <= 6; semente++) {
      const t0 = performance.now();
      const r = desenharArvore({ densidade, semente, largura: 200 });
      const ms = performance.now() - t0;
      const c = caixa(r.forma);
      assert.equal(pecasSoltas(r.forma), 1, `semente ${semente}: ${pecasSoltas(r.forma)} pedaços`);
      assert.equal(r.info.pecas, 1);
      assert.ok(Math.abs(c.largura - 200) < 0.05, `semente ${semente}: largura ${c.largura}`);
      assert.ok(c.altura > 170 && c.altura < 250, `semente ${semente}: altura ${c.altura}`);
      assert.ok(Math.abs(c.y0) < 0.01, `o pé fica em y = 0 (${c.y0})`);
      // o chão: uma faixa reta, larga o bastante para ficar de pé
      const chao = caixa(intersecao(r.forma, retangulo(-300, -1, 300, 0.3)));
      assert.ok(chao && chao.largura > 200 * 0.08, `chão de ${chao && chao.largura} mm`);
      // nada mais fino que o traço mínimo (pontas de folha curtas não contam)
      const finas = partesFinas(r.forma, r.receita.tracoMinimo);
      assert.ok(area(finas) < 2, `semente ${semente}: ${area(finas).toFixed(2)} mm² finos demais`);
      assert.ok(r.info.galhoMaisFino >= r.receita.tracoMinimo * 1.3, `galho mais fino ${r.info.galhoMaisFino}`);
      assert.deepEqual(r.avisos, []);
      assert.ok(ms < 4000, `levou ${Math.round(ms)} ms`);
    }
  });
}

test('folhagem: cheia tem mais folhas e galhos que a leve', () => {
  let leve = 0, cheia = 0;
  for (let semente = 1; semente <= 4; semente++) {
    leve += desenharArvore({ densidade: 'leve', semente }).info.folhas;
    cheia += desenharArvore({ densidade: 'cheia', semente }).info.folhas;
  }
  assert.ok(cheia > leve * 1.5, `cheia ${cheia}, leve ${leve}`);
});

test('larguras pequena e grande; traço mínimo maior engrossa os galhos', () => {
  for (const largura of [80, 240]) {
    const r = desenharArvore({ largura, semente: 2 });
    const c = caixa(r.forma);
    assert.equal(pecasSoltas(r.forma), 1);
    assert.ok(Math.abs(c.largura - largura) < 0.05);
    assert.ok(c.altura <= 250, `altura ${c.altura} cabe na mesa`);
  }
  const fino = desenharArvore({ semente: 2, tracoMinimo: 1.2 });
  const grosso = desenharArvore({ semente: 2, tracoMinimo: 2.5 });
  assert.ok(grosso.info.galhoMaisFino >= 2.5 * 1.3 && grosso.info.galhoMaisFino > fino.info.galhoMaisFino);
  assert.ok(area(partesFinas(grosso.forma, 2.5)) < 4);
});
