// Corte curvo (7.4): a linha riscada por cima da peça e a "cortina" que ela forma.
//
// A linha vive num plano de frente para quem riscou: x corre de uma ponta à outra, y é a
// direção de encaixar as partes, z vai para dentro da tela. O corte é a linha puxada em z.
// Para fechar o lado de baixo da linha, as pontas são prolongadas; o que o prolongamento
// corta sem querer volta para o lugar (js/oficina/ops/corte-curvo.js).
//
// Nada aqui muda a malha. Escrito do zero para o Fatiador L.Y.K.E 3D.

const PASSO = 0.8; // mm entre os pontos da linha antes de alisar
const DESVIO = 0.04; // mm que a linha guardada pode fugir da alisada
const DE_LADO = (3 * Math.PI) / 180; // o prolongamento nunca segue reto pela mesma linha (o corte precisa saber qual é qual)
export const SOBRA_DA_PONTA = 2; // mm: a linha pode parar um pouco antes da borda da peça

const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruzar = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unitario = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const comprimento = (l) => l.reduce((s, p, i) => (i ? s + dist(p, l[i - 1]) : 0), 0);

/** Pontos a cada "passo" ao longo da linha, com as duas pontas. */
function repartir(l, passo) {
  const total = comprimento(l), n = Math.max(2, Math.round(total / passo)), r = [l[0]];
  let i = 1, andou = 0;
  for (let k = 1; k < n; k++) {
    const alvo = (total * k) / n;
    while (i < l.length - 1 && andou + dist(l[i], l[i - 1]) < alvo) { andou += dist(l[i], l[i - 1]); i++; }
    const d = dist(l[i], l[i - 1]) || 1, f = (alvo - andou) / d;
    r.push([l[i - 1][0] + f * (l[i][0] - l[i - 1][0]), l[i - 1][1] + f * (l[i][1] - l[i - 1][1])]);
  }
  return [...r, l[l.length - 1]];
}

/** Tira os pontos que não fazem falta (Douglas-Peucker). */
export function simplificar(l, desvio = DESVIO) {
  if (l.length < 3) return l;
  const [a, b] = [l[0], l[l.length - 1]], d = dist(a, b);
  let pior = 0, k = 0;
  for (let i = 1; i < l.length - 1; i++) {
    const q = d < 1e-9 ? dist(l[i], a) : Math.abs((b[0] - a[0]) * (l[i][1] - a[1]) - (b[1] - a[1]) * (l[i][0] - a[0])) / d;
    if (q > pior) { pior = q; k = i; }
  }
  return pior <= desvio ? [a, b] : [...simplificar(l.slice(0, k + 1), desvio).slice(0, -1), ...simplificar(l.slice(k), desvio)];
}

/** A mão treme: média dos vizinhos, sem mexer nas pontas. */
function alisar(l, vezes) {
  let r = l;
  for (let v = 0; v < vezes; v++) r = r.map((p, i) => (!i || i === r.length - 1 ? p : [0, 1].map((e) => (r[i - 1][e] + 2 * p[e] + r[i + 1][e]) / 4)));
  return r;
}

/**
 * Os pontos riscados (mm, num plano de eixos a → direita, b → para cima da tela; origem o) viram
 * o corte: { origem, normal, frente, linha: [[x, y]…] }. null: risco curto demais.
 */
export function corteDoRisco(pontos, { origem, direita, cima, frente }) {
  if (pontos.length < 2 || comprimento(pontos) < 3) return null;
  const l = alisar(repartir(pontos, PASSO), 6), a = l[0], b = l[l.length - 1], c = dist(a, b);
  if (c < 2) return null; // (voltou ao começo: não atravessa nada)
  // x vai de ponta a ponta; a origem é o meio delas
  const u = [(b[0] - a[0]) / c, (b[1] - a[1]) / c], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const eixo = [0, 1, 2].map((e) => u[0] * direita[e] + u[1] * cima[e]), z = unitario(frente), n = unitario(cruzar(z, eixo));
  const s = escalar(n, cima) * u[0] - escalar(n, direita) * u[1] < 0 ? -1 : 1; // (o y do plano da linha acompanha n)
  return {
    origem: [0, 1, 2].map((e) => origem[e] + m[0] * direita[e] + m[1] * cima[e]), normal: n, frente: z,
    linha: simplificar(l.map((p) => { const x = p[0] - m[0], y = p[1] - m[1]; return [x * u[0] + y * u[1], s * (-x * u[1] + y * u[0])]; })).map((p) => p.map((x) => Math.round(x * 1000) / 1000)),
  };
}

/** Os eixos do corte no mundo: x (ao longo), y (encaixar), z (para dentro) e a origem. */
export function eixosDoCorte({ origem, normal, frente }) {
  const y = unitario(normal), z0 = unitario(frente), k = escalar(z0, y), z = unitario(z0.map((q, e) => q - k * y[e]));
  return { x: cruzar(y, z), y, z, o: origem };
}

const cruzam = (a, b, c, d) => {
  const lado = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0;
};

/**
 * A linha com as pontas prolongadas até B mm. Devolve { pontos, de, ate } (pontos[de..ate] é o que
 * foi riscado, já com a sobra da ponta) ou null se a linha cruza ela mesma.
 */
export function prolongar(linha, B) {
  const n = linha.length, ponta = (p, vizinho, s) => {
    const d = Math.atan2(p[1] - vizinho[1], p[0] - vizinho[0]), reto = s > 0 ? 0 : Math.PI;
    let g = reto;
    const dif = Math.atan2(Math.sin(d - g), Math.cos(d - g));
    if (Math.abs(dif) < DE_LADO) g = d + (dif < 0 ? DE_LADO : -DE_LADO);
    const sobra = [p[0] + SOBRA_DA_PONTA * Math.cos(d), p[1] + SOBRA_DA_PONTA * Math.sin(d)];
    return [sobra, [sobra[0] + B * Math.cos(g), sobra[1] + B * Math.sin(g)]];
  };
  const [e1, e2] = ponta(linha[0], linha[1], -1), [d1, d2] = ponta(linha[n - 1], linha[n - 2], 1);
  const pontos = [e2, e1, ...linha.slice(1, -1), d1, d2]; // (a ponta e a sobra ficam na mesma reta)
  for (let i = 0; i + 1 < pontos.length; i++) for (let j = i + 2; j + 1 < pontos.length; j++) if (cruzam(pontos[i], pontos[i + 1], pontos[j], pontos[j + 1])) return null;
  return { pontos, de: 1, ate: pontos.length - 2 };
}

/** De que lado da linha prolongada está o ponto: −1 embaixo, 1 em cima. */
export function ladoDaLinha(pontos, x, y) {
  let acima = 0; // quantas vezes a linha passa acima do ponto
  for (let i = 0; i + 1 < pontos.length; i++) {
    const a = pontos[i], b = pontos[i + 1];
    if (a[0] <= x === b[0] <= x) continue;
    if (a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]) > y) acima++;
  }
  return acima % 2 ? -1 : 1;
}

/** Distância do ponto (x, y) ao trecho de linha pontos[i0..i1]. */
export function distanciaALinha(pontos, i0, i1, x, y) {
  let d = Infinity;
  for (let i = i0; i < i1; i++) {
    const a = pontos[i], u = [pontos[i + 1][0] - a[0], pontos[i + 1][1] - a[1]], l2 = u[0] * u[0] + u[1] * u[1];
    const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * u[0] + (y - a[1]) * u[1]) / l2)) : 0;
    d = Math.min(d, Math.hypot(a[0] + t * u[0] - x, a[1] + t * u[1] - y));
  }
  return d;
}

/** A linha volta para trás em x? (Aí as partes não encaixam de frente.) */
export const voltaParaTras = (linha) => linha.some((p, i) => i && p[0] < Math.max(...linha.slice(0, i).map((q) => q[0])) - 0.2);

/** Onde o risco passa na superfície: pares de pontos (linhas) para desenhar. faixas: [[t0, t1)…]. */
export function marcaNaPeca(malha, corte, faixas) {
  const E = eixosDoCorte(corte), P = malha.posicoes, I = malha.indices, l = corte.linha, saida = [];
  const x0 = Math.min(...l.map((p) => p[0])), x1 = Math.max(...l.map((p) => p[0])), y0 = Math.min(...l.map((p) => p[1])), y1 = Math.max(...l.map((p) => p[1]));
  const N = 64, passo = (x1 - x0) / N || 1, casas = Array.from({ length: N }, () => []), casa = (x) => Math.max(0, Math.min(N - 1, Math.floor((x - x0) / passo)));
  for (let i = 0; i + 1 < l.length; i++) for (let c = casa(Math.min(l[i][0], l[i + 1][0])); c <= casa(Math.max(l[i][0], l[i + 1][0])); c++) casas[c].push(i);
  const q = new Float64Array(9), vistos = new Set();
  for (const [t0, t1] of faixas) for (let t = t0; t < t1; t++) {
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k] * 3, a = P[v] - E.o[0], b = P[v + 1] - E.o[1], c = P[v + 2] - E.o[2];
      q[k * 3] = a * E.x[0] + b * E.x[1] + c * E.x[2]; q[k * 3 + 1] = a * E.y[0] + b * E.y[1] + c * E.y[2]; q[k * 3 + 2] = a * E.z[0] + b * E.z[1] + c * E.z[2];
    }
    const a0 = Math.min(q[0], q[3], q[6]), a1 = Math.max(q[0], q[3], q[6]);
    if (a0 > x1 || a1 < x0 || Math.min(q[1], q[4], q[7]) > y1 || Math.max(q[1], q[4], q[7]) < y0) continue;
    vistos.clear();
    for (let c = casa(a0); c <= casa(a1); c++) for (const i of casas[c]) {
      if (vistos.has(i)) continue;
      vistos.add(i);
      const a = l[i], C = Math.hypot(l[i + 1][0] - a[0], l[i + 1][1] - a[1]);
      if (C < 1e-9) continue;
      const ux = (l[i + 1][0] - a[0]) / C, uy = (l[i + 1][1] - a[1]) / C, r = [];
      const lado = (k) => (q[k * 3 + 1] - a[1]) * ux - (q[k * 3] - a[0]) * uy;
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3, da = lado(k), db = lado(j);
        if (da < 0 === db < 0) continue;
        const f = da / (da - db), p = [0, 1, 2].map((e) => q[k * 3 + e] + f * (q[j * 3 + e] - q[k * 3 + e]));
        r.push([(p[0] - a[0]) * ux + (p[1] - a[1]) * uy, p]);
      }
      if (r.length < 2) continue;
      if (r[0][0] > r[1][0]) r.reverse();
      const [[s0, p0], [s1, p1]] = r;
      if (s1 < 0 || s0 > C) continue;
      const em = (s) => { const f = s1 - s0 > 1e-12 ? (s - s0) / (s1 - s0) : 0; return [0, 1, 2].map((e) => p0[e] + f * (p1[e] - p0[e])); };
      for (const p of [s0 < 0 ? em(0) : p0, s1 > C ? em(C) : p1]) for (let e = 0; e < 3; e++) saida.push(E.o[e] + p[0] * E.x[e] + p[1] * E.y[e] + p[2] * E.z[e]);
    }
  }
  return Float32Array.from(saida);
}
