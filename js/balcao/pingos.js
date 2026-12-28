// O pingo do "i" e do "j" vira um enfeite (coração, flor…), em qualquer fonte. Serve ao
// chaveiro (enfeite em cor própria, etapa 4.3b) e ao "Coração no pingo do i" dos produtos
// planos (na cor das letras, v0.0.24).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { unir, subtrair, intersecao, inflar, retangulo, caixa, mover, area, separar } from '../base/formas2d.js';
import { desenharEnfeite } from './enfeites.js';

/**
 * Troca os pingos: { letras (sem os pingos), corpo, miolo }, ou null se nenhuma letra tem pingo.
 * letras: tudo o que está escrito (pode ter mais que os glifos: segunda linha, traço engrossado).
 * glifos: [{ x0, x1, letra, forma }] (do textoEmForma com pingos: true): o pingo é achado letra
 * por letra, porque na palavra pronta ele pode estar encostado no "f" ou no "l". O enfeite fica
 * logo acima da haste da letra.
 */
export function enfeitarPingos(letras, glifos, alturaLetra, enfeite, tamanho = 1) {
  const pingos = [];
  const inteiras = glifos.map((g) => {
    const dela = acharPingos(g.forma || [], [g], alturaLetra);
    pingos.push(...dela);
    return tirarPingos(g.forma || [], dela);
  });
  if (!pingos.length) return null;
  const semPingos = unir(tirarPingos(letras, pingos), ...inteiras); // o que o pingo cobria da letra vizinha volta
  return { letras: semPingos, ...porNosPingos(semPingos, pingos, alturaLetra, enfeite, tamanho) };
}

export function tirarPingos(letras, pingos) {
  for (const pg of pingos) letras = subtrair(letras, inflar(pg.forma, 0.05));
  return letras;
}

/** O enfeite no lugar de cada pingo já tirado: { corpo, miolo }. */
export function porNosPingos(semPingos, pingos, alturaLetra, enfeite, tamanho = 1) {
  const embaixo = caixa(semPingos).y0 - 1;
  const corpos = [], miolos = [];
  const vao = Math.max(0.6, alturaLetra * 0.06);
  const longe = inflar(semPingos, vao);
  for (const pg of pingos) {
    const e = desenharEnfeite(enfeite, Math.max(pg.largura * 1.9, alturaLetra * 0.42) * tamanho);
    const haste = caixa(intersecao(semPingos, retangulo(pg.cx - pg.largura, embaixo, pg.cx + pg.largura, pg.y0)));
    let cy = Math.max(pg.cy, (haste ? haste.y1 : pg.y0) + vao + caixa(e.corpo).altura / 2);
    // encostou numa letra vizinha (o "l" alto do lado do "i"): sobe um pouco; se não der, a letra ganha
    for (let k = 0; k < 10 && area(intersecao(mover(e.corpo, pg.cx, cy), longe)) > 0.01; k++) cy += alturaLetra * 0.05;
    let corpo = mover(e.corpo, pg.cx, cy);
    if (area(intersecao(corpo, longe)) > 0.01) corpo = subtrair(corpo, longe);
    corpos.push(corpo);
    if (e.miolo) miolos.push(intersecao(mover(e.miolo, pg.cx, cy), corpo));
  }
  return { corpo: unir(...corpos), miolo: miolos.length ? unir(...miolos) : null };
}

/** Os pingos do "i" e do "j": pedaços pequenos, lá em cima, sobre a letra. */
export function acharPingos(letras, glifos, alturaLetra) {
  const pecas = separar(letras).map((forma) => ({ forma, c: caixa(forma) }));
  const r = [];
  for (const g of glifos) {
    if (g.letra !== 'i' && g.letra !== 'j') continue;
    const meio = (g.x0 + g.x1) / 2, folga = alturaLetra * 0.25;
    let melhor = null;
    for (const pc of pecas) {
      const { c } = pc;
      const cx = (c.x0 + c.x1) / 2;
      if (c.y0 < alturaLetra * 0.45 || Math.max(c.largura, c.altura) > alturaLetra * 0.45) continue;
      if (cx < g.x0 - folga || cx > g.x1 + folga) continue;
      const d = Math.abs(cx - meio);
      if (!melhor || d < melhor.d) melhor = { ...pc, d };
    }
    if (melhor && !r.some((x) => x.forma === melhor.forma)) {
      const c = melhor.c;
      r.push({ forma: melhor.forma, cx: (c.x0 + c.x1) / 2, cy: (c.y0 + c.y1) / 2, y0: c.y0, largura: Math.max(c.largura, c.altura) });
    }
  }
  return r;
}
