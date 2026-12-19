// Mapas (bloco M2b): água e áreas verdes do OpenStreetMap — consulta, leitura da
// resposta do Overpass, download com servidor reserva, e as camadas na peça nos três modos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Manifold from 'manifold-3d';
import opentype from 'opentype.js';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { consultaOverpass, lerOverpass, baixarOsm, juntarAneis, contarOsm, osmValido, VERSAO_OSM } from '../../js/mapas/osm.js';
import { montarRelevo, precisaDeCores, usaOsm } from '../../js/mapas/cores.js';
import { normalizar, aplicarModo } from '../../js/mapas/padroes.js';
import { areaNoMundo, limitesEmGraus } from '../../js/mapas/geo.js';
import { respostaOverpassFalsa, bboxDaConsulta } from '../osm-falso.mjs';

const wasm = await Manifold();
wasm.setup();
registrarBiblioteca('manifold', wasm);
registrarBiblioteca('clipper', clipper);
registrarBiblioteca('opentype', opentype);
const arquivoFonte = readFileSync(new URL('../../assets/fontes/Righteous-Regular.ttf', import.meta.url));
const fonte = opentype.parse(arquivoFonte.buffer.slice(arquivoFonte.byteOffset, arquivoFonte.byteOffset + arquivoFonte.length));

const CENTRO = [-3.872, -38.712];
const AREA = areaNoMundo(CENTRO, 12000, 1);

/** Serra de mentira na área de verdade (alturas em u, v) com mar a leste (u > 0,85). */
function dadosFalsos({ lado = 241, mar = true, osm = null } = {}) {
  const alturas = new Float32Array(lado * lado);
  let min = Infinity, max = -Infinity;
  for (let r = 0; r < lado; r++) {
    for (let c = 0; c < lado; c++) {
      const u = c / (lado - 1), v = r / (lado - 1);
      const dx = (u - 0.45) * 12000, dy = (v - 0.5) * 12000;
      let h = 50 + 800 * Math.exp(-(dx * dx + dy * dy) / (2 * 2500 * 2500)) + 20 * Math.sin(u * 30);
      if (mar && u > 0.85) h = -20;
      alturas[r * lado + c] = h;
      min = Math.min(min, h); max = Math.max(max, h);
    }
  }
  return { area: AREA, largura: lado, altura: lado, alturas, min, max, zoom: 13, faltaram: 0, osm };
}

const json = respostaOverpassFalsa(limitesEmGraus(AREA));
const osm = lerOverpass(json, AREA);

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

test('consulta do Overpass: retângulo da área (sul, oeste, norte, leste), água, rios e verde', () => {
  const q = consultaOverpass(limitesEmGraus(AREA));
  const b = bboxDaConsulta(q);
  assert.ok(b.sul < CENTRO[0] && b.norte > CENTRO[0] && b.oeste < CENTRO[1] && b.leste > CENTRO[1]);
  assert.ok(Math.abs((b.leste - b.oeste) * 111320 * Math.cos(CENTRO[0] * Math.PI / 180) - 12000) < 50, 'largura da área em graus');
  for (const t of ['"natural"="water"', '"landuse"="reservoir"', 'river|stream|canal', 'park|garden', '"natural"="wood"', 'out geom']) assert.ok(q.includes(t), t);
});

test('leitura da resposta: áreas fechadas, multipolígono juntado pelas pontas, linhas e lixo de fora', () => {
  assert.equal(osm.versao, VERSAO_OSM);
  assert.ok(osmValido(osm));
  assert.deepEqual(contarOsm(osm), { agua: 3, verde: 2, rios: 2, ruas: 0, ferrovia: 0, trilhas: 0 });
  const lagoa = osm.agua[1];
  assert.equal(lagoa.length, 2, 'a lagoa tem o anel de fora (juntado de 2 caminhos) e a ilha');
  assert.ok(lagoa[0] instanceof Float32Array);
  // o açude fica em u ≈ 0,30, v ≈ 0,70 (coordenadas da área)
  const a = osm.agua[0][0];
  let su = 0, sv = 0;
  for (let i = 0; i < a.length; i += 2) { su += a[i]; sv += a[i + 1]; }
  assert.ok(Math.abs(su / (a.length / 2) - 0.3) < 0.01 && Math.abs(sv / (a.length / 2) - 0.7) < 0.01);
  assert.deepEqual(osm.rios.map((r) => r.c), ['river', 'stream']);
  // juntar anéis: pedaços soltos que não fecham saem
  const p = (lat, lon) => ({ lat, lon });
  assert.equal(juntarAneis([[p(0, 0), p(0, 1)], [p(0, 1), p(1, 1)], [p(0, 0), p(1, 1)]]).length, 1);
  assert.equal(juntarAneis([[p(0, 0), p(0, 1)], [p(5, 5), p(6, 6)]]).length, 0);
  const zero = { agua: 0, verde: 0, rios: 0, ruas: 0, ferrovia: 0, trilhas: 0 };
  assert.deepEqual(contarOsm(lerOverpass({ elements: [] }, AREA)), zero);
  assert.deepEqual(contarOsm(lerOverpass(null, AREA)), zero);
});

test('download: POST ao Overpass, servidor reserva quando o primeiro falha, erro amigável', async () => {
  const pedidos = [];
  const buscar = async (url, op) => {
    pedidos.push({ url, op });
    if (pedidos.length === 1) return { ok: false, status: 504, json: async () => ({}) };
    const q = decodeURIComponent(op.body.slice(5));
    return { ok: true, status: 200, json: async () => respostaOverpassFalsa(bboxDaConsulta(q)) };
  };
  const baixado = await baixarOsm(AREA, { buscar, enderecos: ['https://a.exemplo/api', 'https://b.exemplo/api'] });
  assert.equal(pedidos.length, 2);
  assert.equal(pedidos[0].op.method, 'POST');
  assert.ok(pedidos[0].op.body.startsWith('data='));
  assert.deepEqual(contarOsm(baixado), { agua: 3, verde: 2, rios: 2, ruas: 0, ferrovia: 0, trilhas: 0 });
  await assert.rejects(() => baixarOsm(AREA, { buscar: async () => { throw new TypeError('Failed to fetch'); }, enderecos: ['x', 'y'] }), /sem internet/);
  await assert.rejects(() => baixarOsm(AREA, { buscar: async () => ({ ok: true, json: async () => ({ remark: 'runtime error: Query timed out' }) }), enderecos: ['x'] }), /grande demais/);
});

test('receita M2b: camadas, modos (uma cor, econômico, detalhado) e receitas antigas', () => {
  const r = normalizar({});
  assert.equal(r.modoCores, 'economico');
  assert.deepEqual(r.camadas, {
    ruas: { modo: 'relevo', filamento: 4 }, ferrovia: { modo: 'nao', filamento: 4 }, trilhas: { modo: 'nao', filamento: 4 },
    rios: { modo: 'relevo', filamento: 2 }, agua: { modo: 'cor', filamento: 2 }, verde: { modo: 'nao', filamento: 3 },
  });
  assert.equal(r.credito, true);
  const x = normalizar({ camadas: { verde: { modo: 'relevo', filamento: 9 }, agua: { modo: 'xx' } }, modoCores: 'zz', credito: false });
  assert.deepEqual(x.camadas.verde, { modo: 'nao', filamento: 3 }, 'verde não fica "no relevo"');
  assert.equal(x.camadas.agua.modo, 'cor');
  assert.equal(x.modoCores, 'economico');
  assert.equal(x.credito, false);
  const uma = aplicarModo({ faixas: [{ filamento: 1 }, { filamento: 3, desde: 500 }], mar: 2 }, 'uma');
  assert.deepEqual(uma.faixas, [{ filamento: 1 }]);
  assert.equal(uma.mar, 1);
  assert.deepEqual(Object.values(uma.camadas).map((c) => c.modo), ['relevo', 'nao', 'nao', 'relevo', 'relevo', 'nao']);
  assert.equal(uma.modoCores, 'uma');
  const eco = aplicarModo(uma, 'economico');
  assert.equal(eco.mar, 2, 'o mar volta a ter cor');
  assert.deepEqual(Object.values(eco.camadas).map((c) => c.modo), ['relevo', 'nao', 'nao', 'relevo', 'cor', 'nao']);
  const det = aplicarModo(eco, 'detalhado');
  assert.deepEqual(Object.values(det.camadas).map((c) => c.modo), ['cor', 'nao', 'nao', 'cor', 'cor', 'cor'], 'ferrovia e trilhas só se o Yuri ligar');
  assert.ok(Object.values(det.camadas).every((c) => c.filamento !== 1), 'colorida nunca na cor do terreno');
  assert.equal(det.camadas.ruas.filamento, 4, 'ruas coloridas no slot 4 (a cor das ruas)');
  const comTrem = aplicarModo({ camadas: { ferrovia: { modo: 'cor' } } }, 'uma');
  assert.equal(comTrem.camadas.ferrovia.modo, 'relevo', 'ferrovia ligada: no modo uma cor fica no relevo');
  assert.equal(aplicarModo(det, 'personalizado').modoCores, 'personalizado');
});

test('quando usa o OpenStreetMap (e precisa do manifold-3d)', () => {
  const d = dadosFalsos({ osm, mar: false });
  assert.equal(usaOsm({}, d), true);
  assert.equal(precisaDeCores({ mar: 1 }, d), true, 'açude colorido');
  assert.equal(usaOsm(aplicarModo({}, 'uma'), d), true, 'uma cor: rios e açudes marcados no relevo');
  assert.equal(usaOsm({ camadas: { ruas: { modo: 'nao' }, agua: { modo: 'nao' }, rios: { modo: 'nao' }, verde: { modo: 'nao' } } }, d), false);
  assert.equal(usaOsm({}, dadosFalsos({ mar: false })), false, 'sem dados baixados');
  assert.equal(usaOsm({}, dadosFalsos({ mar: false, osm: { ...osm, versao: 0 } })), false, 'dados de versão velha');
});

const BASE = { formato: 'quadrado', largura: 150, mar: 2 };

test('econômico: açude e lagoa coloridos (com a ilha), rio em sulco, poça e riacho de fora', () => {
  const dados = dadosFalsos({ osm });
  const liso = montarRelevo({ ...BASE, mar: 1, camadas: { agua: { modo: 'nao' }, rios: { modo: 'nao' } } }, dados, { passo: 1 });
  const r = montarRelevo({ ...BASE, credito: false }, dados, { passo: 1 });
  const partes = r.malha.objetos[0].partes;
  assert.deepEqual(partes.map((p) => `${p.nome}:${p.extrusora}`), ['Terreno:1', 'Mar e lagos + Açudes e lagoas:2']);
  for (const p of partes) assert.equal(abertasNaParte(r.malha, p), 0, `${p.nome} fechada`);
  assert.deepEqual(Object.keys(r.camadas).sort(), ['agua', 'rios']);
  assert.equal(r.camadas.agua.modo, 'cor');
  assert.equal(r.camadas.rios.modo, 'relevo');
  // açude (raio 7,5 mm) + lagoa (raio 9 mm com ilha de 3 mm): a poça de 0,3 mm sumiu
  const esperado = Math.PI * (7.5 ** 2 + 9 ** 2 - 3 ** 2);
  assert.ok(Math.abs(r.camadas.agua.area - esperado) / esperado < 0.03, `área da água ${r.camadas.agua.area.toFixed(0)} mm² (esperado ${esperado.toFixed(0)})`);
  // rio de 1,2 mm de largura cruzando a peça (o riacho não entra a 80 m por mm)
  const comprimento = r.camadas.rios.area / 1.2;
  assert.ok(comprimento > 140 && comprimento < 200, `rio com ${comprimento.toFixed(0)} mm de comprimento`);
  // volumes: as cores não mudam o volume; o sulco do rio tira uns 0,6 mm × a área dele
  const vol = r.partes.reduce((s, p) => s + p.volume, 0);
  const sulco = liso.medidas.volume - vol;
  assert.ok(sulco > 0.6 * r.camadas.rios.area * 0.85 && sulco < 0.6 * r.camadas.rios.area * 1.15, `sulco de ${sulco.toFixed(0)} mm³`);
  // a capa da água segue o terreno: fica 0,6 mm abaixo do topo, acima da base
  const agua = r.partes[1];
  assert.ok(agua.zMin > 2.3 && agua.zMax > 5, `capa da água de ${agua.zMin.toFixed(2)} a ${agua.zMax.toFixed(2)} mm`);
  assert.equal(r.credito, false);
});

test('uma cor: nenhuma troca, açude rebaixado e rio em sulco; detalhado: tudo colorido', () => {
  const dados = dadosFalsos({ osm });
  const uma = montarRelevo(aplicarModo({ ...BASE, credito: false }, 'uma'), dados, { passo: 1 });
  assert.equal(uma.malha.objetos[0].partes.length, 1);
  assert.equal(uma.estimativa.trocas, 0);
  assert.equal(uma.camadas.agua.modo, 'relevo');
  assert.equal(abertasNaParte(uma.malha, uma.malha.objetos[0].partes[0]), 0);
  const det = montarRelevo(aplicarModo({ ...BASE, credito: false }, 'detalhado'), dados, { passo: 1 });
  const partes = det.malha.objetos[0].partes;
  assert.deepEqual(partes.map((p) => `${p.nome}:${p.extrusora}`), ['Terreno:1', 'Mar e lagos + Rios e riachos + Açudes e lagoas:2', 'Parques e matas:3']);
  for (const p of partes) assert.equal(abertasNaParte(det.malha, p), 0, `${p.nome} fechada`);
  // parque (12 × 15 mm) + o pedaço da mata dentro da peça (0 a 0,15 da largura × 0,2 da altura)
  const verde = 15 * 15 + 24.5 * 30; // a região passa 2 mm da borda (a coluna corta)
  assert.ok(Math.abs(det.camadas.verde.area - verde) / verde < 0.06, `verde de ${det.camadas.verde.area.toFixed(0)} mm² (esperado ${verde})`);
  assert.ok(det.estimativa.trocas > uma.estimativa.trocas);
});

test('verde com filamento próprio, rio por cima do verde, degraus coloridos só no topo', () => {
  const dados = dadosFalsos({ osm });
  const r = montarRelevo({ ...BASE, credito: false, superficie: 'degraus', degraus: 8, camadas: { agua: { modo: 'cor', filamento: 2 }, rios: { modo: 'cor', filamento: 4 }, verde: { modo: 'cor', filamento: 3 } } }, dados, { passo: 1 });
  const partes = r.malha.objetos[0].partes;
  assert.deepEqual(partes.map((p) => p.extrusora), [1, 2, 4, 3]);
  for (const p of partes) assert.equal(abertasNaParte(r.malha, p), 0, `${p.nome} fechada`);
  const rio = r.partes.find((p) => p.filamento === 4);
  assert.ok(rio.volume > 0.6 * r.camadas.rios.area * 0.8, 'rio colorido em capa de 0,6 mm');
});

test('crédito "© OpenStreetMap" gravado no fundo, espelhado, só quando a peça usa os dados', () => {
  const dados = dadosFalsos({ osm });
  const sem = montarRelevo({ ...BASE, credito: false }, dados, { passo: 1, fonte });
  const com = montarRelevo({ ...BASE }, dados, { passo: 1, fonte });
  assert.equal(com.credito, true);
  const tirado = sem.partes[0].volume - com.partes[0].volume;
  assert.ok(tirado > 3 && tirado < 40, `letras de 0,36 mm de fundo (${tirado.toFixed(1)} mm³)`);
  // vértices novos no fundo: entre 0 e 0,36 mm, perto do meio da peça
  const p = com.malha.posicoes;
  let n = 0, xMin = Infinity, xMax = -Infinity;
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 2] - 0.36) < 1e-4) { n++; xMin = Math.min(xMin, p[i]); xMax = Math.max(xMax, p[i]); }
  assert.ok(n > 50 && xMin > -60 && xMax < 60 && xMax - xMin > 30, `texto no fundo (${n} pontos, de ${xMin.toFixed(0)} a ${xMax.toFixed(0)} mm)`);
  // sem nada do OpenStreetMap na peça: sem crédito
  const nada = montarRelevo({ ...BASE, camadas: { ruas: { modo: 'nao' }, agua: { modo: 'nao' }, rios: { modo: 'nao' }, verde: { modo: 'nao' } } }, dados, { passo: 1, fonte });
  assert.equal(nada.credito, false);
  // peça pequena: as letras diminuem; pequena demais: aviso
  const pequena = montarRelevo({ ...BASE, largura: 30 }, dados, { passo: 0.6, fonte });
  assert.ok(pequena.credito || pequena.avisos.some((a) => /crédito/.test(a)));
});

test('fonte do crédito tem o "©"', () => {
  assert.ok(fonte.charToGlyphIndex('©') > 0);
});

test('peça de 252 mm com água, rio e crédito na malha completa (0,5 mm): fechada e em poucos segundos', () => {
  const dados = dadosFalsos({ osm, lado: 401 });
  const t0 = performance.now();
  const r = montarRelevo({ ...BASE, largura: 252, faixas: [{ filamento: 3 }, { filamento: 4, desde: 400 }] }, dados, { passo: 0.5, fonte });
  const ms = performance.now() - t0;
  const partes = r.malha.objetos[0].partes;
  for (const p of partes) assert.equal(abertasNaParte(r.malha, p), 0, `${p.nome} fechada`);
  assert.equal(r.credito, true);
  assert.ok(ms < 30000, `${(ms / 1000).toFixed(1)} s, ${r.info.triangulos.toLocaleString('pt-BR')} triângulos`);
  console.log(`252 mm com camadas: ${(ms / 1000).toFixed(1)} s, ${r.info.triangulos.toLocaleString('pt-BR')} triângulos, ${partes.length} partes`);
});
