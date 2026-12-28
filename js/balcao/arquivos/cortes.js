// "Meus arquivos" (4.9a): olhar a peça de frente para o texto e cortar em fatias.
//
//   LADOS             de que lado da peça está o texto (em cima, na frente…)
//   vistaDe           os pontos da peça girados: x e y no plano do texto, z saindo dele
//   cascas            os corpos soltos da malha (cada letra solta é uma casca)
//   niveis            as alturas em que há face plana (o topo da base, o topo das letras…)
//   corte             o contorno da peça numa altura (uma forma de js/base/formas2d.js)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { Soldador } from '../../base/malha.js';
import { deContornos } from '../../base/formas2d.js';

// Para cada lado: de onde sai cada eixo da vista ([eixo da peça, sinal]). Sempre um giro
// (nunca um espelho), então o texto continua legível.
export const LADOS = Object.freeze({
  cima: { nome: 'em cima', eixos: [[0, 1], [1, 1], [2, 1]] },
  frente: { nome: 'na frente', eixos: [[0, 1], [2, 1], [1, -1]] },
  tras: { nome: 'atrás', eixos: [[0, -1], [2, 1], [1, 1]] },
  direita: { nome: 'no lado direito', eixos: [[1, 1], [2, 1], [0, 1]] },
  esquerda: { nome: 'no lado esquerdo', eixos: [[1, -1], [2, 1], [0, -1]] },
  baixo: { nome: 'embaixo', eixos: [[0, -1], [1, 1], [2, -1]] },
});

/** Os pontos da malha vistos daquele lado. */
export function vistaDe(posicoes, lado = 'cima') {
  const { eixos } = LADOS[lado], n = posicoes.length, P = new Float64Array(n);
  for (let e = 0; e < 3; e++) {
    const [de, s] = eixos[e];
    for (let i = 0; i < n; i += 3) P[i + e] = s * posicoes[i + de];
  }
  return P;
}

/** O caminho de volta: da vista para a peça. */
export function daVista(P, lado = 'cima') {
  const { eixos } = LADOS[lado], n = P.length, r = new Float64Array(n);
  for (let e = 0; e < 3; e++) {
    const [para, s] = eixos[e];
    for (let i = 0; i < n; i += 3) r[i + para] = s * P[i + e];
  }
  return r;
}

/** De que lados há face plana, e quanto (mm²): poupa olhar os que não têm nada. */
export function areaDosLados({ posicoes: p, indices: ix }) {
  const r = Object.fromEntries(Object.keys(LADOS).map((l) => [l, 0]));
  const qual = [['esquerda', 'direita'], ['frente', 'tras'], ['baixo', 'cima']];
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], m = Math.hypot(...n);
    if (!m) continue;
    for (let e = 0; e < 3; e++) if (Math.abs(n[e]) > 0.9995 * m) r[qual[e][n[e] > 0 ? 1 : 0]] += m / 2;
  }
  return r;
}

/**
 * Os corpos soltos de cada parte da malha: [{ parte, tris }] (parte = índice em
 * todasAsPartes; tris = Uint32Array com os números dos triângulos). Pontos no mesmo lugar
 * contam como um só, mesmo que o arquivo repita os pontos.
 */
export function cascas(malha, faixas) {
  const { posicoes: p, indices: ix } = malha, n = p.length / 3;
  const s = new Soldador(n), de = new Uint32Array(n);
  for (let v = 0; v < n; v++) de[v] = s.indice(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
  const pai = new Int32Array(s.n);
  const lista = [];
  const raiz = (v) => { while (pai[v] !== v) { pai[v] = pai[pai[v]]; v = pai[v]; } return v; };
  faixas.forEach((f, parte) => {
    for (let v = 0; v < pai.length; v++) pai[v] = v;
    const t0 = f.primeiroTriangulo, t1 = t0 + f.numTriangulos;
    for (let t = t0; t < t1; t++) {
      const a = raiz(de[ix[t * 3]]), b = raiz(de[ix[t * 3 + 1]]);
      if (a !== b) pai[b] = a;
      const c = raiz(de[ix[t * 3 + 2]]), d = raiz(a);
      if (c !== d) pai[c] = d;
    }
    const grupos = new Map();
    for (let t = t0; t < t1; t++) { const r = raiz(de[ix[t * 3]]); grupos.set(r, (grupos.get(r) || 0) + 1); }
    for (const [r, k] of grupos) grupos.set(r, { parte, tris: new Uint32Array(k), n: 0 });
    for (let t = t0; t < t1; t++) { const g = grupos.get(raiz(de[ix[t * 3]])); g.tris[g.n++] = t; }
    for (const g of grupos.values()) lista.push({ parte, tris: g.tris });
  });
  return lista;
}

/** Caixa de uma lista de triângulos na vista: { x0, y0, z0, x1, y1, z1 }. */
export function caixaDosTris(P, ix, tris) {
  const c = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const v = ix[t * 3 + k] * 3, x = P[v], y = P[v + 1], z = P[v + 2];
    if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
    if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
    if (z < c.z0) c.z0 = z; if (z > c.z1) c.z1 = z;
  }
  return c;
}

const MESMO_NIVEL = 0.03; // mm: faces planas mais perto que isso são o mesmo degrau
const AREA_DO_NIVEL = 1.5; // mm²: menos que isso não é um degrau de verdade
const MAX_NIVEIS = 14; // (só os maiores: um boneco cheio de degraus não trava o PC)

/** As alturas com face plana, de baixo para cima, sempre com a de baixo e a de cima da peça. */
export function niveis(P, ix, tris) {
  const faces = [];
  let z0 = Infinity, z1 = -Infinity;
  for (const t of tris) {
    const a = ix[t * 3] * 3, b = ix[t * 3 + 1] * 3, c = ix[t * 3 + 2] * 3;
    const za = P[a + 2], zb = P[b + 2], zc = P[c + 2];
    z0 = Math.min(z0, za, zb, zc); z1 = Math.max(z1, za, zb, zc);
    if (Math.abs(za - zb) > 1e-3 || Math.abs(za - zc) > 1e-3) continue;
    const s = Math.abs((P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a])) / 2;
    if (s > 0) faces.push([za, s]);
  }
  if (!(z1 > z0)) return [];
  faces.sort((a, b) => a[0] - b[0]);
  const grupos = [];
  for (const [z, s] of faces) {
    const g = grupos[grupos.length - 1];
    if (g && z - g.z < MESMO_NIVEL) { if (s > g.maior) { g.z = z; g.maior = s; } g.area += s; } else grupos.push({ z, area: s, maior: s });
  }
  const meio = grupos.filter((g) => g.area >= AREA_DO_NIVEL && g.z > z0 + MESMO_NIVEL && g.z < z1 - MESMO_NIVEL)
    .sort((a, b) => b.area - a.area).slice(0, MAX_NIVEIS).map((g) => g.z).sort((a, b) => a - b);
  return [z0, ...meio, z1];
}

/**
 * O contorno da peça na altura z. Cada triângulo que cruza a altura dá um risquinho, com o
 * miolo da peça sempre à esquerda; os risquinhos são emendados ponta com ponta.
 * Devolve a forma; forma.aberta = quantos contornos não fecharam (malha com buraco).
 */
export function corte(P, ix, tris, z) {
  const de = new Map(); // ponto de saída -> [pontos de chegada]
  const um = (v) => Math.round(v * 1000);
  const chave = (x, y) => (x + 4194304) * 8388608 + (y + 4194304);
  const cruza = (a, b) => { // sempre do menor para o maior vértice: os dois vizinhos dão o mesmo ponto
    if (a > b) { const t = a; a = b; b = t; }
    const za = P[a * 3 + 2], f = (z - za) / (P[b * 3 + 2] - za);
    return [um(P[a * 3] + f * (P[b * 3] - P[a * 3])), um(P[a * 3 + 1] + f * (P[b * 3 + 1] - P[a * 3 + 1]))];
  };
  for (const t of tris) {
    const v = [ix[t * 3], ix[t * 3 + 1], ix[t * 3 + 2]];
    const c = [P[v[0] * 3 + 2] > z, P[v[1] * 3 + 2] > z, P[v[2] * 3 + 2] > z];
    if (c[0] === c[1] && c[1] === c[2]) continue;
    // o vértice sozinho de um lado; os outros dois na ordem do triângulo
    const s = c[0] === c[1] ? 2 : c[0] === c[2] ? 1 : 0;
    let p = cruza(v[s], v[(s + 1) % 3]), q = cruza(v[s], v[(s + 2) % 3]);
    if (c[s]) { const x = p; p = q; q = x; } // sozinho em cima: o risco vai ao contrário
    if (p[0] === q[0] && p[1] === q[1]) continue;
    const k = chave(q[0], q[1]);
    if (!de.has(k)) de.set(k, []);
    de.get(k).push([q, p]);
  }
  const contornos = [];
  let aberta = 0;
  for (const [k0, lista] of de) while (lista.length) {
    let [ini, fim] = lista.pop();
    const laco = [ini[0] / 1000, ini[1] / 1000];
    let k = chave(fim[0], fim[1]), fechou = k === k0;
    while (!fechou) {
      laco.push(fim[0] / 1000, fim[1] / 1000);
      const prox = de.get(k);
      if (!prox || !prox.length) break;
      fim = prox.pop()[1];
      k = chave(fim[0], fim[1]);
      fechou = k === k0;
    }
    if (!fechou) {
      const n = laco.length;
      // um buraquinho: fecha com uma reta; um buracão: não dá para saber por onde passa
      if (Math.hypot(laco[0] - laco[n - 2], laco[1] - laco[n - 1]) > 0.2) { aberta++; continue; }
    }
    if (laco.length >= 6) contornos.push(laco);
  }
  const forma = contornos.length ? deContornos(contornos) : [];
  forma.aberta = aberta;
  return forma;
}
