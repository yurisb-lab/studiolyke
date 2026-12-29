// Balcão, bloco A2: nome no lápis e teste de furo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerar, conferirPeca, noAr, grupo, trocando, fatiaDa } from '../ajuda/planos.mjs';
import { ligarManifold } from '../ajuda/arquivos.mjs';
import { circulo, area, intersecao, subtrair, mover, caixa, retangulo } from '../../js/base/formas2d.js';
import { LAPIS, espessura } from '../../js/balcao/planos/lapis.js';

await ligarManifold();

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

for (const jeito of ['baixo', 'atravessa']) test(`furo deitado, ${jeito}: aberto na medida, com parede em volta, e a peça inteira`, async () => {
  for (const [rotulo, muda] of [
    ['padrão', {}], ['acento e espaço', { texto: 'Zé Luís' }], ['uma letra', { texto: 'I' }], ['Jorge', { texto: 'Jorge', contorno: 'costura' }],
    ['lápis grosso', { furo: 12, texto: 'Ana' }], ['parede mínima', { parede: 1.2, texto: 'Bia', borda: 1.2 }], ['enfeite', { texto: 'Ana', enfeite: 'flor' }],
  ]) {
    const r = trocando(LAPIS, 'jeito', jeito, muda), s = await gerar(LAPIS, r), alto = espessura(r), f = s.furoDeitado, nome = `${jeito}, ${rotulo}`;
    conferirPeca(s, nome);
    assert.ok(Math.abs(alto - (r.furo + 2 * r.parede)) < 1e-9 && Math.abs(s.medidas.espessura - alto - r.relevo) < 1e-3, `${nome}: a base tem o furo mais as paredes`);
    // no meio da altura, o vão está aberto na medida; perto da mesa e do topo, a base é cheia
    const v = caixa(s.vao), meio = fatiaDa(s.malha, alto / 2 + 0.01), dentro = (m) => retangulo(v.x0 + m, v.y0 + m, v.x1 - m, v.y1 - m);
    assert.ok(area(intersecao(meio, dentro(0.1))) < 0.1, `${nome}: vão aberto`);
    assert.ok(Math.abs(f.eixo === 'y' ? v.x1 - v.x0 - r.furo : v.y1 - v.y0 - r.furo) < 0.01, `${nome}: diâmetro`);
    for (const z of [r.parede / 2, alto - r.parede / 2]) assert.ok(Math.abs(area(fatiaDa(s.malha, z)) - area(s.base)) < area(s.base) * 0.001, `${nome}: parede cheia em z ${z}`);
    // e 1,2 mm dos dois lados, no comprimento todo
    const [a, b] = f.eixo === 'y' ? [retangulo(v.x0 - 1.2, v.y0 + 2, v.x0 - 0.05, v.y1 - 0.1), retangulo(v.x1 + 0.05, v.y0 + 2, v.x1 + 1.2, v.y1 - 0.1)] : [retangulo(v.x0 + 3, v.y0 - 1.2, v.x1 - 3, v.y0 - 0.05), retangulo(v.x0 + 3, v.y1 + 0.05, v.x1 - 3, v.y1 + 1.2)];
    for (const lado of [a, b]) assert.ok(area(subtrair(lado, meio)) < 0.15, `${nome}: parede do lado do furo (falta ${area(subtrair(lado, meio)).toFixed(2)} mm²)`);
    assert.ok(noAr(s.letras, s.base) < 0.01, `${nome}: nada no ar`);
  }
});

test('trocar o jeito do furo troca as medidas de começo, e só elas', () => {
  const b = trocando(LAPIS, 'jeito', 'baixo');
  assert.deepEqual([b.furo, b.altura, b.borda, b.relevo, b.grupos.letras.fonte], [8.4, 21.5, 4, 2, 'titanone']);
  const a = LAPIS.aoMudar({ ...b, furo: 9, jeito: 'atravessa' }, { ...b, furo: 9 });
  assert.deepEqual([a.furo, a.altura, a.parede, a.grupos.letras.fonte], [9, 13.5, 2, 'cherrybombone']);
  const volta = LAPIS.aoMudar({ ...b, jeito: 'anel' }, b);
  assert.deepEqual([volta.furo, volta.altura, volta.borda, volta.relevo], [7.4, 11, 2.2, 1]);
});

test('teste de furo deitado: três furos de ponta a ponta, com a parede de cima e de baixo', async () => {
  for (const jeito of ['baixo', 'atravessa']) for (const furo of [8, 14]) {
    const r = trocando(LAPIS, 'jeito', jeito, { fazer: 'teste', furo }), s = await gerar(LAPIS, r), alto = espessura(r) + 0.2;
    conferirPeca(s, `teste ${jeito} ${furo}`);
    assert.deepEqual(s.medidasDosFuros, [furo - 0.2, furo, furo + 0.2]);
    const vaos = subtrair(s.base, fatiaDa(s.malha, alto / 2 + 0.01));
    assert.ok(Math.abs(area(vaos) - 3 * furo * 16) < 0.5, 'três vãos abertos');
  }
});

test('nome comprido demais na ponteira avisa', async () => {
  const s = await gerar(LAPIS, trocando(LAPIS, 'jeito', 'baixo', { texto: 'Maria Aparecida' }));
  assert.ok(s.avisos.some((a) => /maior que a mesa/.test(a)));
});
