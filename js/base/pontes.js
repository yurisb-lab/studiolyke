// As pontes da letra vazada: quando o nome atravessa a peça, o miolo do "o", do "a", do "B"… cairia.
// Uma barrinha em pé, no meio dele, segura. Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { poligonos, retangulo, subtrair, unir } from './formas2d.js';

const PONTE = 0.9; // mm: a largura da barrinha

/** A forma que vaza, sem o lugar das pontes. O nome tem de estar reto (girar depois). */
export function pontes(forma, largura = PONTE) {
  const barras = [];
  for (const { fora, furos } of poligonos(forma)) for (const furo of furos) {
    const lado = (p, k) => { let a = Infinity, b = -Infinity; for (let i = k; i < p.length; i += 2) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return [a, b]; };
    const [a, b] = lado(furo, 0), [y0, y1] = lado(fora, 1), x = (a + b) / 2;
    if ((b - a) * (lado(furo, 1)[1] - lado(furo, 1)[0]) > 0.05) barras.push(retangulo(x - largura / 2, y0 - 0.1, x + largura / 2, y1 + 0.1));
  }
  return barras.length ? subtrair(forma, unir(...barras)) : forma;
}
