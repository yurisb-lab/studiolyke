// Divisão otimizada para a A1 (etapa 2.4a), escrito do zero.
//
// O "Caber na A1" procura a divisão com MENOS partes que cabem na mesa (256 × 256 ×
// 256 mm menos a margem), cortando de preferência nos pontos estreitos.
//
// Como funciona:
//   1. A peça vira uma grade de cubinhos (células), cheia por dentro: as células que a
//      superfície toca, mais as de dentro (o que a água de fora não alcança). O tamanho
//      da célula sai do volume da peça (cerca de 250 mil células cheias), então a conta
//      leva o mesmo tempo numa peça de 1 MB ou de 100 MB.
//   2. Uma parte "cabe" se existe um jeito de pôr ela na mesa: em pé, deitada em qualquer
//      face (os eixos X, Y, Z, as direções da própria parte e as faces cortadas) e girada
//      na mesa (inclusive na diagonal). A conta usa o contorno (casco convexo) da parte
//      vista de cima em cada um desses jeitos.
//   3. Quem não cabe é cortado. Os planos candidatos vêm das direções da parte (e X, Y, Z)
//      e ficam nos pontos estreitos (vales da área da seção, como nas sugestões da 2.3),
//      no ponto mais longe que ainda deixa um lado caber, e nas divisões em partes iguais.
//      Cada candidato é medido: quantas partes vão sair (as de cada lado, separadas quando
//      ficam soltas, como as duas pernas de um arco) e o tamanho da emenda.
//   4. Busca: os melhores candidatos são tentados até o fim (recursivo) e fica a divisão
//      com menos partes; empate, a de emendas menores. "Emendas menores" aceita uma parte
//      a mais quando isso deixa as emendas bem menores.
//
// Saída: os planos em ordem, cada um com um ponto de dentro do pedaço que ele corta (a
// receita do corte usa esse ponto para cortar só aquele pedaço), e as partes numeradas na
// ordem de montagem (de baixo para cima, da esquerda para a direita).
//
// Tudo em typed arrays; roda no worker.

import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { corSimples } from '../../base/pintura.js';
import { IMPRESSORA } from '../../config.js';
import { eixosPrincipais, valesDoPerfil } from './sugestoes.js';
import { normalizar, MARGEM_MESA, LASCA } from './corte.js';
import { baseDoPlano } from './membrana.js';

export const CELULAS = 150000; // células cheias que a grade procura ter
export const CELULA_MIN = 1; // mm
const GRADE_MAX = 6e6; // células na grade inteira (memória)
const MAX_PARTES = 60;
const TEMPO_MAX = 6000; // ms: passou disso, a busca para de tentar alternativas
const ANGULO_IGUAL = Math.cos((12 * Math.PI) / 180);
const PASSO_GIRO = 3; // graus entre os giros testados na mesa
const PESO_PARTE = { partes: 10, emendas: 0.6 }; // quanto uma parte a mais "custa" em emenda
const INCLINADO = 0.25; // custo de um corte fora de X, Y e Z
const EM_PE = 1.5; // custo de uma parte que só cabe em pé (placa fina de pé balança e demora)
// emendas escondidas (2.6b): custo de a emenda passar por detalhe (pintura, outra cor) ou pela frente
export const PESO_DETALHE = 2;
export const PESO_FRENTE = 0.6;
export const FRENTE = -0.5; // normal com Y abaixo disso olha para a frente (o Bambu vê a peça de −Y)

/** Medida útil da mesa (mm): o lado do cubo onde a parte tem de caber. */
export function ladoUtil(mesa = IMPRESSORA, margem = MARGEM_MESA) {
  return Math.min(mesa.mesaX, mesa.mesaY, mesa.alturaMax) - margem * 2;
}

// ---------------------------------------------------------------------------
// casco convexo 2D e "cabe num quadrado"

/** Casco convexo (Andrew) de pontos 2D: { x: Float64Array, y: Float64Array } no sentido anti-horário. */
export function casco2d(xs, ys, n = xs.length) {
  if (n < 3) return { x: Float64Array.from(xs.subarray ? xs.subarray(0, n) : xs.slice(0, n)), y: Float64Array.from(ys.subarray ? ys.subarray(0, n) : ys.slice(0, n)) };
  // filtro de Akl–Toussaint: tira os pontos de dentro do octógono dos extremos
  const Q = [0, 0, 0, 0, 0, 0, 0, 0];
  const dir = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const melhor = new Float64Array(8).fill(-Infinity);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 8; k++) {
      const t = xs[i] * dir[k][0] + ys[i] * dir[k][1];
      if (t > melhor[k]) { melhor[k] = t; Q[k] = i; }
    }
  }
  const dentro = (i) => {
    for (let k = 0; k < 8; k++) {
      const p = Q[k], q = Q[(k + 1) % 8];
      if (p === q) continue;
      if ((xs[q] - xs[p]) * (ys[i] - ys[p]) - (ys[q] - ys[p]) * (xs[i] - xs[p]) <= 1e-9) return false;
    }
    return true;
  };
  const ids = [];
  for (let i = 0; i < n; i++) if (!dentro(i)) ids.push(i);
  ids.sort((i, j) => xs[i] - xs[j] || ys[i] - ys[j]);
  const cruz = (o, p, q) => (xs[p] - xs[o]) * (ys[q] - ys[o]) - (ys[p] - ys[o]) * (xs[q] - xs[o]);
  const baixo = [], cima = [];
  for (const i of ids) {
    while (baixo.length >= 2 && cruz(baixo[baixo.length - 2], baixo[baixo.length - 1], i) <= 0) baixo.pop();
    baixo.push(i);
  }
  for (let k = ids.length - 1; k >= 0; k--) {
    const i = ids[k];
    while (cima.length >= 2 && cruz(cima[cima.length - 2], cima[cima.length - 1], i) <= 0) cima.pop();
    cima.push(i);
  }
  baixo.pop(); cima.pop();
  const h = baixo.concat(cima);
  return { x: Float64Array.from(h, (i) => xs[i]), y: Float64Array.from(h, (i) => ys[i]) };
}

/** Largura do casco na direção do ângulo a (radianos). */
function largura(hc, a) {
  const c = Math.cos(a), s = Math.sin(a);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < hc.x.length; i++) {
    const t = hc.x[i] * c + hc.y[i] * s;
    if (t < lo) lo = t;
    if (t > hi) hi = t;
  }
  return hi - lo;
}

/**
 * O casco cabe num quadrado de lado L (com "folga" somada em cada medida)? Testa o giro
 * de menor caixa (o "natural" da parte) e depois os outros, de 3 em 3 graus.
 * Devolve null ou { angulo (radianos), medidas: [a, b], diagonal (precisou girar fora do natural) }.
 */
export function cabeNoQuadrado(hc, L, folga = 0) {
  if (!hc.x.length) return { angulo: 0, medidas: [0, 0], diagonal: false };
  const angulos = [];
  const m = hc.x.length;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const a = Math.atan2(hc.y[j] - hc.y[i], hc.x[j] - hc.x[i]);
    angulos.push(((a % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2));
  }
  // o giro natural: o de menor caixa (área), entre as direções das arestas
  let natural = 0, areaMin = Infinity;
  for (const a of angulos) {
    const w = largura(hc, a), h = largura(hc, a + Math.PI / 2);
    if (w * h < areaMin) { areaMin = w * h; natural = a; }
  }
  const testar = (a) => {
    const w = largura(hc, a) + folga, h = largura(hc, a + Math.PI / 2) + folga;
    return w <= L + 1e-6 && h <= L + 1e-6 ? [w, h] : null;
  };
  let r = testar(natural);
  if (r) return { angulo: natural, medidas: r, diagonal: false };
  let melhor = null;
  const passo = (PASSO_GIRO * Math.PI) / 180;
  for (let a = 0; a < Math.PI / 2; a += passo / 2) {
    r = testar(natural + a);
    if (r && (!melhor || Math.max(...r) < Math.max(...melhor.medidas))) melhor = { angulo: natural + a, medidas: r, diagonal: true };
  }
  return melhor;
}

/** Direções (unitárias) sem repetir as quase paralelas. */
function semRepetir(lista) {
  const r = [];
  for (const d of lista) {
    if (!d) continue;
    let n;
    try { n = normalizar(d); } catch { continue; }
    if (r.some((x) => Math.abs(x[0] * n[0] + x[1] * n[1] + x[2] * n[2]) > 0.996)) continue;
    r.push(n);
  }
  return r;
}

/** Eixos principais de uma nuvem de pontos (Float64Array xyz). */
const cacheEixos = new WeakMap();
export function eixosDosPontos(pts, n = pts.length / 3) {
  if (n === pts.length / 3 && cacheEixos.has(pts)) return cacheEixos.get(pts);
  const r = calcularEixos(pts, n);
  if (n === pts.length / 3) cacheEixos.set(pts, r);
  return r;
}

function calcularEixos(pts, n) {
  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < n; i++) { mx += pts[i * 3]; my += pts[i * 3 + 1]; mz += pts[i * 3 + 2]; }
  if (!n) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  mx /= n; my /= n; mz /= n;
  const C = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3] - mx, y = pts[i * 3 + 1] - my, z = pts[i * 3 + 2] - mz;
    C[0] += x * x; C[1] += x * y; C[2] += x * z; C[3] += y * y; C[4] += y * z; C[5] += z * z;
  }
  for (let k = 0; k < 6; k++) C[k] /= n;
  return eixosPrincipais(C).map((e) => e.vetor);
}

/**
 * O jeito mais baixo de a nuvem de pontos caber no cubo de lado L (folga somada em cada
 * medida). direcoes: as direções "para baixo" a testar primeiro (as faces cortadas), além
 * de Z, X, Y e as da própria nuvem.
 * Devolve null ou { baixo: [x, y, z] (a direção que fica para baixo), angulo (giro na mesa,
 *   radianos, na base do plano de baixo), medidas: [a, b, altura], diagonal,
 *   espessura (a menor medida da nuvem entre as direções testadas), deitada (altura perto
 *   da espessura: a parte deita no lado largo) }.
 */
export function jeitoDeCaber(pts, L, { folga = 0, direcoes = [], n = pts.length / 3 } = {}) {
  const eixos = eixosDosPontos(pts, n);
  const ds = semRepetir([[0, 0, 1], ...direcoes, [1, 0, 0], [0, 1, 0], ...eixos]);
  const alturas = ds.map((d) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) {
      const t = pts[i * 3] * d[0] + pts[i * 3 + 1] * d[1] + pts[i * 3 + 2] * d[2];
      if (t < lo) lo = t;
      if (t > hi) hi = t;
    }
    return hi - lo + folga;
  });
  const espessura = Math.min(...alturas);
  const ordem = ds.map((_, i) => i).filter((i) => alturas[i] <= L + 1e-6).sort((a, b) => alturas[a] - alturas[b]);
  const xs = new Float64Array(n), ys = new Float64Array(n);
  for (const i of ordem) {
    const d = ds[i];
    const { u, v } = baseDoPlano(d);
    for (let k = 0; k < n; k++) {
      const x = pts[k * 3], y = pts[k * 3 + 1], z = pts[k * 3 + 2];
      xs[k] = x * u[0] + y * u[1] + z * u[2];
      ys[k] = x * v[0] + y * v[1] + z * v[2];
    }
    const r = cabeNoQuadrado(casco2d(xs, ys, n), L, folga);
    if (!r) continue;
    // a mais baixa que cabe (as direções vão da mais baixa para a mais alta)
    return {
      baixo: [...d], angulo: r.angulo, medidas: [...r.medidas, alturas[i]], diagonal: r.diagonal,
      // em pé = peça chata (placa, barra) apoiada na ponta; peça "gorda" fica bem de qualquer jeito
      espessura, deitada: alturas[i] <= espessura * 1.5 + 5 || espessura >= 0.35 * Math.max(...alturas),
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// grade de células

/** Faixas de triângulos das partes normais do objeto. */
function faixasDoObjeto(malha, objeto) {
  return todasAsPartes(malha)
    .filter(({ parte, indiceObjeto }) => indiceObjeto === objeto && (!parte.subtipo || parte.subtipo === 'normal_part'))
    .map(({ parte }) => ({ t0: parte.primeiroTriangulo, t1: parte.primeiroTriangulo + parte.numTriangulos }));
}

/** Volume fechado das faixas (mm³, pelo teorema da divergência). */
function volumeDe(p, idx, faixas) {
  let v = 0;
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
        - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c])
        + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
    }
  }
  return Math.abs(v / 6);
}

/**
 * Grade de células do objeto: 0 = vazio (fora), 1 = superfície, 2 = dentro.
 * Devolve { h, o: [x, y, z] (canto da célula 0), nx, ny, nz, grade: Uint8Array, cel: Int32Array
 * (as células cheias), viz: Int32Array (deslocamento dos 26 vizinhos) } ou null.
 */
export function gradeDoObjeto(malha, objeto, { celulas = CELULAS, esconder = false } = {}) {
  const faixas = faixasDoObjeto(malha, objeto);
  const p = malha.posicoes, idx = malha.indices;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const f of faixas) {
    for (let k = f.t0 * 3; k < f.t1 * 3; k++) {
      const v = idx[k] * 3;
      for (let e = 0; e < 3; e++) { const x = p[v + e]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
    }
  }
  if (!Number.isFinite(lo[0])) return null;
  const tam = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  // volume de verdade (peça fechada) ou, se a malha for aberta, uma parte da caixa
  const vol = Math.max(volumeDe(p, idx, faixas), 0.02 * Math.max(tam[0] * tam[1] * tam[2], 1));
  let h = Math.max(CELULA_MIN, Math.cbrt(vol / celulas));
  const contar = () => [0, 1, 2].map((e) => Math.floor(tam[e] / h) + 3);
  let N = contar();
  while (N[0] * N[1] * N[2] > GRADE_MAX) { h *= 1.12; N = contar(); }
  const [nx, ny, nz] = N;
  const o = [lo[0] - h, lo[1] - h, lo[2] - h];
  const grade = new Uint8Array(nx * ny * nz);
  // esconder (2.6b): marca nas células da pele o que é detalhe (2) e o que é frente (4)
  const marcas = esconder ? new Uint8Array(nx * ny * nz) : null;
  let marca = 0;
  const marcar = (x, y, z) => {
    const i = Math.floor((x - o[0]) / h), j = Math.floor((y - o[1]) / h), k = Math.floor((z - o[2]) / h);
    const c = i + nx * (j + ny * k);
    grade[c] = 1;
    if (marcas) marcas[c] |= marca;
  };
  const detalhe = esconder ? marcadorDeDetalhe(malha, objeto) : null;
  // superfície: pontos em cada triângulo, a cada meia célula
  const passo = h * 0.5;
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      if (detalhe) {
        const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
        const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        const nX = uy * vz - uz * vy, nY = uz * vx - ux * vz, nZ = ux * vy - uy * vx;
        const l = Math.hypot(nX, nY, nZ);
        marca = (detalhe(t) ? 2 : 0) | (l > 0 && nY / l < FRENTE ? 4 : 0);
      }
      const ab = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
      const ac = Math.hypot(p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]);
      const bc = Math.hypot(p[c] - p[b], p[c + 1] - p[b + 1], p[c + 2] - p[b + 2]);
      const k = Math.max(1, Math.ceil(Math.max(ab, ac, bc) / passo));
      for (let i = 0; i <= k; i++) {
        for (let j = 0; j <= k - i; j++) {
          const s = i / k, r = j / k;
          marcar(
            p[a] + (p[b] - p[a]) * s + (p[c] - p[a]) * r,
            p[a + 1] + (p[b + 1] - p[a + 1]) * s + (p[c + 1] - p[a + 1]) * r,
            p[a + 2] + (p[b + 2] - p[a + 2]) * s + (p[c + 2] - p[a + 2]) * r,
          );
        }
      }
    }
  }
  // fora: a "água" que entra pela borda da grade (6 vizinhos); o resto vazio é dentro
  const nxy = nx * ny, total = nxy * nz;
  const pilha = new Int32Array(total);
  let topo = 0;
  grade[0] = 3;
  pilha[topo++] = 0;
  while (topo) {
    const c = pilha[--topo];
    const i = c % nx, j = ((c - i) / nx) % ny, k = (c - i - j * nx) / nxy;
    if (i > 0 && grade[c - 1] === 0) { grade[c - 1] = 3; pilha[topo++] = c - 1; }
    if (i < nx - 1 && grade[c + 1] === 0) { grade[c + 1] = 3; pilha[topo++] = c + 1; }
    if (j > 0 && grade[c - nx] === 0) { grade[c - nx] = 3; pilha[topo++] = c - nx; }
    if (j < ny - 1 && grade[c + nx] === 0) { grade[c + nx] = 3; pilha[topo++] = c + nx; }
    if (k > 0 && grade[c - nxy] === 0) { grade[c - nxy] = 3; pilha[topo++] = c - nxy; }
    if (k < nz - 1 && grade[c + nxy] === 0) { grade[c + nxy] = 3; pilha[topo++] = c + nxy; }
  }
  let cheias = 0;
  for (let c = 0; c < total; c++) {
    const g = grade[c];
    if (g === 3) grade[c] = 0;
    else if (g === 0) { grade[c] = 2; cheias++; } else cheias++;
  }
  const cel = new Int32Array(cheias);
  let q = 0;
  for (let c = 0; c < total; c++) if (grade[c]) cel[q++] = c;
  const viz = [];
  for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (dx || dy || dz) viz.push(dx + nx * (dy + ny * dz));
  }
  // pele marcada (esconder): índice e centro de cada célula, e as marcas
  let pele = null;
  if (marcas) {
    let np = 0;
    for (let c = 0; c < total; c++) if (grade[c] === 1) np++;
    pele = { cel: new Int32Array(np), x: new Float32Array(np), y: new Float32Array(np), z: new Float32Array(np), marca: new Uint8Array(np) };
    let q2 = 0;
    for (let c = 0; c < total; c++) {
      if (grade[c] !== 1) continue;
      const i = c % nx, j = ((c - i) / nx) % ny, k = (c - i - j * nx) / nxy;
      pele.cel[q2] = c;
      pele.x[q2] = o[0] + (i + 0.5) * h; pele.y[q2] = o[1] + (j + 0.5) * h; pele.z[q2] = o[2] + (k + 0.5) * h;
      pele.marca[q2] = marcas[c];
      q2++;
    }
  }
  return { h, o, nx, ny, nz, grade, cel, viz: Int32Array.from(viz), objeto, pele };
}

/**
 * Detalhe de um triângulo (2.6b): pintura de outra cor ou parte de outro filamento que o
 * corpo (a parte com mais triângulos do objeto). Devolve (t) => boolean.
 */
function marcadorDeDetalhe(malha, objeto) {
  const lista = todasAsPartes(malha).filter(({ indiceObjeto, parte }) => indiceObjeto === objeto && (!parte.subtipo || parte.subtipo === 'normal_part'));
  if (!lista.length) return () => false;
  let corpo = lista[0];
  for (const x of lista) if (x.parte.numTriangulos > corpo.parte.numTriangulos) corpo = x;
  const filCorpo = filamentoDaParte(corpo.parte, corpo.objeto);
  const filDe = new Map();
  for (const { parte, objeto: o } of lista) filDe.set(parte.primeiroTriangulo, { t1: parte.primeiroTriangulo + parte.numTriangulos, fil: filamentoDaParte(parte, o) });
  const faixas = [...filDe.entries()].sort((a, b) => a[0] - b[0]);
  const cor = malha.pinturaCor;
  let atual = null;
  return (t) => {
    if (!atual || t < atual[0] || t >= atual[1].t1) atual = faixas.find(([t0, f]) => t >= t0 && t < f.t1) || null;
    const fil = atual ? atual[1].fil : filCorpo;
    if (fil !== filCorpo) return true;
    if (!cor) return false;
    const e = corSimples(cor, t);
    return e === -1 || (e > 0 && e !== filCorpo);
  };
}

/** Centro da célula c: escreve em r. */
function centro(G, c, r) {
  const i = c % G.nx, j = ((c - i) / G.nx) % G.ny, k = (c - i - j * G.nx) / (G.nx * G.ny);
  r[0] = G.o[0] + (i + 0.5) * G.h;
  r[1] = G.o[1] + (j + 0.5) * G.h;
  r[2] = G.o[2] + (k + 0.5) * G.h;
  return r;
}

// ---------------------------------------------------------------------------
// regiões (pedaços da peça durante a busca)

class Busca {
  constructor(G, opcoes) {
    this.G = G;
    this.L = opcoes.lado;
    this.folga = G.h; // a parte de verdade pode passar do centro das células em até meia célula de cada lado
    this.peso = PESO_PARTE[opcoes.prioridade] ?? PESO_PARTE.partes;
    this.soDeitadas = !!opcoes.deitadas;
    this.dono = new Int32Array(G.grade.length).fill(-1);
    this.visto = new Int32Array(G.grade.length);
    this.lados = new Int8Array(G.grade.length);
    this.carimbo = 0;
    this.proximo = 0;
    this.inicio = Date.now();
    this.aoProgresso = opcoes.aoProgresso || null;
    this.c = new Float64Array(3);
    const vol = G.cel.length * G.h ** 3;
    this.areaRef = Math.max(1, vol ** (2 / 3));
    this.chamadas = 0;
  }

  tempo() { return Date.now() - this.inicio; }

  /** Região nova com estas células (Int32Array). cortes: [normais para fora das faces cortadas]. */
  regiao(cel, cortes) {
    const r = { id: this.proximo++, cel, cortes, jeito: undefined, pontos: null };
    for (let i = 0; i < cel.length; i++) this.dono[cel[i]] = r.id;
    return r;
  }

  /** Volta as células da região para ela (depois de tentar uma divisão). */
  devolver(r) {
    for (let i = 0; i < r.cel.length; i++) this.dono[r.cel[i]] = r.id;
  }

  /** Centros das células de borda da região (as que têm um vizinho de 6 fora dela). */
  pontos(r) {
    if (r.pontos) return r.pontos;
    const G = this.G, d = this.dono, nx = G.nx, nxy = G.nx * G.ny;
    const lista = [];
    const c = this.c;
    for (let i = 0; i < r.cel.length; i++) {
      const q = r.cel[i];
      if (d[q - 1] !== r.id || d[q + 1] !== r.id || d[q - nx] !== r.id || d[q + nx] !== r.id || d[q - nxy] !== r.id || d[q + nxy] !== r.id) {
        centro(G, q, c);
        lista.push(c[0], c[1], c[2]);
      }
    }
    r.pontos = Float64Array.from(lista);
    return r.pontos;
  }

  /** Jeito de a região caber (guardado). */
  caber(r) {
    if (r.jeito !== undefined) return r.jeito;
    const pts = this.pontos(r);
    const j = jeitoDeCaber(pts, this.L, { folga: this.folga, direcoes: r.cortes });
    r.jeito = j && this.soDeitadas && !j.deitada ? null : j;
    return r.jeito;
  }

  /** Quantas partes a região deve dar (1 se cabe; senão uma estimativa pelas medidas). */
  estimar(r) {
    if (this.caber(r)) return 1;
    const pts = this.pontos(r);
    const n = pts.length / 3;
    let est = 1;
    for (const e of eixosDosPontos(pts, n)) {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < n; i++) { const t = pts[i * 3] * e[0] + pts[i * 3 + 1] * e[1] + pts[i * 3 + 2] * e[2]; if (t < lo) lo = t; if (t > hi) hi = t; }
      est *= Math.max(1, Math.ceil((hi - lo + this.folga) / this.L - 1e-9));
    }
    return Math.max(2, est);
  }

  /**
   * Divide a região pelo plano (n, off) sem mexer nela: os pedaços ligados de cada lado
   * (só os do lado "so", se for dado). Devolve [{ cel: Int32Array, lado: ±1 }].
   */
  dividir(r, n, off, so = 0) {
    const G = this.G, d = this.dono, vis = this.visto, viz = G.viz, c = this.c, lados = this.lados;
    const st = ++this.carimbo;
    const cel = r.cel, nc = cel.length;
    for (let i = 0; i < nc; i++) {
      const q = cel[i];
      centro(G, q, c);
      lados[q] = c[0] * n[0] + c[1] * n[1] + c[2] * n[2] - off > 0 ? 1 : -1;
    }
    if (!this.pilha || this.pilha.length < nc) this.pilha = new Int32Array(nc);
    const pilha = this.pilha;
    const pedacos = [];
    for (let i = 0; i < nc; i++) {
      const s0 = cel[i];
      if (vis[s0] === st) continue;
      const s = lados[s0];
      if (so && s !== so) continue;
      vis[s0] = st;
      // a pilha guarda também o que já saiu dela: pilha[0…fim) são as células do pedaço
      let fim = 0, li = 0;
      pilha[fim++] = s0;
      while (li < fim) {
        const q = pilha[li++];
        for (let k = 0; k < 26; k++) {
          const w = q + viz[k];
          if (d[w] !== r.id || vis[w] === st || lados[w] !== s) continue;
          vis[w] = st;
          pilha[fim++] = w;
        }
      }
      pedacos.push({ cel: pilha.slice(0, fim), lado: s });
    }
    return pedacos;
  }

  /** Perfil de área da região ao longo de n (faixas de uma célula). */
  perfil(r, n) {
    const G = this.G, c = this.c;
    let lo = Infinity, hi = -Infinity;
    const t = new Float64Array(r.cel.length);
    for (let i = 0; i < r.cel.length; i++) {
      centro(G, r.cel[i], c);
      const x = c[0] * n[0] + c[1] * n[1] + c[2] * n[2];
      t[i] = x;
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
    const nb = Math.max(1, Math.floor((hi - lo) / G.h) + 1);
    const area = new Float64Array(nb + 2);
    for (let i = 0; i < t.length; i++) area[1 + Math.min(nb - 1, Math.floor((t[i] - lo) / G.h + 0.5))] += G.h * G.h;
    // plano i (1…nb) passa pelo meio da faixa i − 1
    return { h0: lo - G.h, passo: G.h, N: nb + 1, area, lo, hi };
  }

  /** Os pedaços do lado "s" do plano cabem todos? (mede e devolve as células como estavam) */
  ladoCabe(r, n, off, s) {
    const pedacos = this.dividir(r, n, off, s);
    let ok = pedacos.length > 0;
    for (const p of pedacos) {
      if (!ok) break;
      const reg = this.regiao(p.cel, [...r.cortes, s > 0 ? n.map((x) => -x) : [...n]]);
      ok = !!this.caber(reg);
    }
    this.devolver(r);
    return ok;
  }

  /**
   * O plano mais longe da ponta (de baixo, s = −1, ou de cima, s = 1) que ainda deixa
   * o lado da ponta caber inteiro (busca binária). null se nem o mais perto cabe.
   */
  alcance(r, n, pf, s) {
    const h = this.G.h;
    const perto = s < 0 ? pf.lo + LASCA + h : pf.hi - LASCA - h;
    const longe = s < 0 ? pf.hi - LASCA - h : pf.lo + LASCA + h;
    // até onde a medida na direção deixa (a parte não passa do lado da mesa na diagonal)
    let a = perto, b = s < 0 ? Math.min(longe, pf.lo + this.L * Math.SQRT2) : Math.max(longe, pf.hi - this.L * Math.SQRT2);
    if (this.ladoCabe(r, n, b, s)) return b;
    let achou = false;
    for (let i = 0; i < 7 && Math.abs(b - a) > 2 * h; i++) {
      const m = (a + b) / 2;
      if (this.ladoCabe(r, n, m, s)) { a = m; achou = true; } else b = m;
    }
    return achou ? a : null;
  }

  /** Planos candidatos para a região que não cabe: [{ n, off, area, eixo }]. */
  candidatos(r, nivel = 0) {
    const pts = this.pontos(r);
    const L = this.L, h = this.G.h;
    const principais = eixosDosPontos(pts);
    const ds = semRepetir([...principais, [1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    const lista = [];
    const exts = ds.map((n) => {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < pts.length; i += 3) { const t = pts[i] * n[0] + pts[i + 1] * n[1] + pts[i + 2] * n[2]; if (t < lo) lo = t; if (t > hi) hi = t; }
      return hi - lo + this.folga;
    });
    const maior = Math.max(...exts);
    ds.forEach((n, k) => {
      const ext = exts[k];
      if (ext < L * 0.5) return; // cortar na direção curta quase nunca ajuda
      const pf = this.perfil(r, n);
      const eixo = Math.abs(n[0]) > 0.999 || Math.abs(n[1]) > 0.999 || Math.abs(n[2]) > 0.999;
      const pos = [];
      for (const v of valesDoPerfil(pf, { razaoMax: 0.75, volumeMin: 0.01 })) pos.push(v.h);
      // o mais longe que deixa a ponta caber (nas direções compridas, enquanto há tempo)
      if (ext > maior * 0.9 && nivel <= 2 && this.tempo() < TEMPO_MAX / 2) {
        for (const s of [-1, 1]) { const x = this.alcance(r, n, pf, s); if (x != null) pos.push(x); }
      } else {
        const alc = L - this.folga - h;
        pos.push(pf.lo + alc, pf.hi - alc);
      }
      const kMax = Math.min(8, Math.ceil(ext / (L - this.folga) - 1e-9));
      for (let kk = 2; kk <= Math.max(2, kMax); kk++) pos.push(pf.lo + (pf.hi - pf.lo) / kk);
      if (kMax > 2) pos.push((pf.lo + pf.hi) / 2);
      const usados = [];
      for (const x of pos) {
        if (!(x > pf.lo + LASCA + h && x < pf.hi - LASCA - h)) continue;
        if (usados.some((u) => Math.abs(u - x) < 2 * h)) continue;
        usados.push(x);
        const b = Math.min(pf.N - 1, Math.max(1, Math.round((x - pf.h0) / pf.passo)));
        lista.push({ n, off: x, area: pf.area[b], eixo });
      }
    });
    return lista;
  }

  /** Mede um candidato: os pedaços (como regiões ainda não gravadas), a estimativa de partes e o custo. */
  medir(r, cand) {
    const escondido = this.G.pele ? this.custoAparente(r, cand) : 0;
    const pedacos = this.dividir(r, cand.n, cand.off);
    if (pedacos.length < 2) return null;
    const total = r.cel.length;
    // pedacinho solto (menos de 1 cm³, ou quase nada da região): esse corte não serve
    const minimo = Math.max(1000 / this.G.h ** 3, total * 0.002);
    if (pedacos.some((p) => p.cel.length < minimo)) return null;
    let est = 0, miudos = 0;
    for (const p of pedacos) {
      // mede como região provisória (dono troca na hora e volta depois)
      const reg = this.regiao(p.cel, [...r.cortes, p.lado > 0 ? cand.n.map((x) => -x) : [...cand.n]]);
      p.regiao = reg;
      est += this.estimar(reg);
      if (p.cel.length < Math.max(8, total * 0.003)) miudos++;
    }
    this.devolver(r);
    // emenda pequena; corte inclinado (fora de X, Y, Z) é um pouco pior de colar e imprimir
    const custo = cand.area / this.areaRef + miudos * 0.5 + (cand.eixo ? 0 : INCLINADO) + escondido;
    return { ...cand, pedacos, est, custo };
  }

  /**
   * Emendas escondidas (2.6b): quanto da linha do corte (a pele da região na fatia do
   * plano) passa por detalhe (pintura, outra cor) ou pela frente da peça.
   */
  custoAparente(r, cand) {
    const P = this.G.pele, n = cand.n, off = cand.off, meia = this.G.h * 0.87;
    let pele = 0, det = 0, frente = 0;
    for (let q = 0; q < P.cel.length; q++) {
      if (this.dono[P.cel[q]] !== r.id) continue;
      const d = P.x[q] * n[0] + P.y[q] * n[1] + P.z[q] * n[2] - off;
      if (d > meia || d < -meia) continue;
      pele++;
      if (P.marca[q] & 2) det++;
      if (P.marca[q] & 4) frente++;
    }
    return pele ? (PESO_DETALHE * det + PESO_FRENTE * frente) / pele : 0;
  }

  /**
   * Melhor divisão da região: { partes, custo, no } onde no = { folha: regiao, jeito }
   * ou { regiao, plano: { n, off }, filhos: [no] }.
   */
  resolver(r, nivel = 0) {
    this.chamadas++;
    const jeito = this.caber(r);
    if (jeito) return { partes: 1, custo: jeito.deitada ? 0 : EM_PE, no: { folha: r, jeito } };
    const folha = { partes: this.estimar(r), custo: 50, falhou: true, no: { folha: r, jeito: null } };
    if (nivel > 10 || r.cel.length < 8) return folha;
    if (this.aoProgresso && nivel <= 1) this.aoProgresso(Math.min(0.95, this.tempo() / TEMPO_MAX));
    const medidos = [];
    for (const cand of this.candidatos(r, nivel)) {
      const m = this.medir(r, cand);
      if (m) medidos.push(m);
    }
    if (!medidos.length) return folha;
    const nota = (m) => m.est * this.peso + m.custo;
    medidos.sort((a, b) => nota(a) - nota(b));
    const apertado = this.tempo() > TEMPO_MAX;
    const K = apertado ? 1 : nivel === 0 ? 4 : nivel === 1 ? 3 : nivel === 2 ? 2 : 1;
    let melhor = null;
    for (const m of medidos.slice(0, K)) {
      // pela estimativa, este não chega perto do melhor já achado: nem tenta
      if (melhor && nota(m) > melhor.valor + this.peso * 0.5) continue;
      // grava os pedaços e resolve cada um
      for (const p of m.pedacos) for (let i = 0; i < p.cel.length; i++) this.dono[p.cel[i]] = p.regiao.id;
      const filhos = [];
      let partes = 0, custo = m.custo;
      for (const p of m.pedacos) {
        const s = this.resolver(p.regiao, nivel + 1);
        filhos.push(s.no);
        partes += s.partes;
        custo += s.custo;
        if (partes > MAX_PARTES) break;
      }
      this.devolver(r);
      const valor = partes * this.peso + custo;
      if (!melhor || valor < melhor.valor - 1e-9) {
        melhor = { valor, partes, custo, no: { regiao: r, plano: { n: m.n, off: m.off }, area: m.area, filhos } };
      }
    }
    return melhor;
  }
}

// ---------------------------------------------------------------------------
// o plano final

/** Um ponto de dentro da região perto do plano (para a receita escolher o pedaço certo). */
function pontoDentro(G, r, plano) {
  const c = new Float64Array(3);
  let melhor = null, dMelhor = Infinity, sup = null, dSup = Infinity;
  for (let i = 0; i < r.cel.length; i++) {
    const q = r.cel[i];
    centro(G, q, c);
    const d = Math.abs(c[0] * plano.n[0] + c[1] * plano.n[1] + c[2] * plano.n[2] - plano.off);
    if (d < G.h * 0.75) continue; // longe do plano o bastante para ficar de um lado só
    if (G.grade[q] === 2) { if (d < dMelhor) { dMelhor = d; melhor = [c[0], c[1], c[2]]; } } else if (d < dSup) { dSup = d; sup = [c[0], c[1], c[2]]; }
  }
  return melhor || sup;
}

/** A célula de dentro da região mais perto do ponto c (de superfície, se não houver de dentro). */
function pontoPerto(G, r, c) {
  const q = new Float64Array(3);
  let melhor = null, dm = Infinity, sup = null, ds = Infinity;
  for (let i = 0; i < r.cel.length; i++) {
    centro(G, r.cel[i], q);
    const d = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2;
    if (G.grade[r.cel[i]] === 2) { if (d < dm) { dm = d; melhor = [q[0], q[1], q[2]]; } } else if (d < ds) { ds = d; sup = [q[0], q[1], q[2]]; }
  }
  return melhor || sup;
}

/** Caixa e centro das células da região. */
function medidasDaRegiao(G, r) {
  const c = new Float64Array(3);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], s = [0, 0, 0];
  for (let i = 0; i < r.cel.length; i++) {
    centro(G, r.cel[i], c);
    for (let e = 0; e < 3; e++) { if (c[e] < lo[e]) lo[e] = c[e]; if (c[e] > hi[e]) hi[e] = c[e]; s[e] += c[e]; }
  }
  const n = Math.max(1, r.cel.length);
  const h2 = G.h / 2;
  return { min: lo.map((x) => x - h2), max: hi.map((x) => x + h2), centro: s.map((x) => x / n) };
}

/** Ordem de montagem ({ min, max } de cada um): de baixo para cima (de 20 em 20 mm), depois da esquerda para a direita, de frente para trás. */
export function ordemDeMontagem(itens) {
  const meio = (x, e) => (x.min[e] + x.max[e]) / 2;
  return [...itens].sort((a, b) => Math.round(a.min[2] / 20) - Math.round(b.min[2] / 20) || meio(a, 0) - meio(b, 0) || meio(a, 1) - meio(b, 1));
}

/**
 * Divisão de um objeto para caber na mesa.
 * opcoes: { prioridade: 'partes' | 'emendas', deitadas (só aceita partes deitadas: placa
 *           fina em pé não vale), lado (mm, padrão a mesa da A1 menos a margem),
 *           aoProgresso, celulas }
 * Devolve {
 *   objeto, cabe (já cabia inteiro), jeito (se cabia: como pôr na mesa),
 *   planos: [{ origem, normal, ponto, area }] (na ordem de cortar),
 *   partes: [{ numero, min, max, centro, medidas: [a, b, altura], diagonal, deitada, cabe,
 *             ponto (de dentro da parte), baixo (o lado que vai para a mesa) }],
 *   celula (mm), mapa: { o, h, nx, ny, nz, cel: Int32Array, numero: Uint16Array } (para colorir a prévia),
 *   avisos: [texto]
 * }
 */
export function planejarDivisao(malha, objeto, opcoes = {}) {
  const lado = opcoes.lado || ladoUtil();
  const avisos = [];
  // cabe inteira? (conta com os pontos de verdade, sem a grade)
  const faixas = faixasDoObjeto(malha, objeto);
  const p = malha.posicoes, idx = malha.indices;
  const marca = new Uint8Array(p.length / 3);
  const lista = [];
  for (const f of faixas) for (let k = f.t0 * 3; k < f.t1 * 3; k++) { const v = idx[k]; if (!marca[v]) { marca[v] = 1; lista.push(v); } }
  if (!lista.length) throw new Error('Essa peça está vazia.');
  const pts = new Float64Array(lista.length * 3);
  lista.forEach((v, i) => { pts[i * 3] = p[v * 3]; pts[i * 3 + 1] = p[v * 3 + 1]; pts[i * 3 + 2] = p[v * 3 + 2]; });
  const j0 = jeitoDeCaber(pts, lado);
  const inteira = j0 && (!opcoes.deitadas || j0.deitada) ? j0 : null;
  if (inteira) return { objeto, cabe: true, jeito: inteira, planos: [], partes: [], avisos };

  const G = gradeDoObjeto(malha, objeto, { celulas: opcoes.celulas || CELULAS, esconder: !!opcoes.esconder });
  const B = new Busca(G, { lado, prioridade: opcoes.prioridade || 'partes', deitadas: opcoes.deitadas, aoProgresso: opcoes.aoProgresso });
  const raiz = B.regiao(G.cel, []);
  const r = B.resolver(raiz);
  // percorre a árvore: planos na ordem (o pai antes dos filhos) e as folhas
  const planos = [], folhas = [];
  const andar = (no) => {
    if (no.folha) { folhas.push(no); return; }
    const pl = no.plano;
    const ponto = pontoDentro(G, no.regiao, pl);
    // origem: o ponto do plano mais perto do centro da região
    const m = medidasDaRegiao(G, no.regiao);
    const dc = m.centro[0] * pl.n[0] + m.centro[1] * pl.n[1] + m.centro[2] * pl.n[2] - pl.off;
    planos.push({
      origem: m.centro.map((x, e) => x - pl.n[e] * dc),
      normal: [...pl.n],
      ponto,
      area: no.area,
      caixa: { min: m.min, max: m.max },
    });
    for (const f of no.filhos) andar(f);
  };
  // as regiões das folhas guardam as próprias células (o dono já mudou durante a busca)
  andar(r.no);
  const itens = folhas.map((f) => ({ f, ...medidasDaRegiao(G, f.folha) }));
  const ordem = ordemDeMontagem(itens);
  const numero = new Uint16Array(G.cel.length);
  const posCel = new Map();
  for (let i = 0; i < G.cel.length; i++) posCel.set(G.cel[i], i);
  const partes = ordem.map((it, k) => {
    const j = it.f.jeito;
    const ponto = pontoPerto(G, it.f.folha, it.centro);
    for (let i = 0; i < it.f.folha.cel.length; i++) numero[posCel.get(it.f.folha.cel[i])] = k + 1;
    return {
      numero: k + 1,
      min: it.min, max: it.max, centro: it.centro,
      medidas: j ? j.medidas.map((x) => Math.round(x)) : null,
      diagonal: !!(j && j.diagonal),
      deitada: !!(j && j.deitada),
      cabe: !!j,
      // para o corte achar o mesmo jeito de deitar: um ponto de dentro da parte e o lado de baixo
      ponto,
      baixo: j ? j.baixo.map((x) => Math.round(x * 1e6) / 1e6) : null,
    };
  });
  const naoCabem = partes.filter((x) => !x.cabe).length;
  if (naoCabem) avisos.push(`${naoCabem === 1 ? 'Uma parte ainda não cabe' : `${naoCabem} partes ainda não cabem`} na mesa: corte de novo essa parte depois.`);
  if (partes.length > MAX_PARTES) avisos.push(`A peça é grande demais para dividir de uma vez (${partes.length} partes).`);
  if (B.tempo() > TEMPO_MAX) avisos.push('A peça é complicada: a busca foi encurtada para não demorar. Pode haver uma divisão com menos partes.');
  return {
    objeto,
    cabe: false,
    planos,
    partes,
    celula: G.h,
    mapa: { o: G.o, h: G.h, nx: G.nx, ny: G.ny, nz: G.nz, cel: G.cel, numero },
    avisos,
  };
}

/**
 * O mesmo plano com os pontos "naive" (o "caber na A1" antigo, cortes iguais nos eixos):
 * quantas partes ele daria. Serve para conferir que a divisão nova nunca é pior.
 */
export function partesNaGrade(caixa, lado = ladoUtil()) {
  return caixa.tamanho.reduce((n, t) => n * Math.max(1, Math.ceil(t / lado - 1e-9)), 1);
}

/**
 * Rotação (3×3, linhas: v' = R v) que põe a peça do jeito achado por jeitoDeCaber: o lado
 * "baixo" vira −Z e o giro na mesa deixa a caixa alinhada com X e Y.
 */
export function rotacaoDoJeito(jeito) {
  const { u, v, w } = baseDoPlano(jeito.baixo);
  const c = Math.cos(jeito.angulo || 0), s = Math.sin(jeito.angulo || 0);
  const e1 = [0, 1, 2].map((k) => c * u[k] + s * v[k]);
  const e2 = [0, 1, 2].map((k) => -s * u[k] + c * v[k]);
  // linhas [e1, −e2, −w]: determinante +1 (u × v = w), sem espelhar
  return [e1, e2.map((x) => -x), w.map((x) => -x)];
}

/**
 * Triângulos da malha (da tela) separados pela parte da divisão em que caem (pelo
 * centro do triângulo, na grade do plano). faixas: [{ t0, t1 }] dos triângulos da peça.
 * Devolve Map numero → Float32Array (9 números por triângulo), para colorir a prévia.
 */
export function triangulosPorParte(mapa, posicoes, indices, faixas) {
  const { o, h, nx, ny, nz } = mapa;
  const dono = new Map();
  for (let i = 0; i < mapa.cel.length; i++) if (mapa.numero[i]) dono.set(mapa.cel[i], mapa.numero[i]);
  const numeroEm = (x, y, z) => {
    const i = Math.floor((x - o[0]) / h), j = Math.floor((y - o[1]) / h), k = Math.floor((z - o[2]) / h);
    // a célula do ponto ou, se ela ficou de fora (superfície no limite), a vizinha mais perto
    let melhor = 0, dm = Infinity;
    for (let dk = -1; dk <= 1; dk++) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj, c = k + dk;
      if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue;
      const n = dono.get(a + nx * (b + ny * c));
      if (!n) continue;
      const d = di * di + dj * dj + dk * dk;
      if (d < dm) { dm = d; melhor = n; if (!d) return n; }
    }
    return melhor;
  };
  const listas = new Map();
  const p = posicoes;
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
      const n = numeroEm((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3);
      if (!n) continue;
      if (!listas.has(n)) listas.set(n, []);
      listas.get(n).push(p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[c], p[c + 1], p[c + 2]);
    }
  }
  const r = new Map();
  for (const [n, l] of listas) r.set(n, Float32Array.from(l));
  return r;
}

/** Cores das partes na prévia (bem diferentes entre si; repetem depois da 12ª). */
export const CORES_PARTES = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#bfef45', '#469990', '#9a6324', '#800000', '#000075'];
export const corDaParte = (n) => CORES_PARTES[(n - 1) % CORES_PARTES.length];
