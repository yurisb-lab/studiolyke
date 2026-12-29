// O caderno e o porta-lápis do chaveiro escolar, desenhados aqui (4.11h, etapa 3). Cada desenho é
// pintado em camadas: a forma nova apaga o que está por baixo dela, com uma linha preta em volta.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Medidas em mm, para letras de 11,6 mm.

import { retangulo, capsula, poligono, arredondar, girar, inflar, mover, subtrair, unir } from '../../base/formas2d.js';
import { desenharEnfeite } from '../enfeites.js';

export const LINHA = 0.6; // a linha preta em volta de cada desenho

/** Uma pintura: { topo (tudo, com a linha), cores: { papel: forma } }. papel: 'capa' | 'claro' | 'regua' | … */
export function pintura() {
  const p = { topo: [], cores: {} };
  /** Põe a forma na cor do papel, com a linha em volta (borda 0: sem linha; papel null: só risca de preto). */
  p.por = (papel, forma, borda = LINHA) => {
    const cheia = borda ? inflar(forma, borda) : forma;
    for (const k of Object.keys(p.cores)) p.cores[k] = subtrair(p.cores[k], cheia);
    if (papel) p.cores[papel] = p.cores[papel] ? unir(p.cores[papel], forma) : forma;
    p.topo = unir(p.topo, cheia);
    return p;
  };
  /** Põe outra pintura por cima, deslocada. */
  p.juntar = (outra, dx = 0, dy = 0) => {
    const t = mover(outra.topo, dx, dy);
    for (const k of Object.keys(p.cores)) p.cores[k] = subtrair(p.cores[k], t);
    for (const [k, f] of Object.entries(outra.cores)) p.cores[k] = p.cores[k] ? unir(p.cores[k], mover(f, dx, dy)) : mover(f, dx, dy);
    p.topo = unir(p.topo, t);
    return p;
  };
  return p;
}

const inclinado = (forma, x, y, graus) => mover(girar(forma, graus), x, y);

/** O caderno de espiral, com a etiqueta e um coração. Começa perto de x = 0; o pé entra na régua. */
export function caderno() {
  const p = pintura(), em = (f) => inclinado(f, 7.6, 9.6, 4);
  p.por('capa', em(arredondar(retangulo(-5.7, -7.2, 5.7, 7.2), 0.9)));
  for (const y of [-4.8, -1.6, 1.6, 4.8]) p.por('claro', em(capsula(-6.9, y, -4.5, y, 0.6)), 0.55);
  p.por('claro', em(arredondar(retangulo(-2.4, 0.9, 4, 5.1), 0.4)), 0.55);
  for (const [y, x] of [[3.8, 2.6], [2.3, 1.6]]) p.por(null, em(capsula(-1.1, y, x, y, 0.3)), 0);
  p.por('regua', em(mover(desenharEnfeite('coracao', 4.2).corpo, 0.9, -3.4)), 0.55);
  return p;
}

/** O porta-lápis com quatro lápis e um coração. O canto de baixo, à esquerda, fica perto de x = 0. */
export function portaLapis() {
  const p = pintura();
  const lapis = (papel, x, graus, comprido, ponta) => {
    const em = (f) => inclinado(f, x, 8, graus), topo = comprido;
    p.por(papel, em(retangulo(-1.15, 0, 1.15, topo)));
    if (ponta) p.por('claro', em(arredondar(poligono([-1.15, topo, 1.15, topo, 0.35, topo + 2.5, -0.35, topo + 2.5]), 0.25)), 0.55);
    else p.por('claro', em(retangulo(-1.15, topo, 1.15, topo + 0.9)), 0.55).por('capa', em(arredondar(retangulo(-1.15, topo + 1.4, 1.15, topo + 3.3), 0.7)), 0.55);
  };
  lapis('capa', 3.2, 24, 5.6, true);
  lapis('capa', 9, -26, 6.2, true);
  lapis('regua', 4.6, 7, 7.6, false);
  lapis('regua', 7.3, -9, 8.2, true);
  p.por('capa', arredondar(poligono([2, 0.65, 10, 0.65, 12, 11.2, 0, 11.2]), 0.8));
  p.por('regua', mover(desenharEnfeite('coracao', 4.6).corpo, 6, 6), 0.55);
  return p;
}
