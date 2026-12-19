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
  assert.equal(x.filamento, 4);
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
