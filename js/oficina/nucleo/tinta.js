// Pintar direto na peça (bloco 3.1): a forma do traço do pincel e onde ele encosta.
//
// Um traço é uma lista de pontos { x, y, z, r } (Float32Array, 4 por ponto, em mm): cada
// ponto se liga ao anterior por uma "salsicha" (o espaço a menos de r da linha), por isso
// a borda sai lisa mesmo com o ponteiro andando depressa. r negativo = começa outra linha
// (o ponteiro saiu da peça ou pulou para outra parte dela).
//
// Quais triângulos o traço alcança é decidido na tela (cresce pela superfície, só o que
// está visível, com ou sem parar na quina) e vai pronto na receita: refazer não depende
// da câmera.

import { distanciaPontoTriangulo } from './selecao.js';
import { ArrayCrescente } from '../../base/malha.js';
import { todasAsPartes } from '../../base/projeto.js';
import { parteEspelhada } from '../../base/pintura.js';
import { pedacos } from '../../base/io/pintura-bambu.js';
import { corNoPontoDoTriangulo } from '../../base/cor-suave.js';

const BLOCO = 16; // pedaços do traço por bloco (descarta de longe, de uma vez)

/** Prepara o traço: { segs, blocos }. */
export function formaDoTraco(pontos) {
  const segs = [];
  for (let i = 0; i < pontos.length; i += 4) {
    const r = Math.abs(pontos[i + 3]);
    const nova = pontos[i + 3] < 0 || i === 0;
    // o primeiro ponto de uma linha sozinho é uma bolinha
    const proximoLiga = i + 4 < pontos.length && pontos[i + 7] >= 0;
    if (nova && proximoLiga) continue;
    const j = nova ? i : i - 4;
    segs.push(segmento(pontos[j], pontos[j + 1], pontos[j + 2], Math.abs(pontos[j + 3]), pontos[i], pontos[i + 1], pontos[i + 2], r));
  }
  const blocos = [];
  for (let i = 0; i < segs.length; i += BLOCO) {
    const lista = segs.slice(i, i + BLOCO);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const s of lista) {
      for (let e = 0; e < 3; e++) {
        lo[e] = Math.min(lo[e], s.p[e], s.p[e] + s.d[e]);
        hi[e] = Math.max(hi[e], s.p[e], s.p[e] + s.d[e]);
      }
    }
    const c = lo.map((x, e) => (x + hi[e]) / 2);
    let R = 0;
    for (const s of lista) R = Math.max(R, Math.hypot(...s.p.map((x, e) => x - c[e])) + s.rm, Math.hypot(...s.p.map((x, e) => x + s.d[e] - c[e])) + s.rm);
    blocos.push({ c, R, lista });
  }
  return { segs, blocos };
}

function segmento(x0, y0, z0, r0, x1, y1, z1, r1) {
  const d = [x1 - x0, y1 - y0, z1 - z0];
  return { p: [x0, y0, z0], d, l2: d[0] * d[0] + d[1] * d[1] + d[2] * d[2], r0, r1, rm: Math.max(r0, r1) };
}

/** Folga do ponto até a borda do pedaço (negativa = dentro). */
function folga(s, x, y, z) {
  const wx = x - s.p[0], wy = y - s.p[1], wz = z - s.p[2];
  const u = s.l2 > 1e-18 ? Math.min(1, Math.max(0, (wx * s.d[0] + wy * s.d[1] + wz * s.d[2]) / s.l2)) : 1;
  const dx = wx - u * s.d[0], dy = wy - u * s.d[1], dz = wz - u * s.d[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (s.r0 + (s.r1 - s.r0) * u);
}

/** A região do traço, no formato de pintarSobre (js/base/io/pintura-bambu.js). */
export function regiaoDoTraco(forma) {
  return {
    /** contexto = os pedaços do traço que ainda podem encostar (null = todos). */
    testar(a, b, c, contexto) {
      const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3, z = (a[2] + b[2] + c[2]) / 3;
      const R = Math.sqrt(Math.max(
        (a[0] - x) ** 2 + (a[1] - y) ** 2 + (a[2] - z) ** 2,
        (b[0] - x) ** 2 + (b[1] - y) ** 2 + (b[2] - z) ** 2,
        (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2,
      ));
      const perto = [];
      const ver = (s) => {
        // todos os raios do pedaço ficam entre r0 e r1: a conta com o maior nunca descarta errado
        if (folga(s, x, y, z) - Math.abs(s.r1 - s.r0) >= R) return false;
        if (folga(s, a[0], a[1], a[2]) <= 0 && folga(s, b[0], b[1], b[2]) <= 0 && folga(s, c[0], c[1], c[2]) <= 0) return true;
        perto.push(s);
        return false;
      };
      if (contexto) {
        for (const s of contexto) if (ver(s)) return 1;
      } else {
        for (const bl of forma.blocos) {
          if (Math.hypot(x - bl.c[0], y - bl.c[1], z - bl.c[2]) >= R + bl.R) continue;
          for (const s of bl.lista) if (ver(s)) return 1;
        }
      }
      return perto.length ? perto : 0;
    },
    dentro(p, contexto) {
      for (const s of contexto) if (folga(s, p[0], p[1], p[2]) <= 0) return true;
      return false;
    },
  };
}

/** Tamanho dos pedaços na borda (mm): menor no pincel fino, nunca maior que 0,3 mm. */
export function passoDaBorda(forma) {
  let r = Infinity;
  for (const s of forma.segs) r = Math.min(r, s.rm);
  return Math.min(0.3, Math.max(0.12, r / 8));
}

/** Ponto do triângulo t mais perto de q. */
export function pontoMaisPerto(malha, t, q) {
  const P = malha.posicoes, I = malha.indices;
  const v = (k) => { const i = I[t * 3 + k] * 3; return [P[i], P[i + 1], P[i + 2]]; };
  const A = v(0), B = v(1), C = v(2);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const esc = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const u = sub(B, A), w = sub(C, A), g = sub(q, A);
  const uu = esc(u, u), uw = esc(u, w), ww = esc(w, w), gu = esc(g, u), gw = esc(g, w);
  const det = uu * ww - uw * uw;
  if (det > 1e-18) {
    const s = (ww * gu - uw * gw) / det, r = (uu * gw - uw * gu) / det;
    if (s >= 0 && r >= 0 && s + r <= 1) return A.map((x, e) => x + s * u[e] + r * w[e]);
  }
  // fora: o mais perto dos três lados
  let melhor = A, dm = Infinity;
  for (const [a, b] of [[A, B], [B, C], [C, A]]) {
    const d = sub(b, a), l2 = esc(d, d);
    const k = l2 > 0 ? Math.min(1, Math.max(0, esc(sub(q, a), d) / l2)) : 0;
    const p = a.map((x, e) => x + k * d[e]);
    const dist = esc(sub(q, p), sub(q, p));
    if (dist < dm) { dm = dist; melhor = p; }
  }
  return melhor;
}

/**
 * Um passo do traço: marca em "alvo" (Uint8Array por triângulo) os triângulos que o trecho
 * de A até B (pontos { x, y, z, r }; A = null no começo da linha) alcança, crescendo pela
 * superfície a partir das sementes. aceita(t) filtra (visível, mesma face da quina…): quem
 * não é aceito não é pintado; com atravessa(t) o crescimento ainda passa por ele.
 * Devolve os triângulos alcançados neste passo.
 */
export function alcancar(malha, viz, alvo, sementes, A, B, { aceita = null, atravessa = null, marca, carimbo }) {
  const P = malha.posicoes, I = malha.indices;
  // amostras no trecho a cada meio raio: as bolinhas (um pouco maiores) cobrem a salsicha
  const am = [];
  const rm = A ? Math.max(A.r, B.r) : B.r;
  const L = A ? Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z) : 0;
  const n = A ? Math.max(1, Math.ceil(L / Math.max(1e-3, rm * 0.5))) : 0;
  const r2 = (rm * 1.04) ** 2;
  if (!A) am.push([B.x, B.y, B.z]);
  else for (let k = 0; k <= n; k++) am.push([A.x + (B.x - A.x) * k / n, A.y + (B.y - A.y) * k / n, A.z + (B.z - A.z) * k / n]);
  const perto = (t) => {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    for (const q of am) if (distanciaPontoTriangulo(q, P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2]) <= r2) return true;
    return false;
  };
  const fila = [];
  for (const t of sementes) if (t >= 0 && marca[t] !== carimbo) { marca[t] = carimbo; fila.push(t); }
  const achados = [];
  while (fila.length) {
    const t = fila.pop();
    if (!perto(t)) continue;
    if (!aceita || aceita(t)) { alvo[t] = 255; achados.push(t); } else if (!atravessa || !atravessa(t)) continue;
    for (let e = 0; e < 3; e++) {
      const u = viz[t * 3 + e];
      if (u >= 0 && marca[u] !== carimbo) { marca[u] = carimbo; fila.push(u); }
    }
  }
  return achados;
}

/**
 * Se o modelo mudou de tamanho ou de lugar antes deste passo (alguém editou um passo
 * antigo), leva os pontos do traço junto, pelo triângulo de referência da receita.
 */
export function acompanharPeca(malha, ref, pontos) {
  if (!ref || !(ref.t * 3 + 2 < malha.indices.length)) return pontos;
  const agora = cantos(malha, ref.t);
  let dif = 0;
  for (let k = 0; k < 9; k++) dif = Math.max(dif, Math.abs(agora[k] - ref.v[k]));
  if (dif < 1e-4) return pontos;
  const q0 = quadro(ref.v), q1 = quadro(agora);
  if (!q0 || !q1) return pontos;
  const k = Math.sqrt(q1.area / q0.area);
  const out = new Float32Array(pontos.length);
  for (let i = 0; i < pontos.length; i += 4) {
    const g = [pontos[i] - q0.o[0], pontos[i + 1] - q0.o[1], pontos[i + 2] - q0.o[2]];
    // coordenadas no triângulo antigo (u, w nos lados; h na altura)
    const gu = pe(g, q0.u), gw = pe(g, q0.w), h = pe(g, q0.n) * k;
    const uu = pe(q0.u, q0.u), uw = pe(q0.u, q0.w), ww = pe(q0.w, q0.w), det = uu * ww - uw * uw;
    const s = (ww * gu - uw * gw) / det, r = (uu * gw - uw * gu) / det;
    for (let e = 0; e < 3; e++) out[i + e] = q1.o[e] + s * q1.u[e] + r * q1.w[e] + h * q1.n[e];
    out[i + 3] = pontos[i + 3] * k;
  }
  return out;
}

const pe = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function cantos(malha, t) {
  const out = [];
  for (let k = 0; k < 3; k++) { const v = malha.indices[t * 3 + k] * 3; out.push(malha.posicoes[v], malha.posicoes[v + 1], malha.posicoes[v + 2]); }
  return out;
}

function quadro(v) {
  const o = [v[0], v[1], v[2]], u = [v[3] - v[0], v[4] - v[1], v[5] - v[2]], w = [v[6] - v[0], v[7] - v[1], v[8] - v[2]];
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const l = Math.hypot(...n);
  return l > 1e-12 ? { o, u, w, n: n.map((x) => x / l), area: l / 2 } : null;
}

/** O maior triângulo marcado, para a referência da receita: { t, v: [9 números] }. */
export function referencia(malha, alvo) {
  let t = -1, maior = -1;
  for (let i = 0; i < alvo.length; i++) {
    if (!alvo[i]) continue;
    const q = quadro(cantos(malha, i));
    if (q && q.area > maior) { maior = q.area; t = i; }
  }
  return t < 0 ? null : { t, v: cantos(malha, t) };
}

/** Normal do triângulo t (para fora da peça, se sinal = 1). */
export function normalDe(malha, t, sinal = 1) {
  const q = quadro(cantos(malha, t));
  return q ? q.n.map((x) => x * sinal) : [0, 0, 1];
}

/**
 * Os pedaços dos triângulos dados, cada um na cor de agora, para mostrar por cima da malha
 * leve. daParte[k] = { cor (#RRGGBB), doModelo (sem pintura mostra a cor do modelo), oculto }.
 * Devolve { posicoes (Float32Array, 9 por pedaço), cores (Uint8Array, sRGB) }.
 */
export function pedacosPintados(malha, triangulos, parteDe, daParte, corDoFil) {
  const cor = malha.pinturaCor;
  const partes = todasAsPartes(malha);
  const espelhada = partes.map(({ parte, objeto }) => parteEspelhada(objeto, parte));
  const pos = new ArrayCrescente(Float32Array, 9 * 256), cores = new ArrayCrescente(Uint8Array, 9 * 256);
  const rgb = new Map();
  const doHex = (h) => {
    if (!rgb.has(h)) rgb.set(h, [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
    return rgb.get(h);
  };
  const c3 = [0, 0, 0];
  for (const t of triangulos) {
    const k = parteDe[t], d = daParte[k];
    if (!d || d.oculto) continue;
    const v = cantos(malha, t);
    const A = v.slice(0, 3), m1 = v.slice(3, 6), m2 = v.slice(6, 9);
    const B = espelhada[k] ? m2 : m1, C = espelhada[k] ? m1 : m2; // a árvore usa a ordem do arquivo
    const por = (e, x0, y0, z0, x1, y1, z1, x2, y2, z2) => {
      const cantosDoPedaco = espelhada[k] ? [[x0, y0, z0], [x2, y2, z2], [x1, y1, z1]] : [[x0, y0, z0], [x1, y1, z1], [x2, y2, z2]];
      for (const q of cantosDoPedaco) {
        pos.push3(q[0], q[1], q[2]);
        const c = !(e > 0) && d.doModelo
          ? corNoPontoDoTriangulo(malha.corSuave, malha.posicoes, malha.indices, t, q[0], q[1], q[2], c3)
          : doHex(e > 0 ? corDoFil(e) : d.cor);
        cores.push3(c[0], c[1], c[2]);
      }
    };
    const i0 = cor ? cor.inicio[t] : 0, i1 = cor ? cor.inicio[t + 1] : 0;
    if (i1 > i0) pedacos(cor.codigos, i0, i1, A, B, C, por);
    else por(0, ...A, ...B, ...C);
  }
  return { posicoes: pos.final(), cores: cores.final() };
}

// --- espelho (3.1c) ---------------------------------------------------------------

/** Reflete um ponto (ou um vetor, com plano.pos = 0) no plano { eixo: 0|1|2, pos (mm) }. */
export function refletir(plano, p) {
  const q = [p[0], p[1], p[2]];
  q[plano.eixo] = 2 * plano.pos - q[plano.eixo];
  return q;
}

/** Até quanto (mm) o outro lado pode ser diferente e ainda valer como espelho. */
export function toleranciaDoEspelho(caixa) {
  const d = Math.hypot(...caixa.max.map((x, e) => x - caixa.min[e]));
  return Math.min(3, Math.max(0.4, d * 0.02));
}

/**
 * O triângulo do objeto [t0, t1) mais perto de q (até tol mm) e virado para o mesmo lado
 * que a normal n. Devolve -1 se não há superfície parecida ali.
 */
export function trianguloParecido(malha, ctx, t0, t1, q, n, tol) {
  const P = malha.posicoes, I = malha.indices;
  let melhor = -1, dm = tol * tol;
  for (let t = t0; t < t1; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    let fora = false;
    for (let e = 0; e < 3 && !fora; e++) {
      const x = P[a + e], y = P[b + e], z = P[c + e];
      fora = (x < q[e] - tol && y < q[e] - tol && z < q[e] - tol) || (x > q[e] + tol && y > q[e] + tol && z > q[e] + tol);
    }
    if (fora) continue;
    const d = distanciaPontoTriangulo(q, P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2]);
    if (d > dm || (d === dm && melhor >= 0)) continue;
    if (pe(normalDe(malha, t, ctx.sinal[ctx.parteDe[t]]), n) < 0.35) continue;
    dm = d;
    melhor = t;
  }
  return melhor;
}
