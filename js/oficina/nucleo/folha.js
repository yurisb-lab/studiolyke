// A folha de desenho (aba Criar, C4a): o que cada gesto faz com o traçado. Só contas: a tela é
// js/oficina/secoes/folha.js. Todas as funções devolvem um traçado novo (o desfazer guarda o antigo).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm; y para cima.

import { achatar, caixaDoTracado } from '../../base/tracado.js';

export const GRADES = Object.freeze([0.5, 1, 5]);
const arred = (v) => Math.round(v * 1000) / 1000 + 0;
export const naGrade = ([x, y], g) => (g > 0 ? [arred(Math.round(x / g) * g), arred(Math.round(y / g) * g)] : [arred(x), arred(y)]);

const trocar = (t, i, c) => ({ ...t, contornos: t.contornos.map((x, k) => (k === i ? c : x)) });
const comPontos = (c, fazer) => ({ ...c, pts: fazer(c.pts.map((p) => [...p])) });

export const porContorno = (t, c) => ({ ...t, contornos: [...t.contornos, c] });
export const tirarContorno = (t, i) => ({ ...t, contornos: t.contornos.filter((_, k) => k !== i) });
export const porPonto = (t, i, [x, y], suave = 0) => trocar(t, i, comPontos(t.contornos[i], (p) => [...p, [x, y, 0, suave]]));
export const fecharContorno = (t, i) => trocar(t, i, { ...t.contornos[i], fechado: true });
export const moverPonto = (t, i, k, [x, y]) => trocar(t, i, comPontos(t.contornos[i], (p) => { p[k][0] = arred(x); p[k][1] = arred(y); return p; }));
export const curvar = (t, i, k, arco) => trocar(t, i, comPontos(t.contornos[i], (p) => { p[k][2] = arred(arco); return p; }));
export const suavizar = (t, i, k, suave) => trocar(t, i, comPontos(t.contornos[i], (p) => { p[k][3] = suave ? 1 : 0; return p; }));

/** Põe um ponto no meio da linha k, sem mudar o desenho (o arco se divide em dois iguais). */
export function dividirLinha(t, i, k, [x, y]) {
  return trocar(t, i, comPontos(t.contornos[i], (p) => {
    const b = p[k][2], meio = b ? arred(Math.tan(Math.atan(b) / 2)) : 0;
    p[k][2] = meio;
    p.splice(k + 1, 0, [arred(x), arred(y), meio, 0]);
    return p;
  }));
}

/** Tira o ponto; com menos de 2 pontos (ou 2 sem curva, se é fechado), o contorno sai inteiro. */
export function tirarPonto(t, i, k) {
  const c = comPontos(t.contornos[i], (p) => { if (k > 0) p[k - 1][2] = 0; else p[p.length - 1][2] = 0; p.splice(k, 1); return p; });
  return c.pts.length < 2 || (c.fechado && c.pts.length < 3 && !c.pts.some((p) => p[2])) ? tirarContorno(t, i) : trocar(t, i, c);
}

export const moverContorno = (t, i, dx, dy) => trocar(t, i, comPontos(t.contornos[i], (p) => p.map(([x, y, b, s]) => [arred(x + dx), arred(y + dy), b, s])));
export const caixaDe = (t, i) => caixaDoTracado({ contornos: [t.contornos[i]] });

/** Largura (eixo 0) ou altura (1) do contorno, com o meio parado. Curva que vira oval ganha pontos. */
export function medirContorno(t, i, eixo, valor) {
  const c = caixaDe(t, i), agora = c && [c.largura, c.altura][eixo];
  if (!(agora > 0) || !(valor > 0)) return t;
  const f = [1, 1], m = [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2];
  f[eixo] = valor / agora;
  return trocar(t, i, escalarContorno(t.contornos[i], f, m));
}
function escalarContorno(c0, f, m) {
  const c = Math.abs(f[0] - f[1]) > 1e-6 && c0.pts.some((p) => p[2]) ? emCurvas(c0) : c0;
  return { ...c, pts: c.pts.map(([x, y, b, s]) => [arred(m[0] + (x - m[0]) * f[0]), arred(m[1] + (y - m[1]) * f[1]), b, s]) };
}
/** Os arcos viram pontos de curva (um arco esticado não é mais um arco). */
function emCurvas(c) {
  const n = c.pts.length, r = [];
  c.pts.forEach((p, k) => {
    r.push([p[0], p[1], 0, p[3]]);
    if (!p[2] || (!c.fechado && k === n - 1)) return;
    const l = achatar({ fechado: false, pts: [p, c.pts[(k + 1) % n]] }), passos = Math.max(4, Math.ceil(Math.atan(Math.abs(p[2])) * 4 / 0.2));
    for (let q = 1; q < passos; q++) { const u = l[Math.round((q / passos) * (l.length - 1))]; r.push([arred(u[0]), arred(u[1]), 0, 0]); }
  });
  return { ...c, pts: r };
}
/** O traçado no tamanho em que está na peça (para voltar à folha depois de mudar as medidas). */
export function escalarTracado(t, fx, fy, [mx, my] = [0, 0]) {
  if (Math.abs(fx - 1) < 1e-6 && Math.abs(fy - 1) < 1e-6 && !mx && !my) return t;
  return { ...t, contornos: t.contornos.map((c) => { const e = escalarContorno(c, [fx, fy], [mx, my]); return { ...e, pts: e.pts.map(([x, y, b, s]) => [arred(x - mx), arred(y - my), b, s]) }; }) };
}

export function espelharContorno(t, i, eixo) {
  const c = caixaDe(t, i), m = eixo ? c.y0 + c.y1 : c.x0 + c.x1;
  return trocar(t, i, comPontos(t.contornos[i], (p) => p.map(([x, y, b, s]) => [eixo ? x : arred(m - x), eixo ? arred(m - y) : y, -b, s])));
}
export const duplicarContorno = (t, i, d = 5) => porContorno(t, comPontos(t.contornos[i], (p) => p.map(([x, y, b, s]) => [arred(x + d), arred(y - d), b, s])));
/** O contorno e o outro lado dele, espelhado em x = 0: o desenho sai igual dos dois lados. */
export const espelhoNoMeio = (t, i) => porContorno(t, comPontos(t.contornos[i], (p) => p.map(([x, y, b, s]) => [-x + 0, y, -b, s])));

/** O que sai da folha: sem linha de um ponto só nem volta fechada sem área. */
export const limparTracado = (t) => ({ contornos: t.contornos.filter((c) => c.pts.length > 2 || (c.pts.length === 2 && (!c.fechado || c.pts.some((p) => p[2])))) });

const aoSegmento = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k); };
/** O contorno que está embaixo do dedo: { i, d } (d = distância da linha; 0 = dentro) ou null. */
export function contornoEm(t, p, alcance) {
  let melhor = null;
  t.contornos.forEach((c, i) => {
    const l = achatar(c, 0.1);
    let d = Infinity, dentro = false;
    for (let k = 0; k < l.length - (c.fechado ? 0 : 1); k++) {
      const a = l[k], b = l[(k + 1) % l.length];
      d = Math.min(d, aoSegmento(p, a, b));
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) dentro = !dentro;
    }
    if (d < alcance && (!melhor || melhor.dentro || d < melhor.d)) melhor = { i, d, dentro: false };
    else if (c.fechado && dentro && (!melhor || melhor.dentro)) melhor = { i, d: 0, dentro: true };
  });
  return melhor;
}
