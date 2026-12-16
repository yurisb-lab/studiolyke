// Superfícies "folha" (etapa 1.11b): cabelo, roupa, capa que o gerador fez como uma
// pele só, sem espessura. Não são furos (não se tampa: a tampa viraria uma placa
// esquisita); ganham espessura, padrão 1,2 mm, para dentro (a face que se vê fica no lugar).
//
// Como saber se uma casca aberta é folha: de vários pontos dela, um raio para dentro
// (contra a normal). Numa peça com furo o raio bate na parede do outro lado; numa folha
// ele sai pelo lado aberto. Mais da metade saindo = folha.

import { GradeDeTriangulos } from './membrana.js';

import { ESPESSURA_FOLHA, LADOS_FOLHA } from '../padroes.js';

export { ESPESSURA_FOLHA, LADOS_FOLHA };

/** Normal (não normalizada: o tamanho é o dobro da área) do triângulo t. */
function normalDe(V, T, t) {
  const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
  const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
  const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

/**
 * A casca aberta c (da lista de cascas()) é uma folha?
 * Devolve a fração dos raios para dentro que batem na própria casca (0 a 1).
 */
export function fracaoQueBate(local, c, amostras = 48) {
  const { V, T } = local;
  const tris = new Uint32Array(c.tris.length * 3);
  c.tris.forEach((t, j) => { tris[j * 3] = T[t * 3]; tris[j * 3 + 1] = T[t * 3 + 1]; tris[j * 3 + 2] = T[t * 3 + 2]; });
  const pos = (v, e) => V[v * 3 + e];
  const grade = new GradeDeTriangulos(tris, pos);
  const diag = Math.hypot(c.max[0] - c.min[0], c.max[1] - c.min[1], c.max[2] - c.min[2]) || 1;
  const L = diag * 1.5;
  // amostras pelos triângulos maiores (os minúsculos não dizem nada)
  const passo = Math.max(1, Math.floor(c.tris.length / amostras));
  let n = 0, bate = 0;
  for (let q = 0; q < c.tris.length; q += passo) {
    const t = c.tris[q];
    const nn = normalDe(V, T, t);
    const len = Math.hypot(nn[0], nn[1], nn[2]);
    if (len < 1e-12) continue;
    const d = [-nn[0] / len, -nn[1] / len, -nn[2] / len];
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, cc = T[t * 3 + 2] * 3;
    const p = [0, 1, 2].map((e) => (V[a + e] + V[b + e] + V[cc + e]) / 3 + d[e] * diag * 1e-5);
    const fim = [p[0] + d[0] * L, p[1] + d[1] * L, p[2] + d[2] * L];
    n++;
    if (grade.segmento(pos, p, fim) !== Infinity) bate++;
  }
  return n ? bate / n : 1;
}

/** Casca aberta que é folha (o raio para dentro sai pelo lado aberto na maioria dos pontos). */
export function ehFolha(local, c) {
  return c.aberta && c.tris.length >= 2 && fracaoQueBate(local, c) < 0.5;
}

/**
 * Dá espessura às folhas: cada uma vira uma peça fechada (a pele da frente, a de trás
 * virada e uma parede na borda). Devolve a malha local nova.
 *   folhas: lista de cascas (de cascas()) que são folhas
 *   lado: 'dentro' (a frente fica no lugar), 'centro' (metade para cada lado) ou 'fora'
 *   corDoVizinho(src): cor da parede (a do triângulo da borda)
 * A pele de trás leva a origem do triângulo da frente (src) com "vira" (a pintura é
 * reescrita espelhada); a parede é nova (src = -1).
 */
export function engrossar(local, folhas, { espessura = ESPESSURA_FOLHA, lado = 'dentro', corDoVizinho = () => -1 } = {}) {
  if (!folhas.length) return local;
  const { V, T } = local;
  const nV0 = V.length / 3, n0 = local.src.length;
  const desloc = lado === 'centro' ? [espessura / 2, -espessura / 2] : lado === 'fora' ? [espessura, 0] : [0, -espessura];
  const novosV = [];
  const novosT = [], novosSrc = [], novosVira = [], novosCor = [];
  const trocarFrente = new Map(); // triângulo da frente -> cantos novos (quando a frente anda)
  for (const c of folhas) {
    // normais dos pontos (média pelas áreas)
    const vs = new Map();
    for (const t of c.tris) {
      const nn = normalDe(V, T, t);
      for (let k = 0; k < 3; k++) {
        const v = T[t * 3 + k];
        const acc = vs.get(v) || [0, 0, 0, []];
        acc[0] += nn[0]; acc[1] += nn[1]; acc[2] += nn[2];
        acc[3].push(nn);
        vs.set(v, acc);
      }
    }
    // pontos da frente (só quando ela anda) e de trás
    const frente = new Map(), tras = new Map();
    for (const [v, acc] of vs) {
      const len = Math.hypot(acc[0], acc[1], acc[2]) || 1;
      const n = [acc[0] / len, acc[1] / len, acc[2] / len];
      // num canto a parede afina: compensa (até 2×) pela média do ângulo com as faces
      let cos = 0, k = 0;
      for (const f of acc[3]) {
        const l = Math.hypot(f[0], f[1], f[2]);
        if (l < 1e-12) continue;
        cos += (f[0] * n[0] + f[1] * n[1] + f[2] * n[2]) / l;
        k++;
      }
      const escala = 1 / Math.max(0.5, k ? cos / k : 1);
      const ponto = (d) => [V[v * 3] + n[0] * d * escala, V[v * 3 + 1] + n[1] * d * escala, V[v * 3 + 2] + n[2] * d * escala];
      const novo = (p) => { const id = nV0 + novosV.length / 3; novosV.push(p[0], p[1], p[2]); return id; };
      if (desloc[0] !== 0) frente.set(v, novo(ponto(desloc[0])));
      tras.set(v, novo(ponto(desloc[1])));
    }
    const F = (v) => (frente.has(v) ? frente.get(v) : v);
    for (const t of c.tris) {
      const a = T[t * 3], b = T[t * 3 + 1], cc = T[t * 3 + 2];
      if (frente.size) trocarFrente.set(t, [F(a), F(b), F(cc)]);
      // pele de trás: virada, com a origem do da frente
      novosT.push(tras.get(a), tras.get(cc), tras.get(b));
      novosSrc.push(local.src[t]);
      novosVira.push(local.vira[t] ^ 1);
      novosCor.push(local.cor[t]);
    }
    // parede: em cada aresta da borda (a -> b no triângulo da frente)
    const contagem = new Map();
    const chave = (x, y) => (x < y ? `${x},${y}` : `${y},${x}`);
    for (const t of c.tris) for (let k = 0; k < 3; k++) {
      const x = T[t * 3 + k], y = T[t * 3 + (k + 1) % 3];
      const ch = chave(x, y);
      contagem.set(ch, (contagem.get(ch) || 0) + 1);
    }
    for (const t of c.tris) for (let k = 0; k < 3; k++) {
      const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3];
      if (contagem.get(chave(a, b)) !== 1) continue;
      const fa = F(a), fb = F(b), ta = tras.get(a), tb = tras.get(b);
      const cor = local.src[t] >= 0 ? corDoVizinho(local.src[t]) : local.cor[t];
      novosT.push(fb, fa, ta, fb, ta, tb);
      novosSrc.push(-1, -1);
      novosVira.push(0, 0);
      novosCor.push(cor, cor);
    }
  }
  // monta a malha local nova
  const Vn = new Float64Array(V.length + novosV.length);
  Vn.set(V);
  Vn.set(novosV, V.length);
  const n1 = novosSrc.length;
  const Tn = new Uint32Array((n0 + n1) * 3);
  Tn.set(T);
  for (const [t, c] of trocarFrente) { Tn[t * 3] = c[0]; Tn[t * 3 + 1] = c[1]; Tn[t * 3 + 2] = c[2]; }
  Tn.set(novosT, n0 * 3);
  const src = new Int32Array(n0 + n1); src.set(local.src); src.set(novosSrc, n0);
  const vira = new Uint8Array(n0 + n1); vira.set(local.vira); vira.set(novosVira, n0);
  const cor = new Int16Array(n0 + n1); cor.set(local.cor); cor.set(novosCor, n0);
  return { ...local, V: Vn, T: Tn, src, vira, cor };
}
