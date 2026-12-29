// Etapa 4.7b: a letra do nome virada chaveiro (contorno, nome dentro, nome atravessado) e as
// quatro cores livres do AMS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, gerar, conferirPeca, noAr, trocando } from '../ajuda/planos.mjs';
import { area, subtrair, intersecao, inflar, circulo, caixa, separar, unir } from '../../js/base/formas2d.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { SLOTS_AMS } from '../../js/base/filamentos-ams.js';
import { INICIAL } from '../../js/balcao/planos/inicial.js';
import { TAG } from '../../js/balcao/planos/tag.js';
import { inicialDe } from '../../js/balcao/planos/pecas-de-letra.js';
import { normalizarReceita, listaDoLote, ErroPlano } from '../../js/balcao/planos/comum.js';
import { CORES_PRONTAS, normalizarCores, slotsDasCores, nomeDaCorLivre } from '../../js/balcao/cores-livres.js';

const nomes = (s) => s.malha.objetos[0].partes.map((p) => `${p.nome}:${p.extrusora}`).join('|');
const letra = (fonte, mais = {}) => ({ grupos: { letra: { fonte }, ...mais } });
/** A letra cheia, sem o vazado do nome. */
const unirTudo = (s) => unir(s.base, s.nome);
const LETRAS = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZÁÇÊÕ8');

test('a inicial sai do nome: maiúscula, com acento, e a digitada vale mais', () => {
  assert.deepEqual(['maria flor', '  érica', '"Ana"', '3 anos', '♥', ''].map(inicialDe), ['M', 'É', 'A', '3', '', '']);
  const r = normalizarReceita(INICIAL, { texto: 'Maria' });
  assert.equal(INICIAL.textoDe(r, 'letra'), 'M');
  assert.equal(INICIAL.textoDe({ ...r, letra: 'F' }, 'letra'), 'F');
  assert.equal(INICIAL.rotulo(r), 'Maria');
  assert.equal(INICIAL.rotulo({ ...r, letra: 'F' }), 'F de Maria');
});

test('com contorno: o alfabeto inteiro sai fechado, inteiro e apoiado', () => {
  for (const l of LETRAS) for (const fonte of ['dynapuff', 'modak']) {
    const s = gerar(INICIAL, { letra: l, brilho: true, ...letra(fonte) });
    conferirPeca(s, `${l} em ${fonte}`);
    assert.equal(nomes(s), 'Base:4|Letra:2');
    assert.ok(noAr(s.letra, s.base) < 0.05, `${l} em ${fonte}: letra apoiada na base`);
    assert.ok(area(intersecao(circulo(s.furo.x, s.furo.y, s.furo.r - 0.05), s.base)) < 0.01, `${l}: furo livre`);
    assert.ok(area(subtrair(circulo(s.furo.x, s.furo.y, s.furo.r + 1.2), s.base)) <= area(circulo(0, 0, s.furo.r)) + 0.3, `${l}: parede do furo`);
  }
});

test('miolo: aberto atravessa a base; o desenho sai na cor da base, com parede em volta', () => {
  const aberto = gerar(INICIAL, { texto: 'Bia', ...letra('titanone') });
  assert.equal(aberto.buracos.length, 2);
  assert.equal(area(intersecao(aberto.buracos, aberto.base)), 0);
  const fechado = gerar(INICIAL, { texto: 'Bia', miolo: 'fechado', ...letra('titanone') });
  assert.equal(fechado.buracos.length, 0);
  for (const miolo of ['coracao', 'estrela', 'flor']) for (const l of ['A', 'B', 'D', 'O', 'P', 'Q', 'R']) {
    const s = gerar(INICIAL, { letra: l, miolo, ...letra('chango') });
    conferirPeca(s, `${l} com ${miolo}`);
    const buracos = s.letra.filter((c) => area([c]) > 0).length;
    assert.ok(buracos >= 1 && s.avisos.length === 0, `${l} com ${miolo}: ${s.avisos}`);
  }
  assert.match(gerar(INICIAL, { letra: 'C', miolo: 'coracao' }).avisos.join(), /não tem miolo/);
});

test('nome dentro: cabe nas 26 letras, sem sair da letra nem encostar no furo', () => {
  for (const texto of ['Ana', 'Gabriela']) for (const l of LETRAS) {
    const s = gerar(INICIAL, { jeito: 'dentro', furo: 'letra', letra: l, texto, ...letra('fredoka') });
    conferirPeca(s, `${texto} no ${l}`);
    assert.equal(nomes(s), 'Letra:2|Nome:4');
    assert.ok(noAr(s.nome, s.base) < 0.01, `${texto} no ${l}: nome dentro da letra`);
    assert.ok(noAr(inflar(s.nome, 0.9), s.base) < 1.5, `${texto} no ${l}: margem até a beirada`);
    assert.ok(s.alturaNome >= 3.5 || s.avisos.some((a) => /pequeno/.test(a)), `${texto} no ${l}: ${s.alturaNome}`);
  }
  const g = gerar(INICIAL, { jeito: 'dentro', furo: 'letra', ...letra('fredoka') });
  assert.ok(g.emArco && g.alturaNome > 6, 'Gabriela no G acompanha a curva');
  assert.ok(!gerar(INICIAL, { jeito: 'dentro', furo: 'letra', ...letra('fredoka', { nome: { fonte: 'pacifico' } }) }).emArco, 'cursiva ligada não quebra em arco');
  assert.ok(gerar(INICIAL, { jeito: 'dentro', texto: 'Bartolomeu Henrique', altura: 30 }).avisos.some((a) => /pequeno/.test(a)));
});

test('nome atravessado: três camadas, o contorno segura o que passa da letra', () => {
  for (const texto of ['Martin', 'Júlia', 'Ana Clara']) for (const furo of ['argola', 'meio', 'nenhum']) {
    const s = gerar(INICIAL, { jeito: 'atravessado', texto, furo, grupos: { letra: { fonte: 'alfaslabone' }, nome: { fonte: 'pacifico' } } });
    conferirPeca(s, `${texto} ${furo}`);
    assert.equal(nomes(s), 'Letra:2|Contorno:3|Nome:4');
    assert.ok(noAr(s.nome, s.contorno) < 0.05 && noAr(s.contorno, s.base) < 0.05, `${texto}: nada no ar`);
    assert.equal(!!s.furo, furo !== 'nenhum');
    assert.ok(Math.abs(caixaDaMalha(s.malha).max[2] - 5.4) < 1e-4);
  }
  const pouco = caixa(gerar(INICIAL, { jeito: 'atravessado', larguraNome: 80, giro: 0 }).nome), muito = caixa(gerar(INICIAL, { jeito: 'atravessado', larguraNome: 140, giro: 0 }).nome);
  assert.ok(muito.largura > pouco.largura * 1.3);
});

test('trocar de jeito troca as fontes que ainda são as de antes, e só elas', () => {
  const r = normalizarReceita(INICIAL, {}), a = INICIAL.aoMudar({ ...r, jeito: 'atravessado' }, r);
  assert.deepEqual([a.grupos.letra.fonte, a.grupos.nome.fonte], ['alfaslabone', 'pacifico']);
  const minha = { ...r, grupos: { ...r.grupos, letra: { ...r.grupos.letra, fonte: 'bevan' } } };
  assert.equal(INICIAL.aoMudar({ ...minha, jeito: 'dentro' }, minha).grupos.letra.fonte, 'bevan');
  const d = INICIAL.aoMudar({ ...r, jeito: 'dentro' }, r);
  assert.equal(d.furo, 'letra');
  assert.equal(INICIAL.aoMudar({ ...d, jeito: 'contorno' }, d).furo, 'argola');
});

test('lote: cada nome com a própria inicial, ou com a letra escrita depois do ;', () => {
  const r = normalizarReceita(INICIAL, {}), { itens } = listaDoLote('Ana\nMaria; F', INICIAL.lote.campos);
  assert.deepEqual(itens.map((i) => INICIAL.textoDe({ ...r, ...i.valores }, 'letra')), ['A', 'F']);
});

test('erros claros', () => {
  assert.throws(() => gerar(INICIAL, { texto: '' }), ErroPlano);
  assert.throws(() => gerar(INICIAL, { jeito: 'dentro', texto: '', letra: 'A' }), /Digite o nome/);
  assert.throws(() => gerar(INICIAL, { altura: 150, letra: 'WWW' }), /passou da mesa/);
});

test('cores livres: quatro cores válidas, com nome, e só nos produtos livres', () => {
  assert.equal(CORES_PRONTAS.length, 24);
  assert.equal(new Set(CORES_PRONTAS.map((c) => c.cor)).size, 24);
  for (const c of CORES_PRONTAS) assert.equal(nomeDaCorLivre(c.cor), c.nome);
  assert.deepEqual(normalizarCores(null), SLOTS_AMS.map((s) => s.cor.toUpperCase()));
  assert.deepEqual(normalizarCores(['#ff0000', 'vermelho', 7, '#00FF00']).filter((_, i) => i % 3 === 0), ['#FF0000', '#00FF00']);
  assert.deepEqual(slotsDasCores(null).map((s) => s.nome), SLOTS_AMS.map((s) => s.nome));
  assert.deepEqual(normalizarReceita(INICIAL, { cores: ['#F2789F'] }).cores[0], '#F2789F');
  assert.equal(normalizarReceita(TAG, { cores: ['#F2789F'] }).cores, undefined);
});

test('nome vazado: atravessa a letra inteira, com os miolos presos e uma cor só', () => {
  for (const texto of ['Melissa', 'João', 'Otávio', 'Bia']) for (const l of LETRAS) {
    const s = gerar(INICIAL, trocando(INICIAL, 'jeito', 'vazado', { texto, letra: l })), rotulo = `${texto} no ${l}`;
    conferirPeca(s, rotulo);
    assert.equal(s.malha.objetos[0].partes.length, 1, `${rotulo}: uma cor`);
    assert.ok(area(s.nome) > 5 && area(intersecao(s.nome, s.base)) < 0.05, `${rotulo}: o nome está aberto`);
    assert.equal(separar(s.base).length, 1, `${rotulo}: nenhum miolo solto`);
    assert.ok(area(subtrair(inflar(s.nome, 0.8), inflar(unirTudo(s), 0.01))) < 0.05, `${rotulo}: longe da beirada e do furo`);
  }
});

test('nome vazado em fonte comum também segura os miolos; trocar o jeito troca as medidas de começo', () => {
  for (const fonte of ['titanone', 'fredoka', 'oswald', 'pacifico']) {
    const r = trocando(INICIAL, 'jeito', 'vazado', { texto: 'Boa Ada' });
    conferirPeca(gerar(INICIAL, { ...r, grupos: { ...r.grupos, nome: { ...r.grupos.nome, fonte } } }), fonte);
  }
  const v = trocando(INICIAL, 'jeito', 'vazado');
  assert.deepEqual([v.altura, v.grossura, v.tetoNome, v.furo, v.grupos.letra.fonte, v.grupos.nome.fonte], [48, 2.4, 6, 'letra', 'titanone', 'keaniaone']);
  const d = INICIAL.aoMudar({ ...v, jeito: 'dentro' }, v);
  assert.deepEqual([d.altura, d.grossura, d.tetoNome], [45, 4, 7.5]);
  assert.equal(INICIAL.aoMudar({ ...v, grossura: 3, jeito: 'dentro' }, { ...v, grossura: 3 }).grossura, 3);
});
