// Peça inteira: as barrinhas que faltam para uma forma em pedaços sair numa peça só.
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { unir, inflar, area, capsula, separar, pecasSoltas, ESCALA } from './formas2d.js';

/** O desenho pedido não dá para fazer: a mensagem é para mostrar à pessoa. */
export class ErroDeForma extends Error {}

/** Os dois pontos mais perto entre dois contornos (mm), ponto contra segmento. */
function maisPerto(a, b) {
  let m = { d: Infinity };
  const lado = (p, q, troca) => {
    for (const cp of p) for (const v of cp) {
      for (const cq of q) for (let i = 0, j = cq.length - 1; i < cq.length; j = i++) {
        const ex = cq[i].x - cq[j].x, ey = cq[i].y - cq[j].y, ll = ex * ex + ey * ey;
        const t = ll > 0 ? Math.max(0, Math.min(1, ((v.x - cq[j].x) * ex + (v.y - cq[j].y) * ey) / ll)) : 0;
        const wx = cq[j].x + ex * t, wy = cq[j].y + ey * t, d = Math.hypot(v.x - wx, v.y - wy);
        if (d < m.d) m = troca ? { d, a: { x: wx, y: wy }, b: v } : { d, a: v, b: { x: wx, y: wy } };
      }
    }
  };
  lado(a, b, false);
  lado(b, a, true);
  const mm = (p) => ({ x: p.x / ESCALA, y: p.y / ESCALA });
  return { d: m.d / ESCALA, a: mm(m.a), b: mm(m.b) };
}

/**
 * As ligações que faltam para a forma ser uma peça só, com pescoço de pelo menos
 * "pescoco" mm (letras que só se encostam quebrariam na mão). Devolve só as barrinhas.
 */
export function ligar(forma, { largura = 4, pescoco = 1.2 } = {}) {
  let barras = [];
  for (const emagrece of [0, pescoco / 2]) {
    for (let volta = 0; volta < 60; volta++) {
      const pecas = separar(inflar(unir(forma, barras), -emagrece)).filter((p) => !emagrece || area(p) > 1).sort((a, b) => area(a) - area(b));
      if (pecas.length < 2) break;
      const [menor, ...outras] = pecas;
      const { a, b, d } = maisPerto(menor, outras.flat());
      // a barrinha entra um pouco nos dois lados
      const n = d > 1e-6 ? [(b.x - a.x) / d, (b.y - a.y) / d] : [1, 0];
      const entra = largura / 2;
      barras = unir(barras, capsula(a.x - n[0] * entra, a.y - n[1] * entra, b.x + n[0] * entra, b.y + n[1] * entra, largura / 2));
    }
  }
  if (pecasSoltas(unir(forma, barras)) > 1) throw new ErroDeForma('A peça ficou em pedaços soltos: diminua o espaço entre as letras ou troque a fonte.');
  return barras;
}
