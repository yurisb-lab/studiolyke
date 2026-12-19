// Mapas (bloco M1): contas do mapa, receita e busca.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  paraMundo, doMundo, metrosPorPixel, zoomPara, distancia, areaNoMundo, limitesEmGraus, textoDistancia, textoCoordenadas,
} from '../../js/mapas/geo.js';
import { normalizar, proporcaoDe, RELEVO_PADRAO } from '../../js/mapas/padroes.js';
import { lerResultado } from '../../js/mapas/busca.js';

const perto = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b} (±${tol})`);

test('Mercator: ida e volta e pontos conhecidos', () => {
  for (const [lat, lon] of [[0, 0], [-3.872, -38.712], [51.5, -0.12], [-33.9, 151.2], [80, 170]]) {
    const [x, y] = paraMundo(lat, lon);
    const [la, lo] = doMundo(x, y);
    perto(la, lat, 1e-9, 'lat'); perto(lo, lon, 1e-9, 'lon');
  }
  assert.deepEqual(paraMundo(0, 0), [0.5, 0.5]);
  perto(paraMundo(0, -180)[0], 0, 1e-12, 'x de 180° O');
  perto(paraMundo(85.05112878, 0)[1], 0, 1e-6, 'y no topo do mapa');
});

test('metros por pixel e zoom para uma largura no chão', () => {
  // no equador, zoom 0: 40.075 km em 256 px
  perto(metrosPorPixel(0, 0), 156543.03, 0.01, 'zoom 0 no equador');
  perto(metrosPorPixel(14, -3.872), 9.53, 0.01, 'zoom 14 em Maranguape');
  const z = zoomPara(12000, 500, -3.872);
  perto(metrosPorPixel(z, -3.872) * 500, 12000, 1e-6, '12 km em 500 px');
});

test('área no mundo: largura no chão certa, proporção e limites', () => {
  const c = [-3.872, -38.712];
  const a = areaNoMundo(c, 12000, 1.5);
  const lim = limitesEmGraus(a);
  const largura = distancia(c[0], lim.oeste, c[0], lim.leste);
  const altura = distancia(lim.norte, c[1], lim.sul, c[1]);
  perto(largura, 12000, 12000 * 0.002, 'largura de 12 km');
  perto(altura, 8000, 8000 * 0.003, 'profundidade = largura / 1,5');
  assert.ok(lim.norte > lim.sul && lim.leste > lim.oeste, 'norte em cima, leste à direita');
  perto((lim.oeste + lim.leste) / 2, c[1], 1e-9, 'centro na longitude');
});

test('textos de distância e coordenadas', () => {
  assert.equal(textoDistancia(850), '850 m');
  assert.equal(textoDistancia(12400), '12,4 km');
  assert.equal(textoDistancia(2345), '2,35 km');
  assert.equal(textoCoordenadas(-3.872, -38.712), '3,872° S, 38,712° O');
});

test('receita dos Mapas: padrão, limites e proporção', () => {
  const r = normalizar({});
  assert.equal(r.formato, 'quadrado');
  assert.deepEqual(r.centro, [...RELEVO_PADRAO.centro]);
  const x = normalizar({ largura: 400, profundidade: 5, formato: 'losango', centro: ['a', 9], larguraArea: 10, exagero: 9000, filamento: 7 });
  assert.equal(x.largura, 252, 'no máximo a mesa útil da A1');
  assert.equal(x.profundidade, 30);
  assert.equal(x.formato, 'quadrado');
  assert.deepEqual(x.centro, [RELEVO_PADRAO.centro[0], 9]);
  assert.equal(x.larguraArea, 200);
  assert.equal(x.exagero, 500);
  assert.equal(x.filamento, undefined, 'a cor única da v0.0.3 virou a primeira faixa');
  assert.deepEqual(x.faixas, [{ filamento: 1 }], 'filamento 7 não existe: volta para o do terreno');
  assert.deepEqual(normalizar({ filamento: 2 }).faixas, [{ filamento: 2 }], 'receita guardada da v0.0.3 mantém a cor');
  assert.equal(proporcaoDe({ formato: 'retangulo', largura: 150, profundidade: 100 }), 1.5);
  assert.equal(proporcaoDe({ formato: 'circulo', largura: 150, profundidade: 100 }), 1);
});

test('busca: resultado do Nominatim vira lugar do app', () => {
  const r = lerResultado({
    lat: '-3.8914', lon: '-38.6853', name: 'Maranguape', addresstype: 'municipality',
    display_name: 'Maranguape, Região Geográfica Imediata de Fortaleza, Ceará, Região Nordeste, 61940-000, Brasil',
    boundingbox: ['-4.0432', '-3.7458', '-38.8371', '-38.5366'],
    geojson: { type: 'Polygon', coordinates: [[[-38.8, -4], [-38.5, -4], [-38.5, -3.7], [-38.8, -4]]] },
  });
  assert.equal(r.nome, 'Maranguape');
  assert.equal(r.detalhe, 'Ceará, Região Nordeste, Brasil');
  assert.deepEqual(r.centro, [-3.8914, -38.6853]);
  assert.deepEqual(r.limites, { sul: -4.0432, norte: -3.7458, oeste: -38.8371, leste: -38.5366 });
  assert.equal(r.contorno.type, 'Polygon');
  assert.equal(lerResultado({ lat: '1', lon: '2', display_name: 'Ponto', geojson: { type: 'Point' } }).contorno, null);
});

// ---------------- M1b: alturas e relevo ----------------


import { decodificarTerrarium, escolherZoom, ladrilhosDa, montarGrade, alturaEm, baixarRelevo, MAX_LADRILHOS } from '../../js/mapas/terreno.js';
import { gerarRelevo, contornoDaPeca, densificar, areaDoAnel } from '../../js/mapas/relevo.js';
import { doMundo as doMundoT } from '../../js/mapas/geo.js';



/** Arestas que não fecham (cada aresta precisa de 2 triângulos, em sentidos opostos). */
function arestasRuins(indices) {
  const ar = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = indices[t + k], b = indices[t + (k + 1) % 3];
      const chave = a < b ? a * 4294967296 + b : b * 4294967296 + a;
      const x = ar.get(chave) || [0, 0];
      x[0]++; x[1] += a < b ? 1 : -1;
      ar.set(chave, x);
    }
  }
  let ruins = 0;
  for (const [, x] of ar) if (x[0] !== 2 || x[1] !== 0) ruins++;
  return ruins;
}
function triangulosAchatados(pos, ind) {
  let n = 0;
  for (let t = 0; t < ind.length; t += 3) {
    const a = ind[t] * 3, b = ind[t + 1] * 3, c = ind[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-9) n++;
  }
  return n;
}

/** Grade de alturas de mentira: um morro de "pico" m no meio, mar a leste. */
function dadosFalsos({ larguraM = 12000, proporcao = 1, pico = 900, mar = true, lado = 301 } = {}) {
  const largura = lado, altura = Math.round((lado - 1) / proporcao) + 1;
  const alturas = new Float32Array(largura * altura);
  let min = Infinity, max = -Infinity;
  for (let r = 0; r < altura; r++) {
    for (let c = 0; c < largura; c++) {
      const u = c / (largura - 1), v = r / (altura - 1);
      const dx = (u - 0.45) * larguraM, dy = (v - 0.5) * larguraM / proporcao;
      let h = 50 + pico * Math.exp(-(dx * dx + dy * dy) / (2 * 2500 * 2500));
      if (mar && u > 0.85) h = -20;
      alturas[r * largura + c] = h;
      min = Math.min(min, h); max = Math.max(max, h);
    }
  }
  return { area: { x0: 0, y0: 0, x1: 1, y1: 1, larguraM, profundidadeM: larguraM / proporcao }, largura, altura, alturas, min, max, zoom: 13, faltaram: 0 };
}

test('terrarium: cor vira altura em metros', () => {
  const rgba = new Uint8Array([128, 0, 0, 255, 131, 132, 128, 255, 127, 236, 0, 255]);
  assert.deepEqual([...decodificarTerrarium(rgba)], [0, 900.5, -20]);
});

test('zoom dos ladrilhos: detalhe suficiente sem passar do limite', () => {
  // 12 km em Maranguape: ~19 m por pixel no zoom 13 dá ~630 px; o 14 passa de 700
  const [cx, cy] = [0.392467, 0.510757];
  const w = 12000 / (40075016.686 * Math.cos(-3.872 * Math.PI / 180));
  const area = { x0: cx - w / 2, y0: cy - w / 2, x1: cx + w / 2, y1: cy + w / 2 };
  const z = escolherZoom(area);
  assert.equal(z, 14);
  assert.ok(ladrilhosDa(area, z).length <= MAX_LADRILHOS);
  // área enorme (estado inteiro): zoom baixo, poucos ladrilhos
  const grande = { x0: 0.38, y0: 0.50, x1: 0.40, y1: 0.52 };
  assert.ok(ladrilhosDa(grande, escolherZoom(grande)).length <= MAX_LADRILHOS);
  assert.ok(escolherZoom({ x0: 0.5, y0: 0.5, x1: 0.5000001, y1: 0.5000001 }) === 14, 'área minúscula: zoom máximo');
});

test('grade de alturas a partir dos ladrilhos (bilinear, norte em cima)', async () => {
  // ladrilhos em que a altura cresce para o leste e para o sul, 1 m por pixel global
  const z = 10, n = 2 ** z;
  const area = { x0: 300.2 / n, y0: 500.3 / n, x1: 301.7 / n, y1: 501.1 / n, larguraM: 1, profundidadeM: 1 };
  const lista = ladrilhosDa(area, z);
  assert.equal(lista.length, 4);
  const ladrilhos = new Map();
  for (const t of lista) {
    const h = new Float32Array(65536);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) h[j * 256 + i] = (t.i * 256 + i + 0.5) + 2 * (t.j * 256 + j + 0.5);
    ladrilhos.set(`${t.i},${t.j}`, h);
  }
  const g = montarGrade(area, z, ladrilhos);
  const esperado = (u, v) => (area.x0 + (area.x1 - area.x0) * u) * n * 256 + 2 * (area.y0 + (area.y1 - area.y0) * v) * n * 256;
  perto(g.alturas[0], esperado(0, 0), 0.05, 'canto noroeste');
  perto(g.alturas[g.alturas.length - 1], esperado(1, 1), 0.05, 'canto sudeste');
  perto(alturaEm(g, 0.5, 0.25), esperado(0.5, 0.25), 0.05, 'meio');
  assert.ok(g.largura > 300 && g.altura > 150 && g.faltaram === 0);
  // baixar: com "fetch" e decodificador de mentira, cada ladrilho uma vez
  let pedidos = 0;
  const buscar = async (url) => { pedidos++; assert.match(url, /terrarium\/\d+\/\d+\/\d+\.png$/); return { ok: true, status: 200, blob: async () => url }; };
  const decodificar = async (url) => {
    const [, zz, x, y] = /(\d+)\/(\d+)\/(\d+)\.png$/.exec(url).map(Number);
    const rgba = new Uint8Array(65536 * 4);
    for (let j = 0; j < 256; j++) {
      for (let i = 0; i < 256; i++) {
        const [lat] = doMundoT((x + (i + 0.5) / 256) / 2 ** zz, (y + (j + 0.5) / 256) / 2 ** zz);
        const v = 100 + lat * 10 + 32768;
        const o = (j * 256 + i) * 4;
        rgba[o] = Math.floor(v / 256); rgba[o + 1] = Math.floor(v) % 256; rgba[o + 2] = Math.floor((v % 1) * 256); rgba[o + 3] = 255;
      }
    }
    return rgba;
  };
  let ultimo = null;
  const d = await baixarRelevo({ x0: 0.3924, y0: 0.5107, x1: 0.3928, y1: 0.5111, larguraM: 1800, profundidadeM: 1800 }, { buscar, decodificar, aoProgresso: (f, t) => { ultimo = [f, t]; } });
  assert.equal(pedidos, ultimo[1]);
  assert.equal(ultimo[0], ultimo[1]);
  assert.ok(d.max > d.min && d.max < 100 && d.min > 50, `alturas pela latitude (${d.min}…${d.max})`);
  assert.ok(alturaEm(d, 0.5, 0) > alturaEm(d, 0.5, 1), 'o norte (lat maior) fica em cima');
});

test('contorno da peça: anéis no sentido certo, com pontos a cada passo', () => {
  const q = contornoDaPeca({ formato: 'quadrado', largura: 100, profundidade: 50 }, 0.5);
  assert.equal(q.largura, 100); assert.equal(q.profundidade, 100);
  assert.equal(q.aneis[0].pontos.length / 2, 800);
  assert.ok(areaDoAnel(q.aneis[0].pontos) > 0);
  const c = contornoDaPeca({ formato: 'circulo', largura: 120 }, 0.5);
  perto(Math.abs(areaDoAnel(c.aneis[0].pontos)), Math.PI * 60 * 60, 30, 'área do círculo');
  const r = contornoDaPeca({ formato: 'retangulo', largura: 200, profundidade: 80 }, 1);
  assert.equal(r.profundidade, 80);
  assert.equal(densificar([0, 0, 0, 0, 2, 0, 2, 2], 1).length, 2 * 7, 'ponto repetido sai; lados de até 1 mm');
  // polígono com buraco (formato município): o buraco fica no sentido horário
  const m = contornoDaPeca({ formato: 'municipio' }, 1, { largura: 40, profundidade: 40, aneis: [
    { pontos: [-20, -20, -20, 20, 20, 20, 20, -20], buraco: false }, { pontos: [-5, -5, 5, -5, 5, 5, -5, 5], buraco: true },
  ] });
  assert.ok(areaDoAnel(m.aneis[0].pontos) > 0 && areaDoAnel(m.aneis[1].pontos) < 0);
});

for (const [nome, receita, extra] of [
  ['quadrado', { formato: 'quadrado', largura: 150 }, {}],
  ['retângulo', { formato: 'retangulo', largura: 200, profundidade: 100 }, { proporcao: 2 }],
  ['círculo', { formato: 'circulo', largura: 120 }, {}],
]) {
  test(`relevo ${nome}: peça fechada, para fora, no tamanho pedido`, () => {
    const dados = dadosFalsos(extra);
    const r = gerarRelevo({ ...receita, exagero: 200, base: 3, nivelAgua: 0 }, dados, { passo: 1 });
    const { posicoes, indices } = r.malha;
    assert.equal(arestasRuins(indices), 0, 'nenhuma aresta aberta');
    assert.equal(triangulosAchatados(posicoes, indices), 0, 'nenhum triângulo achatado');
    assert.ok(r.medidas.volume > 0, 'volume positivo (faces para fora)');
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity;
    for (let i = 0; i < posicoes.length; i += 3) {
      x0 = Math.min(x0, posicoes[i]); x1 = Math.max(x1, posicoes[i]); y0 = Math.min(y0, posicoes[i + 1]); y1 = Math.max(y1, posicoes[i + 1]); z0 = Math.min(z0, posicoes[i + 2]);
    }
    const tolL = receita.formato === 'circulo' ? 0.1 : 0.01; // o círculo é cortado na grade (menos de um passo)
    perto(x1 - x0, receita.largura, tolL, 'largura');
    perto(y1 - y0, receita.formato === 'retangulo' ? receita.profundidade : receita.largura, tolL, 'profundidade');
    assert.equal(z0, 0, 'fundo na mesa');
    // altura: 850 m de morro (50 → 900, o mar abaixo do nível conta como 0) na escala do chão, × 2
    const escala = receita.largura / dados.area.larguraM;
    perto(r.medidas.altura, 3 + (dados.max - 0) * escala * 2, 0.3, 'ponto mais alto');
    assert.equal(r.malha.objetos[0].partes[0].extrusora, 1, 'filamento 1 (terreno) por padrão');
    assert.equal(r.malha.filamentos.length, 4);
    assert.ok(r.medidas.gramas > 10, `gramas estimados (${r.medidas.gramas.toFixed(0)} g)`);
  });
}

test('relevo: mar plano no nível da água e exagero na altura', () => {
  const dados = dadosFalsos();
  const r = gerarRelevo({ formato: 'quadrado', largura: 100, exagero: 100, base: 2, nivelAgua: 0 }, dados, { passo: 1 });
  const { posicoes } = r.malha;
  // pontos do mar (x > 0,35 × 100 mm do centro): todos na base, plano
  let marMin = Infinity, marMax = -Infinity;
  for (let i = 0; i < posicoes.length; i += 3) {
    if (posicoes[i] > 37 && posicoes[i + 2] > 0) { marMin = Math.min(marMin, posicoes[i + 2]); marMax = Math.max(marMax, posicoes[i + 2]); }
  }
  perto(marMin, 2, 1e-4, 'mar na altura da base'); perto(marMax, 2, 1e-4, 'mar plano');
  const dobro = gerarRelevo({ formato: 'quadrado', largura: 100, exagero: 200, base: 2, nivelAgua: 0 }, dados, { passo: 1 });
  perto(dobro.medidas.relevo, 2 * r.medidas.relevo, 0.05, 'exagero de 200 % dobra o relevo');
  // nível da água a 400 m: tudo abaixo vira plano e o relevo começa ali
  const lago = gerarRelevo({ formato: 'quadrado', largura: 100, exagero: 100, base: 2, nivelAgua: 400 }, dados, { passo: 1 });
  perto(lago.medidas.relevo, (dados.max - 400) * (100 / 12000), 0.05, 'relevo acima da água');
  // área plana: avisa
  const plano = gerarRelevo({ formato: 'quadrado', largura: 100, exagero: 100 }, dadosFalsos({ pico: 10, mar: false }), { passo: 2 });
  assert.ok(plano.avisos.some((a) => /baixinho/.test(a)));
});

test('relevo com buraco no contorno (município com outro dentro) fecha certinho', () => {
  const dados = dadosFalsos({ lado: 101 });
  const poligono = { largura: 80, profundidade: 80, aneis: [
    { pontos: [-40, -40, 40, -40, 40, 40, 0, 10, -40, 40], buraco: false },
    { pontos: [-10, -25, 10, -25, 10, -5, -10, -5], buraco: true },
  ] };
  const r = gerarRelevo({ formato: 'municipio', largura: 80, exagero: 150 }, dados, { passo: 0.8, poligono });
  assert.equal(arestasRuins(r.malha.indices), 0);
  assert.ok(r.medidas.volume > 0);
  assert.ok(r.info.aneis >= 2, `a grade tem a borda de fora e a do buraco (${r.info.aneis})`);
});

test('relevo de 252 mm com passo de 0,5 mm: rápido e no limite de triângulos', () => {
  const dados = dadosFalsos({ lado: 701 });
  const r = gerarRelevo({ formato: 'quadrado', largura: 252 }, dados, { passo: 0.5 });
  assert.equal(arestasRuins(r.malha.indices), 0);
  assert.ok(r.info.triangulos < 600000, `${r.info.triangulos} triângulos`);
  assert.ok(r.info.ms < 4000, `${Math.round(r.info.ms)} ms`);
  console.log(`    252 mm: ${r.info.triangulos} triângulos em ${Math.round(r.info.ms)} ms`);
});

// ---------------- M1c: contorno do município e 3MF ----------------
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { poligonosDe, caixaDoContorno, contornoEmMm, geojsonDe } from '../../js/mapas/geo.js';
import { medidasDaPeca, PASSO_EXPORTAR } from '../../js/mapas/padroes.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { ler3mf } from '../../js/base/io/3mf.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// "Maranguape" de mentira: um contorno com um buraco e uma ilha pequena
const CONTORNO = {
  type: 'MultiPolygon',
  coordinates: [
    [
      [[-38.80, -3.98], [-38.62, -3.99], [-38.55, -3.88], [-38.60, -3.76], [-38.74, -3.75], [-38.83, -3.85], [-38.80, -3.98]],
      [[-38.70, -3.90], [-38.70, -3.86], [-38.66, -3.86], [-38.66, -3.90], [-38.70, -3.90]],
    ],
    [[[-38.52, -3.80], [-38.50, -3.80], [-38.50, -3.78], [-38.52, -3.78], [-38.52, -3.80]]],
  ],
};

test('contorno: GeoJSON, caixa e área do formato município', () => {
  assert.equal(poligonosDe({ type: 'Point', coordinates: [0, 0] }), null);
  assert.equal(poligonosDe({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [0, 1], [0, 0]]] }).length, 1);
  const pol = poligonosDe(CONTORNO);
  assert.equal(pol.length, 2);
  assert.deepEqual(geojsonDe(pol).coordinates, pol);
  const c = caixaDoContorno(pol);
  assert.ok(Math.abs(c.centro[1] - (-38.665)) < 1e-6, String(c.centro));
  assert.ok(c.proporcao > 1.3 && c.proporcao < 1.45, String(c.proporcao)); // 0,33° × 0,24°
  assert.ok(Math.abs(c.larguraM - 36600) < 300, String(c.larguraM));
  // a área do formato é a caixa do contorno, mesmo que o mapa esteja em outro lugar
  const r = normalizar({ formato: 'municipio', centro: [0, 0], larguraArea: 500, largura: 200, municipio: { nome: 'Maranguape', poligonos: pol } });
  assert.equal(r.formato, 'municipio');
  assert.deepEqual(r.centro, c.centro);
  assert.equal(r.larguraArea, c.larguraM);
  assert.equal(proporcaoDe(r), c.proporcao);
  const [W, H] = medidasDaPeca(r);
  assert.equal(W, 200);
  assert.ok(Math.abs(H - 200 / c.proporcao) < 1e-9);
  // sem contorno, o formato volta para o quadrado
  assert.equal(normalizar({ formato: 'municipio' }).formato, 'quadrado');
  assert.equal(normalizar({ formato: 'quadrado', municipio: { poligonos: 'x' } }).municipio, null);
  // em mm: centrado, norte para cima, buraco marcado
  const mm = contornoEmMm(pol, 200);
  assert.equal(mm.aneis.length, 3);
  assert.deepEqual(mm.aneis.map((a) => a.buraco), [false, true, false]);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < mm.aneis[0].pontos.length; i += 2) {
    x0 = Math.min(x0, mm.aneis[0].pontos[i]); x1 = Math.max(x1, mm.aneis[0].pontos[i]);
    y0 = Math.min(y0, mm.aneis[0].pontos[i + 1]); y1 = Math.max(y1, mm.aneis[0].pontos[i + 1]);
  }
  assert.ok(Math.abs(x0 + 100) < 1e-6 && Math.abs(y1 - H / 2) < 1e-6, `${x0} ${y1}`);
  // o ponto mais ao norte (-3.75) fica em cima (+y)
  const iNorte = mm.aneis[0].pontos.findIndex((v, i) => i % 2 === 1 && Math.abs(v - y1) < 1e-6);
  assert.ok(iNorte > 0);
});

test('relevo do contorno do município: fechado, do tamanho certo, com o buraco', () => {
  const pol = poligonosDe(CONTORNO);
  const c = caixaDoContorno(pol);
  const dados = dadosFalsos({ larguraM: c.larguraM, proporcao: c.proporcao, mar: false });
  const r = gerarRelevo({ formato: 'municipio', largura: 120, exagero: 300, municipio: { nome: 'Maranguape', poligonos: pol } }, dados, { passo: 0.6 });
  assert.equal(arestasRuins(r.malha.indices), 0);
  assert.equal(triangulosAchatados(r.malha.posicoes, r.malha.indices), 0);
  assert.ok(Math.abs(r.medidas.largura - 120) < 0.7, String(r.medidas.largura));
  assert.ok(Math.abs(r.medidas.profundidade - 120 / c.proporcao) < 0.7, String(r.medidas.profundidade));
  assert.equal(r.info.aneis, 3);
  assert.ok(r.medidas.volume > 0);
  // a área dentro do contorno é menor que a da caixa
  const pc = contornoDaPeca(r.receita, 0.6, contornoEmMm(pol, 120));
  const areaFora = pc.aneis.filter((a) => !a.buraco).reduce((s, a) => s + areaDoAnel(a.pontos), 0);
  assert.ok(areaFora < 0.85 * 120 * (120 / c.proporcao));
});

test('3MF do relevo: 1 objeto fechado, no filamento escolhido, na placa da A1', async () => {
  const modeloProjeto = JSON.parse(readFileSync(join(RAIZ, 'assets', 'presets', 'projeto-a1.json'), 'utf8'));
  for (const receita of [
    { formato: 'quadrado', largura: 150, filamento: 2, lugar: 'Serra de Maranguape' },
    { formato: 'municipio', largura: 120, filamento: 4, lugar: 'Maranguape', municipio: { nome: 'Maranguape', poligonos: poligonosDe(CONTORNO) } },
  ]) {
    const c = receita.municipio ? caixaDoContorno(receita.municipio.poligonos) : { larguraM: 12000, proporcao: 1 };
    const r = gerarRelevo(receita, dadosFalsos({ larguraM: c.larguraM, proporcao: c.proporcao }), { passo: PASSO_EXPORTAR });
    const g = await gravar3mf(r.malha, { modeloProjeto });
    const l = await ler3mf(Buffer.concat(g.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length))), JSZip);
    assert.equal(l.objetos.length, 1);
    assert.equal(l.objetos[0].nome, `Relevo ${receita.lugar}`);
    assert.deepEqual(l.objetos[0].partes.map((p) => [p.nome, p.extrusora]), [['Relevo', receita.filamento]]);
    assert.equal(l.indices.length, r.malha.indices.length);
    assert.equal(arestasRuins(l.indices), 0);
    assert.equal(l.filamentos.length, 4);
    // na placa: o meio da peça cai dentro da mesa de 256 mm
    const m = l.objetos[0].matriz;
    assert.ok(m && m[9] > 50 && m[9] < 206 && m[10] > 50 && m[10] < 206, String(m));
  }
});
