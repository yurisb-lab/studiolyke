// Raios na malha com uma grade de triângulos (etapa 2.6a): acha o primeiro triângulo que
// um raio encontra sem testar a malha inteira. Usado para saber o que há "do outro lado"
// de uma mancha de cor (a mesma cor = parte maciça; outra cor = casquinha pintada).
// Escrito do zero: grade uniforme (cada célula guarda os triângulos cuja caixa a toca)
// e caminhada célula a célula (3D-DDA), com o teste de Möller–Trumbore em cada triângulo.

const EPS = 1e-9;

export class GradeRaios {
  /**
   * @param {object} malha
   * @param {{ t0:number, t1:number }[]} faixas  faixas de triângulos que entram na grade
   * @param {{ porCelula?: number, maxCelulas?: number }} opcoes
   */
  constructor(malha, faixas, { porCelula = 6, maxCelulas = 1 << 21 } = {}) {
    const p = malha.posicoes, idx = malha.indices;
    this.p = p;
    this.idx = idx;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let n = 0;
    for (const f of faixas) {
      n += f.t1 - f.t0;
      for (let k = f.t0 * 3; k < f.t1 * 3; k++) {
        const v = idx[k] * 3;
        for (let e = 0; e < 3; e++) { const x = p[v + e]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
      }
    }
    if (!n) { this.vazia = true; return; }
    const tam = [0, 1, 2].map((e) => Math.max(hi[e] - lo[e], 1e-6));
    const vol = tam[0] * tam[1] * tam[2];
    let h = Math.cbrt((vol * porCelula) / n);
    const contar = () => [0, 1, 2].map((e) => Math.max(1, Math.ceil(tam[e] / h)));
    let N = contar();
    while (N[0] * N[1] * N[2] > maxCelulas) { h *= 1.15; N = contar(); }
    this.h = h;
    this.o = [lo[0] - h * 1e-3, lo[1] - h * 1e-3, lo[2] - h * 1e-3];
    this.N = N;
    const total = N[0] * N[1] * N[2];
    const conta = new Uint32Array(total + 1);
    const faixa = (x, e) => Math.min(N[e] - 1, Math.max(0, Math.floor((x - this.o[e]) / h)));
    const percorrer = (fazer) => {
      for (const f of faixas) {
        for (let t = f.t0; t < f.t1; t++) {
          const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
          const i0 = faixa(Math.min(p[a], p[b], p[c]), 0), i1 = faixa(Math.max(p[a], p[b], p[c]), 0);
          const j0 = faixa(Math.min(p[a + 1], p[b + 1], p[c + 1]), 1), j1 = faixa(Math.max(p[a + 1], p[b + 1], p[c + 1]), 1);
          const k0 = faixa(Math.min(p[a + 2], p[b + 2], p[c + 2]), 2), k1 = faixa(Math.max(p[a + 2], p[b + 2], p[c + 2]), 2);
          for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fazer(i + N[0] * (j + N[1] * k), t);
        }
      }
    };
    percorrer((c) => { conta[c + 1]++; });
    for (let c = 0; c < total; c++) conta[c + 1] += conta[c];
    const lista = new Uint32Array(conta[total]);
    const cursor = conta.slice(0, total);
    percorrer((c, t) => { lista[cursor[c]++] = t; });
    this.inicio = conta;
    this.lista = lista;
    this.carimbo = new Uint32Array(Math.max(...faixas.map((f) => f.t1)));
    this.vez = 0;
  }

  /**
   * Primeiro triângulo que o raio encontra (sem contar "ignorar").
   * Devolve { t, triangulo } (t = distância, dir unitária) ou null.
   */
  raio(origem, dir, { ignorar = -1, maxDist = Infinity } = {}) {
    if (this.vazia) return null;
    const { h, o, N, p, idx } = this;
    // entra na caixa da grade
    let tEntra = 0, tSai = maxDist;
    for (let e = 0; e < 3; e++) {
      const lo = o[e], hi = o[e] + N[e] * h;
      if (Math.abs(dir[e]) < EPS) {
        if (origem[e] < lo || origem[e] > hi) return null;
      } else {
        let a = (lo - origem[e]) / dir[e], b = (hi - origem[e]) / dir[e];
        if (a > b) [a, b] = [b, a];
        tEntra = Math.max(tEntra, a);
        tSai = Math.min(tSai, b);
      }
    }
    if (tEntra > tSai) return null;
    const pos = [0, 1, 2].map((e) => origem[e] + dir[e] * (tEntra + 1e-9));
    const cel = [0, 1, 2].map((e) => Math.min(N[e] - 1, Math.max(0, Math.floor((pos[e] - o[e]) / h))));
    const passo = [0, 1, 2].map((e) => (dir[e] > 0 ? 1 : dir[e] < 0 ? -1 : 0));
    const tMax = [0, 1, 2].map((e) => {
      if (!passo[e]) return Infinity;
      const borda = o[e] + (cel[e] + (passo[e] > 0 ? 1 : 0)) * h;
      return (borda - origem[e]) / dir[e];
    });
    const tDelta = [0, 1, 2].map((e) => (passo[e] ? h / Math.abs(dir[e]) : Infinity));
    this.vez++;
    if (this.vez === 0xffffffff) { this.carimbo.fill(0); this.vez = 1; }
    let melhor = null;
    for (;;) {
      const c = cel[0] + N[0] * (cel[1] + N[1] * cel[2]);
      for (let q = this.inicio[c]; q < this.inicio[c + 1]; q++) {
        const tri = this.lista[q];
        if (tri === ignorar || this.carimbo[tri] === this.vez) continue;
        this.carimbo[tri] = this.vez;
        const d = intersecao(p, idx, tri, origem, dir);
        if (d > 1e-6 && d <= tSai && (!melhor || d < melhor.t)) melhor = { t: d, triangulo: tri };
      }
      // a próxima parede de célula: se o melhor achado vem antes dela, acabou
      const e = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : (tMax[1] < tMax[2] ? 1 : 2);
      if (melhor && melhor.t <= tMax[e]) return melhor;
      if (tMax[e] > tSai) return melhor;
      cel[e] += passo[e];
      if (cel[e] < 0 || cel[e] >= N[e]) return melhor;
      tMax[e] += tDelta[e];
    }
  }
}

/** Distância do raio até o triângulo (Möller–Trumbore), ou -1. */
function intersecao(p, idx, t, o, d) {
  const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
  const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2];
  const e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2];
  const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-14) return -1;
  const inv = 1 / det;
  const sx = o[0] - p[a], sy = o[1] - p[a + 1], sz = o[2] - p[a + 2];
  const u = (sx * px + sy * py + sz * pz) * inv;
  if (u < -1e-9 || u > 1 + 1e-9) return -1;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
  const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
  if (v < -1e-9 || u + v > 1 + 1e-9) return -1;
  return (e2x * qx + e2y * qy + e2z * qz) * inv;
}
