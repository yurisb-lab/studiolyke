// Vazados (aba Criar, C5b): colmeia, furos redondos, losangos e listras dentro de uma região, com
// margem e parede mínima. Só entra furo inteiro; as listras são cortadas na margem.
//
//   PADROES_DE_VAZADO                    [{ id, nome }]
//   vazar(regiao, { padrao, vao, parede, margem })   → forma do Clipper2 com os furos
//
// Colmeia e losango têm a ponta para cima (y): numa parede em pé, imprimem sem suporte.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { caixa, inflar, intersecao, poligonos, retangulo, unir, ESCALA } from './formas2d.js';

export const PADROES_DE_VAZADO = Object.freeze([
  { id: 'colmeia', nome: 'Colmeia' }, { id: 'furos', nome: 'Furos' }, { id: 'losangos', nome: 'Losangos' }, { id: 'listras', nome: 'Listras' },
]);
export const MAX_FUROS = 4000;

const RAIZ3 = Math.sqrt(3);
const regular = (n, r, a0) => Array.from({ length: n }, (_, k) => [r * Math.cos(a0 + (2 * Math.PI * k) / n), r * Math.sin(a0 + (2 * Math.PI * k) / n)]);

/** vao: de lado a lado do furo; parede: o que sobra entre dois. */
export function vazar(regiao, { padrao, vao, parede, margem }) {
  const util = inflar(regiao, -margem), c = caixa(util);
  if (!c) return [];
  const passo = vao + parede, mx = (c.x0 + c.x1) / 2, my = (c.y0 + c.y1) / 2;
  if (padrao === 'listras') {
    const n = Math.floor((c.largura + parede) / passo), tiras = [];
    for (let i = 0; i < n; i++) { const x = mx + (i - (n - 1) / 2) * passo; tiras.push(retangulo(x - vao / 2, c.y0 - 1, x + vao / 2, c.y1 + 1)); }
    if (!tiras.length) return [];
    // lasca na beirada (mais fina que meio vão) não vira furo
    return intersecao(inflar(inflar(util, -vao * 0.24), vao * 0.24), unir(...tiras));
  }
  // um furo de cada: os cantos (x, y) a partir do centro, e a grade em que se repete
  const molde = padrao === 'losangos' ? { p: [[vao / 2, 0], [0, vao / 2], [-vao / 2, 0], [0, -vao / 2]], dx: vao + parede * Math.SQRT2, dy: (vao + parede * Math.SQRT2) / 2 }
    : padrao === 'furos' ? { p: regular(Math.max(16, Math.min(48, Math.ceil(vao * 4))), vao / 2, 0), dx: passo, dy: (passo * RAIZ3) / 2 }
      : { p: regular(6, vao / RAIZ3, Math.PI / 6), dx: passo, dy: (passo * RAIZ3) / 2 };
  const polis = poligonos(util).flatMap((x) => [x.fora, ...x.furos]);
  const arestas = [];
  for (const l of polis) for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2) arestas.push([l[j], l[j + 1], l[i], l[i + 1]]);
  const raio = Math.max(...molde.p.map((p) => Math.hypot(...p)));
  const cabe = (x, y) => {
    let dentro = false, perto = false;
    for (const [ax, ay, bx, by] of arestas) {
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) dentro = !dentro;
      const ex = bx - ax, ey = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
      if (Math.hypot(x - ax - ex * t, y - ay - ey * t) < raio) perto = true;
    }
    if (!dentro) return false;
    if (!perto) return true;
    // perto da margem: cada canto e cada lado do furo têm de estar dentro
    return molde.p.every(([px, py], i) => {
      const [qx, qy] = molde.p[(i + 1) % molde.p.length], p = [x + px, y + py], q = [x + qx, y + qy];
      let d = false;
      for (const [ax, ay, bx, by] of arestas) {
        if ((ay > p[1]) !== (by > p[1]) && p[0] < ((bx - ax) * (p[1] - ay)) / (by - ay) + ax) d = !d;
        const o = (ux, uy, vx, vy, wx, wy) => (vx - ux) * (wy - uy) - (vy - uy) * (wx - ux);
        if (o(...p, ...q, ax, ay) * o(...p, ...q, bx, by) < 0 && o(ax, ay, bx, by, ...p) * o(ax, ay, bx, by, ...q) < 0) return false;
      }
      return d;
    });
  };
  const nx = Math.ceil(c.largura / molde.dx / 2) + 1, ny = Math.ceil(c.altura / molde.dy / 2) + 1, r = [];
  // a grade centrada num furo ou entre dois: fica a que dá mais furos
  let melhor = [];
  for (const fx of [0, 0.5]) for (const fy of [0, 0.5]) {
    const l = [];
    for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) {
      const x = mx + (i + fx + (j & 1 ? 0.5 : 0)) * molde.dx, y = my + (j + fy) * molde.dy;
      if (l.length < MAX_FUROS && cabe(x, y)) l.push([x, y]);
    }
    if (l.length > melhor.length) melhor = l;
  }
  for (const [x, y] of melhor) r.push(molde.p.map(([px, py]) => ({ x: Math.round((x + px) * ESCALA), y: Math.round((y + py) * ESCALA) })));
  return r;
}
