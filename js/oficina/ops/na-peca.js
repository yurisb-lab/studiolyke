// O que as operações que põem algo na superfície têm em comum (texto, argola, furo, carimbo):
// achar a parte tocada, levar a peça para o manifold e trazer o resultado de volta com a
// pintura no lugar.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { atualizarResumo } from '../../base/pintura.js';
import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { criarContexto } from '../nucleo/selecao.js';
import { parteEmCores } from '../nucleo/detalhes.js';
import { paraManifold, ErroBooleana } from './booleana.js';
import { deVoltaFechado, corDoTriangulo, FACE_NOVA } from './recorte-dentro.js';
import { novoTrabalho, montarMalha } from './recortar.js';
import { novasListas } from './destacar.js';
import { acrescentarPartes } from './acrescentar.js';
import { garantirFilamentos } from './pintar.js';

const PERTO = 2; // mm: até onde a face pode estar do ponto da receita

/** Erro com texto para o Yuri. */
export class ErroNaPeca extends Error {}

const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * A parte tocada, fechada e já no manifold. d: para onde a face olha. guardar(x): anota o que
 * precisa ser liberado no fim. Devolve { wasm, trab, partes, k, semente, parte, objeto, io, w, entrada, filamento, nome }.
 */
export function pegarParte(malha, ponto, d, guardar) {
  const partes = todasAsPartes(malha), { k, t: semente } = parteTocada(malha, partes, ponto, d);
  if (k < 0) throw new ErroNaPeca('O lugar tocado não está mais na peça.');
  return { ...prepararParte(malha, k, guardar), semente };
}

/** A parte k (de todasAsPartes), fechada e já no manifold; a mesma saída de pegarParte, sem semente. */
export function prepararParte(malha, k, guardar) {
  if (!temBiblioteca('manifold')) throw new ErroNaPeca('A biblioteca do relevo (manifold) não carregou. Confira a internet e tente de novo.');
  const wasm = biblioteca('manifold'), partes = todasAsPartes(malha);
  const { parte, objeto } = partes[k], nome = objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
  const aberta = () => new ErroNaPeca(`"${nome}" não é fechada: use Consertar › Conferir antes.`);
  const trab = novoTrabalho(malha), w = parteEmCores(trab, criarContexto(malha), k);
  for (let e = 0; e < w.viz.length; e++) if (w.viz[e] < 0) throw aberta();
  let entrada;
  try {
    entrada = paraManifold(wasm, trab, w.L, w.sel.length, { inverter: w.sinal < 0 });
  } catch (e) {
    throw e instanceof ErroBooleana ? aberta() : e;
  }
  guardar(entrada.m);
  return { wasm, trab, partes, k, parte, objeto, io: malha.objetos.indexOf(objeto), w, entrada, filamento: filamentoDaParte(parte, objeto), nome };
}

/** Uma parte nova no mesmo objeto, a partir de um sólido do manifold. */
export function porParte(malha, pega, solido, nome, filamento) {
  const s = solido.getMesh(), np = s.numProp, n = s.vertProperties.length / np, V = new Float64Array(n * 3);
  for (let v = 0; v < n; v++) for (let e = 0; e < 3; e++) V[v * 3 + e] = s.vertProperties[v * np + e];
  garantirFilamentos(malha, filamento, null, []);
  acrescentarPartes(malha, pega.io, [{ nome, filamento, V, T: Uint32Array.from(s.triVerts), matriz: pega.parte.matriz }]);
}

/** A parte tocada vira "corpo" (ela menos alguma coisa): a pintura volta e as faces novas saem no filamento pedido. */
export function trocarCorpo(malha, pega, corpo, filamento) {
  const { trab, w, k, entrada } = pega, r = deVoltaFechado(trab, corpo, entrada, (i) => corDoTriangulo(malha, w, i));
  const T = r.T.dados, de = new Int32Array(r.n), saida = novasListas(w);
  for (let t = 0; t < r.n; t++) de[t] = r.O.dados[t] >= 0 ? r.O.dados[t] : saida.nova(T[t * 3], T[t * 3 + 1], T[t * 3 + 2], r.E.dados[t] === FACE_NOVA ? filamento : r.E.dados[t]);
  saida.fechar();
  garantirFilamentos(malha, filamento, null, []);
  montarMalha(trab, new Map([[k, { k, nome: pega.nome, w, corpo: { tris: r.T.final(), de, normalCorte: null, volume: corpo.volume(), ehSel: false }, pecas: [], avisos: [] }]]), 'lugar');
  if (malha.pinturaCor) atualizarResumo(malha);
}

/** A parte (e o triângulo) que passa mais perto do ponto e olha para d: { k, t } (−1: não está mais lá). */
function parteTocada(malha, partes, q, d) {
  const P = malha.posicoes, I = malha.indices;
  let r = { k: -1, t: -1 }, melhor = PERTO * PERTO;
  partes.forEach(({ parte }, k) => {
    if (parte.subtipo && parte.subtipo !== 'normal_part') return;
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      let s = 0;
      for (let e = 0; e < 3; e++) s += Math.max(Math.min(P[a + e], P[b + e], P[c + e]) - q[e], 0, q[e] - Math.max(P[a + e], P[b + e], P[c + e])) ** 2;
      if (s > melhor) continue;
      const u = [0, 1, 2].map((e) => P[b + e] - P[a + e]), v = [0, 1, 2].map((e) => P[c + e] - P[a + e]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
      if (!(l > 0) || Math.abs(escalar(n, d)) < 0.5 * l) continue;
      // a distância até o plano desempata os que têm o ponto dentro da caixa
      const x = Math.max(s, (escalar(n, [q[0] - P[a], q[1] - P[a + 1], q[2] - P[a + 2]]) / l) ** 2);
      if (x < melhor) { melhor = x; r = { k, t }; }
    }
  });
  return r;
}
