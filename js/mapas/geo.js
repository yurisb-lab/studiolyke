// Contas de mapa dos Mapas (L.Y.K.E 3D): latitude/longitude, a projeção do mapa na tela
// (Web Mercator, a mesma do OpenStreetMap e dos ladrilhos de relevo) e distâncias no chão.
// Sem nada de tela: os testes rodam no Node.
//
// "Mundo" = coordenadas de Mercator normalizadas: x de 0 (180° O) a 1 (180° L) e y de 0
// (norte, ~85° N) a 1 (sul, ~85° S). Num ladrilho de zoom z, o pixel global é mundo × 256 × 2^z.

export const CIRCUNFERENCIA = 40075016.686; // m, no equador
export const LAT_MAX = 85.05112878;
export const LADO_LADRILHO = 256; // px

const RAD = Math.PI / 180;

/** Latitude e longitude (graus) -> mundo [x, y] (0 a 1). */
export function paraMundo(lat, lon) {
  const la = Math.max(-LAT_MAX, Math.min(LAT_MAX, lat)) * RAD;
  return [(lon + 180) / 360, (1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2];
}

/** Mundo [x, y] -> [lat, lon] (graus). */
export function doMundo(x, y) {
  const n = Math.PI * (1 - 2 * y);
  return [Math.atan(Math.sinh(n)) / RAD, x * 360 - 180];
}

/** Metros no chão por unidade de "mundo", na latitude dada (a escala do Mercator muda com ela). */
export function metrosPorMundo(lat) {
  return CIRCUNFERENCIA * Math.cos(lat * RAD);
}

/** Metros no chão por pixel do mapa (ladrilhos de 256 px), no zoom e latitude dados. */
export function metrosPorPixel(zoom, lat) {
  return metrosPorMundo(lat) / (LADO_LADRILHO * 2 ** zoom);
}

/** Zoom (fracionário) em que "metros" no chão ocupam "pixels" na tela. */
export function zoomPara(metros, pixels, lat) {
  return Math.log2((metrosPorMundo(lat) * pixels) / (LADO_LADRILHO * metros));
}

/** Distância no chão entre dois pontos (m), pela fórmula de haversine. */
export function distancia(lat1, lon1, lat2, lon2) {
  const R = 6371008.8;
  const dLa = (lat2 - lat1) * RAD, dLo = (lon2 - lon1) * RAD;
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * A área escolhida no mapa, em "mundo": centro [lat, lon], largura no chão (m) e a
 * proporção da peça (largura/profundidade). Devolve { x0, y0, x1, y1, larguraM, profundidadeM }.
 * O norte fica em cima (y0) e a área é um retângulo do Mercator, igual ao que se vê no mapa.
 */
export function areaNoMundo(centro, larguraM, proporcao = 1) {
  const [cx, cy] = paraMundo(centro[0], centro[1]);
  const m = metrosPorMundo(centro[0]);
  const w = larguraM / m;
  const h = w / proporcao;
  return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2, larguraM, profundidadeM: larguraM / proporcao };
}

/** Os limites em graus de uma área do mundo: { norte, sul, oeste, leste }. */
export function limitesEmGraus(a) {
  const [norte, oeste] = doMundo(a.x0, a.y0);
  const [sul, leste] = doMundo(a.x1, a.y1);
  return { norte, sul, oeste, leste };
}

/** Texto curto de uma distância: "850 m", "12,4 km". */
export function textoDistancia(m) {
  if (m < 1000) return `${Math.round(m).toLocaleString('pt-BR')} m`;
  const km = m / 1000;
  return `${km.toLocaleString('pt-BR', { maximumFractionDigits: km < 10 ? 2 : 1 })} km`;
}

/** Coordenadas em texto: "3,875° S, 38,715° O". */
export function textoCoordenadas(lat, lon, casas = 3) {
  const f = (v) => Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  return `${f(lat)}° ${lat < 0 ? 'S' : 'N'}, ${f(lon)}° ${lon < 0 ? 'O' : 'L'}`;
}

// --- contorno do município (M1c) ---------------------------------------------------

/**
 * Polígonos de um GeoJSON (Polygon ou MultiPolygon) como lista de polígonos, cada um
 * uma lista de anéis [[lon, lat], …] (o primeiro anel é o de fora; os outros, buracos).
 */
export function poligonosDe(geojson) {
  if (!geojson || !Array.isArray(geojson.coordinates)) return null;
  const lista = geojson.type === 'MultiPolygon' ? geojson.coordinates : geojson.type === 'Polygon' ? [geojson.coordinates] : null;
  if (!lista) return null;
  const limpos = lista
    .map((pol) => (Array.isArray(pol) ? pol.filter((anel) => Array.isArray(anel) && anel.length >= 4) : []))
    .filter((pol) => pol.length > 0);
  return limpos.length ? limpos : null;
}

/** GeoJSON de volta (para desenhar no mapa). */
export function geojsonDe(poligonos) {
  return { type: 'MultiPolygon', coordinates: poligonos };
}

const caixas = new WeakMap();

/**
 * A caixa do contorno no mundo e a área que ela dá:
 * { x0, y0, x1, y1, centro: [lat, lon], larguraM, proporcao }.
 */
export function caixaDoContorno(poligonos) {
  if (caixas.has(poligonos)) return caixas.get(poligonos);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pol of poligonos) {
    for (const [lon, lat] of pol[0]) { // os buracos ficam dentro do anel de fora
      const [x, y] = paraMundo(lat, lon);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const centro = doMundo((x0 + x1) / 2, (y0 + y1) / 2);
  const w = Math.max(x1 - x0, 1e-9), h = Math.max(y1 - y0, 1e-9);
  const c = { x0, y0, x1, y1, centro, larguraM: w * metrosPorMundo(centro[0]), proporcao: w / h };
  caixas.set(poligonos, c);
  return c;
}

/** Tamanho da peça do contorno (mm): o maior lado mede "maiorLado". */
export function tamanhoDoContorno(poligonos, maiorLado) {
  const p = caixaDoContorno(poligonos).proporcao;
  return p >= 1 ? [maiorLado, maiorLado / p] : [maiorLado * p, maiorLado];
}

/**
 * O contorno em mm, centrado em (0, 0), com o norte para +y:
 * { largura, profundidade, aneis: [{ pontos: [x, y, …], buraco }] }.
 * Pontos a menos de "minimo" mm do anterior saem (o contorno vem com muito detalhe).
 */
export function contornoEmMm(poligonos, maiorLado, minimo = 0.2) {
  const c = caixaDoContorno(poligonos);
  const [W, H] = tamanhoDoContorno(poligonos, maiorLado);
  const sx = W / (c.x1 - c.x0), sy = H / (c.y1 - c.y0);
  const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
  const aneis = [];
  for (const pol of poligonos) {
    pol.forEach((anel, k) => {
      const pontos = [];
      let px = Infinity, py = Infinity;
      for (const [lon, lat] of anel) {
        const [x, y] = paraMundo(lat, lon);
        const mx = (x - cx) * sx, my = -(y - cy) * sy;
        if (Math.hypot(mx - px, my - py) < minimo) continue;
        pontos.push(mx, my);
        px = mx; py = my;
      }
      // o GeoJSON repete o primeiro ponto no fim
      while (pontos.length >= 4 && Math.hypot(pontos[0] - pontos[pontos.length - 2], pontos[1] - pontos[pontos.length - 1]) < minimo) pontos.length -= 2;
      if (pontos.length >= 6) aneis.push({ pontos, buraco: k > 0 });
    });
  }
  return { largura: W, profundidade: H, aneis };
}
