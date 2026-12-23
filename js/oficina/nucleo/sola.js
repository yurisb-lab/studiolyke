// O desenho da sola (etapa 3.3c): o que o corte do "Pôr de pé" apagaria embaixo da peça.
//
// O corte tira uma fatia fina e deixa uma face lisa. Aqui a sola de antes é "fotografada"
// de baixo para cima numa grade no plano do corte: em cada quadradinho, a que distância do
// corte estava a superfície (fundura) e de que filamento ela era. Com isso:
//   - as cores: cada ponto da face lisa ganha o filamento que a sola tinha ali;
//   - o relevo: os sulcos (mais para dentro) ou o que salta (mais para fora) viram pintura
//     com o filamento escolhido.
// Sulco mais fundo que o corte não é apagado: ele continua sendo sulco e não é pintado.
//
// A mesma conta serve para a prévia (na tela) e para a operação (ops/por-de-pe.js).

import { pedacos, pintarDesenho } from '../../base/io/pintura-bambu.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { trocarCodigos, parteEspelhada } from '../../base/pintura.js';
import { baseDoPlano } from './membrana.js';

const CELULA = 0.15; // mm
const LADO_MAXIMO = 1600; // células por lado (peça grande: célula maior)
export const LADO_DA_TELA = 700; // na prévia, para o PC fraco não engasgar (só muda acima de 10 cm)
const RAIO = 4; // mm: sulco ou letra com traço de até 8 mm
const RELEVO_MIN = 0.15; // mm: degrau menor que isso não é desenho
const PLANO_MAX = 0.5; // depois do degrau a sola precisa voltar a ser plana (fração do degrau)
const PASSO_1 = 0.6, PASSO_2 = 1.2; // mm: onde o degrau é conferido
const BORDAS_MIN = 0.4; // fração da borda da mancha que precisa ser degrau de verdade
const MANCHA_MIN = 1; // mm²: desenho menor que isso não aparece na impressão
const PASSO_PINTURA = 0.2; // mm: menor pedaço da pintura na borda do desenho

const normais = (o) => o.partes.filter((p) => !p.subtipo || p.subtipo === 'normal_part');

/**
 * Lê a sola de um objeto. normal = para baixo (unitária); nivel = posição do corte nela;
 * tudo o que passa do nível seria cortado. Devolve null se não há o que cortar, ou
 * { w, h, x0, y0, cel, u, v, fundura (mm, 0 = nada ali), cor (filamento de cada quadradinho) }.
 */
export function lerSola(malha, objeto, { normal, nivel, lado = LADO_MAXIMO }) {
  const o = malha.objetos[objeto];
  if (!o) return null;
  const P = malha.posicoes, I = malha.indices;
  const { u, v } = baseDoPlano(normal);
  const dot = (k, e) => P[k * 3] * e[0] + P[k * 3 + 1] * e[1] + P[k * 3 + 2] * e[2];
  // triângulos que passam do corte e o retângulo deles
  const tris = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pt of normais(o)) {
    const fil = filamentoDaParte(pt, o);
    const [q1, q2] = parteEspelhada(o, pt) ? [2, 1] : [1, 2]; // a árvore da pintura usa a ordem do arquivo
    for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
      const ks = [I[t * 3], I[t * 3 + q1], I[t * 3 + q2]];
      const d = ks.map((k) => dot(k, normal) - nivel);
      if (Math.max(d[0], d[1], d[2]) <= 1e-4) continue;
      const c = ks.map((k, i) => [dot(k, u), dot(k, v), d[i]]);
      tris.push({ t, fil, c });
      for (const q of c) {
        if (q[2] <= 0) continue;
        x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]);
      }
    }
  }
  if (!tris.length) return null;
  // um triângulo que cruza o corte continua para fora do retângulo dos cantos de baixo
  const folga = Math.max(1, 0.05 * Math.max(x1 - x0, y1 - y0));
  x0 -= folga; y0 -= folga; x1 += folga; y1 += folga;
  const cel = Math.max(CELULA, Math.max(x1 - x0, y1 - y0) / lado);
  const w = Math.ceil((x1 - x0) / cel), h = Math.ceil((y1 - y0) / cel);
  const fundura = new Float32Array(w * h), cor = new Uint8Array(w * h);
  const riscar = (e, a, b, c) => {
    const den = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(den) < 1e-12) return;
    const i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0], c[0]) - x0) / cel - 0.5)), i1 = Math.min(w - 1, Math.floor((Math.max(a[0], b[0], c[0]) - x0) / cel - 0.5));
    const j0 = Math.max(0, Math.ceil((Math.min(a[1], b[1], c[1]) - y0) / cel - 0.5)), j1 = Math.min(h - 1, Math.floor((Math.max(a[1], b[1], c[1]) - y0) / cel - 0.5));
    for (let j = j0; j <= j1; j++) {
      const y = y0 + (j + 0.5) * cel;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * cel;
        const s = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / den;
        const r = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / den;
        if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue;
        const d = a[2] + s * (b[2] - a[2]) + r * (c[2] - a[2]), k = j * w + i;
        if (d > fundura[k]) { fundura[k] = d; cor[k] = e; }
      }
    }
  };
  const cp = malha.pinturaCor;
  for (const { t, fil, c } of tris) {
    if (cp && cp.inicio[t + 1] > cp.inicio[t]) {
      pedacos(cp.codigos, cp.inicio[t], cp.inicio[t + 1], c[0], c[1], c[2], (e, ax, ay, az, bx, by, bz, cx, cy, cz) => riscar(e || fil, [ax, ay, az], [bx, by, bz], [cx, cy, cz]));
    } else riscar(fil, c[0], c[1], c[2]);
  }
  return { w, h, x0, y0, cel, u, v, normal, nivel, fundura, cor };
}

/**
 * Máximo (sinal 1) ou mínimo (−1) numa janela quadrada. tudo = o lado de fora da sola conta
 * como fundura 0; senão a janela só olha os quadradinhos com sola (g > 0).
 */
function janela(g, w, h, raio, sinal, tudo) {
  const VAZIO = -Infinity, n = 2 * raio + 1;
  const passar = (ler, gravar, tam) => {
    // blocos de tamanho n (van Herk): o custo não depende do raio
    const m = tam + 2 * raio, a = new Float32Array(m).fill(VAZIO), e = new Float32Array(m), d = new Float32Array(m);
    for (let i = 0; i < tam; i++) a[i + raio] = ler(i);
    for (let i = 0; i < m; i++) e[i] = i % n ? Math.max(e[i - 1], a[i]) : a[i];
    for (let i = m - 1; i >= 0; i--) d[i] = i === m - 1 || (i + 1) % n === 0 ? a[i] : Math.max(d[i + 1], a[i]);
    for (let i = 0; i < tam; i++) gravar(i, Math.max(d[i], e[i + 2 * raio]));
  };
  const r = new Float32Array(w * h);
  for (let j = 0; j < h; j++) passar((i) => (tudo || g[j * w + i] > 0 ? sinal * g[j * w + i] : VAZIO), (i, x) => { r[j * w + i] = x; }, w);
  for (let i = 0; i < w; i++) passar((j) => r[j * w + i], (j, x) => { r[j * w + i] = x; }, h);
  for (let k = 0; k < r.length; k++) r[k] = tudo || g[k] > 0 ? sinal * r[k] : 0;
  return r;
}

/**
 * As manchas do relevo: parte 'fundo' (sulcos) ou 'alto' (o que salta). Sola arredondada não
 * conta: na borda da mancha precisa haver um degrau, com a sola plana logo depois dele.
 * Devolve { mascara (Uint8Array), area (mm²) }.
 */
export function relevoDaSola(sola, parte) {
  const { w, h, cel, fundura: g } = sola;
  const raio = Math.max(1, Math.round(RAIO / cel));
  const alto = parte === 'alto';
  // sulco: a beirada arredondada da sola desce para o lado de fora e não conta (tudo = true);
  // o que salta: um pé estreito e plano não é letra (só entre os quadradinhos com sola)
  const envelope = janela(janela(g, w, h, raio, alto ? -1 : 1, !alto), w, h, raio, alto ? 1 : -1, !alto);
  const mascara = new Uint8Array(w * h);
  for (let k = 0; k < g.length; k++) if (g[k] > 0 && (alto ? g[k] - envelope[k] : envelope[k] - g[k]) > RELEVO_MIN) mascara[k] = 1;
  const p0 = Math.max(1, Math.round(0.4 / cel)), p1 = Math.max(1, Math.round(PASSO_1 / cel)), p2 = Math.max(2, Math.round(PASSO_2 / cel));
  const fila = [];
  const visto = new Uint8Array(w * h);
  let area = 0;
  for (let s = 0; s < g.length; s++) {
    if (!mascara[s] || visto[s]) continue;
    fila.length = 0; fila.push(s); visto[s] = 1;
    let bordas = 0, degraus = 0, vazios = 0;
    for (let q = 0; q < fila.length; q++) {
      const k = fila[q], i = k % w, j = (k - i) / w;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const m = b * w + a;
        if (mascara[m]) { if (!visto[m]) { visto[m] = 1; fila.push(m); } continue; }
        bordas++;
        if (!(g[m] > 0)) { vazios++; continue; } // beira da sola ou de um furo que o corte não apaga
        const em = (x) => { const X = i + di * x, Y = j + dj * x; return X >= 0 && Y >= 0 && X < w && Y < h ? g[Y * w + X] : 0; };
        const dentro = em(-p0) || g[k], f1 = em(p1), f2 = em(p2);
        const degrau = alto ? dentro - f1 : f1 - dentro;
        if (f1 > 0 && f2 > 0 && degrau > RELEVO_MIN * 0.8 && Math.abs(f2 - f1) < degrau * PLANO_MAX) degraus++;
      }
    }
    const aq = fila.length * cel * cel;
    if (aq >= MANCHA_MIN && bordas && vazios / bordas < BORDAS_MIN && degraus / (bordas - vazios) >= BORDAS_MIN) area += aq;
    else for (const k of fila) mascara[k] = 0;
  }
  return { mascara, area };
}

/**
 * O que há para desenhar na face lisa. base = o filamento da face (o da peça).
 * Devolve { cores: [{ filamento, area }] (da maior para a menor), temCores (há cor diferente
 * da base), relevo: { fundo, alto, parte } } (áreas em mm²; parte = a de menor área) }.
 */
export function analisarSola(sola, base) {
  const areas = new Map(), a = sola.cel * sola.cel;
  for (let k = 0; k < sola.cor.length; k++) if (sola.cor[k]) areas.set(sola.cor[k], (areas.get(sola.cor[k]) || 0) + a);
  const cores = [...areas].map(([filamento, area]) => ({ filamento, area })).filter((c) => c.area >= MANCHA_MIN).sort((x, y) => y.area - x.area);
  const fundo = relevoDaSola(sola, 'fundo'), alto = relevoDaSola(sola, 'alto');
  const parte = fundo.area && (!alto.area || fundo.area <= alto.area) ? 'fundo' : alto.area ? 'alto' : null;
  return { cores, temCores: cores.some((c) => c.filamento !== base), relevo: { fundo: fundo.area, alto: alto.area, parte }, mascaras: { fundo: fundo.mascara, alto: alto.mascara } };
}

/** O filamento de cada quadradinho da face lisa (0 = o da peça), pela receita da sola. */
export function desenhoDaSola(sola, receita, mascaras = null) {
  if (receita.tipo === 'cores') return sola.cor.slice();
  const parte = receita.parte === 'alto' ? 'alto' : 'fundo';
  const m = mascaras ? mascaras[parte] : relevoDaSola(sola, parte).mascara;
  return m.map((x) => (x ? receita.filamento : 0));
}

/**
 * Pinta o desenho na face lisa (os triângulos do objeto no plano do corte). Chamar com a
 * peça ainda na posição em que a sola foi lida. Devolve a área pintada (mm²).
 */
export function pintarSola(malha, objeto, sola, desenho) {
  const { w, h, x0, y0, cel, u, v, normal: n, nivel } = sola;
  const o = malha.objetos[objeto], P = malha.posicoes, I = malha.indices;
  espalhar(desenho, sola.fundura, w, h);
  // quantas trocas de cor há em cada retângulo (tabela somada): 0 = uma cor só
  const T = new Uint32Array((w + 1) * (h + 1));
  for (let j = 0; j < h; j++) {
    let linha = 0;
    for (let i = 0; i < w; i++) {
      const k = j * w + i, c = desenho[k];
      if ((i + 1 < w && desenho[k + 1] !== c) || (j + 1 < h && desenho[k + w] !== c)) linha++;
      T[(j + 1) * (w + 1) + i + 1] = T[j * (w + 1) + i + 1] + linha;
    }
  }
  const celula = (x, y) => [Math.min(w - 1, Math.max(0, Math.floor((x - x0) / cel))), Math.min(h - 1, Math.max(0, Math.floor((y - y0) / cel)))];
  let fil = 0;
  const cor = (e) => (e === 0 || e === fil ? 0 : e);
  const quadro = {
    testar(a, b, c, ctx) {
      const [i0, j0] = celula(Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1])), [i1, j1] = celula(Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]));
      // (a troca fica anotada no quadradinho de antes dela: o último da linha e da coluna não conta)
      const trocas = T[(j1 + 1) * (w + 1) + i1 + 1] - T[j0 * (w + 1) + i1 + 1] - T[(j1 + 1) * (w + 1) + i0] + T[j0 * (w + 1) + i0];
      return trocas ? ctx : { cor: cor(desenho[j0 * w + i0]) };
    },
    corEm(p) { const [i, j] = celula(p[0], p[1]); return cor(desenho[j * w + i]); },
  };
  const tris = [], novos = [];
  let area = 0;
  const de = (k) => { const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2]; return [x * u[0] + y * u[1] + z * u[2], x * v[0] + y * v[1] + z * v[2], x * n[0] + y * n[1] + z * n[2] - nivel]; };
  // a face lisa é o que ficou mais embaixo; triângulo que já tinha cor não é dela (o fundo
  // de um sulco da mesma fundura do corte, por exemplo)
  let fundo = -Infinity;
  for (const pt of normais(o)) for (let k = pt.primeiroTriangulo * 3; k < (pt.primeiroTriangulo + pt.numTriangulos) * 3; k++) fundo = Math.max(fundo, de(I[k])[2]);
  const naFace = (p) => p[2] > fundo - 2e-3;
  const cp = malha.pinturaCor;
  for (const pt of normais(o)) {
    fil = filamentoDaParte(pt, o);
    const [q1, q2] = parteEspelhada(o, pt) ? [2, 1] : [1, 2];
    for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
      if (cp && cp.inicio[t + 1] > cp.inicio[t]) continue;
      const a = de(I[t * 3]), b = de(I[t * 3 + q1]), c = de(I[t * 3 + q2]);
      if (!naFace(a) || !naFace(b) || !naFace(c)) continue;
      const dobro = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (!dobro) continue;
      a[2] = b[2] = c[2] = 0;
      const nib = pintarDesenho(a, b, c, quadro, {}, PASSO_PINTURA);
      tris.push(t); novos.push(nib);
      if (nib.length) pedacos(nib, 0, nib.length, a, b, c, (e, ax, ay, az, bx, by, bz, cx, cy) => { if (e) area += Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2; });
    }
  }
  if (novos.some((x) => x.length) || malha.pinturaCor) trocarCodigos(malha, Uint32Array.from(tris), novos);
  return area;
}

/** Fora da sola, o quadradinho copia o vizinho mais perto (a borda da face não ganha risco). */
function espalhar(desenho, fundura, w, h) {
  const fila = [], feito = new Uint8Array(w * h);
  for (let k = 0; k < desenho.length; k++) if (fundura[k] > 0) { feito[k] = 1; fila.push(k); }
  for (let q = 0; q < fila.length; q++) {
    const k = fila[q], i = k % w;
    for (const m of [i + 1 < w ? k + 1 : -1, i ? k - 1 : -1, k + w, k - w]) {
      if (m < 0 || m >= desenho.length || feito[m]) continue;
      feito[m] = 1; desenho[m] = desenho[k]; fila.push(m);
    }
  }
}
