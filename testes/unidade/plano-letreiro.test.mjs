// Balcão, bloco A3: letra grande + nome (variações, peça única, contorno e pé).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerar, conferirPeca, noAr, grupo } from '../ajuda/planos.mjs';
import { caixa } from '../../js/base/formas2d.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { normalizarReceita } from '../../js/balcao/planos/comum.js';
import { LETREIRO, partesDoNome, trocar } from '../../js/balcao/planos/letreiro.js';

const receita = (x) => normalizarReceita(LETREIRO, x);

test('variações: o que vai atrás e na frente', () => {
  const de = (x) => { const p = partesDoNome(receita(x)); return [p.atras, p.frente, p.variacao]; };
  assert.deepEqual(de({}), ['Maria', 'Flor', 'primeira']);
  assert.deepEqual(de({ variacao: 'resto' }), ['Flor', 'Maria', 'resto']);
  assert.deepEqual(de({ variacao: 'inicial' }), ['M', 'Maria Flor', 'inicial']);
  assert.deepEqual(de({ texto: 'Élida', variacao: 'resto' }), ['É', 'Élida', 'inicial'], 'uma palavra só: inicial');
  assert.deepEqual(de({ texto: 'Maria Clara Souza' }), ['Maria', 'Clara Souza', 'primeira']);
  assert.deepEqual(de({ variacao: 'livre', atras: 'LAR', frente: 'doce lar' }), ['LAR', 'doce lar', 'livre']);
});

test('botão Trocar e passar para "Escrever eu mesmo"', () => {
  const r = receita({});
  assert.equal(trocar(r).variacao, 'resto');
  assert.equal(trocar(trocar(r)).variacao, 'primeira');
  const l = LETREIRO.aoMudar({ ...r, variacao: 'livre' }, trocar(r));
  assert.deepEqual([l.atras, l.frente], ['Flor', 'Maria'], 'começa com o que estava na tela');
  assert.deepEqual([trocar(l).atras, trocar(l).frente], ['Maria', 'Flor']);
});

test('uma peça só, na largura pedida, sem nada no ar', () => {
  for (const [rotulo, muda] of [
    ['A', {}], ['B', { variacao: 'resto' }], ['C', { variacao: 'inicial' }], ['acentos', { texto: 'João Inês' }], ['cedilha', { texto: 'Conceição Íris' }],
    ['compridos', { texto: 'Maximiliano Guilherme' }], ['três palavras atrás', { texto: 'Ana Clara de Souza', variacao: 'resto' }], ['curto', { texto: 'Li Bo' }],
    ['minúsculas', { maiusculas: false }], ['sem contorno', { contorno: false }], ['pequeno', { largura: 60 }], ['máximo', { largura: 246 }],
    ['manual espaçado', { colar: false, ...grupo('atras', { letras: 60, palavras: 150 }) }], ['manual apertado', { colar: false, ...grupo('atras', { letras: -20 }) }],
    ['frente para fora', { sobe: 80, anda: 60 }], ['frente longe', { sobe: -80, anda: -60, tamanhoFrente: 15 }], ['frente enorme', { tamanhoFrente: 120 }],
    ['cursiva atrás', { grupos: { atras: { fonte: 'pacifico' }, frente: { fonte: 'anton', letras: 60 } } }],
    ['fontes por palavra', { texto: 'Rosa Maria Flor', ...grupo('frente', { porPalavra: true, itens: { 'frente:1': { fonte: 'lobster' } } }) }],
  ]) {
    const s = gerar(LETREIRO, muda), r = receita(muda);
    conferirPeca(s, rotulo);
    if (!s.avisos.some((a) => /passaria da mesa/.test(a))) assert.ok(Math.abs(caixa(s.fundo).largura - r.largura) < 1, `${rotulo}: ${caixa(s.fundo).largura.toFixed(1)} de ${r.largura}`);
    assert.ok(noAr(s.nome, s.fundo) < 0.01, `${rotulo}: a frente fica toda apoiada`);
  }
});

test('cores: três filamentos, e aviso quando a frente some', () => {
  assert.deepEqual(gerar(LETREIRO).malha.objetos[0].partes.map((p) => [p.nome, p.extrusora]), [['Atrás', 2], ['Contorno', 4], ['Frente', 1]]);
  assert.ok(gerar(LETREIRO, { filFrente: 4 }).avisos.some((a) => /mesma cor/.test(a)));
  assert.ok(gerar(LETREIRO, { colar: false, ...grupo('atras', { letras: 30 }) }).avisos.some((a) => /ligação baixa/.test(a)));
});

test('mesa: o trilho entra no rasgo do pé com a folga pedida', () => {
  for (const folga of [0.1, 0.15, 0.3]) for (const texto of ['Maria Flor', 'João Pedro', 'Ana']) {
    const s = gerar(LETREIRO, { texto, uso: 'mesa', folga });
    conferirPeca(s, `mesa ${texto}`);
    assert.equal(s.malha.objetos.length, 2);
    assert.deepEqual(s.malha.objetos[1].partes[0].nome, 'Pé');
    // o que entra no rasgo são os 8 mm de baixo do letreiro
    const c = caixa(s.base);
    const trilho = caixa(s.base.map((p) => p.filter((v) => v.y / 1000 < c.y0 + 7.9)).filter((p) => p.length));
    assert.ok(Math.abs(s.pe.vao.largura - trilho.largura - 2 * folga) < 0.1, `${texto}: largura ${s.pe.vao.largura.toFixed(2)} para ${trilho.largura.toFixed(2)}`);
    assert.ok(Math.abs(s.pe.vao.fundo - 4 - 2 * folga) < 1e-6, 'espessura de trás + folga');
    const t = caixaDaMalha(s.malha);
    assert.ok(s.placas > 1 || t.max[0] - t.min[0] <= 246.5, 'cabe na placa');
  }
});
