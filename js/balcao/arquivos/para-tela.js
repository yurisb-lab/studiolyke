// "Meus arquivos" (4.9a): a malha que vai do trabalhador para a vista 3D. Leva só o que a placa
// de vídeo precisa (já com as cores da pintura e simplificada, se passar do limite do aparelho).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { caixaDaMalha } from '../../base/malha.js';
import { aparenciaDasPartes, corDoFilamento, faixasDasPartes, filamentoDaParte, todasAsPartes } from '../../base/projeto.js';
import { prepararTela, atualizarResumo } from '../../base/pintura.js';
import { noEspacoDaPlaca } from '../../base/placas.js';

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
