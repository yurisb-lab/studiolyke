// O nome que atravessa a peça (Inicial "Nome vazado" e Redondo vazado): o que cairia ganha pontes,
// o que ficou preso só por um fio também, e o cisco entre duas letras sai.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { inflar, unir, subtrair, girar, area, separar, partesFinas, TRACO_MINIMO } from '../../base/formas2d.js';
import { pontes } from '../../base/pontes.js';
import { ligar } from '../../base/ligar.js';
import { fmt } from './comum.js';

const PONTE = 1.2; // o que segura o miolo do "o"

/**
 * peca: a forma inteira (já com o furo da argola). forma: o texto no lugar. angulo: quanto ele está
 * girado. o: { engrossar, aumente ("a letra"), solto (o aviso do pedaço que caiu) }.
 * Devolve { base (a peça vazada, inteira), nome (o que vazou) }.
 */
export function vazar(peca, forma, { angulo = 0, engrossar, aumente, solto }, avisos) {
  const finas = partesFinas(forma, TRACO_MINIMO);
  if (finas.length && engrossar) forma = unir(forma, inflar(finas, TRACO_MINIMO / 2));
  else if (finas.length) avisos.push(`Há vãos com menos de ${fmt(TRACO_MINIMO)} mm no nome, que podem fechar na impressão: aumente ${aumente} ou marque "Engrossar traços finos".`);
  let nome = girar(pontes(girar(forma, -angulo), PONTE), angulo), base = subtrair(peca, nome);
  // e o que ficou preso só por um fio (o miolo das fontes que já vêm com pontes) ganha uma também
  const presas = ligar(base, { largura: PONTE + 0.2, pescoco: 1 });
  if (presas.length) { nome = subtrair(nome, presas); base = subtrair(peca, nome); }
  // cisco entre duas letras quase encostadas: sai, em vez de cair na mesa
  const pedacos = separar(base).sort((a, b) => area(b) - area(a));
  if (pedacos.length > 1) {
    if (pedacos.slice(1).some((p) => area(p) > 1)) avisos.push(solto);
    base = pedacos[0];
  }
  return { base, nome };
}
