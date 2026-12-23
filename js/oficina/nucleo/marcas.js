// Faixas maciças que seguem a marca da peça (bloco 2.11): na roupa listrada a troca de cor
// quase nunca é plana; ela acompanha a pintura e, quando existe, o sulco em relevo (a costura
// entre as listras). Aqui:
//   linhaDaBorda      a volta de uma borda, em pontos: a pintura alisada e encostada no sulco
//   superficies       cada volta vira uma superfície z = h(x, y) que atravessa a peça
//   aplanar/desaplanar  entorta a peça para as superfícies ficarem planas (corta-se nelas com
//                     o corte de sempre) e volta: os pontos de antes ficam exatamente onde estavam

const PASSO = 1; // mm entre pontos da linha
const ALISAR = 2.5; // mm: alcance do alisado da pintura serrilhada
const BUSCA = 1.8; // mm: até onde o sulco pode estar da pintura
const QUINA = Math.cos((10 * Math.PI) / 180); // dobra para dentro menor que isso não é sulco
const SALTO = 3; // mm: falha na pintura que a linha pula
const SOBE = 0.6; // mm de altura por mm andado: mais inclinado que isso já é outra borda
const CONTINUA = 5, CONTINUA_MIN = 8; // mm: pedaço solto que continua a volta (altura e comprimento)
const FORA = 1.5; // mm
const FORTE = 2.2; // o sulco tem de se destacar tanto do resto em volta
const ENTRE = 0.6; // mm: distância mínima entre duas superfícies

/** Dobras para dentro da superfície (o fundo dos sulcos): { x, y, z, w } em listas. */
export function dobrasParaDentro(malha, viz, t0, t1) {
  const P = malha.posicoes, I = malha.indices;
  const n = t1 - t0, N = new Float32Array(n * 3);
  for (let t = t0; t < t1; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    const i = (t - t0) * 3;
    N[i] = x / l; N[i + 1] = y / l; N[i + 2] = z / l;
  }
  const r = [];
  for (let t = t0; t < t1; t++) for (let k = 0; k < 3; k++) {
    const u = viz[t * 3 + k];
    if (u <= t || u < t0 || u >= t1) continue;
    const i = (t - t0) * 3, j = (u - t0) * 3;
    const co = N[i] * N[j] + N[i + 1] * N[j + 1] + N[i + 2] * N[j + 2];
    if (co > QUINA) continue;
    const a = I[t * 3 + k] * 3, b = I[t * 3 + (k + 1) % 3] * 3, c = I[t * 3 + (k + 2) % 3] * 3;
    // o vizinho está na frente deste triângulo? (dobra para dentro)
    let d = null;
    for (let e = 0; e < 3; e++) { const v = I[u * 3 + e] * 3; if (v !== a && v !== b) d = v; }
    if (d == null || (P[d] - P[a]) * N[i] + (P[d + 1] - P[a + 1]) * N[i + 1] + (P[d + 2] - P[a + 2]) * N[i + 2] <= 0) continue;
    if (c === d) continue;
    r.push((P[a] + P[b]) / 2, (P[a + 1] + P[b + 1]) / 2, (P[a + 2] + P[b + 2]) / 2, Math.acos(Math.max(-1, co)) * Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]));
  }
  return Float64Array.from(r);
}

/** Grade de busca no plano: quem está perto de (x, y). */
function grade(pontos, passo, cel) {
  const g = new Map(), ch = (i, j) => (i + 32768) * 65536 + (j + 32768);
  for (let k = 0; k < pontos.length; k += passo) {
    const c = ch(Math.floor(pontos[k] / cel), Math.floor(pontos[k + 1] / cel));
    if (!g.has(c)) g.set(c, []);
    g.get(c).push(k);
  }
  return (x, y, r, f) => {
    const i0 = Math.floor((x - r) / cel), i1 = Math.floor((x + r) / cel), j0 = Math.floor((y - r) / cel), j1 = Math.floor((y + r) / cel);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of g.get(ch(i, j)) || []) {
      const d = Math.hypot(pontos[k] - x, pontos[k + 1] - y);
      if (d <= r) f(k, d);
    }
  };
}

/**
 * A volta de uma borda em pontos [x, y, z, …] (cerca de 1 por mm): a pintura alisada e, onde
 * há um sulco ao lado, encostada nele. Devolve { linha, sulco: parte da linha com sulco,
 * volta: quanto da volta da peça ela cobre }.
 */
export function linhaDaBorda(lados, MX, W, dobras, { todos = null, paraCima = null } = {}) {
  // 1. um ponto por mm: os lados da borda e a continuação dela (a análise pode ter partido a
  //    volta onde ela sobe ou desce), sem virar para cima (a costura da manga não é a faixa)
  const cel = new Map();
  const juntar = (i, w, meu) => {
    const x = MX[i * 3], y = MX[i * 3 + 1], z = MX[i * 3 + 2];
    const k = `${Math.round(x / PASSO)},${Math.round(y / PASSO)},${Math.round(z / 4)}`;
    let c = cel.get(k);
    if (!c) cel.set(k, c = [0, 0, 0, 0, 0, 0]);
    c[0] += x * W[i]; c[1] += y * W[i]; c[2] += z * W[i]; c[3] += W[i]; c[4] += w;
    if (meu) c[5] = 1;
  };
  const meus = new Set(lados);
  for (const i of todos || lados) juntar(i, paraCima ? paraCima(i) * W[i] : W[i], meus.has(i));
  const q = [], fila = [];
  for (const c of cel.values()) if (c[3] > 0 && (c[5] || c[4] > 0.2 * c[3])) { if (c[5]) fila.push(q.length); q.push(c[0] / c[3], c[1] / c[3], c[2] / c[3], c[3]); }
  // só o que anda quase deitado, em pedaços ligados: os da borda e os que continuam a volta
  // do outro lado de uma falha (escudo, gola, manga), na mesma altura
  const ver = grade(q, 4, SALTO), meu = new Set(fila);
  const deitado = (i) => {
    let m = 0, x = 0, y = 0, z = 0, xx = 0, zz = 0;
    ver(q[i], q[i + 1], SALTO, (k) => {
      const a = q[k] - q[i], b = q[k + 1] - q[i + 1], c = q[k + 2] - q[i + 2];
      if (Math.abs(c) > SALTO) return;
      m++; x += a; y += b; z += c; xx += a * a + b * b; zz += c * c;
    });
    return m > 1 && zz / m - (z / m) ** 2 <= SOBE * SOBE * Math.max(0.05, xx / m - (x / m) ** 2 - (y / m) ** 2);
  };
  const bons = [];
  for (let i = 0; i < q.length; i += 4) if (deitado(i)) bons.push(i);
  const livres = new Set(bons);
  let p = [];
  const altura = mediana(fila.map((i) => q[i + 2]));
  for (const s0 of bons) {
    if (!livres.delete(s0)) continue;
    const g = [s0];
    for (let f = 0; f < g.length; f++) {
      const i = g[f];
      ver(q[i], q[i + 1], SALTO, (k, d) => { if (livres.has(k) && Math.abs(q[k + 2] - q[i + 2]) <= SOBE * d + 0.3) { livres.delete(k); g.push(k); } });
    }
    const daBorda = g.filter((i) => meu.has(i)).length;
    if (daBorda < 0.3 * g.length && (g.length < CONTINUA_MIN || Math.abs(mediana(g.map((i) => q[i + 2])) - altura) > CONTINUA)) continue;
    for (const i of g) p.push(q[i], q[i + 1], q[i + 2], q[i + 3]);
  }
  let fica = true;
  // um cantinho fora da linha dos vizinhos (a ponta da gola) não a puxa
  const largo = grade(p, 4, 6);
  p = p.filter((_, i, l) => {
    const k0 = i - (i % 4), zs = [];
    if (k0 !== i) return fica;
    largo(l[k0], l[k0 + 1], 12, (k) => { if (Math.abs(l[k + 2] - l[k0 + 2]) < 8) zs.push(l[k + 2]); });
    return (fica = Math.abs(l[k0 + 2] - mediana(zs)) <= FORA);
  });
  const n = p.length / 4;
  const perto = grade(p, 4, 3);
  const alisar = (v, w, r) => {
    const s = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let a = 0, b = 0;
      perto(p[i * 4], p[i * 4 + 1], r, (k, d) => { const q = w[k / 4] * (1 - d / (r + 1e-9)); a += q * v[k / 4]; b += q; });
      s[i] = b > 0 ? a / b : v[i];
    }
    return s;
  };
  const peso = Float64Array.from({ length: n }, (_, i) => Math.min(3, p[i * 4 + 3]));
  let z = alisar(Float64Array.from({ length: n }, (_, i) => p[i * 4 + 2]), peso, ALISAR);
  // 2. o sulco: a altura em que as dobras para dentro mais se juntam, perto da pintura
  const nb = Math.round((2 * BUSCA) / 0.1) + 1;
  const desvio = new Float64Array(n), forca = new Float64Array(n);
  if (dobras && dobras.length) {
    const achar = grade(dobras, 4, 2);
    for (let i = 0; i < n; i++) {
      const h = new Float64Array(nb);
      achar(p[i * 4], p[i * 4 + 1], 2, (k) => {
        const b = Math.round((dobras[k + 2] - z[i] + BUSCA) / 0.1);
        if (b >= 0 && b < nb) h[b] += dobras[k + 3];
      });
      let total = 0, alto = 0, onde = 0;
      for (let b = 0; b < nb; b++) {
        total += h[b];
        let s = 0;
        for (let e = -2; e <= 2; e++) s += h[b + e] || 0;
        // no empate, a mais perto da pintura
        s *= 1 - 0.25 * Math.abs(b * 0.1 - BUSCA) / BUSCA;
        if (s > alto) { alto = s; onde = b; }
      }
      desvio[i] = onde * 0.1 - BUSCA;
      forca[i] = total > 0.3 && alto / 5 >= (FORTE * total) / nb ? 1 : 0;
    }
  }
  const comSulco = forca.reduce((s, x) => s + x, 0) / (n || 1);
  if (comSulco >= 0.3) {
    // um lugar sozinho não puxa a linha: vale a mediana dos vizinhos com sulco
    const m = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const l = [];
      perto(p[i * 4], p[i * 4 + 1], 5, (k) => { if (forca[k / 4]) l.push(desvio[k / 4]); });
      l.sort((a, b) => a - b);
      m[i] = l.length >= 3 ? l[l.length >> 1] : 0;
    }
    const leve = alisar(m, peso, ALISAR);
    z = z.map((x, i) => x + leve[i]);
  }
  const linha = [];
  for (let i = 0; i < n; i++) linha.push(arred(p[i * 4]), arred(p[i * 4 + 1]), arred(z[i]));
  // quanto da volta a linha cobre (em 24 direções a partir do meio dela)
  const lx = [], ly = [];
  for (let i = 0; i < n; i++) { lx.push(p[i * 4]); ly.push(p[i * 4 + 1]); }
  const cx = (Math.min(...lx) + Math.max(...lx)) / 2, cy = (Math.min(...ly) + Math.max(...ly)) / 2, dirs = new Set();
  for (let i = 0; i < n; i++) dirs.add(Math.floor((Math.atan2(ly[i] - cy, lx[i] - cx) / Math.PI + 1) * 11.999));
  return { linha, sulco: Math.round(comSulco * 100) / 100, volta: Math.round((dirs.size / 24) * 100) / 100 };
}
const mediana = (l) => (l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : 0);
const arred = (x) => Math.round(x * 100) / 100;

// --- superfícies que atravessam a peça ------------------------------------------------

/**
 * Uma superfície z = h(x, y) por volta (a altura entre os pontos é a de uma película esticada
 * neles). cortes: [{ z, linha, sobe }] de baixo para cima; caixa: [x0, y0, x1, y1].
 * Devolve { alturas(x, y, saida), z: [altura plana de cada uma] }.
 */
export function superficies(cortes, caixa) {
  const lado = Math.max(caixa[2] - caixa[0], caixa[3] - caixa[1], 1), cel = Math.max(1, lado / 120);
  const nx = Math.ceil((caixa[2] - caixa[0]) / cel) + 2, ny = Math.ceil((caixa[3] - caixa[1]) / cel) + 2;
  const x0 = caixa[0] - cel / 2, y0 = caixa[1] - cel / 2;
  const onde = (x, y) => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x - x0) / cel)), fy = Math.min(ny - 1.001, Math.max(0, (y - y0) / cel));
    const i = Math.floor(fx), j = Math.floor(fy);
    return [j * nx + i, fx - i, fy - j];
  };
  const ler = (h, [k, a, b]) => (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + nx] * (1 - a) + h[k + nx + 1] * a) * b;
  const hs = cortes.map((c) => {
    const sobe = Number(c.sobe) || 0;
    const h = new Float64Array(nx * ny).fill(c.z);
    if (!c.linha || c.linha.length < 9) return h;
    const n = c.linha.length / 3, lugar = [];
    let media = 0;
    for (let i = 0; i < n; i++) { lugar.push(onde(c.linha[i * 3], c.linha[i * 3 + 1])); media += c.linha[i * 3 + 2] / n; }
    h.fill(media + sobe);
    // repete o que faltou: a cada volta a película chega mais perto dos pontos
    for (let v = 0; v < 5; v++) {
      const soma = new Float64Array(nx * ny), peso = new Float64Array(nx * ny);
      for (let i = 0; i < n; i++) {
        const [k, a, b] = lugar[i], falta = c.linha[i * 3 + 2] + sobe - ler(h, lugar[i]);
        for (const [q, w] of [[k, (1 - a) * (1 - b)], [k + 1, a * (1 - b)], [k + nx, (1 - a) * b], [k + nx + 1, a * b]]) { soma[q] += w * falta; peso[q] += w; }
      }
      const d = esticar(soma, peso, nx, ny);
      for (let q = 0; q < h.length; q++) h[q] += d[q];
    }
    return h;
  });
  // uma nunca passa da outra
  for (let k = 1; k < hs.length; k++) for (let q = 0; q < hs[k].length; q++) hs[k][q] = Math.max(hs[k][q], hs[k - 1][q] + ENTRE);
  return {
    z: cortes.map((c) => c.z),
    alturas(x, y, saida) {
      const l = onde(x, y);
      for (let k = 0; k < hs.length; k++) saida[k] = ler(hs[k], l);
      return saida;
    },
  };
}

/** Película: fica no valor onde há pontos e estica entre eles (do grosso para o fino). */
function esticar(soma, peso, nx, ny) {
  const v = new Float64Array(nx * ny);
  if (nx > 8 && ny > 8) {
    const mx = (nx >> 1) + 1, my = (ny >> 1) + 1, s2 = new Float64Array(mx * my), p2 = new Float64Array(mx * my);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = (j >> 1) * mx + (i >> 1); s2[q] += soma[j * nx + i]; p2[q] += peso[j * nx + i]; }
    const g = esticar(s2, p2, mx, my);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = g[(j >> 1) * mx + (i >> 1)];
  }
  for (let it = 0; it < 60; it++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = j * nx + i;
    if (peso[q] > 1e-3) { v[q] = soma[q] / peso[q]; continue; }
    let s = 0, m = 0;
    if (i) { s += v[q - 1]; m++; }
    if (i < nx - 1) { s += v[q + 1]; m++; }
    if (j) { s += v[q - nx]; m++; }
    if (j < ny - 1) { s += v[q + nx]; m++; }
    v[q] = s / m;
  }
  return v;
}

/** Onde as superfícies cruzam a malha: segmentos [x, y, z, x, y, z, …] para desenhar na peça. */
export function linhasNaMalha(posicoes, indices, faixas, sup) {
  const s = [], K = sup.z.length, vistos = new Map();
  const dif = (v) => {
    let d = vistos.get(v);
    if (!d) { d = sup.alturas(posicoes[v * 3], posicoes[v * 3 + 1], []); for (let k = 0; k < K; k++) d[k] = posicoes[v * 3 + 2] - d[k]; vistos.set(v, d); }
    return d;
  };
  for (const f of faixas) for (let t = f.t0; t < f.t1; t++) {
    const v = [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]], d = v.map(dif);
    for (let k = 0; k < K; k++) {
      const p = [];
      for (let e = 0; e < 3; e++) {
        const a = d[e][k], g = (e + 1) % 3, b = d[g][k];
        if ((a < 0) === (b < 0)) continue;
        const q = a / (a - b);
        for (let x = 0; x < 3; x++) p.push(posicoes[v[e] * 3 + x] + (posicoes[v[g] * 3 + x] - posicoes[v[e] * 3 + x]) * q);
      }
      if (p.length === 6) s.push(...p);
    }
  }
  return Float32Array.from(s);
}

/** Leva a altura z de um lugar para a peça aplanada (de h para o plano de cada superfície). */
function levar(z, de, para) {
  const n = de.length;
  if (z <= de[0]) return z - de[0] + para[0];
  if (z >= de[n - 1]) return z - de[n - 1] + para[n - 1];
  let k = 0;
  while (z > de[k + 1]) k++;
  return para[k] + ((z - de[k]) * (para[k + 1] - para[k])) / (de[k + 1] - de[k]);
}

/** Entorta os pontos de um objeto para as superfícies ficarem planas. Devolve posições novas. */
export function aplanar(malha, o, sup) {
  const P = malha.posicoes, r = P.slice(), h = [];
  const feito = new Uint8Array(P.length / 3);
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    const v = malha.indices[k];
    if (feito[v]) continue;
    feito[v] = 1;
    r[v * 3 + 2] = levar(P[v * 3 + 2], sup.alturas(P[v * 3], P[v * 3 + 1], h), sup.z);
  }
  return r;
}

/** Desfaz o aplanar (nos pontos dos objetos da lista, com os que o corte criou). */
export function desaplanar(malha, objetos, sup) {
  const P = malha.posicoes = malha.posicoes.slice(), h = [];
  const feito = new Uint8Array(P.length / 3);
  for (const o of objetos) for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    const v = malha.indices[k];
    if (feito[v]) continue;
    feito[v] = 1;
    P[v * 3 + 2] = levar(P[v * 3 + 2], sup.z, sup.alturas(P[v * 3], P[v * 3 + 1], h));
  }
}
