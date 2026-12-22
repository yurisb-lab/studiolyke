// Encaixe no formato da peça (etapa 2.10b): a conta de UM encontro, numa grade de pontos
// alinhada com a direção de montar (z da grade = para onde a peça sai). Saem dois
// cortadores fechados: "raiz" (o que sai da peça que entra, para ela afinar para dentro)
// e "buraco" (o que sai da peça que recebe).
//
//   1. distância com sinal até as duas peças, só perto da pele (faixa estreita): o sinal
//      vem das retas verticais (entra e sai), a distância do triângulo mais perto, que passa
//      de ponto em ponto;
//   2. raiz: dentro da outra peça, quanto mais fundo, mais fina (AFINA por mm, até AFINA_MAX);
//      opcional: não passa de "profundidade" mm; onde a peça de fora ficaria com menos de
//      1,2 mm de parede, a raiz recua até a parede caber, e a pontinha dela que vaza para o
//      lado de fora sai (2.10c);
//   3. buraco: a raiz com a folga em volta, arrastada para a saída (a peça entra reto, sem
//      nada no caminho), com chanfro onde ela encontra o ar e lugar da cola no fundo;
//   4. a superfície de cada cortador: tetraedros em marcha (fechada, sem furos).
// A grade cobre só a região do encontro (modo leve). Não mexe em malha nenhuma: quem corta
// é js/oficina/ops/encaixar-pecas.js.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { ArrayCrescente } from '../../base/malha.js';
import { distanciaPontoTriangulo } from './selecao.js';
import { FOLGA, PAREDE, COLA, CHANFRO } from '../padroes.js';

export const AFINA = 0.08; // mm por mm de profundidade (uns 4,5° de cada lado)
export const AFINA_MAX = 0.8; // mm por lado
const INICIO = 1; // mm: abaixo da boca a raiz ainda tem o tamanho cheio (a emenda fica justa)
const DEGRAU = 0.05; // mm: a raiz começa a afinar com este degrau (sem lascas)
const PONTOS_MAX = 4e6; // pontos da grade (modo leve: uns 80 MB no pico)
const QUINA = 0.4, QUINA_MIN = 0.1; // compensação da grade nas quinas vivas (medida em várias formas)
const PASSO_MIN = 0.2; // mm
const RECUO = INICIO + 0.6; // mm: a raiz só recua da parede fina a partir desta distância da emenda à vista (ela fica justa)
export const BEIRADA = RECUO + 0.4; // mm: até aqui da emenda, parede fina é a beirada da peça de fora (não dá para recuar)
const SOBRA_PAREDE = 0.1; // mm a mais de parede, pelo arredondado da grade
const RAIZ_MINIMA = 0.35; // recuando, tem de sobrar pelo menos esta parte da raiz…
const MIOLO = 1; // …com 2 mm de grossura (1 mm do meio até a pele), senão vira uma lâmina
const PONTA = 2; // mm: a pontinha que vaza passa menos que isto para o lado de fora…
const PONTA_PARTE = 0.1; // …e é menor que esta parte da raiz
const SOBE = 2; // mm: até onde, acima da boca, o caminho da peça é aberto

/** Eixos da grade para a direção de saída d (unitária): [e1, e2, d], base direita. */
export function eixosDe(d) {
  const a = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  let e1 = [a[1] * d[2] - a[2] * d[1], a[2] * d[0] - a[0] * d[2], a[0] * d[1] - a[1] * d[0]];
  const l = Math.hypot(e1[0], e1[1], e1[2]);
  e1 = e1.map((x) => x / l);
  const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
  return [e1, e2, d];
}

/** Passo da grade (mm) para uma caixa com estes lados. */
export const passoDaGrade = (lados) => Math.max(PASSO_MIN, Math.cbrt((lados[0] * lados[1] * lados[2]) / PONTOS_MAX));

/**
 * Distância com sinal (dentro < 0) da peça em cada ponto da grade, exata até "faixa" mm da
 * pele e ±faixa daí em diante. peca: { V, T } já nos eixos da grade.
 */
function distancias(peca, G, faixa) {
  const { V, T } = peca, { o, h, nx, ny, nz } = G;
  const nCol = nx * ny, N = nCol * nz, passo = [1, nx, nCol];
  const D = new Float32Array(N).fill(faixa * faixa);
  const quem = new Int32Array(N).fill(-1);
  const p = [0, 0, 0];
  const d2 = (t, i, j, k) => {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
    p[0] = o[0] + i * h; p[1] = o[1] + j * h; p[2] = o[2] + k * h;
    return distanciaPontoTriangulo(p, V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2]);
  };
  const nT = T.length / 3;
  const conta = new Uint32Array(nCol + 1);
  // onde cada reta vertical entra e sai da peça
  const colunas = (f) => {
    for (let t = 0; t < nT; t++) {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
      const ax = V[a], ay = V[a + 1], bx = V[b], by = V[b + 1], cx = V[c], cy = V[c + 1];
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - o[0]) / h)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - o[0]) / h));
      const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - o[1]) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - o[1]) / h));
      if (i0 > i1 || j0 > j1) continue;
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (det === 0) continue;
      for (let j = j0; j <= j1; j++) {
        const y = o[1] + j * h;
        for (let i = i0; i <= i1; i++) {
          const x = o[0] + i * h;
          const l1 = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / det, l2 = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / det;
          if (l1 < 0 || l2 < 0 || l1 + l2 > 1) continue;
          f(i + j * nx, (1 - l1 - l2) * V[a + 2] + l1 * V[b + 2] + l2 * V[c + 2], det > 0 ? -1 : 1);
        }
      }
    }
  };
  colunas((c) => { conta[c + 1]++; });
  for (let c = 0; c < nCol; c++) conta[c + 1] += conta[c];
  const zs = new Float64Array(conta[nCol]), sinais = new Int8Array(conta[nCol]), cursor = conta.slice(0, nCol);
  colunas((c, z, s) => { const q = cursor[c]++; zs[q] = z; sinais[q] = s; });
  for (let c = 0; c < nCol; c++) {
    for (let q = conta[c] + 1; q < conta[c + 1]; q++) {
      const z = zs[q], s = sinais[q];
      let r = q - 1;
      while (r >= conta[c] && zs[r] > z) { zs[r + 1] = zs[r]; sinais[r + 1] = sinais[r]; r--; }
      zs[r + 1] = z; sinais[r + 1] = s;
    }
  }
  // pontos colados na pele: todos os triângulos em volta
  let fila = new ArrayCrescente(Uint32Array, 65536);
  const n = [nx, ny, nz];
  for (let t = 0; t < nT; t++) {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
    const lo = [0, 0, 0], hi = [0, 0, 0];
    let fora = false;
    for (let e = 0; e < 3; e++) {
      lo[e] = Math.max(0, Math.ceil((Math.min(V[a + e], V[b + e], V[c + e]) - o[e]) / h - 1));
      hi[e] = Math.min(n[e] - 1, Math.floor((Math.max(V[a + e], V[b + e], V[c + e]) - o[e]) / h + 1));
      if (lo[e] > hi[e]) fora = true;
    }
    if (fora) continue;
    for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) {
      const d = d2(t, i, j, k);
      if (d > 3 * h * h) continue;
      const q = i + nx * j + nCol * k;
      if (d < D[q]) { if (quem[q] < 0) fila.push1(q); D[q] = d; quem[q] = t; }
    }
  }
  // e de vizinho em vizinho até a faixa
  while (fila.tamanho) {
    const prox = new ArrayCrescente(Uint32Array, 65536);
    for (let f = 0; f < fila.tamanho; f++) {
      const q = fila.dados[f], t = quem[q];
      const k = Math.floor(q / nCol), j = Math.floor((q - k * nCol) / nx), i = q - k * nCol - j * nx;
      for (let e = 0; e < 3; e++) for (let s = -1; s <= 1; s += 2) {
        const x = (e === 0 ? i : e === 1 ? j : k) + s;
        if (x < 0 || x >= n[e]) continue;
        const v = q + s * passo[e];
        if (quem[v] === t) continue;
        // (arredondada como a guardada em D: senão dois triângulos empatados se trocam para sempre)
        const d = Math.fround(d2(t, e === 0 ? x : i, e === 1 ? x : j, e === 2 ? x : k));
        if (d < D[v] - 1e-7) { D[v] = d; quem[v] = t; prox.push1(v); }
      }
    }
    fila = prox;
  }
  // sinal
  for (let c = 0; c < nCol; c++) {
    let q = conta[c], g = 0;
    for (let k = 0; k < nz; k++) {
      const z = o[2] + k * h;
      while (q < conta[c + 1] && zs[q] <= z) g += sinais[q++];
      const v = c + nCol * k, d = Math.sqrt(D[v]);
      D[v] = g > 0 ? -d : d;
    }
  }
  return D;
}

/**
 * A conta de um encontro. Primeiro raiz() (o que sai da peça que entra); depois de cortar,
 * buraco(entraCortada): o buraco é medido na peça já cortada, então a folga é a de verdade.
 * entra, recebe: { V, T } nos eixos da grade (z = saída), com todos os triângulos da coluna
 * da caixa (os de cima e os de baixo contam para o sinal). caixa: { min, max } da região do
 * encontro. boca, fundo: alturas (z) do encontro.
 */
export class EncaixeNoFormato {
  constructor(recebe, caixa, { boca, fundo, folga = FOLGA, chanfro = CHANFRO, cola = COLA } = {}) {
    Object.assign(this, { boca, fundo, folga, chanfro, cola });
    const lados = [0, 1, 2].map((e) => caixa.max[e] - caixa.min[e]);
    const h = passoDaGrade(lados);
    // (deslocamento irracional pequeno: a reta não passa exatamente por uma aresta)
    const o = [caixa.min[0] + h * 0.0137, caixa.min[1] + h * 0.0211, caixa.min[2] + h * 0.0173];
    this.G = { o, h, nx: Math.ceil(lados[0] / h) + 1, ny: Math.ceil(lados[1] / h) + 1, nz: Math.ceil(lados[2] / h) + 1 };
    this.r = distancias(recebe, this.G, PONTA + 0.2);
  }

  /** Cortador da peça que entra: { V, T } nos eixos da grade, ou null (não se enterra: nada a afinar). */
  raiz(entra, profundidade = null) {
    this.recuo = null; // 'sim' (afinou por causa da parede) ou 'nao-deu' (sobraria raiz de menos)
    const { r, G } = this, { h, nx, ny, nz } = G, nCol = nx * ny, N = nCol * nz;
    // quanto há de peça de fora acima de cada ponto (até a boca)
    const prof = new Float32Array(N);
    let fundas = false;
    for (let c = 0; c < nCol; c++) {
      for (let k = nz - 2; k >= 0; k--) {
        const v = c + nCol * k, u = v + nCol;
        if (r[v] >= 0) continue;
        prof[v] = r[u] < 0 ? prof[u] + h : (h * r[v]) / (r[v] - r[u]);
        if (prof[v] > INICIO) fundas = true;
      }
    }
    if (!fundas) return null;
    const faixa = AFINA_MAX + 0.6;
    const d = distancias(entra, G, Math.max(faixa, this.folga + this.chanfro + 0.6)), g = prof;
    const recuar = this.paredeFina(d);
    let tem = false;
    for (let v = 0; v < N; v++) {
      const s = d[v], pr = prof[v];
      let novo = pr > INICIO ? s + Math.min(AFINA_MAX, AFINA * (pr - INICIO)) : s;
      if (profundidade && pr > profundidade - faixa) novo = Math.max(novo, pr - profundidade);
      g[v] = Math.max(-novo, INICIO + DEGRAU / AFINA - pr, s - 0.5);
      if (recuar) g[v] = Math.min(g[v], Math.max(-recuar[v], s - 0.5));
      if (g[v] < 0 && s < 0) tem = true;
    }
    if (tem) return superficie(g, G);
    this.pronta = d; // nada a cortar: a mesma conta serve para o buraco
    return null;
  }

  /**
   * Quanto cada ponto da raiz passa do limite da parede (mm; > 0 = tem de sair), ou null
   * (parede boa em todo lugar, ou recuando sobraria raiz de menos). O que recua num ponto
   * recua também abaixo dele: a peça entra reto, e o buraco sobe até a boca. Perto da emenda
   * à vista nada sai.
   */
  paredeFina(d) {
    const { r, G, boca, folga } = this, { o, h, nx, ny, nz } = G, nCol = nx * ny, N = nCol * nz;
    const vaza = pontasQueVazam(r, d, G, boca - RECUO);
    const solta = (v) => d[v] >= 0 || (vaza && vaza[v]);
    const limite = PAREDE + folga + SOBRA_PAREDE + h / 2, kTeto = Math.min(nz - 1, Math.floor((boca + SOBE - o[2]) / h));
    const ar = distanciaAte((v) => r[v] >= 0 && solta(v), G, Math.ceil(limite / h) + 1);
    const vista = distanciaAte((v) => r[v] >= 0 && !solta(v), G, Math.ceil((RECUO + limite) / h) + 1);
    const falta = new Float32Array(N).fill(-limite);
    let antes = 0, depois = 0;
    const miolo = new Float32Array(nz), sobra = new Float32Array(nz); // em cada altura: do meio da raiz até a pele
    for (let c = 0; c < nCol; c++) {
      let pior = -limite;
      for (let k = kTeto; k >= 0; k--) {
        const v = c + nCol * k, livre = h * Math.sqrt(vista[v]) - RECUO; // > 0: longe da emenda à vista
        if (vaza && vaza[v]) { falta[v] = Math.min(limite, livre); continue; }
        if (r[v] >= 0) { if (livre > 0 && d[v] >= 0) pior = limite; continue; } // o buraco sairia pelo ar
        if (livre > 0) pior = Math.max(pior, limite - h * Math.sqrt(ar[v]));
        if (d[v] >= 0) continue; // fora da raiz, mas no caminho dela: o buraco passa por aqui
        falta[v] = Math.min(pior, livre);
        antes++;
        if (falta[v] <= 0) depois++;
        if (livre > 0) { miolo[k] = Math.max(miolo[k], -d[v]); sobra[k] = Math.max(sobra[k], Math.min(-d[v], -falta[v])); }
      }
    }
    if (antes === depois && !vaza) return null;
    let alturas = 0, fracas = 0;
    for (let k = 0; k < nz; k++) if (miolo[k] > 0) { alturas++; if (sobra[k] < Math.min(MIOLO, 0.6 * miolo[k])) fracas++; }
    this.recuo = depois >= RAIZ_MINIMA * antes && fracas * 2 <= alturas ? 'sim' : 'nao-deu';
    return this.recuo === 'sim' ? alemDaPele(falta, d, G) : null;
  }

  /** Cortador da peça que recebe: { V, T } nos eixos da grade, ou null. */
  buraco(entra) {
    const { r, G, boca, fundo, folga, chanfro, cola } = this, { o, h, nx, ny, nz } = G, nCol = nx * ny, N = nCol * nz;
    const zDe = (k) => o[2] + k * h;
    const g = this.pronta || distancias(entra, G, folga + chanfro + 0.6);
    this.pronta = null;
    arredondarQuinas(g, G, folga);

    // lugar da cola: embaixo da parte mais funda, longe da beirada e com parede atrás
    const pocos = lugarDaCola(g, r, G, { fundo, altura: boca - fundo, folga, cola });
    // onde há ar em volta (para o chanfro); as frestas entre peças encostadas não contam
    const ar = chanfro > 0 ? new Float32Array(N) : null;
    if (ar) for (let v = 0; v < N; v++) ar[v] = Math.min(r[v], g[v]);

    // buraco: folga em volta e o caminho de saída aberto até um pouco acima da boca
    const teto = boca + SOBE;
    for (let c = 0; c < nCol; c++) {
      let menor = Infinity;
      for (let k = 0; k < nz; k++) {
        const v = c + nCol * k;
        const x = g[v] - folga;
        if (zDe(k) > teto) { g[v] = x; continue; }
        if (x < menor) menor = x;
        g[v] = menor;
      }
    }
    if (ar) chanfrar(g, r, ar, G, chanfro);
    if (pocos) {
      for (let c = 0; c < nCol; c++) {
        if (!(pocos.dentro[c] > -2 * h)) continue;
        for (let k = 0; k < nz; k++) {
          const z = zDe(k), b = pocos.base[c];
          if (z > b + 0.5 || z < b - folga - cola - 2 * h) continue;
          const v = c + nCol * k;
          g[v] = Math.min(g[v], Math.max(b - folga - cola - z, z - b - 0.4, -pocos.dentro[c]));
        }
      }
    }
    for (let v = 0; v < N; v++) { const f = r[v] - 0.5; if (f > g[v]) g[v] = f; }
    return superficie(g, G);
  }
}

/**
 * A pontinha da peça que entra que fura a pele da outra lá embaixo e aparece do lado de fora,
 * separada do resto que se vê: para sair, ela levaria a parede junto. É pequena, passa pouco
 * para fora e fica abaixo de "teto"; o que atravessa de verdade (espada na mão) não conta.
 * Devolve uma marca por ponto, ou null.
 */
function pontasQueVazam(r, d, { o, h, nx, ny, nz }, teto) {
  const nCol = nx * ny, N = nCol * nz, passos = [1, -1, nx, -nx, nCol, -nCol];
  const marca = new Uint8Array(N), fila = new ArrayCrescente(Uint32Array, 65536);
  let raiz = 0, vazam = false;
  for (let v = 0; v < N; v++) if (d[v] < 0 && r[v] < 0) raiz++;
  for (let v0 = 0; v0 < N; v0++) {
    if (marca[v0] || !(d[v0] < 0 && r[v0] >= 0)) continue;
    fila.tamanho = 0;
    fila.push1(v0);
    marca[v0] = 1;
    let longe = 0, alto = 0, beira = false;
    for (let q = 0; q < fila.tamanho; q++) {
      const v = fila.dados[q], k = Math.floor(v / nCol), j = Math.floor((v - k * nCol) / nx), i = v - k * nCol - j * nx;
      if (r[v] > longe) longe = r[v];
      if (k > alto) alto = k;
      if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) { beira = true; continue; }
      for (const p of passos) if (!marca[v + p] && d[v + p] < 0 && r[v + p] >= 0) { marca[v + p] = 1; fila.push1(v + p); }
    }
    if (beira || longe > PONTA || fila.tamanho > PONTA_PARTE * raiz || o[2] + alto * h > teto) continue;
    for (let q = 0; q < fila.tamanho; q++) marca[fila.dados[q]] = 2;
    vazam = true;
  }
  if (!vazam) return null;
  for (let v = 0; v < N; v++) marca[v] = marca[v] === 2 ? 1 : 0;
  return marca;
}

/**
 * Leva o recuo dois passos para fora da pele da peça que entra. Sem isso o corte pararia no
 * meio do último passo e deixaria uma casquinha solta (que ainda abriria buraco na parede).
 */
function alemDaPele(falta, d, { nx, ny, nz }) {
  const nCol = nx * ny, N = nCol * nz, passos = [1, -1, nx, -nx, nCol, -nCol];
  const dentro = (v) => d[v] < 0;
  const feito = new Uint8Array(N);
  for (let vez = 0; vez < 2; vez++) {
    const novos = [];
    for (let v = nCol; v < N - nCol; v++) {
      if (dentro(v) || feito[v]) continue;
      let maior = -Infinity;
      for (const q of passos) if (dentro(v + q) || feito[v + q]) maior = Math.max(maior, falta[v + q]);
      if (maior > -Infinity) novos.push(v, maior);
    }
    for (let i = 0; i < novos.length; i += 2) { falta[novos[i]] = novos[i + 1]; feito[novos[i]] = 1; }
  }
  return falta;
}

/** Quadrado da distância (em passos da grade, exata até "m") de cada ponto até os pontos em que "sim(v)". */
function distanciaAte(sim, { nx, ny, nz }, m) {
  const nCol = nx * ny, N = nCol * nz, longe = 3 * (m + 1) * (m + 1);
  let A = new Uint16Array(N), B = new Uint16Array(N);
  for (let v = 0; v < N; v++) A[v] = sim(v) ? 0 : longe;
  for (const [passo, n, quantos, eixo] of [[1, nx, ny * nz, 0], [nx, ny, nx * nz, 1], [nCol, nz, nCol, 2]]) {
    for (let q = 0; q < quantos; q++) {
      const v0 = eixo === 0 ? q * nx : eixo === 1 ? (q % nx) + nCol * Math.floor(q / nx) : q;
      for (let i = 0; i < n; i++) {
        const v = v0 + i * passo;
        let x = A[v];
        for (let s = 1; s <= m && s * s < x; s++) {
          if (i >= s && A[v - s * passo] + s * s < x) x = A[v - s * passo] + s * s;
          if (i + s < n && A[v + s * passo] + s * s < x) x = A[v + s * passo] + s * s;
        }
        B[v] = x;
      }
    }
    [A, B] = [B, A];
  }
  return A;
}

/**
 * Entre dois pontos da grade a conta é uma reta, que corta caminho em volta de quina viva e
 * deixaria a folga menor ali. Diminui a distância onde ela se curva (em face lisa não muda nada).
 */
function arredondarQuinas(g, { h, nx, ny, nz }, folga) {
  const nCol = nx * ny, passos = [1, nx, nCol], muda = new ArrayCrescente(Uint32Array, 4096), quanto = new ArrayCrescente(Float32Array, 4096);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = i + nx * j + nCol * k, d = g[v];
    if (d < folga - 2 * h || d > folga + 2 * h) continue;
    let s = 0;
    for (const p of passos) s += Math.max(0, g[v - p] + g[v + p] - 2 * d);
    if (s > QUINA_MIN * h) { muda.push1(v); quanto.push1(Math.min(h / 3, s * QUINA)); }
  }
  for (let q = 0; q < muda.tamanho; q++) g[muda.dados[q]] -= quanto.dados[q];
}

/** Tira o chanfro da entrada: perto do ar, o buraco abre até "chanfro" mm a mais. */
function chanfrar(g, r, ar, G, chanfro) {
  const { h, nx, ny, nz } = G, nCol = nx * ny;
  const raio = chanfro + 0.6, m = Math.ceil(raio / h);
  const viz = [];
  for (let k = -m; k <= m; k++) for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) {
    const d = Math.hypot(i, j, k) * h;
    if (d <= raio) viz.push([d, i + nx * j + nCol * k]);
  }
  viz.sort((a, b) => a[0] - b[0]);
  const passos = Int32Array.from(viz, (x) => x[1]), dist = Float32Array.from(viz, (x) => x[0]);
  const muda = new ArrayCrescente(Uint32Array, 4096), quanto = new ArrayCrescente(Float32Array, 4096);
  for (let k = m; k < nz - m; k++) for (let j = m; j < ny - m; j++) for (let i = m; i < nx - m; i++) {
    const v = i + nx * j + nCol * k;
    if (g[v] <= -h || g[v] >= chanfro + h || r[v] > h) continue;
    let perto = chanfro;
    for (let q = 0; q < passos.length && dist[q] - 0.6 < perto; q++) {
      const a = ar[v + passos[q]];
      if (a >= 0.2 && dist[q] - a < perto) perto = dist[q] - a;
    }
    if (perto < chanfro) { muda.push1(v); quanto.push1(chanfro - Math.max(0, perto)); }
  }
  for (let q = 0; q < muda.tamanho; q++) g[muda.dados[q]] -= quanto.dados[q];
}

/** { base (z do fundo da raiz por coluna), dentro (mm até a beirada do lugar; < 0 fora), area } ou null. */
function lugarDaCola(g, r, G, { fundo, altura, folga, cola }) {
  if (!(cola > 0) || altura < 1.5) return null;
  const { o, h, nx, ny, nz } = G, nCol = nx * ny;
  const base = new Float32Array(nCol).fill(Infinity), dentro = new Float32Array(nCol);
  const precisa = Math.ceil((folga + cola + PAREDE) / h);
  const teto = fundo + Math.max(0.6, 0.35 * altura);
  for (let c = 0; c < nCol; c++) {
    for (let k = 1; k < nz; k++) {
      const v = c + nCol * k;
      if (!(g[v] < 0)) continue;
      const z = o[2] + (k - g[v] / (g[v] - g[v - nCol])) * h;
      if (z > teto || g[v - nCol] < 0) break;
      base[c] = z;
      // há peça de fora embaixo, com a parede mínima?
      let ok = k - 1 - precisa >= 0;
      for (let q = 1; ok && q <= precisa; q++) if (!(r[v - nCol * (q + 1)] < 0)) ok = false;
      if (ok) dentro[c] = Infinity;
      break;
    }
  }
  // distância (mm) até a beirada do lugar, em duas passadas
  const DG = Math.SQRT2 * h;
  const ler = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? 0 : dentro[i + nx * j]);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = i + nx * j;
    if (dentro[c]) dentro[c] = Math.min(dentro[c], ler(i - 1, j) + h, ler(i, j - 1) + h, ler(i - 1, j - 1) + DG, ler(i + 1, j - 1) + DG);
  }
  let area = 0;
  for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const c = i + nx * j;
    if (dentro[c]) dentro[c] = Math.min(dentro[c], ler(i + 1, j) + h, ler(i, j + 1) + h, ler(i + 1, j + 1) + DG, ler(i - 1, j + 1) + DG);
  }
  for (let c = 0; c < nCol; c++) { dentro[c] -= 1; if (dentro[c] > 0) area += h * h; } // 1 mm de apoio em volta
  return area >= 3 ? { base, dentro, area } : null;
}

// Freudenthal: 6 tetraedros por cubinho, todos com a diagonal 0 -> 7 (faces vizinhas iguais)
const TETRAS = [[0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7]];

/** Superfície fechada onde o campo F troca de sinal (dentro < 0), nos eixos da grade, ou null. */
function superficie(F, { o, h, nx, ny, nz }) {
  const nCol = nx * ny;
  // a casca da grade fica do lado de fora; nada exatamente no zero (triângulo sem área)
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = i + nx * j + nCol * k;
    if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) F[v] = Math.max(F[v], h / 2);
    else if (Math.abs(F[v]) < h * 0.01) F[v] = F[v] < 0 ? -h * 0.01 : h * 0.01;
  }
  const V = new ArrayCrescente(Float32Array, 3 * 16384), T = new ArrayCrescente(Uint32Array, 3 * 32768);
  const passo = [0, 1, nx, nx + 1, nCol, nCol + 1, nCol + nx, nCol + nx + 1];
  let baixo = new Map(), cima = new Map();
  let i0 = 0, j0 = 0, k0 = 0, v0 = 0;
  const ponto = (a, b) => {
    const p = Math.min(a, b), q = Math.max(a, b);
    const mapa = p & 4 ? cima : baixo;
    const chave = (i0 + (p & 1) + nx * (j0 + ((p >> 1) & 1))) * 8 + (q - p);
    let id = mapa.get(chave);
    if (id !== undefined) return id;
    const fp = F[v0 + passo[p]], fq = F[v0 + passo[q]], t = fp / (fp - fq);
    id = V.tamanho / 3;
    V.push3(...[i0, j0, k0].map((x, e) => { const x0 = x + ((p >> e) & 1), x1 = x + ((q >> e) & 1); return o[e] + (x0 + (x1 - x0) * t) * h; }));
    mapa.set(chave, id);
    return id;
  };
  const tri = (a, b, c, dentro, fora) => {
    const S = V.dados, A = a * 3, B = b * 3, C = c * 3;
    const ux = S[B] - S[A], uy = S[B + 1] - S[A + 1], uz = S[B + 2] - S[A + 2], vx = S[C] - S[A], vy = S[C + 1] - S[A + 1], vz = S[C + 2] - S[A + 2];
    const s = (uy * vz - uz * vy) * ((fora & 1) - (dentro & 1)) + (uz * vx - ux * vz) * (((fora >> 1) & 1) - ((dentro >> 1) & 1)) + (ux * vy - uy * vx) * (((fora >> 2) & 1) - ((dentro >> 2) & 1));
    if (s >= 0) T.push3(a, b, c); else T.push3(a, c, b);
  };
  for (k0 = 0; k0 + 1 < nz; k0++) {
    for (j0 = 0; j0 + 1 < ny; j0++) for (i0 = 0; i0 + 1 < nx; i0++) {
      v0 = i0 + nx * j0 + nCol * k0;
      let n = 0;
      for (let q = 0; q < 8; q++) if (F[v0 + passo[q]] < 0) n++;
      if (n === 0 || n === 8) continue;
      for (const tet of TETRAS) {
        const D = tet.filter((q) => F[v0 + passo[q]] < 0), X = tet.filter((q) => !(F[v0 + passo[q]] < 0));
        if (!D.length || !X.length) continue;
        if (D.length === 2) {
          const a = ponto(D[0], X[0]), b = ponto(D[0], X[1]), c = ponto(D[1], X[1]), d = ponto(D[1], X[0]);
          tri(a, b, c, D[0], X[0]);
          tri(a, c, d, D[0], X[0]);
        } else {
          const [s, outros] = D.length === 1 ? [D[0], X] : [X[0], D];
          tri(ponto(s, outros[0]), ponto(s, outros[1]), ponto(s, outros[2]), D[0], X[0]);
        }
      }
    }
    baixo = cima;
    cima = new Map();
  }
  return T.tamanho ? { V: V.final(), T: T.final() } : null;
}
