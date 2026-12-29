// Balcão, etapa 4.11h: moldura com janela, filete, furos por dentro e os modelos prontos do chaveiro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, conferirPeca } from '../ajuda/planos.mjs';
import { caixa, area, subtrair, intersecao, inflar, circulo, pecasSoltas } from '../../js/base/formas2d.js';
import { desenhar, gerarChaveiro, normalizar } from '../../js/balcao/chaveiro.js';
import { CHAVEIRO_PADRAO, PAREDE } from '../../js/balcao/padroes.js';
import { ENFEITES } from '../../js/balcao/enfeites.js';
import { FORMATOS } from '../../js/balcao/contornos.js';
import { MODELOS, comModelo, iconeDoModelo } from '../../js/balcao/modelos.js';

const sobra = (a, b) => area(subtrair(a, b));
const juntos = (a, b) => area(intersecao(a, b));
const receita = (id, texto = 'Ana', mais = {}) => ({ ...comModelo(id, { texto, texto2: '' }), ...mais });

function conferir(p, rotulo) {
  const s = gerarChaveiro(p, fontes), d = desenhar(p, fontes);
  conferirPeca({ ...s, base: d.base }, rotulo);
  assert.equal(pecasSoltas(d.base), 1, `${rotulo}: uma peça só`);
  for (const f of s.furos) {
    assert.ok(sobra(subtrair(circulo(f.x, f.y, f.r + PAREDE - 0.05), circulo(f.x, f.y, f.r + 0.03)), d.base) < 0.05, `${rotulo}: parede em volta do furo`);
    for (const k of ['letras', 'enfeite', 'janela']) if (d[k]) assert.ok(juntos(circulo(f.x, f.y, f.r + 0.3), d[k]) < 0.02, `${rotulo}: o furo não encosta (${k})`);
  }
  if (d.aro) {
    assert.ok(juntos(d.aro, d.letras) < 0.02, `${rotulo}: a borda não entra nas letras`);
    if (d.enfeite) assert.ok(juntos(d.aro, d.enfeite) < 0.02, `${rotulo}: nem no enfeite`);
    assert.ok(sobra(d.aro, d.base) < 0.05, `${rotulo}: a borda fica na base`);
  }
  if (d.janela) assert.ok(sobra(inflar(d.letras, 0.7), d.janela) < 0.05, `${rotulo}: o nome cabe na janela`);
  if (d.afundado) assert.ok(juntos(inflar(d.enfeite, 1), d.janela) < 0.1, `${rotulo}: parede entre o enfeite e a janela`);
  return { s, d };
}

const NOMES = ['Ana', 'Zé', 'João Pê', 'Carlotta', 'Ângela', 'Li'];
for (const m of MODELOS) {
  test(`modelo ${m.nome}: qualquer nome sai fechado, com parede e sem aviso`, () => {
    for (const nome of NOMES) {
      const { s } = conferir(receita(m.id, nome), `${m.id} ${nome}`);
      if (s.medidas.largura <= 246) assert.deepEqual(s.avisos, [], `${m.id} ${nome}`);
    }
    conferir(receita(m.id, 'Bia', { texto2: '2026' }), `${m.id} com duas linhas`);
    for (const estilo of ['embutido', 'mesa']) conferirPeca({ ...gerarChaveiro(receita(m.id, 'Bia', { estilo }), fontes), base: desenhar(receita(m.id, 'Bia', { estilo }), fontes).base }, `${m.id} ${estilo}`);
    const n = normalizar(receita(m.id));
    for (const k of Object.keys(m.receita)) assert.equal(n[k], m.receita[k], `${m.id}: ${k} dentro dos limites`);
  });
}

test('os modelos têm as medidas dos arquivos', () => {
  const med = (id, nome) => gerarChaveiro(receita(id, nome), fontes).medidas;
  const perto = (a, b, folga, t) => assert.ok(Math.abs(a - b) <= folga, `${t}: ${a.toFixed(1)} e era ${b}`);
  perto(med('moldura', 'Marcelo').espessura, 5.2, 0.01, 'moldura');
  perto(med('etiqueta', 'Carlotta').altura, 31, 1.5, 'etiqueta');
  perto(med('etiqueta', 'Carlotta').espessura, 3.6, 0.01, 'etiqueta');
  perto(med('flores', 'Emilia').altura, 53, 1.5, 'flores');
  perto(med('ondinhas', 'Rodrigo').altura, 81.5, 2, 'ondinhas');
});

test('a moldura troca o coração por qualquer forma, dos dois lados e no pingo do i', () => {
  for (const e of ENFEITES) for (const posEnfeite of ['antes', 'depois', 'lados', 'pingo']) {
    const { d } = conferir(receita('moldura', 'Lia', { enfeite: e.id, posEnfeite }), `${e.id} ${posEnfeite}`);
    assert.equal(d.afundado, posEnfeite !== 'pingo');
  }
  // forma na cor da base: só o rebaixo; em outra cor: uma camada fina no fundo, abaixo da moldura
  const partes = (mais) => gerarChaveiro(receita('moldura', 'Ana', mais), fontes).malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`).join();
  assert.equal(partes({}), 'Base:2,Letras:4,Borda:4');
  assert.equal(partes({ filEnfeite: 3 }), 'Base:2,Letras:4,Enfeite:3,Borda:4');
});

test('furo dentro e nos cantos, com cada formato e cada jeito de borda', () => {
  for (const f of FORMATOS) for (const furo of ['dentro', 'cantos']) for (const jeitoAro of ['', 'beirada', 'linha', 'janela']) {
    const { s } = conferir({ texto: 'Bia', formato: f.id, furo, aro: !!jeitoAro, jeitoAro: jeitoAro || 'beirada', borda: 4 }, `${f.id} ${furo} ${jeitoAro || 'sem borda'}`);
    if (furo === 'dentro') assert.equal(s.furos.length, 1);
    else assert.equal(s.furos.length, s.avisos.some((a) => /quatro furos/.test(a)) ? 0 : 4);
  }
  for (const f of ['retangulo', 'arredondado', 'ondinhas', 'capsula']) assert.equal(gerarChaveiro({ texto: 'Bia', formato: f, furo: 'cantos' }, fontes).furos.length, 4, f);
});

test('enfeite dos dois lados: igual e na mesma distância', () => {
  const d = desenhar({ texto: 'Ana', enfeite: 'flor', posEnfeite: 'lados', furo: 'nenhum' }, fontes), l = caixa(d.letras), e = caixa(d.enfeite);
  assert.ok(Math.abs((l.x0 - e.x0) - (e.x1 - l.x1)) < 0.02);
  assert.equal(pecasSoltas(d.enfeite), 2);
});

test('receita: valores estranhos voltam ao padrão e o modelo guarda os textos', () => {
  const n = normalizar({ jeitoAro: 'xis', recuoAro: 99, larguraAro: 99, borda: 99 });
  assert.deepEqual([n.jeitoAro, n.recuoAro, n.larguraAro, n.borda], ['beirada', 12, 20, 25]);
  const r = comModelo('flores', { texto: 'Lia', texto2: '2026', enfeite: 'coroa', macia: true });
  assert.deepEqual([r.texto, r.texto2, r.enfeite, r.macia], ['Lia', '2026', 'flor', CHAVEIRO_PADRAO.macia]);
  const igual = { texto: 'A' };
  assert.equal(comModelo('nada', igual), igual);
  for (const m of MODELOS) for (const v of Object.values(iconeDoModelo(m.id)).join(' ').match(/-?\d+\.\d+/g).map(Number)) assert.ok(Math.abs(v) <= 33, m.id);
});

test('sólido: ponto quase alinhado numa aresta comprida não abre fresta', async () => {
  const { novaMontagem, extrudar } = await import('../../js/base/extrudar.js');
  const m = novaMontagem(), fora = [-91.482, -36.9, 91.482, -36.9, 91.482, 36.911, 76.237, 36.911, 76.235, 36.911, 15.248, 36.91, -91.482, 36.8];
  const n = extrudar(m, [{ fora, furos: [] }], 0, 2);
  assert.ok(n < 60, `${n} triângulos`);
  const arestas = new Map(), t = m.tri.dados || m.tri.array || m.tri;
  for (let i = 0; i < n * 3; i += 3) for (let k = 0; k < 3; k++) { const c = `${t[i + k]},${t[i + ((k + 1) % 3)]}`; arestas.set(c, (arestas.get(c) || 0) + 1); }
  for (const [c, q] of arestas) assert.ok(q === 1 && arestas.get(c.split(',').reverse().join()) === 1, c);
});
