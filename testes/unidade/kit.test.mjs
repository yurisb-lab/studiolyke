// Balcão 4.12f: kit por criança (chaveiro + tag + lápis) e verso gravado; 4.12g: jeitos do nome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fontes, gerar, arestasRuins as ruinsDaParte } from '../ajuda/planos.mjs';
import { KIT } from '../../js/balcao/planos/kit.js';
import { TAG } from '../../js/balcao/planos/tag.js';
import { PLANOS } from '../../js/balcao/planos/lista.js';
import { listaDoLote, normalizarReceita } from '../../js/balcao/planos/comum.js';
import { gerarChaveiro, desenhar, fontesDoChaveiro } from '../../js/balcao/chaveiro.js';
import { desenharVerso, FONTE_VERSO, FUNDURA_VERSO } from '../../js/balcao/verso.js';
import { alturaDaTroca, analisarPlacas } from '../../js/balcao/avisos-placa.js';
import { montarMesa } from '../../js/base/lote.js';
import { area, subtrair, retangulo, caixa } from '../../js/base/formas2d.js';
import { volumeDe } from '../../js/base/extrudar.js';

const ruins = (m) => m.objetos.flatMap((o) => o.partes).reduce((n, p) => n + ruinsDaParte(m, p), 0);
const volume = (m) => m.objetos.flatMap((o) => o.partes).reduce((s, p) => s + volumeDe(m.posicoes, m.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos), 0);

test('o kit é o primeiro produto, em destaque', () => {
  assert.equal(PLANOS[0], KIT);
  assert.ok(KIT.destaque.includes('Chaveiro'));
  assert.equal(PLANOS.filter((p) => p.destaque).length, 1);
});

test('kit: três peças fechadas, com o nome, a mesma altura de troca e as mesmas cores', () => {
  const r = gerar(KIT, { texto: 'Mariana', turma: '2º ano', telefone: '85 90000-0000', contorno: 'duplo', enfeite: 'coracao' });
  assert.deepEqual(r.pecas.map((p) => p.peca), ['Chaveiro', 'Tag', 'Nome no lápis']);
  assert.equal(ruins(r.malha), 0);
  for (const p of r.pecas) {
    assert.equal(alturaDaTroca(p.malha), 3, p.peca);
    assert.ok(p.malha.objetos[0].nome.includes('Mariana'), p.malha.objetos[0].nome);
    assert.deepEqual([...new Set(p.malha.objetos[0].partes.map((x) => x.extrusora))].sort(), [1, 3, 4], p.peca);
  }
  assert.deepEqual(r.avisos, []);
});

test('kit: escolhe as peças, e sem nenhuma explica', () => {
  assert.deepEqual(gerar(KIT, { fazTag: false, fazPingente: true }).pecas.map((p) => p.peca), ['Chaveiro', 'Nome no lápis', 'Pingente']);
  assert.throws(() => gerar(KIT, { fazTag: false, fazChaveiro: false, fazLapis: false }), /Marque pelo menos uma/);
  assert.throws(() => gerar(KIT, { texto: ' ' }), /nome da criança/);
});

test('kit: a turma toda sai sem aviso vermelho e uma troca de cor por placa', () => {
  const { itens } = listaDoLote('Ana; 1º A; 85 90000-0001\nJoão x2; 1º A\nMaximiliano', KIT.lote.campos);
  assert.deepEqual(itens.map((i) => i.qtd), [1, 2, 1]);
  const pecas = itens.flatMap((i) => KIT.gerar(normalizarReceita(KIT, i.valores), fontes).pecas.map((p) => ({ ...p, nome: i.nome })));
  const mesa = montarMesa(pecas, { porCor: true }), a = analisarPlacas(pecas, mesa.lugares);
  assert.equal(mesa.combinacoes, 1);
  assert.equal(a.nivel, 'verde');
});

test('kit: o telefone vai no verso (ou na frente da tag)', () => {
  const sem = gerar(KIT, { turma: '1º A' }), verso = gerar(KIT, { turma: '1º A', telefone: '85 90000-0000' }), frente = gerar(KIT, { turma: '1º A', telefone: '85 90000-0000', ondeTelefone: 'frente' });
  const menor = (a, b) => assert.ok(volume(a) < volume(b) - 1, `${volume(a)} ${volume(b)}`);
  menor(verso.pecas[0].malha, sem.pecas[0].malha);
  menor(verso.pecas[1].malha, sem.pecas[1].malha);
  assert.ok(Math.abs(volume(frente.pecas[0].malha) - volume(sem.pecas[0].malha)) < 0.01, 'na frente, o chaveiro fica liso atrás');
  assert.deepEqual(KIT.fontesExtras(normalizarReceita(KIT, { telefone: '1' })), [FONTE_VERSO]);
});

test('verso: rebaixo de 0,6 mm espelhado, dentro da peça, com 1 mm até a beirada', () => {
  const base = retangulo(-40, -15, 40, 15), v = desenharVerso(base, '85 90000-0000', fontes, 3);
  assert.ok(v.altura >= 3 && v.altura <= 7);
  const c = caixa(v.forma);
  assert.ok(c.x0 > -39.1 && c.x1 < 39.1 && c.y0 > -14.1 && c.y1 < 14.1);
  assert.equal(area(subtrair(v.forma, base)), 0);
  // o "8" vem primeiro: lido por trás (x ao contrário), fica no lado direito do desenho
  const um = desenharVerso(base, 'L.....', fontes, 3).forma, cu = caixa(um), direita = area(subtrair(um, retangulo(cu.x0 - 1, -99, (cu.x0 + cu.x1) / 2, 99)));
  assert.ok(direita > area(um) * 0.6, 'espelhado');
});

test('verso: base fina, peça pequena e letra que não existe explicam', () => {
  assert.match(desenharVerso(retangulo(0, 0, 60, 20), 'Oi', fontes, 1.2).avisos[0], /precisa de 1,4 mm/);
  assert.match(desenharVerso(retangulo(0, 0, 8, 6), 'Aniversário da Mariana', fontes, 3).avisos[0], /não coube/);
  assert.deepEqual(desenharVerso(retangulo(0, 0, 60, 20), '  ', fontes, 3).forma, []);
});

for (const estilo of ['relevo', 'embutido', 'mesa']) test(`chaveiro ${estilo} com verso: malha fechada e volume menor`, () => {
  const r = { texto: 'Ana', fonte: 'lilitaone', estilo, furo: 'esquerda' }, com = gerarChaveiro({ ...r, verso: '20/12/2026' }, fontes), sem = gerarChaveiro(r, fontes);
  assert.equal(ruins(com.malha), 0);
  assert.ok(com.verso.altura >= 2.6);
  assert.ok(volume(com.malha) < volume(sem.malha));
  assert.ok(fontesDoChaveiro({ ...r, verso: 'x' }).includes(FONTE_VERSO) && !fontesDoChaveiro(r).includes(FONTE_VERSO));
});

test('tag com verso: fechada, e o fundo só muda nos primeiros 0,6 mm', () => {
  const a = gerar(TAG, { verso: '85 90000-0000' }), b = gerar(TAG);
  assert.equal(ruins(a.malha), 0);
  assert.ok(volume(b.malha) - volume(a.malha) < 82 * 38 * FUNDURA_VERSO);
});

test('jeitos do nome: inicial grande, letras dançando e em arco saem fechados e presos', () => {
  const base = { texto: 'Mariana', fonte: 'lilitaone', altura: 14 }, reto = caixa(desenhar(base, fontes).letras);
  for (const jeitoNome of ['inicial', 'danca', 'arco']) for (const furo of ['esquerda', 'direita', 'cima', 'meio']) {
    const g = gerarChaveiro({ ...base, jeitoNome, furo, contorno: 'duplo', enfeite: 'coracao', posEnfeite: 'lados' }, fontes);
    assert.equal(ruins(g.malha), 0, `${jeitoNome} ${furo}`);
    assert.deepEqual(g.avisos, [], `${jeitoNome} ${furo}`);
  }
  assert.ok(caixa(desenhar({ ...base, jeitoNome: 'arco' }, fontes).letras).altura > reto.altura * 1.3);
  assert.ok(caixa(desenhar({ ...base, jeitoNome: 'inicial' }, fontes).letras).altura > reto.altura * 1.4);
  assert.deepEqual(caixa(desenhar({ ...base, jeitoNome: 'nada' }, fontes).letras), reto, 'jeito que não existe = numa linha');
});
