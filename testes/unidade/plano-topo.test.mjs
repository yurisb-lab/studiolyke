// Balcão, bloco A4: topo de bolo (peça única, palitos, tamanho).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerar, conferirPeca, noAr, grupo } from '../ajuda/planos.mjs';
import { caixa, retangulo, intersecao, area, inflar } from '../../js/base/formas2d.js';
import { TOPO } from '../../js/balcao/planos/topo.js';

test('uma peça só, com os palitos presos e nada no ar', () => {
  for (const [rotulo, muda] of [
    ['padrão', {}], ['sem idade', { idade: '' }], ['só o nome', { idade: '', enfeite: 'nenhum' }], ['20 cm, 3 palitos', { texto: 'João Guilherme', idade: '10', tamanho: '200', palitos: '3', enfeite: 'estrela' }],
    ['um palito', { palitos: '1', enfeite: 'coroa' }], ['acentos', { texto: 'Íris Conceição', idade: '1 aninho' }], ['curto', { texto: 'Zé', idade: '', tamanho: 'outro', largura: 80 }],
    ['espaçado', grupo('letras', { fonte: 'titanone', letras: 60, palavras: 150 })], ['apertado', grupo('letras', { letras: -20, palavras: -20 })],
    ['letras em i', { texto: 'ili', idade: '100', enfeite: 'lua', tamanho: 'outro', largura: 90 }],
    ['fontes misturadas', grupo('letras', { porPalavra: true, itens: { 'texto:1': { fonte: 'grandhotel' }, 'idade:0': { fonte: 'anton' } } })],
  ]) {
    const s = gerar(TOPO, muda);
    conferirPeca(s, rotulo);
    assert.ok(noAr(s.letras, s.base) < 0.01, `${rotulo}: letras apoiadas`);
    assert.equal(s.palitos.length, Number(muda.palitos || 2));
    // cada palito desce até embaixo, na largura pedida
    const c = caixa(s.base);
    for (const x of s.palitos) {
      const corte = intersecao(s.base, retangulo(x - 6, c.y0 + 10, x + 6, c.y0 + 11));
      assert.ok(Math.abs(area(corte) - 5) < 0.05, `${rotulo}: palito de 5 mm em x = ${x.toFixed(0)}`);
    }
    // e aguenta: tirando 1,2 mm de cada lado, continua preso ao contorno
    assert.ok(caixa(inflar(s.base, -1.2)).y0 < c.y0 + 3, `${rotulo}: palito grosso`);
  }
});

test('largura escolhida e reduz sozinho quando passaria da mesa', () => {
  assert.ok(Math.abs(gerar(TOPO).medidas.largura - 150) < 2);
  assert.ok(Math.abs(gerar(TOPO, { tamanho: '200' }).medidas.largura - 200) < 2);
  const alto = gerar(TOPO, { texto: 'Zé', tamanho: '200', comprimentoPalito: 120 });
  assert.ok(alto.avisos.some((a) => /passaria da mesa/.test(a)));
  assert.ok(alto.medidas.altura <= 246.5 && alto.medidas.altura > 235);
  assert.throws(() => gerar(TOPO, { texto: '' }), /Digite o nome/);
});
