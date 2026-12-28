// A foto da peça vista de frente para o nome, um pouco de cima, sem sobra em volta (4.11a).

import { LADOS } from './cortes.js';

const INCLINADA = 0.42; // quanto a câmera desce da vista reta: dá para ver a altura das letras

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
