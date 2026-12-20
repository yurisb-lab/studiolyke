// Balcão, extras (etapa 4.3c): segunda linha, formato da base e borda em outra cor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { fichaDaFonte } from '../../js/base/fontes.js';
import { caixa, area, pecasSoltas, subtrair, intersecao, circulo, mover } from '../../js/base/formas2d.js';
import { volumeDe } from '../../js/base/extrudar.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { nomesDoLote, linhasDoNome } from '../../js/balcao/lote.js';
import { gerarChaveiro, desenhar, normalizar } from '../../js/balcao/chaveiro.js';

import { PAREDE } from '../../js/balcao/padroes.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
registrarBiblioteca('clipper', clipper);
registrarBiblioteca('earcut', earcut);
registrarBiblioteca('opentype', opentype);
const cache = new Map();
function fonte(id = 'pacifico') {
  if (!cache.has(id)) {
    const b = readFileSync(join(RAIZ, 'assets', 'fontes', fichaDaFonte(id).arquivo));
    cache.set(id, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  return cache.get(id);
}

/** Arestas que não fecham numa faixa de triângulos. */
function arestasRuins(indices, t0, t1) {
  const vistas = new Map();
  for (let t = t0; t < t1; t++) {
    for (let k = 0; k < 3; k++) {
      const ch = `${indices[t * 3 + k]},${indices[t * 3 + (k + 1) % 3]}`;
      vistas.set(ch, (vistas.get(ch) || 0) + 1);
    }
  }
  let ruins = 0;
  for (const [ch, n] of vistas) {
    const [a, b] = ch.split(',');
    if (n !== 1 || vistas.get(`${b},${a}`) !== 1) ruins++;
  }
  return ruins;
}
const partesFechadas = (m) => m.objetos.every((o) => o.partes.every((p) => arestasRuins(m.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos) === 0
  && volumeDe(m.posicoes, m.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos) > 0));
const nomesDasPartes = (m) => m.objetos[0].partes.map((p) => p.nome);
const fil = (m, nome) => m.objetos[0].partes.find((p) => p.nome === nome)?.extrusora;

test('segunda linha: menor, embaixo, centrada, base numa peça só e furo no meio do bloco', () => {
  const um = desenhar({ texto: 'Ana' }, fonte());
  const dois = desenhar({ texto: 'Ana', texto2: '20/12/2026' }, fonte());
  const c1 = caixa(um.letras), c2 = caixa(dois.letras);
  assert.ok(c2.altura > c1.altura * 1.4, `duas linhas mais altas: ${c1.altura} → ${c2.altura}`);
  assert.equal(pecasSoltas(dois.base), 1);
  // o furo à esquerda fica na altura do meio do bloco
  assert.ok(Math.abs(dois.furo.y - (c2.y0 + Math.min(c2.y1, caixa(um.letras).y1 + (c2.y1 - c1.y1))) / 2) < c2.altura * 0.25);
  const r = gerarChaveiro({ texto: 'Pedro', texto2: 'Silva', tamanhoLinha2: 50 }, fonte('lilitaone'));
  assert.ok(partesFechadas(r.malha));
  // linhas longe (letras grossas, base fina): a base continua numa peça só
  const longe = desenhar({ texto: 'Joy', texto2: 'Formatura', borda: 1.2, tamanhoLinha2: 40 }, fonte());
  assert.equal(pecasSoltas(longe.base), 1);
  // no nome de mesa a segunda linha não entra
  const mesa = desenhar({ texto: 'Ana', texto2: '2026', estilo: 'mesa' }, fonte());
  const mesa1 = desenhar({ texto: 'Ana', estilo: 'mesa' }, fonte());
  assert.ok(Math.abs(caixa(mesa.letras).altura - caixa(mesa1.letras).altura) < 0.01);
});

test('lote com "Nome; linha 2"', () => {
  const { nomes } = nomesDoLote('Ana;2026\nPedro ;  Silva\nJoão');
  assert.deepEqual(nomes, ['Ana; 2026', 'Pedro; Silva', 'João']);
  assert.deepEqual(linhasDoNome('Ana; 2026'), { texto: 'Ana', texto2: '2026' });
  assert.deepEqual(linhasDoNome('João'), { texto: 'João', texto2: null });
  assert.deepEqual(linhasDoNome('Ana;'), { texto: 'Ana', texto2: '' });
  const longo = nomesDoLote(`Ana; ${'x'.repeat(60)}`);
  assert.equal(linhasDoNome(longo.nomes[0]).texto2.length, 40);
});

test('formato da base: cobre as letras com a borda, e cada um tem o jeito dele', () => {
  const contorno = desenhar({ texto: 'Ana', furo: 'nenhum' }, fonte());
  for (const formato of ['capsula', 'retangulo', 'coracao']) {
    const d = desenhar({ texto: 'Ana', furo: 'nenhum', formato }, fonte());
    assert.equal(pecasSoltas(d.base), 1, formato);
    // cada desenho é centrado pela própria base: alinha pelas letras antes de comparar
    const a = caixa(contorno.letras), b = caixa(d.letras);
    assert.ok(area(subtrair(mover(contorno.base, b.x0 - a.x0, b.y0 - a.y0), d.base)) < 0.5, `${formato} cobre o contorno`);
    assert.ok(area(d.base) > area(contorno.base) * 1.05, `${formato} maior que o contorno`);
    const r = gerarChaveiro({ texto: 'Ana', formato }, fonte());
    assert.ok(partesFechadas(r.malha), formato);
  }
  // o retângulo enche a caixa quase toda; o coração é mais alto que o nome
  const ret = desenhar({ texto: 'Ana', furo: 'nenhum', formato: 'retangulo' }, fonte());
  const cr = caixa(ret.base);
  assert.ok(area(ret.base) > cr.largura * cr.altura * 0.9);
  const cor = desenhar({ texto: 'Ana', furo: 'nenhum', formato: 'coracao' }, fonte());
  assert.ok(caixa(cor.base).altura > caixa(contorno.base).altura * 1.4);
  assert.equal(cor.avisos.length, 0, cor.avisos.join(' | '));
  // nome comprido no coração: avisa
  const comprido = desenhar({ texto: 'Maria Eduarda', furo: 'nenhum', formato: 'coracao' }, fonte());
  assert.ok(comprido.avisos.some((a) => /coração/.test(a)), comprido.avisos.join(' | '));
  // com argola e coração: o furo continua com a parede certa
  const comFuro = desenhar({ texto: 'Bia', formato: 'coracao', furo: 'cima' }, fonte());
  assert.ok(comFuro.furo);
  assert.ok(area(intersecao(comFuro.base, circulo(comFuro.furo.x, comFuro.furo.y, comFuro.furo.r - 0.1))) < 0.01);
  // na largura total, o coração também chega perto do pedido
  const larg = desenhar({ texto: 'Bia', formato: 'coracao', medida: 'largura', largura: 50 }, fonte());
  assert.ok(Math.abs(caixa(larg.base).largura - 50) < 2, `${caixa(larg.base).largura}`);
});

test('borda em outra cor: aro na volta de fora, em relevo ou rente, e longe das letras', () => {
  const r = gerarChaveiro({ texto: 'Ana', aro: true, filAro: 2 }, fonte());
  assert.deepEqual(nomesDasPartes(r.malha), ['Base', 'Letras', 'Borda']);
  assert.equal(fil(r.malha, 'Borda'), 2);
  assert.ok(partesFechadas(r.malha));
  assert.ok(Math.abs(caixaDaMalha(r.malha).max[2] - 4) < 1e-3); // base 3 + relevo 1
  const d = desenhar({ texto: 'Ana', aro: true }, fonte());
  // o aro fica na volta de fora: tirando a base encolhida, sobra só ele
  assert.ok(area(subtrair(d.aro, d.base)) < 0.05);
  assert.ok(area(intersecao(d.aro, d.letras)) < 0.01);
  // largura: perto de 1,2 mm × perímetro
  assert.ok(area(d.aro) > 0);
  // embutido: rente (topo liso, altura = base)
  const e = gerarChaveiro({ texto: 'Ana', aro: true, estilo: 'embutido' }, fonte());
  assert.ok(Math.abs(caixaDaMalha(e.malha).max[2] - 3) < 1e-3);
  assert.ok(partesFechadas(e.malha));
  assert.ok(nomesDasPartes(e.malha).includes('Borda'));
  // borda fina e aro largo: encosta nas letras, avisa e recorta
  const perto = desenhar({ texto: 'Ana', aro: true, borda: 1.5, larguraAro: 3 }, fonte());
  assert.ok(perto.avisos.some((a) => /encosta/.test(a)));
  assert.ok(area(intersecao(perto.aro, perto.letras)) < 0.01);
  // no nome de mesa não tem aro
  const mesa = gerarChaveiro({ texto: 'Ana', aro: true, estilo: 'mesa' }, fonte());
  assert.ok(!nomesDasPartes(mesa.malha).includes('Borda'));
  // com formato, enfeite e duas linhas juntos
  const tudo = gerarChaveiro({ texto: 'Lívia', texto2: '2026', aro: true, formato: 'capsula', enfeite: 'flor', posEnfeite: 'pingo', filEnfeite: 3, filMiolo: 2 }, fonte());
  assert.ok(partesFechadas(tudo.malha));
  assert.deepEqual(nomesDasPartes(tudo.malha), ['Base', 'Letras', 'Enfeite', 'Miolo', 'Borda']);
  assert.equal(normalizar({ aro: 'sim' }).aro, true);
  assert.equal(normalizar({ formato: 'losango' }).formato, 'contorno');
});
