// "Meus arquivos" (4.9a): a malha que vai do trabalhador para a vista 3D. Leva só o que a placa
// de vídeo precisa (já com as cores da pintura e simplificada, se passar do limite do aparelho).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { caixaDaMalha } from '../base/malha.js';
import { aparenciaDasPartes, corDoFilamento, faixasDasPartes, filamentoDaParte, todasAsPartes } from '../base/projeto.js';
import { prepararTela, atualizarResumo } from '../base/pintura.js';
import { noEspacoDaPlaca, origemPlaca, placaDeCadaObjeto } from '../base/placas.js';
import { montar } from './retalho.js';

/**
 * Arquivo com várias placas (o estojo tem seis): na tela, só a placa do objeto do nome, no lugar da
 * primeira. O 3MF continua levando todas. Com uma placa só, devolve a própria malha.
 */
export function soAPlaca(malha, objeto) {
  const placa = placaDeCadaObjeto(malha), qual = placa[objeto];
  if (malha.placas.length < 2 || qual === undefined || qual < 0) return malha;
  const faixas = faixasDasPartes(malha);
  const itens = todasAsPartes(malha).map(({ parte, indiceObjeto: io }, i) => ({ io, parte, tris: Uint32Array.from({ length: faixas[i].numTriangulos }, (_, k) => faixas[i].primeiroTriangulo + k) }));
  const r = montar(malha, 'cima', itens.filter((x) => placa[x.io] === qual)), o = origemPlaca(qual, malha.placas.length);
  r.placas = [r.placas[qual]];
  if (noEspacoDaPlaca(malha)) for (let i = 0; i < r.posicoes.length; i++) r.posicoes[i] -= o[i % 3];
  return r;
}

/** { posicoes, indices, aparencia, detalhe, caixa, layout } (typed arrays próprios: podem ser transferidos). */
export async function paraTela(malha, limite, obterMeshopt) {
  if (malha.pinturaCor) atualizarResumo(malha);
  let t = prepararTela(null, malha, limite);
  if (t === undefined) t = prepararTela(await obterMeshopt(), malha, limite);
  const partes = todasAsPartes(malha), base = aparenciaDasPartes(malha);
  const cor = (f) => ({ ...base[f.parte], cor: f.estado ? corDoFilamento(malha, f.estado) : corDoFilamento(malha, filamentoDaParte(partes[f.parte].parte, partes[f.parte].objeto)) });
  const faixas = (t && t.faixas) || faixasDasPartes(malha);
  return {
    posicoes: Float32Array.from((t && t.posicoes) || malha.posicoes),
    indices: t ? (t.indices === malha.indices ? t.indices.slice() : t.indices) : malha.indices.slice(),
    aparencia: {
      faixas,
      partes: t && t.comPintura ? faixas.map(cor) : base,
      detalhe: t && t.detalhe ? { faixas: t.detalhe.faixas, partes: t.detalhe.faixas.map(cor) } : null,
    },
    detalhe: t && t.detalhe ? { posicoes: t.detalhe.posicoes } : null,
    caixa: caixaDaMalha(malha),
    layout: { placas: malha.placas.length, espacoDaPlaca: noEspacoDaPlaca(malha) },
  };
}

/** Os buffers da tela, para passar sem copiar. */
export const buffersDaTela = (t) => [...new Set([t.posicoes.buffer, t.indices.buffer, ...(t.detalhe ? [t.detalhe.posicoes.buffer] : [])])];
