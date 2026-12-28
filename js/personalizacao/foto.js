// A foto da peça vista de frente para o nome, um pouco de cima, sem sobra em volta (4.11a).

import { IMPRESSORA } from '../config.js';
import { caixaDaMalha } from '../base/malha.js';
import { VAO_PLACAS } from '../base/placas.js';
import { LADOS } from './cortes.js';

const INCLINADA = 0.42; // quanto a câmera desce da vista reta: dá para ver a altura das letras

const VAO_NA_FOTO = 12; // mm entre as peças de placas diferentes

/** Peça em mais de uma placa (o estojo e a tampa): na foto, uma do lado da outra. t: o que veio do trabalhador. */
export function juntarPlacas(t) {
  if (t.layout.placas < 2 || !t.layout.espacoDaPlaca) return t;
  const px = IMPRESSORA.mesaX * (1 + VAO_PLACAS), py = IMPRESSORA.mesaY * (1 + VAO_PLACAS), caixas = new Map(), p = t.posicoes;
  const qual = (v, i) => `${Math.floor((v[i] + (px - IMPRESSORA.mesaX) / 2) / px)}:${Math.floor((v[i + 1] + (py - IMPRESSORA.mesaY) / 2) / py)}`;
  for (let i = 0; i < p.length; i += 3) {
    const k = qual(p, i), c = caixas.get(k) || caixas.set(k, { min: [Infinity, Infinity], max: [-Infinity, -Infinity] }).get(k);
    for (let e = 0; e < 2; e++) { if (p[i + e] < c.min[e]) c.min[e] = p[i + e]; if (p[i + e] > c.max[e]) c.max[e] = p[i + e]; }
  }
  const l = [...caixas.keys()].sort((a, b) => { const [x, y] = a.split(':'), [u, v] = b.split(':'); return v - y || x - u; }), um = caixas.get(l[0]), passo = new Map();
  let x = um.min[0];
  for (const k of l) {
    const c = caixas.get(k);
    passo.set(k, [x - c.min[0], (um.min[1] + um.max[1] - c.min[1] - c.max[1]) / 2]);
    x += c.max[0] - c.min[0] + VAO_NA_FOTO;
  }
  const levar = (v) => { const r = v.slice(); for (let i = 0; i < r.length; i += 3) { const d = passo.get(qual(v, i)); if (d) { r[i] += d[0]; r[i + 1] += d[1]; } } return r; };
  const posicoes = levar(p);
  return { ...t, posicoes, detalhe: t.detalhe ? { ...t.detalhe, posicoes: levar(t.detalhe.posicoes) } : null, layout: { ...t.layout, placas: 1 }, caixa: caixaDaMalha({ posicoes }) };
}

/** De onde olhar: { min, max, lado, cima }, para o capturarMiniatura do visualizador. giro: o do nome (graus); a foto sai com ele deitado. */
export function vistaDaFoto(caixa, lado, giro = 0) {
  const eixo = ([e, s]) => [0, 1, 2].map((i) => (i === e ? s : 0)), [x0, y0, fora] = (LADOS[lado] || LADOS.cima).eixos.map(eixo);
  const g = Math.round((giro || 0) / 90) * Math.PI / 2, c = Math.round(Math.cos(g)), s = Math.round(Math.sin(g)); // só quartos de volta: nome inclinado continua inclinado
  const cima = y0.map((y, i) => c * y - s * x0[i]);
  return { min: caixa.min, max: caixa.max, lado: fora.map((x, i) => x - INCLINADA * cima[i]), cima };
}

/** Tira a sobra transparente em volta da peça e devolve um PNG com o lado maior de até "maior" pixels. */
export async function aparar(png, maior) {
  const img = await createImageBitmap(png instanceof Blob ? png : new Blob([png], { type: 'image/png' })), { width: L, height: A } = img;
  const tela = Object.assign(document.createElement('canvas'), { width: L, height: A }), c = tela.getContext('2d', { willReadFrequently: true });
  c.drawImage(img, 0, 0);
  const px = c.getImageData(0, 0, L, A).data;
  let x0 = L, y0 = A, x1 = -1, y1 = -1;
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) if (px[(y * L + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) { img.close(); throw new Error('A foto saiu vazia.'); }
  const l = x1 - x0 + 1, a = y1 - y0 + 1, s = Math.min(1, maior / Math.max(l, a));
  tela.width = Math.max(1, Math.round(l * s));
  tela.height = Math.max(1, Math.round(a * s));
  const d = tela.getContext('2d');
  d.imageSmoothingQuality = 'high';
  d.drawImage(img, x0, y0, l, a, 0, 0, tela.width, tela.height);
  img.close();
  return new Promise((ok, falha) => tela.toBlob((b) => (b ? ok(b) : falha(new Error('Não consegui fazer a foto.'))), 'image/png'));
}
