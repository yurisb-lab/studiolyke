// Varinha por cor com tolerância, para modelos coloridos (cor suave, etapa 1.9b).
//
// A cor tocada vira uma "regra": { lab (a cor, em Lab), limite (ΔE), hex }. Um ponto
// está dentro da regra se a diferença de cor (ΔE, como o olho vê) até a cor tocada é
// no máximo o limite. Tolerância 0 % = só a mesma cor; 100 % = quase tudo.
//
// Em cada triângulo a diferença é calculada nos três cantos e varia em linha reta
// entre eles: a linha da cor (onde a diferença é igual ao limite) corta o triângulo
// por um segmento reto. Assim o contorno é exato também no meio dos triângulos.
//
// Na seleção (Uint8Array por triângulo, ver selecao.js), além de 0 e 255:
//   200 + k   só a parte DENTRO da regra k (triângulo cortado pela linha da cor)
//   225 + k   só a parte FORA da regra k (o que sobra ao tirar a regra k de um triângulo inteiro)
// As regras ficam na própria seleção: sel.regras = [{ lab, limite, hex }].

import { labDe, hexDe } from '../../base/cor-suave.js';
import { corSimples } from '../../base/pintura.js';

export const SUAVE = 200;
export const SUAVE_FORA = 225;
export const MAX_REGRAS = 25;
export const TOLERANCIA_PADRAO = 20; // %

export const ehSuave = (v) => v >= SUAVE && v < SUAVE_FORA + MAX_REGRAS;
export const regraDoValor = (v) => (v >= SUAVE_FORA ? v - SUAVE_FORA : v - SUAVE);
export const foraDoValor = (v) => v >= SUAVE_FORA;

/** ΔE máximo para a tolerância (0 a 100 %). */
export function limiteDaTolerancia(tol) {
  const t = Math.min(100, Math.max(0, Number(tol) || 0));
  // 0 % pega só a mesma cor (ΔE < 1, o que mal se nota); cresce mais devagar no começo
  return 0.8 + 1.2 * t + 0.0055 * t * t;
}

/** Regra a partir da cor tocada (sRGB) e da tolerância (%). */
export function criarRegra(r, g, b, tolerancia = TOLERANCIA_PADRAO) {
  return { lab: labDe(r, g, b, [0, 0, 0]), limite: limiteDaTolerancia(tolerancia), hex: hexDe(r, g, b), tolerancia: Number(tolerancia) };
}

// Lab de cada cor (sRGB empacotado), com memória das cores já vistas
const cacheLab = new Map();
const tmp = [0, 0, 0];
function labCor(r, g, b) {
  const k = (r << 16) | (g << 8) | b;
  let v = cacheLab.get(k);
  if (v === undefined) {
    if (cacheLab.size > 262144) cacheLab.clear();
    labDe(r, g, b, tmp);
    v = new Float32Array(tmp);
    cacheLab.set(k, v);
  }
  return v;
}

/**
 * Diferença de cor até a regra menos o limite, nos 3 cantos do triângulo t
 * (negativo = dentro). Em out[0..2].
 */
export function campo(cor, t, regra, out) {
  const L = regra.lab;
  for (let k = 0; k < 3; k++) {
    const o = t * 9 + k * 3;
    const c = labCor(cor[o], cor[o + 1], cor[o + 2]);
    out[k] = Math.hypot(c[0] - L[0], c[1] - L[1], c[2] - L[2]) - regra.limite;
  }
  return out;
}

/** O triângulo t pode entrar na varinha suave? (sem pintura do Bambu nele) */
function livreDePintura(pintura, t) {
  return !pintura || corSimples(pintura, t) === 0;
}

/**
 * Varinha suave a partir do triângulo "semente" (onde o dedo tocou), com a cor do
 * ponto tocado. opcoes = { tolerancia (%), contiguo (padrão true), visivel (Uint8Array ou null) }.
 * Devolve a seleção nova (Uint8Array, com sel.regras).
 */
export function varinhaSuave(malha, ctx, semente, corTocada, opcoes = {}) {
  const { contiguo = true, visivel = null } = opcoes;
  const regra = criarRegra(corTocada[0], corTocada[1], corTocada[2], opcoes.tolerancia ?? TOLERANCIA_PADRAO);
  const regras = [regra]; // (somar/tirar junta as regras das duas seleções: ver unirRegras)
  const k = 0;
  const cor = malha.corSuave, pintura = malha.pinturaCor;
  const n = ctx.nTri;
  const sel = new Uint8Array(n);
  sel.regras = regras;
  const d = [0, 0, 0];
  const valor = (t) => {
    if (!livreDePintura(pintura, t)) return 0;
    campo(cor, t, regra, d);
    const dentro = (d[0] <= 0) + (d[1] <= 0) + (d[2] <= 0);
    if (dentro === 3) return 255;
    if (dentro === 0) return 0;
    return SUAVE + k;
  };
  if (!contiguo) {
    for (let t = 0; t < n; t++) {
      if (visivel && !visivel[t] && t !== semente) continue;
      sel[t] = valor(t);
    }
    if (!sel[semente]) sel[semente] = SUAVE + k;
    return sel;
  }
  const viz = ctx.viz;
  const fila = new Uint32Array(n);
  const visto = new Uint8Array(n);
  let ini = 0, fim = 0;
  // o ponto tocado está dentro por definição (a regra é a cor dele)
  sel[semente] = valor(semente) || SUAVE + k;
  visto[semente] = 1;
  fila[fim++] = semente;
  while (ini < fim) {
    const t = fila[ini++];
    for (let q = 0; q < 3; q++) {
      const u = viz[t * 3 + q];
      if (u < 0 || visto[u]) continue;
      if (visivel && !visivel[u]) continue;
      visto[u] = 1;
      const v = valor(u);
      if (!v) continue;
      sel[u] = v;
      fila[fim++] = u;
    }
  }
  return sel;
}

// ---------------------------------------------------------------------------
// recorte do triângulo pela linha da cor

/**
 * Parte do triângulo t de um lado da linha da cor: polígono (lista de pontos [x,y,z]).
 * dentro = true: onde a diferença ≤ limite.
 */
export function poligonoNaRegra(malha, t, regra, dentro = true) {
  const P = malha.posicoes, idx = malha.indices;
  const d = campo(malha.corSuave, t, regra, [0, 0, 0]);
  const s = dentro ? 1 : -1;
  const pts = [];
  for (let k = 0; k < 3; k++) {
    const k2 = (k + 1) % 3;
    const a = idx[t * 3 + k] * 3, b = idx[t * 3 + k2] * 3;
    const da = d[k] * s, db = d[k2] * s;
    if (da <= 0) pts.push([P[a], P[a + 1], P[a + 2]]);
    if ((da <= 0) !== (db <= 0)) {
      const f = da / (da - db);
      pts.push([P[a] + (P[b] - P[a]) * f, P[a + 1] + (P[b + 1] - P[a + 1]) * f, P[a + 2] + (P[b + 2] - P[a + 2]) * f]);
    }
  }
  return pts;
}

/** Área de um polígono plano (lista de pontos 3D). */
export function areaPoligono(pts) {
  let x = 0, y = 0, z = 0;
  for (let i = 1; i + 1 < pts.length; i++) {
    const [ax, ay, az] = pts[0], [bx, by, bz] = pts[i], [cx, cy, cz] = pts[i + 1];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    x += uy * vz - uz * vy; y += uz * vx - ux * vz; z += ux * vy - uy * vx;
  }
  return 0.5 * Math.hypot(x, y, z);
}

/** Fração da área do triângulo t selecionada pelo valor v (200+k / 225+k). */
export function fracaoSuave(malha, t, v, regras) {
  const regra = regras && regras[regraDoValor(v)];
  if (!regra) return 0.5;
  const P = malha.posicoes, idx = malha.indices;
  const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
  const total = areaPoligono([[P[a], P[a + 1], P[a + 2]], [P[b], P[b + 1], P[b + 2]], [P[c], P[c + 1], P[c + 2]]]);
  if (!(total > 0)) return 0;
  return Math.min(1, areaPoligono(poligonoNaRegra(malha, t, regra, !foraDoValor(v))) / total);
}

/** Empurra os triângulos (leque) da parte selecionada de t para a lista (9 números por triângulo). */
export function pedacosSuaves(malha, t, v, regras, empurrar) {
  const regra = regras && regras[regraDoValor(v)];
  if (!regra) return;
  const pts = poligonoNaRegra(malha, t, regra, !foraDoValor(v));
  for (let i = 1; i + 1 < pts.length; i++) {
    for (const q of [pts[0], pts[i], pts[i + 1]]) { empurrar(q[0]); empurrar(q[1]); empurrar(q[2]); }
  }
}

// ---------------------------------------------------------------------------
// somar, tirar, inverter (com as regras das duas seleções)

/**
 * Junta as regras da seleção nova nas da atual e devolve o valor da nova já
 * renumerado. Usado por combinar() em selecao.js.
 */
export function unirRegras(atual, nova) {
  const ra = atual.regras ? [...atual.regras] : [];
  const rn = nova.regras || [];
  const mapa = rn.map((r) => {
    let i = ra.indexOf(r);
    if (i < 0) {
      if (ra.length >= MAX_REGRAS) return -1;
      ra.push(r);
      i = ra.length - 1;
    }
    return i;
  });
  const renumerar = (v) => {
    if (!ehSuave(v)) return v;
    const i = mapa[regraDoValor(v)];
    if (i === undefined || i < 0) return foraDoValor(v) ? 0 : INTEIRO_;
    return (foraDoValor(v) ? SUAVE_FORA : SUAVE) + i;
  };
  return { regras: ra, renumerar };
}
const INTEIRO_ = 255;

/** Inverso de um valor suave: dentro <-> fora da mesma regra. */
export function inverterSuave(v) {
  return foraDoValor(v) ? v - SUAVE_FORA + SUAVE : v - SUAVE + SUAVE_FORA;
}

/**
 * Soma ou tira dois valores quando algum é suave (a e b já com as regras na mesma lista).
 * Casos exatos: igual, inteiro, nada, dentro + fora da mesma regra. O resto (duas regras
 * diferentes no mesmo triângulo, só na beirada): fica o que cobre mais da metade.
 */
export function combinarSuave(a, b, modo, malha, t, regras) {
  if (modo === 'somar') {
    if (!a) return b;
    if (!b || a === b) return a;
    if (a === INTEIRO_ || b === INTEIRO_) return INTEIRO_;
    if (ehSuave(a) && ehSuave(b) && regraDoValor(a) === regraDoValor(b)) return INTEIRO_; // dentro + fora
  } else {
    if (!a || !b) return a;
    if (b === INTEIRO_) return 0;
    if (a === b) return 0;
    if (ehSuave(b) && a === INTEIRO_) return inverterSuave(b);
    if (ehSuave(a) && ehSuave(b) && regraDoValor(a) === regraDoValor(b)) return a; // dentro - fora = dentro
  }
  // aproximação: o triângulo entra inteiro se o resultado cobre mais da metade
  const fr = (v) => (v === INTEIRO_ ? 1 : !v ? 0 : ehSuave(v) && malha ? fracaoSuave(malha, t, v, regras) : 0.5);
  const r = modo === 'somar' ? Math.min(1, fr(a) + fr(b)) : Math.max(0, fr(a) - fr(b));
  return r > 0.5 ? INTEIRO_ : 0;
}

export { hexDe };
