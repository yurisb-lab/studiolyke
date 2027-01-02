// O relevo de verdade (fase 5), feito só na hora do arquivo, uma parte por vez.
//
//   1. divide os triângulos texturizados pelo meio do lado mais comprido, só onde o desenho
//      pede (topo liso fica com triângulo grande), sempre nos dois lados da aresta: não abre;
//   2. mede em cada ponto quanto dá para entrar (a parede que sobra) ou sair (o vão da frente);
//   3. no modo sem suporte, segura o relevo para ele nunca avançar mais que 45° ao subir;
//   4. anda com cada ponto na direção para onde a superfície olha. A borda com a parte lisa não
//      anda, então a malha continua fechada.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { ArrayCrescente } from '../../base/malha.js';
import { GradeDeTriangulos } from './membrana.js';
import { TEXTURA } from '../padroes.js';

/** Tabela de arestas: cada par de pontos ganha um número. */
class Arestas {
  constructor(n) { let c = 1024; while (c < n * 2) c *= 2; this.m = c - 1; this.tab = new Int32Array(c).fill(-1); this.a = new ArrayCrescente(Uint32Array, n); this.b = new ArrayCrescente(Uint32Array, n); this.n = 0; }

  de(p, q) {
    const a = p < q ? p : q, b = p < q ? q : p;
    let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = (h ^ (h >>> 13)) & this.m;
    for (;;) {
      const i = this.tab[h];
      if (i < 0) { this.tab[h] = this.n; this.a.push1(a); this.b.push1(b); return this.n++; }
      if (this.a.dados[i] === a && this.b.dados[i] === b) return i;
      h = (h + 1) & this.m;
    }
  }
}

const normalDe = (V, a, b, c, r) => {
  a *= 3; b *= 3; c *= 3;
  const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
  r[0] = uy * vz - uz * vy; r[1] = uz * vx - ux * vz; r[2] = ux * vy - uy * vx;
  return Math.hypot(r[0], r[1], r[2]);
};

/** Qual textura vale neste ponto (fora do adesivo, a que estava embaixo) e a altura dela; −1 = nenhuma. */
const vale = { x: null, h: -1 };
function valendo(x, p, n) {
  let h = x.altura(p, n);
  while (h < 0 && x.resto) { x = x.resto; h = x.altura(p, n); }
  vale.x = x; vale.h = h;
  return vale;
}
/** Quanto o desenho anda ali, em mm: + para fora, − para dentro. */
const quantoAnda = (x0, p, n) => { const { x, h } = valendo(x0, p, n); return h < 0 ? 0 : x.dentro ? -x.fundo * (x.adesivo ? h : 1 - h) : x.fundo * h; };

/**
 * Uma parte com relevo. V: pontos (x, y, z) sem repetir; T: triângulos; marca: a textura de cada
 * triângulo (0 = lisa); texturas: Map(marca → { altura(p, n) no espaço da malha, fundo (mm), dentro,
 * adesivo, fino (mm), resto (o que vale fora do adesivo) }). leva: o que cada triângulo carrega (os filhos levam o número do pai).
 * op: { mesa (mm, a altura da mesa: a face apoiada fica lisa), semSuporte, maximo }.
 * Devolve { V, T, pai: Int32Array, info: { triangulos, maior, segurados, parou } }.
 */
export function fazerRelevo({ V: V0, T: T0, marca: m0, texturas }, { mesa = -Infinity, semSuporte = false, maximo = TEXTURA.triangulos, aoProgresso = null } = {}) {
  const V = new ArrayCrescente(Float64Array, V0.length * 2);
  for (let i = 0; i < V0.length; i++) V.push1(V0[i]);
  let T = Uint32Array.from(T0), marca = Uint8Array.from(m0), pai = Int32Array.from({ length: T.length / 3 }, (_, i) => i);
  const r = [0, 0, 0], anda = (x) => aoProgresso && aoProgresso(x);

  // a face apoiada na mesa fica lisa
  for (let t = 0; t < marca.length; t++) {
    if (!marca[t]) continue;
    const l = normalDe(V.dados, T[t * 3], T[t * 3 + 1], T[t * 3 + 2], r);
    if (!(l > 0) || !texturas.has(marca[t])) { if (!texturas.has(marca[t])) marca[t] = 0; continue; }
    if (r[2] / l < -0.95 && Math.max(V.dados[T[t * 3] * 3 + 2], V.dados[T[t * 3 + 1] * 3 + 2], V.dados[T[t * 3 + 2] * 3 + 2]) < mesa + 0.08) marca[t] = 0;
  }
  const inicio = [];
  for (let x of texturas.values()) for (; x; x = x.resto) inicio.push(x);
  let passo = Math.min(...inicio.map((x) => Math.min(TEXTURA.passo[1], Math.max(TEXTURA.passo[0], x.fino / 3)))), erro = TEXTURA.erro;
  const maior = Math.min(...inicio.map((x) => Math.min(3, Math.max(0.8, x.fino * 2.5))));
  let parou = false;

  /** Pontos que andam: todos os triângulos em volta têm a mesma textura. */
  const quemAnda = () => {
    const q = new Uint8Array(V.tamanho / 3); // 0: ninguém viu; 255: fica parado
    for (let t = 0; t < marca.length; t++) for (let e = 0; e < 3; e++) { const v = T[t * 3 + e], x = marca[t] || 255; q[v] = q[v] === 0 || q[v] === x ? x : 255; }
    for (let v = 0; v < q.length; v++) if (q[v] === 255 || beira.dados[v]) q[v] = 0;
    return q;
  };
  // a quina viva (mais de 55°, num risco de 3 mm ou mais) fica sempre no topo do desenho: a borda sai limpa
  const quina = new ArrayCrescente(Uint8Array, V0.length / 2), beira = new ArrayCrescente(Uint8Array, V0.length / 2); // beira: borda solta (malha aberta) também não anda
  const viva = (A, nx, a) => A.b2[a] === 2 && Math.hypot(nx[a * 3], nx[a * 3 + 1], nx[a * 3 + 2]) < 2 * Math.cos((27.5 * Math.PI) / 180);
  const acharQuinas = (A, nx, comp) => {
    const nV = V.tamanho / 3, pai2 = Int32Array.from({ length: nV }, (_, i) => i), mm = new Float64Array(nV), vivas = [];
    const raiz = (v) => { while (pai2[v] !== v) v = pai2[v] = pai2[pai2[v]]; return v; };
    for (let a = 0; a < A.n; a++) if (viva(A, nx, a)) { vivas.push(a); pai2[raiz(A.a.dados[a])] = raiz(A.b.dados[a]); }
    for (const a of vivas) mm[raiz(A.a.dados[a])] += comp[a];
    for (let v = 0; v < nV; v++) { quina.push1(0); beira.push1(0); }
    for (let a = 0; a < A.n; a++) if (A.b2[a] !== 2 && A.todos[a] === 1) { beira.dados[A.a.dados[a]] = 1; beira.dados[A.b.dados[a]] = 1; }
    for (const a of vivas) if (mm[raiz(A.a.dados[a])] >= 3) { quina.dados[A.a.dados[a]] = 1; quina.dados[A.b.dados[a]] = 1; }
  };

  for (let volta = 0; volta < 24; volta++) {
    const nT = T.length / 3, A = new Arestas(nT * 1.6), lados = new Int32Array(nT * 3);
    for (let i = 0; i < T.length; i++) { const t = (i / 3) | 0; lados[i] = A.de(T[i], T[t * 3 + ((i % 3) + 1) % 3]); }
    const nE = A.n, P = V.dados, mE = new Uint8Array(nE), nx = new Float32Array(nE * 3), corta = new Uint8Array(nE), comp = new Float32Array(nE);
    A.b2 = new Uint8Array(nE);
    A.todos = new Uint8Array(nE);
    for (let i = 0; i < lados.length; i++) A.todos[lados[i]]++;
    for (let t = 0; t < nT; t++) {
      if (!marca[t]) continue;
      const l = normalDe(P, T[t * 3], T[t * 3 + 1], T[t * 3 + 2], r) || 1;
      for (let e = 0; e < 3; e++) { const a = lados[t * 3 + e]; mE[a] = marca[t]; A.b2[a]++; for (let k = 0; k < 3; k++) nx[a * 3 + k] += r[k] / l; }
    }
    for (let a = 0; a < nE; a++) { const i = A.a.dados[a] * 3, j = A.b.dados[a] * 3; comp[a] = Math.hypot(P[j] - P[i], P[j + 1] - P[i + 1], P[j + 2] - P[i + 2]); }
    if (!volta) acharQuinas(A, nx, comp);
    const solta = quemAnda(), p = [0, 0, 0], n = [0, 0, 0], anda1 = (v) => solta[v] > 0 && !quina.dados[v];
    let quantas = 0;
    for (let a = 0; a < nE; a++) {
      const i = A.a.dados[a] * 3, j = A.b.dados[a] * 3, dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], dz = P[j + 2] - P[i + 2], L = comp[a];
      if (!mE[a] || L < passo * 1.35) continue;
      if (L > maior || (anda1(i / 3) !== anda1(j / 3) && L > passo * 2)) { corta[a] = 1; quantas++; continue; }
      // o desenho no meio do lado foge da reta entre as pontas?
      const x = texturas.get(mE[a]), ln = Math.hypot(nx[a * 3], nx[a * 3 + 1], nx[a * 3 + 2]) || 1, k = Math.min(9, Math.max(2, Math.ceil(L / passo)));
      for (let e = 0; e < 3; e++) n[e] = nx[a * 3 + e] / ln;
      const em = (f) => { p[0] = P[i] + dx * f; p[1] = P[i + 1] + dy * f; p[2] = P[i + 2] + dz * f; return quantoAnda(x, p, n); };
      const h0 = em(0), h1 = em(1);
      for (let q = 1; q < k; q++) { const f = q / k; if (Math.abs(em(f) - h0 - (h1 - h0) * f) > erro) { corta[a] = 1; quantas++; break; } }
    }
    if (!quantas) break;
    if (nT + quantas * 2 > maximo) { // passou do limite: o detalhe fica um pouco mais grosso, na peça toda por igual
      parou = true;
      if (passo > 1.5) break;
      passo *= 1.35; erro *= 1.5;
      continue;
    }
    // quem divide um lado divide também o mais comprido: não nascem lascas
    const longo = (t) => { const a = lados[t * 3], b = lados[t * 3 + 1], c = lados[t * 3 + 2]; return comp[a] >= comp[b] && comp[a] >= comp[c] ? a : comp[b] >= comp[c] ? b : c; };
    for (let mudou = true; mudou;) {
      mudou = false;
      for (let t = 0; t < nT; t++) {
        if (!corta[lados[t * 3]] && !corta[lados[t * 3 + 1]] && !corta[lados[t * 3 + 2]]) continue;
        const l = longo(t);
        if (!corta[l]) { corta[l] = 1; mudou = true; }
      }
    }
    const novo = new Int32Array(nE).fill(-1);
    for (let a = 0; a < nE; a++) {
      if (!corta[a]) continue;
      const i = A.a.dados[a] * 3, j = A.b.dados[a] * 3, q = V.dados;
      novo[a] = V.tamanho / 3;
      quina.push1(quina.dados[i / 3] && quina.dados[j / 3] && viva(A, nx, a) ? 1 : 0);
      beira.push1(A.todos[a] === 1 ? 1 : 0);
      V.push3((q[i] + q[j]) / 2, (q[i + 1] + q[j + 1]) / 2, (q[i + 2] + q[j + 2]) / 2);
    }
    const T2 = new ArrayCrescente(Uint32Array, T.length * 2), M2 = new ArrayCrescente(Uint8Array, nT * 2), P2 = new ArrayCrescente(Int32Array, nT * 2);
    for (let t = 0; t < nT; t++) {
      const junta = (a, b, c) => { T2.push3(a, b, c); M2.push1(marca[t]); P2.push1(pai[t]); };
      let e = 0;
      const l = longo(t);
      while (lados[t * 3 + e] !== l) e++;
      const a = T[t * 3 + e], b = T[t * 3 + ((e + 1) % 3)], c = T[t * 3 + ((e + 2) % 3)], m = novo[l];
      if (m < 0) { junta(a, b, c); continue; }
      const bc = novo[lados[t * 3 + ((e + 1) % 3)]], ca = novo[lados[t * 3 + ((e + 2) % 3)]];
      if (bc >= 0) { junta(m, b, bc); junta(m, bc, c); } else junta(m, b, c);
      if (ca >= 0) { junta(m, c, ca); junta(m, ca, a); } else junta(m, c, a);
    }
    T = T2.final(); marca = M2.final(); pai = P2.final();
    anda(Math.min(0.6, 0.08 * (volta + 1)));
  }

  // para onde cada ponto olha
  const solta = quemAnda(), P = V.final(), nV = P.length / 3, N = new Float32Array(nV * 3);
  const lados = new Map(); // na quina: para onde olha cada face dela
  for (let t = 0; t < marca.length; t++) {
    if (!marca[t]) continue;
    const l = normalDe(P, T[t * 3], T[t * 3 + 1], T[t * 3 + 2], r);
    if (!(l > 0)) continue;
    for (let e = 0; e < 3; e++) {
      const v = T[t * 3 + e];
      if (!solta[v]) continue;
      if (quina.dados[v]) {
        const lista = lados.get(v) || lados.set(v, []).get(v);
        if (!lista.some((m) => (m[0] * r[0] + m[1] * r[1] + m[2] * r[2]) / l > 0.9)) lista.push([r[0] / l, r[1] / l, r[2] / l]);
        continue;
      }
      for (let k = 0; k < 3; k++) N[v * 3 + k] += r[k];
    }
  }
  const estica = new Map(); // a quina anda na diagonal: um pouco mais, para as duas faces chegarem juntas
  for (const [v, lista] of lados) {
    const m = lista.reduce((a, b) => a.map((x, e) => x + b[e])), l = Math.hypot(...m);
    if (l < 0.2) continue;
    for (let k = 0; k < 3; k++) N[v * 3 + k] = m[k] / l;
    estica.set(v, Math.min(1.5, lista.length / l));
  }
  anda(0.65);
  // quanto anda: + para fora, − para dentro
  const D = new Float32Array(nV), pos = (v, e) => V0[v * 3 + e];
  let area = 0;
  for (let t = 0; t < T0.length; t += 3) area += normalDe(V0, T0[t], T0[t + 1], T0[t + 2], r) / 2;
  const grade = new GradeDeTriangulos(T0, pos, { celula: Math.max(0.5, Math.sqrt((area / (T0.length / 3))) * 2), maxCelulas: 2e6 });
  let segurados = 0, andam = 0;
  const p = [0, 0, 0], n = [0, 0, 0];
  for (let v = 0; v < nV; v++) {
    if (!solta[v]) continue;
    const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
    if (!(l > 0)) continue;
    for (let e = 0; e < 3; e++) { n[e] = N[v * 3 + e] /= l; p[e] = P[v * 3 + e]; }
    const { x, h } = valendo(texturas.get(solta[v]), p, n);
    if (h < 0) continue;
    andam++;
    let d = x.fundo * (x.dentro ? (x.adesivo ? h : 1 - h) : h);
    if (estica.has(v) && !x.adesivo) d = x.dentro ? 0 : x.fundo * estica.get(v);
    if (d < 1e-4) continue;
    // o que tem na frente (para fora) ou atrás (para dentro); se o outro lado também tem relevo, cada um fica com metade
    const s = x.dentro ? -1 : 1, sobra = x.dentro ? TEXTURA.parede : TEXTURA.vao, longe = 2 * d + sobra;
    let perto = 1;
    grade.segmento(pos, [p[0] + n[0] * s * 1e-3, p[1] + n[1] * s * 1e-3, p[2] + n[2] * s * 1e-3], [p[0] + n[0] * s * longe, p[1] + n[1] * s * longe, p[2] + n[2] * s * longe], -1, (f, lado) => { if (f < perto && f * longe > 0.03 && (lado > 0) === x.dentro) perto = f; });
    if (perto < 1) { const cabe = Math.max(0, (perto * longe - sobra) / 2); if (cabe < d) { d = cabe; segurados++; } }
    D[v] = d * s;
  }
  anda(0.85);
  if (semSuporte) semPendurar(P, T, N, D, solta);
  let mais = 0;
  for (let v = 0; v < nV; v++) {
    if (!D[v]) continue;
    if (Math.abs(D[v]) > mais) mais = Math.abs(D[v]);
    for (let e = 0; e < 3; e++) P[v * 3 + e] += N[v * 3 + e] * D[v];
    if (P[v * 3 + 2] < mesa) P[v * 3 + 2] = mesa;
  }
  anda(1);
  return { V: P, T, pai, info: { triangulos: T.length / 3, maior: mais, segurados: andam ? segurados / andam : 0, parou } };
}

/**
 * Sem suporte: subindo pela parede, cada ponto precisa de um vizinho de baixo a no máximo 45°.
 * Quem não tem é aparado. No relevo para dentro é o contrário: quem está embaixo de um degrau
 * sobe em rampa até ele. Debaixo
 * de um teto (mais de 45° para baixo) o relevo some.
 */
function semPendurar(P, T, N, D, solta) {
  const nV = D.length, apoio = new Float32Array(nV), teto = new Float32Array(nV);
  for (let v = 0; v < nV; v++) if (solta[v]) { const t = Math.min(1, Math.max(0, (-N[v * 3 + 2] - 0.5) / 0.25)); D[v] *= 1 - t * t * (3 - 2 * t); }
  for (let volta = 0; volta < 60; volta++) {
    apoio.fill(-9);
    teto.fill(9);
    for (let i = 0; i < T.length; i++) {
      let a = T[i], b = T[i - (i % 3) + ((i + 1) % 3)];
      if (P[a * 3 + 2] > P[b * 3 + 2]) { const q = a; a = b; b = q; }
      const c = solta[b] ? b : a;
      if (!solta[c] || N[c * 3 + 2] > 0.6) continue; // em cima da peça não pendura
      const lh = Math.hypot(N[c * 3], N[c * 3 + 1]);
      if (lh < 0.3) continue;
      const dx = P[b * 3] - P[a * 3], dy = P[b * 3 + 1] - P[a * 3 + 1], dz = (P[b * 3 + 2] - P[a * 3 + 2]) * 1.05, nx = N[c * 3] / lh, ny = N[c * 3 + 1] / lh, ja = dx * nx + dy * ny, lado = dx * ny - dy * nx;
      if (Math.abs(lado) >= dz) continue;
      const cabe = Math.max(0, Math.sqrt(dz * dz - lado * lado) - Math.max(0, ja)) / lh;
      if (D[a] + cabe > apoio[b]) apoio[b] = D[a] + cabe;
      if (D[b] - cabe < teto[a]) teto[a] = D[b] - cabe;
    }
    let mudou = 0;
    for (let v = 0; v < nV; v++) {
      if (!solta[v]) continue;
      if (D[v] > 0 && apoio[v] > -9 && D[v] > apoio[v] + 1e-3) { D[v] = Math.max(0, apoio[v]); mudou++; } else if (D[v] < 0 && teto[v] < 9 && D[v] < teto[v] - 1e-3) { D[v] = Math.min(0, teto[v]); mudou++; }
    }
    if (!mudou) return;
  }
}
