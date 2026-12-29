// Balcão 4.11h, etapa 3: o Redondo vazado, o Chaveiro escolar e os modelos do lápis.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gerar, conferirPeca, noAr, fontes } from '../ajuda/planos.mjs';
import { REDONDO } from '../../js/balcao/planos/redondo.js';
import { ESCOLAR } from '../../js/balcao/planos/escolar.js';
import { LAPIS } from '../../js/balcao/planos/lapis.js';
import { serveNoKit } from '../../js/balcao/planos/kit.js';
import '../../js/balcao/planos/lista.js';
import { ENFEITES } from '../../js/balcao/enfeites.js';
import { normalizarReceita } from '../../js/balcao/planos/comum.js';
import { area, caixa, circulo, inflar, intersecao, partesFinas, pecasSoltas, separar, subtrair, unir } from '../../js/base/formas2d.js';

const perto = (a, b, folga, o) => assert.ok(Math.abs(a - b) <= folga, `${o}: ${a} e ${b}`);

test('redondo: as medidas do arquivo e os 12 desenhos dele', () => {
  const r = gerar(REDONDO, { texto: 'Vera' });
  perto(r.medidas.largura, 54, 0.05, 'diâmetro');
  perto(r.medidas.espessura, 3.6, 1e-4, 'espessura');
  perto(r.alturaNome, 10.3, 0.01, 'letras');
  assert.deepEqual([r.malha.objetos[0].partes.length, r.avisos], [1, []]);
  for (const id of ['coracao', 'estrela', 'lua', 'nuvem', 'raio', 'gota', 'casa', 'arvore', 'seta', 'losango', 'coroa']) assert.ok(ENFEITES.some((e) => e.id === id), id);
  assert.equal(normalizarReceita(REDONDO, { enfeite: 'nenhum' }).enfeite, 'nenhum');
});

test('redondo: todo desenho, com nome curto, acentuado e composto, sai inteiro e sem se encostar', () => {
  const nomes = ['Bia', 'João', 'Conceição', 'Maria Eduarda', 'Gabriela'];
  ['nenhum', ...ENFEITES.map((e) => e.id)].forEach((enfeite, i) => {
    for (const texto of [nomes[i % 5], nomes[(i + 2) % 5]]) {
      const r = gerar(REDONDO, { enfeite, texto }), o = `${enfeite}, ${texto}`;
      conferirPeca(r, o);
      assert.ok(area(subtrair(inflar(r.nome, 2.8), circulo(0, 0, 27))) < 0.01, `${o}: longe da beirada`);
      if (r.desenho.length) assert.ok(area(intersecao(inflar(r.desenho, 1.2), inflar(r.nome, 1.2))) < 0.01, `${o}: parede entre o desenho e o nome`);
      assert.ok(area(r.base) < area(circulo(0, 0, 27)) - 40, `${o}: vazou`);
    }
  });
});

test('redondo: nome composto em duas linhas, letra miúda avisa, com e sem furo, qualquer fonte', () => {
  const linhas = (r) => separar(inflar(r.nome, 0.9)).length, altura = (r) => caixa(r.nome).altura / r.alturaNome;
  assert.ok(altura(gerar(REDONDO, { texto: 'Maria Clara' })) > 1.8 && altura(gerar(REDONDO, { texto: 'Gabriela' })) < 1.2, `${linhas(gerar(REDONDO, {}))}`);
  assert.match(gerar(REDONDO, { texto: 'Maximiliano Augusto', tamanho: 40 }).avisos.join(), /pequenas para sair vazadas/);
  const furo = gerar(REDONDO, { enfeite: 'nenhum', texto: 'Hugo' }), sem = gerar(REDONDO, { enfeite: 'nenhum', texto: 'Hugo', furo: 'nenhum' });
  perto(area(sem.base) - area(furo.base), Math.PI * 4, 0.1, 'o furo');
  for (const fonte of ['fredoka', 'pacifico', 'keaniaone']) conferirPeca(gerar(REDONDO, { texto: 'Joaquim', maiusculas: false, grupos: { letras: { fonte } } }), fonte);
  assert.throws(() => gerar(REDONDO, { texto: ' ' }), /Digite o nome/);
});

const cores = (r) => Object.values(r.cores);

test('escolar: as medidas do arquivo, uma parte por cor, sem uma cor entrar na outra', () => {
  const r = gerar(ESCOLAR, { texto: 'Jessica' });
  assert.ok(r.medidas.largura > 98 && r.medidas.largura < 118, `comprimento ${r.medidas.largura}`);
  perto(r.medidas.espessura, 2.8, 1e-4, 'espessura');
  assert.deepEqual(r.malha.objetos[0].partes.map((p) => [p.nome, p.extrusora]), [['Fundo', 1], ['Nome e detalhes', 4], ['Régua', 2], ['Desenhos', 3]]);
  const [a, b, c] = cores(r);
  for (const [x, y] of [[a, b], [a, c], [b, c]]) assert.ok(area(intersecao(x, y)) < 0.02);
  for (const f of cores(r)) assert.ok(noAr(f, r.topo) < 0.02 && noAr(f, r.base) < 0.02);
});

test('escolar: a régua e o porta-lápis acompanham o nome; inteiro com acento, minúscula, enfeite e sem argola', () => {
  const casos = [['Ana'], ['João'], ['Jéssica'], ['Maria Eduarda'], ['Jorge', { maiusculas: false }], ['Bia', { altura: 16, enfeite: 'coroa' }], ['Íris', { furo: 'nenhum' }], ['Zoé', { enfeite: 'nenhum', diametroFuro: 8 }], ['Li', { altura: 9, enfeite: 'joaninha' }]];
  const larguras = casos.map(([texto, x = {}]) => {
    const r = gerar(ESCOLAR, { texto, ...x });
    conferirPeca(r, texto);
    // o nome inteiro aparece (o enfeite pode encostar na beirinha de uma letra)
    assert.ok(area(subtrair(r.nome, r.cores.claro)) < area(r.nome) * 0.05, `${texto}: nome coberto`);
    assert.deepEqual(r.avisos, [], texto);
    return r.medidas.largura;
  });
  assert.ok(larguras[3] > larguras[2] + 40 && larguras[2] > larguras[0] + 25, larguras.map(Math.round).join());
});

test('escolar: os risquinhos ficam sempre na mesma distância', () => {
  for (const texto of ['Ana', 'Maria Eduarda']) {
    const r = gerar(ESCOLAR, { texto }), c = caixa(r.topo), y = c.y0 + 4.2; // perto de cima da régua, onde todo risco passa
    const xs = [];
    for (const f of separar(intersecao(r.cores.regua, [[[c.x0, y], [c.x1, y], [c.x1, y + 0.05], [c.x0, y + 0.05]].map(([a, b]) => ({ x: Math.round(a * 1000), y: Math.round(b * 1000) }))]))) xs.push(caixa(f));
    xs.sort((a, b) => a.x0 - b.x0);
    const passos = xs.slice(1).map((q, i) => q.x0 - xs[i].x0).filter((d) => d < 2);
    assert.ok(passos.length > 10, `${texto}: ${passos.length}`);
    // (o primeiro e o último pedaço são cortados pelo caderno e pelo porta-lápis)
    for (const d of passos.slice(1, -1)) perto(d, 1.35, 0.01, texto);
  }
});

test('escolar: comprido encolhe para a mesa, demais explica; telefone no verso; entra no kit', () => {
  const r = gerar(ESCOLAR, { texto: 'Maximiliano Augusto Pereira', altura: 14 });
  assert.ok(r.medidas.largura <= 246.1 && r.escala < 1);
  assert.match(r.avisos.join(), /caber na mesa/);
  assert.throws(() => gerar(ESCOLAR, { texto: 'Maximiliano Augusto Pereira de Albuquerque Neto', altura: 24 }), /comprido demais/);
  const v = gerar(ESCOLAR, { texto: 'Ana', verso: '85 90000-0000' });
  conferirPeca(v, 'verso');
  assert.deepEqual(v.avisos, []);
  assert.ok(ESCOLAR.fontesExtras(v.receita || normalizarReceita(ESCOLAR, { verso: 'x' })).length === 1);
  assert.ok(serveNoKit('escolar') && serveNoKit('redondo'));
  assert.equal(partesFinas(gerar(ESCOLAR, { texto: 'Ana' }).cores.capa, 0.4).length, 0, 'desenho sem traço que o bico não faz');
});

test('lápis: os modelos põem as medidas de cada jeito, e o que a pessoa mudou fica', () => {
  const r0 = normalizarReceita(LAPIS, { texto: 'Bia' }), p = LAPIS.acoes.ponteira(r0);
  assert.deepEqual([p.jeito, p.furo, p.altura, p.texto], ['baixo', 8.4, 21.5, 'Bia']);
  const d = LAPIS.acoes.deitada({ ...p, furo: 7.8 });
  assert.deepEqual([d.jeito, d.furo, d.grupos.letras.fonte], ['atravessa', 7.8, 'cherrybombone']);
  assert.equal(LAPIS.acoes.anel(LAPIS.acoes.ponteira(r0)).furo, 7.4);
  assert.equal(LAPIS.acoes.ponteira(normalizarReceita(LAPIS, { fazer: 'teste' })).fazer, 'nomes');
  assert.ok(fontes.has('sairastencilone') && pecasSoltas(unir(gerar(LAPIS, {}).base)) === 1);
});
