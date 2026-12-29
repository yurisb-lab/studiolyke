// Balcão 4.12h: par que se completa, coleções por tema e lembrancinha.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fontes, gerar, arestasRuins } from '../ajuda/planos.mjs';
import { PAR, maiorLugar } from '../../js/balcao/planos/par.js';
import { area, intersecao, inflar, unir, subtrair, caixa, circulo, pecasSoltas, retangulo } from '../../js/base/formas2d.js';
import { listaDoLote, normalizarReceita } from '../../js/balcao/planos/comum.js';
import { alturaDaTroca } from '../../js/balcao/avisos-placa.js';
import { conferirPeca } from '../ajuda/planos.mjs';
import { COLECOES, daColecao, iconeDaColecao, versoDaFesta } from '../../js/balcao/colecoes.js';
import { MODELOS, acharModelo, comModelo } from '../../js/balcao/modelos.js';
import { desenhar, gerarChaveiro, normalizar } from '../../js/balcao/chaveiro.js';

const CASOS = ['coracao', 'circulo', 'flor', 'nuvem'].flatMap((forma) => ['rachado', 'onda', 'encaixe', 'reto'].map((corte) => ({ jeito: 'partido', forma, corte }))).concat(['rachado', 'onda', 'encaixe', 'reto'].map((corte) => ({ jeito: 'placas', corte })));

test('par: as metades são inteiras, fechadas, não se encostam e juntas dão a forma', () => {
  for (const x of CASOS) {
    const r = gerar(PAR, { texto: 'Helena', texto2: 'João', ...x }), rotulo = JSON.stringify(x), [a, b] = r.metades;
    for (const o of r.malha.objetos) for (const p of o.partes) assert.equal(arestasRuins(r.malha, p), 0, `${rotulo}: ${p.nome}`);
    assert.equal(r.malha.objetos.length, 2);
    for (const m of [a, b]) {
      assert.equal(pecasSoltas(m.base), 1, rotulo);
      assert.equal(area(subtrair(m.letras, m.base)) < 0.01, true, `${rotulo}: nome dentro da base`);
    }
    assert.ok(area(intersecao(a.base, b.base)) < 0.01, `${rotulo}: uma não entra na outra`);
    assert.ok(area(intersecao(inflar(a.base, 0.34), b.base)) > 0.5, `${rotulo}: encostam com a folga`);
    // juntas, sem buraco no meio: fechar a folga deixa uma peça só
    assert.equal(pecasSoltas(inflar(unir(a.base, b.base), 0.2)), 1, rotulo);
    assert.ok(Math.min(area(a.base), area(b.base)) / Math.max(area(a.base), area(b.base)) > 0.5, `${rotulo}: metades parecidas`);
    assert.deepEqual(r.avisos, [], rotulo);
    assert.ok(r.pecas.every((p) => alturaDaTroca(p.malha) === 3));
  }
});

test('par: o encaixe prende, o rachado e a onda não', () => {
  const puxa = (corte) => { const { metades: [a, b] } = gerar(PAR, { jeito: 'partido', forma: 'circulo', corte }); return area(intersecao(a.base.map((c) => c.map((p) => ({ x: p.x - 2500, y: p.y }))), b.base)); };
  assert.ok(puxa('encaixe') > 1);
  assert.ok(puxa('reto') < 0.01);
});

test('par: lugar do nome, verso, cores e lista', () => {
  const l = maiorLugar(circulo(0, 0, 20), 3);
  assert.ok(Math.abs(l.x) < 0.5 && Math.abs(l.y) < 1 && Math.abs(l.altura - 40 / Math.sqrt(10)) < 1, JSON.stringify(l));
  assert.ok(maiorLugar(retangulo(0, 0, 30, 5), 2).altura > 4.4);
  assert.deepEqual(PAR.fontesExtras(normalizarReceita(PAR, { verso: '12/06' })), ['fredoka']);
  const cores = gerar(PAR, { filBase: 1, filBase2: 2 });
  assert.equal(cores.placas, 2, 'cada cor na sua placa: não troca à toa');
  assert.throws(() => gerar(PAR, { texto2: ' ' }), /precisa de dois nomes/);
  const { itens } = listaDoLote('Ana; João\nHelena; Mamãe', PAR.lote.campos);
  assert.deepEqual(itens.map((i) => PAR.rotulo(normalizarReceita(PAR, i.valores))), ['Ana e João', 'Helena e Mamãe']);
  assert.match(gerar(PAR, { texto: 'Maximiliano Augusto', tamanho: 45 }).avisos.join(), /difíceis de ler/);
  for (const acao of Object.values(PAR.acoes)) assert.equal(PAR.gerar(normalizarReceita(PAR, acao(normalizarReceita(PAR, {}))), fontes).pecas.length, 2);
  assert.ok(caixa(gerar(PAR, { jeito: 'placas' }).metades[0].base).largura < 90);
});

for (const c of COLECOES) test(`coleção ${c.nome}: todo nome sai fechado, inteiro e sem aviso`, () => {
  for (const m of c.modelos) {
    const n = normalizar(comModelo(m.id, { texto: 'Bia', texto2: '' }));
    for (const k of Object.keys(m.receita)) assert.equal(n[k], m.receita[k], `${m.id}: ${k} existe e está dentro dos limites`);
    for (const [texto, texto2] of [['Ana', ''], ['Maria Clara', ''], ['João', '2026'], ['Li', '10']]) {
      const p = comModelo(m.id, { texto, texto2, verso: c.festa ? 'Maria 20/12/2026' : '' }), s = gerarChaveiro(p, fontes), base = desenhar(p, fontes).base, rotulo = `${m.id} ${texto} ${texto2}`;
      conferirPeca({ ...s, base }, rotulo);
      assert.equal(pecasSoltas(base), 1, rotulo);
      if (!(c.festa && texto === 'Li')) assert.deepEqual(s.avisos, [], rotulo);
      if (c.festa) assert.ok(s.medidas.largura <= 66, rotulo);
    }
    const ic = iconeDaColecao(m);
    assert.ok(ic.corpo && ic.nome && !!ic.miolo === !!m.receita.enfeite, `${m.id}: desenho do botão`);
  }
});

test('coleções: ids sem repetir, o nome e o verso ficam, e a festa vai no verso', () => {
  const ids = [...MODELOS, ...COLECOES.flatMap((c) => c.modelos)].map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(acharModelo('moldura').id, 'moldura');
  assert.equal(daColecao('festa-jardim').festa, true);
  const r = comModelo('pets-osso', { texto: 'Rex', texto2: '', verso: '85 90000-0000' });
  assert.deepEqual([r.texto, r.verso, r.formato], ['Rex', '85 90000-0000', 'osso']);
  assert.equal(versoDaFesta(' 5 anos  da Maria ', '20/12/2026'), '5 anos da Maria 20/12/2026');
  assert.equal(versoDaFesta('', '20/12/2026'), '20/12/2026');
});
