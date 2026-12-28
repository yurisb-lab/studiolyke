// Balcão, bloco 4.9 "Meus arquivos": achar o texto numa peça comprada e a fonte parecida (4.9a).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { fontes } from '../ajuda/planos.mjs';
import { ligarManifold, chaveiroOSS, lerModeloDeTeste, nomeEm, placa, comArgola, contornoDoNome, emPartes, soldada, gravada } from '../ajuda/arquivos.mjs';
import { area, caixa, circulo, inflar, pecasSoltas, subtrair, unir } from '../../js/base/formas2d.js';
import { LADOS, vistaDe, daVista, niveis, corte } from '../../js/balcao/arquivos/cortes.js';
import { reconhecer, textoDoAchado } from '../../js/balcao/arquivos/reconhecer.js';
import { fontesParecidas } from '../../js/balcao/arquivos/fonte-parecida.js';

before(ligarManifold);
const perto = (a, b, folga, texto) => assert.ok(Math.abs(a - b) <= folga, `${texto}: ${a} (esperado ${b})`);
const marcados = (a) => a.pedacos.filter((p) => p.marcado).length;

test('as seis vistas são giros (nunca espelho) e voltam ao lugar', () => {
  const p = Float64Array.of(1, 2, 3, 4, 5, 7, -3, 8, 0);
  for (const lado of Object.keys(LADOS)) {
    assert.deepEqual([...daVista(vistaDe(p, lado), lado)].map((x) => x + 0), [...p], lado);
    const e = vistaDe(Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1), lado);
    const det = e[0] * (e[4] * e[8] - e[5] * e[7]) - e[1] * (e[3] * e[8] - e[5] * e[6]) + e[2] * (e[3] * e[7] - e[4] * e[6]);
    assert.equal(det, 1, `${lado}: giro`);
  }
});

test('chaveiro comprado "OSS": alturas, contornos e as três letras', async () => {
  const m = await chaveiroOSS(), P = vistaDe(m.posicoes), tris = Uint32Array.from({ length: m.indices.length / 3 }, (_, i) => i);
  assert.deepEqual(niveis(P, m.indices, tris).map((z) => Math.round(z * 100) / 100), [0, 2, 3.5]);
  const letras = corte(P, m.indices, tris, 2.7);
  assert.equal(letras.aberta, 0);
  assert.equal(pecasSoltas(letras), 3);
  perto(area(letras), 303.9, 0.5, 'área das letras');
  const [a] = reconhecer(m).achados;
  assert.deepEqual([a.tipo, a.lado, marcados(a), a.angulo], ['saltada', 'cima', 3, 0]);
  const [f] = fontesParecidas(textoDoAchado(a), a.angulo, 'OSS', fontes);
  assert.equal(f.id, 'fredoka');
  assert.ok(f.nota > 0.75, `parecida: ${f.nota}`);
});

for (const [texto, fonte] of [['Maria', 'lilitaone'], ['Maria', 'pacifico'], ['JOÃO', 'anton'], ['Zé', 'fredoka'], ['Bia Li', 'baloo2']]) {
  test(`acha "${texto}" (${fonte}) solto, saltado, afundado, em pé e torto`, () => {
    const L = nomeEm(texto, fonte), pe = nomeEm(texto, fonte, { giro: 90 }), torto = nomeEm(texto, fonte, { giro: 20 });
    for (const [caso, m, tipo, giro, letras] of [
      ['partes', emPartes(placa(L), L), 'solta', 0, L], ['com argola', soldada(comArgola(L), L), 'saltada', 0, L],
      ['gravado', gravada(placa(L), L), 'afundada', 0, L], ['em pé', soldada(placa(pe), pe), 'saltada', 90, pe], ['torto', soldada(contornoDoNome(torto), torto), 'saltada', 20, torto],
    ]) {
      const [a] = reconhecer(m).achados;
      assert.deepEqual([a.tipo, a.lado], [tipo, 'cima'], caso);
      perto(area(textoDoAchado(a)), area(letras), 0.01 * area(letras), `${caso}: todas as letras`);
      const [f] = fontesParecidas(textoDoAchado(a), a.angulo, texto, fontes);
      assert.equal(f.id, fonte, `${caso}: fonte`);
      perto(f.giro, giro, 1, `${caso}: giro`);
      perto(f.altura, 12, 0.15, `${caso}: altura`);
      assert.ok(f.nota > 0.97, `${caso}: ${f.nota}`);
    }
  });
}

test('de cabeça para baixo: a fonte descobre o sentido', () => {
  const L = nomeEm('Zé', 'lobster', { giro: 180 }), [a] = reconhecer(soldada(placa(L), L)).achados;
  const [f] = fontesParecidas(textoDoAchado(a), a.angulo, 'Zé', fontes);
  assert.equal(f.id, 'lobster');
  assert.equal(Math.abs(f.giro), 180);
});

test('moldura em volta não entra no texto; o enfeite do lado sai com um toque', () => {
  const L = nomeEm('Ana', 'titanone'), base = placa(L, 8);
  const moldura = subtrair(base, inflar(base, -2)), [a] = reconhecer(soldada(base, unir(L, moldura))).achados;
  assert.deepEqual([a.tipo, marcados(a), a.pedacos.length], ['saltada', 3, 3]);
  const c = caixa(L), bola = circulo(c.x1 + 8, 0, 4), [b] = reconhecer(soldada(placa(unir(L, bola)), unir(L, bola))).achados;
  const mais = b.pedacos.find((p) => caixa(p.forma).x0 > c.x1);
  assert.ok(mais, 'a bolinha aparece para tocar');
  mais.marcado = false;
  perto(area(textoDoAchado(b)), area(L), 0.01 * area(L), 'sobram as letras');
});

test('boneco sem texto plano: não trava e não inventa um texto certo', async () => {
  const m = await lerModeloDeTeste('cartoon boy 3d model(1).3mf');
  const { achados } = reconhecer(m);
  assert.ok(achados.every((a) => a.nota < 0.3), achados.map((a) => a.nota.toFixed(2)).join());
});
