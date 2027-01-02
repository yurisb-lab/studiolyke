// Operação: low poly (fase 4, item 5). A peça vira poucas faces planas, com a cor trocando sempre
// na quina.
//
// Receita: { objetos: [i…], nome, facetas (no total), estilo: 'classico' | 'iguais' | 'cristal' |
//   'aramado', cores: 'peca' | 'degrade' | 'mosaico' | 'uma', filamentos: [n…], haste (mm),
//   selecao (compactada; o que não muda) ou null }
//
// Peça em várias partes vira um corpo só antes (a união do manifold): a linha entre as cores delas
// continua, agora em cima das quinas. O tamanho de fora fica igual ao de antes.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { ArrayCrescente } from '../../base/malha.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { atualizarResumo } from '../../base/pintura.js';
import { folha } from '../../base/io/pintura-bambu.js';
import { criarContexto, expandir, vizinhanca, corPrincipal } from '../nucleo/selecao.js';
import { parteEmCores } from '../nucleo/detalhes.js';
import { MaisPerto, ErroFundir, unirComManifold } from '../nucleo/fundir.js';
import { facetar, degrade, mosaico } from '../nucleo/lowpoly.js';
import { novoTrabalho, coord } from './recortar.js';
import { garantirFilamentos } from './pintar.js';
import { consertarMalha } from './consertar.js';
import { preencher, distancias } from '../nucleo/oco.js';
import { cascas } from '../nucleo/reparo.js';
import { ErroNaPeca } from './na-peca.js';
import { LOW_POLY, PAREDE } from '../padroes.js';
import { FICHAS } from '../fichas.js';

const GRADE = 4e6; // pontos da grade, no máximo
const DENSA = 60000; // triângulos: daqui para cima, a pintura fina vale pela cor principal

export const ESTILOS = ['classico', 'iguais', 'cristal', 'aramado'];

export const lowPoly = {
  ...FICHAS['low-poly'],

  aplicar(malha, p, { aoProgresso = null } = {}) {
    return { volta: null, tela: 'refazer', info: fazerLowPoly(malha, p, aoProgresso) };
  },
};

const normal = (pt) => !pt.subtipo || pt.subtipo === 'normal_part';
const fmt = (n) => Math.round(n).toLocaleString('pt-BR');

/** A receita com os limites. */
export function paramsDoLowPoly(p = {}) {
  const estilo = ESTILOS.includes(p.estilo) ? p.estilo : 'classico', [a, b] = LOW_POLY.limites;
  const filamentos = [...new Set((p.filamentos || []).map(Number).filter((n) => n >= 1 && n <= 16))];
  let cores = ['peca', 'degrade', 'mosaico', 'uma'].includes(p.cores) ? p.cores : 'peca';
  if (estilo === 'aramado') cores = 'uma';
  if (cores !== 'peca' && !filamentos.length) filamentos.push(1);
  if (filamentos.length < 2 && (cores === 'degrade' || cores === 'mosaico')) cores = 'uma';
  return { estilo, cores, filamentos, facetas: Math.round(Math.min(estilo === 'aramado' ? LOW_POLY.arameMaximo : b, Math.max(a, Number(p.facetas) || LOW_POLY.facetas))), haste: Math.min(LOW_POLY.hastes[1], Math.max(LOW_POLY.hastes[0], Number(p.haste) || LOW_POLY.haste)) };
}

/** As peças escolhidas que são peça mesmo (pino e conector ficam como estão). */
const quais = (malha, p) => (Array.isArray(p.objetos) && p.objetos.length ? p.objetos : malha.objetos.map((_, i) => i)).filter((i) => malha.objetos[i] && !malha.objetos[i].pino);

/** Os triângulos marcados com a varinha, soltos da malha (ela muda no caminho). */
function marcados(malha, selecao) {
  if (!selecao) return null;
  const mascara = expandir(selecao, malha.indices.length / 3), { posicoes: P, indices: I } = malha, V = [];
  for (let t = 0; t < mascara.length; t++) if (mascara[t]) for (let e = 0; e < 3; e++) { const v = I[t * 3 + e] * 3; V.push(P[v], P[v + 1], P[v + 2]); }
  if (!V.length) return null;
  return new MaisPerto(Float64Array.from(V), Uint32Array.from({ length: V.length / 3 }, (_, i) => i), 0.5);
}

/** Cada triângulo de (V, T) está em cima de algum marcado? */
function emCima(perto, V, T) {
  const r = new Uint8Array(T.length / 3), { V: M } = perto;
  for (let t = 0; t < r.length; t++) {
    const c = [0, 1, 2].map((e) => (V[T[t * 3] * 3 + e] + V[T[t * 3 + 1] * 3 + e] + V[T[t * 3 + 2] * 3 + e]) / 3);
    let achou = -1;
    perto.p[0] = c[0]; perto.p[1] = c[1]; perto.p[2] = c[2];
    perto.grade.perto(c[0], c[1], c[2], 0.01, (u) => {
      if (achou >= 0) return;
      const a = u * 9, n = [0, 1, 2].map((e) => { const i = (e + 1) % 3, j = (e + 2) % 3; return (M[a + 3 + i] - M[a + i]) * (M[a + 6 + j] - M[a + j]) - (M[a + 3 + j] - M[a + j]) * (M[a + 6 + i] - M[a + i]); }), l = Math.hypot(...n) || 1;
      if (Math.abs(n[0] * (c[0] - M[a]) + n[1] * (c[1] - M[a + 1]) + n[2] * (c[2] - M[a + 2])) / l > 0.005) return;
      for (let k = 0; k < 3; k++) { // dentro dos três lados
        const q = a + k * 3, s = a + ((k + 1) % 3) * 3, x = [0, 1, 2].map((e) => { const i = (e + 1) % 3, j = (e + 2) % 3; return (M[s + i] - M[q + i]) * (c[j] - M[q + j]) - (M[s + j] - M[q + j]) * (c[i] - M[q + i]); });
        if (x[0] * n[0] + x[1] * n[1] + x[2] * n[2] < -1e-3 * l) return;
      }
      achou = u;
    });
    if (achou >= 0) r[t] = 1;
  }
  return r;
}

class NaoFechada extends ErroNaPeca {}

/** Uma parte solta: { V, T (para fora), cor (filamento por triângulo), vira }. */
function parteSolta(malha, ctx, trab, k, comCor) {
  const { parte, objeto } = todasAsPartes(malha)[k], fil = filamentoDaParte(parte, objeto), pint = malha.pinturaCor, n = parte.numTriangulos, t0 = parte.primeiroTriangulo;
  // pintura fina do Bambu: aberta nos pedaços dela se os triângulos são poucos e grandes; em malha
  // densa vale a cor que mais aparece em cada um
  const w = comCor && pint && n < DENSA ? parteEmCores(trab, ctx, k) : null, L = w ? w.L : malha.indices.subarray(t0 * 3, (t0 + n) * 3);
  const cor = w ? Uint8Array.from(w.sel) : Uint8Array.from({ length: n }, (_, t) => (comCor && pint ? corPrincipal(pint, t0 + t, fil) : fil));
  const de = new Int32Array(trab.nV0 + trab.novos.tamanho / 3).fill(-1), T = new Uint32Array(L.length), usados = [];
  for (let i = 0; i < L.length; i++) { const v = L[i]; if (de[v] < 0) { de[v] = usados.length; usados.push(v); } T[i] = de[v]; }
  const V = new Float64Array(usados.length * 3);
  usados.forEach((v, j) => { for (let e = 0; e < 3; e++) V[j * 3 + e] = coord(trab, v, e); });
  if (!fechada(T)) throw new NaoFechada(`"${objeto.nome}" não é fechada: use Consertar › Conferir antes.`);
  const vira = volume(V, T) < 0;
  if (vira) virar(T);
  return { V, T, cor, vira };
}
/** Cada lado de triângulo tem o seu par ao contrário? (lado dividido por quatro faces também vale) */
function fechada(T) {
  const viz = vizinhanca({ posicoes: { length: 3 * (T.reduce((m, v) => Math.max(m, v), 0) + 1) }, indices: T }), conta = new Map();
  for (let i = 0; i < viz.length; i++) if (viz[i] < 0) { const a = T[i], b = T[i % 3 === 2 ? i - 2 : i + 1], k = a < b ? a * 4194304 + b : b * 4194304 + a; conta.set(k, (conta.get(k) || 0) + (a < b ? 1 : -1)); }
  for (const n of conta.values()) if (n) return false;
  return true;
}
const virar = (T) => { for (let i = 0; i < T.length; i += 3) { const x = T[i + 1]; T[i + 1] = T[i + 2]; T[i + 2] = x; } };

function juntas(l) {
  const V = new Float64Array(l.reduce((n, x) => n + x.V.length, 0)), T = new Uint32Array(l.reduce((n, x) => n + x.T.length, 0)), cor = new Uint8Array(T.length / 3);
  let v = 0, t = 0;
  for (const x of l) { V.set(x.V, v); cor.set(x.cor, t / 3); for (let i = 0; i < x.T.length; i++) T[t + i] = x.T[i] + v / 3; v += x.V.length; t += x.T.length; }
  return { V, T, cor };
}

/** A cor da peça de antes no lugar mais perto de um ponto. Em malha densa basta o meio de cada triângulo. */
function corDePerto(x, h) {
  let perto = null;
  const certo = (c) => { perto = perto || new MaisPerto(x.V, x.T, h * 1.5); const u = perto.mais(c[0], c[1], c[2]); return u < 0 ? x.cor[0] : x.cor[u]; };
  const n = x.cor.length;
  if (n < 2 * DENSA) return certo;
  const caixas = new Map(), M = new Float32Array(n * 3), prox = new Int32Array(n).fill(-1), casa = (i, j, k) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791), q = [0, 0, 0];
  for (let t = 0; t < n; t++) {
    const c = meio(x.V, x.T, t), k = casa(Math.floor(c[0] / h), Math.floor(c[1] / h), Math.floor(c[2] / h));
    M[t * 3] = c[0]; M[t * 3 + 1] = c[1]; M[t * 3 + 2] = c[2];
    const a = caixas.get(k);
    if (a !== undefined) prox[t] = a;
    caixas.set(k, t);
  }
  return (c) => {
    let melhor = h * h, achou = -1;
    for (let e = 0; e < 3; e++) q[e] = Math.floor(c[e] / h);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
      const a = caixas.get(casa(q[0] + i, q[1] + j, q[2] + k));
      for (let t = a === undefined ? -1 : a; t >= 0; t = prox[t]) { const d = (M[t * 3] - c[0]) ** 2 + (M[t * 3 + 1] - c[1]) ** 2 + (M[t * 3 + 2] - c[2]) ** 2; if (d < melhor) { melhor = d; achou = t; } }
    }
    return achou < 0 ? certo(c) : x.cor[achou];
  };
}

/**
 * A peça refeita por uma grade de pontos: junta as partes, fecha as fendas mais finas que uma
 * faceta mostraria (bolso, dobra de roupa) e enche os vãos de dentro. Sem isso as facetas
 * ficariam presas nesses cantinhos.
 */
function porGrade(x, facetas) {
  const { Manifold } = biblioteca('manifold'), c = caixa(x.V), tam = [0, 1, 2].map((e) => c[e + 3] - c[e]), lado = Math.sqrt((4 * areaDe(x.V, x.T)) / (Math.sqrt(3) * facetas));
  const h = Math.max(0.25, Math.min(1, lado / 8), Math.cbrt((tam[0] * tam[1] * tam[2]) / GRADE)), R = Math.max(1, Math.round(Math.min(1.2, lado / 6) / h)), borda = R + 2.5;
  const o = [0, 1, 2].map((e) => c[e] - h * (borda + [0.0137, 0.0211, 0][e])), n = [0, 1, 2].map((e) => Math.ceil(tam[e] / h + 2 * borda) + 1), [nx, ny, nz] = n, A = nx * ny;
  const dentro = preencher(x.V, x.T, [[0, x.T.length / 3]], { n, h, o });
  for (let i = 0; i < dentro.length; i++) dentro[i] ^= 1;
  const longe = distancias(dentro, n), gordo = new Uint8Array(longe.length).fill(1), fila = [0];
  // o lado de fora é só o que se alcança da beirada, a mais de R passos da peça
  gordo[0] = 0;
  while (fila.length) {
    const q = fila.pop(), i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / A);
    for (const [v, ok] of [[q - 1, i > 0], [q + 1, i < nx - 1], [q - nx, j > 0], [q + nx, j < ny - 1], [q - A, k > 0], [q + A, k < nz - 1]]) if (ok && gordo[v] && longe[v] > R) { gordo[v] = 0; fila.push(v); }
  }
  const D = distancias(gordo, n), f = new Float32Array(D.length);
  // emagrece de volta; a média com os vizinhos tira o degrau da grade
  for (let q = 0; q < D.length; q++) {
    const i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / A);
    f[q] = (i && j && k && i < nx - 1 && j < ny - 1 && k < nz - 1 ? (2 * D[q] + D[q - 1] + D[q + 1] + D[q - nx] + D[q + nx] + D[q - A] + D[q + A]) / 8 : 0) - R - 0.5;
  }
  const valor = ([X, Y, Z]) => {
    const a = (X - o[0]) / h, b = (Y - o[1]) / h, d = (Z - o[2]) / h, i = Math.floor(a), j = Math.floor(b), k = Math.floor(d);
    if (i < 0 || j < 0 || k < 0 || i > nx - 2 || j > ny - 2 || k > nz - 2) return -1;
    const u = a - i, s = b - j, t = d - k, q = k * A + j * nx + i, l = (m) => (f[m] * (1 - u) + f[m + 1] * u) * (1 - s) + (f[m + nx] * (1 - u) + f[m + nx + 1] * u) * s;
    return l(q) * (1 - t) + l(q + A) * t;
  };
  const m = Manifold.levelSet(valor, { min: [...o], max: [0, 1, 2].map((e) => o[e] + (n[e] - 1) * h) }, 1.4 * h, 0), s = m.getMesh(), np = s.numProp, V = new Float64Array((s.vertProperties.length / np) * 3), T = Uint32Array.from(s.triVerts);
  m.delete();
  if (!T.length) throw new ErroNaPeca('A peça é fina demais para este número de facetas. Aumente as facetas.');
  for (let v = 0; v < V.length / 3; v++) for (let e = 0; e < 3; e++) V[v * 3 + e] = s.vertProperties[v * np + e];
  const cor = new Uint8Array(T.length / 3).fill(x.cor[0]);
  if (x.cor.some((q) => q !== x.cor[0])) { const de = corDePerto(x, Math.max(0.5, h)); for (let t = 0; t < cor.length; t++) cor[t] = de(meio(V, T, t)); }
  return { V, T, cor, grade: true };
}

/** Sem os vãos fechados de dentro (ninguém vê, e eles gastariam as facetas) e sem farelo solto. */
function semVaos(x) {
  const { lista } = cascas({ V: x.V, T: x.T }), total = lista.reduce((n, c) => Math.max(n, c.volume), 0), vaos = lista.filter((c) => c.volume < 0.001 * total);
  if (!vaos.length || vaos.length === lista.length) return x;
  const fora = new Uint8Array(x.cor.length);
  for (const c of vaos) for (const t of c.tris) fora[t] = 1;
  const T = new Uint32Array(x.T.length - vaos.reduce((n, c) => n + c.tris.length, 0) * 3), cor = new Uint8Array(T.length / 3);
  let k = 0;
  for (let t = 0; t < fora.length; t++) if (!fora[t]) { for (let e = 0; e < 3; e++) T[k * 3 + e] = x.T[t * 3 + e]; cor[k++] = x.cor[t]; }
  return { ...x, T, cor };
}

/** A peça toda num corpo só: { V, T, cor, vira, antes }. */
function corpoDa(malha, ctx, trab, objeto, comCor, facetas) {
  const l = [];
  todasAsPartes(malha).forEach((x, k) => { if (x.objeto === objeto && normal(x.parte)) l.push(parteSolta(malha, ctx, trab, k, comCor)); });
  const antes = l.reduce((n, x) => n + x.T.length / 3, 0), { vira } = l[0];
  const medida = l.map((x) => caixa(x.V)).reduce((a, b) => a.map((v, i) => (i < 3 ? Math.min(v, b[i]) : Math.max(v, b[i]))));
  if (l.length === 1) return { ...l[0], antes, medida };
  if (antes < 2 * DENSA) {
    try {
      const r = unirComManifold(biblioteca('manifold'), l);
      return { V: Float64Array.from(r.V), T: r.T, cor: Uint8Array.from(r.pedaco, (k, t) => (k < 0 ? l[0].cor[0] : l[k].cor[r.tri[t]])), vira, antes, medida };
    } catch (e) { if (!(e instanceof ErroFundir)) throw e; }
  }
  return { ...porGrade(juntas(l), facetas), vira, antes, medida };
}
const meio = (V, T, t) => [0, 1, 2].map((e) => (V[T[t * 3] * 3 + e] + V[T[t * 3 + 1] * 3 + e] + V[T[t * 3 + 2] * 3 + e]) / 3);

/** Troca as partes normais de cada objeto pela peça facetada. prontas: Map(índice → { V, T, cor, corpo, vira }). */
function porNaMalha(malha, prontas) {
  const { posicoes: P, indices: I, pinturaCor: pint, pinturaOutros: outros, corSuave: suave } = malha;
  const pos = new ArrayCrescente(P.constructor, 3 * 4096), tri = new ArrayCrescente(Uint32Array, 3 * 4096), cod = new ArrayCrescente(Uint8Array, 4096), ini = new ArrayCrescente(Uint32Array, 4096);
  const atr = outros ? new ArrayCrescente(Uint8Array, 4096) : null, atrIni = outros ? new ArrayCrescente(Uint32Array, 4096) : null, cs = suave ? new ArrayCrescente(Uint8Array, 9 * 4096) : null;
  ini.push1(0);
  if (outros) atrIni.push1(0);
  const copiar = (pt) => {
    const mapa = new Map(), v0 = pos.tamanho / 3, t0 = tri.tamanho / 3;
    for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
      for (let e = 0; e < 3; e++) { const v = I[t * 3 + e]; let j = mapa.get(v); if (j === undefined) { j = pos.tamanho / 3; mapa.set(v, j); pos.push3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } tri.push1(j); }
      if (pint) for (let i = pint.inicio[t]; i < pint.inicio[t + 1]; i++) cod.push1(pint.codigos[i]);
      ini.push1(cod.tamanho);
      if (outros) { for (let i = outros.inicio[t]; i < outros.inicio[t + 1]; i++) atr.push1(outros.atributos[i]); atrIni.push1(atr.tamanho); }
      if (suave) for (let i = t * 9; i < t * 9 + 9; i++) cs.push1(suave[i]);
    }
    return { ...pt, primeiroTriangulo: t0, primeiroVertice: v0, numVertices: pos.tamanho / 3 - v0 };
  };
  malha.objetos = malha.objetos.map((o, io) => {
    const f = prontas.get(io), novo = { ...o, partes: [], primeiroTriangulo: tri.tamanho / 3 };
    let ja = false;
    for (const pt of o.partes) {
      if (!f || !normal(pt)) { novo.partes.push(copiar(pt)); continue; }
      if (ja) continue;
      ja = true;
      const v0 = pos.tamanho / 3, t0 = tri.tamanho / 3, { V, T, cor } = f, perto = suave ? coresDePerto(malha, o) : null;
      if (f.vira) virar(T);
      for (let i = 0; i < V.length; i += 3) pos.push3(V[i], V[i + 1], V[i + 2]);
      for (let t = 0; t < cor.length; t++) {
        tri.push3(T[t * 3] + v0, T[t * 3 + 1] + v0, T[t * 3 + 2] + v0);
        if (cor[t] !== f.corpo) for (const n of folha(cor[t])) cod.push1(n);
        ini.push1(cod.tamanho);
        if (outros) atrIni.push1(atr.tamanho);
        if (suave) { const c = perto(meio(V, T, t)); for (let e = 0; e < 3; e++) cs.push3(c[0], c[1], c[2]); }
      }
      novo.partes.push({ ...pt, nome: o.partes.filter(normal).length > 1 ? o.nome : pt.nome, extrusora: f.corpo, primeiroTriangulo: t0, numTriangulos: cor.length, primeiroVertice: v0, numVertices: V.length / 3 });
      if (o.partes.filter((x) => !normal(x)).length === 0) novo.extrusora = f.corpo;
    }
    novo.numTriangulos = tri.tamanho / 3 - novo.primeiroTriangulo;
    return novo;
  });
  malha.posicoes = pos.final(); malha.indices = tri.final();
  if (suave) malha.corSuave = cs.final();
  malha.pinturaCor = cod.tamanho ? { codigos: cod.final(), inicio: ini.final(), resumo: null } : null;
  if (malha.pinturaCor) atualizarResumo(malha);
  if (outros) malha.pinturaOutros = atr.tamanho ? { atributos: atr.final(), inicio: atrIni.final() } : null;
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
}

/** A cor da textura no lugar mais perto de um ponto: a faceta inteira sai com ela. */
function coresDePerto(malha, o) {
  const { posicoes: P, indices: I, corSuave: C } = malha, perto = new MaisPerto(P, I.subarray(o.primeiroTriangulo * 3, (o.primeiroTriangulo + o.numTriangulos) * 3), 0.6);
  return (c) => { const t = perto.mais(c[0], c[1], c[2]), k = (Math.max(0, t) + o.primeiroTriangulo) * 9; return [0, 1, 2].map((e) => Math.round((C[k + e] + C[k + 3 + e] + C[k + 6 + e]) / 3)); };
}

/** Muitas facetas minúsculas? É sinal de que ficaram presas em fendas e dobras. */
function presas({ V, T }) {
  const areas = [];
  for (let t = 0; t < T.length; t += 3) areas.push(areaDe(V, T.subarray(t, t + 3)));
  const media = areas.reduce((a, b) => a + b, 0) / areas.length;
  return areas.length > 150 && areas.filter((a) => a < media * 0.03).length > areas.length * 0.3;
}

const caixa = (V) => { const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < V.length; i++) { const e = i % 3; if (V[i] < c[e]) c[e] = V[i]; if (V[i] > c[e + 3]) c[e + 3] = V[i]; } return c; };
const volume = (V, T) => { let s = 0; for (let i = 0; i < T.length; i += 3) { const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3; s += V[a] * (V[b + 1] * V[c + 2] - V[b + 2] * V[c + 1]) - V[a + 1] * (V[b] * V[c + 2] - V[b + 2] * V[c]) + V[a + 2] * (V[b] * V[c + 1] - V[b + 1] * V[c]); } return s / 6; };
const areaDe = (V, T) => { let s = 0; for (let i = 0; i < T.length; i += 3) { const [a, b, c] = [T[i] * 3, T[i + 1] * 3, T[i + 2] * 3], u = [0, 1, 2].map((e) => V[b + e] - V[a + e]), v = [0, 1, 2].map((e) => V[c + e] - V[a + e]); s += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return s; };

/** Estica V para caber na caixa c (a peça fica com a medida de antes). */
function naMedida(V, c, folga = [0, 0, 0, 0, 0, 0]) {
  const a = caixa(V);
  for (let e = 0; e < 3; e++) {
    const de = a[e + 3] - a[e], para = c[e + 3] - folga[e + 3] - c[e] - folga[e];
    if (!(de > 1e-6) || !(para > 1e-6)) continue;
    for (let i = e; i < V.length; i += 3) V[i] = c[e] + folga[e] + ((V[i] - a[e]) / de) * para;
  }
}

/** As quinas viram hastes, com uma bolinha em cada encontro. O chão fica plano. */
function aramar(V, T, haste, z0, guardar) {
  const { Manifold } = biblioteca('manifold'), r = haste / 2, bola = [], solidos = [], feitas = new Set();
  for (const [z, n] of [[-1, 1], [-0.707, 8], [0, 8], [0.707, 8], [1, 1]]) for (let k = 0; k < n; k++) { const a = ((k + (n > 1 && z ? 0.5 : 0)) * 2 * Math.PI) / n, q = Math.sqrt(1 - z * z); bola.push([r * q * Math.cos(a), r * q * Math.sin(a), r * z]); }
  for (let i = 0; i < T.length; i++) {
    const a = T[i], b = T[i % 3 === 2 ? i - 2 : i + 1], k = a < b ? `${a},${b}` : `${b},${a}`;
    if (feitas.has(k)) continue;
    feitas.add(k);
    solidos.push(guardar(Manifold.hull([a, b].flatMap((v) => bola.map((q) => [q[0] + V[v * 3], q[1] + V[v * 3 + 1], q[2] + V[v * 3 + 2]])))));
  }
  const s = guardar(guardar(Manifold.union(solidos)).trimByPlane([0, 0, 1], z0)).getMesh(), np = s.numProp, n = s.vertProperties.length / np, W = new Float64Array(n * 3);
  for (let v = 0; v < n; v++) for (let e = 0; e < 3; e++) W[v * 3 + e] = s.vertProperties[v * np + e];
  return { V: W, T: Uint32Array.from(s.triVerts), hastes: solidos.length };
}

/**
 * Muda a malha. Devolve { pecas, antes, facetas, volume (de 0 a 1, quanto sobrou), cores: [filamentos
 * usados], hastes, avisos, painel }. Com aoPronta(io, { V, T, cor }) a malha não muda: é a prévia.
 */
export function fazerLowPoly(malha, p = {}, aoProgresso = null, aoPronta = null) {
  const q = paramsDoLowPoly(p), lista = quais(malha, p), avisos = [], usadas = new Map(), r = { pecas: 0, antes: 0, facetas: 0, hastes: 0, avisos };
  if (!lista.length) throw new ErroNaPeca('A peça não está mais na mesa.');
  if (!temBiblioteca('manifold')) throw new ErroNaPeca('Uma parte do app (manifold) não carregou. Confira a internet e tente de novo.');
  const perto = q.estilo === 'aramado' ? null : marcados(malha, p.selecao);
  let v0 = 0, v1 = 0, comprida = 0;

  const prontas = new Map(), pecas = lista.filter((io) => malha.objetos[io].partes.some(normal)).map((io) => {
    const abrir = () => { const x = semVaos(corpoDa(malha, criarContexto(malha), novoTrabalho(malha), malha.objetos[io], q.cores === 'peca' || !!perto, q.facetas)); return { ...x, io, area: areaDe(x.V, x.T) }; };
    try { return abrir(); } catch (e) {
      if (!(e instanceof NaoFechada)) throw e;
      consertarMalha(malha, { partes: false, costurar: false, folhas: false }, { somente: io }); // fecha as frestas e tenta de novo
      return abrir();
    }
  });
  const total = pecas.reduce((s, x) => s + x.area, 0);
  pecas.forEach((x, n) => {
    const { V, T, medida: c } = x, travado = perto && emCima(perto, V, T), fixos = travado ? travado.reduce((s, b) => s + b, 0) : 0;
    const alvo = Math.max(pecas.length > 1 ? 20 : LOW_POLY.limites[0], Math.round((q.facetas * x.area) / total)) + fixos;
    const opcoes = {
      alvo, travado: fixos ? travado : null, guardarCor: q.cores === 'peca', iguais: q.estilo === 'iguais' || q.estilo === 'aramado', achatar: q.estilo === 'cristal' ? LOW_POLY.cristal : 1,
      aoProgresso: aoProgresso && ((a) => aoProgresso((n + a * 0.9) / pecas.length)),
    };
    let f = facetar(V, T, x.cor, opcoes);
    // travou no meio (malha cheia de túneis e dobras minúsculas): refaz por uma grade fina e tenta de novo
    if (!x.grade && !fixos && (f.T.length / 3 > alvo * 1.2 + 8 || presas(f))) { const g = semVaos(porGrade(x, alvo)); f = facetar(g.V, g.T, g.cor, opcoes); }
    r.antes += x.antes; r.facetas += f.T.length / 3; r.pecas++;
    let s = f;
    if (q.estilo === 'aramado') {
      const lixo = [], h = q.haste / 2;
      naMedida(f.V, c, [h, h, 0, h, h, h]);
      for (let i = 0; i < f.T.length; i++) { const a = f.T[i] * 3, b = f.T[i % 3 === 2 ? i - 2 : i + 1] * 3; comprida = Math.max(comprida, Math.hypot(f.V[a] - f.V[b], f.V[a + 1] - f.V[b + 1], f.V[a + 2] - f.V[b + 2])); }
      try { s = aramar(f.V, f.T, q.haste, c[2], (y) => { lixo.push(y); return y; }); } finally { for (const y of lixo) y.delete(); }
      r.hastes += s.hastes;
    } else if (!fixos) naMedida(f.V, c);
    v0 += volume(V, T); v1 += volume(s.V, s.T);
    const nT = s.T.length / 3;
    const cor = q.cores === 'peca' ? f.cor : q.cores === 'degrade' ? degrade(s.V, s.T, q.filamentos) : q.cores === 'mosaico' ? mosaico(s.T, q.filamentos) : new Uint8Array(nT).fill(q.filamentos[0]);
    if (fixos && q.cores !== 'peca') for (let t = 0; t < nT; t++) if (f.travado[t]) cor[t] = f.cor[t]; // o que foi marcado fica como era
    const conta = new Map();
    for (const e of cor) { conta.set(e, (conta.get(e) || 0) + 1); usadas.set(e, (usadas.get(e) || 0) + 1); }
    if (aoPronta) aoPronta(x.io, { V: s.V, T: s.T, cor });

    // a cor que mais aparece é a da parte; as outras entram como pintura da faceta inteira
    prontas.set(x.io, { V: s.V, T: s.T, cor, corpo: [...conta].reduce((a, b) => (b[1] > a[1] ? b : a))[0], vira: x.vira });
  });
  if (!aoPronta) {
    for (const e of usadas.keys()) garantirFilamentos(malha, e, null, [], { definir: q.cores !== 'peca' });
    porNaMalha(malha, prontas);
  }

  r.volume = v0 > 0 ? v1 / v0 : 1;
  r.cores = [...usadas.keys()].sort((a, b) => a - b);
  if (q.estilo === 'aramado') {
    if (q.haste < LOW_POLY.hasteFina) avisos.push(`Haste de ${q.haste.toLocaleString('pt-BR')} mm quebra fácil${q.haste < PAREDE + 0.01 ? ' e pode falhar no bico de 0,4' : ''}. De 2 mm para cima é mais seguro.`);
    avisos.push(`As hastes deitadas ficam no ar: no Bambu Studio, ligue o suporte em árvore.${comprida > 40 ? ` A maior tem ${fmt(comprida)} mm; mais facetas deixam as hastes mais curtas.` : ''}`);
  } else if (r.facetas >= r.antes * 0.98) avisos.push('A peça já tinha poucas faces: quase nada mudou. Para dividir em mais triângulos, use o estilo "Triângulos iguais".');
  if (q.cores === 'mosaico') avisos.push('O mosaico troca de cor em toda camada: gasta bastante filamento na purga. O degradê gasta bem menos.');
  if (r.cores.length > 4) avisos.push(`Ficou com ${r.cores.length} cores, e o AMS tem 4.`);
  if (q.estilo !== 'aramado' && r.volume < 0.85) avisos.push(`Com tão poucas facetas a peça ficou com ${Math.round(r.volume * 100)} % do volume: as partes finas afinam. Se sumiu detalhe, aumente as facetas ou marque o detalhe com a varinha.`);
  return { ...r, painel: { avisos } };
}

/** A prévia: { ...info, solidos: [{ n (filamento), pos }] }. Não muda a malha recebida. */
export function verLowPoly(malha, p, aoProgresso = null) {
  const copia = { ...malha, objetos: malha.objetos.map((o) => ({ ...o, partes: o.partes.map((x) => ({ ...x })) })) }; // (o conserto de fresta fica só na cópia)
  const porCor = new Map();
  const r = fazerLowPoly(copia, p, aoProgresso, (io, { V, T, cor }) => {
    for (let t = 0; t < cor.length; t++) {
      if (!porCor.has(cor[t])) porCor.set(cor[t], []);
      const l = porCor.get(cor[t]);
      for (let e = 0; e < 3; e++) { const v = T[t * 3 + e] * 3; l.push(V[v], V[v + 1], V[v + 2]); }
    }
  });
  return { ...r, solidos: [...porCor].map(([n, l]) => ({ n, pos: Float32Array.from(l) })) };
}
