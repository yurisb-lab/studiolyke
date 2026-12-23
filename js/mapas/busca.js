// Busca de lugares pelo nome (Nominatim, do OpenStreetMap). Grátis e sem chave, com
// uma regra: no máximo uma busca por segundo e nada de "buscar enquanto digita". Por isso
// só busca quando o Yuri aperta Buscar (ou Enter), e espera o segundo passar se precisar.

import { SERVICOS_MAPA } from '../config.js';
import { comLimite, ErroDemora } from '../base/rede.js';

let ultimaBusca = 0;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Nome curto de um resultado ("Maranguape") e o resto ("Ceará, Brasil"). */
function nomes(r) {
  const nome = r.name || (r.display_name || '').split(',')[0];
  const resto = (r.display_name || '').split(',').map((t) => t.trim()).filter((t, i) => i > 0 && t && t !== nome);
  // tira o CEP e repetições, fica com no máximo 3 pedaços
  return { nome, detalhe: resto.filter((t) => !/^\d{5}-?\d{3}$/.test(t)).slice(-3).join(', ') };
}

/** Converte um resultado do Nominatim no formato do app. */
export function lerResultado(r) {
  const [sul, norte, oeste, leste] = (r.boundingbox || []).map(Number);
  const { nome, detalhe } = nomes(r);
  const contorno = r.geojson && /Polygon/.test(r.geojson.type) ? r.geojson : null;
  return {
    nome,
    detalhe,
    tipo: r.addresstype || r.type || '',
    centro: [Number(r.lat), Number(r.lon)],
    limites: Number.isFinite(sul) ? { sul, norte, oeste, leste } : null,
    contorno, // GeoJSON Polygon/MultiPolygon (quando pedido e quando o lugar é uma área)
  };
}

/**
 * Busca "texto" e devolve até 6 lugares. Com contorno = true, pede também o contorno
 * (para o formato "município", M1c).
 */
export async function buscarLugar(texto, { contorno = false, sinal } = {}) {
  const q = String(texto || '').trim();
  if (!q) return [];
  const falta = 1100 - (Date.now() - ultimaBusca);
  if (falta > 0) await esperar(falta);
  ultimaBusca = Date.now();
  const url = new URL(SERVICOS_MAPA.busca);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('q', q);
  url.searchParams.set('limit', '6');
  url.searchParams.set('accept-language', 'pt-BR');
  if (contorno) {
    url.searchParams.set('polygon_geojson', '1');
    url.searchParams.set('polygon_threshold', '0.0003'); // contorno já simplificado (~30 m)
  }
  let resp, lista;
  try {
    [resp, lista] = await comLimite(15000, sinal, async (signal) => {
      const r = await fetch(url, { signal });
      return [r, r.ok ? await r.json() : null];
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error(e instanceof ErroDemora ? 'A internet está conectada, mas a busca não respondeu. Tente de novo daqui a pouco.' : 'Sem internet para buscar o lugar.');
  }
  if (!resp.ok) throw new Error(`A busca não respondeu agora (${resp.status}). Tente de novo daqui a pouco.`);
  return (Array.isArray(lista) ? lista : []).map(lerResultado).filter((r) => Number.isFinite(r.centro[0]));
}
