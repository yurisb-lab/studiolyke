// Balcão, chaveiro com nome (etapa 4.1a): formas 2D, extrusão fechada, medidas,
// argola com parede mínima e o 3MF com as duas partes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import opentype from 'opentype.js';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { FONTES, fichaDaFonte, FONTE_PADRAO } from '../../js/base/fontes.js';
import {
  circulo, retangulo, capsula, unir, subtrair, inflar, semFuros, area, caixa, poligonos, pecasSoltas, textoEmForma, alturaMaiusculaDaFonte,
} from '../../js/base/formas2d.js';
import { novaMontagem, extrudar, volumeDe } from '../../js/base/extrudar.js';
import { gerarChaveiro, desenhar, normalizar } from '../../js/balcao/chaveiro.js';
import { CHAVEIRO_PADRAO, PAREDE } from '../../js/balcao/padroes.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { ler3mf } from '../../js/base/io/3mf.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
registrarBiblioteca('clipper', clipper);
registrarBiblioteca('earcut', earcut);
registrarBiblioteca('opentype', opentype);

const cache = new Map();
function fonte(id = FONTE_PADRAO) {
  if (!cache.has(id)) {
    const b = readFileSync(join(RAIZ, 'assets', 'fontes', fichaDaFonte(id).arquivo));
    cache.set(id, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  return cache.get(id);
}

/** Arestas que não fecham (cada aresta dirigida precisa da oposta, uma vez só), por parte. */
function arestasRuins(indices, t0, t1) {
  const vistas = new Map();
  for (let t = t0; t < t1; t++) {
    for (let k = 0; k < 3; k++) {
      const a = indices[t * 3 + k], b = indices[t * 3 + (k + 1) % 3];
      const ch = `${a},${b}`;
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

test('formas 2D: círculo, união, furo e inflar', () => {
  const c = circulo(0, 0, 5);
  assert.ok(Math.abs(area(c) - Math.PI * 25) < 0.05, `área do círculo ${area(c)}`);
  const r = retangulo(0, 0, 10, 4);
  assert.ok(Math.abs(area(r) - 40) < 1e-6);
  // dois retângulos que se tocam viram um só
  const u = unir(retangulo(0, 0, 10, 10), retangulo(5, 0, 15, 10));
  assert.equal(pecasSoltas(u), 1);
  assert.ok(Math.abs(area(u) - 150) < 1e-6);
  // furo: o polígono sai com o furo dentro
  const anel = subtrair(circulo(0, 0, 10), circulo(0, 0, 4));
  const p = poligonos(anel);
  assert.equal(p.length, 1);
  assert.equal(p[0].furos.length, 1);
  assert.ok(Math.abs(area(anel) - Math.PI * 84) < 0.2);
  // semFuros enche o miolo; inflar 1 mm num quadrado de 10 = 100 + 40 + π
  assert.ok(Math.abs(area(semFuros(anel)) - Math.PI * 100) < 0.2);
  assert.ok(Math.abs(area(inflar(retangulo(0, 0, 10, 10), 1)) - (140 + Math.PI)) < 0.05);
  // cápsula: retângulo + dois meio-círculos
  assert.ok(Math.abs(area(capsula(0, 0, 10, 0, 2)) - (40 + Math.PI * 4)) < 0.05);
  const cx = caixa(capsula(0, 0, 10, 0, 2));
  assert.ok(Math.abs(cx.largura - 14) < 0.02 && Math.abs(cx.altura - 4) < 0.02, JSON.stringify(cx));
});

test('extrusão: sólido fechado com o volume certo (com furo)', () => {
  const m = novaMontagem();
  const forma = subtrair(retangulo(0, 0, 20, 10), circulo(10, 5, 3));
  const n = extrudar(m, poligonos(forma), 0, 2);
  const pos = Float32Array.from(m.pos.final());
  const ind = m.tri.final();
  assert.equal(ind.length / 3, n);
  assert.equal(arestasRuins(ind, 0, n), 0);
  const v = volumeDe(pos, ind);
  assert.ok(Math.abs(v - area(forma) * 2) < 0.01, `volume ${v} (esperado ${area(forma) * 2})`);
  assert.ok(v > 0, 'normais para fora');
});

test('fontes: as 12 abrem, têm letras com acento e licença livre', () => {
  assert.equal(FONTES.length, 12);
  for (const f of FONTES) {
    assert.match(f.licenca, /^(OFL|Apache)/, f.id);
    const ft = fonte(f.id);
    assert.ok(alturaMaiusculaDaFonte(ft) > 0, f.id);
    for (const ch of 'ÁÃÇÉÊÍÓÔÕÚáãçéêíóôõú') assert.ok(ft.charToGlyph(ch).index > 0, `${f.id} sem "${ch}"`);
    const { forma } = textoEmForma(ft, 'Ação', { altura: 10 });
    assert.ok(area(forma) > 10, f.id);
  }
});

test('a altura das maiúsculas é a pedida', () => {
  const { forma } = textoEmForma(fonte('bebasneue'), 'H', { altura: 14 });
  const c = caixa(forma);
  assert.ok(Math.abs(c.altura - 14) < 0.05, `H com ${c.altura} mm`);
  assert.ok(Math.abs(c.y0) < 0.05, 'apoiado na linha de base');
});

test('chaveiro padrão: duas partes fechadas, medidas e filamentos', () => {
  const r = gerarChaveiro({}, fonte());
  const m = r.malha;
  assert.equal(m.objetos.length, 1);
  const [base, letras] = m.objetos[0].partes;
  assert.deepEqual([base.nome, base.extrusora, letras.nome, letras.extrusora], ['Base', 1, 'Letras', 4]);
  assert.equal(arestasRuins(m.indices, base.primeiroTriangulo, base.primeiroTriangulo + base.numTriangulos), 0);
  assert.equal(arestasRuins(m.indices, letras.primeiroTriangulo, letras.primeiroTriangulo + letras.numTriangulos), 0);
  // alturas: base 0 → 3 mm, letras 3 → 4 mm
  const zs = (p) => {
    let lo = Infinity, hi = -Infinity;
    for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
      for (let k = 0; k < 3; k++) { const z = m.posicoes[m.indices[t * 3 + k] * 3 + 2]; lo = Math.min(lo, z); hi = Math.max(hi, z); }
    }
    return [lo, hi];
  };
  assert.deepEqual(zs(base), [0, 3]);
  assert.deepEqual(zs(letras), [3, 4]);
  // volumes = área × altura
  const vb = volumeDe(m.posicoes, m.indices, base.primeiroTriangulo, base.primeiroTriangulo + base.numTriangulos);
  assert.ok(Math.abs(vb - r.medidas.areaBase * 3) / vb < 0.001, `volume da base ${vb}`);
  assert.equal(m.filamentos.length, 4);
  assert.equal(r.medidas.alturaLetra, CHAVEIRO_PADRAO.altura);
  assert.equal(r.medidas.espessura, 4);
  assert.ok(r.medidas.largura > 30 && r.medidas.largura < 60, `largura ${r.medidas.largura}`);
  assert.deepEqual(r.avisos, []);
});

test('todas as fontes e todos os furos: malha fechada, base inteira e parede do furo', () => {
  for (const f of FONTES) {
    for (const furo of ['esquerda', 'direita', 'cima', 'cordao', 'nenhum']) {
      const p = { texto: 'João Lúcia', fonte: f.id, furo };
      const r = gerarChaveiro(p, fonte(f.id));
      const caso = `${f.id}/${furo}`;
      assert.equal(arestasRuins(r.malha.indices, 0, r.malha.indices.length / 3), 0, `${caso}: malha aberta`);
      const d = desenhar(p, fonte(f.id));
      assert.equal(pecasSoltas(d.base), 1, `${caso}: base em mais de um pedaço`);
      if (furo === 'nenhum') { assert.equal(r.furo, null); continue; }
      const { x, y, r: rf } = r.furo;
      assert.ok(Math.abs(rf - 2) < 1e-9, caso);
      // o furo é furo de verdade: um círculo um pouco menor não toca a base...
      assert.ok(area(subtrair(circulo(x, y, rf - 0.05), d.base)) > Math.PI * (rf - 0.05) ** 2 - 0.05, `${caso}: furo tampado`);
      // ...e o anel em volta (parede de 1,2 mm) é todo base
      const anel = subtrair(circulo(x, y, rf + PAREDE), circulo(x, y, rf + 0.05));
      assert.ok(area(subtrair(anel, d.base)) < 0.05, `${caso}: parede do furo com menos de ${PAREDE} mm`);
      assert.deepEqual(r.avisos, [], `${caso}: ${r.avisos}`);
    }
  }
});

test('medida pelo comprimento total acerta a largura pedida', () => {
  for (const largura of [40, 70, 120]) {
    const r = gerarChaveiro({ texto: 'Maria Clara', medida: 'largura', largura }, fonte('lobster'));
    assert.ok(Math.abs(r.medidas.largura - largura) < 0.5, `pedi ${largura}, saiu ${r.medidas.largura}`);
  }
});

test('receita: limites, campos errados e texto vazio', () => {
  const r = normalizar({ altura: 999, borda: 0, furo: 'xyz', filBase: 9, fonte: 'naoexiste', texto: 'a\nb' });
  assert.equal(r.altura, 80);
  assert.equal(r.borda, 1.2);
  assert.equal(r.furo, CHAVEIRO_PADRAO.furo);
  assert.equal(r.filBase, CHAVEIRO_PADRAO.filBase);
  assert.equal(r.fonte, FONTE_PADRAO);
  assert.equal(r.texto, 'a b');
  assert.throws(() => gerarChaveiro({ texto: '   ' }, fonte()), /Digite o nome/);
});

test('3MF do chaveiro: reabre com 1 objeto, 2 partes e os filamentos certos', async () => {
  const r = gerarChaveiro({ texto: 'Ana', filBase: 2, filLetras: 3 }, fonte());
  const modeloProjeto = JSON.parse(readFileSync(join(RAIZ, 'assets', 'presets', 'projeto-a1.json'), 'utf8'));
  const g = await gravar3mf(r.malha, { modeloProjeto });
  const buf = Buffer.concat(g.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
  const l = await ler3mf(buf, JSZip);
  assert.equal(l.objetos.length, 1);
  assert.equal(l.objetos[0].nome, 'Chaveiro Ana');
  assert.deepEqual(l.objetos[0].partes.map((p) => [p.nome, p.extrusora]), [['Base', 2], ['Letras', 3]]);
  assert.equal(l.filamentos.length, 4);
  assert.deepEqual(l.filamentos.map((f) => f.cor.toUpperCase()), ['#1A1A1A', '#1B2A6B', '#D9C49A', '#FFFFFF']);
  assert.equal(l.indices.length, r.malha.indices.length);
  for (const p of l.objetos[0].partes) assert.equal(arestasRuins(l.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos), 0);
});
