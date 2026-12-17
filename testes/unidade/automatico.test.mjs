// Etapa 2.6 — dividir automático: raios na malha, análise das cores (casquinha ou parte
// maciça), regiões guardadas pela cor e um ponto (incrustar/recortar com "regioes")
// e a análise do tamanho. Emendas escondidas: emendas-escondidas.test.mjs (2.6b);
// receitas: receitas-divisao.test.mjs (2.6c).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { atualizarResumo } from '../../js/base/pintura.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { GradeRaios } from '../../js/oficina/nucleo/raios.js';
import { analisarCores, analisarAutomatico } from '../../js/oficina/nucleo/automatico.js';
import * as S from '../../js/oficina/nucleo/selecao.js';
import { aplicarReceitas, carregarTodas } from '../../js/oficina/operacoes.js';
import { cilindro, esferaFechada as esfera, pintada, corDoRosto } from '../modelos-recorte.mjs';

await carregarTodas();
registrarBiblioteca('earcut', earcut);
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SMILE = join(RAIZ, 'testes', 'modelos', 'boneco_smile_conectores.3mf');

const perna = () => pintada(cilindro(6, 40, 48, 40), (x, y, z) => (z < 8 ? 2 : 0), 0, 1); // "tênis" pintado embaixo
const rosto = () => pintada(esfera(20, 96, 64), corDoRosto, 0, 1);

/** Cada parte é fechada: cada lado aparece uma vez em cada sentido. */
function conferirFechada(m) {
  for (const o of m.objetos) {
    for (const p of o.partes) {
      const lados = new Map();
      for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
        for (let e = 0; e < 3; e++) {
          const k = `${m.indices[t * 3 + e]},${m.indices[t * 3 + (e + 1) % 3]}`;
          lados.set(k, (lados.get(k) || 0) + 1);
        }
      }
      for (const [k, n] of lados) {
        const [a, b] = k.split(',');
        assert.equal(n, 1, `"${p.nome}": lado ${k} repetido`);
        assert.equal(lados.get(`${b},${a}`), 1, `"${p.nome}": lado ${k} sem par`);
      }
    }
  }
}

// ---------- raios ----------

test('raios: o primeiro triângulo na direção, a distância certa e o "ignorar"', () => {
  const m = cilindro(6, 40, 48, 40);
  const g = new GradeRaios(m, [{ t0: 0, t1: m.indices.length / 3 }]);
  // de dentro, para +X: a parede fica a ~6 mm (um pouco menos entre os vértices)
  const r = g.raio([0, 0, 20], [1, 0, 0]);
  assert.ok(r, 'achou a parede');
  assert.ok(r.t > 5.9 && r.t <= 6 + 1e-9, `distância ${r.t}`);
  // para cima: a tampa a 20 mm
  const c = g.raio([0, 0, 20], [0, 0, 1]);
  assert.ok(Math.abs(c.t - 20) < 1e-6, `tampa a ${c.t}`);
  // de fora, apontando para longe: nada
  assert.equal(g.raio([20, 0, 20], [1, 0, 0]), null);
  // ignorando o triângulo de saída e com distância máxima
  assert.equal(g.raio([0, 0, 20], [1, 0, 0], { maxDist: 3 }), null);
  const de = g.raio([-6, 0, 20], [1, 0, 0], { ignorar: g.raio([0, 0, 20], [-1, 0, 0]).triangulo });
  assert.ok(de && de.t > 11.8 && de.t < 12.01, `atravessou: ${de && de.t}`);
});

// ---------- análise das cores ----------

test('perna com o tênis pintado: parte maciça, separar com conector', () => {
  const m = perna();
  const r = analisarCores(m);
  assert.equal(r.regioes.length, 1, 'uma região');
  const g = r.regioes[0];
  assert.equal(g.cor, 2);
  assert.equal(g.tipo, 'macica');
  assert.equal(g.bordas, 1, 'uma borda só (copo)');
  assert.ok(g.mesmaCor >= 0.6, `os raios saem na mesma cor (${g.mesmaCor})`);
  assert.ok(g.espessura >= 2, `espessura ${g.espessura}`);
  assert.ok(g.separar && g.separar.bom, 'o corte reto solta o tênis');
  assert.equal(g.acao, 'separar');
  // o plano fica perto da linha da cor (z ≈ 8), deitado
  const pl = g.separar.plano;
  assert.ok(Math.abs(Math.abs(pl.normal[2]) - 1) < 0.05, `plano deitado (${pl.normal})`);
  assert.ok(Math.abs(pl.origem[2] - 8) < 2.5, `plano em z ${pl.origem[2]}`);
});

test('rosto pintado na esfera: casquinhas (olhos e boca), incrustar', () => {
  const m = rosto();
  const r = analisarCores(m);
  assert.ok(r.regioes.length >= 2, `${r.regioes.length} regiões`);
  for (const g of r.regioes) {
    assert.equal(g.tipo, 'casquinha', `${g.nome}: ${g.tipo}`);
    assert.equal(g.acao, 'incrustar');
  }
});

test('sem pintura: nada para separar; peça grande entra no tamanho', () => {
  const m = cilindro(30, 400, 32, 20);
  const malha = pintada(m, () => 0, 0, 1);
  malha.pinturaCor = null;
  const r = analisarAutomatico(malha, { tamanho: {} });
  assert.equal(r.regioes.length, 0);
  assert.equal(r.tamanho.length, 1, 'a peça não cabe na A1');
  assert.equal(r.tamanho[0].cabe, false);
  assert.ok(r.tamanho[0].partes >= 2);
  assert.ok(r.tamanho[0].planos.every((p) => p.caixa && p.ponto), 'planos com caixa e ponto (prévia e receita)');
});

test('smile: os tênis pintados por fora são casquinhas (incrustar)', { skip: !existsSync(SMILE) }, async () => {
  const m = await ler3mf(readFileSync(SMILE), JSZip);
  atualizarResumo(m);
  const t0 = performance.now();
  const r = analisarCores(m);
  const s = (performance.now() - t0) / 1000;
  assert.ok(r.regioes.length >= 1, 'achou as cores');
  assert.ok(r.regioes.every((g) => g.acao === 'incrustar'), r.regioes.map((g) => `${g.nome}: ${g.tipo}`).join('; '));
  assert.ok(s < 20, `análise em ${s.toFixed(1)} s`);
});

// ---------- regiões pela cor e um ponto ----------

test('mascaraDasRegioes: a mesma região da varinha; ponto longe = nada', () => {
  const m = perna();
  const ctx = S.criarContexto(m);
  const g = analisarCores(m, { ctx }).regioes[0];
  const a = S.mascaraDasRegioes(m, ctx, [{ cor: g.cor, ponto: g.ponto }]);
  assert.ok(a, 'achou');
  let n = 0, fora = 0;
  const p = m.posicoes, idx = m.indices;
  for (let t = 0; t < a.length; t++) {
    if (!a[t]) continue;
    n++;
    const z = (p[idx[t * 3] * 3 + 2] + p[idx[t * 3 + 1] * 3 + 2] + p[idx[t * 3 + 2] * 3 + 2]) / 3;
    if (z >= 8) fora++;
  }
  assert.ok(n > 50, `${n} triângulos`);
  assert.equal(fora, 0, 'só o tênis');
  assert.equal(S.mascaraDasRegioes(m, ctx, [{ cor: g.cor, ponto: [100, 100, 100] }]), null, 'longe da cor');
  assert.equal(S.mascaraDasRegioes(m, ctx, [{ cor: 3, ponto: g.ponto }]), null, 'cor que não está ali');
});

test('incrustar com "regioes": a camada sai no filamento da cor e tudo fecha', () => {
  const m = rosto();
  const r = analisarCores(m);
  const regioes = r.regioes.map((g) => ({ cor: g.cor, ponto: g.ponto }));
  const { falhas } = aplicarReceitas(m, [{ tipo: 'incrustar', params: { regioes, profundidade: 1, nome: 'rosto (automático)' } }]);
  assert.deepEqual(falhas, []);
  const partes = m.objetos.flatMap((o) => o.partes);
  assert.ok(partes.length >= 2, `${partes.length} partes`);
  const cores = new Set(partes.map((p) => p.extrusora || m.objetos[0].extrusora));
  assert.ok(cores.size >= 2, 'a camada tem outro filamento');
  conferirFechada(m);
});

test('recortar com "regioes" no lugar: o tênis vira outra peça, fechada', () => {
  const m = perna();
  const g = analisarCores(m).regioes[0];
  const { falhas } = aplicarReceitas(m, [{ tipo: 'recortar', params: { regioes: [{ cor: g.cor, ponto: g.ponto }], posicao: 'no-lugar', linha: 'alisar', faixa: 1.5, nome: 'tênis (automático)' } }]);
  assert.deepEqual(falhas, []);
  assert.equal(m.objetos.length, 2, 'corpo e tênis');
  conferirFechada(m);
});

test('receita com "regioes" e a cor que sumiu: erro claro', () => {
  const m = perna();
  const { falhas } = aplicarReceitas(m, [{ tipo: 'recortar', params: { regioes: [{ cor: 3, ponto: [0, 0, 0] }], nome: 'x' } }]);
  assert.equal(falhas.length, 1);
  assert.match(falhas[0].mensagem, /não está mais na peça/);
});
