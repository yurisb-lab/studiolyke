// Aba Criar (C4b, C4c e C6): recipiente, divisórias, bordas, parede inclinada e peça girada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import earcut from '../../node_modules/earcut/src/earcut.js';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { FORMAS, temAcabamento, acertarMedidas, resumoDaForma } from '../../js/base/formas3d/tabela.js';
import { gerarForma } from '../../js/base/formas3d/gerar.js';
import { malhaFechada } from '../../js/base/camadas.js';
import { volumeDe } from '../../js/base/extrudar.js';
import { circuloDe, PERFIS, retanguloDe } from '../../js/base/tracado.js';

registrarBiblioteca('earcut', earcut);
registrarBiblioteca('clipper', clipper);

const perto = (a, b, tol, texto = '') => assert.ok(Math.abs(a - b) <= tol, `${texto}: ${a} (esperado ${b})`);
function boa(id, p) {
  const g = gerarForma(id, p), nome = `${id} ${JSON.stringify(p).slice(0, 120)}`;
  assert.ok(malhaFechada(g.T), `${nome}: fechada`);
  g.volume = volumeDe(g.V, g.T);
  assert.ok(g.volume > 0, `${nome}: faces para fora`);
  g.min = [0, 1, 2].map((e) => { let v = Infinity; for (let i = e; i < g.V.length; i += 3) v = Math.min(v, g.V[i]); return v; });
  g.max = [0, 1, 2].map((e) => { let v = -Infinity; for (let i = e; i < g.V.length; i += 3) v = Math.max(v, g.V[i]); return v; });
  return g;
}
/** Os pedaços cheios [de, até] ao longo de um eixo (0 = x, 1 = y, 2 = z), medidos na malha. */
function cheios({ V, T }, eixo, a, b) {
  const [u, v] = [0, 1, 2].filter((e) => e !== eixo), r = [];
  for (let t = 0; t < T.length; t += 3) {
    const p = [0, 1, 2].map((k) => [V[T[t + k] * 3 + u], V[T[t + k] * 3 + v], V[T[t + k] * 3 + eixo]]);
    const d = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
    if (Math.abs(d) < 1e-12) continue;
    const s = ((a - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (b - p[0][1])) / d, w = ((p[1][0] - p[0][0]) * (b - p[0][1]) - (a - p[0][0]) * (p[1][1] - p[0][1])) / d;
    if (s >= 0 && w >= 0 && s + w <= 1) r.push(p[0][2] + s * (p[1][2] - p[0][2]) + w * (p[2][2] - p[0][2]));
  }
  r.sort((x, y) => x - y);
  assert.equal(r.length % 2, 0, 'a reta entra e sai');
  return Array.from({ length: r.length / 2 }, (_, i) => [r[i * 2], r[i * 2 + 1]]);
}

test('toda forma de contorno aceita borda, recipiente e parede inclinada, e sai fechada', () => {
  for (const f of FORMAS.filter((x) => temAcabamento(x.id))) {
    for (const p of [{ altura: 10, cima: 2, baixo: 1, jeitoBaixo: 'chanfro' }, { altura: 15, parede: 1.6, cima: 0.6, baixo: 3, colunas: 3, linhas: 2 }, { altura: 15, inclinacao: 15 }, { altura: 15, inclinacao: -15, parede: 1.6 }]) {
      const g = boa(f.id, p);
      perto(g.min[2], 0, 1e-6, `${f.id}: na mesa`);
      perto(g.max[2], p.altura, 1e-6, `${f.id}: altura`);
    }
  }
});

test('bandeja com 4 divisórias: paredes, vãos e fundo medidos na malha', () => {
  const g = boa('caixa', { largura: 120, fundo: 60, altura: 25, parede: 2, piso: 1.6, colunas: 5, divisoria: 1.2 });
  const x = cheios(g, 0, 7.3, 15.1);
  assert.equal(x.length, 6);
  for (const [i, [a, b]] of x.entries()) perto(b - a, i === 0 || i === 5 ? 2 : 1.2, 0.01, `parede ${i + 1}`);
  const vaos = x.slice(1).map(([a], i) => a - x[i][1]);
  for (const v of vaos) perto(v, (116 - 4 * 1.2) / 5, 0.01, 'vão');
  const [fundo] = cheios(g, 2, 3.3, 4.1);
  assert.deepEqual(fundo.map((v) => Math.round(v * 100) / 100), [0, 1.6]);
  perto(g.volume, 120 * 60 * 25 - (116 - 4.8) * 56 * 23.4, 6, 'volume');
});

test('vãos com medida própria: 30, 45 e o resto', () => {
  const x = cheios(boa('caixa', { largura: 120, fundo: 60, altura: 20, parede: 2, colunas: [30, 45, 1] }), 0, 3.3, 11.1);
  const vaos = x.slice(1).map(([a], i) => a - x[i][1]);
  perto(vaos[0], 30, 0.02, 'primeiro');
  perto(vaos[1], 45, 0.02, 'segundo');
  assert.ok(vaos.length >= 3);
});

test('fundo 0 atravessa; o canto redondo por dentro acompanha a parede', () => {
  const tubo = boa('caixa', { largura: 50, fundo: 40, altura: 30, parede: 2, piso: 0 });
  assert.equal(cheios(tubo, 2, 1.1, 2.3).length, 0);
  perto(tubo.volume, (50 * 40 - 46 * 36) * 30, 3, 'volume');
  const r = boa('placa', { largura: 60, fundo: 40, canto: 8, altura: 20, parede: 2, piso: 2 });
  // na diagonal do canto, a parede tem os mesmos 2 mm: do arco de raio 8 ao de raio 6
  const [c] = cheios(r, 0, 12 + 8 * Math.SQRT1_2, 10).slice(-1), porDentro = 22 + Math.sqrt(36 - 32);
  perto(c[1], 22 + 8 * Math.SQRT1_2, 0.05, 'fora');
  perto(c[0], porDentro, 0.08, 'dentro');
});

test('contra pé de elefante: chanfro de 0,4 só embaixo', () => {
  const g = boa('caixa', { largura: 30, fundo: 30, altura: 10, baixo: 0.4, jeitoBaixo: 'chanfro' });
  perto(g.volume, 9000 - 0.4 * (900 - 29.2 ** 2) / 2, 3, 'volume');
  perto(cheios(g, 0, 1.1, 5)[0][1], 15, 0.005, 'no meio, inteira');
});

test('a inclinação que fecharia a peça antes do topo é limitada', () => {
  const g = boa('caixa', { largura: 20, fundo: 20, altura: 40, inclinacao: 45 });
  assert.ok(g.info.inclinacao < 45 && g.info.inclinacao > 5, String(g.info.inclinacao));
  const abre = boa('caixa', { largura: 20, fundo: 20, altura: 10, inclinacao: -45 });
  perto(abre.max[0], 20, 0.02, '45° em 10 mm abre 10 mm');
});

test('peça girada: volumes, parede e meia volta', () => {
  const copo = { contornos: [PERFIS[1]] };
  const cheio = boa('torno', { tracado: copo, diametro: 72, altura: 90, parede: 0 });
  perto(cheio.volume / ((Math.PI * 90 * (28 ** 2 + 36 ** 2 + 28 * 36)) / 3), 1, 0.005, 'cone cortado');
  const oco = boa('torno', { tracado: copo, diametro: 72, altura: 90, parede: 2, piso: 3 });
  const parede = cheios(oco, 0, 0.01, 45);
  assert.equal(parede.length, 2);
  perto(parede[1][1] - parede[1][0], 2 / Math.cos(Math.atan(8 / 90)), 0.03, 'parede');
  const [f] = cheios(oco, 2, 1.1, 0.7);
  perto(f[1], 3, 0.01, 'fundo');
  for (const p of PERFIS) for (const x of [{}, { parede: 0 }, { volta: 180 }, { volta: 90, parede: 0 }]) boa('torno', { tracado: { contornos: [p] }, ...x });
  const meia = boa('torno', { tracado: copo, diametro: 72, altura: 90, parede: 0, volta: 180 });
  perto(meia.volume / cheio.volume, 0.5, 0.001, 'meia volta');
  // um contorno fechado longe do meio vira argola
  const argola = boa('torno', { tracado: { contornos: [circuloDe(20, 5, 5)] }, diametro: 50, altura: 10 });
  perto(argola.volume / (2 * Math.PI ** 2 * 20 * 25), 1, 0.01, 'argola');
});

test('desenho: furo por dentro, linha aberta vira parede, e o tamanho pedido é o que sai', () => {
  const t = { contornos: [retanguloDe(0, 0, 40, 20), circuloDe(20, 10, 5)] };
  const g = boa('desenho', { tracado: t, altura: 5 });
  perto(g.volume, (800 - Math.PI * 25) * 5, 4, 'com furo');
  const linha = boa('desenho', { tracado: { contornos: [{ fechado: false, pts: [[0, 0, 0, 0], [50, 0, 0, 0]] }] }, traco: 3, altura: 2 });
  perto(linha.max[1] - linha.min[1], 3, 0.01, 'grossura');
  perto(linha.max[0] - linha.min[0], 53, 0.03, 'pontas redondas');
  const m = boa('desenho', { tracado: t, largura: 80, fundo: 30, altura: 5 });
  perto(m.max[0] - m.min[0], 80, 0.01, 'largura');
  perto(m.max[1] - m.min[1], 30, 0.01, 'profundidade');
  assert.throws(() => gerarForma('desenho', { tracado: { contornos: [{ fechado: true, pts: [[0, 0, 0, 0], [10, 0, 0, 0], [20, 0, 0, 0]] }] }, largura: 20, fundo: 5 }), /não fecha nenhuma área/);
});

test('só entra na receita o acabamento em uso, e o resumo diz que é aberta', () => {
  assert.deepEqual(Object.keys(acertarMedidas('caixa', { cima: 0, inclinacao: 0, parede: 0, colunas: 4 })).sort(), ['altura', 'canto', 'fundo', 'jeito', 'largura', 'onde']);
  assert.match(resumoDaForma('caixa', acertarMedidas('caixa', { parede: 2 })), /^Caixa aberta 30 × 30 × 20$/);
  assert.equal(acertarMedidas('caixa', { parede: 0.1 }).parede, 0.8);
  assert.equal(acertarMedidas('esfera', { parede: 2 }).parede, undefined);
});
