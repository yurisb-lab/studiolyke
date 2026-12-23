// A junta de um corte do boneco (7.1b): na seção do plano, só a mancha que tem o ponto do
// corte (o braço), e não o que mais o plano atravessa (a barriga, a outra perna). Conta em
// uma grade fina quantas cascas cobrem cada lugar: serve para saber que contornos cortar, em
// que parte vão os conectores e se há peças se atravessando (aí é preciso fundir antes).

import { baseDoPlano } from './membrana.js';

const PASSO = [0.15, 1.5]; // mm, da grade
const LONGE = 4; // mm: o ponto pode estar até aqui fora da peça
const SOBRA_MIN = 0.02; // desta parte da junta para cima, coberta duas vezes = peças se atravessando

/** Segmentos [x0, y0, x1, y1, …] da seção de uma parte, no sentido da pele. */
function segmentosDaParte(m, parte, n, off, u, v) {
  const p = m.posicoes, idx = m.indices, r = [];
  const d = [0, 0, 0], at = [0, 0, 0];
  for (let t = parte.primeiroTriangulo, fim = t + parte.numTriangulos; t < fim; t++) {
    let pos = 0;
    for (let k = 0; k < 3; k++) {
      const q = at[k] = idx[t * 3 + k] * 3;
      d[k] = p[q] * n[0] + p[q + 1] * n[1] + p[q + 2] * n[2] - off;
      if (d[k] > 0) pos++;
    }
    if (pos === 0 || pos === 3) continue;
    let sobe = null, desce = null;
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3;
      if ((d[a] > 0) === (d[b] > 0)) continue;
      const s = d[a] / (d[a] - d[b]), A = at[a], B = at[b];
      const x = p[A] + s * (p[B] - p[A]), y = p[A + 1] + s * (p[B + 1] - p[A + 1]), z = p[A + 2] + s * (p[B + 2] - p[A + 2]);
      const q = [x * u[0] + y * u[1] + z * u[2], x * v[0] + y * v[1] + z * v[2]];
      if (d[b] > 0) sobe = q; else desce = q;
    }
    r.push(sobe[0], sobe[1], desce[0], desce[1]);
  }
  return r;
}

/**
 * A junta do objeto no plano ({ n, off }), em volta do ponto. Devolve null (o plano não
 * passa por ele ali) ou { dist (do ponto até a junta), area (mm²), sobra (0 a 1: quanto dela
 * está coberto duas vezes), partes ([{ parte, area }], a maior primeiro), principal (a maior), pega(xy) (este
 * contorno é da junta?), caixa ([x0, y0, x1, y1], na base do plano), alargar(mm) (a junta com
 * os contornos a até tantos mm) }.
 */
export function acharJunta(m, objeto, plano, ponto) {
  const { u, v } = baseDoPlano(plano.n), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const px = dot(ponto, u), py = dot(ponto, v);
  const lista = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const parte of objeto.partes) {
    if (parte.subtipo && parte.subtipo !== 'normal_part') continue;
    const s = segmentosDaParte(m, parte, plano.n, plano.off, u, v);
    if (!s.length) continue;
    lista.push({ parte, s });
    for (let i = 0; i < s.length; i += 2) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); y0 = Math.min(y0, s[i + 1]); y1 = Math.max(y1, s[i + 1]); }
  }
  if (!lista.length) return null;
  const h = Math.max(PASSO[0], Math.min(PASSO[1], Math.max(x1 - x0, y1 - y0) / 400));
  x0 -= 1.5 * h; y0 -= 1.5 * h;
  const nx = Math.ceil((x1 - x0) / h) + 2, ny = Math.ceil((y1 - y0) / h) + 2;
  // quantas cascas cobrem cada quadradinho (somando as partes; vão de dentro não conta)
  const total = new Uint8Array(nx * ny), porParte = [];
  for (const { parte, s } of lista) {
    const linhas = Array.from({ length: ny }, () => []);
    for (let i = 0; i < s.length; i += 4) {
      const ya = s[i + 1], yb = s[i + 3], sobe = yb > ya, lo = Math.min(ya, yb), hi = Math.max(ya, yb);
      for (let j = Math.max(0, Math.ceil((lo - y0) / h - 0.5)); j < ny; j++) {
        const y = y0 + (j + 0.5) * h;
        if (y >= hi) break;
        if (y < lo) continue;
        linhas[j].push([s[i] + ((y - ya) / (yb - ya)) * (s[i + 2] - s[i]), sobe ? 1 : -1]);
      }
    }
    const w = new Uint8Array(nx * ny);
    linhas.forEach((l, j) => {
      if (l.reduce((a, q) => a + q[1], 0)) return; // malha aberta nesta linha
      l.sort((a, b) => a[0] - b[0]);
      let k = 0, c = 0;
      for (let i = 0; i < nx; i++) {
        const x = x0 + (i + 0.5) * h;
        while (k < l.length && l[k][0] <= x) c += l[k++][1];
        if (c) { w[j * nx + i] = Math.min(9, Math.abs(c)); total[j * nx + i] = Math.min(99, total[j * nx + i] + Math.abs(c)); }
      }
    });
    porParte.push({ parte, w });
  }
  // a mancha que tem o ponto (ou a mais perto dele)
  let ini = -1, dm = LONGE;
  for (let c = 0; c < total.length; c++) {
    if (!total[c]) continue;
    const d = Math.max(0, Math.hypot(x0 + ((c % nx) + 0.5) * h - px, y0 + (Math.floor(c / nx) + 0.5) * h - py) - h);
    if (d < dm) { dm = d; ini = c; if (!d) break; }
  }
  if (ini < 0) return null;
  // alcance: junta também as manchas a até tantos mm (a gola em volta do pescoço)
  const juntar = (alcance) => {
    const mancha = new Uint8Array(nx * ny), pilha = [ini], celulas = [];
    mancha[ini] = 1;
    while (pilha.length) {
      const c = pilha.pop();
      celulas.push(c);
      for (const q of [c - 1, c + 1, c - nx, c + nx]) if (total[q] && !mancha[q]) { mancha[q] = 1; pilha.push(q); }
      if (alcance) { // pula vãos de até "alcance" mm
        const k = Math.ceil(alcance / h), i = c % nx, j = Math.floor(c / nx);
        if ([c - 1, c + 1, c - nx, c + nx].every((q) => total[q])) continue;
        for (let b = Math.max(0, j - k); b <= Math.min(ny - 1, j + k); b++) for (let a = Math.max(0, i - k); a <= Math.min(nx - 1, i + k); a++) {
          const q = b * nx + a;
          if (total[q] && !mancha[q] && (a - i) ** 2 + (b - j) ** 2 <= k * k) { mancha[q] = 1; pilha.push(q); }
        }
      }
    }
    let dobro = 0;
    const cx = [Infinity, Infinity, -Infinity, -Infinity];
    for (const c of celulas) {
      if (total[c] > 1) dobro++;
      const i = c % nx, j = Math.floor(c / nx);
      cx[0] = Math.min(cx[0], i); cx[1] = Math.min(cx[1], j); cx[2] = Math.max(cx[2], i); cx[3] = Math.max(cx[3], j);
      for (const q of [c - 1, c + 1, c - nx, c + nx, c - nx - 1, c - nx + 1, c + nx - 1, c + nx + 1]) if (!mancha[q]) mancha[q] = 2; // uma beirada
    }
    if (alcance) { // a beirada larga pega também as pontinhas soltas em volta
      const k = Math.ceil(alcance / h);
      for (const c of celulas) {
        const i = c % nx, j = Math.floor(c / nx);
        if ([c - 1, c + 1, c - nx, c + nx].every((q) => mancha[q] === 1)) continue;
        for (let b = Math.max(0, j - k); b <= Math.min(ny - 1, j + k); b++) for (let a = Math.max(0, i - k); a <= Math.min(nx - 1, i + k); a++) if (!mancha[b * nx + a] && (a - i) ** 2 + (b - j) ** 2 <= k * k) mancha[b * nx + a] = 2;
      }
    }
    const areas = porParte.map(({ parte, w }) => ({ parte, area: celulas.reduce((k, c) => k + (w[c] ? 1 : 0), 0) * h * h })).filter((x) => x.area).sort((a, b) => b.area - a.area);
    const pega = (xy) => {
      for (let i = 0; i < xy.length; i += 2) {
        const a = Math.floor((xy[i] - x0) / h), b = Math.floor((xy[i + 1] - y0) / h);
        if (a >= 0 && b >= 0 && a < nx && b < ny && mancha[b * nx + a]) return true;
      }
      return false;
    };
    const area = celulas.length * h * h;
    return {
      alargar: juntar, dist: dm, area, sobra: dobro * h * h > 0.5 ? dobro / celulas.length : 0, partes: areas, principal: areas[0].parte, pega,
      caixa: [x0 + (cx[0] - 1) * h, y0 + (cx[1] - 1) * h, x0 + (cx[2] + 2) * h, y0 + (cx[3] + 2) * h],
    };
  };
  return juntar(0);
}

/** As peças se atravessam nesta junta? (um furo numa delas ficaria tapado pela outra) */
export const seAtravessam = (junta) => !!junta && junta.sobra > SOBRA_MIN;
