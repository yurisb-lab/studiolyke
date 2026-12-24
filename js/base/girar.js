// Girar um desenho em volta do eixo (aba Criar, C4c): meio perfil vira vaso, copo ou puxador.
//
//   regiaoDoPerfil(tracado, { diametro, altura, parede, piso })   o corte da peça (x = distância
//        do eixo, y = altura), como forma do Clipper2. Linha aberta: é o lado de fora; com parede,
//        a peça nasce oca e aberta em cima. Contorno fechado: gira como está.
//   girarRegiao(montagem, forma, graus)   o sólido fechado; menos de 360° ganha as duas tampas
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm; z para cima.

import { biblioteca } from './bibliotecas.js';
import { tampa, indiceDeArestas } from './extrudar.js';
import { achatar } from './tracado.js';
import { deContornos, espelharX, inflar, intersecao, poligonos, retangulo, subtrair, unir } from './formas2d.js';

const GRANDE = 3000;

export function regiaoDoPerfil(tracado, { diametro, altura, parede = 0, piso = 0 }) {
  const crus = tracado.contornos.map((c) => ({ fechado: c.fechado, pts: achatar(c, 0.03).map(([x, y]) => [Math.max(0, x), y]) }));
  const xs = crus.flatMap((c) => c.pts.map((p) => p[0])), ys = crus.flatMap((c) => c.pts.map((p) => p[1]));
  const r = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (!(r > 0) || !(y1 > y0)) return [];
  const fx = diametro / 2 / r, fy = altura / (y1 - y0);
  for (const c of crus) c.pts = c.pts.map(([x, y]) => [x * fx, (y - y0) * fy]);
  const positivo = retangulo(0, 0, GRANDE, GRANDE);
  let forma = [];
  const fechados = crus.filter((c) => c.fechado);
  if (fechados.length) forma = deContornos(fechados.map((c) => c.pts.flat()), { trocando: true });
  for (const { pts } of crus.filter((c) => !c.fechado)) {
    const p = pts[0][1] <= pts[pts.length - 1][1] ? pts : [...pts].reverse(), fim = p[p.length - 1];
    let s = deContornos([[0, p[0][1], ...p.flat(), 0, fim[1]]]);
    if (area2(p, fim[1]) < 0) s = unir(s.map((c) => [...c].reverse()), s);
    if (parede > 0 && fim[0] > parede) {
      // o vão: a peça inteira (com o espelho do outro lado do eixo), aberta para cima, menos a parede
      const inteira = unir(s, espelharX(s), retangulo(-fim[0], fim[1] - 0.01, fim[0], fim[1] + 4 * parede + 5));
      const vao = intersecao(inflar(inteira, -parede, { erro: 0.03 }), retangulo(-GRANDE, Math.max(piso, 0.2), GRANDE, fim[1] + 1));
      s = subtrair(s, vao);
    }
    forma = forma.length ? unir(forma, s) : s;
  }
  return intersecao(forma, positivo);
}
/** Área com sinal do lado de fora fechado no eixo. */
function area2(p, topo) {
  const l = [[0, p[0][1]], ...p, [0, topo]];
  return l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
}

export function girarRegiao(montagem, forma, graus, lados) {
  const { pos, tri } = montagem, inteiro = graus >= 359.99, n = inteiro ? lados : Math.max(2, Math.ceil((lados * graus) / 360));
  const ang = Array.from({ length: inteiro ? n : n + 1 }, (_, k) => (2 * Math.PI * (inteiro ? k / n : (graus / 360) * (k / n))));
  for (const pl of poligonos(forma)) {
    const plano = [], furosIdx = [], v = [];
    for (const l of [pl.fora, ...pl.furos]) {
      const i0 = v.length;
      if (i0) furosIdx.push(i0);
      for (let i = 0; i < l.length; i += 2) {
        const r = l[i], z = l[i + 1], inicio = pos.tamanho / 3, eixo = r < 1e-6;
        plano.push(r, z);
        v.push({ inicio, eixo });
        if (eixo) pos.push3(0, 0, z);
        else for (const a of ang) pos.push3(r * Math.cos(a), r * Math.sin(a), z);
      }
      const m = v.length - i0;
      for (let i = 0; i < m; i++) {
        const a = v[i0 + i], b = v[i0 + ((i + 1) % m)];
        if (a.eixo && b.eixo) continue;
        for (let k = 0; k < n; k++) {
          const k1 = (k + 1) % ang.length;
          if (!a.eixo) tri.push3(a.inicio + k, a.inicio + k1, b.eixo ? b.inicio : b.inicio + k1);
          if (!b.eixo) tri.push3(a.eixo ? a.inicio : a.inicio + k, b.inicio + k1, b.inicio + k);
        }
      }
    }
    if (inteiro) continue;
    const t = tampa(plano, furosIdx, biblioteca('earcut'), indiceDeArestas(plano)), em = (i, k) => v[i].inicio + (v[i].eixo ? 0 : k);
    for (let i = 0; i < t.length; i += 3) {
      tri.push3(em(t[i], 0), em(t[i + 1], 0), em(t[i + 2], 0));
      tri.push3(em(t[i], n), em(t[i + 2], n), em(t[i + 1], n));
    }
  }
}
