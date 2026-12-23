// Algarismos de sete traços, sem fonte: cada algarismo é uma grade de 3 colunas (traço,
// vão, traço) por 5 linhas (traço, vão, traço, vão, traço), e só as células acesas
// entram. As células vizinhas dividem as arestas: o algarismo sai numa peça só, de
// traço reto (bom para gravar ou dar relevo com o bico de 0,4 mm).
// Usado pela placa de teste de folga (2.2b) e pelo número das emendas (2.4b).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

// traços acesos de cada algarismo: a (cima), b (direita alto), c (direita baixo),
// d (baixo), e (esquerda baixo), f (esquerda alto), g (meio)
export const TRACOS = {
  0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg',
  // o lado da parte (7.1c). O D é minúsculo: em sete traços o maiúsculo é igual ao zero.
  E: 'adefg', D: 'bcdeg',
};

/**
 * Quais células acendem: cheia(linha, coluna), a linha 0 embaixo. Os cantos acendem se
 * a linha ou o traço de pé que chega neles está aceso. "-" é só o traço do meio.
 */
export function celulasDoAlgarismo(d) {
  if (d === '-') return (r, c) => r === 2 && c >= 0 && c < 3;
  const on = new Set(TRACOS[d] || '');
  // vãos: linha 1 (baixo: e, c) e 3 (alto: f, b)
  const vert = { 1: [on.has('e'), on.has('c')], 3: [on.has('f'), on.has('b')] };
  const linhas = [];
  for (let r = 0; r < 5; r++) {
    if (r % 2 === 1) { linhas.push([vert[r][0], false, vert[r][1]]); continue; }
    const h = on.has(r === 0 ? 'd' : r === 2 ? 'g' : 'a');
    const acima = r < 4 ? vert[r + 1] : [false, false];
    const abaixo = r > 0 ? vert[r - 1] : [false, false];
    linhas.push([h || acima[0] || abaixo[0], h, h || acima[1] || abaixo[1]]);
  }
  return (r, c) => r >= 0 && r < 5 && c >= 0 && c < 3 && linhas[r][c];
}

/**
 * As bordas da grade de um algarismo de altura H, largura L e traço s, com o canto de
 * baixo à esquerda em (x, y): { xs: 4 bordas, ys: 6 bordas }.
 */
export function gradeDoAlgarismo(x, y, L, H, s) {
  const meio = (H - s) / 2;
  return { xs: [x, x + s, x + L - s, x + L], ys: [y, y + s, y + meio, y + meio + s, y + H - s, y + H] };
}
