// As cores prontas, o nome de uma cor qualquer e quanto duas cores se parecem.
// Escrito do zero para o Fatiador L.Y.K.E 3D.

/** As cores para escolher num toque (a "outra cor" abre o seletor do aparelho). */
export const CORES_PRONTAS = Object.freeze([
  ['Preto', '#1A1A1A'], ['Branco', '#FFFFFF'], ['Cinza', '#8C9096'], ['Bege', '#D9C49A'], ['Creme', '#F7EBD0'], ['Marrom', '#6B4226'],
  ['Rosa-claro', '#F8BBD0'], ['Rosa', '#F2789F'], ['Pink', '#E0218A'], ['Vermelho', '#D32F2F'], ['Vinho', '#7B1E3A'], ['Coral', '#F4705F'],
  ['Laranja', '#F57C00'], ['Amarelo', '#FBD03B'], ['Verde-limão', '#B5D334'], ['Verde-menta', '#8FD9B6'], ['Verde', '#2E9E4F'], ['Verde-escuro', '#1B5E3A'],
  ['Azul-claro', '#8CCBF0'], ['Azul-piscina', '#19A7B8'], ['Azul', '#1E63D0'], ['Azul-marinho', '#1B2A6B'], ['Lilás', '#B79CE6'], ['Roxo', '#6A33A8'],
].map(([nome, cor]) => Object.freeze({ nome, cor })));

const rgb = (cor) => { const n = parseInt(cor.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** Quanto duas cores se parecem (0 = iguais; preto e branco = 765), pesando o que o olho mais nota. */
export function distanciaDasCores(a, b) {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b), m = (r1 + r2) / 2;
  return Math.sqrt((2 + m / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - m) / 256) * (b1 - b2) ** 2);
}

/** O nome da cor: o da lista mais parecida. */
export function nomeDaCorLivre(cor) {
  return CORES_PRONTAS.reduce((m, c) => { const d = distanciaDasCores(c.cor, cor); return d < m.d ? { d, nome: c.nome } : m; }, { d: Infinity, nome: '' }).nome;
}
