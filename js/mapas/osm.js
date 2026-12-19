// Dados do OpenStreetMap para os Mapas (bloco M2): água (açudes, lagoas), rios e riachos e
// áreas verdes (parques, matas). Vêm do Overpass (grátis, sem chave), numa consulta só
// por área, quando o Yuri gera o relevo, e ficam guardados com as alturas (a peça abre
// sem internet). Dados © colaboradores do OpenStreetMap (licença ODbL: crédito na tela e,
// se o Yuri quiser, gravado no fundo da peça).
//
// Os pontos ficam em coordenadas da área: u de 0 (oeste) a 1 (leste) e v de 0 (norte) a 1
// (sul), as mesmas das alturas (terreno.js), em Float32Array. Na peça: x = (u − ½) × W,
// y = (½ − v) × H.
//
// Escrito do zero, sem nada de tela: os testes rodam no Node.

import { SERVICOS_MAPA } from '../config.js';
import { paraMundo, limitesEmGraus } from './geo.js';

/** Versão do formato guardado: dados de uma versão mais velha são baixados de novo. */
export const VERSAO_OSM = 1;

// ----- o que é cada coisa -----------------------------------------------------------

const AGUA = (t) => t.natural === 'water' || t.landuse === 'reservoir' || t.waterway === 'riverbank';
const VERDE = (t) => ['park', 'garden'].includes(t.leisure) || ['forest', 'recreation_ground', 'village_green'].includes(t.landuse) || t.natural === 'wood';
const RIOS = ['river', 'stream', 'canal'];

/** A consulta do Overpass para a área (limites em graus). */
export function consultaOverpass(lim) {
  const f = (x) => Number(x).toFixed(6);
  const bbox = `${f(lim.sul)},${f(lim.oeste)},${f(lim.norte)},${f(lim.leste)}`;
  return `[out:json][timeout:90][bbox:${bbox}];
(
  nwr["natural"="water"];
  nwr["landuse"="reservoir"];
  nwr["waterway"="riverbank"];
  way["waterway"~"^(river|stream|canal)$"];
  nwr["leisure"~"^(park|garden)$"];
  nwr["landuse"~"^(forest|recreation_ground|village_green)$"];
  nwr["natural"="wood"];
);
out geom qt;`;
}

// ----- leitura da resposta -----------------------------------------------------------

/** Pontos {lat, lon} de um caminho → Float32Array [u, v, u, v…] na área (do mundo). */
function paraArea(geom, area) {
  const w = area.x1 - area.x0, h = area.y1 - area.y0;
  const p = new Float32Array(geom.length * 2);
  for (let i = 0; i < geom.length; i++) {
    const [x, y] = paraMundo(geom[i].lat, geom[i].lon);
    p[i * 2] = (x - area.x0) / w;
    p[i * 2 + 1] = (y - area.y0) / h;
  }
  return p;
}

const mesmoPonto = (a, b) => a && b && a.lat === b.lat && a.lon === b.lon;

/**
 * Junta os caminhos de uma relação (multipolígono) em anéis fechados, pelas pontas iguais.
 * Os de fora e os buracos vão juntos: a área é desenhada pela regra "par ou ímpar".
 */
export function juntarAneis(caminhos) {
  const soltos = caminhos.filter((g) => Array.isArray(g) && g.length >= 2).map((g) => [...g]);
  const aneis = [];
  while (soltos.length) {
    let anel = soltos.pop();
    let mexeu = true;
    while (!mesmoPonto(anel[0], anel[anel.length - 1]) && mexeu) {
      mexeu = false;
      for (let i = 0; i < soltos.length; i++) {
        const g = soltos[i];
        const fim = anel[anel.length - 1];
        if (mesmoPonto(g[0], fim)) anel = anel.concat(g.slice(1));
        else if (mesmoPonto(g[g.length - 1], fim)) anel = anel.concat(g.slice(0, -1).reverse());
        else if (mesmoPonto(g[g.length - 1], anel[0])) anel = g.slice(0, -1).concat(anel);
        else if (mesmoPonto(g[0], anel[0])) anel = g.slice(1).reverse().concat(anel);
        else continue;
        soltos.splice(i, 1);
        mexeu = true;
        break;
      }
    }
    if (mesmoPonto(anel[0], anel[anel.length - 1]) && anel.length >= 4) aneis.push(anel);
  }
  return aneis;
}

/** Dados vazios (área sem nada, ou ainda sem baixar). */
export function osmVazio() {
  return { versao: VERSAO_OSM, agua: [], verde: [], rios: [] };
}

/**
 * A resposta do Overpass (JSON) → dados dos Mapas:
 * { versao, agua: [[anel, …]], verde: [[anel, …]], rios: [{ c: 'river', p }] }.
 * area: a área do mundo (a mesma das alturas).
 */
export function lerOverpass(json, area) {
  const osm = osmVazio();
  const elementos = (json && Array.isArray(json.elements)) ? json.elements : [];
  for (const el of elementos) {
    const t = el.tags || {};
    if (el.type === 'way' && Array.isArray(el.geometry) && el.geometry.length >= 2) {
      const g = el.geometry;
      const fechado = g.length >= 4 && mesmoPonto(g[0], g[g.length - 1]);
      if (fechado && AGUA(t)) osm.agua.push([paraArea(g, area)]);
      else if (fechado && VERDE(t)) osm.verde.push([paraArea(g, area)]);
      else if (RIOS.includes(t.waterway) && t.tunnel !== 'culvert') osm.rios.push({ c: t.waterway, p: paraArea(g, area) });
    } else if (el.type === 'relation' && Array.isArray(el.members)) {
      const destino = AGUA(t) ? osm.agua : VERDE(t) ? osm.verde : null;
      if (!destino) continue;
      const aneis = juntarAneis(el.members.filter((m) => m.type === 'way').map((m) => m.geometry));
      if (aneis.length) destino.push(aneis.map((a) => paraArea(a, area)));
    }
  }
  return osm;
}

/** Quantas coisas os dados têm (para o resumo na tela). */
export function contarOsm(osm) {
  if (!osm) return null;
  return { agua: (osm.agua || []).length, verde: (osm.verde || []).length, rios: (osm.rios || []).length };
}

/** Os dados servem para a versão atual? */
export const osmValido = (osm) => !!(osm && osm.versao === VERSAO_OSM && Array.isArray(osm.agua));

// ----- download ----------------------------------------------------------------------

/**
 * Baixa do Overpass o que a área tem. area: a do mundo (areaNoMundo / dados.area).
 * Tenta os servidores de SERVICOS_MAPA.overpass em ordem. Devolve os dados (lerOverpass).
 */
export async function baixarOsm(area, { buscar = fetch, sinal = null, enderecos = SERVICOS_MAPA.overpass } = {}) {
  const corpo = `data=${encodeURIComponent(consultaOverpass(limitesEmGraus(area)))}`;
  let ultimoErro = null;
  for (const url of enderecos) {
    try {
      const resp = await buscar(url, {
        method: 'POST',
        body: corpo,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        signal: sinal,
      });
      if (!resp.ok) { ultimoErro = new Error(`o OpenStreetMap não respondeu (${resp.status})`); continue; }
      const json = await resp.json();
      if (json && json.remark && /runtime error|timed out|out of memory/i.test(json.remark)) {
        ultimoErro = new Error('a área é grande demais para o OpenStreetMap responder');
        continue;
      }
      return lerOverpass(json, area);
    } catch (e) {
      if (sinal && sinal.aborted) throw e;
      ultimoErro = e;
    }
  }
  throw new Error(ultimoErro && /OpenStreetMap|área/.test(ultimoErro.message) ? ultimoErro.message : 'sem internet para baixar a água e o verde');
}
