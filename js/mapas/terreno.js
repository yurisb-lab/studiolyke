// Alturas do terreno para os Mapas: AWS Terrain Tiles (formato "terrarium", grátis e sem
// chave). Cada ladrilho é um PNG de 256 × 256 em que a cor guarda a altura em metros:
//   altura = (R × 256 + G + B / 256) − 32768
// Os dados vêm do SRTM, GMTED, ETOPO e outros; perto do Ceará a resolução real é de uns
// 30 m. Abaixo de zero há o fundo do mar (o app deixa o mar plano no "nível da água").
//
// O resultado ("dados") é uma grade de alturas da área inteira, guardada com a receita:
// mudar o exagero, a base ou o tamanho da peça não baixa nada de novo.

import { SERVICOS_MAPA } from '../config.js';
import { LADO_LADRILHO } from './geo.js';
import { comLimite, ErroDemora } from '../base/rede.js';

export const ZOOM_MAXIMO = 14; // ~9,5 m por pixel no Ceará: mais que isso só repete os dados
export const MAX_LADRILHOS = 64; // 64 × 256 × 256 alturas = 16 MB enquanto monta (cabe no PC de 4 GB)
export const PIXELS_ALVO = 700; // alturas de um lado ao outro da área (bem mais que a peça mostra)
export const LADO_MAXIMO_GRADE = 1024; // lado máximo da grade guardada
const LIMITE_LADRILHO = 20000; // ms por ladrilho (e no máximo duas esperas dessas)

/** Ladrilhos (x, y) que cobrem a área do mundo no zoom z. */
export function ladrilhosDa(area, z) {
  const n = 2 ** z;
  const i0 = Math.floor(area.x0 * n), i1 = Math.floor(Math.min(area.x1 * n, n - 1e-9));
  const j0 = Math.max(0, Math.floor(area.y0 * n)), j1 = Math.min(n - 1, Math.floor(area.y1 * n));
  const lista = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) lista.push({ x: ((i % n) + n) % n, y: j, i, j });
  return lista;
}

/**
 * Zoom dos ladrilhos para a área: o menor em que a área tem PIXELS_ALVO alturas de lado,
 * até ZOOM_MAXIMO, e no máximo MAX_LADRILHOS ladrilhos.
 */
export function escolherZoom(area, { alvo = PIXELS_ALVO, maxLadrilhos = MAX_LADRILHOS } = {}) {
  const lado = Math.max(area.x1 - area.x0, area.y1 - area.y0);
  let z = 1;
  while (z < ZOOM_MAXIMO && lado * LADO_LADRILHO * 2 ** z < alvo) z++;
  while (z > 1 && ladrilhosDa(area, z).length > maxLadrilhos) z--;
  return z;
}

/** RGBA do PNG terrarium -> alturas em metros (Float32Array 256 × 256). */
export function decodificarTerrarium(rgba) {
  const n = rgba.length / 4;
  const h = new Float32Array(n);
  for (let k = 0; k < n; k++) h[k] = rgba[k * 4] * 256 + rgba[k * 4 + 1] + rgba[k * 4 + 2] / 256 - 32768;
  return h;
}

/**
 * Monta a grade de alturas da área a partir dos ladrilhos já decodificados
 * (Map "i,j" -> Float32Array). A grade cobre a área de ponta a ponta: o ponto (0, 0)
 * é o canto noroeste e (largura − 1, altura − 1) o sudeste. Cada altura é a interpolação
 * (bilinear) dos pixels em volta.
 */
export function montarGrade(area, z, ladrilhos) {
  const escala = LADO_LADRILHO * 2 ** z;
  const pxL = (area.x1 - area.x0) * escala, pxA = (area.y1 - area.y0) * escala;
  const fator = Math.min(1, LADO_MAXIMO_GRADE / Math.max(pxL, pxA));
  const largura = Math.max(2, Math.round(pxL * fator) + 1);
  const altura = Math.max(2, Math.round(pxA * fator) + 1);
  const alturas = new Float32Array(largura * altura);
  let falta = 0;
  // na beira da área, a interpolação pede o pixel do ladrilho vizinho, que não foi baixado:
  // vale o último pixel da área (senão a borda caía para 0 m, um degrau falso)
  const lista = ladrilhosDa(area, z);
  const primeiro = lista[0], ultimo = lista[lista.length - 1];
  const gx0 = primeiro.i * LADO_LADRILHO, gx1 = (ultimo.i + 1) * LADO_LADRILHO - 1;
  const gy0 = primeiro.j * LADO_LADRILHO, gy1 = (ultimo.j + 1) * LADO_LADRILHO - 1;
  // pixel global (centro do pixel = inteiro + 0,5)
  const pixel = (x, y) => {
    const gx = Math.min(gx1, Math.max(gx0, x)), gy = Math.min(gy1, Math.max(gy0, y));
    const i = Math.floor(gx / LADO_LADRILHO), j = Math.floor(gy / LADO_LADRILHO);
    const t = ladrilhos.get(`${i},${j}`);
    if (!t) { falta++; return 0; }
    const px = Math.min(LADO_LADRILHO - 1, Math.max(0, Math.floor(gx - i * LADO_LADRILHO)));
    const py = Math.min(LADO_LADRILHO - 1, Math.max(0, Math.floor(gy - j * LADO_LADRILHO)));
    return t[py * LADO_LADRILHO + px];
  };
  let min = Infinity, max = -Infinity;
  for (let r = 0; r < altura; r++) {
    const gy = (area.y0 + (area.y1 - area.y0) * (r / (altura - 1))) * escala - 0.5;
    const y0 = Math.floor(gy), fy = gy - y0;
    for (let c = 0; c < largura; c++) {
      const gx = (area.x0 + (area.x1 - area.x0) * (c / (largura - 1))) * escala - 0.5;
      const x0 = Math.floor(gx), fx = gx - x0;
      const a = pixel(x0, y0), b = pixel(x0 + 1, y0), d = pixel(x0, y0 + 1), e = pixel(x0 + 1, y0 + 1);
      const h = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy;
      alturas[r * largura + c] = h;
      if (h < min) min = h;
      if (h > max) max = h;
    }
  }
  return { area: { ...area }, zoom: z, largura, altura, alturas, min, max, faltaram: falta };
}

/** Altura (m) num ponto da grade: u de 0 (oeste) a 1 (leste), v de 0 (norte) a 1 (sul). */
export function alturaEm(dados, u, v) {
  const { largura, altura, alturas } = dados;
  const x = Math.min(1, Math.max(0, u)) * (largura - 1), y = Math.min(1, Math.max(0, v)) * (altura - 1);
  const x0 = Math.min(largura - 2, Math.floor(x)), y0 = Math.min(altura - 2, Math.floor(y));
  const fx = x - x0, fy = y - y0;
  const k = y0 * largura + x0;
  return (alturas[k] * (1 - fx) + alturas[k + 1] * fx) * (1 - fy) + (alturas[k + largura] * (1 - fx) + alturas[k + largura + 1] * fx) * fy;
}

/** Endereço de um ladrilho de relevo. */
export function enderecoLadrilho(z, x, y) {
  return SERVICOS_MAPA.relevo.replace('{z}', z).replace('{x}', x).replace('{y}', y);
}

/** PNG (Blob) -> RGBA, no navegador, sem mexer nas cores (a altura está nelas). */
async function rgbaDoPng(blob) {
  const img = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const tela = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(img.width, img.height) : Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
  const ctx = tela.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  ctx.drawImage(img, 0, 0);
  img.close?.();
  return ctx.getImageData(0, 0, tela.width, tela.height).data;
}

/**
 * Baixa as alturas da área (do mundo) e devolve a grade ("dados").
 * aoProgresso(feitos, total) a cada ladrilho; sinal (AbortSignal) cancela.
 */
export async function baixarRelevo(area, { aoProgresso = () => {}, sinal = null, decodificar = rgbaDoPng, buscar = fetch } = {}) {
  const z = escolherZoom(area);
  const lista = ladrilhosDa(area, z);
  const ladrilhos = new Map();
  let feitos = 0, proximo = 0;
  aoProgresso(0, lista.length);
  async function trabalhador() {
    while (proximo < lista.length) {
      const t = lista[proximo++];
      let resp, blob, demorou = false;
      for (let tentativa = 0; tentativa < 3; tentativa++) {
        try {
          [resp, blob] = await comLimite(LIMITE_LADRILHO, sinal, async (signal) => {
            const r = await buscar(enderecoLadrilho(z, t.x, t.y), { signal });
            return [r, r.ok ? await r.blob() : null];
          });
          if (resp.ok || resp.status === 404) break;
        } catch (e) {
          if (sinal && sinal.aborted) throw e;
          resp = null;
          demorou = e instanceof ErroDemora;
          if (demorou && tentativa > 0) break; // já esperou bastante: melhor avisar
        }
        await new Promise((r) => setTimeout(r, 400 * (tentativa + 1)));
      }
      if (!resp || !resp.ok) proximo = lista.length; // os outros não continuam baixando à toa
      if (!resp) throw new Error(demorou ? 'a internet está conectada, mas não responde.' : 'Sem internet para baixar o relevo.');
      if (!resp.ok) throw new Error(`O serviço de relevo não respondeu (${resp.status}). Tente de novo daqui a pouco.`);
      const rgba = await decodificar(blob);
      ladrilhos.set(`${t.i},${t.j}`, decodificarTerrarium(rgba));
      aoProgresso(++feitos, lista.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, lista.length) }, trabalhador));
  return montarGrade(area, z, ladrilhos);
}
