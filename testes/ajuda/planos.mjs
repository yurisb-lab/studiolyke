// Ajuda dos testes dos produtos planos do Balcão: bibliotecas, fontes e conferências.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { FONTES } from '../../js/base/fontes.js';
import { area, subtrair, inflar, pecasSoltas, separar } from '../../js/base/formas2d.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { normalizarReceita } from '../../js/balcao/planos/comum.js';
import { corte, vistaDe } from '../../js/personalizacao/cortes.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const opentype = require('opentype.js');
registrarBiblioteca('clipper', await import('../../node_modules/clipper2-ts/dist/clipper2.min.mjs'));
registrarBiblioteca('earcut', (await import(require.resolve('earcut'))).default);
registrarBiblioteca('opentype', opentype);

export const fontes = new Map(FONTES.map((f) => {
  const b = readFileSync(join(RAIZ, 'assets', 'fontes', f.arquivo));
  return [f.id, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))];
}));

/** Gera a peça com o que mudou do padrão. */
export const gerar = (produto, muda = {}) => produto.gerar(normalizarReceita(produto, muda), fontes);

/** Arestas que não aparecem uma vez em cada sentido (0 = malha fechada). */
export function arestasRuins(malha, parte) {
  const { posicoes: p, indices: ix } = malha;
  const ids = new Map(), arestas = new Map();
  const id = (v) => { const k = `${p[v * 3]},${p[v * 3 + 1]},${p[v * 3 + 2]}`; if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
    const v = [0, 1, 2].map((k) => id(ix[t * 3 + k]));
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], [m, n, s] = a < b ? [a, b, 1] : [b, a, -1];
      arestas.set(`${m}_${n}`, (arestas.get(`${m}_${n}`) || 0) + s);
    }
  }
  return [...arestas.values()].filter((x) => x !== 0).length;
}

/** Toda peça: partes fechadas, inteira (com pescoço de 1 mm), na mesa e do chão para cima. */
export function conferirPeca(s, rotulo) {
  for (const o of s.malha.objetos) for (const parte of o.partes) assert.equal(arestasRuins(s.malha, parte), 0, `${rotulo}: ${parte.nome} fechada`);
  assert.equal(pecasSoltas(s.base), 1, `${rotulo}: uma peça só`);
  assert.equal(separar(inflar(s.base, -0.5)).filter((x) => area(x) > 1).length, 1, `${rotulo}: nada preso só por um fio`);
  const c = caixaDaMalha(s.malha);
  assert.ok(Math.abs(c.min[2]) < 1e-4, `${rotulo}: apoiada na mesa`);
  assert.ok(s.medidas.largura <= 246.5 && s.medidas.altura <= 246.5, `${rotulo}: cabe na mesa (${s.medidas.largura.toFixed(1)} × ${s.medidas.altura.toFixed(1)})`);
}

/** Quanto de "cima" passa de "baixo" (mm²): 0 = nada no ar. */
export const noAr = (cima, baixo) => area(subtrair(cima, inflar(baixo, 0.01)));

/** Ajuste de letras de um grupo. */
export const grupo = (id, x) => ({ grupos: { [id]: x } });

/** Começa no padrão e troca uma escolha como na tela, com o que o produto muda junto (aoMudar). */
export const trocando = (produto, campo, valor, mais = {}) => { const antes = normalizarReceita(produto, {}); return { ...produto.aoMudar({ ...antes, [campo]: valor }, antes), ...mais }; };

/** A fatia de uma parte (a primeira, se não disser) na altura z. */
export const fatiaDa = (malha, z, parte = malha.objetos[0].partes[0]) => corte(vistaDe(malha.posicoes), malha.indices, Uint32Array.from({ length: parte.numTriangulos }, (_, k) => parte.primeiroTriangulo + k), z);
