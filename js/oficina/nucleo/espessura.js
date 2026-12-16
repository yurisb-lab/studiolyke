// Mapa de espessura (etapa 1.11b): quanto a peça tem de "carne" embaixo de cada ponto
// da superfície. Do ponto sai um raio para dentro (contra a normal) até onde ele sai
// da peça do outro lado. Parede mais fina que o bico de 0,4 mm não imprime; entre
// 0,4 e 0,8 mm imprime fraca (uma linha só).
// Roda no worker, uma parte por vez, na malha completa (a tela leva as cores).

import { GradeDeTriangulos } from './membrana.js';
import { todasAsPartes } from '../../base/projeto.js';

export const FINO = 0.4; // mm: abaixo disso o bico não imprime
export const ALERTA = 0.8; // mm: até isso imprime fraco
export const MAXIMO_MAPA = 3; // mm: daí para cima é tudo "grosso" (azul)
const AMASSADO = 0.05; // mm: cruzamentos mais perto do ponto que isso (e que meia aresta) são a malha amassada
const VAO = 0.1; // mm: sair e entrar de novo antes disso não conta como o outro lado

/**
 * Espessura em cada ponto da malha (mm, até "maximo"). Devolve
 * { valores: Float32Array (um por ponto), areaFina, areaAlerta (mm²), minimo, pontosFinos }.
 */
export function mapaDeEspessura(malha, { maximo = MAXIMO_MAPA, aoProgresso = null, maxCelulas = 2e6 } = {}) {
  const P = malha.posicoes, I = malha.indices;
  const nV = P.length / 3;
  const valores = new Float32Array(nV).fill(maximo);
  const normais = new Float32Array(nV * 3);
  const feito = new Uint8Array(nV);
  const aresta = new Float32Array(nV); // soma das arestas em volta do ponto (depois, a média)
  const grau = new Uint16Array(nV);
  const pos = (v, e) => P[v * 3 + e];
  const areaDe = (t) => {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  };
  const cruzes = [];
  let grade = null;
  // distância (mm) até onde o raio p -> q sai de vez, partindo dentro de "fundo" cascas
  // (entra numa casca +1, sai -1); Infinity se não sai
  // tol: cruzamentos mais perto que isso são a malha amassada em volta do ponto
  const saida = (p, q, v, fundo, comprimento, tol) => {
    cruzes.length = 0;
    const minimo = tol / comprimento;
    grade.segmento(pos, p, q, v, (d, lado) => { if (d > minimo) cruzes.push(lado > 0 ? d : -d); });
    cruzes.sort((x, y) => Math.abs(x) - Math.abs(y));
    let dentro = fundo;
    for (let i = 0; i < cruzes.length; i++) {
      const x = cruzes[i];
      dentro += x > 0 ? -1 : 1;
      if (dentro > 0) continue;
      // saiu e entra de novo logo em seguida: é uma dobrinha da malha (comum nos modelos
      // gerados por IA), não o outro lado da parede; um vão desses some na impressão
      const prox = cruzes[i + 1];
      if (prox < 0 && (-prox - x) * comprimento < VAO) continue;
      return x * comprimento;
    }
    return Infinity;
  };
  const partes = todasAsPartes(malha);
  partes.forEach(({ parte }, k) => {
    if (aoProgresso) aoProgresso(k / partes.length);
    const ini = parte.primeiroTriangulo, fim = ini + parte.numTriangulos;
    if (fim <= ini) return;
    // normais dos pontos (média pelas áreas)
    for (let t = ini; t < fim; t++) {
      const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
      const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const lab = Math.hypot(ux, uy, uz), lac = Math.hypot(vx, vy, vz);
      const lbc = Math.hypot(P[c * 3] - P[b * 3], P[c * 3 + 1] - P[b * 3 + 1], P[c * 3 + 2] - P[b * 3 + 2]);
      for (const [v, l] of [[a, lab + lac], [b, lab + lbc], [c, lac + lbc]]) {
        if (feito[v] !== 1) {
          normais[v * 3] = 0; normais[v * 3 + 1] = 0; normais[v * 3 + 2] = 0;
          aresta[v] = 0; grau[v] = 0; feito[v] = 1;
        }
        normais[v * 3] += nx; normais[v * 3 + 1] += ny; normais[v * 3 + 2] += nz;
        aresta[v] += l; if (grau[v] < 65000) grau[v] += 2;
      }
    }
    // células do tamanho dos triângulos (pela área média): o raio é curto e cruza poucas
    let area = 0;
    for (let t = ini; t < fim; t++) area += areaDe(t);
    grade = new GradeDeTriangulos(I.subarray(ini * 3, fim * 3), pos, { celula: Math.sqrt(area / (fim - ini)) * 2, maxCelulas });
    const diag = Math.hypot(grade.max[0] - grade.min[0], grade.max[1] - grade.min[1], grade.max[2] - grade.min[2]) || 1;
    const eps = Math.min(1e-3, diag * 1e-6);
    for (let t = ini; t < fim; t++) {
      for (let q = 0; q < 3; q++) {
        const v = I[t * 3 + q];
        if (feito[v] !== 1) continue;
        feito[v] = 2;
        const nx = normais[v * 3], ny = normais[v * 3 + 1], nz = normais[v * 3 + 2];
        const len = Math.hypot(nx, ny, nz);
        if (len < 1e-20) continue;
        const dx = -nx / len, dy = -ny / len, dz = -nz / len;
        const p = [P[v * 3] + dx * eps, P[v * 3 + 1] + dy * eps, P[v * 3 + 2] + dz * eps];
        const fimRaio = [p[0] + dx * maximo, p[1] + dy * maximo, p[2] + dz * maximo];
        // onde o raio SAI da peça de verdade: conta as cascas (entra +1, sai −1); com
        // cascas sobrepostas, sair de uma ainda dentro da outra não é a parede do outro lado
        const tol = Math.min(AMASSADO, (aresta[v] / (grau[v] || 1)) * 0.5);
        let mm = saida(p, fimRaio, v, 1, maximo, tol);
        // parede fina? confere com um raio até fora da peça: quantas cascas cobrem o
        // ponto (cascas sobrepostas) só se sabe contando até o lado de fora
        if (mm < ALERTA) {
          const fora = [p[0] + dx * diag, p[1] + dy * diag, p[2] + dz * diag];
          cruzes.length = 0;
          const minimo = tol / diag;
          let fundo = 0;
          grade.segmento(pos, p, fora, v, (d, lado) => { if (d > minimo) fundo += lado > 0 ? 1 : -1; });
          if (fundo > 1) mm = saida(p, fora, v, fundo, diag, tol);
        }
        if (mm !== Infinity) {
          mm += eps;
          if (mm < valores[v]) valores[v] = Math.min(maximo, mm);
        }
      }
    }
    // a próxima parte pode dividir pontos com esta: refaz as normais dela
    for (let t = ini; t < fim; t++) for (let q = 0; q < 3; q++) feito[I[t * 3 + q]] = 0;
  });
  // resumo por área
  let areaFina = 0, areaAlerta = 0, minimo = maximo, pontosFinos = 0;
  for (let v = 0; v < nV; v++) {
    if (valores[v] < minimo) minimo = valores[v];
    if (valores[v] < FINO) pontosFinos++;
  }
  for (let t = 0; t < I.length / 3; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    const e = (valores[a] + valores[b] + valores[c]) / 3;
    if (e >= ALERTA) continue;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    if (e < FINO) areaFina += area;
    else areaAlerta += area;
  }
  return { valores, areaFina, areaAlerta, minimo, pontosFinos };
}

// escala de cores: vermelho (fino) -> laranja -> amarelo -> verde -> azul (grosso)
const ESCALA = [
  [0, [215, 25, 28]],
  [FINO, [244, 109, 67]],
  [ALERTA, [253, 216, 53]],
  [1.5, [102, 189, 99]],
  [MAXIMO_MAPA, [43, 108, 176]],
];

/** Cor (r, g, b de 0 a 255) de uma espessura em mm. */
export function corDaEspessura(mm) {
  if (!(mm > 0)) return ESCALA[0][1];
  for (let i = 1; i < ESCALA.length; i++) {
    const [x1, c1] = ESCALA[i];
    if (mm <= x1) {
      const [x0, c0] = ESCALA[i - 1];
      const f = (mm - x0) / (x1 - x0);
      return [0, 1, 2].map((e) => Math.round(c0[e] + (c1[e] - c0[e]) * f));
    }
  }
  return ESCALA[ESCALA.length - 1][1];
}

/** Cores por ponto da tela (3 bytes por ponto). origem[v da tela] = ponto da malha (ou null: os mesmos pontos). */
export function coresDoMapa(valores, nPontosTela, origem = null) {
  const cores = new Uint8Array(nPontosTela * 3);
  const cache = new Map();
  for (let v = 0; v < nPontosTela; v++) {
    const mm = valores[origem ? origem[v] : v];
    const chave = Math.round(mm * 50);
    let c = cache.get(chave);
    if (!c) { c = corDaEspessura(chave / 50); cache.set(chave, c); }
    cores[v * 3] = c[0]; cores[v * 3 + 1] = c[1]; cores[v * 3 + 2] = c[2];
  }
  return cores;
}

/** Gradiente CSS da legenda. */
export function gradienteDaLegenda() {
  return `linear-gradient(to right, ${ESCALA.map(([x, c]) => `rgb(${c.join(',')}) ${((x / MAXIMO_MAPA) * 100).toFixed(0)}%`).join(', ')})`;
}
