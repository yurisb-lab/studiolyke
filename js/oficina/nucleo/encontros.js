// Encontros entre peças separadas (etapa 2.10a): o modelo que já chega em peças (Tripo,
// Meshy) tem peças que se atravessam ou só se encostam. Aqui o app só MEDE, sem mudar a
// malha: quais pares se encontram, qual peça entra em qual, para que lado ela sai, quanto
// entra e quanta parede sobraria na peça de fora. Quem encaixa é ops/encaixar-pecas.js (2.10b).
//
// Como mede (cada par com as caixas se tocando):
//   1. pontos espalhados por área na pele de cada peça, só na região do encontro;
//   2. cada ponto está "no encontro" se fica dentro da outra peça (voto de 5 raios, que
//      aguenta malha com abertura) ou se, saindo reto da pele, acha a outra a até PERTO;
//   3. quem entra é a peça de encontro mais "estufado" (os pontos apontam para longe do
//      meio dela, como a ponta do braço); empate: a menor entra na maior;
//   4. a direção de montar é a que menos raspa nos pontos do encontro; o que ainda raspa
//      é a parte que prende (mão no bolso);
//   5. parede: do ponto enterrado, de lado, quanto falta para sair da peça de fora.
//
// Peças espalhadas nas placas: o 3MF do Bambu guarda a posição de cada objeto na
// montagem (objeto.montagem) e, nos que ele separou, o lugar no modelo de origem
// (objeto.origem). Se um deles monta o modelo, a medida é feita ali, não nas placas.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { GradeRaios } from './raios.js';
import { arestas } from './reparo.js';
import { acharSoltas } from './soltas.js';
import { PAREDE, FOLGA } from '../padroes.js';
import { caixaDeObjetos } from './corte.js';

export const PERTO = 0.3; // mm: vão até isso conta como peças encostadas
export const FUNDO_MINIMO = 1.5; // mm: entra menos que isso = só encosta (pino ou cola)
export const PRENDE = 0.12; // parte do encontro que raspa: acima disso a peça fica presa
const AREA_MINIMA = 0.5; // mm² de encontro: menos que isso é um toque de raspão
const AMOSTRAS = 2500; // pontos na pele de cada peça, na região do encontro
const BORDA = 0.6; // mm: perto da boca a parede acaba sozinha, não conta como fina
const RAIOS = [[0.5774, 0.5773, 0.5775], [-0.6123, 0.3536, 0.7072], [0.2673, -0.8018, 0.5345], [-0.4082, -0.4083, -0.8165], [0.8729, -0.2182, -0.4364]].map(unitario);

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function unitario(v) { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; }

// --- posição de montagem ------------------------------------------------------------

/** Matriz 3MF (12 números, linhas = eixos) → { R (colunas), t }, só se for giro + lugar. */
function rigida(m) {
  const L = [[m[0], m[1], m[2]], [m[3], m[4], m[5]], [m[6], m[7], m[8]]];
  const s = Math.hypot(...L[0]);
  if (!(s > 1e-9)) return null;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(Math.hypot(...L[i]) - s) > 1e-3 * s) return null;
    if (Math.abs(dot(L[i], L[(i + 1) % 3])) > 1e-3 * s * s) return null;
  }
  return { L, s, t: [m[9], m[10], m[11]] };
}

/**
 * Giro e lugar que levam da matriz "de" (a da placa) para a matriz "para", ou null. Peça que
 * mudou de tamanho na placa: a montagem cresce junto (k, que tem de ser o mesmo em todas).
 */
function voltaEntre(de, para) {
  const A = de && rigida(de), B = para && rigida(para);
  if (!A || !B) return null;
  const k = A.s / B.s;
  B.L = B.L.map((l) => l.map((x) => x * k));
  B.t = B.t.map((x) => x * k);
  // p = l·A.L + A.t  →  l = (p − A.t)·A.Lᵀ / s²  →  q = l·B.L + B.t
  const R = [0, 1, 2].map((e) => [0, 1, 2].map((f) => (A.L[0][f] * B.L[0][e] + A.L[1][f] * B.L[1][e] + A.L[2][f] * B.L[2][e]) / (A.s * A.s)));
  return { R, t: [0, 1, 2].map((e) => B.t[e] - dot(R[e], A.t)), k };
}

/** Todas andam juntas (o mesmo giro e lugar)? Então é a própria placa. */
function parada(V) {
  const v0 = V[0];
  return V.every((v) => v.R.every((l, e) => l.every((x, f) => Math.abs(x - v0.R[e][f]) < 1e-4)) && v.t.every((x, e) => Math.abs(x - v0.t[e]) < 0.01));
}

/** Quantos pares de peças têm o meio no mesmo ponto (peças empilhadas, sem montagem de verdade). */
function empilhadas(malha, V) {
  const ps = pecasDaMalha(malha, V);
  let n = 0;
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const d = Math.hypot(...[0, 1, 2].map((e) => (ps[i].min[e] + ps[i].max[e] - ps[j].min[e] - ps[j].max[e]) / 2));
      if (d < 0.1 * Math.min(tamanho(ps[i]), tamanho(ps[j]))) n++;
    }
  }
  return n;
}

/**
 * As peças estão espalhadas e o 3MF sabe a montagem? Devolve um { R, t } por objeto
 * (na ordem de malha.objetos; null nos pinos soltos do encaixe) ou null (medir onde estão).
 */
export function posicoesDeMontagem(malha) {
  const os = malha.objetos.filter((o) => !o.pino);
  if (os.length < 2 || os.some((o) => !o.matriz)) return null;
  const daMontagem = os.map((o) => {
    const n = o.montagem ? String(o.montagem.transform || '').trim().split(/\s+/).map(Number) : [];
    return n.length === 12 && n.every(Number.isFinite) ? voltaEntre(o.matriz, n) : null;
  });
  // o lugar no modelo de origem (peças separadas pelo Bambu); no máximo uma no ponto zero
  const temOrigem = os.every((o) => o.origem) && os.filter((o) => Math.hypot(...o.origem) < 1e-6).length <= 1;
  const daOrigem = temOrigem ? os.map((o) => voltaEntre(o.matriz, [1, 0, 0, 0, 1, 0, 0, 0, 1, ...o.origem])) : [null];
  let melhor = null;
  for (let V of [daMontagem, daOrigem]) {
    if (!V.every((v) => v && Math.abs(v.k - V[0].k) < 1e-3 * V[0].k) || parada(V)) continue;
    let i = 0;
    const n = empilhadas(malha, V = malha.objetos.map((o) => (o.pino ? null : V[i++])));
    if (n < os.length / 2 && (!melhor || n < melhor.n)) melhor = { n, V };
  }
  return melhor && naMesa(malha, melhor.V);
}

/** As peças que se encontram e formam o boneco da peça io: { n (0 = é uma peça só), montadas: [índices] ou null (espalhadas) }. */
export function pecasJuntas(malha, io) {
  if (malha.objetos.length < 2) return { n: 0 };
  if (posicoesDeMontagem(malha)) return { n: malha.objetos.length, montadas: null };
  // as que se encontram com ela, direto ou por outra peça
  const caixas = malha.objetos.map((o, i) => (o.pino ? null : caixaDeObjetos(malha, [i]))), juntas = new Set([io]);
  for (const k of juntas) {
    caixas.forEach((b, i) => {
      const a = caixas[k];
      if (a && b && !juntas.has(i) && [0, 1, 2].every((e) => a.min[e] < b.max[e] - 0.05 && b.min[e] < a.max[e] - 0.05)) juntas.add(i);
    });
  }
  return juntas.size > 1 ? { n: juntas.size, montadas: [...juntas].sort((a, b) => a - b) } : { n: 0 };
}

/** O conjunto montado apoiado na mesa, no meio da placa 1 (só para a vista; as medidas não mudam). */
function naMesa(malha, V) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of pecasDaMalha(malha, V)) for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], p.min[e]); hi[e] = Math.max(hi[e], p.max[e]); }
  const d = [128 - (lo[0] + hi[0]) / 2, 128 - (lo[1] + hi[1]) / 2, -lo[2]];
  return V.map((v) => v && ({ R: v.R, t: v.t.map((x, e) => x + d[e]) }));
}

const tamanho = (p) => Math.hypot(p.max[0] - p.min[0], p.max[1] - p.min[1], p.max[2] - p.min[2]);

// --- peças ----------------------------------------------------------------------------

/** Uma peça para medir: cada parte normal de cada objeto (os pinos soltos do encaixe não contam). */
export function pecasDaMalha(malha, volta) {
  const P = malha.posicoes, I = malha.indices, lista = [];
  malha.objetos.forEach((o, io) => {
    if (o.pino) return;
    (o.partes || []).forEach((pt, ip) => {
      if ((pt.subtipo && pt.subtipo !== 'normal_part') || !pt.numTriangulos) return;
      const T = volta ? volta[io] : null;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let k = pt.primeiroTriangulo * 3; k < (pt.primeiroTriangulo + pt.numTriangulos) * 3; k++) {
        const v = I[k] * 3;
        for (let e = 0; e < 3; e++) {
          const x = T ? T.R[e][0] * P[v] + T.R[e][1] * P[v + 1] + T.R[e][2] * P[v + 2] + T.t[e] : P[v + e];
          if (x < min[e]) min[e] = x;
          if (x > max[e]) max[e] = x;
        }
      }
      lista.push({
        objeto: io, parte: ip, nome: o.partes.length > 1 ? pt.nome || o.nome : o.nome,
        t0: pt.primeiroTriangulo, t1: pt.primeiroTriangulo + pt.numTriangulos, T, min, max,
      });
    });
  });
  return lista;
}

/** A malha da peça tem borda aberta? (o encaixe precisa dela fechada) */
export function aberta(malha, p) {
  const A = arestas(malha.indices.subarray(p.t0 * 3, p.t1 * 3));
  for (let e = 0; e < A.nE; e++) if (A.cont[e] === 1) return true;
  return false;
}

/** Raios numa peça, no espaço da montagem. */
export class Raios {
  constructor(malha, peca) {
    this.malha = malha;
    this.T = peca.T;
    this.grade = new GradeRaios(malha, [{ t0: peca.t0, t1: peca.t1 }], { maxCelulas: 1 << 20 });
  }

  /** Primeiro encontro: { t, sai } (sai = o raio está saindo da peça ali) ou null. */
  raio(q, d, maxDist = Infinity) {
    const T = this.T;
    let o = q, u = d;
    if (T) {
      const w = [q[0] - T.t[0], q[1] - T.t[1], q[2] - T.t[2]];
      o = [0, 1, 2].map((f) => T.R[0][f] * w[0] + T.R[1][f] * w[1] + T.R[2][f] * w[2]);
      u = [0, 1, 2].map((f) => T.R[0][f] * d[0] + T.R[1][f] * d[1] + T.R[2][f] * d[2]);
    }
    const r = this.grade.raio(o, u, { maxDist });
    if (!r) return null;
    const P = this.malha.posicoes, I = this.malha.indices;
    const a = I[r.triangulo * 3] * 3, b = I[r.triangulo * 3 + 1] * 3, c = I[r.triangulo * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    return { t: r.t, sai: (uy * vz - uz * vy) * u[0] + (uz * vx - ux * vz) * u[1] + (ux * vy - uy * vx) * u[2] > 0 };
  }

  /** O ponto está dentro da peça? (maioria de 5 raios) */
  dentro(q) {
    let sim = 0;
    for (let i = 0; i < RAIOS.length; i++) {
      const r = this.raio(q, RAIOS[i]);
      if (r && r.sai) sim++;
      if (sim >= 3) return true;
      if (sim + RAIOS.length - 1 - i < 3) return false;
    }
    return false;
  }
}

/** Pontos na pele da peça dentro da caixa [lo, hi], espalhados por área. */
export function amostras(malha, peca, lo, hi, quantas) {
  const P = malha.posicoes, I = malha.indices, T = peca.T;
  const ponto = (v) => (T ? [0, 1, 2].map((e) => T.R[e][0] * P[v] + T.R[e][1] * P[v + 1] + T.R[e][2] * P[v + 2] + T.t[e]) : [P[v], P[v + 1], P[v + 2]]);
  // os triângulos da região, numa passada só (sem criar listas: a peça pode ter 1 milhão)
  const R = T ? T.R : [[1, 0, 0], [0, 1, 0], [0, 0, 1]], o = T ? T.t : [0, 0, 0];
  const perto = [];
  for (let t = peca.t0; t < peca.t1; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    let fora = false;
    for (let e = 0; e < 3 && !fora; e++) {
      const r = R[e], x = r[0] * P[a] + r[1] * P[a + 1] + r[2] * P[a + 2] + o[e], y = r[0] * P[b] + r[1] * P[b + 1] + r[2] * P[b + 2] + o[e], z = r[0] * P[c] + r[1] * P[c + 1] + r[2] * P[c + 2] + o[e];
      fora = (x < lo[e] && y < lo[e] && z < lo[e]) || (x > hi[e] && y > hi[e] && z > hi[e]);
    }
    if (!fora) perto.push(t);
  }
  const cada = (f) => {
    for (const t of perto) {
      const A = ponto(I[t * 3] * 3), B = ponto(I[t * 3 + 1] * 3), C = ponto(I[t * 3 + 2] * 3);
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const dobro = Math.hypot(n[0], n[1], n[2]);
      if (dobro > 1e-12) f(A, u, v, n, dobro);
    }
  };
  let total = 0;
  cada((A, u, v, n, d) => { total += d / 2; });
  const lista = [];
  if (!total) return { lista, area: 0 };
  const passo = total / quantas;
  let soma = 0, alvo = passo / 2, k = 0;
  cada((A, u, v, n, d) => {
    soma += d / 2;
    while (alvo < soma) {
      // sequência sem sorteio (sempre a mesma lista para a mesma malha)
      k++;
      let a = (k * 0.7548776662) % 1, b = (k * 0.5698402910) % 1;
      if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const p = [0, 1, 2].map((e) => A[e] + u[e] * a + v[e] * b);
      if (p.every((x, e) => x >= lo[e] && x <= hi[e])) lista.push({ p, n: [n[0] / d, n[1] / d, n[2] / d] });
      alvo += passo;
    }
  });
  return { lista, area: passo };
}

const FIO = 0.01; // mm

/** Pontos da pele de A que estão no encontro com B: { p, n, enterrado, vao }. */
export function noEncontro(pontos, raiosB) {
  const r = [];
  // um fio para trás e para a frente: faces no mesmo plano não ficam na dúvida
  for (const { p, n } of pontos) {
    const h = raiosB.raio([0, 1, 2].map((e) => p[e] - n[e] * FIO), n, PERTO + FIO);
    if (h && !h.sai) r.push({ p, n, enterrado: false, vao: Math.max(0, h.t - FIO) });
    else if (raiosB.dentro([0, 1, 2].map((e) => p[e] + n[e] * FIO))) r.push({ p, n, enterrado: true, vao: 0 });
  }
  return r;
}

const meio = (l) => { const c = [0, 0, 0]; for (const x of l) for (let e = 0; e < 3; e++) c[e] += x.p[e] / l.length; return c; };

/** Quanto o encontro é "estufado" (mm): positivo = entra; perto de zero ou menos = recebe. */
function estufado(l) {
  if (l.length < 4) return 0;
  const c = meio(l);
  let s = 0;
  for (const { p, n } of l) s += (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2];
  return s / l.length;
}

/** Direções espalhadas na esfera (espiral), sempre as mesmas. */
const DIRECOES = Array.from({ length: 400 }, (_, i) => {
  const z = 1 - (2 * i + 1) / 400, a = i * 2.399963229728653, r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
}).concat([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]);

/** Para que lado a peça sai, raspando menos, e a fração do encontro que ainda prende. */
export function direcaoDeSair(l) {
  let melhor = null;
  for (const d of DIRECOES) {
    let s = 0;
    for (const { n } of l) { const x = dot(n, d); s += x > 0 ? 4 * x : x; }
    if (!melhor || s < melhor.s - 1e-9) melhor = { s, d };
  }
  let presos = 0;
  for (const { n } of l) if (dot(n, melhor.d) > 0.35) presos++;
  return { direcao: melhor.d, prende: l.length ? presos / l.length : 0 };
}

export const naPosicao = (v, f) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.floor(f * s.length)))] : 0; };

/**
 * O encaixe de "filho" em "pai": direção, quanto entra, parede que sobra e o conselho.
 * l: pontos do filho no encontro; area: mm² de cada ponto.
 */
function medirEncaixe(l, area, raiosPai) {
  const { direcao, prende } = direcaoDeSair(l);
  // conta também o que só encosta: peça já assentada no buraco dela, face com face
  const alturas = l.map((x) => dot(x.p, direcao));
  const boca = naPosicao(alturas, 0.98);
  const fundo = Math.max(0, boca - naPosicao(alturas, 0.02));
  // parede: só dos lados e abaixo da boca
  const paredes = [];
  for (const x of l) {
    if (Math.abs(dot(x.n, direcao)) > 0.75 || boca - dot(x.p, direcao) < BORDA) continue;
    if (x.enterrado) {
      const r = raiosPai.raio(x.p, x.n, 20);
      if (r) paredes.push({ mm: r.t, p: x.p });
    } else {
      const q = [0, 1, 2].map((e) => x.p[e] + x.n[e] * (x.vao + 1e-3));
      const r = raiosPai.raio(q, x.n, 20);
      if (r && r.sai) paredes.push({ mm: r.t, p: x.p });
    }
  }
  const fina = paredes.filter((x) => x.mm < PAREDE + FOLGA); // o buraco ainda tira a folga
  const m = {
    direcao, prende, fundo, area: l.length * area,
    parede: paredes.length ? naPosicao(paredes.map((x) => x.mm), 0.03) : null,
    areaFina: fina.length * area,
    pontoFino: fina.length ? fina.reduce((a, b) => (b.mm < a.mm ? b : a)).p : null,
    ponto: meio(l),
    vao: naPosicao(l.map((x) => x.vao), 0.5), // já encaixada: a folga que existe
  };
  m.conselho = conselho(m); // vai pronto para a tela (o painel não carrega este arquivo)
  return m;
}

const AREA_DE_ENCAIXE = 20; // mm²

/** O que o app aconselha para um encontro medido. */
export function conselho(e) {
  if (e.area < AREA_DE_ENCAIXE) return 'colar'; // um toque aqui e outro ali não seguram peça
  if (e.prende > PRENDE && e.fundo >= FUNDO_MINIMO) return 'presa';
  if (e.fundo >= FUNDO_MINIMO) return 'formato';
  return e.area >= 40 ? 'pino' : 'colar';
}

/**
 * Os encontros entre as peças da malha. Não muda nada.
 * Devolve { pecas: [{ objeto, parte, nome, aberta }], montagem: true|false (mediu na posição de
 * montagem do 3MF), encontros: [{ a, b (índices em pecas), filho, tipo: 'atravessa' |
 * 'encosta' | 'dentro', certeza, medidas: { [filho]: {…} } }] } do maior para o menor;
 * soltas: índices das peças que não tocam em nenhuma outra; partesSoltas: [{ nome, lado }],
 * pedaços soltos dentro de uma peça (soltas.js). comPino: o encontro já ganhou pino.
 */
export function acharEncontros(malha, { aoProgresso = null, amostrasPorPeca = AMOSTRAS } = {}) {
  const volta = posicoesDeMontagem(malha);
  const pecas = pecasDaMalha(malha, volta);
  const pares = [];
  for (let i = 0; i < pecas.length; i++) {
    for (let j = i + 1; j < pecas.length; j++) {
      const A = pecas[i], B = pecas[j];
      if ([0, 1, 2].every((e) => A.min[e] <= B.max[e] + PERTO && B.min[e] <= A.max[e] + PERTO)) pares.push([i, j]);
    }
  }
  // poucas grades por vez na memória (modo leve); os pares vêm em ordem, então quase sempre basta
  const grades = new Map();
  const raiosDe = (i) => {
    let g = grades.get(i);
    if (g) grades.delete(i);
    else {
      g = new Raios(malha, pecas[i]);
      if (grades.size >= 3) grades.delete(grades.keys().next().value);
    }
    grades.set(i, g);
    return g;
  };
  const encontros = [];
  pares.forEach(([i, j], k) => {
    if (aoProgresso) aoProgresso(k / pares.length);
    const A = pecas[i], B = pecas[j];
    const lo = [0, 1, 2].map((e) => Math.max(A.min[e], B.min[e]) - PERTO), hi = [0, 1, 2].map((e) => Math.min(A.max[e], B.max[e]) + PERTO);
    const sa = amostras(malha, A, lo, hi, amostrasPorPeca), sb = amostras(malha, B, lo, hi, amostrasPorPeca);
    const la = noEncontro(sa.lista, raiosDe(j)), lb = noEncontro(sb.lista, raiosDe(i));
    const areaA = la.length * sa.area, areaB = lb.length * sb.area;
    if (Math.max(areaA, areaB) < AREA_MINIMA || la.length + lb.length < 4) return;
    const ea = estufado(la), eb = estufado(lb);
    const claro = Math.abs(ea - eb) > Math.max(0.3, 0.15 * Math.max(Math.abs(ea), Math.abs(eb)));
    let filho = claro ? (ea > eb ? i : j) : (tamanho(A) <= tamanho(B) ? i : j);
    if (!la.length) filho = j; else if (!lb.length) filho = i;
    const medidas = {};
    if (la.length) medidas[i] = medirEncaixe(la, sa.area, raiosDe(j));
    if (lb.length) medidas[j] = medirEncaixe(lb, sb.area, raiosDe(i));
    const enterrada = (l) => l.filter((x) => x.enterrado).length;
    const inteira = (l, s, q) => s.lista.length && enterrada(l) >= 0.98 * s.lista.length && [0, 1, 2].every((e) => q.min[e] >= lo[e] && q.max[e] <= hi[e]);
    let tipo = enterrada(la) + enterrada(lb) >= 8 && Math.max(...Object.values(medidas).map((m) => m.fundo)) > PERTO ? 'atravessa' : 'encosta';
    if (inteira(la, sa, A)) { tipo = 'dentro'; filho = i; } else if (inteira(lb, sb, B)) { tipo = 'dentro'; filho = j; }
    const comPino = malha.objetos.some((o) => o.pino && o.pino.entre.includes(A.nome) && o.pino.entre.includes(B.nome));
    encontros.push({ a: i, b: j, filho, tipo, certeza: claro, medidas, ...(comPino ? { comPino } : {}) });
  });
  if (aoProgresso) aoProgresso(1);
  encontros.sort((x, y) => y.medidas[y.filho].area - x.medidas[x.filho].area);
  const tocadas = new Set(encontros.flatMap((e) => [e.a, e.b]));
  const soltas = pecas.map((_, i) => i).filter((i) => !tocadas.has(i));
  const partesSoltas = acharSoltas(malha).map(({ nome, lado }) => ({ nome, lado }));
  return { pecas: pecas.map((p) => ({ objeto: p.objeto, parte: p.parte, nome: p.nome, aberta: aberta(malha, p) })), montagem: !!volta, volta, encontros, soltas, partesSoltas };
}
