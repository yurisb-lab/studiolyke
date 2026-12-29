// Troca os filamentos de uma peça pronta (partes e pintura), sem refazer a malha.

import { trocarCores } from '../base/io/pintura-bambu.js';
import { filamentoDaParte } from '../base/projeto.js';

/** A mesma malha com os filamentos trocados: mapa { 1: 3 } (partes, objeto e pintura). */
export function recolorir(malha, mapa) {
  if (Object.entries(mapa).every(([a, b]) => Number(a) === b)) return malha;
  const novo = (n) => mapa[n] || n, nova = { ...malha, objetos: malha.objetos.map((o) => ({ ...o, extrusora: novo(o.extrusora > 0 ? o.extrusora : 1), partes: o.partes.map((p) => ({ ...p, extrusora: novo(filamentoDaParte(p, o)) })) })) };
  const cor = malha.pinturaCor;
  if (cor) {
    const n = cor.inicio.length - 1, inicio = new Uint32Array(n + 1), codigos = [];
    for (let t = 0; t < n; t++) {
      const de = cor.inicio[t], ate = cor.inicio[t + 1];
      if (ate > de) { const c = trocarCores(cor.codigos, de, ate, mapa); if (c) for (const v of c) codigos.push(v); else for (let k = de; k < ate; k++) codigos.push(cor.codigos[k]); }
      inicio[t + 1] = codigos.length;
    }
    nova.pinturaCor = { codigos: Uint8Array.from(codigos), inicio, resumo: null };
  }
  return nova;
}
