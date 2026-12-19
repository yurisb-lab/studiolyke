// Resposta de mentira do Overpass (OpenStreetMap) para os testes dos Mapas: monta os
// elementos dentro do retângulo pedido (bbox da consulta), em frações dele, para servir a
// qualquer área. u de 0 (oeste) a 1 (leste), v de 0 (norte) a 1 (sul).
//   - açude redondo (way natural=water) em (0,30; 0,70), raio 0,05 da área;
//   - lagoa com ilha (relação multipolígono, o anel de fora em dois caminhos, um deles
//     ao contrário) em (0,25; 0,30): raio 0,06, ilha de raio 0,02;
//   - poça minúscula (some no filtro do bico) e um "lago" aberto (dado quebrado, ignorado);
//   - rio (way waterway=river) de oeste a leste, riacho curto;
//   - parque (leisure=park) e mata (relação natural=wood) saindo da área pelo oeste.

import { paraMundo, doMundo } from '../js/mapas/geo.js';

/** Lê o bbox (sul, oeste, norte, leste) da consulta do Overpass. */
export function bboxDaConsulta(texto) {
  const m = /\[bbox:([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\]/.exec(texto);
  if (!m) return null;
  return { sul: +m[1], oeste: +m[2], norte: +m[3], leste: +m[4] };
}

export function respostaOverpassFalsa(bbox, { ruas = false } = {}) {
  const [x0, y0] = paraMundo(bbox.norte, bbox.oeste);
  const [x1, y1] = paraMundo(bbox.sul, bbox.leste);
  const ll = (u, v) => { const [lat, lon] = doMundo(x0 + u * (x1 - x0), y0 + v * (y1 - y0)); return { lat: +lat.toFixed(7), lon: +lon.toFixed(7) }; };
  const circulo = (cu, cv, r, n = 40) => { const g = []; for (let k = 0; k <= n; k++) { const a = (2 * Math.PI * (k % n)) / n; g.push(ll(cu + r * Math.cos(a), cv + r * Math.sin(a))); } return g; };
  const linha = (pts) => pts.map(([u, v]) => ll(u, v));
  let id = 1;
  const way = (tags, geometry) => ({ type: 'way', id: id++, tags, geometry });
  const lagoaFora = circulo(0.25, 0.3, 0.06, 40);
  const metade1 = lagoaFora.slice(0, 21);
  const metade2 = lagoaFora.slice(20).reverse(); // ao contrário: tem de juntar igual
  const elementos = [
    way({ natural: 'water', name: 'Açude Redondo' }, circulo(0.3, 0.7, 0.05)),
    { type: 'relation', id: id++, tags: { type: 'multipolygon', natural: 'water', name: 'Lagoa da Ilha' }, members: [
      { type: 'way', ref: 901, role: 'outer', geometry: metade1 },
      { type: 'way', ref: 902, role: 'outer', geometry: metade2 },
      { type: 'way', ref: 903, role: 'inner', geometry: circulo(0.25, 0.3, 0.02, 24) },
    ] },
    way({ natural: 'water' }, circulo(0.7, 0.8, 0.002, 12)), // poça de 0,3 mm na peça de 150 mm
    way({ natural: 'water' }, linha([[0.5, 0.5], [0.52, 0.5], [0.52, 0.52]])), // aberto: ignorado
    way({ waterway: 'river', name: 'Rio de Mentira' }, linha([[-0.05, 0.15], [0.4, 0.5], [0.6, 0.55], [1.05, 0.6]])),
    way({ waterway: 'stream' }, linha([[0.1, 0.9], [0.3, 0.75]])),
    way({ leisure: 'park', name: 'Parque' }, linha([[0.55, 0.2], [0.65, 0.2], [0.65, 0.3], [0.55, 0.3], [0.55, 0.2]])),
    { type: 'relation', id: id++, tags: { type: 'multipolygon', natural: 'wood' }, members: [
      { type: 'way', ref: 904, role: 'outer', geometry: linha([[-0.1, 0.4], [0.15, 0.4], [0.15, 0.6], [-0.1, 0.6], [-0.1, 0.4]]) },
    ] },
  ];
  if (ruas) {
    elementos.push(
      way({ highway: 'primary', ref: 'CE-065' }, linha([[0.5, -0.05], [0.5, 1.05]])),
      way({ highway: 'primary_link' }, linha([[0.5, 0.35], [0.56, 0.38]])),
      way({ highway: 'tertiary' }, linha([[0.1, 0.8], [0.9, 0.85]])),
      way({ highway: 'residential' }, linha([[0.2, 0.55], [0.35, 0.58]])),
      way({ highway: 'track' }, linha([[0.7, 0.1], [0.8, 0.3]])),
      way({ railway: 'rail' }, linha([[-0.05, 0.95], [1.05, 0.92]])),
    );
  }
  return { version: 0.6, generator: 'teste', elements: elementos };
}

/** u, v de um ponto da área → [lat, lon] (para conferir). */
export function pontoDaArea(bbox, u, v) {
  const [x0, y0] = paraMundo(bbox.norte, bbox.oeste);
  const [x1, y1] = paraMundo(bbox.sul, bbox.leste);
  return doMundo(x0 + u * (x1 - x0), y0 + v * (y1 - y0));
}
