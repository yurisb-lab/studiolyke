// Desenha a peça vista de cima num canvas, com as cores dos filamentos: serve às miniaturas da
// lista, à imagem das versões e ao mapa da bandeja. Não usa a vista 3D.
//
// Cada parte vira um caminho só (os triângulos virados para cima), pintado da mais baixa para a
// mais alta: não aparece risco entre os triângulos.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { filamentoDaParte } from './projeto.js';
import { SLOTS_AMS } from './filamentos-ams.js';

/** A caixa vista de cima dos objetos: { x0, y0, x1, y1 } (mm). */
export function caixaDeCima(malha, objetos = malha.objetos) {
  const P = malha.posicoes, I = malha.indices, c = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const o of objetos) for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    const x = P[I[k] * 3], y = P[I[k] * 3 + 1];
    if (x < c.x0) c.x0 = x;
    if (x > c.x1) c.x1 = x;
    if (y < c.y0) c.y0 = y;
    if (y > c.y1) c.y1 = y;
  }
  return Number.isFinite(c.x0) ? c : { x0: 0, y0: 0, x1: 0, y1: 0 };
}

const corDe = (malha, n) => ((malha.filamentos || [])[n - 1] || SLOTS_AMS[n - 1] || SLOTS_AMS[0]).cor;

/**
 * Pinta os objetos no canvas. escala: pixels por mm; (x, y): onde o (0, 0) da malha cai, em
 * pixels (o y da peça sobe, o da tela desce).
 */
export function pintarDeCima(ctx, malha, { escala, x = 0, y = 0, objetos = malha.objetos } = {}) {
  const P = malha.posicoes, I = malha.indices;
  for (const o of objetos) {
    const partes = o.partes.filter((p) => !p.subtipo || p.subtipo === 'normal_part').map((p) => {
      let topo = -Infinity;
      for (let k = p.primeiroTriangulo * 3; k < (p.primeiroTriangulo + p.numTriangulos) * 3; k++) topo = Math.max(topo, P[I[k] * 3 + 2]);
      return { p, topo };
    }).sort((a, b) => a.topo - b.topo);
    for (const { p } of partes) {
      ctx.beginPath();
      for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
        const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
        const ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1];
        if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) <= 1e-9) continue; // de lado ou virado para baixo
        ctx.moveTo(x + ax * escala, y - ay * escala);
        ctx.lineTo(x + bx * escala, y - by * escala);
        ctx.lineTo(x + cx * escala, y - cy * escala);
        ctx.closePath();
      }
      ctx.fillStyle = corDe(malha, filamentoDaParte(p, o));
      ctx.fill();
    }
  }
}

/** A peça inteira no meio de um retângulo do canvas (px), do maior tamanho que couber. */
export function pintarNoMeio(ctx, malha, { x = 0, y = 0, largura, altura, margem = 4, escalaMaxima = Infinity, objetos = malha.objetos }) {
  const c = caixaDeCima(malha, objetos);
  const escala = Math.min(escalaMaxima, (largura - 2 * margem) / Math.max(1e-6, c.x1 - c.x0), (altura - 2 * margem) / Math.max(1e-6, c.y1 - c.y0));
  pintarDeCima(ctx, malha, { escala, x: x + largura / 2 - ((c.x0 + c.x1) / 2) * escala, y: y + altura / 2 + ((c.y0 + c.y1) / 2) * escala, objetos });
  return escala;
}
