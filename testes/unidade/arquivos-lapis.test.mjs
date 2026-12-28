// Personalização, bloco 4.11c: na ponteira de lápis, a base e o furo do lápis acompanham o nome.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, arestasRuins } from '../ajuda/planos.mjs';
import { ligarManifold, nomeEm, contornoDoNome, malhaDe, ponteira, solido } from '../ajuda/arquivos.mjs';
import { area, caixa, circulo, girar, inflar, intersecao, retangulo, separar, subtrair, unir } from '../../js/base/formas2d.js';
import { comSolidos } from '../../js/base/solidos.js';
import { reconhecer, textoDoAchado } from '../../js/personalizacao/reconhecer.js';
import { fontesParecidas } from '../../js/personalizacao/fonte-parecida.js';
import { corte, vistaDe } from '../../js/personalizacao/cortes.js';
import { preparar, personalizar } from '../../js/personalizacao/trocar.js';

before(ligarManifold);
const FONTE = 'titanone', ALTO = 11, MEIO = 5.5, R = 4; // (as medidas da ponteira de ajuda/arquivos.mjs)
const perto = (a, b, folga, texto) => assert.ok(Math.abs(a - b) <= folga, `${texto}: ${a} (esperado ${b})`);
const todos = (m) => Uint32Array.from({ length: m.indices.length / 3 }, (_, i) => i);
const iguais = (a, b) => { const c = area(intersecao(a, b)); return c / (area(a) + area(b) - c); };
const fatia = (m, z, giro = 0) => girar(corte(vistaDe(m.posicoes), m.indices, todos(m), z), -giro);
const fechada = (m, texto) => m.objetos.forEach((o) => o.partes.forEach((p) => assert.equal(arestasRuins(m, p), 0, `${texto}: ${p.nome} fechada`)));

function abrir(m, texto, giro) {
  const [a] = reconhecer(m).achados;
  assert.deepEqual([a.tipo, a.lado], ['saltada', 'cima'], 'achou o nome em cima, apesar do furo');
  assert.equal(a.pedacos.filter((p) => p.marcado).length, texto.length);
  const [{ id, nota, ...medida }] = fontesParecidas(textoDoAchado(a), a.angulo, texto, new Map([[FONTE, fontes.get(FONTE)]]));
  perto(medida.giro, giro, 0.01, 'giro');
  return preparar(m, { achado: { ...a, pedacos: a.pedacos.filter((p) => p.marcado) }, texto, fonte: id, nota, medida });
}
/** Fatia em pé, atravessada no furo: x = de lado, y = altura. */
function atravessada(m, giro, eixo, t) {
  const a = (-giro * Math.PI) / 180, P = m.posicoes.slice();
  for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1]; P[i] = Math.cos(a) * x - Math.sin(a) * y; P[i + 1] = Math.sin(a) * x + Math.cos(a) * y; }
  return eixo === 'x' ? corte(vistaDe(P, 'direita'), m.indices, todos(m), t) : corte(vistaDe(P, 'frente'), m.indices, todos(m), -t);
}

for (const giro of [0, -90]) test(`furo por baixo, com caixinha (${giro}°): mesma medida, na boca certa, com parede em volta`, () => {
  const m = ponteira('LILY', 'y', giro), p = abrir(m, 'LILY', giro), { furo, camadas } = p.modelo;
  assert.deepEqual([furo.eixo, furo.abre0, furo.abre1], ['y', true, false]);
  perto(furo.r, R, 0.02, 'raio'); perto(furo.z, MEIO, 0.02, 'altura do furo'); perto(furo.t1 - furo.t0, 15, 0.1, 'fundura');
  perto(camadas[0].luva.sobra, 2.5, 0.1, 'quanto a caixinha passa');
  for (const texto of ['LILY', 'JOÃO', 'ANA', 'TY', 'BIA', 'I']) {
    const r = personalizar(p, { texto }, fontes);
    fechada(r.malha, texto);
    const S = fatia(r.malha, 0.4, giro), L = girar(r.forma, -giro), meio = subtrair(S, fatia(r.malha, MEIO, giro)), c = caixa(meio), u = (c.x0 + c.x1) / 2;
    assert.equal(separar(S).length, 1, `${texto}: uma peça só`);
    assert.ok(area(subtrair(inflar(L, 3.4), S)) < 0.1, `${texto}: a borda em volta das letras`);
    perto(c.largura, 2 * R, 0.05, `${texto}: largura do furo`); perto(c.altura, 15, 0.1, `${texto}: fundura do furo`);
    perto(area(meio), 2 * R * 15, 0.5, `${texto}: a boca está livre`);
    // nada da peça no caminho do lápis, e parede de 1,2 mm até o fundo
    assert.ok(area(intersecao(S, retangulo(u - R, c.y0 - 60, u + R, c.y0 - 0.05))) < 0.01, `${texto}: caminho livre`);
    assert.ok(area(subtrair(retangulo(u - R - 1.1, c.y0 + 2.5, u + R + 1.1, c.y1 + 1), S)) < 0.6, `${texto}: parede`);
    assert.ok(u > caixa(L).x0 && u < caixa(L).x1, `${texto}: embaixo do nome`);
    if (texto === 'LILY') assert.ok(iguais(S, fatia(m, 0.4, giro)) > 0.985, 'o nome do arquivo de volta: a mesma peça');
  }
  // "fica igual": a base e o furo do arquivo
  const f = personalizar(p, { texto: 'ANA', base: 'fica' }, fontes).malha;
  assert.ok(iguais(fatia(f, MEIO), fatia(m, MEIO)) > 0.999);
});

for (const giro of [0, -90]) test(`furo que atravessa o nome (${giro}°): sai nas duas pontas e nunca aparece no meio`, () => {
  const m = ponteira('LUCAS', 'x', giro), p = abrir(m, 'LUCAS', giro), { furo } = p.modelo;
  assert.deepEqual([furo.eixo, furo.abre0, furo.abre1], ['x', true, true]);
  for (const texto of ['LUCAS', 'JOÃO', 'TY', 'MARIA EDUARDA']) {
    const r = personalizar(p, { texto }, fontes), c = caixa(girar(r.forma, -giro)), canudo = circulo(0, MEIO, R - 0.05), anel = subtrair(circulo(0, MEIO, R + 1.1), circulo(0, MEIO, R + 0.05));
    fechada(r.malha, texto);
    assert.equal(separar(fatia(r.malha, 0.4, giro)).length, 1, `${texto}: uma peça só`);
    for (let k = 0; k <= 20; k++) {
      const t = c.x0 + 0.313 + ((c.largura - 0.6) * k) / 20, S = atravessada(r.malha, giro, 'x', t);
      assert.ok(area(intersecao(S, canudo)) < 0.05, `${texto}: livre em ${t}`);
      assert.ok(area(subtrair(anel, S)) < 0.05 * area(anel), `${texto}: parede em ${t}`);
    }
    if (texto === 'LUCAS') assert.ok(iguais(fatia(r.malha, 0.4), fatia(m, 0.4)) > 0.98);
  }
});

test('pintura: as paredes do furo ficam com a cor da base', () => {
  const m = ponteira('LILY', 'y'), n = m.indices.length / 3, z = (t, k) => m.posicoes[m.indices[t * 3 + k] * 3 + 2], cod = [], ini = [0];
  for (let t = 0; t < n; t++) { cod.push([0, 1, 2].every((k) => z(t, k) > ALTO - 0.01) && [0, 1, 2].some((k) => z(t, k) > ALTO + 0.01) ? 8 : 4); ini.push(cod.length); } // base 1, letras 2
  m.pinturaCor = { codigos: Uint8Array.from(cod), inicio: Uint32Array.from(ini), resumo: null };
  const p = abrir(m, 'LILY', 0), r = personalizar(p, { texto: 'BIA' }, fontes).malha, [b, l] = r.objetos[0].partes;
  assert.ok(!p.modelo.pintada);
  assert.equal(l.extrusora, 2);
  for (let t = b.primeiroTriangulo; t < b.primeiroTriangulo + b.numTriangulos; t++) assert.equal(r.pinturaCor.codigos[r.pinturaCor.inicio[t]], 4);
});

test('chaveiro com argola não ganha furo de lápis', () => {
  const L = nomeEm('MARIA', FONTE), base = subtrair(unir(contornoDoNome(L, 4), circulo(caixa(L).x0 - 6, 0, 5)), circulo(caixa(L).x0 - 6, 0, 2.5));
  const m = malhaDe([comSolidos(({ de, soma }) => soma(de(solido([[base, 0, 8]])), de(solido([[L, 7, 10]]))))], { umaParte: true });
  assert.ok(abrir(m, 'MARIA', 0).modelo.argola);
  assert.equal(abrir(m, 'MARIA', 0).modelo.furo, null);
});
