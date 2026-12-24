// Põe partes novas dentro de um objeto, sem mexer no que já existe: os triângulos, a pintura e
// a cor de antes ficam iguais (texto em relevo, argola).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { LevarCores } from '../../base/cor-suave.js';
import { atualizarResumo } from '../../base/pintura.js';

/**
 * Acrescenta as partes no fim do objeto io. Muda a malha.
 * partes: [{ nome, filamento, V (posições x, y, z), T (índices em V), matriz }]
 */
export function acrescentarPartes(malha, io, partes) {
  const I = malha.indices, nV0 = malha.posicoes.length / 3, o = malha.objetos[io];
  const corte = o.primeiroTriangulo + o.numTriangulos, novosT = partes.reduce((s, p) => s + p.T.length / 3, 0), novosV = partes.reduce((s, p) => s + p.V.length / 3, 0);

  const Tipo = malha.posicoes.constructor === Float32Array ? Float32Array : Float64Array;
  const posicoes = new Tipo((nV0 + novosV) * 3), indices = new Uint32Array(I.length + novosT * 3);
  posicoes.set(malha.posicoes);
  indices.set(I.subarray(0, corte * 3));
  indices.set(I.subarray(corte * 3), (corte + novosT) * 3);

  const novas = [];
  let v = nV0, t = corte;
  for (const p of partes) {
    posicoes.set(p.V, v * 3);
    for (let i = 0; i < p.T.length; i++) indices[t * 3 + i] = p.T[i] + v;
    novas.push({
      nome: p.nome, subtipo: 'normal_part', primeiroTriangulo: t, numTriangulos: p.T.length / 3,
      primeiroVertice: v, numVertices: p.V.length / 3, matriz: p.matriz, extrusora: p.filamento, config: [],
    });
    v += p.V.length / 3;
    t += p.T.length / 3;
  }

  // a pintura e a cor suave ganham um vão no lugar dos triângulos novos
  if (malha.corSuave) {
    const lev = new LevarCores(malha), n = I.length / 3;
    for (let k = 0; k < corte; k++) lev.copiar(k);
    for (let k = 0; k < novosT; k++) lev.semOrigem();
    for (let k = corte; k < n; k++) lev.copiar(k);
    malha.corSuave = lev.final(indices, nV0 + novosV);
  }
  const comVao = (ini) => {
    const r = new Uint32Array(ini.length + novosT);
    r.set(ini.subarray(0, corte + 1));
    r.fill(ini[corte], corte + 1, corte + novosT + 1);
    r.set(ini.subarray(corte + 1), corte + novosT + 1);
    return r;
  };
  if (malha.pinturaCor) malha.pinturaCor = { ...malha.pinturaCor, inicio: comVao(malha.pinturaCor.inicio) };
  if (malha.pinturaOutros) malha.pinturaOutros = { ...malha.pinturaOutros, inicio: comVao(malha.pinturaOutros.inicio) };

  malha.objetos = malha.objetos.map((x, i) => {
    if (i === io) return { ...x, numTriangulos: x.numTriangulos + novosT, partes: [...x.partes, ...novas] };
    if (x.primeiroTriangulo < corte) return x;
    return { ...x, primeiroTriangulo: x.primeiroTriangulo + novosT, partes: x.partes.map((p) => ({ ...p, primeiroTriangulo: p.primeiroTriangulo + novosT })) };
  });
  malha.posicoes = posicoes;
  malha.indices = indices;
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  if (malha.pinturaCor) atualizarResumo(malha);
  return novas;
}
