// Deixar oco (etapa 7.6): o vão de dentro de uma peça, com a parede pedida e sem teto que caia.
//
// Uma grade de pontos sabe quais estão dentro da peça e a que distância da casca (transformada
// de distância exata, em três passadas). O vão é tudo o que fica mais fundo que a parede. Depois,
// de cima para baixo, camada por camada:
//   - o vão só alarga 45° por camada: o teto nasce num ponto e desce como um telhado;
//   - onde dois telhados se juntam sobraria uma quina pendurada: dali desce uma nervura até o chão;
//   - com "nervuras", paredinhas em xadrez dividem o vão, com uma passagem entre os vizinhos.
// O furo de baixo fica onde a peça encosta na mesa, com 1,2 mm em volta.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { OCO, PAREDE } from '../padroes.js';

export class ErroOco extends Error {}

/** Distância (em passos, ao quadrado) de cada ponto ao zero mais perto, numa linha. */
function linha(f, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s;
    for (;;) {
      const p = v[k];
      s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p);
      if (s > z[k] || k === 0) break;
      k--;
    }
    if (s <= z[k]) { v[k] = q; z[k + 1] = Infinity; continue; }
    v[++k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  for (let q = 0, j = 0; q < n; q++) {
    while (z[j + 1] < q) j++;
    d[q] = (q - v[j]) ** 2 + f[v[j]];
  }
}

/** Distância (passos) de cada ponto ao ponto de fora mais perto. dim: [nx, ny] ou [nx, ny, nz]. */
export function distancias(dentro, dim) {
  const D = new Float32Array(dentro.length), m = Math.max(...dim), f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  for (let i = 0; i < D.length; i++) D[i] = dentro[i] ? 1e10 : 0;
  let passo = 1;
  for (const n of dim) {
    const salto = passo * n;
    for (let a = 0; a < D.length; a += salto) for (let b = a; b < a + passo; b++) {
      for (let q = 0; q < n; q++) f[q] = D[b + q * passo];
      linha(f, n, d, v, z);
      for (let q = 0; q < n; q++) D[b + q * passo] = d[q];
    }
    passo = salto;
  }
  for (let i = 0; i < D.length; i++) D[i] = Math.sqrt(D[i]);
  return D;
}

/** Os pontos dentro da peça. partes: [[t0, t1]] fechadas; dentro de qualquer uma é dentro. */
export function preencher(P, I, partes, g) {
  const { n: [nx, ny, nz], h, o } = g, dentro = new Uint8Array(nx * ny * nz);
  for (const [t0, t1] of partes) {
    // a altura em que cada linha de pé atravessa a casca (duas voltas: contar e guardar)
    const conta = new Uint32Array(nx * ny + 1);
    const passar = (fazer) => {
      for (let t = t0; t < t1; t++) {
        const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
        const ax = (P[a] - o[0]) / h, ay = (P[a + 1] - o[1]) / h, bx = (P[b] - o[0]) / h, by = (P[b + 1] - o[1]) / h, cx = (P[c] - o[0]) / h, cy = (P[c + 1] - o[1]) / h;
        const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (!det) continue;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(ny - 1, Math.floor(Math.max(ay, by, cy)));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det, w = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / det;
          if (u >= 0 && w >= 0 && u + w <= 1) fazer(y * nx + x, (P[a + 2] + u * (P[b + 2] - P[a + 2]) + w * (P[c + 2] - P[a + 2]) - o[2]) / h, det > 0 ? 1 : -1);
        }
      }
    };
    passar((q) => { conta[q + 1]++; });
    for (let q = 0; q < nx * ny; q++) conta[q + 1] += conta[q];
    const alturas = new Float32Array(conta[nx * ny]), sinais = new Int8Array(alturas.length), onde = conta.slice();
    passar((q, z, s) => { sinais[onde[q]] = s; alturas[onde[q]++] = z; });
    for (let q = 0; q < nx * ny; q++) {
      const c = conta[q], ordem = [];
      for (let i = c; i < conta[q + 1]; i++) ordem.push(i);
      ordem.sort((x, y) => alturas[x] - alturas[y]);
      // (cascas que se atravessam: dentro é onde sobra alguma volta)
      for (let i = 0, volta = 0; i + 1 < ordem.length; i++) {
        volta += sinais[ordem[i]];
        if (volta) for (let z = Math.max(0, Math.ceil(alturas[ordem[i]])); z <= Math.min(nz - 1, alturas[ordem[i + 1]]); z++) dentro[z * nx * ny + q] = 1;
      }
    }
  }
  return dentro;
}

/** Regiões ligadas (pelos lados) dos pontos marcados: { de: Int32Array (0 = nenhuma), total }. */
function regioesDaGrade(marca, passos, limites) {
  const de = new Int32Array(marca.length), fila = [];
  let total = 0;
  for (let i = 0; i < marca.length; i++) {
    if (!marca[i] || de[i]) continue;
    de[i] = ++total;
    fila.push(i);
    while (fila.length) {
      const q = fila.pop();
      for (let e = 0; e < passos.length; e++) {
        const c = Math.floor(q / passos[e]) % limites[e];
        for (const s of [-1, 1]) {
          if (c + s < 0 || c + s >= limites[e]) continue;
          const v = q + s * passos[e];
          if (marca[v] && !de[v]) { de[v] = total; fila.push(v); }
        }
      }
    }
  }
  return { de, total };
}

/**
 * O vão de dentro. P, I: posições e índices; partes: [[t0, t1]] do objeto. op: { parede, nervuras,
 * furo (Ø, 0 = sem) }. Devolve { campo (em mm: > 0 é vão), n, h, o, furos: [{ x, y, z0, z1, r }],
 * vaos, volume e peca (mm³, aproximados), nervuras (quantos pontos desceram até o chão) }.
 */
export function acharVao(P, I, partes, op, aoProgresso = null) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], anda = (x) => aoProgresso && aoProgresso(x);
  for (const [t0, t1] of partes) for (let i = t0 * 3; i < t1 * 3; i++) for (let e = 0; e < 3; e++) { const x = P[I[i] * 3 + e]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
  const tam = hi.map((x, e) => x - lo[e]), h = Math.max(OCO.passo, Math.cbrt((tam[0] * tam[1] * tam[2]) / OCO.pontos)), parede = Math.min(OCO.paredes[1], Math.max(OCO.paredes[0], Number(op.parede) || OCO.parede));
  // (um pouco fora do lugar redondo: a linha não passa bem em cima de uma quina)
  const o = lo.map((x, e) => x - h * [1.4871, 1.5237, 1.5][e]), n = hi.map((x, e) => Math.ceil((x - o[e]) / h) + 2), [nx, ny, nz] = n, A = nx * ny;
  const g = { n, h, o }, dentro = preencher(P, I, partes, g);
  anda(0.25);
  const D = distancias(dentro, n), funda = parede / h + 0.7; // (0,7: a casca passa entre dois pontos)
  anda(0.5);
  const cheio = new Uint8Array(D.length); // 1: pode ser vão
  for (let i = 0; i < D.length; i++) cheio[i] = D[i] > funda ? 1 : 0;
  // as paredinhas em xadrez, a contar do meio da peça
  const naParede = [new Uint8Array(nx), new Uint8Array(ny)], linhas = [[], []];
  if (op.nervuras) for (const e of [0, 1]) {
    const meio = (lo[e] + hi[e]) / 2, k = Math.floor(tam[e] / OCO.espaco / 2) + 1;
    for (let q = -k; q < k; q++) {
      const x = meio + (q + 0.5) * OCO.espaco, a = Math.round((x - OCO.nervura / 2 - o[e]) / h), b = Math.max(a + 1, Math.round((x + OCO.nervura / 2 - o[e]) / h));
      if (a < 2 || b > n[e] - 3) continue;
      for (let i = a; i <= b; i++) naParede[e][i] = 1;
      linhas[e].push([a, b]);
    }
  }
  const pode = new Uint8Array(D.length);
  for (let i = 0; i < D.length; i++) pode[i] = cheio[i] && !naParede[0][i % nx] && !naParede[1][Math.floor(i / nx) % ny] ? 1 : 0;

  // frestas (entre uma paredinha e a casca) não viram vão
  const meio = distancias(pode, n), fresta = OCO.fresta / 2 / h;
  for (let i = 0; i < meio.length; i++) pode[i] = meio[i] > fresta ? 0 : 1;
  const ateOMeio = distancias(pode, n);
  for (let i = 0; i < meio.length; i++) pode[i] = meio[i] > 0 && ateOMeio[i] <= fresta ? 1 : 0;

  // de cima para baixo
  const vao = new Uint8Array(D.length), desce = new Uint8Array(A), r = Math.max(1, Math.ceil(OCO.nervura / 2 / h));
  const pilar = new Uint8Array(D.length);
  let pontas = 0;
  for (let z = nz - 2; z > 0; z--) {
    const Z = z * A, cima = Z + A, lados = z % 2 ? [1, -1, nx, -nx] : [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1];
    const crescer = () => {
      for (let q = 0; q < A; q++) {
        if (!pode[Z + q] || desce[q]) { vao[Z + q] = 0; continue; }
        let sim = vao[cima + q];
        for (let k = 0; k < lados.length && !sim; k++) sim = vao[cima + q + lados[k]];
        vao[Z + q] = sim;
      }
    };
    crescer();
    // quina pendurada: cheia em cima e com vão em volta dela toda aqui embaixo
    let mais = false;
    for (let q = nx + 1; q < A - nx - 1; q++) {
      if (vao[cima + q] || !vao[Z + q]) continue;
      if (!(vao[Z + q + 1] && vao[Z + q - 1] && vao[Z + q + nx] && vao[Z + q - nx] && vao[Z + q + nx + 1] && vao[Z + q + nx - 1] && vao[Z + q - nx + 1] && vao[Z + q - nx - 1])) continue;
      for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (a * a + b * b <= r * r + 0.5 && q + b * nx + a >= 0 && q + b * nx + a < A) desce[q + b * nx + a] = 1;
      mais = true;
      pontas++;
    }
    if (mais) crescer();
    if (pontas) for (let q = 0; q < A; q++) if (desce[q]) pilar[Z + q] = 1;
    // um vão novo começa na linha do meio dele (a cumeeira do telhado)
    const livre = new Uint8Array(A);
    let ha = false;
    for (let q = 0; q < A; q++) if (pode[Z + q] && !desce[q]) { livre[q] = 1; ha = true; }
    if (!ha) continue;
    const { de, total } = regioesDaGrade(livre, [1, nx], [nx, ny]), tem = new Uint8Array(total + 1);
    let novos = total;
    for (let q = 0; q < A; q++) if (vao[Z + q] && !tem[de[q]]) { tem[de[q]] = 1; novos--; }
    if (!novos) continue;
    const D2 = distancias(livre, [nx, ny]), fundo = new Int32Array(total + 1).fill(-1);
    for (let q = 0; q < A; q++) if (de[q] && !tem[de[q]] && (fundo[de[q]] < 0 || D2[q] > D2[fundo[de[q]]])) fundo[de[q]] = q;
    for (let q = nx; q < A - nx; q++) {
      const d = de[q];
      if (!d || tem[d]) continue;
      if (q === fundo[d] || (D2[q] > 0.7 * D2[fundo[d]] && D2[q + 1] + D2[q - 1] + D2[q + nx] + D2[q - nx] - 4 * D2[q] < -0.8)) vao[Z + q] = 1;
    }
  }
  anda(0.7);
  if (op.nervuras) {
    passagens(vao, cheio, pilar, g, linhas);
    // o que sobrou de paredinha sem nada embaixo sai também
    for (let z = 2; z < nz - 1; z++) for (let q = nx + 1; q < A - nx - 1; q++) {
      const i = z * A + q, b = i - A;
      if (cheio[i] && !vao[i] && vao[b] && vao[b + 1] && vao[b - 1] && vao[b + nx] && vao[b - nx] && vao[b + nx + 1] && vao[b + nx - 1] && vao[b - nx + 1] && vao[b - nx - 1]) vao[i] = 1;
    }
  }

  // só os vãos que valem a pena
  const { de, total } = regioesDaGrade(vao, [1, nx, A], n), quantos = new Uint32Array(total + 1);
  for (let i = 0; i < de.length; i++) quantos[de[i]]++;
  const bons = [];
  for (let d = 1; d <= total; d++) if (quantos[d] * h ** 3 >= OCO.vaoMinimo) bons.push(d);
  const deDentro = dentro.reduce((s, x) => s + x, 0), noVao = bons.reduce((s, d) => s + quantos[d], 0);
  if (noVao < OCO.compensa * deDentro) throw new ErroOco(`A peça é fina demais, ou já está oca, para parede de ${parede.toLocaleString('pt-BR')} mm.`);
  const fica = new Uint8Array(total + 1);
  for (const d of bons) fica[d] = 1;
  for (let i = 0; i < vao.length; i++) if (vao[i] && !fica[de[i]]) vao[i] = 0;
  bons.sort((a, b) => quantos[b] - quantos[a]);

  const furos = Number(op.furo) > 0 ? bons.map((d) => lugarDoFuro(d, { de, vao, dentro, D3: D, g, zMesa: lo[2], r: Math.min(OCO.furos[1], Math.max(OCO.furos[0], Number(op.furo))) / 2 })).filter(Boolean) : [];
  // a superfície do vão: a média dos vizinhos tira os degraus da grade; a parede manda
  const campo = Float32Array.from(vao, (x) => (x ? 1 : -1));
  for (let i = 1, antes = campo[0]; i < campo.length - 1; i++) {
    const c = campo[i];
    campo[i] = (antes + 2 * c + campo[i + 1]) / 4;
    antes = c;
  }
  for (const [passo, n1] of [[nx, ny], [A, nz]]) {
    const linhaAntes = new Float32Array(passo);
    for (let a = 0; a < campo.length; a += passo * n1) {
      linhaAntes.set(campo.subarray(a, a + passo));
      for (let q = 1; q < n1 - 1; q++) for (let b = 0, i = a + q * passo; b < passo; b++, i++) {
        const c = campo[i];
        campo[i] = (linhaAntes[b] + 2 * c + campo[i + passo]) / 4;
        linhaAntes[b] = c;
      }
    }
  }
  for (let i = 0; i < campo.length; i++) campo[i] = h * Math.min(campo[i], D[i] - funda - 0.2);
  anda(0.85);
  return { campo, vao, dentro, n, h, o, parede, furos, vaos: bons.length, peca: deDentro * h ** 3, volume: noVao * h ** 3, nervuras: pontas };
}

/** Uma passagem em forma de casinha entre os vãos vizinhos ainda separados: a mais baixa e no meio que der. */
function passagens(vao, cheio, pilar, { n: [nx, ny, nz], h }, linhas) {
  const A = nx * ny, meia = Math.max(1, Math.round(OCO.passagem / 2 / h)), alto = meia, prumo = Math.max(1, Math.round(OCO.passagem / 2 / h));
  const { de, total } = regioesDaGrade(vao, [1, nx, A], [nx, ny, nz]), achadas = new Map();
  const id = (e, i, j, z) => (e ? i * nx + j : j * nx + i) + z * A, largo = (k) => Math.min(meia, alto + prumo - k);
  linhas.forEach((l, e) => l.forEach(([a, b], w) => {
    const m = e ? nx : ny;
    for (let z = 1; z < nz - alto - prumo - 1; z++) for (let j = meia + 1; j < m - meia - 1; j++) {
      const p = de[id(e, a - 1, j, z)], q = de[id(e, b + 1, j, z)];
      if (!p || !q || p === q) continue;
      const chave = `${Math.min(p, q)}-${Math.max(p, q)}`, ja = achadas.get(chave);
      if (ja && (ja.z < z || ja.e !== e || ja.w !== w)) continue;
      let cabe = true;
      for (let k = 0; k <= alto + prumo && cabe; k++) for (let s = -largo(k); s <= largo(k) && cabe; s++) for (let i = a; i <= b && cabe; i++) { const v = id(e, i, j + s, z + k); cabe = cheio[v] && !pilar[v]; }
      if (!cabe) continue;
      if (ja) ja.js.push(j); else achadas.set(chave, { z, js: [j], e, w, a, b, p, q });
    }
  }));
  const chefe = Int32Array.from({ length: total + 1 }, (_, i) => i), raiz = (x) => { while (chefe[x] !== x) x = chefe[x]; return x; }, feitas = [];
  for (const c of [...achadas.values()].sort((x, y) => x.z - y.z)) {
    if (raiz(c.p) === raiz(c.q)) continue;
    // longe das outras da mesma paredinha: dois telhados juntos deixariam uma quina pendurada
    const livre = c.js.filter((j) => !feitas.some((f) => f.e === c.e && f.w === c.w && Math.abs(f.j - j) < 2 * meia + 3 && Math.abs(f.z - c.z) < 2 * (alto + prumo)));
    if (!livre.length) continue;
    const j = livre[livre.length >> 1];
    for (let k = 0; k <= alto + prumo; k++) for (let s = -largo(k); s <= largo(k); s++) for (let i = c.a; i <= c.b; i++) vao[id(c.e, i, j + s, c.z + k)] = 1;
    chefe[raiz(c.p)] = raiz(c.q);
    feitas.push({ ...c, j });
  }
}

/** Onde furar embaixo do vão d: na sola, com 1,2 mm em volta, o mais raso e no meio que der. */
function lugarDoFuro(d, dados) {
  // pé redondo: a sola é medida um pouco mais em cima
  for (const alto of [1, 2, 3]) { const f = furoNaAltura(d, alto, dados); if (f) return f; }
  return null;
}

function furoNaAltura(d, alto, { de, vao, dentro, D3, g: { n: [nx, ny, nz], h, o }, zMesa, r }) {
  const A = nx * ny, k0 = Math.ceil((zMesa - o[2]) / h), k1 = Math.min(nz - 1, k0 + Math.max(1, Math.round(alto / h))), sola = new Uint8Array(A);
  for (let q = 0; q < A; q++) sola[q] = dentro[k1 * A + q];
  const D = distancias(sola, [nx, ny]), chao = new Int32Array(A).fill(-1);
  let sx = 0, sy = 0, c = 0;
  for (let q = 0; q < A; q++) {
    if (!sola[q]) continue;
    let z = k1;
    // o caminho inteiro do furo com parede em volta
    while (z < nz && dentro[z * A + q] && !vao[z * A + q] && D3[z * A + q] * h > Math.min(r + PAREDE, (z - k1) * h * 0.7)) z++;
    if (z < nz && de[z * A + q] === d && vao[z * A + q]) { chao[q] = z; sx += q % nx; sy += Math.floor(q / nx); c++; }
  }
  if (!c) return null;
  sx /= c; sy /= c;
  let melhor = null;
  for (let q = 0; q < A; q++) {
    if (chao[q] < 0 || (D[q] - 0.7) * h < r + PAREDE) continue;
    const nota = 3 * chao[q] + Math.hypot(q % nx - sx, Math.floor(q / nx) - sy);
    if (!melhor || nota < melhor.nota) melhor = { nota, q };
  }
  if (!melhor) return null;
  const q = melhor.q;
  return { x: o[0] + (q % nx) * h, y: o[1] + Math.floor(q / nx) * h, z0: zMesa - 1, z1: o[2] + (chao[q] + 1.5) * h, r };
}
