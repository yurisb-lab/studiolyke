// O jeito de escrever o nome no chaveiro (Balcão, etapa 4.12g): numa linha, empilhado, com a
// inicial grande, com as letras dançando ou em arco. O empilhado é uma divisão em duas linhas
// (chaveiro.js); os outros três mexem em cada letra depois de desenhada.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { caixa, mover, girar, escalar, unir } from '../base/formas2d.js';

export const LETRA_A_LETRA = new Set(['inicial', 'danca', 'arco']);
const GRANDE = 1.7; // a inicial, em relação às outras
const DANCA = [[-7, 0.05], [6, -0.06], [-4, 0.07], [8, 0], [-6, -0.05], [4, 0.06]]; // [graus, quanto sobe (da altura)]
const ABERTURA = 110; // graus: o máximo que o arco abre

/**
 * texto: { forma, glifos } com a forma de cada letra (textoEmForma com pingos: true).
 * Devolve { forma, glifos, pontas: { esq, dir } } (o meio das letras das pontas, em y).
 */
export function arrumarLetras(jeito, { glifos }, altura) {
  const letras = glifos.map((g) => ({ ...g, forma: g.forma || [] })), cheias = letras.filter((g) => g.forma.length);
  if (!cheias.length) return { forma: [], glifos, pontas: null };
  if (jeito === 'inicial') {
    const g = cheias[0], antes = caixa(g.forma), meio = altura / 2;
    g.forma = mover(escalar(g.forma, GRANDE, antes.x0, 0), 0, meio - (altura * GRANDE) / 2);
    const cresceu = caixa(g.forma).x1 - antes.x1;
    for (const o of letras) if (o !== g && o.x0 >= g.x0) { o.forma = mover(o.forma, cresceu, 0); o.x0 += cresceu; o.x1 += cresceu; }
    g.x1 += cresceu;
  } else if (jeito === 'danca') {
    cheias.forEach((g, i) => {
      const [graus, sobe] = DANCA[i % DANCA.length], xm = (g.x0 + g.x1) / 2, ym = altura / 2;
      g.forma = mover(girar(mover(g.forma, -xm, -ym), graus), xm, ym + sobe * altura);
    });
  } else if (jeito === 'arco') {
    const x0 = cheias[0].x0, x1 = cheias[cheias.length - 1].x1, W = x1 - x0, xm = (x0 + x1) / 2;
    // nome curto abre pouco, para as letras não caírem de lado
    const abre = (Math.min(ABERTURA, (W / altura) * 17) * Math.PI) / 180, R = W / Math.max(0.05, abre);
    for (const g of cheias) {
      const xg = (g.x0 + g.x1) / 2, a = (xg - xm) / R;
      g.forma = mover(girar(mover(g.forma, -xg, R), (-a * 180) / Math.PI), xm, -R);
      const c = caixa(g.forma);
      g.x0 = c.x0; g.x1 = c.x1;
    }
  }
  const meioDe = (g) => { const c = caixa(g.forma); return (c.y0 + c.y1) / 2; };
  return { forma: unir(...cheias.map((g) => g.forma)), glifos: letras, pontas: { esq: meioDe(cheias[0]), dir: meioDe(cheias[cheias.length - 1]) } };
}
