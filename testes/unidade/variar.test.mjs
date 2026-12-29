// Balcão 4.12b: "Variar tudo", copiar o visual, nome empilhado e comprimento máximo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fontes, arestasRuins as ruinsDaParte } from '../ajuda/planos.mjs';
import { normalizar, gerarChaveiro } from '../../js/balcao/chaveiro.js';
import { CHAVEIRO_PADRAO, SLOTS } from '../../js/balcao/padroes.js';
import { receitasDosNomes } from '../../js/balcao/visual-dos-nomes.js';
import { variarTudo, copiarVisual, ESTILOS, O_QUE_VARIA, fontesDoEstilo } from '../../js/balcao/variar.js';
import { analisarPlacas, alturaDaTroca } from '../../js/balcao/avisos-placa.js';
import { montarMesa } from '../../js/base/lote.js';

const arestasRuins = (m) => m.objetos.flatMap((o) => o.partes).reduce((n, p) => n + ruinsDaParte(m, p), 0);
const LISTA = ['Ana', 'João', 'Maria Clara', 'Pedro', 'Luísa', 'Rafael', 'Bia', 'Davi', 'Maximiliano', 'Eva'];
const PARTES = [{ k: 'filBase' }, { k: 'filDetalhe' }, { k: 'filLetras', sobre: 'filBase' }];
const TUDO = O_QUE_VARIA.map((x) => x.id);
const receita = normalizar(CHAVEIRO_PADRAO);
const nomes = LISTA.map((texto) => ({ chave: texto.toLowerCase(), texto, texto2: '' }));
const variar = (muda = {}) => variarTudo({ nomes, receita, oque: TUDO, partes: PARTES, slots: SLOTS, atuais: { fontes: {}, cores: {}, visuais: {} }, ...muda });

test('todos os estilos: peças fechadas, sem aviso, mesma altura e até 4 combinações', () => {
  for (const estilo of ESTILOS.map((e) => e.id)) for (const vez of [0, 7]) {
    const v = variar({ estilo, vez }), r = normalizar({ ...receita, fontesNomes: v.fontes, coresNomes: v.cores, visuaisNomes: v.visuais });
    const pecas = receitasDosNomes(r, LISTA).map((x) => ({ nome: x.nome, ...gerarChaveiro(x.receita, fontes) }));
    for (const p of pecas) {
      assert.deepEqual(p.avisos, [], `${estilo} ${vez} ${p.nome} ${p.receita.fonte} ${p.receita.formato}`);
      assert.equal(arestasRuins(p.malha), 0, `${estilo} ${p.nome}`);
      assert.equal(alturaDaTroca(p.malha), 3);
    }
    assert.ok(new Set(Object.values(v.cores).map((c) => JSON.stringify(c))).size <= 4);
    for (const c of Object.values(v.cores)) assert.ok(!Object.values(c).includes(receita.filDetalhe), 'a terceira cor fica só no contorno');
    const mesa = montarMesa(pecas, { porCor: true });
    assert.ok(mesa.placas <= 4);
    assert.notEqual(analisarPlacas(pecas, mesa.lugares).nivel, 'vermelho');
  }
});

test('a mesma vez dá o mesmo sorteio; outra vez, outro', () => {
  assert.deepEqual(variar({ vez: 3 }), variar({ vez: 3 }));
  assert.notDeepEqual(variar({ vez: 3 }), variar({ vez: 4 }));
  assert.equal(new Set(Object.values(variar({ vez: 1 }).fontes)).size, LISTA.length, 'ninguém repete a fonte');
});

test('cadeado, um só e só o que está marcado', () => {
  const a = variar({ vez: 1 }), b = variar({ vez: 2, atuais: a, travados: ['ana', 'bia'] });
  for (const k of ['ana', 'bia']) assert.deepEqual([b.fontes[k], b.cores[k], b.visuais[k]], [a.fontes[k], a.cores[k], a.visuais[k]]);
  assert.notDeepEqual(b.fontes, a.fontes);
  const c = variar({ vez: 5, atuais: a, quais: ['pedro'] });
  for (const { chave: k } of nomes) if (k !== 'pedro') assert.deepEqual([c.fontes[k], c.visuais[k]], [a.fontes[k], a.visuais[k]]);
  assert.notEqual(c.fontes.pedro, a.fontes.pedro);
  assert.notEqual(c.visuais.pedro.contorno, a.visuais.pedro.contorno);
  const d = variar({ oque: ['fonte'] });
  assert.deepEqual([d.cores, d.visuais], [{}, {}]);
});

test('fonte fina fica de fora; coração e círculo só com nome curto', () => {
  assert.ok(!fontesDoEstilo('todos', 14).includes('cinzeldecorative') && fontesDoEstilo('todos', 14).includes('kaushan') && !fontesDoEstilo('todos', 10).includes('kaushan'));
  for (let vez = 0; vez < 30; vez++) for (const [k, v] of Object.entries(variar({ vez }).visuais)) {
    if (['circulo', 'coracao'].includes(v.formato)) assert.ok(k !== 'maximiliano', `${k} no ${v.formato}`);
    if (k === 'maria clara' && ['circulo', 'coracao'].includes(v.formato)) assert.equal(v.jeitoNome, 'empilhado');
  }
});

test('copiar o visual: leva o que ele tem de próprio, e tira o que ele não tem', () => {
  const x = { fontes: { ana: 'anton', bia: 'chewy' }, cores: { bia: { filBase: 2 } }, visuais: { ana: { formato: 'nuvem' } } };
  assert.deepEqual(copiarVisual('ana', ['bia', 'caio'], x), { fontes: { ana: 'anton', bia: 'anton', caio: 'anton' }, cores: {}, visuais: { ana: { formato: 'nuvem' }, bia: { formato: 'nuvem' }, caio: { formato: 'nuvem' } } });
});

test('empilhado: "Maria Clara" em duas linhas iguais, e o círculo fica bem menor', () => {
  const g = (muda) => gerarChaveiro({ ...CHAVEIRO_PADRAO, fonte: 'lilitaone', texto: 'Maria Clara', formato: 'circulo', ...muda }, fontes);
  const linha = g({}), pilha = g({ jeitoNome: 'empilhado' });
  assert.ok(pilha.medidas.altura < linha.medidas.altura * 0.75);
  assert.equal(arestasRuins(pilha.malha), 0);
  assert.equal(pilha.receita.texto, 'Maria Clara');
  assert.equal(g({ texto: 'Ana', jeitoNome: 'empilhado' }).medidas.altura, g({ texto: 'Ana' }).medidas.altura);
});

test('comprimento máximo: só o nome comprido encolhe', () => {
  const g = (texto, maximo) => gerarChaveiro({ ...CHAVEIRO_PADRAO, texto, maximo }, fontes).medidas;
  assert.ok(Math.abs(g('Maximiliano', 70).largura - 70) < 0.3);
  assert.equal(g('Ana', 70).largura, g('Ana', 0).largura);
});
