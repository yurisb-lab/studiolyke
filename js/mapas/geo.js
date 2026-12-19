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
