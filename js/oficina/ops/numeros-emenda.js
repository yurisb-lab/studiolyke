// Número gravado nas emendas (etapa 2.4b).
//
// Depois do "Caber na A1", cada emenda (as duas faces que se colam) ganha o par dos
// números das partes, "2-3", gravado 0,4 mm para dentro nas DUAS faces, no mesmo
// lugar: na hora de montar, é só juntar as faces com o mesmo número. O texto lê certo
// olhando cada face de fora (numa face ele sai espelhado em relação à outra, como deve).
//
// Como: as faces cortadas são as tampas planas que o corte fez (triângulos sem pintura
// em cima do plano). Para cada emenda, procura um lugar dentro das duas faces, longe
// da borda e dos rasgos dos conectores (parede de 1,2 mm), com o maior número que
// cabe (de 8 a 4 mm de altura). A tampa é refeita com o contorno dos algarismos como
// furos (as mesmas bordas de antes: a malha continua fechada), cada algarismo ganha
// parede e fundo (as células da grade de sete traços, nucleo/algarismos.js) e o miolo
// do 0, 6, 8, 9 e 4 vira uma ilha da tampa. Sem operações booleanas.
//
// Nas partes do boneco que têm par (7.1c), o número leva a letra do lado: "2-3E" (esquerdo)
// ou "2-3d" (direito); se não couber, tenta só a letra e depois só o número.
//
// Também mede o mapa de montagem: que partes se colam, com quantos conectores.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { todasAsPartes } from '../../base/projeto.js';
import { corSimples } from '../../base/pintura.js';
import { biblioteca } from '../../base/bibliotecas.js';
import { membranaPlanaComFuros, baseDoPlano } from '../nucleo/membrana.js';
import { celulasDoAlgarismo, gradeDoAlgarismo } from '../nucleo/algarismos.js';
import { novoTrabalho, coord, criarVertice } from './recortar.js';
import { novoLado, medidasDoBiscoito } from './conectores.js';
import { PAREDE } from '../padroes.js';

export const PROFUNDIDADE_NUMERO = 0.4; // mm para dentro
export const ALTURAS_NUMERO = [8, 7, 6, 5, 4]; // mm, da maior para a menor
const FOLGA_TEXTO = 0.6; // mm de tampa em volta do texto, dentro do retângulo dele
const NO_PLANO = 0.05; // mm: a tampa pode estar um tiquinho fora (o corte anda se não fechar)
const K = 2 ** 26;

/** Medidas do texto de altura H: traço, largura do algarismo, do traço "-" e o vão. */
export function medidasDoNumero(H) {
  const s = Math.min(1.2, Math.max(0.8, Math.round(H * 1.5) / 10));
  return { H, s, L: H * 0.6, Ld: H * 0.45, vao: s };
}

/** Largura do texto (algarismos, "E", "D" e "-") na altura H. */
export function larguraDoTexto(texto, H) {
  const md = medidasDoNumero(H);
  let w = 0;
  for (const ch of texto) w += ch === '-' ? md.Ld : md.L;
  return w + md.vao * (texto.length - 1);
}

/**
 * Os algarismos do texto, centrados em (0, 0): [{ xs, ys, cheia }] (a grade de cada um).
 */
export function gradesDoTexto(texto, H) {
  const md = medidasDoNumero(H);
  let x = -larguraDoTexto(texto, H) / 2;
  const r = [];
  for (const ch of texto) {
    const L = ch === '-' ? md.Ld : md.L;
    const g = gradeDoAlgarismo(x, -H / 2, L, H, md.s);
    r.push({ ...g, cheia: celulasDoAlgarismo(ch) });
    x += L + md.vao;
  }
  return r;
}

/**
 * Bordas de uma grade cheia, com o cheio à esquerda (anti-horário por fora): lacosS de
 * cantos [i, j]. Os de área positiva são o contorno; os de área negativa, as ilhas.
 */
export function bordasDaGrade(g) {
  const nx = g.xs.length - 1, ny = g.ys.length - 1;
  const prox = new Map();
  const chave = (i, j) => i * 64 + j;
  const lado = (a, b) => {
    const k = chave(...a);
    if (prox.has(k)) throw new Error('grade com canto tocando');
    prox.set(k, b);
  };
  for (let r = 0; r < ny; r++) {
    for (let c = 0; c < nx; c++) {
      if (!g.cheia(r, c)) continue;
      if (!g.cheia(r - 1, c)) lado([c, r], [c + 1, r]);
      if (!g.cheia(r, c + 1)) lado([c + 1, r], [c + 1, r + 1]);
      if (!g.cheia(r + 1, c)) lado([c + 1, r + 1], [c, r + 1]);
      if (!g.cheia(r, c - 1)) lado([c, r + 1], [c, r]);
    }
  }
  const lacos = [];
  const usado = new Set();
  for (const [k0, primeiro] of prox) {
    if (usado.has(k0)) continue;
    const laco = [];
    let k = k0, p = [Math.floor(k0 / 64), k0 % 64];
    while (!usado.has(k)) {
      usado.add(k);
      laco.push(p);
      p = prox.get(k);
      k = chave(...p);
    }
    if (k !== k0) throw new Error('laço aberto');
    // tira os cantos no meio de uma reta (a borda continua passando por eles: ver abaixo)
    let area = 0;
    for (let i = 0; i < laco.length; i++) {
      const a = laco[i], b = laco[(i + 1) % laco.length];
      area += g.xs[a[0]] * g.ys[b[1]] - g.xs[b[0]] * g.ys[a[1]];
    }
    lacos.push({ cantos: laco, area: area / 2 });
    void primeiro;
  }
  return lacos;
}

// ---------------------------------------------------------------------------
// as faces cortadas

/**
 * Triângulos de tampa do objeto no plano (n, off), separados pelo lado para onde olham
 * (+1: para +n; −1: para −n). Só os sem pintura, deitados no plano.
 */
function tampasNoPlano(m, o, n, off, outros = []) {
  const p = m.posicoes, idx = m.indices, cor = m.pinturaCor;
  const r = { 1: [], [-1]: [] };
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const da = p[a] * n[0] + p[a + 1] * n[1] + p[a + 2] * n[2] - off;
    if (Math.abs(da) > NO_PLANO) continue;
    const db = p[b] * n[0] + p[b + 1] * n[1] + p[b + 2] * n[2] - off;
    const dc = p[c] * n[0] + p[c + 1] * n[1] + p[c + 2] * n[2] - off;
    if (Math.abs(db - da) > 1e-5 || Math.abs(dc - da) > 1e-5) continue;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (!(l > 0)) continue;
    const d = (nx * n[0] + ny * n[1] + nz * n[2]) / l;
    if (Math.abs(d) < 0.9999) continue;
    if (cor && corSimples(cor, t) !== 0) continue;
    // na reta onde dois cortes se cruzam ficam triângulos sem área (os três cantos nos
    // dois planos): a "normal" deles é só arredondamento, não são de face nenhuma
    if (outros.some((q) => [a, b, c].every((i) => Math.abs(p[i] * q.n[0] + p[i + 1] * q.n[1] + p[i + 2] * q.n[2] - q.off) < 1e-3))) continue;
    r[d > 0 ? 1 : -1].push(t);
  }
  return r;
}

const area2d = (xy) => {
  let a = 0;
  for (let i = 0, k = xy.length / 2, j = k - 1; i < k; j = i++) a += xy[j * 2] * xy[i * 2 + 1] - xy[i * 2] * xy[j * 2 + 1];
  return a / 2;
};

function dentroDe(xy, x, y) {
  let d = false;
  for (let i = 0, k = xy.length / 2, j = k - 1; i < k; j = i++) {
    const xi = xy[i * 2], yi = xy[i * 2 + 1], xj = xy[j * 2], yj = xy[j * 2 + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}

/**
 * Laços da borda de uma região de triângulos (ids e xy na base do plano), ou null. O
 * próximo lado de borda gira em volta do vértice por dentro da região, para a borda que
 * encosta nela mesma num canto não se perder.
 */
function lacosDaRegiao(idx, lista, xyDe) {
  const deLado = new Map(); // a*K+b -> c (o terceiro canto do triângulo)
  for (const t of lista) for (let e = 0; e < 3; e++) deLado.set(idx[t * 3 + e] * K + idx[t * 3 + (e + 1) % 3], idx[t * 3 + (e + 2) % 3]);
  const borda = [];
  for (const k of deLado.keys()) {
    const a = Math.floor(k / K), b = k - a * K;
    if (!deLado.has(b * K + a)) borda.push(k);
  }
  const proximo = (k) => {
    const b = k % K;
    let c = deLado.get(k);
    for (let guarda = 0; guarda < 4096; guarda++) {
      const volta = c * K + b;
      if (!deLado.has(volta)) return b * K + c;
      c = deLado.get(volta);
    }
    return -1;
  };
  const lacos = [];
  const usado = new Set();
  for (const k0 of borda) {
    if (usado.has(k0)) continue;
    const ids = [];
    let k = k0;
    while (!usado.has(k)) {
      usado.add(k);
      ids.push(Math.floor(k / K));
      k = proximo(k);
      if (k < 0) return null;
    }
    if (k !== k0) return null;
    const xy = xyDe(ids);
    lacos.push({ ids, xy, area: area2d(xy) });
  }
  return lacos;
}

/**
 * As faces (regiões ligadas) de uma lista de triângulos de tampa: [{ fora, furos, tris,
 * caixa, off }] com os lacosS { ids, xy } na base do plano. null se a borda for estranha
 * (um canto com duas saídas).
 */
function facesDasTampas(m, tris, lado, base, n) {
  const idx = m.indices, p = m.posicoes;
  // pedaços ligados pelas arestas
  const pai = new Int32Array(tris.length).map((_, i) => i);
  const raiz = (i) => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
  const dono = new Map();
  tris.forEach((t, i) => {
    for (let e = 0; e < 3; e++) {
      const a = idx[t * 3 + e], b = idx[t * 3 + (e + 1) % 3];
      const k = a < b ? a * K + b : b * K + a;
      const j = dono.get(k);
      if (j === undefined) dono.set(k, i); else { const ra = raiz(i), rb = raiz(j); if (ra !== rb) pai[ra] = rb; }
    }
  });
  const grupos = new Map();
  tris.forEach((t, i) => { const r = raiz(i); if (!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(t); });
  const xyDe = (ids) => {
    const xy = new Float64Array(ids.length * 2);
    ids.forEach((v, i) => {
      const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
      xy[i * 2] = x * base.u[0] + y * base.u[1] + z * base.u[2];
      xy[i * 2 + 1] = x * base.v[0] + y * base.v[1] + z * base.v[2];
    });
    return xy;
  };
  const faces = [];
  for (const lista of grupos.values()) {
    const lacos = lacosDaRegiao(idx, lista, xyDe);
    if (!lacos) continue;
    // o de fora anda no mesmo sentido dos triângulos (lado), os furos no contrário
    const fora = lacos.filter((l) => Math.sign(l.area) === lado);
    if (fora.length !== 1) continue; // face esquisita: fica sem número
    const furos = lacos.filter((l) => Math.sign(l.area) !== lado);
    const f = fora[0];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < f.xy.length; i += 2) { x0 = Math.min(x0, f.xy[i]); x1 = Math.max(x1, f.xy[i]); y0 = Math.min(y0, f.xy[i + 1]); y1 = Math.max(y1, f.xy[i + 1]); }
    let off = 0;
    for (const v of f.ids) off += p[v * 3] * n[0] + p[v * 3 + 1] * n[1] + p[v * 3 + 2] * n[2];
    faces.push({ fora: f, furos, tris: lista, caixa: [x0, y0, x1, y1], off: off / f.ids.length, area: Math.abs(f.area) - furos.reduce((s, h) => s + Math.abs(h.area), 0) });
  }
  return faces;
}

const naFace = (F, x, y) => dentroDe(F.fora.xy, x, y) && !F.furos.some((h) => dentroDe(h.xy, x, y));

/** Distância do ponto até o laço (xy). */
function distanciaDoLaco(xy, x, y) {
  let dm = Infinity;
  const k = xy.length / 2;
  for (let i = 0, j = k - 1; i < k; j = i++) {
    const ax = xy[j * 2], ay = xy[j * 2 + 1], bx = xy[i * 2] - ax, by = xy[i * 2 + 1] - ay;
    const l2 = bx * bx + by * by;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / l2)) : 0;
    const d = Math.hypot(ax + bx * t - x, ay + by * t - y);
    if (d < dm) dm = d;
  }
  return dm;
}

/** Distância do ponto até a borda mais perto (contorno e furos) da face. */
function distanciaBorda(F, x, y) {
  let dm = Infinity;
  for (const l of [F.fora, ...F.furos]) dm = Math.min(dm, distanciaDoLaco(l.xy, x, y));
  return dm;
}

/** Algum lado da face entra no retângulo (centro c, eixos dx/dy, meias medidas hx, hy)? */
function bordaNoRetangulo(F, cx, cy, dx, dy, hx, hy) {
  for (const l of [F.fora, ...F.furos]) {
    const xy = l.xy, k = xy.length / 2;
    let px = 0, py = 0;
    for (let i = 0; i <= k; i++) {
      const ii = i % k;
      const rx = xy[ii * 2] - cx, ry = xy[ii * 2 + 1] - cy;
      const x = rx * dx[0] + ry * dx[1], y = rx * dy[0] + ry * dy[1];
      if (i > 0 && cortaRetangulo(px, py, x, y, hx, hy)) return true;
      px = x; py = y;
    }
  }
  return false;
}

/** O segmento (x0, y0)–(x1, y1) passa pelo retângulo [−hx, hx] × [−hy, hy]? (Liang–Barsky) */
function cortaRetangulo(x0, y0, x1, y1, hx, hy) {
  const ddx = x1 - x0, ddy = y1 - y0;
  let t0 = 0, t1 = 1;
  const p = [-ddx, ddx, -ddy, ddy], q = [x0 + hx, hx - x0, y0 + hy, hy - y0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; continue; }
    const r = q[i] / p[i];
    if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

/**
 * Lugar para o texto dentro das duas faces (A e B, no mesmo plano): { x, y, ang, H } com
 * a maior altura que cabe (parede de 1,2 mm em volta), ou null.
 */
export function lugarDoNumero(A, B, texto) {
  const x0 = Math.max(A.caixa[0], B.caixa[0]), y0 = Math.max(A.caixa[1], B.caixa[1]);
  const x1 = Math.min(A.caixa[2], B.caixa[2]), y1 = Math.min(A.caixa[3], B.caixa[3]);
  const hMin = ALTURAS_NUMERO[ALTURAS_NUMERO.length - 1];
  if (x1 - x0 < hMin + 2 * PAREDE || y1 - y0 < hMin + 2 * PAREDE) return null;
  const passo = Math.max(0.4, Math.min(3, Math.min(x1 - x0, y1 - y0) / 30));
  const cand = [];
  for (let y = y0 + passo / 2; y < y1; y += passo) {
    for (let x = x0 + passo / 2; x < x1; x += passo) {
      if (!naFace(A, x, y) || !naFace(B, x, y)) continue;
      const d = Math.min(distanciaBorda(A, x, y), distanciaBorda(B, x, y));
      if (d >= hMin / 2 + PAREDE) cand.push({ x, y, d });
    }
  }
  if (!cand.length) return null;
  cand.sort((a, b) => b.d - a.d);
  // direções: a comprida da área livre, a de lado e as da base
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (const c of cand) { sx += c.x; sy += c.y; }
  sx /= cand.length; sy /= cand.length;
  for (const c of cand) { sxx += (c.x - sx) ** 2; syy += (c.y - sy) ** 2; sxy += (c.x - sx) * (c.y - sy); }
  // a direção comprida só vale se a área livre for mesmo comprida; senão, reto na base
  const principal = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const comprida = Math.hypot(sxx - syy, 2 * sxy) / Math.max(1e-9, sxx + syy) > 0.25;
  const angulos = comprida ? [principal, principal + Math.PI / 2, 0, Math.PI / 2] : [0, Math.PI / 2];
  const topo = cand.slice(0, 60);
  for (const H of ALTURAS_NUMERO) {
    const hx = larguraDoTexto(texto, H) / 2 + PAREDE, hy = H / 2 + PAREDE;
    for (const c of topo) {
      if (c.d < hy) break;
      for (const ang of angulos) {
        const dx = [Math.cos(ang), Math.sin(ang)], dy = [-Math.sin(ang), Math.cos(ang)];
        if (bordaNoRetangulo(A, c.x, c.y, dx, dy, hx, hy) || bordaNoRetangulo(B, c.x, c.y, dx, dy, hx, hy)) continue;
        return { x: c.x, y: c.y, ang, H };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// a gravação numa face

/**
 * Refaz a tampa da face F (lado: para onde ela olha, ±1 em n) com o texto gravado.
 * Devolve a lista de triângulos novos [a, b, c, …] (vértices do trab) ou null.
 */
function gravarNaFace(m, trab, F, lado, base, n, textos, earcut) {
  const fundo = -lado * PROFUNDIDADE_NUMERO; // para dentro da peça
  const novos = [];
  const furos = []; // o retângulo de cada texto: um furo na tampa
  for (const { lugar, texto } of textos) {
    const r = gradeDoTexto(texto, lugar.H, FOLGA_TEXTO);
    const { x: cx, y: cy, ang } = lugar;
    // eixos do texto no plano: lê certo olhando a face de fora (o lado dela). Com isso,
    // no texto, a volta anti-horária já olha para fora nas duas faces.
    const dx = [Math.cos(ang) * lado, Math.sin(ang) * lado], dy = [-Math.sin(ang), Math.cos(ang)];
    const ponto = (gx, gy, D) => {
      const x = cx + gx * dx[0] + gy * dy[0], y = cy + gx * dx[1] + gy * dy[1];
      const h = F.off + D;
      return [n[0] * h + base.u[0] * x + base.v[0] * y, n[1] * h + base.u[1] * x + base.v[1] * y, n[2] * h + base.u[2] * x + base.v[2] * y];
    };
    const topo = new Map(), baixo = new Map();
    const vert = (mapa, i, j, D) => {
      const k = i * 4096 + j;
      let id = mapa.get(k);
      if (id === undefined) { const P = ponto(r.xs[i], r.ys[j], D); id = criarVertice(trab, P[0], P[1], P[2], false); mapa.set(k, id); }
      return id;
    };
    const T = (i, j) => vert(topo, i, j, 0), B = (i, j) => vert(baixo, i, j, fundo);
    const nx = r.xs.length - 1, ny = r.ys.length - 1;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const cantos = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        if (r.cheia(i, j)) {
          // fundo do algarismo
          const q = cantos.map(([a, b]) => B(a, b));
          novos.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          continue;
        }
        // em cima (a tampa dentro do retângulo) e a parede para cada vizinho cheio
        const q = cantos.map(([a, b]) => T(a, b));
        novos.push(q[0], q[1], q[2], q[0], q[2], q[3]);
        const vizinhos = [[i, j - 1], [i + 1, j], [i, j + 1], [i - 1, j]];
        for (let e = 0; e < 4; e++) {
          if (!r.cheia(...vizinhos[e])) continue;
          const [a, b] = [cantos[e], cantos[(e + 1) % 4]];
          novos.push(T(...b), T(...a), B(...a), T(...b), B(...a), B(...b));
        }
      }
    }
    // a borda do retângulo, ao contrário (horária no texto): o furo na tampa
    const borda = [];
    for (let j = 0; j < ny; j++) borda.push(T(0, j));
    for (let i = 0; i < nx; i++) borda.push(T(i, ny));
    for (let j = ny; j > 0; j--) borda.push(T(nx, j));
    for (let i = nx; i > 0; i--) borda.push(T(i, 0));
    furos.push(borda);
  }
  const ptsDe = (ids) => {
    const P = new Float64Array(ids.length * 3);
    ids.forEach((id, i) => { P[i * 3] = coord(trab, id, 0); P[i * 3 + 1] = coord(trab, id, 1); P[i * 3 + 2] = coord(trab, id, 2); });
    return P;
  };
  // a tampa refeita com os retângulos como furos: a face inteira (com os rasgos de
  // antes) ou, se a borda dela for esquisita, só os triângulos em volta do texto
  const preencher = (lacosIds) => {
    const lacos = lacosIds.map((ids) => semAlinhados(ids, trab));
    if (lacos.some((l) => !l)) return null;
    const mem = membranaPlanaComFuros(lacos.map((l) => ptsDe(l.fica)), earcut, n, 0);
    if (!mem) return null;
    const ids = lacos.flatMap((l) => l.fica);
    return devolverAlinhados(Array.from(mem.tris, (i) => ids[i]), lacos);
  };
  let tirar = F.tris;
  let tampa = preencher([F.fora.ids, ...F.furos.map((h) => h.ids), ...furos]);
  if (!tampa) {
    const perto = triangulosPerto(m, F.tris, base, textos.map(({ lugar, texto }) => retanguloDoTexto(lugar, texto, FOLGA_TEXTO + 0.3)));
    const lacos = lacosDaRegiao(m.indices, perto, (ids) => xyDosVertices(m, ids, base));
    const fora = lacos && lacos.filter((l) => Math.sign(l.area) === lado);
    if (!fora || fora.length !== 1) return null;
    tampa = preencher([fora[0].ids, ...lacos.filter((l) => l !== fora[0]).map((l) => l.ids), ...furos]);
    tirar = perto;
  }
  if (!tampa) return null;
  for (const x of tampa) novos.push(x);
  return { novos, tirar };
}

/**
 * A grade do texto inteiro (centrado em 0, 0) com uma folga em volta: as bordas xs e ys
 * (as dos algarismos, todos com as mesmas linhas) e cheia(i, j) para cada célula.
 */
export function gradeDoTexto(texto, H, folga) {
  const gs = gradesDoTexto(texto, H);
  const W = larguraDoTexto(texto, H);
  const xs = [-W / 2 - folga], col = [];
  gs.forEach((g, k) => {
    // o vão antes do algarismo (ou a folga, no primeiro)
    col.push(null);
    for (let c = 0; c < 3; c++) {
      if (c === 0) xs.push(g.xs[0]);
      xs.push(g.xs[c + 1]);
      col.push([k, c]);
    }
  });
  xs.push(W / 2 + folga);
  col.push(null);
  // linhas: a folga embaixo, as 5 dos algarismos, a folga em cima
  const ys = [-H / 2 - folga, ...gs[0].ys, H / 2 + folga];
  const cheia = (i, j) => {
    const c = col[i], r = j - 1;
    if (!c || r < 0 || r > 4) return false;
    return gs[c[0]].cheia(r, c[1]);
  };
  return { xs, ys, cheia };
}

/** Retângulo do texto (com folga): { cx, cy, dx, dy, hx, hy } na base do plano. */
function retanguloDoTexto(lugar, texto, folga) {
  return {
    cx: lugar.x, cy: lugar.y, dx: [Math.cos(lugar.ang), Math.sin(lugar.ang)], dy: [-Math.sin(lugar.ang), Math.cos(lugar.ang)],
    hx: larguraDoTexto(texto, lugar.H) / 2 + folga, hy: lugar.H / 2 + folga,
  };
}

function xyDosVertices(m, ids, base) {
  const p = m.posicoes, xy = new Float64Array(ids.length * 2);
  ids.forEach((v, i) => {
    xy[i * 2] = p[v * 3] * base.u[0] + p[v * 3 + 1] * base.u[1] + p[v * 3 + 2] * base.u[2];
    xy[i * 2 + 1] = p[v * 3] * base.v[0] + p[v * 3 + 1] * base.v[1] + p[v * 3 + 2] * base.v[2];
  });
  return xy;
}

/** Os triângulos da lista que encostam em algum dos retângulos. */
function triangulosPerto(m, tris, base, rets) {
  const idx = m.indices;
  return tris.filter((t) => {
    const xy = xyDosVertices(m, [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]], base);
    return rets.some((r) => {
      const q = [0, 1, 2].map((i) => {
        const x = xy[i * 2] - r.cx, y = xy[i * 2 + 1] - r.cy;
        return [x * r.dx[0] + y * r.dx[1], x * r.dy[0] + y * r.dy[1]];
      });
      if (q.some(([x, y]) => Math.abs(x) <= r.hx && Math.abs(y) <= r.hy)) return true;
      for (let i = 0; i < 3; i++) if (cortaRetangulo(q[i][0], q[i][1], q[(i + 1) % 3][0], q[(i + 1) % 3][1], r.hx, r.hy)) return true;
      // o retângulo inteiro dentro do triângulo
      const s = (a, b) => (b[0] - a[0]) * (0 - a[1]) - (b[1] - a[1]) * (0 - a[0]);
      const s0 = s(q[0], q[1]), s1 = s(q[1], q[2]), s2 = s(q[2], q[0]);
      return (s0 > 0 && s1 > 0 && s2 > 0) || (s0 < 0 && s1 < 0 && s2 < 0);
    });
  });
}

/**
 * Tira os pontos alinhados do laço (no meio de uma reta): o earcut pula esses pontos e,
 * perto da ponte para um furo, ainda pode usar um deles noutro triângulo. Devolve o
 * laço sem eles e, para cada lado a -> b que ficou, os pontos tirados no meio.
 */
function semAlinhados(ids, trab) {
  const P = (v) => [coord(trab, v, 0), coord(trab, v, 1), coord(trab, v, 2)];
  const n = ids.length;
  const pts = ids.map(P);
  const alinhado = ids.map((_, i) => {
    const A = pts[(i + n - 1) % n], B = pts[(i + 1) % n], Q = pts[i];
    const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [Q[0] - A[0], Q[1] - A[1], Q[2] - A[2]];
    const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    if (!(l2 > 0)) return false;
    const t = (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / l2;
    return t > 0 && t < 1 && Math.hypot(w[0] - d[0] * t, w[1] - d[1] * t, w[2] - d[2] * t) < 1e-6;
  });
  const inicio = alinhado.indexOf(false);
  if (inicio < 0) return null;
  const fica = [], meio = new Map();
  let ultimo = -1;
  for (let k = 0; k < n; k++) {
    const i = (inicio + k) % n;
    if (alinhado[i]) { meio.get(ultimo).push(ids[i]); continue; }
    fica.push(ids[i]);
    ultimo = ids[i];
    meio.set(ultimo, []);
  }
  if (fica.length < 3) return null;
  return { fica, meio };
}

/**
 * Volta os pontos tirados: o triângulo com o lado a -> b vira um leque por eles (um lado
 * por vez: um triângulo de canto pode ter dois lados com pontos).
 */
function devolverAlinhados(tris, lacos) {
  const pendentes = [];
  for (const { fica, meio } of lacos) {
    for (let i = 0; i < fica.length; i++) {
      const a = fica[i], c = meio.get(a);
      if (c.length) pendentes.push([a, fica[(i + 1) % fica.length], c]);
    }
  }
  let atual = tris;
  for (let volta = 0; pendentes.length && volta < 4; volta++) {
    const lado = new Map();
    for (let k = 0; k < atual.length; k += 3) for (let q = 0; q < 3; q++) lado.set(atual[k + q] * K + atual[k + (q + 1) % 3], k);
    const trocar = new Map();
    const resto = [];
    for (const p of pendentes) {
      const k = lado.get(p[0] * K + p[1]);
      if (k === undefined) return null;
      if (trocar.has(k)) resto.push(p); else trocar.set(k, p);
    }
    const r = [];
    for (let k = 0; k < atual.length; k += 3) {
      if (!trocar.has(k)) { r.push(atual[k], atual[k + 1], atual[k + 2]); continue; }
      const [a, b, c] = trocar.get(k);
      const t = [atual[k], atual[k + 1], atual[k + 2]];
      const q = t.findIndex((x, j) => x === a && t[(j + 1) % 3] === b);
      const o = t[(q + 2) % 3];
      const cadeia = [a, ...c, b];
      for (let j = 0; j + 1 < cadeia.length; j++) r.push(cadeia[j], cadeia[j + 1], o);
    }
    atual = r;
    pendentes.length = 0;
    pendentes.push(...resto);
  }
  return pendentes.length ? null : atual;
}

// ---------------------------------------------------------------------------

/** As duas pernas podem ser cortadas no mesmo plano (boneco, 7.1b). */
const mesmoPlano = (a, b) => {
  const d = a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2];
  return Math.abs(d) > 0.999999 && Math.abs(a.off - Math.sign(d) * b.off) < 1e-2;
};

/**
 * Grava o número nas emendas e mede o mapa de montagem.
 * grupos: [[índices dos objetos na ordem dos números]] (cada peça dividida).
 * planos: [{ n, off }] (os do corte). conectores: [{ tipo, x, y, plano }] (na base do plano).
 * ladoDe(objeto): 'E', 'D' ou '' (a parte do boneco e o lado dela).
 * gravar: false só mede o mapa. montar: a função que remonta a malha (a do corte).
 * Devolve { emendas: [[{ a, b, biscoitos, pinos, imas, fios, letra, texto, gravado, altura }]] (por grupo), semLugar }.
 */
export function gravarEmendas(m, grupos, planos, conectores, { gravar = true, montar, ladoDe = null } = {}) {
  const earcut = biblioteca('earcut');
  const trab = novoTrabalho(m);
  const emendas = grupos.map(() => new Map());
  const trocas = new Map(); // parte (de todasAsPartes) -> { tirar: Set(t), novos: [] }
  const porFace = new Map(); // face -> { n, base, textos: [{ lugar, texto }], emendas }
  const todos = []; // os pares de faces que se colam: { ip, A, B, e }
  let semLugar = 0;
  planos.forEach((pl, ip) => {
    const n = pl.n, base = baseDoPlano(n);
    grupos.forEach((lista, ig) => {
      // as faces de cada parte neste plano
      const faces = [];
      lista.forEach((io, k) => {
        const o = m.objetos[io];
        const tampas = tampasNoPlano(m, o, n, pl.off, planos.filter((q) => q !== pl && !mesmoPlano(q, pl)));
        for (const lado of [1, -1]) {
          if (!tampas[lado].length) continue;
          const fs = facesDasTampas(m, tampas[lado], lado, base, n);
          for (const F of fs || []) faces.push({ ...F, io, numero: k + 1, lado });
        }
      });
      // pares que se colam: lados contrários, caixas que se cruzam
      const pares = [];
      for (const A of faces) {
        if (A.lado !== 1) continue;
        for (const B of faces) {
          if (B.lado !== -1 || B.io === A.io) continue;
          const x0 = Math.max(A.caixa[0], B.caixa[0]), y0 = Math.max(A.caixa[1], B.caixa[1]);
          const x1 = Math.min(A.caixa[2], B.caixa[2]), y1 = Math.min(A.caixa[3], B.caixa[3]);
          if (x1 - x0 <= 0.1 || y1 - y0 <= 0.1) continue;
          // uma amostra dentro das duas
          let junto = false;
          const p = Math.max((x1 - x0) / 12, (y1 - y0) / 12);
          for (let y = y0 + p / 2; y < y1 && !junto; y += p) for (let x = x0 + p / 2; x < x1 && !junto; x += p) if (dentroDe(A.fora.xy, x, y) && dentroDe(B.fora.xy, x, y)) junto = true;
          if (junto) pares.push({ A, B });
        }
      }
      for (const { A, B } of pares) {
        const a = Math.min(A.numero, B.numero), b = Math.max(A.numero, B.numero);
        const chave = `${a}-${b}`;
        const e = emendas[ig].get(chave) || { a, b, biscoitos: 0, pinos: 0, imas: 0, fios: 0, gravado: false, altura: 0, pares: [], conectores: [] };
        if (ladoDe) e.letra = ladoDe(m.objetos[A.io]) || ladoDe(m.objetos[B.io]) || '';
        e.pares.push({ A, B, n, base, ip });
        todos.push({ ip, A, B, e });
        emendas[ig].set(chave, e);
      }
    });
  });
  // cada conector conta na emenda mais perto dele (no mesmo plano): o rasgo na beirada
  // da face fica fora do contorno dela, como um dente
  const longe = (F, x, y) => (dentroDe(F.fora.xy, x, y) ? 0 : distanciaDoLaco(F.fora.xy, x, y));
  for (const c of conectores) {
    let melhor = null, dm = 25;
    for (const par of todos) {
      if (par.ip !== c.plano) continue;
      const d = Math.max(longe(par.A, c.x, c.y), longe(par.B, c.x, c.y));
      if (d < dm) { dm = d; melhor = par; }
    }
    if (melhor) {
      if (c.tipo === 'pino') melhor.e.pinos++; else if (c.tipo === 'ima') melhor.e.imas++; else if (c.tipo === 'fio') melhor.e.fios++; else if (c.tipo === 'bola') melhor.e.bolas = 1; else if (c.tipo === 'dobradica') melhor.e.dobradicas = 1; else melhor.e.biscoitos++;
      melhor.e.conectores.push({ ...encaixeDaEmenda(c), plano: c.plano });
    }
  }
  // o número de cada emenda, no par de faces onde cabe maior
  if (gravar) {
    for (const mapa of emendas) {
      for (const [numero, e] of mapa) {
        if (e.dobradicas) continue; // (a dobradiça ocupa a face)
        let melhor = null, texto = numero;
        for (texto of e.letra ? [numero + e.letra, e.letra, numero] : [numero]) {
          for (const par of e.pares) {
            const l = lugarDoNumero(par.A, par.B, texto);
            if (l && (!melhor || l.H > melhor.l.H)) melhor = { l, par };
          }
          if (melhor) break;
        }
        if (!melhor) { semLugar++; continue; }
        e.gravado = true;
        e.texto = texto;
        e.altura = melhor.l.H;
        e.lugar = { ip: melhor.par.ip, x: melhor.l.x, y: melhor.l.y, ang: melhor.l.ang, H: melhor.l.H, L: larguraDoTexto(texto, melhor.l.H) };
        // a face pode ter mais de uma emenda (toca duas partes): junta os números dela
        for (const F of [melhor.par.A, melhor.par.B]) {
          if (!porFace.has(F)) porFace.set(F, { n: melhor.par.n, base: melhor.par.base, textos: [], emendas: [] });
          const pf = porFace.get(F);
          pf.textos.push({ lugar: melhor.l, texto });
          pf.emendas.push(e);
        }
      }
    }
    // grava face por face; se uma face falhar, a emenda dela sai das duas faces e as
    // faces que tinham essa emenda são feitas de novo sem ela
    const feitos = new Map(); // face -> triângulos novos
    for (let volta = 0; volta < 8; volta++) {
      let falhou = false;
      for (const [F, pf] of porFace) {
        const textos = pf.textos.filter((_, i) => pf.emendas[i].gravado);
        if (!textos.length) { feitos.delete(F); continue; }
        if (feitos.has(F) && feitos.get(F).n === textos.length) continue;
        const g = gravarNaFace(m, trab, F, F.lado, pf.base, pf.n, textos, earcut);
        if (g) { feitos.set(F, { n: textos.length, ...g }); continue; }
        feitos.delete(F);
        for (const e of pf.emendas) if (e.gravado) { e.gravado = false; e.altura = 0; delete e.texto; semLugar++; }
        falhou = true;
      }
      if (!falhou) break;
    }
    // por parte do objeto (a tampa é de uma parte só: a que o plano cortou)
    const partes = todasAsPartes(m);
    const parteDe = (t) => partes.findIndex(({ parte: p }) => t >= p.primeiroTriangulo && t < p.primeiroTriangulo + p.numTriangulos);
    for (const [F, { novos, tirar }] of feitos) {
      const k = parteDe(F.tris[0]);
      if (k < 0) continue;
      const tr = trocas.get(k) || { tirar: new Set(), novos: [] };
      for (const t of tirar) tr.tirar.add(t);
      for (const x of novos) tr.novos.push(x);
      trocas.set(k, tr);
    }
  }
  if (trocas.size) refazerObjetos(m, trab, trocas, montar);
  return {
    emendas: emendas.map((mapa) => [...mapa.values()].map((e) => resumoDaEmenda(e, planos)).sort((x, y) => x.a - y.a || x.b - y.b)),
    semLugar,
  };
}

/** O que fica de um conector na emenda (2.7): tipo, lugar no plano, medidas e o fundo do furo. */
function encaixeDaEmenda(c) {
  const r = { tipo: c.tipo, x: c.x, y: c.y, ang: c.ang || 0, folga: c.folga };
  if (c.tipo === 'biscoito') { r.C = c.C; r.t = c.t; r.fundo = medidasDoBiscoito(c.C, c.t, c.folga).fundo; } else if (c.tipo === 'dobradica') Object.assign(r, { r: c.r, w: c.w, a: c.a, X: c.X, Y: c.Y, dois: c.dois, entra: c.entra, rh: c.rh, fundo: c.h + 1 }); else if (c.tipo === 'ima') { r.D = c.D; r.H = c.H; r.fundo = c.h; } else { r.D = c.D; r.L = c.L; r.fundo = c.h; if (c.chato) r.chato = true; if (c.pescoco) r.pescoco = true; if (c.membro) r.membro = true; }
  return r;
}

/**
 * A emenda como vai para o objeto.montada (sem as faces): o plano onde as duas partes se
 * colam ({ n, off }, na posição de montagem), o retângulo comum das faces nesse plano
 * (na base do plano), os conectores dela e o lugar do número. A fatia de teste (2.7) usa.
 */
function resumoDaEmenda({ pares, conectores, ...e }, planos) {
  // o plano da emenda: o do par de faces com mais área junta
  let melhor = null;
  for (const par of pares) {
    const x0 = Math.max(par.A.caixa[0], par.B.caixa[0]), y0 = Math.max(par.A.caixa[1], par.B.caixa[1]);
    const x1 = Math.min(par.A.caixa[2], par.B.caixa[2]), y1 = Math.min(par.A.caixa[3], par.B.caixa[3]);
    const area = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
    // (dois cortes no mesmo plano, como os dois joelhos: fica o que tem os conectores)
    const tem = conectores.some((c) => c.plano === par.ip);
    if (!melhor || area > melhor.area + 1e-6 || (tem && !melhor.tem && area > melhor.area - 1e-6)) melhor = { par, area, tem };
  }
  if (!melhor) return e;
  const { ip, n, A } = melhor.par;
  const caixa = [Infinity, Infinity, -Infinity, -Infinity];
  for (const par of pares) {
    if (par.ip !== ip) continue;
    for (const F of [par.A, par.B]) {
      caixa[0] = Math.min(caixa[0], F.caixa[0]); caixa[1] = Math.min(caixa[1], F.caixa[1]);
      caixa[2] = Math.max(caixa[2], F.caixa[2]); caixa[3] = Math.max(caixa[3], F.caixa[3]);
    }
  }
  const r = { ...e, plano: { n: [...n], off: Number.isFinite(A.off) ? A.off : planos[ip].off }, caixa, conectores: conectores.filter((c) => c.plano === ip).map(({ plano, ...c }) => c) };
  if (r.lugar && r.lugar.ip !== ip) delete r.lugar;
  else if (r.lugar) { const { ip: _, ...l } = r.lugar; r.lugar = l; }
  return r;
}

/** Remonta a malha: nos objetos trocados, sai a tampa antiga e entra a gravada. */
function refazerObjetos(m, trab, trocas, montar) {
  const partes = todasAsPartes(m);
  const idx = m.indices;
  const porParte = new Array(partes.length);
  const cortado = new Uint8Array(m.objetos.length);
  partes.forEach(({ indiceObjeto }, k) => { if (trocas.has(k)) cortado[indiceObjeto] = 1; });
  partes.forEach(({ parte }, k) => {
    const tr = trocas.get(k);
    if (!tr) { porParte[k] = { lado: '-' }; return; }
    const t0 = parte.primeiroTriangulo, t1 = t0 + parte.numTriangulos;
    const menos = novoLado(parte.numTriangulos + tr.novos.length / 3);
    for (let t = t0; t < t1; t++) if (!tr.tirar.has(t)) menos.push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2], t, 0);
    for (let i = 0; i < tr.novos.length; i += 3) menos.push(tr.novos[i], tr.novos[i + 1], tr.novos[i + 2], -1, 0);
    porParte[k] = { lado: 'ambos', menos, mais: novoLado(1) };
  });
  montar(m, trab, porParte, cortado, [], '+');
}
