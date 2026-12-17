// Tala (etapa 2.5c): plaquinha solta colada por fora, atravessando a emenda.
//
// Para peças finas ou estreitas, onde nenhum conector cabe dentro da face cortada. A
// tala fica num lado reto da peça (de preferência o de trás), metade em cada parte:
//   rebaixada: as duas partes ganham um rebaixo do tamanho da tala (mais a folga em
//              volta e 0,1 mm de cola no fundo). Colada, a tala fica rente à peça.
//   por cima:  se a parede que sobra atrás do rebaixo ficaria com menos de 1,2 mm, a
//              tala vai por cima da superfície, sem rebaixo (o app avisa).
// O rebaixo é tirado com o manifold-3d (js/oficina/ops/booleana.js), sem perder a
// pintura. A tala sai como peça solta, impressa deitada, na cor da parte.
//
// Como acha o lugar: os trechos retos da borda da seção (no plano do corte). Para cada
// um, raios de fora para dentro conferem que a superfície é plana dos dois lados do corte
// (até 15 mm de cada lado) e medem a parede atrás. Nada perto dos conectores.
//
// Receita: tala: { espessura (mm), folga }
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { PAREDE, TALA_PADRAO } from '../padroes.js';
import { dentro, linhaDoMeio, folgaDaLinha, normalizarConector } from '../nucleo/encaixes.js';
import { novoLado } from './conectores.js';
import { coord, criarVertice } from './recortar.js';
import { paraManifold, deVolta, matrizDe, ErroBooleana } from './booleana.js';

export { TALA_PADRAO };
export const ESPESSURA_TALA = Object.freeze([1.2, 4]); // mm
export const COLA_TALA = 0.1; // mm no fundo do rebaixo
const LARGURA = [8, 30]; // mm (ao longo da borda)
const METADE = [6, 15]; // mm de cada lado do corte
const PLANA = 0.3; // mm: quanto a superfície pode fugir do plano da tala

const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** A tala da receita, ou null. */
export function talaDaReceita(p) {
  const t = p && p.tala;
  if (!t) return null;
  const e = Number(t.espessura);
  return {
    espessura: Number.isFinite(e) && e > 0 ? Math.min(ESPESSURA_TALA[1], Math.max(ESPESSURA_TALA[0], e)) : TALA_PADRAO.espessura,
    folga: Number.isFinite(t.folga) ? t.folga : null,
  };
}

/** Nome da tala (a peça solta). */
export const nomeDaTala = (t) => `Tala ${fmt(t.W)} × ${fmt(t.C)} × ${fmt(t.T)} mm`;

// ---------------------------------------------------------------------------
// trechos retos da borda

/** Trechos retos do contorno (xy = [x0, y0, …]): [{ a: [x, y], b: [x, y], len }]. */
function trechosRetos(xy, tol = 0.15) {
  const k = xy.length / 2;
  if (k < 3) return [];
  const P = (i) => [xy[((i % k) + k) % k * 2], xy[((i % k) + k) % k * 2 + 1]];
  const desvio = (i0, j) => {
    // maior distância dos pontos entre i0 e j até a reta i0 → j
    const [ax, ay] = P(i0), [bx, by] = P(j);
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
    if (l < 1e-9) return Infinity;
    let m = 0;
    for (let q = i0 + 1; q < j; q++) {
      const [x, y] = P(q);
      m = Math.max(m, Math.abs((x - ax) * dy - (y - ay) * dx) / l);
    }
    return m;
  };
  // começa num canto (onde a borda vira mais de 8°), se houver
  let ini = 0;
  for (let i = 0; i < k; i++) {
    const [ax, ay] = P(i - 1), [bx, by] = P(i), [cx, cy] = P(i + 1);
    const a1 = Math.atan2(by - ay, bx - ax), a2 = Math.atan2(cy - by, cx - bx);
    let d = Math.abs(a2 - a1);
    if (d > Math.PI) d = 2 * Math.PI - d;
    if (d > (8 * Math.PI) / 180) { ini = i; break; }
  }
  const r = [];
  let i = ini;
  while (i < ini + k) {
    let j = i + 1;
    while (j + 1 <= ini + k && desvio(i, j + 1) <= tol) j++;
    const a = P(i), b = P(j);
    r.push({ a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) });
    i = j;
  }
  return r;
}

// ---------------------------------------------------------------------------
// raios

/** Distâncias (t > 0) onde o raio o + t·d cruza os triângulos (lista de índices em L). */
function cruzamentos(trab, L, lista, o, d) {
  const ts = [];
  for (const i of lista) {
    const a = L[i * 3], b = L[i * 3 + 1], c = L[i * 3 + 2];
    const ax = coord(trab, a, 0), ay = coord(trab, a, 1), az = coord(trab, a, 2);
    const e1x = coord(trab, b, 0) - ax, e1y = coord(trab, b, 1) - ay, e1z = coord(trab, b, 2) - az;
    const e2x = coord(trab, c, 0) - ax, e2y = coord(trab, c, 1) - ay, e2z = coord(trab, c, 2) - az;
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az;
    const uu = (sx * px + sy * py + sz * pz) * inv;
    if (uu < -1e-9 || uu > 1 + 1e-9) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const vv = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
    if (vv < -1e-9 || uu + vv > 1 + 1e-9) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 1e-6) ts.push(t);
  }
  ts.sort((x, y) => x - y);
  // o mesmo ponto em dois triângulos (na aresta): conta uma vez
  const r = [];
  for (const t of ts) if (!r.length || t - r[r.length - 1] > 1e-5) r.push(t);
  return r;
}

/** Triângulos de L com algum canto a menos de "raio" do ponto c. */
function triangulosPerto(trab, L, nL, c, raio) {
  const r2 = raio * raio, lista = [];
  for (let i = 0; i < nL; i++) {
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let e = 0; e < 3; e++) {
      const v = L[i * 3 + e];
      for (let q = 0; q < 3; q++) { const x = coord(trab, v, q); if (x < lo[q]) lo[q] = x; if (x > hi[q]) hi[q] = x; }
    }
    // distância do ponto à caixa do triângulo
    let d2 = 0;
    for (let q = 0; q < 3; q++) { const x = c[q] < lo[q] ? lo[q] - c[q] : c[q] > hi[q] ? c[q] - hi[q] : 0; d2 += x * x; }
    if (d2 <= r2) lista.push(i);
  }
  return lista;
}

const distanciaAoRetangulo = (x, y, M, d, s, meiaW, fundo) => {
  // retângulo no plano: ao longo de d em ±meiaW, para dentro (−s) de 0 a fundo
  const rx = x - M[0], ry = y - M[1];
  const al = rx * d[0] + ry * d[1], pr = -(rx * s[0] + ry * s[1]);
  const da = Math.max(0, Math.abs(al) - meiaW), dp = pr < 0 ? -pr : pr > fundo ? pr - fundo : 0;
  return Math.hypot(da, dp);
};

/**
 * Onde vai a tala desta parte (a maior região da seção) e de que tamanho.
 * conectores: os desta parte (no plano). Devolve o lugar ou null (com aviso).
 */
export function escolherTala(trab, geo, L, nL, regMenos, regMais, conectores, tala, folga, nome, avisos) {
  const area = (R) => Math.abs(R.fora.area);
  const R = [...regMenos].sort((a, b) => area(b) - area(a))[0];
  if (!R) return null;
  const { u, v } = geo.base, n = geo.n;
  const T = tala.espessura, fundo = T + COLA_TALA;
  const mundo = (x, y) => [0, 1, 2].map((e) => n[e] * geo.off + u[e] * x + v[e] * y);
  const dirMundo = (x, y) => [0, 1, 2].map((e) => u[e] * x + v[e] * y);
  const outro = regMais.find((q) => dentro(q.fora.xy, R.fora.xy[0], R.fora.xy[1])) || null;
  const cs = conectores.map((c) => normalizarConector(c, folga));
  const candidatos = [];
  for (const tr of trechosRetos(R.fora.xy)) {
    const W = Math.min(LARGURA[1], Math.floor((tr.len - 4) * 2) / 2);
    if (W < LARGURA[0]) continue;
    const d = [(tr.b[0] - tr.a[0]) / tr.len, (tr.b[1] - tr.a[1]) / tr.len];
    const M = [(tr.a[0] + tr.b[0]) / 2, (tr.a[1] + tr.b[1]) / 2];
    // para fora: o lado onde o ponto fica fora da região
    let s = [d[1], -d[0]];
    if (dentro(R.fora.xy, M[0] + s[0] * 0.3, M[1] + s[1] * 0.3)) s = [-s[0], -s[1]];
    if (dentro(R.fora.xy, M[0] + s[0] * 0.3, M[1] + s[1] * 0.3)) continue;
    // a outra parte tem a mesma borda (a emenda continua reta ali)
    if (outro && !dentro(outro.fora.xy, M[0] - s[0] * 0.3, M[1] - s[1] * 0.3)) continue;
    const sW = dirMundo(s[0], s[1]);
    // preferência: o lado de trás (+Y); depois os lados; a frente e o de baixo por último
    const pref = 1 + 0.6 * Math.max(0, sW[1]) + 0.2 * Math.max(0, -Math.abs(sW[1]) + 1) - 0.3 * Math.max(0, -sW[2]);
    candidatos.push({ tr, W, d, M, s, sW, nota: tr.len * pref });
  }
  candidatos.sort((a, b) => b.nota - a.nota);
  let porCima = null, longeDosConectores = false;
  for (const c of candidatos.slice(0, 8)) {
    let { W } = c;
    const { d, M, s, sW } = c;
    // longe dos conectores (rebaixo + parede)
    const livre = (w) => cs.every((k) => {
      const folgaK = folgaDaLinha(k);
      return linhaDoMeio(k).every(([x, y]) => distanciaAoRetangulo(x, y, M, d, s, w / 2 + folga, fundo) >= folgaK);
    });
    while (W >= LARGURA[0] && !livre(W)) W -= 2;
    const semConflito = W >= LARGURA[0];
    if (!semConflito) { longeDosConectores = true; W = c.W; }
    const aW = dirMundo(d[0], d[1]);
    const base = mundo(M[0], M[1]);
    const lista = triangulosPerto(trab, L, nL, base, Math.hypot(W / 2, METADE[1], 25) + 2);
    // raios de fora (20 mm) para dentro, dos dois lados do corte
    const FORA = 20;
    // (a superfície plana precisa ir MARGEM além da ponta da tala)
    const MARGEM = 1.5;
    const amostras = [2, 4, 6, 7.5, 9.5, 11.5, 13.5, METADE[1] + MARGEM];
    const largs = [-W / 2 + 1, 0, W / 2 - 1];
    let alcance = amostras[amostras.length - 1], parede = Infinity;
    for (const lado of [1, -1]) {
      for (let q = 0; q < amostras.length; q++) {
        const k = amostras[q];
        if (k > alcance) break;
        let ok = true;
        for (const j of largs) {
          const o = [0, 1, 2].map((e) => base[e] + sW[e] * FORA + n[e] * k * lado + aW[e] * j);
          const ts = cruzamentos(trab, L, lista, o, sW.map((x) => -x));
          if (!ts.length || Math.abs(ts[0] - FORA) > PLANA) { ok = false; break; }
          if (ts.length >= 2 && k <= METADE[1]) parede = Math.min(parede, ts[1] - ts[0]);
        }
        if (!ok) { alcance = q ? amostras[q - 1] : 0; break; }
      }
    }
    const metade = Math.min(METADE[1], Math.floor((alcance - MARGEM) * 2) / 2);
    if (metade < METADE[0]) continue;
    const rebaixada = semConflito && parede >= fundo + PAREDE;
    const lugar = { W, C: 2 * metade, T, fundo, M, d, s, base, aW, sW, rebaixada };
    if (rebaixada) return lugar;
    if (!porCima) porCima = lugar;
  }
  if (porCima) {
    avisos.push(`Em "${nome}" a tala fica por cima (sem rebaixo): ${longeDosConectores ? 'o rebaixo encostaria nos conectores' : `a parede atrás do rebaixo ficaria com menos de ${fmt(PAREDE)} mm`}. Cole e lixe as bordas.`);
    return porCima;
  }
  avisos.push(`Em "${nome}" não achei um lado reto e plano para a tala (precisa de ${LARGURA[0]} mm de largura e ${METADE[0]} mm de cada lado do corte): ficou sem tala.`);
  return null;
}

// ---------------------------------------------------------------------------
// rebaixo e peça

/** Caixa (8 cantos) com os eixos a, n, s, os meios-tamanhos e o centro. */
function cantos(c, a, n, s, ha, hn, hs) {
  const p = [];
  for (const ks of [-1, 1]) for (const kn of [-1, 1]) for (const ka of [-1, 1]) p.push([0, 1, 2].map((e) => c[e] + a[e] * ka * ha + n[e] * kn * hn + s[e] * ks * hs));
  return p;
}

/** Tira o rebaixo da tala de um lado (fechado) do corte. Devolve o lado novo. */
export function rebaixar(wasm, trab, lado, lugar, folga, n, { corDe, inverter }) {
  const { Manifold } = wasm;
  const fora = 5;
  const tam = [lugar.W + 2 * folga, lugar.C + 2 * folga, lugar.fundo + fora];
  const centro = [0, 1, 2].map((e) => lugar.base[e] + lugar.sW[e] * ((fora - lugar.fundo) / 2));
  // eixos da caixa: a (ao longo da borda), n (normal do corte), s (para fora)
  let a = lugar.aW;
  const x = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]];
  if (x[0] * lugar.sW[0] + x[1] * lugar.sW[1] + x[2] * lugar.sW[2] < 0) a = a.map((q) => -q); // base direita
  const cubo = Manifold.cube(tam, true);
  const K = cubo.transform(matrizDe(a, n, lugar.sW, centro));
  cubo.delete();
  const corpo = paraManifold(wasm, trab, lado.T.dados, lado.n, { inverter });
  const soltar = [K, corpo.m];
  try {
    const r = corpo.m.subtract(K);
    soltar.push(r);
    if (r.status() !== 'NoError' || r.isEmpty()) throw new ErroBooleana('a conta de sólidos falhou');
    return deVolta(trab, r, corpo, { O: lado.O.dados, E: lado.E.dados, corDe });
  } finally {
    for (const m of soltar) m.delete();
  }
}

/** A peça da tala (fechada), já deitada (como os biscoitos): o corte a põe ao lado das partes. */
export function criarTala(trab, lugar) {
  const { W, C, T, base } = lugar;
  const c = [base[0], base[1], base[2] + T / 2];
  const P = cantos(c, [1, 0, 0], [0, 1, 0], [0, 0, 1], W / 2, C / 2, T / 2).map((q) => criarVertice(trab, q[0], q[1], q[2], false));
  // cantos: índice = ka + 2·kn + 4·ks (0 = −, 1 = +); base direita (a × n = s)
  const quad = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  const lado = novoLado(12);
  for (const [p, q, r, s] of quad) { lado.push(P[p], P[q], P[r], -1, 0); lado.push(P[p], P[r], P[s], -1, 0); }
  return lado;
}
