// A borda colorida do chaveiro e os furos por dentro da base (etapa 4.11h). Três jeitos de borda:
//
//   beirada  um aro na volta de fora da base (como sempre foi)
//   linha    um filete, a alguns mm da beirada (placa com flores)
//   janela   a base inteira fica alta, com uma janela rebaixada para o nome; o enfeite fica ao
//            lado, afundado na moldura (chaveiro com coração, placa de ondinhas)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. (Só desenho plano, em mm.)

import { inflar, semFuros, subtrair, intersecao, retangulo, circulo, caixa, area, arredondar } from '../base/formas2d.js';
import { PAREDE } from './padroes.js';

export const JEITOS_ARO = Object.freeze(['beirada', 'linha', 'janela']);
export const FUNDO_AFUNDADO = 0.6; // mm: a camada de cor no fundo do enfeite afundado
const FOLGA_LINHA = 1; // mm: do filete até as letras

export const ehJanela = (p) => p.aro && p.jeitoAro === 'janela' && p.estilo !== 'mesa';
export const ehLinha = (p) => p.aro && p.jeitoAro === 'linha' && p.estilo !== 'mesa';
/** Quanto a borda colorida ocupa, da beirada para dentro (mm). */
export const recuoDaBorda = (p) => (!p.aro || ehJanela(p) ? 0 : (ehLinha(p) ? p.recuoAro : 0) + p.larguraAro + 0.2);
/** Da janela até as letras (mm): o que sobra da "borda" depois da moldura. */
export const margemDaJanela = (p) => Math.max(0.8, p.borda - p.larguraAro);

/** A janela em volta do nome: acompanha as letras ("Do nome") ou é um retângulo de cantos redondos. */
export function fazerJanela(p, nome) {
  const m = margemDaJanela(p);
  if (p.formato === 'contorno') return semFuros(inflar(nome, m));
  const c = caixa(nome), j = retangulo(c.x0 - m, c.y0 - m, c.x1 + m, c.y1 + m);
  return arredondar(j, Math.min(m * 1.5, 8, (c.altura + 2 * m) * 0.2));
}

/** A menor borda que deixa lugar para o filete e para os furos dos cantos. */
export function bordaMinima(p, borda) {
  let b = ehLinha(p) ? Math.max(borda, p.recuoAro + p.larguraAro + FOLGA_LINHA) : borda;
  if (p.furo === 'cantos') b = Math.max(b, (ehJanela(p) ? 0 : recuoDaBorda(p)) + 2 * PAREDE + p.diametroFuro);
  return b;
}

/** O filete: uma faixa a recuoAro mm da beirada. */
export const filete = (p, base) => subtrair(inflar(base, -p.recuoAro), inflar(base, -(p.recuoAro + p.larguraAro)));

/**
 * Os furos dos quatro cantos (parafuso ou fita): cada um anda do canto para o meio até ter parede
 * em volta e ficar longe do que está em cima da base (e do filete). null = não coube nos quatro.
 */
export function furosDosCantos(p, base, ocupado) {
  const r = p.diametroFuro / 2, c = caixa(base), livre = subtrair(ehLinha(p) || (p.aro && !ehJanela(p)) ? inflar(base, -recuoDaBorda(p)) : base, ocupado);
  const furos = [];
  for (const [i, j] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    let achou = null;
    for (let d = r + PAREDE; d < c.altura / 2 - r - PAREDE / 2 && !achou; d += 0.25) {
      const x = i < 0 ? c.x0 + d : c.x1 - d, y = j < 0 ? c.y0 + d : c.y1 - d, volta = circulo(x, y, r + PAREDE);
      if (area(subtrair(volta, livre)) < 0.01) achou = { x, y, r };
    }
    if (!achou) return null;
    furos.push(achou);
  }
  return furos;
}

/** O que a base precisa cobrir para o furo ficar dentro dela, antes do nome: { x, y, r, lugar }. */
export function furoDentro(p, ocupado, meio) {
  const r = p.diametroFuro / 2, R = r + Math.max(PAREDE, 1.6), c = caixa(ocupado);
  const f = caixa(intersecao(ocupado, retangulo(c.x0 - 1, meio - R, c.x1 + 1, meio + R))) || c;
  return { x: f.x0 - R, y: meio, r, lugar: circulo(f.x0 - R, meio, r) };
}
