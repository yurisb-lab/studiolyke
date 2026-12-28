// "Meus arquivos" (4.9b): mexer num pedaço da peça comprada sem estragar o resto.
//
// Um "retalho" é uma parte da peça tirada para mexer, com a memória de onde veio cada triângulo:
//   { V, T, de, cor, fino }   V: pontos na vista (cortes.js); T: triângulos; de[t]: o triângulo
//                             do arquivo (-1 = novo); cor[t]: a pintura dos novos (0 = a da parte);
//                             fino: Map t → código de pintura, para o triângulo cortado que tinha
//                             mais de uma cor
// Triângulo que não foi cortado volta igual, com a pintura inteira do Bambu.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { biblioteca } from '../../base/bibliotecas.js';
import { ArrayCrescente, Soldador, criarMalha } from '../../base/malha.js';
import { corSimples, parteEspelhada } from '../../base/pintura.js';
import { ESTADO_MAXIMO, analisar, folha, pedacos, pintarPorRegiao, trocarCores } from '../../base/io/pintura-bambu.js';
import { daVista } from './cortes.js';

export class MalhaAberta extends Error {}

/** Tira os triângulos da malha (P = os pontos na vista). */
export function tirarRetalho(malha, P, tris) {
  const ix = malha.indices, novo = new Map(), V = [], T = new Uint32Array(tris.length * 3);
  for (let i = 0; i < T.length; i++) {
    const v = ix[tris[(i / 3) | 0] * 3 + (i % 3)];
    let k = novo.get(v);
    if (k === undefined) { k = novo.size; novo.set(v, k); V.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
    T[i] = k;
  }
  return { V: Float32Array.from(V), T, de: Int32Array.from(tris), cor: new Uint8Array(tris.length), fino: new Map() };
}

/** Um retalho só de triângulos novos, a partir de { V, T }. */
export const retalhoNovo = ({ V, T }, cor = 0) => ({ V: Float32Array.from(V), T: Uint32Array.from(T), de: new Int32Array(T.length / 3).fill(-1), cor: new Uint8Array(T.length / 3).fill(cor), fino: new Map() });

/** O código de pintura do triângulo t do retalho: [codigos, ini, fim]. */
function codigoDe(malha, R, t) {
  if (R.fino.has(t)) { const c = R.fino.get(t); return [c, 0, c.length]; }
  if (R.de[t] >= 0) { const p = malha.pinturaCor; return p ? [p.codigos, p.inicio[R.de[t]], p.inicio[R.de[t] + 1]] : [[], 0, 0]; }
  const c = R.cor[t] ? folha(R.cor[t]) : [];
  return [c, 0, c.length];
}

/** A pintura que mais aparece em cada triângulo do arquivo (0 = sem pintura). */
export function estadoDoTriangulo(malha, t) {
  const p = malha.pinturaCor;
  if (!p) return 0;
  const c = corSimples(p, t);
  return c >= 0 ? c : analisar(p.codigos, p.inicio[t], p.inicio[t + 1]).dominante;
}

/** Repinta um pedaço (a, b, c) de um triângulo que tinha várias cores. */
function repintar(malha, R, t, a, b, c, espelhada) {
  const [cod, ini, fim] = codigoDe(malha, R, t);
  if (ini === fim) return [];
  const p = (k) => { const v = R.T[t * 3 + k] * 3; return [R.V[v], R.V[v + 1], R.V[v + 2]]; };
  const [A, B, C] = espelhada ? [p(0), p(2), p(1)] : [p(0), p(1), p(2)];
  // olha pelo lado em que o triângulo aparece maior
  const u = [0, 1, 2].map((e) => B[e] - A[e]), v = [0, 1, 2].map((e) => C[e] - A[e]);
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].map(Math.abs);
  const fora = n.indexOf(Math.max(...n)), [ex, ey] = [0, 1, 2].filter((e) => e !== fora);
  const lista = [];
  if (pedacos(cod, ini, fim, A, B, C, (e, ...q) => lista.push([e, q[ex], q[ey], q[3 + ex], q[3 + ey], q[6 + ex], q[6 + ey]])) !== fim) return [];
  const lado = (x, y, x0, y0, x1, y1) => (x1 - x0) * (y - y0) - (y1 - y0) * (x - x0);
  let ultimo = lista[0];
  const tem = (q, x, y) => {
    const s1 = lado(x, y, q[1], q[2], q[3], q[4]), s2 = lado(x, y, q[3], q[4], q[5], q[6]), s3 = lado(x, y, q[5], q[6], q[1], q[2]);
    return (s1 >= -1e-6 && s2 >= -1e-6 && s3 >= -1e-6) || (s1 <= 1e-6 && s2 <= 1e-6 && s3 <= 1e-6);
  };
  const corDe = (...x) => { if (!tem(ultimo, x[ex], x[ey])) ultimo = lista.find((q) => tem(q, x[ex], x[ey])) || ultimo; return ultimo[0]; };
  const maior = Math.max(...[[a, b], [b, c], [c, a]].map(([p0, p1]) => Math.hypot(...p0.map((x, e) => x - p1[e]))));
  const fundo = Math.min(7, Math.max(0, Math.ceil(Math.log2(maior / 0.25))));
  const r = espelhada ? [a, c, b] : [a, b, c];
  return pintarPorRegiao(...r, corDe, fundo, Math.min(3, fundo));
}

const chave = (x, y, z) => `${x},${y},${z}`;

/**
 * Conta de sólidos no retalho. fazer({ corpo, solido }) devolve o sólido final; solido({ V, T }, corDe)
 * põe uma ferramenta, e corDe(z do meio, deitada) diz a pintura da face que ela deixar.
 * Lança MalhaAberta se o arquivo não for um sólido fechado.
 */
export function operar(malha, R, fazer, espelhada = false) {
  const { Manifold, Mesh } = biblioteca('manifold'), lixo = [], ferramentas = new Map();
  const guardar = (m) => { lixo.push(m); return m; };
  const por = (V, T, id, faceID) => {
    const mesh = new Mesh({ numProp: 3, vertProperties: V, triVerts: T, faceID, runOriginalID: Uint32Array.of(id), runIndex: Uint32Array.of(0, T.length) });
    mesh.merge();
    let m;
    try { m = new Manifold(mesh); } catch (e) { throw new MalhaAberta(String((e && e.message) || e)); }
    guardar(m);
    if (m.status() !== 'NoError') throw new MalhaAberta(m.status());
    return m;
  };
  // faces deitadas na mesma altura e de uma cor só contam como uma: o manifold junta os pedaços
  // finíssimos que o corte deixaria. (as com pintura fina ou de suporte ficam uma a uma)
  const deitadas = (V, T, corDaFace) => {
    const ids = new Uint32Array(T.length / 3), grupos = new Map();
    for (let t = 0; t < ids.length; t++) {
      ids[t] = t;
      const z = V[T[t * 3] * 3 + 2], c = V[T[t * 3 + 1] * 3 + 2] === z && V[T[t * 3 + 2] * 3 + 2] === z ? corDaFace(t) : -1;
      if (c < 0) continue;
      const sobe = (V[T[t * 3 + 1] * 3] - V[T[t * 3] * 3]) * (V[T[t * 3 + 2] * 3 + 1] - V[T[t * 3] * 3 + 1]) > (V[T[t * 3 + 1] * 3 + 1] - V[T[t * 3] * 3 + 1]) * (V[T[t * 3 + 2] * 3] - V[T[t * 3] * 3]);
      const k = `${z}|${c}|${sobe}`;
      if (grupos.has(k)) ids[t] = grupos.get(k); else grupos.set(k, t);
    }
    return { ids, chefes: new Set(grupos.values()) };
  };
  const po = malha.pinturaOutros;
  const corInteira = (t) => {
    if (po && R.de[t] >= 0 && po.inicio[R.de[t]] !== po.inicio[R.de[t] + 1]) return -1;
    const [c, a, b] = codigoDe(malha, R, t);
    return a === b ? 0 : analisar(c, a, b).unico;
  };
  try {
    const id0 = Manifold.reserveIDs(1), meus0 = deitadas(R.V, R.T, corInteira), corpo = por(R.V, R.T, id0, meus0.ids);
    const solido = ({ V, T }, corDe = () => 0) => { const id = Manifold.reserveIDs(1); ferramentas.set(id, corDe); const v = Float32Array.from(V), t = Uint32Array.from(T); return por(v, t, id, deitadas(v, t, () => 0).ids); };
    const res = guardar(fazer({ corpo, solido, guardar }));
    if (res.status() !== 'NoError') throw new MalhaAberta(res.status());
    const g = res.getMesh(), np = g.numProp, X = g.vertProperties, TV = g.triVerts;
    const s = new Soldador(X.length / np), T = new ArrayCrescente(Uint32Array, TV.length), de = [], cor = [], fino = new Map();
    const pt = (v) => [X[v * np], X[v * np + 1], X[v * np + 2]];
    for (let r = 0; r < g.runOriginalID.length; r++) {
      const ferramenta = ferramentas.get(g.runOriginalID[r]);
      for (let t = g.runIndex[r] / 3; t < g.runIndex[r + 1] / 3; t++) {
        const q = [pt(TV[t * 3]), pt(TV[t * 3 + 1]), pt(TV[t * 3 + 2])];
        let k = q.map((x) => s.indice(...x));
        if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue;
        const i = de.length, f = g.faceID[t];
        if (ferramenta) {
          const zs = q.map((x) => x[2]);
          de.push(-1); cor.push(ferramenta((zs[0] + zs[1] + zs[2]) / 3, Math.max(...zs) - Math.min(...zs) < 1e-4));
        } else if (meus0.chefes.has(f)) { de.push(-1); cor.push(corInteira(f)); } else {
          const orig = [0, 1, 2].map((e) => { const v = R.T[f * 3 + e] * 3; return [R.V[v], R.V[v + 1], R.V[v + 2]]; });
          const quem = orig.map((x) => chave(...x)), meus = q.map((x) => chave(...x));
          if (meus.every((x) => quem.includes(x))) { // inteiro: volta como era, na mesma ordem
            k = orig.map((x) => s.indice(...x));
            de.push(R.de[f]); cor.push(R.cor[f]);
            if (R.fino.has(f)) fino.set(i, R.fino.get(f));
          } else {
            const [c, a, b] = codigoDe(malha, R, f), an = a === b ? { unico: 0 } : analisar(c, a, b);
            de.push(-1);
            cor.push(an.unico >= 0 ? an.unico : 0);
            if (an.unico < 0) fino.set(i, repintar(malha, R, f, ...q, espelhada));
          }
        }
        T.push3(...k);
      }
    }
    return { V: Float32Array.from(s.final()), T: T.final(), de: Int32Array.from(de), cor: Uint8Array.from(cor), fino };
  } finally {
    for (const m of new Set(lixo)) m.delete();
  }
}

/**
 * Junta tudo numa malha nova, com os mesmos filamentos, placas e ajustes do arquivo.
 * itens: [{ io, parte, tris | retalho, mapa? }] na ordem das partes; tris: triângulos que ficam
 * como estão; mapa: troca de cores da pintura ([antiga] = nova). Objeto que ficou vazio some.
 */
export function montar(malha, lado, itens, nome = malha.nome) {
  const ix = malha.indices, p = malha.posicoes, pc = malha.pinturaCor, po = malha.pinturaOutros;
  const pos = new ArrayCrescente(Float32Array, p.length + 3000), ind = new ArrayCrescente(Uint32Array, ix.length + 3000);
  const cod = new ArrayCrescente(Uint8Array, pc ? pc.codigos.length + 1000 : 16), out = new ArrayCrescente(Uint8Array, po ? po.atributos.length + 16 : 16);
  const iniC = [0], iniO = [0], objetos = [], deObjeto = new Map();
  const onde = new Int32Array(p.length / 3);
  let nv = 0;
  const pintar = (c, a, b, mapa) => {
    if (a !== b) {
      const novo = mapa ? trocarCores(c, a, b, mapa) : null;
      if (novo) for (const x of novo) cod.push1(x); else for (let i = a; i < b; i++) cod.push1(c[i]);
    }
    iniC.push(cod.tamanho);
  };
  for (const { io, parte, tris, retalho, mapa = null } of itens) {
    const t0 = ind.tamanho / 3;
    if (tris) {
      onde.fill(-1);
      for (const t of tris) {
        for (let k = 0; k < 3; k++) {
          const v = ix[t * 3 + k];
          if (onde[v] < 0) { onde[v] = nv++; pos.push3(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]); }
          ind.push1(onde[v]);
        }
        if (pc) pintar(pc.codigos, pc.inicio[t], pc.inicio[t + 1], mapa); else pintar([], 0, 0, mapa);
        if (po) for (let i = po.inicio[t]; i < po.inicio[t + 1]; i++) out.push1(po.atributos[i]);
        iniO.push(out.tamanho);
      }
    } else {
      const V = daVista(retalho.V, lado);
      for (let i = 0; i < V.length; i += 3) pos.push3(V[i], V[i + 1], V[i + 2]);
      for (let i = 0; i < retalho.T.length; i++) ind.push1(retalho.T[i] + nv);
      nv += V.length / 3;
      for (let t = 0; t < retalho.de.length; t++) {
        pintar(...codigoDe(malha, retalho, t), mapa);
        const d = retalho.de[t];
        if (po && d >= 0) for (let i = po.inicio[d]; i < po.inicio[d + 1]; i++) out.push1(po.atributos[i]);
        iniO.push(out.tamanho);
      }
    }
    const n = ind.tamanho / 3 - t0;
    if (!n) continue;
    if (!deObjeto.has(io)) { deObjeto.set(io, objetos.length); objetos.push({ ...malha.objetos[io], primeiroTriangulo: t0, numTriangulos: 0, partes: [] }); }
    const o = objetos[deObjeto.get(io)];
    o.numTriangulos = ind.tamanho / 3 - o.primeiroTriangulo;
    o.partes.push({ ...parte, primeiroTriangulo: t0, numTriangulos: n, primeiroVertice: 0, numVertices: 0 });
  }
  const nova = criarMalha({ posicoes: pos.final(), indices: ind.final(), objetos, avisos: [...(malha.avisos || [])] });
  nova.filamentos = malha.filamentos;
  nova.placas = malha.placas.map((pl) => ({ ...pl, objetos: pl.objetos.filter((io) => deObjeto.has(io)).map((io) => deObjeto.get(io)) }));
  nova.arquivo3mf = malha.arquivo3mf;
  if (malha.arquivo3mf && objetos.length !== malha.objetos.length) nova.arquivo3mf = { ...malha.arquivo3mf, ordemPreservada: false };
  nova.pinturaCor = cod.tamanho ? { codigos: cod.final(), inicio: Uint32Array.from(iniC), resumo: null } : null;
  nova.pinturaOutros = out.tamanho ? { atributos: out.final(), inicio: Uint32Array.from(iniO) } : null;
  nova.nome = nome;
  return nova;
}

/** Que cor (estado da pintura) cobre mais área nestes triângulos do arquivo. */
export const estadoDominante = (malha, tris) => { const s = areasPorEstado(malha, tris); return s.indexOf(Math.max(...s)); };

/** A área pintada com cada estado (0 = a cor da parte). */
export function areasPorEstado(malha, tris) {
  const p = malha.posicoes, ix = malha.indices, soma = new Float64Array(ESTADO_MAXIMO + 1);
  for (const t of tris) {
    const [a, b, c] = [0, 1, 2].map((k) => ix[t * 3 + k] * 3), u = [0, 1, 2].map((e) => p[b + e] - p[a + e]), v = [0, 1, 2].map((e) => p[c + e] - p[a + e]);
    soma[estadoDoTriangulo(malha, t)] += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  }
  return soma;
}

/** O mesmo, para um retalho. */
export function areasNoRetalho(malha, R, tris) {
  const soma = new Float64Array(ESTADO_MAXIMO + 1), V = R.V;
  for (const t of tris) {
    const [a, b, c] = [0, 1, 2].map((k) => R.T[t * 3 + k] * 3), u = [0, 1, 2].map((e) => V[b + e] - V[a + e]), v = [0, 1, 2].map((e) => V[c + e] - V[a + e]);
    const [cod, i, f] = codigoDe(malha, R, t);
    soma[i === f ? 0 : analisar(cod, i, f).dominante] += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  }
  return soma;
}

export { parteEspelhada };
