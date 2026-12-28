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
    ['letra larga', { larguraAtras: 180 }], ['letra estreita', { larguraAtras: 60 }], ['inicial larga', { variacao: 'inicial', larguraAtras: 180 }], ['larga e na mesa', { larguraAtras: 150, uso: 'mesa' }],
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

test('largura da letra de trás: só ela estica, e a largura total não muda', () => {
  const inicial = (larguraAtras) => gerar(LETREIRO, { variacao: 'inicial', larguraAtras });
  const [um, dois] = [inicial(100), inicial(140)];
  assert.ok(Math.abs(caixa(dois.grande).largura / caixa(um.grande).largura - 1.4) < 0.01, 'a inicial fica 40% mais larga');
  assert.ok(Math.abs(caixa(dois.grande).altura - caixa(um.grande).altura) < 0.1, 'na mesma altura');
  assert.ok(Math.abs(caixa(dois.nome).largura - caixa(um.nome).largura) < 0.1, 'o nome da frente não muda');
  const prop = (s) => caixa(s.grande).largura / caixa(s.grande).altura;
  const [normal, larga, fina] = [100, 150, 70].map((larguraAtras) => gerar(LETREIRO, { larguraAtras }));
  assert.ok(Math.abs(prop(larga) / prop(normal) - 1.5) < 0.01 && Math.abs(prop(fina) / prop(normal) - 0.7) < 0.01);
  assert.ok(caixa(larga.grande).altura < caixa(normal.grande).altura && caixa(fina.grande).altura > caixa(normal.grande).altura, 'palavra: mais larga fica mais baixa');
  const propNome = (s) => caixa(s.nome).largura / caixa(s.nome).altura;
  assert.ok(Math.abs(propNome(larga) - propNome(normal)) < 0.02, 'as letras da frente não são esticadas');
});

test('espessuras: cada camada com a sua, e a receita antiga igual', () => {
  const alturas = (s) => s.malha.objetos.flatMap((o) => o.partes.map((p) => {
    let a = Infinity, b = -Infinity;
    for (let i = p.primeiroTriangulo * 3; i < (p.primeiroTriangulo + p.numTriangulos) * 3; i++) { const z = s.malha.posicoes[s.malha.indices[i] * 3 + 2]; a = Math.min(a, z); b = Math.max(b, z); }
    return [p.nome, +a.toFixed(2), +b.toFixed(2)];
  }));
  const muda = { base: 10, relevoContorno: 2, relevo: 3, fundoPe: 5, uso: 'mesa' };
  const s = gerar(LETREIRO, muda);
  conferirPeca(s, 'grosso');
  assert.deepEqual(alturas(s), [['Atrás', 0, 10], ['Contorno', 10, 12], ['Frente', 12, 15], ['Pé', 0, 13]]);
  assert.ok(Math.abs(s.pe.vao.fundo - 10 - 2 * receita(muda).folga) < 1e-6, 'o rasgo do pé acompanha a espessura');
  assert.deepEqual(alturas(gerar(LETREIRO, { ...muda, uso: 'parede', contorno: false })), [['Atrás', 0, 10], ['Frente', 10, 13]]);
  // guardado de antes da v0.0.23: um número só para o contorno e o nome
  assert.deepEqual(alturas(gerar(LETREIRO, { base: 5, relevo: 2 })), [['Atrás', 0, 5], ['Contorno', 5, 7], ['Frente', 7, 9]]);
  assert.equal(receita({}).relevoContorno, 1.2);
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
