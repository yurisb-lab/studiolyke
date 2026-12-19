// Mapas (bloco M2a): cores por altura, mar e lagos, degraus, filamentos do AMS e a
// estimativa de trocas de filamento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Manifold from 'manifold-3d';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import {
  montarRelevo, precisaDeCores, dividirFaixas, estimarTrocas, faixaDaAltitude, zDaAltitude, altitudeDoZ, temMar,
} from '../../js/mapas/cores.js';
import { normalizar, CAMADA } from '../../js/mapas/padroes.js';
import { normalizarFilamentos, FILAMENTOS_PADRAO, filamentosDaMalha } from '../../js/base/filamentos-ams.js';

const wasm = await Manifold();
wasm.setup();
registrarBiblioteca('manifold', wasm);

/** Serra de mentira: um morro de 900 m com ondinhas e mar (−20 m) na beira leste. */
function dadosFalsos({ larguraM = 12000, pico = 900, mar = true, lado = 301 } = {}) {
  const alturas = new Float32Array(lado * lado);
  let min = Infinity, max = -Infinity;
  for (let r = 0; r < lado; r++) {
    for (let c = 0; c < lado; c++) {
      const u = c / (lado - 1), v = r / (lado - 1);
      const dx = (u - 0.45) * larguraM, dy = (v - 0.5) * larguraM;
      let h = 50 + pico * Math.exp(-(dx * dx + dy * dy) / (2 * 2500 * 2500)) + 30 * Math.sin(u * 40) * Math.cos(v * 33);
      if (mar && u > 0.85) h = -20;
      alturas[r * lado + c] = h;
      min = Math.min(min, h); max = Math.max(max, h);
    }
  }
  return { area: { x0: 0, y0: 0, x1: 1, y1: 1, larguraM, profundidadeM: larguraM }, largura: lado, altura: lado, alturas, min, max, zoom: 13, faltaram: 0 };
}

/** Arestas que não têm exatamente duas faces, dentro de uma parte. */
function abertasNaParte(malha, parte) {
  const ind = malha.indices, cont = new Map();
  for (let t = parte.primeiroTriangulo * 3; t < (parte.primeiroTriangulo + parte.numTriangulos) * 3; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = ind[t + k], b = ind[t + ((k + 1) % 3)];
      const ch = a < b ? `${a},${b}` : `${b},${a}`;
      cont.set(ch, (cont.get(ch) || 0) + 1);
    }
  }
  let n = 0;
  for (const v of cont.values()) if (v !== 2) n++;
  return n;
}

const dados = dadosFalsos();
const TRES = [{ filamento: 3 }, { filamento: 1, desde: 300 }, { filamento: 4, desde: 650 }];

test('receita M2a: padrões, faixas e receita antiga de uma cor', () => {
  const r = normalizar({});
  assert.equal(r.superficie, 'liso');
  assert.equal(r.degraus, 12);
  assert.deepEqual(r.faixas, [{ filamento: 1 }], 'terreno no slot 1 (a cor do terreno tirada do mapa)');
  assert.equal(r.mar, 2);
  assert.equal(r.paleta, 2);
  assert.equal(r.funduraCor, 0.6);
  const x = normalizar({ superficie: 'escada', degraus: 99, funduraCor: 0, mar: 9, faixas: [{ filamento: 3 }, { filamento: 1, desde: 500 }, { filamento: 4, desde: 200 }, { filamento: 2, desde: 900 }, { filamento: 2, desde: 1000 }] });
  assert.equal(x.superficie, 'liso');
  assert.equal(x.degraus, 40);
  assert.equal(x.funduraCor, 0.2);
  assert.equal(x.mar, 2);
  assert.equal(x.faixas.length, 4, 'no máximo 4 faixas (4 slots do AMS)');
  assert.deepEqual(x.faixas.map((f) => f.desde ?? null), [null, 500, 500, 900], 'as alturas sobem de baixo para cima');
});

test('filamentos do AMS: 1 preto e 4 branco fixos, 2 e 3 editáveis', () => {
  const l = normalizarFilamentos([{ nome: 'Rosa', cor: '#ff00aa' }, { nome: 'Azul', cor: '#1565C0' }, { nome: 'Verde', cor: 'verde' }, { nome: 'Amarelo', cor: '#ffff00' }]);
  assert.deepEqual(l.map((s) => s.nome), ['Preto', 'Azul', 'Verde', 'Branco']);
  assert.deepEqual(l.map((s) => s.cor), ['#1A1A1A', '#1565C0', FILAMENTOS_PADRAO[2].cor, '#FFFFFF'], 'cor errada volta para a de fábrica');
  assert.deepEqual(normalizarFilamentos(null).map((s) => s.nome), ['Preto', 'Azul-marinho', 'Bege', 'Branco']);
  assert.equal(filamentosDaMalha(l)[1].cor, '#1565C0');
});

test('contas das faixas: altitude ↔ z, faixa de cada altura e "dividir por igual"', () => {
  const A = { base: 3, ref: 0, escalaZ: 0.025, nivel: 0 };
  assert.equal(zDaAltitude(A, 400), 13);
  assert.equal(zDaAltitude(A, -50), 3, 'abaixo da água fica na base');
  assert.equal(altitudeDoZ(A, 13), 400);
  assert.equal(faixaDaAltitude(TRES, 100), 0);
  assert.equal(faixaDaAltitude(TRES, 300), 1);
  assert.equal(faixaDaAltitude(TRES, 2000), 2);
  assert.deepEqual(dividirFaixas(3, { min: 50, max: 950 }, 0), [350, 650]);
  assert.deepEqual(dividirFaixas(2, { min: -20, max: 950 }, 0), [500], 'começa no nível da água (475 m, redondo de 50 em 50)');
  assert.deepEqual(dividirFaixas(1, { min: 0, max: 900 }), []);
});

test('quando precisa do manifold-3d: só com mais de uma cor ou degraus', () => {
  const semMar = dadosFalsos({ mar: false });
  assert.equal(precisaDeCores({}, semMar), false, 'uma cor, sem mar');
  assert.equal(precisaDeCores({}, dados), true, 'tem mar azul');
  assert.equal(precisaDeCores({ mar: 1 }, dados), false, 'mar na mesma cor do terreno');
  assert.equal(precisaDeCores({ superficie: 'degraus' }, semMar), true);
  assert.equal(precisaDeCores({ faixas: [{ filamento: 1 }, { filamento: 1, desde: 300 }] }, semMar), false, 'faixas na mesma cor');
  assert.equal(temMar(normalizar({ nivelAgua: 100 }), semMar), true, 'subir o nível da água faz lago');
});

test('uma cor: a peça de antes, sem manifold, com 0 trocas', () => {
  const r = montarRelevo({ formato: 'quadrado', largura: 120 }, dadosFalsos({ mar: false }), { passo: 1.5 });
  assert.equal(r.malha.objetos[0].partes.length, 1);
  assert.equal(r.malha.objetos[0].partes[0].extrusora, 1, 'slot 1 = terreno');
  assert.equal(r.estimativa.trocas, 0);
});

for (const formato of ['quadrado', 'circulo']) {
  test(`liso em 3 faixas e mar (${formato}): partes fechadas, volume igual e cortes na altura certa`, () => {
    const uma = montarRelevo({ formato, largura: 150, mar: 1 }, dados, { passo: 1.2 });
    const r = montarRelevo({ formato, largura: 150, faixas: TRES, mar: 2 }, dados, { passo: 1.2 });
    const partes = r.malha.objetos[0].partes;
    assert.deepEqual(partes.map((p) => p.extrusora), [3, 1, 4, 2]);
    assert.deepEqual(partes.map((p) => p.nome), ['Terreno até 300 m', 'Terreno de 300 a 650 m', 'Terreno acima de 650 m', 'Mar e lagos']);
    for (const p of partes) assert.equal(abertasNaParte(r.malha, p), 0, `${p.nome} fechada`);
    const vol = r.partes.reduce((s, p) => s + p.volume, 0);
    assert.ok(Math.abs(vol - uma.medidas.volume) / uma.medidas.volume < 0.002, `o volume não muda com as cores (${vol.toFixed(0)} × ${uma.medidas.volume.toFixed(0)})`);
    const z300 = zDaAltitude(r.alturas, 300), z650 = zDaAltitude(r.alturas, 650);
    assert.ok(Math.abs(r.partes[0].zMax - z300) < 1e-3 && Math.abs(r.partes[1].zMin - z300) < 1e-3, 'corte dos 300 m');
    assert.ok(Math.abs(r.partes[1].zMax - z650) < 1e-3 && Math.abs(r.partes[2].zMin - z650) < 1e-3, 'corte dos 650 m');
    const mar = r.partes[3];
    assert.ok(Math.abs(mar.zMin - (3 - 0.6)) < 1e-3 && mar.zMax < 3.02, `mar numa capa de 0,6 mm na altura da água (${mar.zMin.toFixed(2)} a ${mar.zMax.toFixed(2)})`);
    // mar: 4 camadas de 0,16 mm com duas cores (1 troca cada) + 2 trocas entre as faixas
    assert.equal(r.estimativa.trocas, 6);
    assert.equal(r.estimativa.misturadas, 4);
  });
}

test('degraus: múltiplos da camada, cada degrau dentro do de baixo e de uma cor só', () => {
  const r = montarRelevo({ formato: 'quadrado', largura: 150, superficie: 'degraus', degraus: 10, faixas: TRES, mar: 2 }, dados, { passo: 1.2 });
  const partes = r.malha.objetos[0].partes;
  for (const p of partes) assert.equal(abertasNaParte(r.malha, p), 0, `${p.nome} fechada`);
  const passo = r.medidas.passoDegrau;
  assert.ok(Math.abs(passo / CAMADA - Math.round(passo / CAMADA)) < 1e-6, `degrau de ${passo} mm = camadas inteiras`);
  // toda altura de vértice é a base, o fundo do mar ou o topo de um degrau
  const p = r.malha.posicoes;
  const alturas = new Set();
  for (let i = 2; i < p.length; i += 3) alturas.add(Math.round(p[i] * 1000) / 1000);
  for (const z of alturas) {
    const k = (z - 3) / passo;
    assert.ok(z === 0 || Math.abs(z - 2.4) < 1e-3 || Math.abs(k - Math.round(k)) < 1e-3, `z = ${z} fora dos degraus`);
  }
  // nada no ar: cada camada (fatia) fica dentro da de baixo
  const { Manifold: M, Mesh } = wasm;
  const mesh = new Mesh({ numProp: 3, vertProperties: p, triVerts: r.malha.indices });
  mesh.merge();
  const solido = new M(mesh);
  let anterior = solido.slice(1);
  for (let z = 3 + passo / 2; z < r.medidas.altura; z += passo) {
    const cs = solido.slice(z);
    assert.ok(cs.subtract(anterior).area() < 0.05, `degrau em ${z.toFixed(2)} mm não sai para fora do de baixo`);
    anterior = cs;
  }
  // cada degrau de uma cor: as trocas são só as do mar e as das 2 mudanças de faixa
  assert.ok(r.estimativa.trocas <= 6, `${r.estimativa.trocas} trocas`);
  assert.ok(r.info.triangulos < 60000, `degraus são leves (${r.info.triangulos} triângulos)`);
});

test('estimativa de trocas: camada a camada, começando pelo filamento carregado', () => {
  assert.equal(estimarTrocas([{ filamento: 4, zMin: 0, zMax: 10 }], 10).trocas, 0);
  // duas faixas empilhadas: uma troca
  assert.equal(estimarTrocas([{ filamento: 3, zMin: 0, zMax: 5 }, { filamento: 4, zMin: 5, zMax: 10 }], 10).trocas, 1);
  // duas cores em todas as camadas (rua subindo o morro): ~1 troca por camada
  const e = estimarTrocas([{ filamento: 3, zMin: 0, zMax: 10 }, { filamento: 1, zMin: 0, zMax: 10 }], 10);
  assert.equal(e.camadas, 1 + Math.ceil((10 - 0.2) / CAMADA - 1e-9));
  assert.equal(e.trocas, e.camadas, 'uma troca por camada');
  assert.equal(e.segundos, e.trocas * 60);
});

test('peça de 252 mm em 3 faixas e mar na malha completa (0,5 mm): fechada e em poucos segundos', () => {
  const grande = dadosFalsos({ lado: 701 });
  const t0 = performance.now();
  const r = montarRelevo({ formato: 'quadrado', largura: 252, faixas: TRES, mar: 2 }, grande, { passo: 0.5 });
  const ms = performance.now() - t0;
  for (const p of r.malha.objetos[0].partes) assert.equal(abertasNaParte(r.malha, p), 0, `${p.nome} fechada`);
  assert.ok(ms < 20000, `montou em ${(ms / 1000).toFixed(1)} s`);
  console.log(`  252 mm, 3 faixas + mar: ${r.info.triangulos.toLocaleString('pt-BR')} triângulos em ${(ms / 1000).toFixed(1)} s`);
});
