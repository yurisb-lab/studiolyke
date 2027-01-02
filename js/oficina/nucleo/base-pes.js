// A conta da base para os pés (3.6): o desenho de cada formato, o menor tamanho em que a peça para
// em pé com o nome na frente, e quanto ela aguenta inclinar. Só números: nada aqui muda a malha.
//
// Os formatos são convexos, e isso deixa a conta direta: para cada lado do desenho, o tamanho que
// falta para cada ponto caber com a beirada dele; vale o maior. A frente da peça é o lado −Y.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

const volta = (n, f) => Array.from({ length: n }, (_, k) => f((2 * Math.PI * k) / n));

/** Quadrado de lado 1 com os cantos arredondados. */
function quadrado(r = 0.07) {
  const pts = [];
  [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]].forEach(([sx, sy, a0]) => {
    for (let k = 0; k <= 6; k++) { const a = ((a0 + k * 15) * Math.PI) / 180; pts.push([sx * (0.5 - r) + r * Math.cos(a), sy * (0.5 - r) + r * Math.sin(a)]); }
  });
  return pts;
}

/** Escudo visto de cima: reto atrás, com a ponta na frente. */
function escudo() {
  const lado = Array.from({ length: 15 }, (_, k) => { const t = k / 14; return [0.5 * (1 - t ** 1.9), 0.02 - 0.62 * t]; });
  return [[0.5, 0.5], [-0.5, 0.5], ...lado.slice(0, -1).map(([x, y]) => [-x, y]), [0, -0.6], ...lado.slice(0, -1).reverse()];
}

// contornos de largura 1, no sentido anti-horário, com o meio por dentro
const FORMATOS = Object.freeze({
  redonda: { nome: 'Redonda', jeitos: [1], pontos: volta(96, (a) => [0.5 * Math.cos(a), 0.5 * Math.sin(a)]) },
  oval: { nome: 'Oval', jeitos: [0.55, 0.65, 0.75, 0.85, 1.2, 1.35, 1.55, 1.8], pontos: volta(96, (a) => [0.5 * Math.cos(a), 0.5 * Math.sin(a)]) },
  octogonal: { nome: 'Octogonal', jeitos: [1], pontos: volta(8, (a) => [(0.5 * Math.cos(a + Math.PI / 8)) / Math.cos(Math.PI / 8), (0.5 * Math.sin(a + Math.PI / 8)) / Math.cos(Math.PI / 8)]) },
  quadrada: { nome: 'Quadrada', jeitos: [1], pontos: quadrado() },
  retangular: { nome: 'Retangular', jeitos: [0.5, 0.6, 0.7, 0.8, 1.25, 1.4, 1.6, 2], pontos: quadrado() },
  escudo: { nome: 'Escudo', jeitos: [1], pontos: escudo() },
});

export const FORMATOS_DA_BASE = Object.freeze(Object.entries(FORMATOS).map(([id, f]) => Object.freeze({ id, nome: f.nome })));

const esticado = (id, jeito) => FORMATOS[id].pontos.map(([x, y]) => [x, y * jeito]);

/** Os lados do contorno: [nx, ny (para fora), distância do meio]. */
function lados(pts) {
  const r = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l > 1e-9) r.push([dy / l, -dx / l, (dy * a[0] - dx * a[1]) / l]);
  }
  return r;
}

/**
 * O menor tamanho do formato em que todos os pontos cabem. pontos: [[x, y, beirada]]. O meio fica
 * em x = cx e anda só para a frente ou para trás. Devolve { jeito, largura, fundo, x, y }.
 */
export function menorBase(formato, pontos, cx) {
  const id = FORMATOS[formato] ? formato : 'redonda';
  let y0 = Infinity, y1 = -Infinity, melhor = null;
  for (const [, y, m] of pontos) { y0 = Math.min(y0, y - m); y1 = Math.max(y1, y + m); }
  for (const jeito of FORMATOS[id].jeitos) {
    const L = lados(esticado(id, jeito)), C = L.map(([nx, ny]) => Math.max(...pontos.map(([x, y, m]) => nx * (x - cx) + ny * y + m)));
    const em = (cy) => { let s = 0; for (let j = 0; j < L.length; j++) { const k = (C[j] - L[j][1] * cy) / L[j][2]; if (k > s) s = k; } return s; };
    // (o tamanho em função do meio é convexo: a busca por terços acha o menor)
    let a = y0 - (y1 - y0), b = y1 + (y1 - y0);
    for (let k = 0; k < 60; k++) { const p = a + (b - a) / 3, q = b - (b - a) / 3; if (em(p) <= em(q)) b = q; else a = p; }
    const y = (a + b) / 2, largura = em(y), area = largura * largura * jeito;
    if (!melhor || area < melhor.area) melhor = { jeito, largura, area, x: cx, y };
  }
  const c = caixa(esticado(id, melhor.jeito));
  return { jeito: melhor.jeito, largura: melhor.largura, fundo: melhor.largura * (c[3] - c[1]), x: melhor.x, y: melhor.y };
}

function caixa(pts) {
  const r = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) { r[0] = Math.min(r[0], x); r[1] = Math.min(r[1], y); r[2] = Math.max(r[2], x); r[3] = Math.max(r[3], y); }
  return r;
}

/** O contorno da base no lugar dela: [[x, y]…], anti-horário. */
export const contornoDaBase = (formato, { jeito, largura, x, y }) => esticado(FORMATOS[formato] ? formato : 'redonda', jeito).map((p) => [p[0] * largura + x, p[1] * largura + y]);

/** Até onde a peça inclina sem tombar, em graus (menos que 0: tomba sozinha). casco: onde ela apoia; centro: [x, y, altura do peso]. */
export function anguloDeTombar(casco, [x, y, altura]) {
  if (casco.length < 3) return -90;
  let menor = Infinity;
  for (const [nx, ny, h] of lados(casco)) menor = Math.min(menor, h - nx * x - ny * y);
  return altura > 0 ? (Math.atan2(menor, altura) * 180) / Math.PI : 90;
}
