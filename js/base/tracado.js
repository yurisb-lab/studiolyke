// O traçado: o que a pessoa desenha na folha (aba Criar, C4a), guardado como pontos e não como
// malha, para dar para mudar depois.
//
//   tracado = { contornos: [{ fechado, pts: [[x, y, arco, suave]…] }] }   (mm; y para cima)
//     arco   curva da linha que sai deste ponto: 0 = reta; 1 = meia-volta para a direita de quem
//            anda; −1 = meia-volta para a esquerda (a altura do arco dividida por meia corda)
//     suave  1 = a linha passa pelo ponto em curva, sem quina
//   Um contorno dentro do outro é furo.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { deContornos } from './formas2d.js';

const ERRO = 0.02; // mm
const volta = (a, n) => (a % n + n) % n;

/** Limpa o que veio de fora (projeto, colar): só números, com um limite de tamanho. */
export function acertarTracado(t) {
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(2000, Math.max(-2000, n)) * 1000) / 1000 : 0; };
  return {
    contornos: ((t && t.contornos) || []).slice(0, 800).map((c) => ({
      fechado: c.fechado !== false,
      pts: (c.pts || []).slice(0, 6000).map((p) => [num(p[0]), num(p[1]), Math.min(4, Math.max(-4, num(p[2]))), p[3] ? 1 : 0]),
    })).filter((c) => c.pts.length >= 2),
  };
}

/** Os pontos da curva de um trecho (sem o primeiro, com o último). */
function trecho(pts, i, fechado, erro) {
  const n = pts.length, a = pts[i], b = pts[volta(i + 1, n)];
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  if (L < 1e-9) return [];
  if (Math.abs(a[2]) > 1e-3) {
    // arco: a altura f = arco × meia corda, para a direita
    const k = a[2], r = (L / 4) * (Math.abs(k) + 1 / Math.abs(k)), ang = 4 * Math.atan(Math.abs(k));
    const passos = Math.max(4, Math.min(180, Math.ceil(ang / (2 * Math.acos(Math.max(0.5, 1 - erro / r))))));
    const nx = dy / L, ny = -dx / L, d = (k > 0 ? 1 : -1) * (Math.abs(k) * L / 2 - r); // centro: do meio da corda, d para a direita
    const cx = (a[0] + b[0]) / 2 + nx * d, cy = (a[1] + b[1]) / 2 + ny * d, a0 = Math.atan2(a[1] - cy, a[0] - cx), s = k > 0 ? 1 : -1;
    return Array.from({ length: passos }, (_, j) => (j === passos - 1 ? [b[0], b[1]] : [cx + r * Math.cos(a0 + (s * ang * (j + 1)) / passos), cy + r * Math.sin(a0 + (s * ang * (j + 1)) / passos)]));
  }
  if (!a[3] && !b[3]) return [[b[0], b[1]]];
  // curva que passa pelos pontos: a direção em cada ponto suave é a da corda entre os vizinhos
  const vizinho = (j) => (fechado ? pts[volta(j, n)] : pts[Math.min(n - 1, Math.max(0, j))]);
  const direcao = (j, p, q) => {
    if (!vizinho(j)[3] || (!fechado && (j === 0 || j === n - 1))) return [(q[0] - p[0]) / 3, (q[1] - p[1]) / 3];
    const u = vizinho(j - 1), v = vizinho(j + 1), l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
    return [((v[0] - u[0]) / l) * L / 3, ((v[1] - u[1]) / l) * L / 3];
  };
  const da = direcao(i, a, b), db = direcao(i + 1, a, b);
  const p1 = [a[0] + da[0], a[1] + da[1]], p2 = [b[0] - db[0], b[1] - db[1]];
  const desvio = Math.max(...[p1, p2].map((p) => Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / L), 1e-6);
  const passos = Math.max(2, Math.min(64, Math.ceil(Math.sqrt((0.75 * desvio) / erro))));
  return Array.from({ length: passos }, (_, j) => {
    const t = (j + 1) / passos, s = 1 - t;
    return [0, 1].map((e) => s * s * s * a[e] + 3 * s * s * t * p1[e] + 3 * s * t * t * p2[e] + t * t * t * b[e]);
  });
}

/** O contorno em retinhas: [[x, y]…] (fechado: sem repetir o primeiro). */
export function achatar(c, erro = ERRO) {
  const n = c.pts.length, r = [[c.pts[0][0], c.pts[0][1]]];
  for (let i = 0; i < (c.fechado ? n : n - 1); i++) r.push(...trecho(c.pts, i, c.fechado, erro));
  if (c.fechado && r.length > 1) r.pop();
  return r;
}

/** O ponto no meio da linha que sai do ponto i (a alcinha de curvar). */
export function meioDoTrecho(c, i) {
  const t = [[c.pts[i][0], c.pts[i][1]], ...trecho(c.pts, i, c.fechado, 0.01)];
  if (t.length === 2) return [(t[0][0] + t[1][0]) / 2, (t[0][1] + t[1][1]) / 2];
  const l = [0];
  for (let k = 1; k < t.length; k++) l.push(l[k - 1] + Math.hypot(t[k][0] - t[k - 1][0], t[k][1] - t[k - 1][1]));
  const meta = l[l.length - 1] / 2, k = Math.max(1, l.findIndex((x) => x >= meta)), f = (meta - l[k - 1]) / (l[k] - l[k - 1] || 1);
  return [0, 1].map((e) => t[k - 1][e] + (t[k][e] - t[k - 1][e]) * f);
}

/** A curva que leva o meio da linha i até perto do ponto q. */
export function arcoAte(c, i, q) {
  const a = c.pts[i], b = c.pts[volta(i + 1, c.pts.length)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  const f = ((q[0] - (a[0] + b[0]) / 2) * dy - (q[1] - (a[1] + b[1]) / 2) * dx) / L, k = f / (L / 2);
  return Math.abs(k) < 0.04 ? 0 : Math.min(3, Math.max(-3, k));
}

export function caixaDoTracado(t) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of t.contornos) for (const [x, y] of achatar(c, 0.005)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return Number.isFinite(x0) ? { x0, y0, x1, y1, largura: x1 - x0, altura: y1 - y0 } : null;
}

/** Os contornos fechados como forma do Clipper2. */
export function formaDoTracado(t, erro = ERRO) {
  return deContornos(t.contornos.filter((c) => c.fechado).map((c) => achatar(c, erro).flat()), { trocando: true });
}

const cruzam = (p, q, r, s) => {
  const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return o(p, q, r) * o(p, q, s) < 0 && o(r, s, p) * o(r, s, q) < 0;
};

/** Onde o traçado se cruza: um ponto [x, y], ou null. */
export function ondeCruza(t) {
  const segs = t.contornos.flatMap((c) => { const p = achatar(c, 0.1); return p.map((a, i) => [a, p[(i + 1) % p.length]]).slice(0, c.fechado ? p.length : p.length - 1); });
  if (segs.length > 4000) return null;
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) if (cruzam(...segs[i], ...segs[j])) return [(segs[i][0][0] + segs[i][1][0]) / 2, (segs[i][0][1] + segs[i][1][1]) / 2];
  return null;
}

// --- contornos prontos -------------------------------------------------------------------

export const retanguloDe = (x0, y0, x1, y1) => ({ fechado: true, pts: [[x0, y0, 0, 0], [x1, y0, 0, 0], [x1, y1, 0, 0], [x0, y1, 0, 0]] });
/** Círculo: dois pontos e duas meias-voltas (o diâmetro sai exato). */
export const circuloDe = (cx, cy, r) => ({ fechado: true, pts: [[cx - r, cy, 1, 0], [cx + r, cy, 1, 0]] });
export const poligonoDe = (cx, cy, r, lados) => ({ fechado: true, pts: Array.from({ length: lados }, (_, k) => { const a = -Math.PI / 2 + Math.PI / lados + (2 * Math.PI * k) / lados; return [cx + r * Math.cos(a), cy + r * Math.sin(a), 0, 0]; }) });

/** Perfis para girar (C4c): a linha de fora, de baixo para cima; x = distância do meio. */
export const PERFIS = Object.freeze([
  { id: 'vaso', nome: 'Vaso', fechado: false, pts: [[22, 0, 0, 0], [32, 28, 0, 1], [18, 62, 0, 1], [24, 80, 0, 0]] },
  { id: 'copo', nome: 'Copo', fechado: false, pts: [[28, 0, 0, 0], [36, 90, 0, 0]] },
  { id: 'tigela', nome: 'Tigela', fechado: false, pts: [[22, 0, 0, 0], [46, 18, 0, 1], [55, 45, 0, 0]] },
  { id: 'puxador', nome: 'Puxador', fechado: false, macico: true, pts: [[8, 0, 0, 0], [6, 8, 0, 1], [14, 20, 0, 1], [0, 27, 0, 0]] },
]);

/** Caminhos para uma barra seguir (C9b). Aberto: alça e gancho; fechado: moldura. */
export const CAMINHOS = Object.freeze([
  { id: 'alca', nome: 'Alça', fechado: false, pts: [[-32, 0, 0, 0], [-32, 14, -0.414, 0], [-20, 26, 0, 0], [20, 26, -0.414, 0], [32, 14, 0, 0], [32, 0, 0, 0]] },
  { id: 'gancho', nome: 'Gancho', fechado: false, pts: [[0, 30, 0, 0], [0, 0, -1, 0], [22, 0, 0, 0], [22, 8, 0, 0]] },
  { id: 'moldura', nome: 'Moldura', fechado: true, pts: [[-35, -25, 0, 0], [35, -25, 0, 0], [35, 25, 0, 0], [-35, 25, 0, 0]] },
  { id: 'onda', nome: 'Onda', fechado: false, pts: [[-40, 0, 0, 0], [-26, 10, 0, 1], [-9, -10, 0, 1], [9, 10, 0, 1], [26, -10, 0, 1], [40, 0, 0, 0]] },
]);
