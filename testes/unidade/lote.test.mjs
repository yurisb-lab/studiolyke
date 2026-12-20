// Balcão, lote de nomes (etapa 4.3a): a lista, a arrumação nas placas da A1, a malha
// juntada (um objeto por nome, cada um na sua placa) e a estimativa de gramas.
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
import { fichaDaFonte } from '../../js/base/fontes.js';
import { origemPlaca } from '../../js/base/placas.js';
import { gerarChaveiro } from '../../js/balcao/chaveiro.js';
import { nomesDoLote, arrumarEmPlacas, montarMesa, gramasDaMalha } from '../../js/balcao/lote.js';
import { MAX_NOMES, MARGEM_LOTE, FOLGA_LOTE } from '../../js/balcao/padroes.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { ler3mf } from '../../js/base/io/3mf.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
registrarBiblioteca('clipper', clipper);
registrarBiblioteca('earcut', earcut);
registrarBiblioteca('opentype', opentype);
const b = readFileSync(join(RAIZ, 'assets', 'fontes', fichaDaFonte('pacifico').arquivo));
const fonte = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));

test('a lista colada vira nomes limpos (linhas vazias, espaços, vírgulas, limite)', () => {
  assert.deepEqual(nomesDoLote('Ana\n\n  Maria   Clara \r\nJoão\t\n').nomes, ['Ana', 'Maria Clara', 'João']);
  assert.deepEqual(nomesDoLote('Ana, João,Pedro').nomes, ['Ana', 'João', 'Pedro']);
  const muitos = nomesDoLote(Array.from({ length: MAX_NOMES + 5 }, (_, i) => `N${i}`).join('\n'));
  assert.equal(muitos.nomes.length, MAX_NOMES);
  assert.equal(muitos.cortados, 5);
  const longo = nomesDoLote('x'.repeat(50));
  assert.equal(longo.nomes[0].length, 40);
  assert.equal(longo.longos.length, 1);
  assert.deepEqual(nomesDoLote('  \n ').nomes, []);
});

test('arrumar: nada se encosta, tudo dentro da mesa (com margem) e o que não cabe vai para outra placa', () => {
  const tamanhos = Array.from({ length: 40 }, (_, i) => ({ largura: 40 + (i * 37) % 90, altura: 18 + (i % 3) * 4 }));
  const { lugares, placas, grandes } = arrumarEmPlacas(tamanhos);
  assert.equal(grandes.length, 0);
  assert.ok(placas >= 2, `placas: ${placas}`);
  const caixas = lugares.map((l, i) => ({ placa: l.placa, x0: l.x - tamanhos[i].largura / 2, x1: l.x + tamanhos[i].largura / 2, y0: l.y - tamanhos[i].altura / 2, y1: l.y + tamanhos[i].altura / 2 }));
  for (const c of caixas) {
    assert.ok(c.x0 >= MARGEM_LOTE - 1e-6 && c.x1 <= 256 - MARGEM_LOTE + 1e-6 && c.y0 >= MARGEM_LOTE - 1e-6 && c.y1 <= 256 - MARGEM_LOTE + 1e-6, JSON.stringify(c));
  }
  for (let i = 0; i < caixas.length; i++) {
    for (let j = i + 1; j < caixas.length; j++) {
      const a = caixas[i], c = caixas[j];
      if (a.placa !== c.placa) continue;
      const separados = a.x1 + FOLGA_LOTE - 1e-6 <= c.x0 || c.x1 + FOLGA_LOTE - 1e-6 <= a.x0 || a.y1 + FOLGA_LOTE - 1e-6 <= c.y0 || c.y1 + FOLGA_LOTE - 1e-6 <= a.y0;
      assert.ok(separados, `peças ${i} e ${j} encostadas`);
    }
  }
  // peça maior que a mesa: sozinha numa placa, no centro
  const g = arrumarEmPlacas([{ largura: 300, altura: 20 }, { largura: 50, altura: 20 }]);
  assert.deepEqual(g.grandes, [0]);
  assert.equal(g.placas, 2);
  assert.deepEqual([g.lugares[0].x, g.lugares[0].y], [128, 128]);
});

test('montar a mesa: um objeto por nome, cada um na sua placa, e o 3MF abre com as placas', async () => {
  const nomes = nomesDoLote(Array.from({ length: 18 }, (_, i) => `Maria Eduarda ${i + 1}`).join('\n')).nomes;
  const pecas = nomes.map((n) => ({ malha: gerarChaveiro({ texto: n, altura: 18 }, fonte).malha }));
  const { malha, placas } = montarMesa(pecas);
  assert.ok(placas >= 2);
  assert.equal(malha.objetos.length, 18);
  assert.equal(malha.placas.length, placas);
  assert.equal(malha.placas.reduce((s, p) => s + p.objetos.length, 0), 18);
  // cada objeto fica dentro da mesa da placa dele
  malha.placas.forEach((pl, ip) => {
    const o = origemPlaca(ip, placas);
    for (const io of pl.objetos) {
      const ob = malha.objetos[io];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity;
      for (let t = ob.primeiroTriangulo; t < ob.primeiroTriangulo + ob.numTriangulos; t++) {
        for (let k = 0; k < 3; k++) {
          const v = malha.indices[t * 3 + k] * 3;
          x0 = Math.min(x0, malha.posicoes[v]); x1 = Math.max(x1, malha.posicoes[v]);
          y0 = Math.min(y0, malha.posicoes[v + 1]); y1 = Math.max(y1, malha.posicoes[v + 1]);
          z0 = Math.min(z0, malha.posicoes[v + 2]);
        }
      }
      assert.ok(x0 >= o[0] && x1 <= o[0] + 256 && y0 >= o[1] && y1 <= o[1] + 256 && Math.abs(z0) < 1e-4, `${ob.nome} fora da placa ${ip + 1}`);
    }
  });
  const g = await gravar3mf(malha, { modeloProjeto: JSON.parse(readFileSync(join(RAIZ, 'assets', 'presets', 'projeto-a1.json'), 'utf8')) });
  const lido = await ler3mf(Buffer.concat(g.pedacos.map((p) => Buffer.from(p))), JSZip);
  assert.equal(lido.objetos.length, 18);
  assert.equal(lido.placas.length, placas);
  assert.equal(lido.objetos[0].nome, 'Chaveiro Maria Eduarda 1');
  assert.deepEqual(lido.objetos[0].partes.map((p) => p.extrusora), [1, 4]);
});

test('gramas: pelo volume, por filamento, e o lote soma os chaveiros', () => {
  const r = gerarChaveiro({ texto: 'Ana' }, fonte);
  const g = gramasDaMalha(r.malha);
  assert.ok(g.total > 0.5 && g.total < 5, `Ana: ${g.total} g`);
  assert.ok(g.porFilamento[1] > g.porFilamento[4], 'a base pesa mais que as letras');
  assert.ok(Math.abs(g.porFilamento[1] + g.porFilamento[4] - g.total) < 1e-9);
  const { malha } = montarMesa([{ malha: r.malha }, { malha: r.malha }, { malha: r.malha }]);
  assert.ok(Math.abs(gramasDaMalha(malha).total - 3 * g.total) < 1e-3);
});
