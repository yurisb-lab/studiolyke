// De onde veio a cor de cada parte (etapa 3.3a): o arquivo com a imagem (textura) e onde a
// parte estava nele. Com isso o app acha, na imagem original, a cor de qualquer ponto da
// peça de agora, mesmo depois de mover, girar, mudar o tamanho, simplificar ou cortar.
//
// parte.imagem = {
//   fonte  'modelo' (o arquivo aberto) ou a chave de um modelo adicionado
//   arquivo  o nome dele (o guardado no navegador pode vir sem nome)
//   lado   a maior medida (pixels) com que a imagem é lida neste projeto
//   giro   T (12 números, convenção do 3MF) dos movimentos feitos enquanto a peça ainda não
//          tinha posição na placa (objeto.matriz null), ou null
//   c0     onde ficou a origem da peça quando ela ganhou posição, ou null }
// A partir daí quem conta os movimentos é a posição do 3MF (objeto.matriz), que todas as
// operações já mantêm certa. Quem usa confere antes se o lugar bate com a superfície: um
// movimento que escapou daqui só faz o app voltar ao jeito sem a imagem.

import { multiplicar } from './io/3mf.js';

/** Marca as partes de um modelo recém-lido que tem imagem. */
export function marcarImagem(malha, fonte = 'modelo', lado = 4096, arquivo = '') {
  for (const o of malha.objetos) for (const pt of o.partes || []) pt.imagem = { fonte, arquivo, lado, giro: null, c0: null };
}

/** Alguma parte tem a imagem original guardada? */
export const temImagem = (malha) => malha.objetos.some((o) => (o.partes || []).some((pt) => pt.imagem));

/** A peça sem posição andou (T): só vale enquanto objeto.matriz é null. */
export function andarSemPosicao(o, T) {
  if (!o.matriz) trocar(o, (im) => ({ ...im, giro: im.giro ? multiplicar(im.giro, T) : [...T] }));
}

/** A peça ganhou posição: a origem dela fica em c0 (antes de andar para a placa). */
export function ganharPosicao(o, c0) {
  trocar(o, (im) => ({ ...im, c0: c0 ? [...c0] : null }));
}

/** Lista de partes nova (as cópias de prévia dividem a lista com o modelo de verdade). */
function trocar(o, f) {
  if (o.partes && o.partes.some((pt) => pt.imagem)) o.partes = o.partes.map((pt) => (pt.imagem ? { ...pt, imagem: f(pt.imagem) } : pt));
}

/** T que leva um ponto do arquivo original para onde ele está agora, ou null (sem imagem). */
export function lugarDaImagem(o, pt) {
  const im = pt.imagem;
  if (!im) return null;
  let T = im.giro || [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  if (!o.matriz) return T;
  if (im.c0) T = multiplicar(T, [1, 0, 0, 0, 1, 0, 0, 0, 1, -im.c0[0], -im.c0[1], -im.c0[2]]);
  if (pt.matriz) T = multiplicar(T, pt.matriz);
  return multiplicar(T, o.matriz);
}
