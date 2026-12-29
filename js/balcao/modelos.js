// Modelos prontos do chaveiro (etapa 4.11h): cada um é uma receita do próprio chaveiro, tirada das
// medidas dos arquivos do Yuri. Escolher um troca os ajustes e guarda o nome; depois dá para mudar
// tudo, como em qualquer chaveiro. As cores são dos slots do AMS (1 preto, 4 branco).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { unir, subtrair, inflar, retangulo, circulo, arredondar, mover, caixa, caminhoSvgDaForma } from '../base/formas2d.js';
import { desenhar } from '../base/desenhos.js';
import { formaDaBase } from './contornos.js';
import { CHAVEIRO_PADRAO } from './padroes.js';
import { daColecao } from './colecoes.js';

export const MODELOS = Object.freeze([
  { id: 'moldura', nome: 'Coração (ou outra forma)', dica: 'O nome fica numa janela, e o desenho, afundado na moldura.',
    receita: { fonte: 'londrina', altura: 17.5, espacamento: 0.5, base: 3.2, relevo: 2, borda: 4.8, formato: 'retangulo', furo: 'dentro', diametroFuro: 6, aro: true, jeitoAro: 'janela', larguraAro: 2.6,
      enfeite: 'coracao', posEnfeite: 'antes', tamanhoEnfeite: 115, filBase: 2, filLetras: 4, filAro: 4, filEnfeite: 2, filMiolo: 2 } },
  { id: 'etiqueta', nome: 'Etiqueta com joaninha', dica: 'Etiqueta com orelha para o furo e o bichinho antes do nome.',
    receita: { fonte: 'chewy', altura: 11.5, base: 3, relevo: 0.6, borda: 9, formato: 'orelha', furo: 'dentro', diametroFuro: 5,
      enfeite: 'joaninha', posEnfeite: 'antes', tamanhoEnfeite: 100, filBase: 3, filLetras: 2, filEnfeite: 1, filMiolo: 1 } },
  { id: 'flores', nome: 'Placa com flores', dica: 'Um filete em volta, uma flor de cada lado e furos nos cantos.',
    receita: { fonte: 'cherrybombone', altura: 21, base: 2.4, relevo: 1, borda: 16, formato: 'arredondado', furo: 'cantos', diametroFuro: 3.5, aro: true, jeitoAro: 'linha', recuoAro: 3.8, larguraAro: 1.4,
      enfeite: 'flor', posEnfeite: 'lados', tamanhoEnfeite: 72, filBase: 3, filLetras: 2, filAro: 4, filEnfeite: 4, filMiolo: 4 } },
  { id: 'ondinhas', nome: 'Placa de ondinhas', dica: 'A volta em ondas, com o nome numa janela.',
    receita: { fonte: 'londrina', altura: 38.5, espacamento: 1.2, base: 2.2, relevo: 2, borda: 11.5, formato: 'ondinhas', furo: 'nenhum', aro: true, jeitoAro: 'janela', larguraAro: 9, filBase: 4, filLetras: 2, filAro: 2 } },
]);

/** Um modelo pronto ou uma receita das coleções por tema. */
export const acharModelo = (id) => MODELOS.find((m) => m.id === id) || daColecao(id);

/** A receita do modelo com os textos que já estavam na tela. */
export function comModelo(id, r) {
  const m = acharModelo(id);
  return m ? { ...CHAVEIRO_PADRAO, texto: r.texto, texto2: r.texto2, verso: r.verso || '', ...m.receita } : r;
}

/** O desenho do botão: { corpo, miolo, nome } (caminhos SVG numa caixa de 64 × 22), com risquinhos no lugar do nome. */
export function iconeDoModelo(id) {
  const letras = unir(...[[-8.6, 8], [-2.9, 6], [2.9, 6], [8.6, 6]].map(([x, h]) => arredondar(retangulo(x - 2.1, -4, x + 2.1, h - 4), 1)));
  let corpo, miolo = null;
  if (id === 'moldura') {
    const c = mover(desenhar('coracao', 11).corpo, -19, 0);
    corpo = subtrair(arredondar(retangulo(-31, -9, 15, 9), 3), unir(circulo(-27.6, 0, 1.8), c, arredondar(retangulo(-12, -6.4, 12.6, 6.4), 2)));
    miolo = c;
  } else if (id === 'etiqueta') {
    corpo = subtrair(formaDaBase('orelha', retangulo(-17, -5, 11, 5), 3.6), circulo(-22.6, 0, 1.6));
    miolo = mover(desenhar('joaninha', 8).corpo, -15.5, 0);
  } else if (id === 'flores') {
    const placa = arredondar(retangulo(-30, -10, 30, 10), 3.4);
    corpo = subtrair(placa, unir(...[-1, 1].flatMap((i) => [-1, 1].map((j) => circulo(i * 25.8, j * 5.8, 0.9)))));
    miolo = unir(subtrair(inflar(placa, -1.4), inflar(placa, -2.1)), ...[-1, 1].map((s) => mover(desenhar('flor', 7.6).corpo, s * 17, 0)));
  } else corpo = subtrair(formaDaBase('ondinhas', retangulo(-21, -5.6, 21, 5.6), 3.4), arredondar(retangulo(-17, -6, 17, 6), 2));
  const c = caixa(corpo), d = (f) => (f ? caminhoSvgDaForma(mover(f, -(c.x0 + c.x1) / 2, -(c.y0 + c.y1) / 2)) : '');
  return { corpo: d(corpo), miolo: d(miolo), nome: d(letras) };
}
