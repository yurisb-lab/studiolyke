// Balcão, árvore de palavras (bloco 4.5): a árvore cresce numa peça só, com a largura
// pedida, o chão reto, galhos de pelo menos o traço mínimo, e a mesma variação sai igual;
// as palavras (4.5b) sentam todas em galhos, sem soltar pedaço.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import earcut from 'earcut';
import opentype from 'opentype.js';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { caixa, pecasSoltas, partesFinas, area, intersecao, retangulo } from '../../js/base/formas2d.js';
import { fichaDaFonte } from '../../js/base/fontes.js';
import { desenharArvore, normalizarArvore, listaDePalavras, sorteio, caminhoSvg } from '../../js/balcao/arvore.js';
import { ARVORE_PADRAO, EXEMPLOS_ARVORE, MAX_PALAVRAS } from '../../js/balcao/padroes.js';

registrarBiblioteca('clipper', clipper);
registrarBiblioteca('earcut', earcut);
registrarBiblioteca('opentype', opentype);

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const cache = new Map();
function fonte(id = 'lilitaone') {
  if (!cache.has(id)) {
    const b = readFileSync(join(RAIZ, 'assets', 'fontes', fichaDaFonte(id).arquivo));
    cache.set(id, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  return cache.get(id);
}
/** Árvore sem palavras (a 4.5a) ou com elas (a fonte da receita). */
const arvore = (p) => desenharArvore(p, p.palavras === '' ? null : fonte(normalizarArvore(p).fonte));
const semPalavras = (p = {}) => arvore({ ...p, palavras: '' });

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
  const a = arvore({ semente: 3 });
  const b = arvore({ semente: 3 });
  const c = arvore({ semente: 4 });
  assert.equal(caminhoSvg(a.forma), caminhoSvg(b.forma));
  assert.notEqual(caminhoSvg(a.forma), caminhoSvg(c.forma));
});

for (const densidade of ['leve', 'media', 'cheia']) {
  test(`folhagem ${densidade}: peça única, largura certa, chão reto e galhos grossos o bastante (6 variações)`, () => {
    for (let semente = 1; semente <= 6; semente++) {
      const t0 = performance.now();
      const r = semPalavras({ densidade, semente, largura: 200 });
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
    leve += semPalavras({ densidade: 'leve', semente }).info.folhas;
    cheia += semPalavras({ densidade: 'cheia', semente }).info.folhas;
  }
  assert.ok(cheia > leve * 1.3, `cheia ${cheia}, leve ${leve}`);
});

test('larguras pequena e grande; traço mínimo maior engrossa os galhos', () => {
  for (const largura of [80, 240]) {
    const r = semPalavras({ largura, semente: 2 });
    const c = caixa(r.forma);
    assert.equal(pecasSoltas(r.forma), 1);
    assert.ok(Math.abs(c.largura - largura) < 0.05);
    assert.ok(c.altura <= 250, `altura ${c.altura} cabe na mesa`);
  }
  const fino = semPalavras({ semente: 2, tracoMinimo: 1.2 });
  const grosso = semPalavras({ semente: 2, tracoMinimo: 2.5 });
  assert.ok(grosso.info.galhoMaisFino >= 2.5 * 1.3 && grosso.info.galhoMaisFino > fino.info.galhoMaisFino);
  assert.ok(area(partesFinas(grosso.forma, 2.5)) < 4);
});

// ---------------------------------------------------------------------------
// palavras (4.5b)

test('lista de palavras: uma por linha, sem linha vazia, com limite', () => {
  assert.deepEqual(listaDePalavras(normalizarArvore({ palavras: ' Ana \n\n  João\n' })), ['Ana', 'João']);
  const muitas = Array.from({ length: 30 }, (_, i) => `P${i}`).join('\n');
  assert.equal(listaDePalavras(normalizarArvore({ palavras: muitas })).length, MAX_PALAVRAS);
  assert.deepEqual(listaDePalavras(normalizarArvore({ palavras: '' })), []);
});

function conferirComPalavras(r, rotulo) {
  assert.equal(pecasSoltas(r.forma), 1, `${rotulo}: ${pecasSoltas(r.forma)} pedaços`);
  assert.deepEqual(r.info.naoCouberam, [], `${rotulo}: não couberam ${r.info.naoCouberam}`);
  assert.equal(r.info.palavras, listaDePalavras(r.receita).length);
  assert.deepEqual(r.avisos, [], `${rotulo}: ${r.avisos}`);
  assert.ok(Math.abs(caixa(r.forma).largura - r.receita.largura) < 0.05);
  assert.ok(caixa(r.forma).altura <= 250);
  for (const w of r.palavras) {
    assert.ok(Math.abs(w.angulo) <= r.receita.inclinacao + 0.01, `${rotulo}: "${w.texto}" inclinada ${w.angulo}°`);
    assert.ok(w.altura >= 5, `${rotulo}: "${w.texto}" com ${w.altura} mm`);
  }
}

for (const densidade of ['leve', 'media', 'cheia']) {
  test(`palavras (${densidade}): todas sentam num galho, peça única (4 variações)`, () => {
    for (let semente = 1; semente <= 4; semente++) {
      const t0 = performance.now();
      const r = arvore({ densidade, semente });
      const ms = performance.now() - t0;
      conferirComPalavras(r, `semente ${semente}`);
      assert.ok(ms < 5000, `levou ${Math.round(ms)} ms`);
    }
  });
}

test('palavras: família com nomes, outra fonte, largura pequena e sem inclinação', () => {
  conferirComPalavras(arvore({ modo: 'familia', palavras: EXEMPLOS_ARVORE.familia, semente: 2 }), 'família');
  // fonte de traço fino: avisa; com "engrossar", sai sem aviso
  const fina = arvore({ fonte: 'bebasneue', semente: 3 });
  assert.ok(fina.avisos.some((a) => /Engrossar/.test(a)), fina.avisos.join(' | '));
  conferirComPalavras(arvore({ fonte: 'bebasneue', semente: 3, engrossar: true }), 'bebas engrossada');
  conferirComPalavras(arvore({ largura: 140, palavras: 'Ana\nJoão\nBia', semente: 5 }), 'largura 140');
  const reta = arvore({ inclinacao: 0, semente: 4 });
  conferirComPalavras(reta, 'reta');
  assert.ok(reta.palavras.every((w) => Math.abs(w.angulo) < 0.01));
});

test('palavras: a mesma receita sai igual; nome com acento e cedilha', () => {
  const p = { semente: 6, palavras: 'Conceição\nGonçalves\nÍris' };
  assert.equal(caminhoSvg(arvore(p).forma), caminhoSvg(arvore(p).forma));
  conferirComPalavras(arvore(p), 'acentos');
});

test('palavras: grandes demais ou muitas avisam o que não coube', () => {
  const r = arvore({ largura: 90, tamanhoPalavras: 170, semente: 1, palavras: 'Felicidade\nPerseverança\nMisericórdia\nGenerosidade\nAgradecimento\nCompaixão\nHumildade\nSabedoria' });
  assert.equal(pecasSoltas(r.forma), 1);
  assert.ok(r.info.naoCouberam.length > 0);
  assert.ok(r.avisos.some((a) => /coube/.test(a)), r.avisos.join(' | '));
});
