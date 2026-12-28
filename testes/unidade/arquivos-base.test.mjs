// Balcão, bloco 4.9 "Meus arquivos": a base que contorna o nome acompanha o nome novo (4.9c).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, arestasRuins } from '../ajuda/planos.mjs';
import { ligarManifold, chaveiroOSS, nomeEm, placa, contornoDoNome, comArgola, emPartes, soldada, gravada, malhaDe, solido } from '../ajuda/arquivos.mjs';
import { area, caixa, circulo, inflar, intersecao, poligonos, separar, subtrair, unir } from '../../js/base/formas2d.js';
import { corSimples } from '../../js/base/pintura.js';
import { reconhecer, textoDoAchado } from '../../js/balcao/arquivos/reconhecer.js';
import { fontesParecidas } from '../../js/balcao/arquivos/fonte-parecida.js';
import { corte, vistaDe } from '../../js/balcao/arquivos/cortes.js';
import { preparar, personalizar } from '../../js/balcao/arquivos/trocar.js';

before(ligarManifold);
const perto = (a, b, folga, texto) => assert.ok(Math.abs(a - b) <= folga, `${texto}: ${a} (esperado ${b})`);
const partes = (m) => m.objetos.flatMap((o) => o.partes);
const fatia = (m, z, p) => corte(vistaDe(m.posicoes), m.indices, Uint32Array.from({ length: p.numTriangulos }, (_, i) => p.primeiroTriangulo + i), z);
const iguais = (a, b) => { const c = area(intersecao(a, b)); return c / (area(a) + area(b) - c); };
const fechada = (m) => partes(m).forEach((p) => assert.equal(arestasRuins(m, p), 0, `${p.nome} fechada`));
function abrir(m, texto, fonte) {
  const [a] = reconhecer(m).achados, [{ id, nota, ...medida }] = fontesParecidas(textoDoAchado(a), a.angulo, texto, new Map([[fonte, fontes.get(fonte)]]));
  return preparar(m, { achado: { ...a, pedacos: a.pedacos.filter((p) => p.marcado) }, texto, fonte: id, nota, medida });
}

for (const [fonte, giro] of [['lilitaone', 0], ['pacifico', 0], ['fredoka', 20]]) test(`contorno de 4 mm (${fonte}, ${giro}°): o nome novo ganha a mesma borda`, () => {
  const L = nomeEm('Maria', fonte, { giro });
  for (const m of [soldada(contornoDoNome(L, 4), L), gravada(contornoDoNome(L, 4), L)]) {
    const p = abrir(m, 'Maria', fonte);
    assert.ok(p.modelo, 'reconheceu a base');
    for (const c of p.modelo.camadas) perto(c.borda, 4, 0.05, 'borda medida');
    for (const texto of ['João', 'Maximiliana', 'Ana Bia']) {
      const r = personalizar(p, { texto }, fontes), S = fatia(r.malha, 0.7, partes(r.malha)[0]);
      fechada(r.malha);
      assert.equal(r.escala, 1, 'não diminui');
      assert.equal(separar(S).length, 1, 'uma peça só');
      assert.ok(iguais(S, contornoDoNome(r.forma, 4)) > 0.98, `${texto}: ${iguais(S, contornoDoNome(r.forma, 4))}`);
      assert.ok(area(subtrair(inflar(r.forma, 3.9), S)) < 0.05);
    }
    // o nome do arquivo de volta: a mesma peça
    const igual = personalizar(p, { texto: 'Maria' }, fontes).malha;
    assert.ok(iguais(fatia(igual, 0.7, partes(igual)[0]), fatia(m, 0.7, partes(m)[0])) > 0.99);
  }
});

test('argola: mesmo furo e mesmo aro, do mesmo lado, sem encostar nas letras', () => {
  const L = nomeEm('Maria', 'lilitaone'), base = comArgola(L), p = abrir(soldada(base, L), 'Maria', 'lilitaone');
  assert.equal(p.modelo.argola.lado, 'esquerda');
  const furo = (S) => poligonos(S).flatMap((x) => x.furos).length, rMaria = p.modelo.argola;
  for (const texto of ['João', 'Ty', 'Maximiliana', 'Ana Bia']) {
    const r = personalizar(p, { texto }, fontes), S = fatia(r.malha, 1, partes(r.malha)[0]), c = caixa(S);
    fechada(r.malha);
    assert.equal(separar(S).length, 1);
    assert.equal(furo(S), 1, `${texto}: um furo`);
    const h = poligonos(S).flatMap((x) => x.furos)[0], xs = h.filter((_, i) => i % 2 === 0), ys = h.filter((_, i) => i % 2 === 1);
    const r0 = (Math.max(...xs) - Math.min(...xs)) / 2, x = (Math.max(...xs) + Math.min(...xs)) / 2, y = (Math.max(...ys) + Math.min(...ys)) / 2;
    perto(r0, 2.5, 0.05, 'raio do furo');
    perto(x - c.x0, rMaria.R, 0.1, `${texto}: aro na ponta`);
    assert.ok(area(intersecao(circulo(x, y, r0 + 1.2), r.forma)) < 0.02, `${texto}: parede entre o furo e a letra`);
  }
});

test('chaveiro comprado "OSS": base, argola, cor pintada e espessura; "fica igual" guarda a base do arquivo', async () => {
  const m = await chaveiroOSS(), p = abrir(m, 'OSS', 'fredoka');
  assert.ok(p.modelo && p.modelo.argola && !p.modelo.pintada);
  const r = personalizar(p, { texto: 'MAXIMILIANA' }, fontes), [b] = partes(r.malha);
  fechada(r.malha);
  assert.equal(r.escala, 1);
  assert.ok(r.medidas.largura > 120 && r.medidas.largura < 160);
  perto(r.medidas.espessura, 3.5, 0.01, 'espessura');
  for (let t = b.primeiroTriangulo; t < b.primeiroTriangulo + b.numTriangulos; t++) assert.equal(corSimples(r.malha.pinturaCor, t), 1);
  const f = personalizar(p, { texto: 'JOÃO', base: 'fica' }, fontes);
  perto(f.medidas.largura, 46.94, 0.05, 'base do arquivo');
  assert.ok(f.escala < 0.7);
});

test('duas camadas de contorno em partes separadas: cada uma com a sua borda, altura e filamento', () => {
  const L = nomeEm('Maria', 'lilitaone');
  const m = malhaDe([{ nome: 'Fundo', fil: 3, ...solido([[inflar(L, 6), 0, 2]]) }, { nome: 'Meio', fil: 4, ...solido([[inflar(L, 1.5), 2, 3]]) }, { nome: 'Letras', fil: 1, ...solido([[L, 3, 4.5]]) }]);
  const r = personalizar(abrir(m, 'Maria', 'lilitaone'), { texto: 'Bia' }, fontes), [f, me, l] = partes(r.malha);
  fechada(r.malha);
  assert.deepEqual([f.extrusora, me.extrusora, l.extrusora], [3, 4, 1]);
  perto(caixa(fatia(r.malha, 1, f)).largura - caixa(r.forma).largura, 12, 0.1, 'borda de baixo');
  perto(caixa(fatia(r.malha, 2.5, me)).largura - caixa(r.forma).largura, 3, 0.1, 'borda do meio');
});

test('placa, forma livre ou enfeite ao lado: a base não muda', () => {
  const L = nomeEm('Ana', 'fredoka'), c = caixa(L), bola = circulo(c.x1 + 9, 0, 6);
  for (const base of [placa(L), circulo(0, 0, c.largura), unir(inflar(L, 4), bola)]) {
    const p = abrir(emPartes(base, L), 'Ana', 'fredoka');
    assert.equal(p.modelo, null);
    const r = personalizar(p, { texto: 'Bia' }, fontes);
    assert.ok(iguais(fatia(r.malha, 1, partes(r.malha)[0]), base) > 0.999);
  }
});

test('base pintada em duas cores avisa; fundo do nome afundado pintado não vira a cor da base', () => {
  const L = nomeEm('Maria', 'lilitaone'), m = gravada(contornoDoNome(L, 4), L), n = m.indices.length / 3;
  const pinta = (cor) => { const cod = [], ini = [0]; for (let t = 0; t < n; t++) { if (cor(t)) cod.push(8); ini.push(cod.length); } m.pinturaCor = { codigos: Uint8Array.from(cod), inicio: Uint32Array.from(ini), resumo: null }; };
  const z = (t, k) => m.posicoes[m.indices[t * 3 + k] * 3 + 2], x = (t) => m.posicoes[m.indices[t * 3] * 3];
  pinta((t) => [0, 1, 2].every((k) => Math.abs(z(t, k) - 2.8) < 1e-3));
  let p = abrir(m, 'Maria', 'lilitaone');
  assert.ok(!p.modelo.pintada && p.modelo.camadas.every((c) => c.estado === 0));
  const r = personalizar(p, { texto: 'Bia' }, fontes).malha;
  for (let t = 0; t < r.indices.length / 3; t++) { const zs = [0, 1, 2].map((k) => r.posicoes[r.indices[t * 3 + k] * 3 + 2]); assert.equal(corSimples(r.pinturaCor, t), zs.every((v) => Math.abs(v - 2.8) < 1e-3) ? 2 : 0); }
  pinta((t) => x(t) > 0);
  p = abrir(m, 'Maria', 'lilitaone');
  assert.match(personalizar(p, { texto: 'Bia' }, fontes).avisos.join(), /mais de uma cor/);
  assert.doesNotMatch(personalizar(p, { texto: 'Bia', base: 'fica' }, fontes).avisos.join(), /mais de uma cor/);
});
