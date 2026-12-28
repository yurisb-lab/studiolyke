// "Meus arquivos" (4.9a): a malha que vai do trabalhador para a vista 3D. Leva só o que a placa
// de vídeo precisa (já com as cores da pintura e simplificada, se passar do limite do aparelho).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { caixaDaMalha } from '../base/malha.js';
import { aparenciaDasPartes, corDoFilamento, faixasDasPartes, filamentoDaParte, todasAsPartes } from '../base/projeto.js';
import { prepararTela, atualizarResumo } from '../base/pintura.js';
import { deslocarObjeto, noEspacoDaPlaca, origemPlaca, placaDeCadaObjeto } from '../base/placas.js';
import { montar } from './retalho.js';

const OPCIONAL = /^\s*(opcional|opcionais|optional)\b/i; // (como o estojo chama as placas dos outros puxadores)

/**
 * Arquivo com várias placas (o estojo tem seis): na tela, a do objeto do nome primeiro e depois as
 * outras da peça (a tampa). As que o arquivo chama de "Opcional" vão só no 3MF, que leva todas.
 */
export function placasDaPeca(malha, objeto) {
  const placa = placaDeCadaObjeto(malha), n = malha.placas.length, qual = placa[objeto];
  if (n < 2 || qual === undefined || qual < 0) return malha;
  const ficam = [qual, ...malha.placas.map((_, i) => i).filter((i) => i !== qual && malha.placas[i].objetos.length && !OPCIONAL.test(malha.placas[i].nome || ''))];
  if (ficam.length === n && qual === 0) return malha;
  const faixas = faixasDasPartes(malha), noLugar = noEspacoDaPlaca(malha), passo = ficam.map((i, k) => { const de = origemPlaca(i, n), para = origemPlaca(k, ficam.length); return de.map((x, e) => para[e] - x); });
  const itens = todasAsPartes(malha).map(({ parte, indiceObjeto: io }, i) => ({ io, parte, tris: Uint32Array.from({ length: faixas[i].numTriangulos }, (_, k) => faixas[i].primeiroTriangulo + k) }));
  const r = montar(malha, 'cima', itens.filter((x) => ficam.includes(placa[x.io])));
  r.placas = ficam.map((i) => r.placas[i]);
  if (noLugar) r.placas.forEach((pl, k) => { for (const io of pl.objetos) deslocarObjeto(r, io, passo[k]); });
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
