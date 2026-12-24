// Formas livres (aba Criar, C9): ligar dois contornos, seguir um caminho, a casca vazada
// enrolada (luminária) e a treliça.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm; peças apoiadas em z = 0.

import { desenhar } from '../desenhos.js';
import { empilhar } from '../camadas.js';
import { extrudar, novaMontagem } from '../extrudar.js';
import { caixa, circulo, deContornos, inflar, intersecao, mover, poligonosParaExtrudar, retangulo, riscoGrosso, subtrair, unir, ESCALA } from '../formas2d.js';
import { dividirEmPlanos } from '../malha-planos.js';
import { comSolidos } from '../solidos.js';
import { achatar } from '../tracado.js';
import { alturaDoCorte } from './tabela-mais.js';

const VOLTA = 2 * Math.PI, QUARTO = Math.PI / 2;

/**
 * Anéis quaisquer ligados um no outro: { pts: [x, y, x, y…], z } ou { centro: true, z }. Todos com
 * o mesmo número de pontos; a ordem é a de js/base/torno.js (sólido à esquerda de quem percorre).
 */
function ligarAneis(mo, aneis) {
  const feitos = aneis.map((a) => {
    const inicio = mo.pos.tamanho / 3;
    if (a.centro) mo.pos.push3(0, 0, a.z); else for (let i = 0; i < a.pts.length; i += 2) mo.pos.push3(a.pts[i], a.pts[i + 1], a.z);
    return { ...a, inicio };
  });
  const aro = !feitos[0].centro && !feitos[feitos.length - 1].centro, n = aneis.find((a) => a.pts).pts.length / 2;
  const d2 = (a, i, b, j) => (a.pts[i * 2] - b.pts[j * 2]) ** 2 + (a.pts[i * 2 + 1] - b.pts[j * 2 + 1]) ** 2;
  for (let i = 0; i + 1 < feitos.length + (aro ? 1 : 0); i++) {
    const a = feitos[i], b = feitos[(i + 1) % feitos.length];
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      if (a.centro) mo.tri.push3(a.inicio, b.inicio + k, b.inicio + j);
      else if (b.centro) mo.tri.push3(a.inicio + j, a.inicio + k, b.inicio);
      else if (d2(a, j, b, k) <= d2(a, k, b, j)) { mo.tri.push3(a.inicio + j, a.inicio + k, b.inicio + k); mo.tri.push3(a.inicio + j, b.inicio + k, b.inicio + j); } else { mo.tri.push3(a.inicio + j, a.inicio + k, b.inicio + j); mo.tri.push3(a.inicio + k, b.inicio + k, b.inicio + j); }
    }
  }
}

// --- ligar dois contornos (C9a) -------------------------------------------------------------------

const poli = (n, a0) => Array.from({ length: n }, (_, k) => [Math.cos(a0 + (VOLTA * k) / n), Math.sin(a0 + (VOLTA * k) / n)]);
/** O contorno num quadrado de lado 1, com o meio em 0, 0: [[x, y]…] no sentido anti-horário. */
function contornoUnidade(id) {
  let p;
  if (id === 'redondo') p = poli(128, 0);
  else if (id === 'triangulo') p = poli(3, QUARTO);
  else if (id === 'hexagono') p = poli(6, 0);
  else if (id === 'estrela') p = Array.from({ length: 10 }, (_, k) => { const a = QUARTO + (Math.PI * k) / 5, r = k % 2 ? 0.5 : 1; return [r * Math.cos(a), r * Math.sin(a)]; });
  else if (id === 'flor' || id === 'coracao') p = desenhar(id, 100).corpo[0].map((q) => [q.x, q.y]);
  else {
    const r = id === 'retangulo' ? 0 : 0.3, k = r ? 12 : 0;
    p = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([sx, sy, q]) => Array.from({ length: k + 1 }, (_, i) => { const a = (q + (k ? i / k : 0)) * QUARTO; return [sx * (1 - r) + r * Math.cos(a), sy * (1 - r) + r * Math.sin(a)]; }));
  }
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return p.map(([x, y]) => [(x - (x0 + x1) / 2) / (x1 - x0), (y - (y0 + y1) / 2) / (y1 - y0)]);
}

/** Onde o raio de ângulo a, saindo do meio, sai do contorno. */
function saida(pts, a) {
  const c = Math.cos(a), s = Math.sin(a);
  let m = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [x0, y0] = pts[j], [x1, y1] = pts[i], d0 = c * y0 - s * x0, d1 = c * y1 - s * x1;
    if ((d0 > 0) === (d1 > 0) && d0 !== 0 && d1 !== 0) continue;
    if (d0 === d1) continue;
    const f = d0 / (d0 - d1);
    if (f < 0 || f > 1) continue;
    m = Math.max(m, (x0 + (x1 - x0) * f) * c + (y0 + (y1 - y0) * f) * s);
  }
  return m;
}

function ligacao(p, mo) {
  const A = contornoUnidade(p.embaixo), B = contornoUnidade(p.emcima), angulo = ([x, y]) => (Math.atan2(y, x) + VOLTA) % VOLTA;
  // os cantos dos dois contornos são pontos da malha; entre eles, um ponto a cada 3°
  const certos = [...new Set([...A, ...B].map((q) => Math.round(angulo(q) * 1e5) / 1e5))].sort((a, b) => a - b).filter((a, i, l) => !i || a - l[i - 1] > 1e-3);
  const angulos = certos.flatMap((a, i) => { const b = i + 1 < certos.length ? certos[i + 1] : certos[0] + VOLTA, n = Math.max(1, Math.ceil((b - a) / (VOLTA / 120) - 0.01)); return Array.from({ length: n }, (_, k) => a + ((b - a) * k) / n); });
  const ponta = (pts, L, F) => angulos.map((a) => { const r = saida(pts, a); return [r * Math.cos(a) * L, r * Math.sin(a) * F]; });
  const de = ponta(A, p.largura, p.fundo), ate = ponta(B, p.larguraCima, p.fundoCima), h = p.altura, giro = (p.giro * Math.PI) / 180;
  const secao = (z) => {
    const f = z / h, bojo = p.barriga * Math.sin(Math.PI * f), c = Math.cos(giro * f), s = Math.sin(giro * f), r = [];
    de.forEach(([x0, y0], i) => {
      let x = x0 + (ate[i][0] - x0) * f, y = y0 + (ate[i][1] - y0) * f;
      const l = Math.hypot(x, y), k = Math.max(0.05, 1 + bojo / l);
      x *= k; y *= k;
      r.push(x * c - y * s, x * s + y * c);
    });
    return r;
  };
  const cai = Math.max(Math.abs(p.larguraCima - p.largura), Math.abs(p.fundoCima - p.fundo)) / 2 + Math.abs(p.barriga) * 2, parede = p.parede * Math.hypot(1, cai / h);
  const passos = (z0) => { const n = Math.max(p.parede ? 6 : 1, Math.ceil((Math.abs(p.giro) / 4) * ((h - z0) / h)), p.barriga ? 24 : 1); return Array.from({ length: n + 1 }, (_, i) => z0 + ((h - z0) * i) / n); };
  const fora = passos(0).map((z) => ({ pts: secao(z), z }));
  if (!p.parede) { ligarAneis(mo, [{ centro: true, z: 0 }, ...fora, { centro: true, z: h }]); return; }
  const dentro = passos(p.piso).map((z) => {
    const borda = secao(z), f = inflar(deContornos([borda]), -parede), l = f.find((c) => c.length > 2 && dentroDe(c));
    if (!l) throw new Error('A parede é grossa demais para este tamanho. Diminua a parede ou aumente a peça.');
    const pts = l.map((q) => [q.x / ESCALA, q.y / ESCALA]), r = [];
    // o mesmo raio que sai do meio e passa em cada ponto de fora
    for (let i = 0; i < borda.length; i += 2) { const a = Math.atan2(borda[i + 1], borda[i]), d = saida(pts, a); r.push(d * Math.cos(a), d * Math.sin(a)); }
    return { pts: r, z };
  }).reverse();
  ligarAneis(mo, p.piso > 0 ? [{ centro: true, z: 0 }, ...fora, ...dentro, { centro: true, z: p.piso }] : [...fora, ...dentro]);
}
/** O meio (0, 0) está dentro do contorno? */
const dentroDe = (c) => { let r = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if ((c[i].y > 0) !== (c[j].y > 0) && 0 < ((c[j].x - c[i].x) * -c[i].y) / (c[j].y - c[i].y) + c[i].x) r = !r; return r; };

// --- seguir um caminho (C9b) ----------------------------------------------------------------------

/** A largura da barra em cada altura: [[largura, z]…] de baixo para cima. */
function corteDaBarra(p) {
  const g = p.grossura, h = alturaDoCorte(p);
  if (p.corte === 'quadrado') return [[g, 0], [g, h]];
  // meia-cana: do meio para cima. Redonda: com uma base chata, para grudar na mesa
  const a0 = p.corte === 'meia' ? 0 : -Math.PI / 3, a1 = QUARTO * 0.93, k = p.corte === 'meia' ? 7 : 12, s0 = Math.sin(a0), s1 = Math.sin(a1);
  return Array.from({ length: k + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / k; return [g * Math.cos(a), (h * (Math.sin(a) - s0)) / (s1 - s0)]; });
}

/** A linha com as duas pontas mais curtas (mm). */
function encurtar(pts, d) {
  if (!(d > 0) || pts.length < 4) return pts;
  const r = [...pts], n = r.length;
  for (const [i, j] of [[0, 2], [n - 2, n - 4]]) { const dx = r[j] - r[i], dy = r[j + 1] - r[i + 1], l = Math.hypot(dx, dy), k = Math.min(d, l * 0.8) / (l || 1); r[i] += dx * k; r[i + 1] += dy * k; }
  return r;
}

function caminho(p) {
  const linhas = p.tracado.contornos.map((c) => ({ fechado: c.fechado, pts: achatar(c, 0.02).flat() })), xs = linhas.flatMap((l) => l.pts.filter((_, i) => i % 2 === 0)), ys = linhas.flatMap((l) => l.pts.filter((_, i) => i % 2 === 1));
  const b = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }, L = b.x1 - b.x0, A = b.y1 - b.y0, dePe = p.pose === 'pe';
  // de pé, a ponta é reta; nos níveis mais finos ela encurta um nada, para um caber dentro do outro
  const risco = (fx, fy, g) => unir(...linhas.map((l) => riscoGrosso(encurtar(l.pts.map((v, i) => (i % 2 ? (v - (b.y0 + b.y1) / 2) * fy : (v - (b.x0 + b.x1) / 2) * fx)), dePe && !l.fechado ? 0.3 * (1 - g / p.grossura) : 0), g, { fechado: l.fechado, pontas: dePe ? 'reta' : 'redonda', cantos: 'redondo' })));
  // o tamanho pedido conta a grossura: mede e acerta
  let fx = L > 0.01 ? Math.max(0.01, (p.largura - p.grossura) / L) : 1, fy = A > 0.01 ? Math.max(0.01, (p.altura - p.grossura) / A) : 1;
  for (let i = 0; i < 3; i++) {
    const c = caixa(risco(fx, fy, p.grossura));
    if (L > 0.01) fx = Math.max(0.01, fx + (p.largura - c.largura) / L);
    if (A > 0.01) fy = Math.max(0.01, fy + (p.altura - c.altura) / A);
  }
  const mo = novaMontagem(), inteiro = caixa(risco(fx, fy, p.grossura)), mx = (inteiro.x0 + inteiro.x1) / 2, my = (inteiro.y0 + inteiro.y1) / 2;
  empilhar(mo, corteDaBarra(p).map(([g, z]) => ({ forma: risco(fx, fy, g), z })));
  const V = mo.pos.final(), h = alturaDoCorte(p);
  for (let i = 0; i < V.length; i += 3) {
    const x = V[i] - mx, y = V[i + 1] - my, z = V[i + 2];
    V[i] = x;
    V[i + 1] = dePe ? h / 2 - z : y;
    V[i + 2] = dePe ? y + inteiro.altura / 2 : z;
  }
  return { V, T: mo.tri.final() };
}

// --- casca vazada (C9d) -----------------------------------------------------------------------------

/** O contorno da casca com a posição e a direção para dentro em cada pedaço do caminho. */
function voltaDaCasca(p) {
  const R = p.diametro / 2, N = 2880, P = [];
  for (let i = 0; i < N; i++) {
    const a = (VOLTA * i) / N;
    if (p.formato === 'ondulada') { const k = 4 * Math.max(2, Math.round(R / 20)), d = Math.min(3, R * 0.07), r = R - d + d * Math.cos(k * a); P.push([r * Math.cos(a), r * Math.sin(a)]); continue; }
    if (p.formato === 'quadrada') { const c = R * 0.35, h = R - c, s = saida([[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([x, y, q]) => Array.from({ length: 25 }, (_, j) => [x * h + c * Math.cos((q + j / 24) * QUARTO), y * h + c * Math.sin((q + j / 24) * QUARTO)])), a); P.push([s * Math.cos(a), s * Math.sin(a)]); continue; }
    P.push([R * Math.cos(a), R * Math.sin(a)]);
  }
  const soma = [0];
  for (let i = 0; i < N; i++) { const a = P[i], b = P[(i + 1) % N]; soma.push(soma[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const S = soma[N];
  /** O ponto a s mm do começo, d mm para dentro. */
  const em = (s, d) => {
    const u = ((s % S) + S) % S;
    let a = 0, b = N;
    while (a + 1 < b) { const m = (a + b) >> 1; if (soma[m] <= u) a = m; else b = m; }
    const f = (u - soma[a]) / (soma[a + 1] - soma[a] || 1), q = (i) => P[(i + N) % N], x = q(a)[0] + (q(a + 1)[0] - q(a)[0]) * f, y = q(a)[1] + (q(a + 1)[1] - q(a)[1]) * f;
    // a direção muda aos poucos de um pedaço para o outro
    const dir = (i) => { const u0 = q(i - 1), u1 = q(i + 1), l = Math.hypot(u1[0] - u0[0], u1[1] - u0[1]); return [-(u1[1] - u0[1]) / l, (u1[0] - u0[0]) / l]; };
    const n0 = dir(a), n1 = dir(a + 1), nx = n0[0] + (n1[0] - n0[0]) * f, ny = n0[1] + (n1[1] - n0[1]) * f, l = Math.hypot(nx, ny);
    return [x + (d * nx) / l, y + (d * ny) / l];
  };
  return { S, em };
}

const pontos = (pts) => [pts.map(([x, y]) => ({ x: Math.round(x * ESCALA), y: Math.round(y * ESCALA) }))];
/** Os furos na casca aberta (s para o lado, z para cima), que se repetem certinho na emenda: { furos, W }. */
function furosDaCasca(p, S) {
  const n = Math.max(3, Math.round(S / (p.vao + p.barra))), px = Math.round((S / n) * ESCALA) / ESCALA, W = Math.round(n * px * ESCALA) / ESCALA;
  return { W, furos: fileiras(p, n, px, W) };
}
function fileiras(p, n, px, W) {
  const z0 = p.aro, z1 = p.altura - p.aro, alto = z1 - z0, um = (i, meia) => (i + (meia ? 0.5 : 0) + 0.25) * px, r = [];
  const vao = Math.min(p.vao, px - 1.2);
  if (vao < 0.8 || alto < 2) return [];
  const linhas = (altura, passo) => { const k = Math.max(0, Math.floor((alto - altura) / passo) + 1), sobe = z0 + (alto - (k - 1) * passo) / 2; return Array.from({ length: k }, (_, j) => sobe + j * passo); };
  // cada furo, e a cópia dele do outro lado da emenda (andando micrômetros inteiros: o corte sai igual)
  const por = (z, j, forma) => { for (let i = 0; i < n; i++) { const f = forma(um(i, j % 2), z); r.push(...f, ...mover(f, -W, 0), ...mover(f, W, 0)); } };
  if (p.padrao === 'furos') linhas(vao, px * 0.87).forEach((z, j) => por(z, j, (x, y) => pontos(poli(vao > 12 ? 32 : 24, 0).map(([c, s]) => [x + (c * vao) / 2, y + (s * vao) / 2]))));
  else if (p.padrao === 'colmeia') { const a = vao / 2, c = vao / Math.sqrt(3); linhas(2 * c, px * 0.866).forEach((z, j) => por(z, j, (x, y) => pontos([[x, y - c], [x + a, y - c / 2], [x + a, y + c / 2], [x, y + c], [x - a, y + c / 2], [x - a, y - c / 2]]))); } else if (p.padrao === 'listras') {
    // fendas em pé, com ponta em cima (fecha sem suporte); peça alta ganha travessas
    const k = Math.max(1, Math.round(alto / 70)), cada = (alto - (k - 1) * Math.max(3, p.barra)) / k, a = vao / 2;
    for (let j = 0; j < k; j++) { const y = z0 + j * (cada + Math.max(3, p.barra)); if (cada > vao) por(y, 0, (x, q) => pontos([[x - a, q], [x + a, q], [x + a, q + cada - a], [x, q + cada], [x - a, q + cada - a]])); }
  } else {
    // losangos: barras em diagonal; em cima e embaixo o desenho é cortado pelo aro
    const linhasL = Math.max(1, Math.round(alto / (px * 1.4))), py = alto / linhasL, a = px / 2, c = py / 2, f = 1 - (p.barra / 2) * Math.hypot(1 / a, 1 / c);
    if (f < 0.15) return [];
    for (let j = 0; j <= 2 * linhasL; j++) por(z0 + j * c, j, (x, y) => pontos([[x, y - c * f], [x + a * f, y], [x, y + c * f], [x - a * f, y]]));
    // (cada furo cortado pelo aro ainda precisa ter tamanho de furo)
    return intersecao(unir(r), retangulo(-W, z0, 2 * W, z1)).filter((q) => { const b = caixa([q]); return b.largura > 0.8 && b.altura > 0.8; });
  }
  return unir(r);
}

function luminaria(p) {
  const { S, em } = voltaDaCasca(p), { W, furos } = furosDaCasca(p, S), tira = retangulo(0, 0, W, p.altura);
  if (!furos.length) throw new Error('Não cabe nenhum furo nesta casca. Diminua o furo ou o aro.');
  if (furos.length > 9000) throw new Error('São furos demais. Aumente o tamanho deles.');
  const mo = novaMontagem();
  // (sem o recuo de 2 µm de poligonosParaExtrudar nas pontas: elas se encontram na emenda)
  extrudar(mo, poligonosParaExtrudar(subtrair(tira, furos)), 0, p.parede);
  const lados = Math.min(160, Math.max(64, 4 * Math.round(S / 10)));
  let { V, T } = dividirEmPlanos(mo.pos.final(), mo.tri.final(), 0, Array.from({ length: lados - 1 }, (_, i) => (W * (i + 1)) / lados));
  // enrola: s vira o caminho em volta, a altura da tira vira z, e a grossura vai para dentro
  const beira = (x) => (x < 0.01 ? 0 : x > W - 0.01 ? 1 : -1), pontas = [], troca = new Uint32Array(V.length / 3), P = new Float64Array(V.length);
  for (let i = 0; i < V.length / 3; i++) {
    const lado = beira(V[i * 3]), z = Math.max(0, Math.min(p.altura, V[i * 3 + 1] < 0.01 ? 0 : V[i * 3 + 1] > p.altura - 0.01 ? p.altura : V[i * 3 + 1])), d = V[i * 3 + 2], [x, y] = em(lado >= 0 ? 0 : (V[i * 3] / W) * S, d);
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    troca[i] = i;
    if (lado === 0) pontas.push(i);
  }
  for (let i = 0; i < V.length / 3; i++) {
    if (beira(V[i * 3]) !== 1) continue;
    const par = pontas.find((j) => Math.abs(V[j * 3 + 1] - V[i * 3 + 1]) < 0.012 && Math.abs(V[j * 3 + 2] - V[i * 3 + 2]) < 0.012);
    if (par === undefined) throw new Error('Não consegui fechar a emenda desta casca. Mude um pouco o tamanho do furo.');
    troca[i] = par;
  }
  // as duas pontas da tira se soldam: as faces delas somem
  const fica = [];
  for (let t = 0; t < T.length; t += 3) {
    const l = [T[t], T[t + 1], T[t + 2]], b = l.map((i) => beira(V[i * 3]));
    if (b[0] >= 0 && b[0] === b[1] && b[1] === b[2]) continue;
    const [a, c, e] = l.map((i) => troca[i]);
    fica.push(a, e, c); // (a grossura vai para dentro: a tira vira do avesso)
  }
  ({ V, T } = enxugar(P, fica));
  if (!(p.piso > 0)) return { V, T };
  // o fundo, com o furo do soquete
  const borda = Array.from({ length: lados }, (_, i) => em((S * i) / lados, p.parede / 2)).flat(), prato = deContornos([borda]), m2 = novaMontagem();
  extrudar(m2, poligonosParaExtrudar(p.soquete > 1 ? subtrair(prato, circulo(0, 0, p.soquete / 2)) : prato), 0, p.piso);
  return comSolidos(({ de, soma }) => soma(de({ V, T }), de({ V: m2.pos.final(), T: m2.tri.final() })));
}

/** Só os pontos usados. */
function enxugar(V, T) {
  const novo = new Map(), P = [], I = new Uint32Array(T.length);
  T.forEach((v, i) => { let k = novo.get(v); if (k === undefined) { k = novo.size; novo.set(v, k); P.push(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]); } I[i] = k; });
  return { V: Float64Array.from(P), T: I };
}

// --- treliça (C9d) -----------------------------------------------------------------------------------

export const MAX_TRELICA = 30000; // pontos da grade: mais que isso não cabe no PC de 4 GB
/** O lado da grade que faz a treliça, ou 0 se a peça é grande demais para esta célula. */
export function gradeDaTrelica({ largura, fundo, altura, celula }) {
  const lado = Math.max(celula / 7, Math.cbrt((largura * fundo * altura) / MAX_TRELICA));
  return lado <= celula / 5 ? lado : 0;
}

function trelica(p) {
  const lado = gradeDaTrelica(p), { largura: L, fundo: F, altura: H } = p;
  if (!lado) throw new Error(`Esta peça é grande demais para células de ${p.celula.toLocaleString('pt-BR')} mm. Aumente a célula ou use uma peça menor.`);
  return comSolidos(({ guardar, soma, menos, cruza, Manifold }) => {
    // giroide: uma superfície só, sem ponta solta, que imprime sem suporte
    const k = VOLTA / p.celula, limite = p.parede * k * 0.72, x0 = L / 2 + lado, y0 = F / 2 + lado;
    const g = ([x, y, z]) => Math.sin(k * x) * Math.cos(k * y) + Math.sin(k * y) * Math.cos(k * z) + Math.sin(k * z) * Math.cos(k * x);
    // a parede é o que fica entre as duas superfícies (cada uma é lisa: a grade pode ser grossa)
    const ate = (v) => guardar(Manifold.levelSet((q) => v - g(q), { min: [-x0, -y0, -lado], max: [x0, y0, H + lado] }, lado));
    const giro = menos(ate(limite), ate(-limite)), bloco = guardar(guardar(Manifold.cube([L, F, H], true)).translate([0, 0, H / 2]));
    const m = semMigalhas(cruza(giro, bloco), guardar), a = Math.min(p.aro, H / 2 - 0.1);
    if (!(a > 0)) return m;
    const chapa = (z) => guardar(guardar(Manifold.cube([L, F, a], true)).translate([0, 0, z]));
    return soma(m, chapa(a / 2), chapa(H - a / 2));
  });
}

/** Só os pedaços de verdade: o corte da treliça deixa lascas soltas na beira. */
export function semMigalhas(m, guardar) {
  const l = m.decompose().map(guardar), maior = Math.max(...l.map((x) => x.volume())), ficam = l.filter((x) => x.volume() > maior * 0.05);
  return ficam.length === l.length ? m : ficam.length === 1 ? ficam[0] : guardar(m.constructor.union(ficam));
}

export const LIVRES = {
  ligacao(p) { const mo = novaMontagem(); ligacao(p, mo); return { V: mo.pos.final(), T: mo.tri.final() }; },
  caminho, luminaria, trelica,
};
