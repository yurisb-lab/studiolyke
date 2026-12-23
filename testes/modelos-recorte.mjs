// Modelos de teste do recorte pela cor (etapa 1.6): uma "perna" (cilindro fechado)
// com a pintura do Bambu dada por uma função.
import { criarMalha } from '../js/base/malha.js';
import { atualizarResumo } from '../js/base/pintura.js';
import { pintarPorRegiao, folha } from '../js/base/io/pintura-bambu.js';


/** Cilindro fechado (raio r, altura h), em pé sobre a mesa. */
export function cilindro(r = 6, h = 40, seg = 48, aneis = 40, centro = [0, 0]) {
  const pos = [], idx = [];
  for (let k = 0; k <= aneis; k++) {
    for (let s = 0; s < seg; s++) {
      const a = (2 * Math.PI * s) / seg;
      pos.push(centro[0] + r * Math.cos(a), centro[1] + r * Math.sin(a), (h * k) / aneis);
    }
  }
  const v = (k, s) => k * seg + (s % seg);
  for (let k = 0; k < aneis; k++) {
    for (let s = 0; s < seg; s++) idx.push(v(k, s), v(k, s + 1), v(k + 1, s + 1), v(k, s), v(k + 1, s + 1), v(k + 1, s));
  }
  const baixo = pos.length / 3; pos.push(centro[0], centro[1], 0);
  const cima = pos.length / 3; pos.push(centro[0], centro[1], h);
  for (let s = 0; s < seg; s++) {
    idx.push(baixo, v(0, s + 1), v(0, s));
    idx.push(cima, v(aneis, s), v(aneis, s + 1));
  }
  return { posicoes: new Float64Array(pos), indices: new Uint32Array(idx) };
}

/** Malha com a pintura dada por corDe(x, y, z) (0 = sem pintura), em pintura fina até "profundidade". */
export function pintada(geo, corDe, profundidade = 0, filamento = 1) {
  const m = criarMalha({ ...geo, objetos: [{ nome: 'Perna', primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora: filamento }] });
  m.filamentos = [{ cor: '#FFFFFF', tipo: 'PLA' }, { cor: '#1B2A6B', tipo: 'PLA' }, { cor: '#1A1A1A', tipo: 'PLA' }];
  const p = m.posicoes, idx = m.indices, n = idx.length / 3;
  const cods = [], ini = [0];
  for (let t = 0; t < n; t++) {
    const P = [0, 1, 2].map((q) => [p[idx[t * 3 + q] * 3], p[idx[t * 3 + q] * 3 + 1], p[idx[t * 3 + q] * 3 + 2]]);
    const c = profundidade ? pintarPorRegiao(P[0], P[1], P[2], corDe, profundidade) : (() => {
      const e = corDe((P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][1] + P[1][1] + P[2][1]) / 3, (P[0][2] + P[1][2] + P[2][2]) / 3);
      return e ? folha(e) : [];
    })();
    cods.push(...c);
    ini.push(cods.length);
  }
  m.pinturaCor = { codigos: Uint8Array.from(cods), inicio: Uint32Array.from(ini) };
  atualizarResumo(m);
  return m;
}


/** Boneco de duas pernas (cilindros) inclinado "inc" graus em volta de Y (para o pôr de pé). */
export function bonecoInclinado(inc = 6) {
  const a = cilindro(4, 30, 32, 30, [-8, 0]), b = cilindro(4, 30, 32, 30, [8, 0]);
  const nv = a.posicoes.length / 3;
  const pos = new Float64Array(a.posicoes.length + b.posicoes.length);
  pos.set(a.posicoes);
  pos.set(b.posicoes, a.posicoes.length);
  const idx = new Uint32Array(a.indices.length + b.indices.length);
  idx.set(a.indices);
  for (let i = 0; i < b.indices.length; i++) idx[a.indices.length + i] = b.indices[i] + nv;
  const r = (inc * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  for (let i = 0; i < pos.length; i += 3) { const x = pos[i], z = pos[i + 2]; pos[i] = c * x + s * z; pos[i + 2] = -s * x + c * z; }
  return { posicoes: pos, indices: idx };
}

/**
 * Esfera fechada (raio r) com "relevo" opcional: relevo(x, y, z) devolve quanto
 * (mm) o ponto sai para fora (textura miúda, como tecido). Uma "cabeça" de teste.
 */
export function esferaFechada(r = 20, seg = 96, aneis = 64, relevo = null, centro = [0, 0, 20]) {
  const pos = [], idx = [];
  const ponto = (x, y, z) => {
    const k = relevo ? 1 + relevo(x * r, y * r, z * r) / r : 1;
    pos.push(centro[0] + x * r * k, centro[1] + y * r * k, centro[2] + z * r * k);
  };
  ponto(0, 0, -1);
  for (let k = 1; k < aneis; k++) {
    const f = Math.PI * (k / aneis - 0.5);
    for (let s = 0; s < seg; s++) {
      const a = (2 * Math.PI * s) / seg;
      ponto(Math.cos(f) * Math.cos(a), Math.cos(f) * Math.sin(a), Math.sin(f));
    }
  }
  ponto(0, 0, 1);
  const v = (k, s) => 1 + (k - 1) * seg + (s % seg);
  const topo = pos.length / 3 - 1;
  for (let s = 0; s < seg; s++) idx.push(0, v(1, s + 1), v(1, s));
  for (let k = 1; k < aneis - 1; k++) {
    for (let s = 0; s < seg; s++) idx.push(v(k, s), v(k, s + 1), v(k + 1, s + 1), v(k, s), v(k + 1, s + 1), v(k + 1, s));
  }
  for (let s = 0; s < seg; s++) idx.push(topo, v(aneis - 1, s), v(aneis - 1, s + 1));
  return { posicoes: new Float64Array(pos), indices: new Uint32Array(idx) };
}

/**
 * Pintura do rosto do smile numa esfera de raio 20 com centro em (0, 0, 20), olhando
 * para −Y: dois olhos (cor 2) e o sorriso (cor 3), em pintura fina.
 */
export function corDoRosto(x, y, z) {
  if (y > -8) return 0;
  const zz = z - 20;
  if (Math.hypot(x - 6, zz - 5) < 2.6 || Math.hypot(x + 6, zz - 5) < 2.6) return 2;
  // sorriso: um arco grosso embaixo
  const d = Math.hypot(x, zz - 2);
  if (zz < 0 && d > 9.5 && d < 12) return 3;
  return 0;
}

/** Cabeça de 40 mm olhando para −Y: olhos brancos (2) com pupila preta (3) e brilho branco, sobrancelhas pretas. */
export function corDaCara(x, y, z) {
  if (y > -6) return 0;
  const zz = z - 20;
  for (const s of [-1, 1]) {
    const d = Math.hypot(x - 7 * s, zz - 3);
    if (Math.hypot(x - 7 * s - 0.9, zz - 4) < 0.95) return 2; // o brilho
    if (d < 2.8) return 3;
    if (d < 4.6) return 2;
    if (Math.abs(x - 7 * s) < 4 && Math.abs(zz - 10.5 + 0.06 * (x - 7 * s) ** 2) < 0.9) return 3;
  }
  return 0;
}
/**
 * Sólido de revolução em volta do eixo Z (etapa 2.3): perfil = [[z, r], …] de baixo para
 * cima, com r = 0 nas duas pontas (polos). Um "boneco" redondo com pescoço e cintura.
 */
export function revolucao(perfil, seg = 64, centro = [0, 0]) {
  const pos = [], idx = [];
  const meio = perfil.slice(1, -1);
  pos.push(centro[0], centro[1], perfil[0][0]);
  for (const [z, r] of meio) {
    for (let s = 0; s < seg; s++) {
      const a = (2 * Math.PI * s) / seg;
      pos.push(centro[0] + r * Math.cos(a), centro[1] + r * Math.sin(a), z);
    }
  }
  pos.push(centro[0], centro[1], perfil[perfil.length - 1][0]);
  const v = (k, s) => 1 + k * seg + (s % seg);
  const topo = pos.length / 3 - 1;
  for (let s = 0; s < seg; s++) idx.push(0, v(0, s + 1), v(0, s));
  for (let k = 0; k + 1 < meio.length; k++) {
    for (let s = 0; s < seg; s++) idx.push(v(k, s), v(k, s + 1), v(k + 1, s + 1), v(k, s), v(k + 1, s + 1), v(k + 1, s));
  }
  for (let s = 0; s < seg; s++) idx.push(topo, v(meio.length - 1, s), v(meio.length - 1, s + 1));
  return { posicoes: new Float64Array(pos), indices: new Uint32Array(idx) };
}

/** Perfil liso: pontos (z, r) ligados por curva suave, com "passo" mm entre os anéis. */
export function perfilLiso(pontos, passo = 1) {
  const r = [[pontos[0][0], 0]];
  for (let i = 0; i + 1 < pontos.length; i++) {
    const [z0, r0] = pontos[i], [z1, r1] = pontos[i + 1];
    const k = Math.max(1, Math.round((z1 - z0) / passo));
    for (let j = i === 0 ? 1 : 0; j < k; j++) {
      const t = j / k, s = t * t * (3 - 2 * t);
      r.push([z0 + (z1 - z0) * t, r0 + (r1 - r0) * s]);
    }
  }
  r.push([pontos[pontos.length - 1][0], 0]);
  return r;
}

/**
 * Sólido feito de cubinhos (lado "a" mm): cheio(i, j, k) diz quais estão cheios.
 * A pele sai fechada (cada quadradinho exposto vira dois triângulos, pontos repetidos
 * juntos). Não use cubos que só se tocam pela quina.
 */
export function cubinhos(cheio, [ni, nj, nk], a = 5) {
  const pos = [], idx = [], mapa = new Map();
  const v = (i, j, k) => {
    const c = `${i},${j},${k}`;
    if (!mapa.has(c)) { mapa.set(c, pos.length / 3); pos.push(i * a, j * a, k * a); }
    return mapa.get(c);
  };
  const ch = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < ni && j < nj && k < nk && cheio(i, j, k);
  const quad = (p0, p1, p2, p3) => idx.push(v(...p0), v(...p1), v(...p2), v(...p0), v(...p2), v(...p3));
  for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) for (let k = 0; k < nk; k++) {
    if (!ch(i, j, k)) continue;
    if (!ch(i - 1, j, k)) quad([i, j, k], [i, j, k + 1], [i, j + 1, k + 1], [i, j + 1, k]);
    if (!ch(i + 1, j, k)) quad([i + 1, j, k], [i + 1, j + 1, k], [i + 1, j + 1, k + 1], [i + 1, j, k + 1]);
    if (!ch(i, j - 1, k)) quad([i, j, k], [i + 1, j, k], [i + 1, j, k + 1], [i, j, k + 1]);
    if (!ch(i, j + 1, k)) quad([i, j + 1, k], [i, j + 1, k + 1], [i + 1, j + 1, k + 1], [i + 1, j + 1, k]);
    if (!ch(i, j, k - 1)) quad([i, j, k], [i, j + 1, k], [i + 1, j + 1, k], [i + 1, j, k]);
    if (!ch(i, j, k + 1)) quad([i, j, k + 1], [i + 1, j, k + 1], [i + 1, j + 1, k + 1], [i, j + 1, k + 1]);
  }
  return { posicoes: new Float64Array(pos), indices: new Uint32Array(idx) };
}
