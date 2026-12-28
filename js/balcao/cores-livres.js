// As quatro cores livres dos produtos de letra (blocos 4.7 e 4.8; decisão do Yuri em 28/12/2026).
//
// Nos outros produtos, o slot 1 do AMS é sempre preto e o 4 sempre branco. Nestes, os quatro
// mudam: é o que está no AMS na hora do pedido. A lista vale para todos os produtos com
// "coresLivres", fica guardada no aparelho e vai junto com cada pedido guardado (receita.cores).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../base/armazenamento.js';
import { SLOTS_AMS } from '../base/filamentos-ams.js';

const COLECAO = 'preferencias', CHAVE = 'balcao-cores-livres';
const COR_VALIDA = /^#[0-9a-f]{6}$/i;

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

/** Quatro cores válidas; o que faltar vem do AMS de sempre. */
export const normalizarCores = (cores) => SLOTS_AMS.map((s, i) => (Array.isArray(cores) && COR_VALIDA.test(String(cores[i])) ? String(cores[i]).toUpperCase() : s.cor.toUpperCase()));

/** As cores como lista de filamentos: [{ n, nome, cor }]. As do AMS guardam o nome que o Yuri deu. */
export const slotsDasCores = (cores) => normalizarCores(cores).map((cor, i) => ({ n: i + 1, cor, nome: (SLOTS_AMS.find((s) => s.cor.toUpperCase() === cor) || {}).nome || nomeDaCorLivre(cor) }));

let atuais = null;
/** As cores em uso (a mesma lista em todos os produtos livres). */
export const coresEmUso = () => atuais || normalizarCores(null);

export async function carregarCoresLivres() {
  const g = await armazenamento.ler(COLECAO, CHAVE, null).catch(() => null);
  atuais = g ? normalizarCores(g) : null;
  return coresEmUso();
}

/** Troca as cores em uso e guarda no aparelho. */
export function mudarCoresLivres(cores) {
  atuais = normalizarCores(cores);
  armazenamento.gravar(COLECAO, CHAVE, atuais).catch(() => {});
  return atuais;
}
