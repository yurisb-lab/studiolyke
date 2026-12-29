// Os arquivos que não são "tira um nome, põe outro no lugar" (4.11d a 4.11f) têm um modo próprio,
// que vai na ficha do projeto (dados.modo = { tipo, … }, com as medidas tiradas do arquivo):
//
//   letras    o arquivo é um alfabeto pronto: separa as letras do nome (letras-do-arquivo.js)
//   inicial   a letra grande muda com o nome: a peça é desenhada de novo (letra-grande.js)
//   esticar   as pontas ficam, e o meio cresce com o nome (esticar.js)
//
// Cada modo tem as duas funções do trocar.js: preparar(malha, ficha) e personalizar(pronto, receita,
// fontes). O pronto traz "modo", e "fontesFixas" (as fontes do modelo, além da do nome).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as trocar from './trocar.js';
import * as esticar from './esticar.js';
import * as inicial from './letra-grande.js';
import * as letras from './letras-do-arquivo.js';

const MODOS = { esticar, inicial, letras };
const doModo = (modo) => {
  if (!modo) return trocar;
  if (!Object.hasOwn(MODOS, modo.tipo)) throw new Error('Este projeto é de uma versão mais nova do app. Recarregue a página.');
  return MODOS[modo.tipo];
};

export const preparar = (malha, ficha) => ({ ...doModo(ficha.modo).preparar(malha, ficha), modo: ficha.modo || null });
export const personalizar = (pronto, receita, fontes) => doModo(pronto.modo).personalizar(pronto, receita, fontes);
