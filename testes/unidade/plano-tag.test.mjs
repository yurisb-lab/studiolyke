// Balcão, bloco A: letras (fonte e espaço, geral e por palavra), base comum e tag de mochila.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerar, fontes, conferirPeca, noAr, grupo } from '../ajuda/planos.mjs';
import { caixa, area, subtrair, inflar, pecasSoltas, retangulo, unir } from '../../js/base/formas2d.js';
import { linhaDeTexto, normalizarGrupo, grupoPadrao, ajusteDaPalavra, fontesDoGrupo } from '../../js/balcao/planos/letras.js';
import { listaDoLote, normalizarReceita, ligar } from '../../js/balcao/planos/comum.js';
import { TAG } from '../../js/balcao/planos/tag.js';
import { montarMesa } from '../../js/balcao/lote.js';

const g = (x = {}) => normalizarGrupo(x, grupoPadrao('titanone'));
const largura = (x, texto = 'Maria Flor') => caixa(linhaDeTexto(fontes, g(x), 'texto', texto, 20).forma).largura;

test('espaço entre letras e entre palavras: geral, para mais e para menos', () => {
  const normal = largura();
  // 8 vãos entre letras (4 em Maria, 3 em Flor) e o vão das palavras cresce junto
  assert.ok(Math.abs(largura({ letras: 10 }) - normal - 8 * 2) < 0.1, 'cada vão ganha 10% de 20 mm');
  assert.ok(largura({ letras: -5 }) < normal);
  assert.ok(Math.abs(largura({ palavras: 50 }) - normal - 10) < 0.1, 'só o vão das palavras');
  assert.ok(Math.abs(largura({ palavras: 50 }, 'Maria') - largura({}, 'Maria')) < 1e-6, 'uma palavra só não muda');
});

test('fonte e espaço por palavra; a que não foi mexida segue o geral', () => {
  const x = g({ letras: 5, porPalavra: true, itens: { 'texto:1': { fonte: 'pacifico', letras: 0 } } });
  assert.deepEqual(ajusteDaPalavra(x, 'texto', 0), { fonte: 'titanone', letras: 5 });
  assert.deepEqual(ajusteDaPalavra(x, 'texto', 1), { fonte: 'pacifico', letras: 0 });
  assert.deepEqual(fontesDoGrupo(x), ['titanone', 'pacifico']);
  const mista = linhaDeTexto(fontes, x, 'texto', 'Maria Flor', 20).forma;
  const igual = linhaDeTexto(fontes, g({ letras: 5 }), 'texto', 'Maria Flor', 20).forma;
  const maria = retangulo(-1, -30, largura({ letras: 5 }, 'Maria') + 0.5, 60);
  assert.ok(area(subtrair(mista, maria)) > 0 && Math.abs(area(mista) - area(igual)) > 1, 'só a segunda mudou');
  // desligado, o ajuste por palavra não vale (mas fica guardado)
  assert.deepEqual(ajusteDaPalavra({ ...x, porPalavra: false }, 'texto', 1), { fonte: 'titanone', letras: 5 });
});

test('cursiva espaçada avisa; letra que a fonte não tem avisa; valores estranhos voltam', () => {
  assert.match(linhaDeTexto(fontes, g({ fonte: 'pacifico', letras: 20 }), 'texto', 'Ana', 20).avisos[0], /se desligam/);
  assert.equal(linhaDeTexto(fontes, g({ fonte: 'pacifico' }), 'texto', 'Ana', 20).avisos.length, 0);
  assert.match(linhaDeTexto(fontes, g(), 'texto', 'Ana 漢', 20).avisos[0], /não tem: 漢/);
  const x = g({ fonte: 'nao-existe', letras: 999, palavras: 'abc', itens: { 'texto:0': { fonte: 'x' }, '__proto__': 1, 'texto:1': { letras: -99 } } });
  assert.deepEqual([x.fonte, x.letras, x.palavras], ['titanone', 60, 0]);
  assert.deepEqual(x.itens, { 'texto:1': { fonte: '', letras: -20 } });
});

test('ligar: junta pedaços soltos e engrossa ponte fina', () => {
  const dois = unir(retangulo(0, 0, 10, 10), retangulo(15, 0, 25, 10));
  assert.equal(pecasSoltas(unir(dois, ligar(dois))), 1);
  const ponte = unir(retangulo(0, 0, 10, 10), retangulo(10, 4.8, 15, 5.2), retangulo(15, 0, 25, 10));
  assert.ok(ligar(ponte).length > 0, 'ponte de 0,4 mm ganha reforço');
  assert.equal(ligar(retangulo(0, 0, 10, 10)).length, 0, 'peça inteira não ganha nada');
});

test('lista da turma: três campos por criança, limite de 60', () => {
  const { itens } = listaDoLote('Maria; 2º ano B; 85 90000-0000\n\nJoão ;\n Ana\n;sem nome', TAG.lote.campos);
  assert.deepEqual(itens.map((i) => i.valores), [
    { texto: 'Maria', texto2: '2º ano B', texto3: '85 90000-0000' }, { texto: 'João', texto2: '' }, { texto: 'Ana' },
  ]);
  assert.equal(listaDoLote('Ana, João, Bia', ['texto']).itens.length, 3);
  const cheia = listaDoLote(Array.from({ length: 65 }, (_, i) => `N${i}`).join('\n'), ['texto']);
  assert.deepEqual([cheia.itens.length, cheia.cortados], [60, 5]);
});

test('tag: medida pedida, texto dentro da borda, camadas e cores certas', () => {
  for (const [rotulo, muda] of [
    ['padrão', {}], ['três linhas', { texto3: '85 90000-0000' }], ['acentos', { texto: 'João Guilherme Araújo', enfeite: 'coroa' }],
    ['uma letra', { texto: 'É', texto2: '' }], ['furo redondo', { furo: 'redondo' }], ['sem furo nem borda', { furo: 'nenhum', aro: false }],
    ['pequena', { largura: 50, altura: 22, texto3: 'tel' }], ['espaçada', grupo('letras', { letras: 60, palavras: 150 })],
    ['apertada', grupo('letras', { letras: -20, palavras: -20 })],
    ['fontes misturadas', { texto: 'Ana Júlia', ...grupo('letras', { porPalavra: true, itens: { 'texto:1': { fonte: 'pacifico' }, 'texto2:0': { fonte: 'anton' } } }) }],
  ]) {
    const s = gerar(TAG, muda), r = normalizarReceita(TAG, muda);
    conferirPeca(s, rotulo);
    assert.ok(Math.abs(s.medidas.largura - r.largura) < 0.05 && Math.abs(s.medidas.altura - r.altura) < 0.05, rotulo);
    assert.ok(Math.abs(s.medidas.espessura - 4) < 1e-4);
    assert.ok(noAr(s.letras, inflar(s.base, -1)) < 0.01, `${rotulo}: letras longe da beirada e do rasgo`);
  }
  assert.deepEqual(gerar(TAG, { enfeite: 'flor' }).malha.objetos[0].partes.map((p) => [p.nome, p.extrusora]), [['Base', 1], ['Letras', 4], ['Borda', 4], ['Enfeite', 4]]);
});

test('tag: fita, texto miúdo e nome vazio', () => {
  const furo = (muda) => { const s = gerar(TAG, muda); return caixa(subtrair(retangulo(-39, -17, 39, 17), s.base)); };
  const c = furo({ fita: 12 });
  assert.ok(Math.abs(c.altura - 13) < 0.1 && Math.abs(c.largura - 4.4) < 0.1, 'rasgo de 13 × 4,4 mm para a fita de 12');
  assert.ok(gerar(TAG, { fita: 30, altura: 24 }).avisos.some((a) => /baixa para uma fita/.test(a)));
  assert.ok(gerar(TAG, { texto3: 'Maria Aparecida da Silva Sauro 99999' }).avisos.some((a) => /difíceis de ler/.test(a)));
  assert.throws(() => gerar(TAG, { texto: '  ' }), /Digite o nome/);
});

test('turma nas placas da A1', () => {
  const { itens } = listaDoLote('Ana; 1º A\nJoão; 1º A\nBia; 2º B\nCaio; 2º B\nDavi; 2º B\nEva; 2º B\nFlor; 2º B\nGil; 2º B\nHugo; 2º B\nIsa; 2º B\nJade; 2º B\nLia; 2º B\nMel; 2º B', TAG.lote.campos);
  const { malha, placas, grandes } = montarMesa(itens.map((i) => ({ malha: gerar(TAG, i.valores).malha })));
  assert.equal(malha.objetos.length, 13);
  assert.equal(grandes.length, 0);
  assert.equal(placas, 2, '10 por placa (2 colunas × 5)');
  assert.equal(malha.objetos[1].nome, 'Tag João');
});
