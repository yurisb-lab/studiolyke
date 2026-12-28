// Produtos que saem em mais de uma peça (bandeja e flor, letra e nome, placa e letras): na mesa,
// cada combinação de cores nas próprias placas; na prévia, tudo montado.

import { criarMalha } from '../../base/malha.js';
import { montarMesa } from '../../base/lote.js';

/** Várias malhas numa só, cada uma andando { x, y, z } (só para a tela). */
export function juntarMalhas(lista) {
  const nv = lista.reduce((s, l) => s + l.malha.posicoes.length, 0), ni = lista.reduce((s, l) => s + l.malha.indices.length, 0);
  const posicoes = new Float32Array(nv), indices = new Uint32Array(ni), objetos = [];
  let v = 0, i = 0;
  for (const { malha, x = 0, y = 0, z = 0 } of lista) {
    const p = malha.posicoes, t = i / 3;
    for (let k = 0; k < p.length; k += 3) { posicoes[v + k] = p[k] + x; posicoes[v + k + 1] = p[k + 1] + y; posicoes[v + k + 2] = p[k + 2] + z; }
    for (let k = 0; k < malha.indices.length; k++) indices[i + k] = malha.indices[k] + v / 3;
    objetos.push(...malha.objetos.map((o) => ({ ...o, primeiroTriangulo: o.primeiroTriangulo + t, partes: o.partes.map((q) => ({ ...q, primeiroTriangulo: q.primeiroTriangulo + t })) })));
    v += p.length;
    i += malha.indices.length;
  }
  const malha = criarMalha({ posicoes, indices, objetos });
  malha.filamentos = lista[0].malha.filamentos;
  return malha;
}

/**
 * O resultado de um produto de várias peças: { malha, placas, pecas, previa? }.
 * pecas: [{ malha, no: { x, y, z } }] (no = onde fica quando montada); montada: mostrar assim?
 */
export function resultadoDasPecas(pecas, montada) {
  const { malha, placas } = montarMesa(pecas, { porCor: true });
  malha.nome = pecas[0].malha.nome;
  return { malha, placas, pecas, ...(montada ? { previa: juntarMalhas(pecas.map((p) => ({ malha: p.malha, ...p.no }))) } : {}) };
}
