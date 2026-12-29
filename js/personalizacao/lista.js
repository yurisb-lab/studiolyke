// "Meus arquivos" (4.9d): a lista de nomes vira uma peça por nome, arrumadas nas placas da A1.
// Diferente do lote do chaveiro (lote.js), aqui a peça vem de um arquivo comprado: a pintura do
// Bambu, os filamentos, os ajustes e as partes de cada uma continuam.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { criarMalha } from '../base/malha.js';
import { caixaDoObjeto, origemPlaca, placaDeCadaObjeto } from '../base/placas.js';
import { arrumarEmPlacas } from '../base/lote.js';

export const MAX_TRIANGULOS = 4e6; // na lista toda: passa disso, o PC de 4 GB não aguenta

/** Os conjuntos que andam juntos: o que estava na mesma placa do arquivo. [{ objetos, min, max }] */
function conjuntos(malha) {
  const placa = placaDeCadaObjeto(malha), grupos = new Map();
  malha.objetos.forEach((o, io) => {
    if (!o.numTriangulos) return;
    const c = caixaDoObjeto(malha, io), g = grupos.get(placa[io]);
    if (!g) { grupos.set(placa[io], { objetos: [io], min: c.min, max: c.max }); return; }
    g.objetos.push(io);
    for (let e = 0; e < 3; e++) { g.min[e] = Math.min(g.min[e], c.min[e]); g.max[e] = Math.max(g.max[e], c.max[e]); }
  });
  return [...grupos.values()];
}

/** Junta a pintura das peças ({ inicio, [campo] }) numa só, ou null se nenhuma tem. */
function juntarPintura(pecas, qual, campo) {
  if (!pecas.some((p) => p.malha[qual])) return null;
  let nt = 0, nc = 0;
  for (const { malha: m } of pecas) { nt += m.indices.length / 3; nc += m[qual] ? m[qual].inicio[m.indices.length / 3] : 0; }
  const inicio = new Uint32Array(nt + 1), primeira = pecas.find((p) => p.malha[qual]).malha[qual][campo];
  const tudo = Array.isArray(primeira) ? [] : new primeira.constructor(nc);
  let t = 0, c = 0;
  for (const { malha: m } of pecas) {
    const n = m.indices.length / 3, p = m[qual];
    for (let i = 0; i < n; i++) inicio[t + i] = c + (p ? p.inicio[i] : 0);
    if (p) { const fim = p.inicio[n]; for (let i = 0; i < fim; i++) tudo[c + i] = p[campo][i]; c += fim; }
    t += n;
  }
  inicio[nt] = c;
  return { [campo]: tudo, inicio };
}

/**
 * pecas: [{ malha, nome }], todas do mesmo arquivo. Devolve { malha, placas, grandes: [nomes que não
 * cabem na mesa] }. folga: entre uma peça e outra (mm), se não for a de sempre.
 */
export function juntarLista(pecas, { folga } = {}) {
  const grupos = pecas.flatMap((p, k) => conjuntos(p.malha).map((g) => ({ ...g, k })));
  const { lugares, placas: n, grandes } = arrumarEmPlacas(grupos.map((g) => ({ largura: g.max[0] - g.min[0], altura: g.max[1] - g.min[1] })), folga ? { folga } : {});
  let nv = 0, nt = 0;
  const v0 = [], t0 = [];
  for (const { malha: m } of pecas) { v0.push(nv); t0.push(nt); nv += m.posicoes.length / 3; nt += m.indices.length / 3; }
  const posicoes = new Float32Array(nv * 3), indices = new Uint32Array(nt * 3), andou = new Uint8Array(nv), objetos = [];
  pecas.forEach(({ malha: m }, k) => {
    posicoes.set(m.posicoes, v0[k] * 3);
    for (let i = 0; i < m.indices.length; i++) indices[t0[k] * 3 + i] = m.indices[i] + v0[k];
  });
  const primeira = pecas[0].malha, config = primeira.placas.length ? primeira.placas[0].config || [] : [];
  const placas = Array.from({ length: n }, (_, i) => ({ id: i + 1, nome: '', bloqueada: false, objetos: [], config: config.filter(([, v]) => !/^Metadata\//.test(v)) }));
  grupos.forEach((g, ig) => {
    const { malha: m, nome } = pecas[g.k], l = lugares[ig], o = origemPlaca(l.placa, n);
    const c = [o[0] + l.x, o[1] + l.y, 0], d = [c[0] - (g.min[0] + g.max[0]) / 2, c[1] - (g.min[1] + g.max[1]) / 2, -g.min[2]];
    for (const io of g.objetos) {
      const ob = m.objetos[io], de = (t0[g.k] + ob.primeiroTriangulo) * 3;
      for (let i = de; i < de + ob.numTriangulos * 3; i++) {
        const v = indices[i];
        if (andou[v]) continue;
        andou[v] = 1;
        for (let e = 0; e < 3; e++) posicoes[v * 3 + e] += d[e];
      }
      placas[l.placa].objetos.push(objetos.length);
      objetos.push({
        ...ob,
        nome: m.objetos.length === 1 || !ob.nome ? nome : ob.nome.includes(nome) ? ob.nome : `${nome} - ${ob.nome}`,
        primeiroTriangulo: ob.primeiroTriangulo + t0[g.k],
        matriz: ob.matriz ? [...ob.matriz.slice(0, 9), ...[0, 1, 2].map((e) => ob.matriz[9 + e] + d[e])] : [1, 0, 0, 0, 1, 0, 0, 0, 1, ...c],
        partes: ob.partes.map((p) => ({ ...p, primeiroTriangulo: p.primeiroTriangulo + t0[g.k], primeiroVertice: 0, numVertices: 0 })),
      });
    }
  });
  const malha = criarMalha({ posicoes, indices, objetos });
  malha.placas = placas;
  malha.filamentos = primeira.filamentos;
  malha.arquivo3mf = primeira.arquivo3mf ? { ...primeira.arquivo3mf, ordemPreservada: false } : null;
  const cor = juntarPintura(pecas, 'pinturaCor', 'codigos');
  malha.pinturaCor = cor && { ...cor, resumo: null };
  malha.pinturaOutros = juntarPintura(pecas, 'pinturaOutros', 'atributos');
  malha.nome = `Lista de ${pecas.length}`;
  return { malha, placas: n, grandes: [...new Set(grandes.map((i) => pecas[grupos[i].k].nome))] };
}
