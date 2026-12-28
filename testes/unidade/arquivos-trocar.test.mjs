// Balcão, bloco 4.9 "Meus arquivos": trocar o nome sem estragar o resto da peça (4.9b).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, arestasRuins } from '../ajuda/planos.mjs';
import { ligarManifold, chaveiroOSS, nomeEm, placa, emPartes, soldada, gravada, malhaDe, solido, JSZip } from '../ajuda/arquivos.mjs';
import { area, caixa, circulo, inflar, intersecao, poligonosParaExtrudar, subtrair, unir } from '../../js/base/formas2d.js';
import { extrudar, novaMontagem, volumeDe } from '../../js/base/extrudar.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { corSimples, atualizarResumo } from '../../js/base/pintura.js';
import { pintarPorRegiao } from '../../js/base/io/pintura-bambu.js';
import { filamentosDaMalha } from '../../js/base/filamentos-ams.js';
import { extrudarMacio } from '../../js/balcao/acabamento.js';
import { reconhecer, textoDoAchado } from '../../js/balcao/arquivos/reconhecer.js';
import { fontesParecidas } from '../../js/balcao/arquivos/fonte-parecida.js';
import { corte, vistaDe } from '../../js/balcao/arquivos/cortes.js';
import { preparar, personalizar } from '../../js/balcao/arquivos/trocar.js';

before(ligarManifold);
const perto = (a, b, folga, texto) => assert.ok(Math.abs(a - b) <= folga, `${texto}: ${a} (esperado ${b})`);
const todos = (m, parte = null) => { const p = parte || { primeiroTriangulo: 0, numTriangulos: m.indices.length / 3 }; return Uint32Array.from({ length: p.numTriangulos }, (_, i) => p.primeiroTriangulo + i); };
const partes = (m) => m.objetos.flatMap((o) => o.partes);
const volume = (m, p) => volumeDe(m.posicoes, m.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos);
const fatia = (m, z, parte) => corte(vistaDe(m.posicoes), m.indices, todos(m, parte), z);
const fechada = (m, rotulo) => { for (const p of partes(m)) assert.equal(arestasRuins(m, p), 0, `${rotulo}: ${p.nome} fechada`); };
function fichaDe(m, texto, fonte) {
  const [a] = reconhecer(m).achados, [{ id, nota, ...medida }] = fontesParecidas(textoDoAchado(a), a.angulo, texto, new Map([[fonte, fontes.get(fonte)]]));
  return { achado: { ...a, pedacos: a.pedacos.filter((p) => p.marcado) }, texto, fonte: id, nota, medida };
}
const abrir = (m, texto, fonte) => preparar(m, fichaDe(m, texto, fonte));
const ams = (corBase = 4, corLetras = 1) => ({ filamentos: filamentosDaMalha(), corBase, corLetras });

for (const giro of [0, 20, 90]) test(`trocar "Maria" por "João" (${giro}°): base igual, letras no lugar, com a mesma altura`, () => {
  const L = nomeEm('Maria', 'lilitaone', { giro }), certo = nomeEm('João', 'lilitaone', { giro }), base = giro === 20 ? inflar(L, 12) : placa(L, 7);
  for (const [caso, m] of [['partes', emPartes(base, L)], ['saltada', soldada(base, L)], ['afundada', gravada(base, L)]]) {
    const antes = m.posicoes.slice(), r = personalizar(abrir(m, 'Maria', 'lilitaone'), { texto: 'João', base: 'fica' }, fontes), ps = partes(r.malha);
    assert.deepEqual(m.posicoes, antes, `${caso}: o arquivo original não muda`);
    fechada(r.malha, caso);
    assert.equal(r.escala, 1);
    perto(area(r.forma), area(certo), 0.02 * area(certo), `${caso}: mesmo tamanho de letra`);
    if (caso === 'afundada') {
      perto(area(fatia(r.malha, 3.5)), area(base) - area(certo), 2, 'rebaixo novo');
      perto(area(fatia(r.malha, 1)), area(base), 0.6, 'embaixo do rebaixo');
      assert.ok(area(subtrair(base, unir(fatia(r.malha, 3.5), inflar(r.forma, 0.05)))) < 0.5, 'o rebaixo velho foi tampado');
    } else {
      perto(volume(r.malha, ps[0]), area(base) * 3, 3, `${caso}: a base ficou inteira e lisa`);
      perto(volume(r.malha, ps[1]), area(certo) * 2, 0.03 * area(certo) * 2, `${caso}: as letras`);
      assert.ok(area(subtrair(fatia(r.malha, 4, ps[1]), base)) < 0.1, `${caso}: em cima da base`);
    }
  }
});

test('nome comprido diminui até caber, longe da beirada e do enfeite', () => {
  const L = nomeEm('Ana', 'fredoka'), c = caixa(L), bola = circulo(c.x1 + 10, 0, 5), base = placa(unir(L, bola), 4), letras = unir(L, bola);
  const m = soldada(base, letras), a = fichaDe(m, 'Ana', 'fredoka');
  a.achado.pedacos = a.achado.pedacos.filter((p) => caixa(p.forma).x0 < c.x1); // (ele tirou a bolinha com um toque)
  const p = preparar(m, a), r = personalizar(p, { texto: 'Alexandre' }, fontes), ps = partes(r.malha);
  assert.ok(r.escala < 0.8 && r.escala > 0.3, `escala ${r.escala}`);
  assert.match(r.avisos.join(), /para caber/);
  assert.ok(area(intersecao(inflar(r.forma, 0.5), bola)) < 0.05, 'não encosta na bolinha');
  assert.ok(area(subtrair(inflar(r.forma, 0.9), base)) < 0.05, 'longe da beirada');
  perto(volume(r.malha, ps[0]), area(base) * 3 + area(bola) * 2, 3, 'a bolinha continua na base');
  fechada(r.malha, 'com enfeite');
  // letra que desce (y, g) também tem de caber; tamanho pedido pelo Yuri
  const y = personalizar(p, { texto: 'Gy' }, fontes);
  assert.ok(area(subtrair(y.forma, base)) < 0.01);
  perto(personalizar(p, { texto: 'Ivo', tamanho: 70 }, fontes).escala, 0.7, 1e-9, 'tamanho');
  assert.throws(() => personalizar(p, { texto: '  ' }, fontes), /Escreva o nome/);
  assert.match(personalizar(p, { texto: 'Ana ❤' }, fontes).avisos.join(), /não tem: ❤/);
});

test('chaveiro comprado: pintura da base, filamentos e ajustes do arquivo ficam; volta igual do 3MF', async () => {
  const m = await chaveiroOSS(), p = abrir(m, 'OSS', 'fredoka'), r = personalizar(p, { texto: 'ANA' }, fontes);
  fechada(r.malha, 'OSS');
  const [base, letras] = partes(r.malha);
  assert.deepEqual([base.extrusora, letras.nome, letras.extrusora], [1, 'Letras', 2]);
  for (const t of todos(r.malha, base)) assert.equal(corSimples(r.malha.pinturaCor, t), 1);
  const g = await gravar3mf(r.malha, {}), v = await ler3mf(new Blob(g.pedacos), JSZip);
  assert.deepEqual(v.filamentos, m.filamentos);
  assert.equal(v.objetos[0].partes.length, 2);
  assert.deepEqual(v.objetos[0].matriz.map((x) => Math.round(x * 1000)), m.objetos[0].matriz.map((x) => Math.round(x * 1000)));
  const c = r.malha.posicoes.length;
  assert.equal(v.posicoes.length, c);
  // com os filamentos do AMS: a base pintada muda junto
  const a = personalizar(p, { texto: 'ANA', ams: ams(3, 2) }, fontes).malha, [b2, l2] = partes(a);
  assert.deepEqual([b2.extrusora, l2.extrusora, a.filamentos.length], [3, 2, 4]);
  for (const t of todos(a, b2)) assert.equal(corSimples(a.pinturaCor, t), 3);
});

test('fundo das letras afundadas em outra cor do AMS: só o rebaixo é pintado', () => {
  const L = nomeEm('Maria', 'lilitaone'), m = gravada(placa(L), L), p = abrir(m, 'Maria', 'lilitaone');
  const igual = personalizar(p, { texto: 'Bia', ams: ams(4, 4) }, fontes).malha;
  assert.equal(igual.pinturaCor, null);
  const { malha, forma } = personalizar(p, { texto: 'Bia', ams: ams(4, 2) }, fontes), P = malha.posicoes, ix = malha.indices;
  let fundo = 0;
  for (const t of todos(malha)) {
    const zs = [0, 1, 2].map((k) => P[ix[t * 3 + k] * 3 + 2]), e = corSimples(malha.pinturaCor, t);
    if (zs.every((z) => Math.abs(z - 2.8) < 1e-3)) { fundo++; assert.equal(e, 2); }
    if (zs.every((z) => z === 4 || z === 0)) assert.equal(e, 0);
  }
  assert.ok(fundo > 0 && area(forma) > 0);
});

test('pintura fina cortada pelo nome é refeita no mesmo lugar', () => {
  const L = nomeEm('Ana', 'lilitaone'), base = placa(L, 6), m = soldada(base, L), n = m.indices.length / 3, corDe = (x) => (x < 0 ? 2 : 3);
  const cod = [], inicio = [0], v = (t, k) => [0, 1, 2].map((e) => m.posicoes[m.indices[t * 3 + k] * 3 + e]);
  for (let t = 0; t < n; t++) { cod.push(...pintarPorRegiao(v(t, 0), v(t, 1), v(t, 2), corDe, 6, 2)); inicio.push(cod.length); }
  m.pinturaCor = { codigos: Uint8Array.from(cod), inicio: Uint32Array.from(inicio), resumo: null };
  const r = personalizar(abrir(m, 'Ana', 'lilitaone'), { texto: 'Bia' }, fontes).malha;
  const areas = (x) => { atualizarResumo(x); return x.pinturaCor.resumo.partes[0].areas; };
  // (embaixo das letras velhas não havia pintura: ali vai uma cor só, a que mais aparece em volta)
  const a = areas(r), soma = a[2] + a[3], chao = area(L) / 2;
  assert.ok(Math.abs(Math.min(a[2], a[3]) - (soma / 2 - chao)) < 0.02 * soma, JSON.stringify([a.slice(0, 5), chao]));
  assert.ok(a[0] < 0.01 * soma);
});

test('letra encaixada num vão da base: o vão acompanha o nome novo, com a mesma folga', () => {
  const L = nomeEm('Maria', 'lilitaone'), base = placa(L), vao = inflar(L, 0.15);
  // base de 4 mm com vão de 2 mm
  const s = novaMontagem(); extrudar(s, poligonosParaExtrudar(base), 0, 2.0001); extrudar(s, poligonosParaExtrudar(subtrair(base, vao)), 2, 4);
  const encaixada = malhaDe([{ nome: 'Base', fil: 4, V: s.pos.final(), T: s.tri.final() }, { nome: 'Maria', fil: 1, ...solido([[L, 2, 5]]) }]);
  const ficha = fichaDe(encaixada, 'Maria', 'lilitaone');
  assert.equal(ficha.achado.tipo, 'solta');
  const p = preparar(encaixada, ficha);
  perto(p.vao.folga, 0.15, 0.03, 'folga medida');
  const r = personalizar(p, { texto: 'João' }, fontes), [b, l] = partes(r.malha);
  assert.equal(l.nome, 'João'); // a parte tinha o nome velho
  perto(area(fatia(r.malha, 3, b)), area(base) - area(inflar(r.forma, p.vao.folga)), 0.8, 'vão do nome novo');
  assert.ok(area(intersecao(fatia(r.malha, 3, b), fatia(r.malha, 3, l))) < 0.05, 'a letra não bate na parede');
});

test('letras em objetos separados e placas: os vazios somem e o resto fica na placa certa', () => {
  const L = nomeEm('AB', 'lilitaone'), base = placa(L), m = emPartes(base, L), [b, l] = m.objetos[0].partes;
  const ob = (nome, p) => ({ ...m.objetos[0], nome, primeiroTriangulo: p.primeiroTriangulo, numTriangulos: p.numTriangulos, partes: [p] });
  const metade = { ...l };
  m.objetos = [ob('AB letras', metade), ob('Base', b)];
  m.placas = [{ id: 1, nome: '', bloqueada: false, objetos: [0, 1], config: [] }];
  const r = personalizar(abrir(m, 'AB', 'lilitaone'), { texto: 'CD' }, fontes).malha;
  assert.deepEqual(r.objetos.map((o) => o.nome), ['CD letras', 'Base']);
  assert.deepEqual(r.placas[0].objetos, [0, 1]);
  fechada(r, 'objetos');
});

test('peça em pé: o nome na frente é trocado na frente', () => {
  const L = nomeEm('Ana', 'lilitaone'), m = soldada(placa(L), L), P = m.posicoes;
  for (let i = 0; i < P.length; i += 3) { const y = P[i + 1], z = P[i + 2]; P[i + 1] = -z; P[i + 2] = y; } // de pé, olhando para -y
  const f = fichaDe(m, 'Ana', 'lilitaone');
  assert.equal(f.achado.lado, 'frente');
  const r = personalizar(preparar(m, f), { texto: 'Bia' }, fontes);
  fechada(r.malha, 'em pé');
  assert.ok(partes(r.malha).every((p) => volume(r.malha, p) > 0), 'nada do avesso');
  perto(r.medidas.altura, 5, 0.01, 'espessura no y');
});

test('letra com a quina arredondada continua arredondada', () => {
  const L = nomeEm('Maria', 'lilitaone'), s = novaMontagem(); extrudarMacio(s, L, 3, 5, 0.9);
  const m = malhaDe([{ nome: 'Base', fil: 4, ...solido([[placa(L), 0, 3]]) }, { nome: 'Letras', fil: 1, V: s.pos.final(), T: s.tri.final() }]);
  const p = abrir(m, 'Maria', 'lilitaone'), r = personalizar(p, { texto: 'João' }, fontes), l = partes(r.malha)[1];
  assert.ok(p.quina > 0.3, `quina ${p.quina}`);
  assert.ok(area(fatia(r.malha, 4.97, l)) < 0.93 * area(fatia(r.malha, 3.5, l)));
});

test('malha com buraco: peça reta é refeita com aviso; peça curva explica o que fazer', () => {
  const L = nomeEm('Maria', 'lilitaone'), base = placa(L), m = soldada(base, L), f = fichaDe(m, 'Maria', 'lilitaone');
  const semUm = { ...m, indices: m.indices.slice(3), objetos: [{ ...m.objetos[0], numTriangulos: m.indices.length / 3 - 1, partes: [{ ...m.objetos[0].partes[0], numTriangulos: m.indices.length / 3 - 1 }] }] };
  let r = null;
  try { r = personalizar(preparar(semUm, f), { texto: 'João' }, fontes); } catch (e) { assert.match(e.message, /Consertar/); }
  if (r) { assert.match(r.avisos.join(), /buracos/); perto(volume(r.malha, partes(r.malha)[0]), area(base) * 3, 12, 'base refeita'); }
});
