// Emenda com perfil (etapa 2.5b): degrau e rabo de andorinha.
//
// O corte deixa de ser reto: o próprio formato da emenda trava as partes.
//   degrau:           o corte vira um degrau visto de lado: metade da face fica no plano,
//                     a outra metade "altura" acima, com um degrau no meio. As partes não
//                     escorregam de lado e a cola ganha área.
//   rabo de andorinha: a parte de baixo ganha um dente que se alarga para a ponta (15°
//                     de cada lado), e a de cima, o encaixe. As partes entram deslizando
//                     ao longo do dente e não se separam puxando.
// O perfil (visto de lado) corre pela face inteira na direção comprida dela ("t"); "e" é
// a direção de través. Fica no meio da face, pela largura na direção "e".
//
// Como: com o manifold-3d (conta de sólidos). O cortador é o perfil desenhado no plano
// (e, normal) e puxado ao longo de "t". A parte de baixo é a peça ∩ cortador; a de cima,
// a peça − (o cortador com a folga). A folga fica só nas faces que travam (os lados e o
// topo do dente, a parede do degrau); as faces planas no plano encostam sem folga, então
// a emenda fica rente por fora e o número da emenda (2.4b) acha a face no plano.
// Sem conectores (o formato já trava). A pintura continua (js/oficina/ops/booleana.js).
//
// Receita: emenda: { tipo: 'degrau' | 'andorinha', altura: 'auto' | mm, giro: 0 | 90,
//                    folga }
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { PAREDE } from '../padroes.js';
import { naRegiao, distanciaABorda, dentro } from '../nucleo/encaixes.js';
import { trianguloPerto, primeiroToque } from './conectores.js';
import { coord } from './recortar.js';
import { paraManifold, deVolta, matrizDe, ErroBooleana } from './booleana.js';

export const TIPOS_EMENDA = Object.freeze(['reta', 'degrau', 'andorinha']);
export const ANGULO_ANDORINHA = 15; // graus de cada lado
export const ALTURA_EMENDA = Object.freeze([2, 12]); // mm (mín., máx.)
export const FAIXA_EMENDA = ALTURA_EMENDA[1] + 2; // mm em volta do plano onde a emenda pode mexer
export const PONTE_MAX = 20; // mm: ponte que a A1 faz sem suporte em PLA (o teto do encaixe)

const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const TAN = Math.tan((ANGULO_ANDORINHA * Math.PI) / 180);

/** Nome da emenda, para os avisos e o rótulo. */
export function nomeDaEmenda(tipo) {
  return tipo === 'andorinha' ? 'rabo de andorinha' : tipo === 'degrau' ? 'degrau' : 'emenda reta';
}

/** A emenda da receita, ou null (reta). */
export function emendaDaReceita(p) {
  const e = p && p.emenda;
  if (!e || !TIPOS_EMENDA.includes(e.tipo) || e.tipo === 'reta') return null;
  const alt = Number(e.altura);
  return {
    tipo: e.tipo,
    altura: Number.isFinite(alt) && alt > 0 ? Math.min(ALTURA_EMENDA[1], Math.max(ALTURA_EMENDA[0], alt)) : 'auto',
    giro: Number(e.giro) === 90 ? 90 : 0,
    folga: Number.isFinite(e.folga) ? e.folga : null,
  };
}

// ---------------------------------------------------------------------------
// onde e de que tamanho

/** Centro de área (x, y) de um contorno (xy = [x0, y0, …]). */
function centroDoContorno(xy) {
  let a = 0, cx = 0, cy = 0;
  const k = xy.length / 2;
  for (let i = 0, j = k - 1; i < k; j = i++) {
    const x0 = xy[j * 2], y0 = xy[j * 2 + 1], x1 = xy[i * 2], y1 = xy[i * 2 + 1];
    const c = x0 * y1 - x1 * y0;
    a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
  }
  if (Math.abs(a) < 1e-12) return [xy[0], xy[1]];
  return [cx / (3 * a), cy / (3 * a)];
}

/** Direção comprida (radianos no plano) dos pontos do contorno. */
function eixoComprido(xy) {
  let mx = 0, my = 0;
  const k = xy.length / 2;
  for (let i = 0; i < k; i++) { mx += xy[i * 2]; my += xy[i * 2 + 1]; }
  mx /= k; my /= k;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < k; i++) { const x = xy[i * 2] - mx, y = xy[i * 2 + 1] - my; sxx += x * x; syy += y * y; sxy += x * y; }
  return 0.5 * Math.atan2(2 * sxy, sxx - syy);
}

/**
 * Trecho da reta (c + s·d) dentro da região: os cruzamentos com as bordas, em pares.
 * Devolve [s0, s1] do trecho que tem s = 0 (ou o mais comprido).
 */
function trechoNaRegiao(R, c, d) {
  const ss = [];
  for (const l of [R.fora, ...R.furos]) {
    const xy = l.xy, k = xy.length / 2;
    // lado de cada ponto em relação à reta (≥ 0 conta como "acima"): um canto exatamente
    // na reta conta uma vez só, sem depender de arredondamento
    const lado = (x, y) => d[0] * (y - c[1]) - d[1] * (x - c[0]) >= 0;
    for (let i = 0, j = k - 1; i < k; j = i++) {
      const ax = xy[j * 2], ay = xy[j * 2 + 1], bx = xy[i * 2], by = xy[i * 2 + 1];
      if (lado(ax, ay) === lado(bx, by)) continue;
      const ex = bx - ax, ey = by - ay;
      const den = d[0] * ey - d[1] * ex;
      if (Math.abs(den) < 1e-15) continue;
      const wx = ax - c[0], wy = ay - c[1];
      ss.push((wx * ey - wy * ex) / den);
    }
  }
  ss.sort((a, b) => a - b);
  let melhor = null;
  for (let i = 0; i + 1 < ss.length; i += 2) {
    const tr = [ss[i], ss[i + 1]];
    if (tr[0] <= 0 && tr[1] >= 0) return tr;
    if (!melhor || tr[1] - tr[0] > melhor[1] - melhor[0]) melhor = tr;
  }
  return melhor;
}

/**
 * Tamanhos do perfil numa face de largura "largura" (na direção de través):
 * degrau: h = altura do degrau; andorinha: w = largura do dente na raiz, h = altura,
 * ponta = largura na ponta. null se não cabe com parede.
 */
export function medidasDoPerfil(tipo, largura, folga, alturaPedida = 'auto') {
  if (tipo === 'degrau') {
    // cada metade da face precisa de pelo menos 2 paredes de largura
    if (largura / 2 < 2 * PAREDE + folga) return null;
    const h = alturaPedida === 'auto' ? Math.min(10, Math.max(3, Math.round(largura * 0.25 * 2) / 2)) : alturaPedida;
    return { tipo, h, largura };
  }
  // andorinha: o encaixe precisa de parede dos dois lados da ponta
  const caber = (w, h) => (largura - (w + 2 * h * TAN)) / 2 - folga >= PAREDE;
  if (alturaPedida !== 'auto') {
    const h = alturaPedida;
    for (let w = Math.min(16, largura * 0.35); w >= 3; w -= 0.5) if (caber(w, h)) return { tipo, w, h, ponta: w + 2 * h * TAN, largura };
    return null;
  }
  for (let w = Math.min(16, Math.round(largura * 0.3 * 2) / 2); w >= 3; w -= 0.5) {
    const h = Math.min(10, Math.max(2.5, Math.round(w * 0.6 * 2) / 2));
    if (caber(w, h)) return { tipo, w, h, ponta: w + 2 * h * TAN, largura };
  }
  return null;
}

/**
 * Onde vai o perfil nesta parte (a maior região da seção) e de que tamanho.
 * Confere a fundura: as partes precisam de material além do perfil (com parede).
 * Devolve { tipo, ang (direção "t" no plano), cx, cy, h, w, ponta, largura } ou null + aviso.
 */
export function escolherPerfil(trab, geo, L, regMenos, regMais, emenda, folga, nome, avisos) {
  const area = (R) => Math.abs(R.fora.area) - R.furos.reduce((a, f) => a + Math.abs(f.area), 0);
  const R = [...regMenos].sort((a, b) => area(b) - area(a))[0];
  if (!R) return null;
  const outro = regMais.find((q) => dentro(q.fora.xy, R.fora.xy[0], R.fora.xy[1])) || regMais[0];
  const angT = eixoComprido(R.fora.xy) + (emenda.giro === 90 ? Math.PI / 2 : 0);
  const dT = [Math.cos(angT), Math.sin(angT)], dE = [-dT[1], dT[0]];
  const c0 = centroDoContorno(R.fora.xy);
  const tr = trechoNaRegiao(R, c0, dE);
  if (!tr) return null;
  const largura = tr[1] - tr[0];
  const meio = (tr[0] + tr[1]) / 2;
  const cx = c0[0] + dE[0] * meio, cy = c0[1] + dE[1] * meio;
  const pedida = emenda.altura;
  const alturas = pedida === 'auto' ? ['auto'] : [pedida];
  let md = null;
  for (const a of alturas) { md = medidasDoPerfil(emenda.tipo, largura, folga, a); if (md) break; }
  if (!md) {
    avisos.push(`Em "${nome}" a face é estreita demais para o ${nomeDaEmenda(emenda.tipo)} (${fmt(largura)} mm de largura): cortei reto. Use biscoito ou pino.`);
    return null;
  }
  // fundura: material além do perfil, dos dois lados (pelo meio da face, ao longo de "t")
  const passa = (m) => {
    const tt = trechoNaRegiao(R, [cx, cy], dT);
    if (!tt) return false;
    const testes = [];
    const k = 9;
    for (let i = 1; i < k; i++) {
      const s = tt[0] + ((tt[1] - tt[0]) * i) / k;
      if (m.tipo === 'degrau') {
        // a metade alta (e < 0) entra na parte de cima
        testes.push({ off: -largura / 4, s, lado: 1, precisa: m.h + PAREDE });
      } else {
        testes.push({ off: 0, s, lado: 1, precisa: m.h + folga + PAREDE });
      }
    }
    let ok = 0, total = 0, meioOk = true;
    for (const q of testes) {
      const x = cx + dT[0] * q.s + dE[0] * q.off, y = cy + dT[1] * q.s + dE[1] * q.off;
      if (!naRegiao(R, x, y) || (outro && !naRegiao(outro, x, y))) continue;
      if (distanciaABorda(R, x, y) < PAREDE) continue;
      total++;
      const cand = trianguloPerto(trab, geo, L, x, y, 0.5);
      const { n, off, base: { u, v } } = geo;
      const o = [0, 1, 2].map((e) => n[e] * off + u[e] * x + v[e] * y);
      const d = [n[0] * q.lado, n[1] * q.lado, n[2] * q.lado];
      const toque = primeiroToque(trab, L, cand, o, d);
      if (toque >= q.precisa) ok++;
      else if (Math.abs(q.s - (tt[0] + tt[1]) / 2) < (tt[1] - tt[0]) / 6) meioOk = false;
    }
    return total > 0 && meioOk && ok >= total * 0.5;
  };
  while (md && !passa(md)) {
    // mais baixo
    const h = md.h - 1;
    if (h < ALTURA_EMENDA[0]) { md = null; break; }
    md = medidasDoPerfil(emenda.tipo, largura, folga, h);
  }
  if (!md) {
    avisos.push(`Em "${nome}" a peça é fina demais para o ${nomeDaEmenda(emenda.tipo)} (precisa de 1,2 mm de parede além dele): cortei reto. Use biscoito ou pino.`);
    return null;
  }
  if (pedida !== 'auto' && md.h < pedida - 1e-9) avisos.push(`Em "${nome}" o ${nomeDaEmenda(emenda.tipo)} ficou mais baixo: ${fmt(md.h)} mm (o mais alto que cabia com parede).`);
  return { ...md, ang: angT, cx, cy };
}

// ---------------------------------------------------------------------------
// o cortador

/**
 * Contorno do perfil (lado de baixo, anti-horário) no plano (e, normal), com o meio em 0.
 * Com folga: o mesmo contorno com as faces que travam afastadas "folga" (as planas, não).
 */
export function contornoDoPerfil(pf, B, folga = 0) {
  if (pf.tipo === 'degrau') {
    return [[-B, -B], [B, -B], [B, 0], [folga, 0], [folga, pf.h], [-B, pf.h]];
  }
  // os lados do dente, afastados "folga" na perpendicular (inclinados 15°)
  const raiz = pf.w / 2 + folga / Math.cos((ANGULO_ANDORINHA * Math.PI) / 180);
  const h = pf.h + folga, topo = raiz + h * TAN;
  return [[-B, -B], [B, -B], [B, 0], [raiz, 0], [topo, h], [-topo, h], [-raiz, 0], [-B, 0]];
}

/** As direções do perfil no mundo: e (de través), n (normal do corte), t (ao longo). */
function eixosDoPerfil(pf, geo) {
  const { u, v } = geo.base, n = geo.n;
  const dE = [-Math.sin(pf.ang), Math.cos(pf.ang)];
  const e = [0, 1, 2].map((k) => u[k] * dE[0] + v[k] * dE[1]);
  const t = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]];
  const o = [0, 1, 2].map((k) => n[k] * geo.off + u[k] * pf.cx + v[k] * pf.cy);
  return { e, n, t, o };
}

function cortador(wasm, pf, geo, folga, B) {
  const { CrossSection, Manifold } = wasm;
  const cs = new CrossSection([contornoDoPerfil(pf, B, folga)]);
  const poli = cs.toPolygons();
  const ex = Manifold.extrude(cs, 2 * B, 0, 0, [1, 1], true);
  cs.delete();
  const { e, n, t, o } = eixosDoPerfil(pf, geo);
  const m = ex.transform(matrizDe(e, n, t, o));
  ex.delete();
  return { m, poli };
}

/**
 * Faces da emenda de cada lado, no mundo: [{ n (normal para fora da parte), off }].
 * Servem para deitar a parte sem deixar o encaixe pendurado.
 */
function facetas(poli, pf, geo, B, sinal) {
  const { e, n, o } = eixosDoPerfil(pf, geo);
  const r = [];
  for (const anel of poli) {
    const k = anel.length;
    for (let i = 0; i < k; i++) {
      const [x0, y0] = anel[i], [x1, y1] = anel[(i + 1) % k];
      if (Math.abs(y0) > B * 0.9 || Math.abs(y1) > B * 0.9) continue; // o fundo e os lados longe (fora da peça)
      const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy);
      if (l < 1e-6) continue;
      // normal para fora do contorno (anti-horário): (dy, −dx)
      const nx = (dy / l) * sinal, ny = (-dx / l) * sinal;
      const N = [0, 1, 2].map((q) => e[q] * nx + n[q] * ny);
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      const P = [0, 1, 2].map((q) => o[q] + e[q] * mx + n[q] * my);
      // o teto do encaixe (parte de cima do rabo de andorinha), virado para a mesa, é uma
      // ponte curta entre os dois lados do encaixe: imprime sem suporte
      const ponte = pf.tipo === 'andorinha' && sinal < 0 && Math.abs(y0 - y1) < 1e-9 && y0 > 1e-6 && l <= PONTE_MAX;
      r.push({ n: N, off: P[0] * N[0] + P[1] * N[1] + P[2] * N[2], ...(ponte ? { ponte: true } : {}) });
    }
  }
  return r;
}

/**
 * Corta a parte (triângulos L) com o perfil. Devolve { menos, mais, facetas: { menos, mais } }
 * (os lados no formato do corte) ou lança ErroBooleana.
 */
export function cortarComPerfil(wasm, trab, geo, L, nL, { O, E, corDe, sinal }, pf, folga) {
  // tamanho do cortador: maior que a parte
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nL * 3; i++) for (let k = 0; k < 3; k++) { const x = coord(trab, L[i], k); if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
  // (o meio do perfil está na seção da parte: nada da parte fica mais longe que a diagonal)
  const B = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) + 10;
  const corpo = paraManifold(wasm, trab, L, nL, { inverter: sinal < 0 });
  const K = cortador(wasm, pf, geo, 0, B), K2 = cortador(wasm, pf, geo, folga, B);
  const soltar = [corpo.m, K.m, K2.m];
  try {
    const a = corpo.m.intersect(K.m), b = corpo.m.subtract(K2.m);
    soltar.push(a, b);
    if (a.status() !== 'NoError' || b.status() !== 'NoError') throw new ErroBooleana('a conta de sólidos falhou');
    if (a.isEmpty() || b.isEmpty()) throw new ErroBooleana('uma das partes ficou vazia');
    const ent = { ...corpo };
    const menos = deVolta(trab, a, ent, { O, E, corDe });
    const mais = deVolta(trab, b, ent, { O, E, corDe });
    return { menos, mais, facetas: { menos: facetas(K.poli, pf, geo, B, 1), mais: facetas(K2.poli, pf, geo, B, -1) } };
  } finally {
    for (const m of soltar) m.delete();
  }
}
