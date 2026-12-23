// O "esqueleto" da peça numa grade de células (etapa 7.1a, dividir boneco), escrito do zero.
//
// A grade é a mesma do Caber na A1 (gradeDoObjeto). Aqui moram as contas em cima dela:
//   · fundura: a que distância da superfície está cada célula (a grossura ali);
//   · ondas: a distância andando por dentro da peça, a partir de um lugar;
//   · bacias: a peça repartida nos estreitamentos (um pescoço separa cabeça e tronco);
//   · apoios: o que encosta na mesa separado e só se junta mais acima (as pernas);
//   · pontas: o que fica longe do tronco, cada galho com a ponta e onde ele nasce;
//   · fatiaEm e ladoDaPonta: a seção de um plano só num lugar, e o que ele solta.
// Tudo em typed arrays; não muda a malha.

const RAIZ2 = Math.SQRT2, RAIZ3 = Math.sqrt(3);
/** Meia espessura da fatia de células de um plano: menos que isso, um passo na diagonal pularia o plano. */
const MEIA_FATIA = 0.87;

/** Completa a grade do gradeDoObjeto com o que as contas daqui usam. */
export function prepararGrade(G) {
  const { nx, ny, nz, cel } = G, nxy = nx * ny, N = cel.length;
  const id = new Int32Array(nxy * nz).fill(-1);
  for (let i = 0; i < N; i++) id[cel[i]] = i;
  const viz = [];
  for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const n = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
    if (n) viz.push({ d: dx + nx * dy + nxy * dz, w: n === 1 ? 1 : n === 2 ? RAIZ2 : RAIZ3, n });
  }
  // (a borda da grade é sempre vazia: nenhum vizinho sai dela)
  return { ...G, nxy, N, id, desl: Int32Array.from(viz, (v) => v.d), peso: Float32Array.from(viz, (v) => v.w) };
}

/** Centro da célula i (índice em cel), em mm. */
export function centroDaCelula(g, i) {
  const c = g.cel[i], x = c % g.nx, y = ((c - x) / g.nx) % g.ny, z = (c - x - y * g.nx) / g.nxy;
  return [g.o[0] + (x + 0.5) * g.h, g.o[1] + (y + 0.5) * g.h, g.o[2] + (z + 0.5) * g.h];
}

/** A célula cheia mais perto do ponto (índice em cel). */
export function celulaPerto(g, p) {
  const q = [0, 1, 2].map((e) => Math.floor((p[e] - g.o[e]) / g.h)), n = [g.nx, g.ny, g.nz];
  let melhor = -1, dm = Infinity;
  for (let r = 0; r <= 4 && melhor < 0; r++) {
    for (let k = q[2] - r; k <= q[2] + r; k++) for (let j = q[1] - r; j <= q[1] + r; j++) for (let i = q[0] - r; i <= q[0] + r; i++) {
      if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) continue;
      const c = g.id[i + g.nx * j + g.nxy * k];
      if (c < 0) continue;
      const d = (i - q[0]) ** 2 + (j - q[1]) ** 2 + (k - q[2]) ** 2;
      if (d < dm) { dm = d; melhor = c; }
    }
  }
  if (melhor >= 0) return melhor;
  for (let i = 0; i < g.N; i++) {
    const c = centroDaCelula(g, i), d = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2;
    if (d < dm) { dm = d; melhor = i; }
  }
  return melhor;
}

/** Distância (em células) de cada célula até a mais perto das "fontes", andando por dentro da peça. */
export function ondas(g, fontes, valor = 0) {
  const { N, cel, id, desl, peso } = g;
  const D = new Float32Array(N).fill(Infinity), baldes = [];
  const por = (i, d) => { D[i] = d; const b = Math.floor(d * 4); (baldes[b] || (baldes[b] = [])).push(i); };
  for (const i of fontes) por(i, valor);
  for (let b = 0; b < baldes.length; b++) {
    const l = baldes[b];
    if (!l) continue;
    for (let k = 0; k < l.length; k++) {
      const i = l[k];
      if (Math.floor(D[i] * 4) !== b) continue; // já saiu num balde menor
      const c = cel[i], d = D[i];
      for (let v = 0; v < 26; v++) {
        const j = id[c + desl[v]];
        if (j >= 0 && d + peso[v] < D[j] - 1e-4) por(j, d + peso[v]);
      }
    }
    baldes[b] = null;
  }
  return D;
}

/** A que distância da superfície está cada célula (em células). */
export function fundura(g) {
  const { N, cel, id, nx, nxy } = g, pele = [], seis = [1, -1, nx, -nx, nxy, -nxy];
  for (let i = 0; i < N; i++) if (seis.some((d) => id[cel[i] + d] < 0)) pele.push(i);
  return ondas(g, pele, 0.5);
}

const achar = (pai, i) => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };

/**
 * A peça repartida nos lugares estreitos: cada bacia tem um miolo grosso, e duas só
 * continuam separadas se a passagem entre elas for mais fina que "razao" do miolo menor.
 * Devolve { dono: Int32Array (o miolo de cada célula), miolos: [{ i, volume }] }, da maior para a menor.
 */
export function bacias(g, F, { razao = 0.75, volumeMin = 0.01 } = {}) {
  const { N, cel, id, desl } = g;
  const ordem = Uint32Array.from({ length: N }, (_, i) => i).sort((a, b) => F[b] - F[a]);
  const pai = new Int32Array(N).fill(-1), vol = new Float64Array(N);
  for (const i of ordem) {
    pai[i] = i;
    vol[i] = 1;
    let r = -1;
    const outros = [];
    for (let v = 0; v < 26; v++) {
      const j = id[cel[i] + desl[v]];
      if (j < 0 || pai[j] < 0 || j === i) continue;
      const q = achar(pai, j);
      if (q === r || outros.includes(q)) continue;
      if (r < 0) r = q; else if (F[q] > F[r]) { outros.push(r); r = q; } else outros.push(q);
    }
    if (r < 0) continue;
    pai[i] = r;
    vol[r]++;
    for (const q of outros) if (F[i] >= razao * F[q] || vol[q] < N * volumeMin) { pai[q] = r; vol[r] += vol[q]; }
  }
  const dono = new Int32Array(N);
  for (let i = 0; i < N; i++) dono[i] = achar(pai, i);
  const miolos = [...new Set(dono)].map((i) => ({ i, volume: vol[i] / N })).sort((a, b) => b.volume - a.volume);
  return { dono, miolos };
}

/**
 * O que encosta na mesa separado e só se junta mais acima: as pernas. Sobe camada por
 * camada juntando as células. Devolve [{ ponta (célula mais baixa, no meio), volume (fração),
 * altura (células até juntar), junta (camada z onde se junta) }], do maior para o menor.
 */
export function apoios(g, { alturaMin = 0.04, volumeMin = 0.008 } = {}) {
  const { N, cel, id, desl, nxy } = g;
  // cel está em ordem de z
  const z0 = Math.floor(cel[0] / nxy), z1 = Math.floor(cel[N - 1] / nxy), H = z1 - z0 + 1;
  const pai = new Int32Array(N).fill(-1), vol = new Float64Array(N), base = new Int32Array(N);
  const chao = z0 + Math.max(1, Math.round(0.03 * H));
  const achados = [];
  const guardar = (r, z) => achados.push({ r, volume: vol[r] / N, altura: z - base[r], junta: z });
  for (let i = 0; i < N; i++) {
    const z = Math.floor(cel[i] / nxy);
    pai[i] = i; vol[i] = 1; base[i] = z;
    for (let v = 0; v < 26; v++) {
      const j = id[cel[i] + desl[v]];
      if (j < 0 || pai[j] < 0) continue;
      let a = achar(pai, i), b = achar(pai, j);
      if (a === b) continue;
      if (vol[a] < vol[b]) [a, b] = [b, a];
      const serve = (r) => base[r] <= chao && z - base[r] >= alturaMin * H && vol[r] >= volumeMin * N;
      if (serve(a) && serve(b)) { // as duas são apoios: a menor acaba aqui (e a maior, na primeira vez)
        if (!achados.some((x) => x.r === a)) guardar(a, z);
        guardar(b, z);
      }
      pai[b] = a; vol[a] += vol[b]; base[a] = Math.min(base[a], base[b]);
    }
  }
  // a ponta: o meio do pedaço, na camada do chão
  for (const x of achados) x.ponta = -1;
  if (!achados.length) return [];
  const conta = new Map(achados.map((x) => [x.r, x]));
  // os pedaços como eram antes de juntar: enche de novo, da semente para baixo da junção
  const visto = new Uint8Array(N);
  for (const x of conta.values()) {
    const pilha = [x.r], teto = x.junta, baixas = [0, 0, 0, 0];
    visto[x.r] = 1;
    while (pilha.length) {
      const i = pilha.pop(), z = Math.floor(cel[i] / nxy);
      if (z <= z0 + 1) { const c = centroDaCelula(g, i); baixas[0] += c[0]; baixas[1] += c[1]; baixas[2] += c[2]; baixas[3]++; }
      for (let v = 0; v < 26; v++) {
        const j = id[cel[i] + desl[v]];
        if (j >= 0 && !visto[j] && Math.floor(cel[j] / nxy) < teto) { visto[j] = 1; pilha.push(j); }
      }
    }
    x.ponta = baixas[3] ? celulaPerto(g, [baixas[0] / baixas[3], baixas[1] / baixas[3], baixas[2] / baixas[3]]) : x.r;
  }
  return achados.sort((a, b) => b.volume - a.volume).map(({ ponta, volume, altura, junta }) => ({ ponta, volume, altura, junta }));
}

/**
 * As pontas da peça vistas do tronco (D: a distância de cada célula até ele): cada galho
 * com { ponta (célula), nasce (distância onde ele se junta ao resto), comprimento (células),
 * volume (fração) }, do mais comprido para o mais curto. Onde dois galhos se encontram: se
 * dali até o tronco vem bem mais peça (dedos numa mão, orelhas numa cabeça), são um galho só,
 * que nasce mais para dentro; senão (braço e cabeça no ombro), cada um nasce ali.
 */
export function pontas(g, D, { comprimentoMin, talo = 1.6 }) {
  const { N, cel, id, desl } = g;
  const ordem = Uint32Array.from({ length: N }, (_, i) => i).filter((i) => D[i] < Infinity).sort((a, b) => D[b] - D[a]);
  const pai = new Int32Array(N).fill(-1), vol = new Float64Array(N), achadas = [];
  // encontro de galhos ainda sem decidir: ponta → { d, volume (dos dois juntos), sozinha }
  const encontro = new Map();
  /** Onde o galho da ponta nasce de verdade, sabendo que ele agora tem "volume" e chegou a "d". */
  const nascimento = (ponta, d, volume) => {
    const e = encontro.get(ponta);
    if (e && (e.fixo || volume <= talo * e.volume)) { e.fixo = true; return { nasce: e.d, volume: e.sozinha / N }; }
    encontro.delete(ponta);
    return { nasce: d, volume: volume / N };
  };
  for (const i of ordem) {
    pai[i] = i; vol[i] = 1;
    for (let v = 0; v < 26; v++) {
      const j = id[cel[i] + desl[v]];
      if (j < 0 || pai[j] < 0) continue;
      let a = achar(pai, i), b = achar(pai, j);
      if (a === b) continue;
      if (D[a] < D[b]) [a, b] = [b, a]; // a = a que tem a ponta mais longe
      if (D[b] - D[i] >= comprimentoMin) {
        const x = nascimento(b, D[i], vol[b]);
        achadas.push({ ponta: b, ...x, comprimento: D[b] - x.nasce });
        const y = nascimento(a, D[i], vol[a]);
        if (!encontro.has(a)) encontro.set(a, { d: D[i], volume: vol[a] + vol[b], sozinha: y.volume * N, fixo: false });
      }
      pai[b] = a; vol[a] += vol[b];
    }
  }
  if (ordem.length) { const x = nascimento(ordem[0], 0, N); achadas.push({ ponta: ordem[0], ...x, comprimento: D[ordem[0]] - x.nasce }); }
  return achadas.sort((a, b) => b.comprimento - a.comprimento);
}

/** O caminho da célula i até o tronco (D = 0), pelo mais curto: lista de células. */
export function caminhoAteOTronco(g, D, i) {
  const { cel, id, desl, peso } = g, r = [i];
  while (D[i] > 0) {
    let m = -1, dm = D[i];
    for (let v = 0; v < 26; v++) {
      const j = id[cel[i] + desl[v]];
      if (j >= 0 && D[j] + peso[v] * 1e-3 < dm) { dm = D[j] + peso[v] * 1e-3; m = j; }
    }
    if (m < 0) break;
    i = m;
    r.push(i);
  }
  return r;
}

/**
 * A seção de um plano só no lugar "perto" (célula): as células do plano ligadas a ela.
 * Devolve { celulas: Int32Array, area (mm², aproximada), centro } ou null.
 */
export function fatiaEm(g, origem, normal, perto, { visto = new Int32Array(g.N), marca = 1 } = {}) {
  const { cel, id, desl, h } = g;
  const alt = (i) => { const c = centroDaCelula(g, i); return (c[0] - origem[0]) * normal[0] + (c[1] - origem[1]) * normal[1] + (c[2] - origem[2]) * normal[2]; };
  const lim = MEIA_FATIA * h;
  if (Math.abs(alt(perto)) > lim) return null;
  const l = [perto], s = [0, 0, 0];
  visto[perto] = marca;
  for (let k = 0; k < l.length; k++) {
    const c = centroDaCelula(g, l[k]);
    for (let e = 0; e < 3; e++) s[e] += c[e];
    for (let v = 0; v < 26; v++) {
      const j = id[cel[l[k]] + desl[v]];
      if (j >= 0 && visto[j] !== marca && Math.abs(alt(j)) <= lim) { visto[j] = marca; l.push(j); }
    }
  }
  // a área: a sombra das células no eixo mais de frente para o plano (uma ou duas camadas contam igual)
  const e = [0, 1, 2].reduce((m, k) => (Math.abs(normal[k]) > Math.abs(normal[m]) ? k : m), 0), passo = [1, g.nx, g.nxy][e], sombra = new Set();
  for (const i of l) {
    const c = cel[i], k = e === 0 ? c % g.nx : e === 1 ? Math.floor(c / g.nx) % g.ny : Math.floor(c / g.nxy);
    sombra.add(c - k * passo);
  }
  return { celulas: Int32Array.from(l), area: (sombra.size * h * h) / Math.abs(normal[e]), centro: s.map((x) => x / l.length) };
}

/**
 * O que o plano solta: as células ligadas à ponta sem atravessar a fatia. Devolve
 * { lado: Uint8Array (1 = sai com a ponta), volume (fração) } ou null se a peça dá a volta e
 * chega ao tronco por outro caminho (mão no bolso, braço colado).
 */
export function ladoDaPonta(g, fatia, origem, normal, ponta, tronco) {
  const { N, cel, id, desl } = g, lado = new Uint8Array(N);
  for (const i of fatia.celulas) lado[i] = 2;
  if (lado[ponta] || lado[tronco]) return null;
  const pilha = new Int32Array(N);
  let topo = 0, n = 0;
  pilha[topo++] = ponta;
  lado[ponta] = 1;
  while (topo) {
    const i = pilha[--topo];
    if (i === tronco) return null;
    n++;
    for (let v = 0; v < 26; v++) {
      const j = id[cel[i] + desl[v]];
      if (j >= 0 && !lado[j]) { lado[j] = 1; pilha[topo++] = j; }
    }
  }
  // as células do plano vão para o lado em que estão
  for (const i of fatia.celulas) {
    const c = centroDaCelula(g, i), d = (c[0] - origem[0]) * normal[0] + (c[1] - origem[1]) * normal[1] + (c[2] - origem[2]) * normal[2];
    lado[i] = d > 0 ? 1 : 0;
    n += lado[i];
  }
  return { lado, volume: n / N };
}
