// As cores de cada nome (Balcão, etapa 4.7d): na lista, cada nome pode trocar o filamento da
// base, das letras… sempre entre os quatro do AMS; quem não troca segue o geral. Como as
// fontes, ficam guardadas pelo nome ("ana"): { 'ana': { filBase: 2, filLetras: 4 } }.
// Sem tela, para os testes rodarem no Node (as linhas da tela estão em cores-dos-nomes-tela.js).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { distanciaDasCores } from './cores-livres.js';

/** Os campos de cor que dá para trocar por nome (os dos modelos da casa são outros). */
export const CAMPO = /^fil[A-Z]\w{0,30}$/;
const CONTRASTE = 170; // (distanciaDasCores) menos que isso, uma cor se perde em cima da outra

/** Só o que é filamento de 1 a 4, com até "max" nomes. */
export function limparCores(cores, max = 80) {
  if (!cores || typeof cores !== 'object') return {};
  const saida = {};
  for (const [nome, x] of Object.entries(cores).slice(0, max)) {
    const limpo = Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).filter(([k, n]) => CAMPO.test(k) && [1, 2, 3, 4].includes(n)));
    if (Object.keys(limpo).length) saida[nome] = limpo;
  }
  return saida;
}

/** O toque numa bolinha: geral → 1 → 2 → 3 → 4 → geral. */
export function proximaCor(cores, nome, campo) {
  const x = { ...cores[nome] }, n = (x[campo] || 0) + 1;
  if (n > 4) delete x[campo]; else x[campo] = n;
  const saida = { ...cores, [nome]: x };
  if (!Object.keys(x).length) delete saida[nome];
  return saida;
}

/** Em cima de que parte esta fica (é com ela que a cor tem de contrastar). partes: [{ k, sobre? }]. */
const deBaixo = (partes, i) => Math.max(0, partes.findIndex((p) => p.k === partes[i].sobre));

/**
 * Cores diferentes para cada nome: até quatro combinações (uma para cada filamento na base), para
 * não encher de placas. partes: [{ k: 'filBase' }, { k, sobre: 'filBase' }…], a base primeiro.
 * slots: [{ n, cor }]. vez: outro número, outra mistura.
 */
export function variarCores(nomes, partes, slots, vez = 0) {
  const longe = (a, b) => distanciaDasCores(slots[a - 1].cor, slots[b - 1].cor);
  const misturas = slots.map(({ n }) => {
    const x = [n];
    for (let i = 1; i < partes.length; i++) {
      const baixo = x[deBaixo(partes, i)], outras = slots.map((s) => s.n).filter((m) => m !== baixo).sort((a, b) => longe(b, baixo) - longe(a, baixo));
      const boas = outras.filter((m) => longe(m, baixo) >= CONTRASTE);
      x.push(boas.length ? boas[vez % boas.length] : outras[0]);
    }
    return Object.fromEntries(partes.map((p, i) => [p.k, x[i]]));
  });
  return Object.fromEntries(nomes.map((nome, i) => [nome, { ...misturas[(i + vez) % misturas.length] }]));
}

/** Aviso dos nomes em que uma parte some em cima da outra (mesma cor), ou null. receitas: [{ nome, receita }]. */
export function avisoDeIguais(receitas, partes) {
  const quem = receitas.filter(({ receita }) => partes.some((p, i) => i && receita[p.k] === receita[partes[deBaixo(partes, i)].k])).map((x) => x.nome);
  return quem.length ? `${quem.slice(0, 4).join(', ')}${quem.length > 4 ? ` e mais ${quem.length - 4}` : ''}: uma parte com a mesma cor da que está embaixo não vai aparecer.` : null;
}

export const AVISO_MISTURA = 'Cores diferentes na mesma placa: o AMS troca de filamento em toda camada, com mais tempo e mais purga.';
