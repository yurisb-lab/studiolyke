// Placas (as mesas do Bambu Studio): onde cada uma fica e onde cabe uma peça.
//
// O Bambu põe as placas numa grade, todas no mesmo espaço de coordenadas
// ("espaço da placa", em mm): a placa i fica em origemPlaca(i, n), com a mesa
// de 0 a 256 mm a partir dali. O passo entre placas é a mesa + 1/5 dela
// (256 × 1,2 = 307,2 mm) e as linhas descem no Y. O número de colunas depende
// de quantas placas há (colunas(n)): ao criar ou remover uma placa, as peças
// das outras placas andam junto com a placa delas.
// (Conferido nos 3MF do Bambu de testes/modelos/: arco com 9 placas, smile com 3.)

import { IMPRESSORA } from '../config.js';
import { ganharPosicao } from './lugar-da-imagem.js';

export const VAO_PLACAS = 1 / 5; // vão entre placas, em fração da mesa
export const AFASTAMENTO = 3; // mm entre peças ao procurar lugar livre
export const MARGEM_MESA = 2; // mm da borda da mesa

/** Quantas colunas o Bambu usa para n placas. */
export function colunas(n) {
  const v = Math.sqrt(Math.max(1, n));
  const r = Math.round(v);
  return v > r ? r + 1 : r;
}

/** Canto da placa i (0 = primeira) quando há n placas, no espaço da placa (mm). */
export function origemPlaca(i, n) {
  const c = colunas(n);
  const col = i % c, lin = Math.floor(i / c);
  return [col * IMPRESSORA.mesaX * (1 + VAO_PLACAS), lin ? -lin * IMPRESSORA.mesaY * (1 + VAO_PLACAS) : 0, 0];
}

/** Centro da mesa da placa i (z = 0). */
export function centroPlaca(i, n) {
  const o = origemPlaca(i, n);
  return [o[0] + IMPRESSORA.mesaX / 2, o[1] + IMPRESSORA.mesaY / 2, 0];
}

/** Os objetos estão no espaço da placa? (todos com posição; STL/OBJ chegam sem.) */
export function noEspacoDaPlaca(malha) {
  return malha.objetos.length > 0 && malha.objetos.every((o) => !!o.matriz);
}

/** Índice da placa de cada objeto (-1 = fora das placas). */
export function placaDeCadaObjeto(malha) {
  const r = new Int32Array(malha.objetos.length).fill(-1);
  (malha.placas || []).forEach((pl, ip) => { for (const io of pl.objetos) if (io >= 0 && io < r.length) r[io] = ip; });
  return r;
}

/** Vértices usados por um objeto (marcados com 1). */
export function verticesDoObjeto(malha, io, marca = new Uint8Array(malha.posicoes.length / 3)) {
  const o = malha.objetos[io], idx = malha.indices;
  const fim = (o.primeiroTriangulo + o.numTriangulos) * 3;
  for (let k = o.primeiroTriangulo * 3; k < fim; k++) marca[idx[k]] = 1;
  return marca;
}

/** Caixa de um objeto: { min, max } (mm). */
export function caixaDoObjeto(malha, io) {
  const o = malha.objetos[io], p = malha.posicoes, idx = malha.indices;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const fim = (o.primeiroTriangulo + o.numTriangulos) * 3;
  for (let k = o.primeiroTriangulo * 3; k < fim; k++) {
    const v = idx[k] * 3;
    for (let e = 0; e < 3; e++) {
      const x = p[v + e];
      if (x < min[e]) min[e] = x;
      if (x > max[e]) max[e] = x;
    }
  }
  if (!Number.isFinite(min[0])) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min, max };
}

/**
 * Desloca os vértices de um objeto (e a posição dele no 3MF).
 * As peças são malhas separadas: se um vértice for de outro objeto também, para.
 */
export function deslocarObjeto(malha, io, d) {
  if (!d[0] && !d[1] && !d[2]) return;
  const marca = verticesDoObjeto(malha, io);
  const idx = malha.indices;
  malha.objetos.forEach((o, j) => {
    if (j === io) return;
    const fim = (o.primeiroTriangulo + o.numTriangulos) * 3;
    for (let k = o.primeiroTriangulo * 3; k < fim; k++) {
      if (marca[idx[k]]) throw new Error(`"${malha.objetos[io].nome}" está grudada em "${o.nome}" (pontos em comum): não dá para mudar de placa só uma delas.`);
    }
  });
  const p = malha.posicoes;
  for (let v = 0; v < marca.length; v++) {
    if (!marca[v]) continue;
    p[v * 3] += d[0]; p[v * 3 + 1] += d[1]; p[v * 3 + 2] += d[2];
  }
  const o = malha.objetos[io];
  if (o.matriz) {
    const m = [...o.matriz];
    m[9] += d[0]; m[10] += d[1]; m[11] += d[2];
    o.matriz = m;
  }
  if (o.montagem) o.montagem = null; // a montagem guardada era da posição antiga
}

/**
 * Quanto os objetos sem posição (STL/OBJ) andariam para ir ao espaço da placa:
 * { sem: [índices], caixas, d } ou null (todos já têm posição). Não muda nada.
 */
export function planoParaPlaca(malha) {
  const sem = malha.objetos.map((o, i) => (o.matriz ? -1 : i)).filter((i) => i >= 0);
  if (!sem.length) return null;
  const caixas = sem.map((io) => caixaDoObjeto(malha, io));
  const g = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const c of caixas) {
    for (let e = 0; e < 3; e++) { g[e] = Math.min(g[e], c.min[e]); g[e + 3] = Math.max(g[e + 3], c.max[e]); }
  }
  const d = [IMPRESSORA.mesaX / 2 - (g[0] + g[3]) / 2, IMPRESSORA.mesaY / 2 - (g[1] + g[4]) / 2, -g[2]];
  return { sem, caixas, d };
}

/**
 * Leva para o espaço da placa os objetos sem posição (STL, OBJ e o que veio deles),
 * do mesmo jeito que a exportação faria: o conjunto no centro da placa 1, apoiado
 * na mesa, e a origem de cada objeto no centro de baixo dele.
 * Devolve [{ objeto, d }] (para a tela e para desfazer).
 */
export function levarParaPlaca(malha, mover = (io, d) => deslocarObjeto(malha, io, d)) {
  const plano = planoParaPlaca(malha);
  if (!plano) return [];
  const { sem, caixas, d } = plano;
  const feitos = [];
  sem.forEach((io, k) => {
    const c = caixas[k];
    mover(io, d);
    ganharPosicao(malha.objetos[io], [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, c.min[2]]);
    malha.objetos[io].matriz = [1, 0, 0, 0, 1, 0, 0, 0, 1, (c.min[0] + c.max[0]) / 2 + d[0], (c.min[1] + c.max[1]) / 2 + d[1], c.min[2] + d[2]];
    feitos.push({ objeto: io, d, eraSemPosicao: true });
  });
  return feitos;
}

/**
 * Lugar livre numa placa para uma caixa de tamanho (sx, sy): o mais perto do centro,
 * sem encostar nas outras peças (caixas, com AFASTAMENTO) e dentro da mesa.
 * Devolve o centro [x, y] ou null (não coube: fica no centro, por cima).
 */
export function acharLugar(origem, sx, sy, ocupadas) {
  const X = IMPRESSORA.mesaX, Y = IMPRESSORA.mesaY;
  const m = MARGEM_MESA;
  const livre = (cx, cy) => {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2;
    if (x0 < origem[0] + m - 1e-6 || x1 > origem[0] + X - m + 1e-6 || y0 < origem[1] + m - 1e-6 || y1 > origem[1] + Y - m + 1e-6) return false;
    for (const c of ocupadas) {
      if (x0 < c.max[0] + AFASTAMENTO && x1 > c.min[0] - AFASTAMENTO && y0 < c.max[1] + AFASTAMENTO && y1 > c.min[1] - AFASTAMENTO) return false;
    }
    return true;
  };
  const cx = origem[0] + X / 2, cy = origem[1] + Y / 2;
  if (livre(cx, cy)) return [cx, cy];
  // anéis em volta do centro, de 2 em 2 mm: o primeiro livre é o mais perto
  const passo = 2;
  let melhor = null, melhorD = Infinity;
  for (let r = 1; r * passo <= Math.max(X, Y); r++) {
    for (let i = -r; i <= r; i++) {
      for (const [a, b] of [[i, -r], [i, r], [-r, i], [r, i]]) {
        const x = cx + a * passo, y = cy + b * passo;
        const d = (x - cx) ** 2 + (y - cy) ** 2;
        if (d < melhorD && livre(x, y)) { melhor = [x, y]; melhorD = d; }
      }
    }
    if (melhor && melhorD <= (r * passo) ** 2) return melhor;
  }
  return melhor;
}
