// Membrana: a "tampa" que fecha o corte de um recorte pela cor.
//
// Entra um laço fechado de vértices 3D (a linha onde a cor muda, na ordem da
// borda da região recortada) e sai uma superfície de triângulos que fecha esse
// laço sem deixar furo. A mesma membrana fecha as duas peças (cada uma com a
// frente virada para o seu lado), então elas encaixam sem folga.
//
// Dois jeitos, tentados nesta ordem:
//   1. plana: projeta o laço no plano que mais se ajusta a ele e triangula o
//      polígono (earcut, licença ISC). Serve para quase toda linha de cor de
//      perna, braço, sapato (laços "quase planos"), inclusive tortos.
//   2. disco harmônico: estica um disco de anéis por dentro do laço e alisa até
//      virar uma "bolha de sabão". Serve para laços que dobram demais para
//      caber num plano (sela, quadril).
// Depois, quem chama confere se a membrana não atravessa o resto da peça
// (algumCruzamento) e escolhe o próximo jeito se atravessar.
//
// Convenção de saída: os triângulos vêm virados para o lado em que a borda do
// laço anda de i para i+1 (como a própria borda da região). A peça recortada
// usa a membrana invertida; o corpo usa como vem.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

/** Vetor de área do laço (método de Newell): direção = normal média, tamanho = 2 × área. */
export function vetorDeArea(pts) {
  const n = pts.length / 3;
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x0 = pts[i * 3], y0 = pts[i * 3 + 1], z0 = pts[i * 3 + 2];
    const x1 = pts[j * 3], y1 = pts[j * 3 + 1], z1 = pts[j * 3 + 2];
    nx += (y0 - y1) * (z0 + z1);
    ny += (z0 - z1) * (x0 + x1);
    nz += (x0 - x1) * (y0 + y1);
  }
  return [nx, ny, nz];
}

/** Dois eixos (u, v) perpendiculares a n, com u × v = n (normalizado). */
export function baseDoPlano(n) {
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  const w = [n[0] / l, n[1] / l, n[2] / l];
  const a = Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  // u = a × w (normalizado), v = w × u
  let u = [a[1] * w[2] - a[2] * w[1], a[2] * w[0] - a[0] * w[2], a[0] * w[1] - a[1] * w[0]];
  const lu = Math.hypot(u[0], u[1], u[2]);
  u = [u[0] / lu, u[1] / lu, u[2] / lu];
  const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  return { u, v, w };
}

function projetar(pts, { u, v }) {
  const n = pts.length / 3;
  const xy = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
    xy[i * 2] = x * u[0] + y * u[1] + z * u[2];
    xy[i * 2 + 1] = x * v[0] + y * v[1] + z * v[2];
  }
  return xy;
}

function areaAssinada2d(xy) {
  const n = xy.length / 2;
  let a = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) a += (xy[j * 2] - xy[i * 2]) * (xy[j * 2 + 1] + xy[i * 2 + 1]);
  return a / 2;
}

function cruzamSegmentos(ax, ay, bx, by, cx, cy, dx, dy) {
  const o1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const o2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const o3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const o4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  // encostados (colineares) também contam: o polígono não seria simples
  const sobre = (px, py, qx, qy, rx, ry) => Math.min(px, qx) <= rx && rx <= Math.max(px, qx) && Math.min(py, qy) <= ry && ry <= Math.max(py, qy);
  if (o1 === 0 && sobre(ax, ay, bx, by, cx, cy)) return true;
  if (o2 === 0 && sobre(ax, ay, bx, by, dx, dy)) return true;
  if (o3 === 0 && sobre(cx, cy, dx, dy, ax, ay)) return true;
  if (o4 === 0 && sobre(cx, cy, dx, dy, bx, by)) return true;
  return false;
}

/**
 * O polígono 2D é simples (sem lado de comprimento zero e sem lados que se cruzam
 * ou se encostam, fora os vizinhos)? Grade de espalhamento: ~linear.
 */
export function poligonoSimples(xy) {
  const n = xy.length / 2;
  if (n < 3) return false;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, soma = 0;
  for (let i = 0; i < n; i++) {
    const x = xy[i * 2], y = xy[i * 2 + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    const j = (i + 1) % n;
    const l = Math.hypot(xy[j * 2] - x, xy[j * 2 + 1] - y);
    if (!(l > 1e-9)) return false;
    soma += l;
  }
  const celula = Math.max(soma / n * 2, Math.max(x1 - x0, y1 - y0) / 512, 1e-6);
  const K = 1 << 20;
  const grade = new Map();
  const chave = (cx, cy) => cx * K + cy;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = xy[i * 2], ay = xy[i * 2 + 1], bx = xy[j * 2], by = xy[j * 2 + 1];
    const cx0 = Math.floor((Math.min(ax, bx) - x0) / celula), cx1 = Math.floor((Math.max(ax, bx) - x0) / celula);
    const cy0 = Math.floor((Math.min(ay, by) - y0) / celula), cy1 = Math.floor((Math.max(ay, by) - y0) / celula);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        const k = chave(cx, cy);
        let lista = grade.get(k);
        if (!lista) grade.set(k, (lista = []));
        for (const e of lista) {
          // vizinhos dividem um vértice: não contam
          if (e === i || (e + 1) % n === i || (i + 1) % n === e) continue;
          const f = (e + 1) % n;
          if (cruzamSegmentos(ax, ay, bx, by, xy[e * 2], xy[e * 2 + 1], xy[f * 2], xy[f * 2 + 1])) return false;
        }
        lista.push(i);
      }
    }
  }
  return true;
}

/**
 * Direções para tentar a membrana plana: a normal média do laço primeiro, depois
 * direções espalhadas pela meia esfera, das mais parecidas para as menos.
 */
export function direcoesParaTentar(pts, quantas = 48) {
  const n0 = vetorDeArea(pts);
  const l = Math.hypot(n0[0], n0[1], n0[2]) || 1;
  const w = [n0[0] / l, n0[1] / l, n0[2] / l];
  const lista = [];
  const ouro = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < quantas; i++) {
    const z = 1 - (i + 0.5) / quantas; // meia esfera (z > 0)
    const r = Math.sqrt(1 - z * z);
    const d = [r * Math.cos(ouro * i), r * Math.sin(ouro * i), z];
    // vira para o lado da normal média
    const pe = d[0] * w[0] + d[1] * w[1] + d[2] * w[2];
    lista.push(pe < 0 ? [-d[0], -d[1], -d[2]] : d);
  }
  for (const e of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    const pe = e[0] * w[0] + e[1] * w[1] + e[2] * w[2];
    lista.push(pe < 0 ? e.map((x) => -x) : e);
  }
  const alinh = (d) => d[0] * w[0] + d[1] * w[1] + d[2] * w[2];
  lista.sort((a, b) => alinh(b) - alinh(a));
  return [w, ...lista];
}

/**
 * Simplifica o laço (Douglas-Peucker em 3D, laço fechado): devolve os índices que
 * ficam, em ordem. tol em mm (0 = só tira pontos repetidos).
 */
export function simplificarLaco(pts, tol) {
  const n = pts.length / 3;
  const d2 = (i, j) => {
    const dx = pts[i * 3] - pts[j * 3], dy = pts[i * 3 + 1] - pts[j * 3 + 1], dz = pts[i * 3 + 2] - pts[j * 3 + 2];
    return dx * dx + dy * dy + dz * dz;
  };
  if (tol <= 0) {
    const r = [];
    for (let i = 0; i < n; i++) if (!r.length || d2(r[r.length - 1], i) > 0) r.push(i);
    while (r.length > 1 && d2(r[0], r[r.length - 1]) === 0) r.pop();
    return r;
  }
  // âncoras: o ponto 0 e o mais longe dele
  let longe = 0;
  for (let i = 1; i < n; i++) if (d2(0, i) > d2(0, longe)) longe = i;
  if (longe === 0) return [0];
  const fica = new Uint8Array(n);
  fica[0] = 1; fica[longe] = 1;
  const distSeg = (i, a, b) => {
    const ax = pts[a * 3], ay = pts[a * 3 + 1], az = pts[a * 3 + 2];
    const ux = pts[b * 3] - ax, uy = pts[b * 3 + 1] - ay, uz = pts[b * 3 + 2] - az;
    const px = pts[i * 3] - ax, py = pts[i * 3 + 1] - ay, pz = pts[i * 3 + 2] - az;
    const uu = ux * ux + uy * uy + uz * uz;
    const t = uu > 0 ? Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / uu)) : 0;
    return Math.hypot(px - ux * t, py - uy * t, pz - uz * t);
  };
  const pilha = [[0, longe], [longe, n]];
  while (pilha.length) {
    const [a, b] = pilha.pop(); // índices "desenrolados" (b pode ser n = volta ao 0)
    let melhor = -1, dist = tol;
    for (let i = a + 1; i < b; i++) {
      const d = distSeg(i % n, a % n, b % n);
      if (d > dist) { dist = d; melhor = i; }
    }
    if (melhor >= 0) { fica[melhor % n] = 1; pilha.push([a, melhor], [melhor, b]); }
  }
  const r = [];
  for (let i = 0; i < n; i++) if (fica[i]) r.push(i);
  return r;
}

/**
 * Membrana plana. pts: Float64Array (3 por vértice do laço). earcut: a função do earcut.
 * normal: a direção do plano (padrão: a normal média do laço). tol: simplificação do
 * laço em mm antes de projetar (zigue-zagues miúdos da linha da cor); os pontos
 * tirados voltam depois, em leque, então a membrana passa por TODOS os vértices.
 * Devolve { tris: Uint32Array (índices do laço), novos: Float64Array vazio } ou null
 * (o laço não cabe num plano sem se cruzar).
 */
export function membranaPlana(pts, earcut, normal = null, tol = 0) {
  return membranaPlanaComFuros([pts], earcut, normal, tol);
}

/**
 * Membrana plana de vários laços: o primeiro (o maior) é a borda de fora e os outros
 * são furos dentro dele (ex.: a perna cortada na altura do encaixe do pino, que é
 * oco). Os índices da saída contam os laços em sequência (o 2º começa depois do 1º…).
 * Os furos precisam andar no sentido contrário ao de fora (como numa seção de verdade).
 */
export function membranaPlanaComFuros(lacos, earcut, normal = null, tol = 0) {
  const nrm = normal || vetorDeArea(lacos[0]);
  if (!(Math.hypot(nrm[0], nrm[1], nrm[2]) > 1e-12)) return null;
  const base = baseDoPlano(nrm);
  const inicio = [];
  let total = 0;
  for (const pts of lacos) { inicio.push(total); total += pts.length / 3; }
  const aneis = []; // { manter (índices globais), xy }
  for (let k = 0; k < lacos.length; k++) {
    const pts = lacos[k];
    if (pts.length / 3 < 3) return null;
    const manter = simplificarLaco(pts, tol);
    if (manter.length < 3) return null;
    const sub = new Float64Array(manter.length * 3);
    manter.forEach((i, q) => sub.set(pts.subarray(i * 3, i * 3 + 3), q * 3));
    const xy = projetar(sub, base);
    if (!poligonoSimples(xy)) return null;
    const area = areaAssinada2d(xy);
    if (!(Math.abs(area) > 0)) return null;
    aneis.push({ manter: manter.map((i) => inicio[k] + i), xy, area });
  }
  const fora = aneis[0];
  const sinal = fora.area > 0 ? 1 : -1;
  if (aneis.length > 1) {
    for (let k = 1; k < aneis.length; k++) {
      const a = aneis[k];
      // furo: sentido contrário, dentro do de fora, fora dos outros furos
      if ((a.area > 0 ? 1 : -1) === sinal || Math.abs(a.area) >= Math.abs(fora.area)) return null;
      if (!dentro(fora.xy, a.xy[0], a.xy[1])) return null;
      for (let j = 1; j < aneis.length; j++) if (j !== k && dentro(aneis[j].xy, a.xy[0], a.xy[1])) return null;
    }
    // nenhum lado de um anel cruza o de outro
    if (!semCruzarEntreAneis(aneis)) return null;
  }
  // earcut: de fora + furos
  const dados = [], furos = [], mapa = [];
  aneis.forEach((a, k) => {
    if (k > 0) furos.push(dados.length / 2);
    for (let i = 0; i < a.xy.length; i++) dados.push(a.xy[i]);
    for (const g of a.manter) mapa.push(g);
  });
  const lista = earcut(dados, furos.length ? furos : undefined);
  if (!lista.length) return null;
  // O earcut devolve todos os triângulos no mesmo sentido: vira todos juntos para o
  // lado da borda (i -> i+1). Virar um por um erraria nos triângulos quase sem área
  // (pontos quase alinhados), cujo sinal da área é só arredondamento.
  let soma = 0, somaAssinada = 0;
  for (let k = 0; k < lista.length; k += 3) {
    const a = lista[k], b = lista[k + 1], c = lista[k + 2];
    const s2 = ((dados[b * 2] - dados[a * 2]) * (dados[c * 2 + 1] - dados[a * 2 + 1]) - (dados[c * 2] - dados[a * 2]) * (dados[b * 2 + 1] - dados[a * 2 + 1])) / 2;
    soma += Math.abs(s2);
    somaAssinada += s2;
  }
  const virar = (somaAssinada > 0 ? 1 : -1) !== sinal;
  const tris = new Uint32Array(lista.length);
  for (let k = 0; k < lista.length; k += 3) {
    const a = lista[k];
    let b = lista[k + 1], c = lista[k + 2];
    if (virar) { const x = b; b = c; c = x; }
    tris[k] = mapa[a]; tris[k + 1] = mapa[b]; tris[k + 2] = mapa[c];
  }
  // a triangulação cobre o polígono inteiro (menos os furos)?
  let esperado = Math.abs(fora.area);
  for (let k = 1; k < aneis.length; k++) esperado -= Math.abs(aneis[k].area);
  if (Math.abs(soma - esperado) > esperado * 1e-6 + 1e-9) return null;
  // pontos que a simplificação (ou o earcut, por estarem alinhados) pulou voltam em leque
  const suc = new Int32Array(total);
  for (let k = 0; k < lacos.length; k++) {
    const n = lacos[k].length / 3;
    for (let i = 0; i < n; i++) suc[inicio[k] + i] = inicio[k] + ((i + 1) % n);
  }
  return { tris: recolocarNoLaco(tris, suc), novos: new Float64Array(0), jeito: 'plana' };
}

/** O ponto (x, y) está dentro do polígono? */
function dentro(xy, x, y) {
  let r = false;
  const n = xy.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = xy[i * 2], yi = xy[i * 2 + 1], xj = xy[j * 2], yj = xy[j * 2 + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}

/** Lados de anéis diferentes não se cruzam (força bruta com caixas; poucos furos). */
function semCruzarEntreAneis(aneis) {
  const caixa = (a) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < a.xy.length; i += 2) { x0 = Math.min(x0, a.xy[i]); x1 = Math.max(x1, a.xy[i]); y0 = Math.min(y0, a.xy[i + 1]); y1 = Math.max(y1, a.xy[i + 1]); }
    return [x0, y0, x1, y1];
  };
  const cx = aneis.map(caixa);
  for (let p = 0; p < aneis.length; p++) {
    for (let q = p + 1; q < aneis.length; q++) {
      const [a0, b0, a1, b1] = cx[q];
      const A = aneis[p].xy, B = aneis[q].xy;
      const na = A.length / 2, nb = B.length / 2;
      for (let i = 0; i < na; i++) {
        const i2 = (i + 1) % na;
        const sx0 = Math.min(A[i * 2], A[i2 * 2]), sx1 = Math.max(A[i * 2], A[i2 * 2]);
        const sy0 = Math.min(A[i * 2 + 1], A[i2 * 2 + 1]), sy1 = Math.max(A[i * 2 + 1], A[i2 * 2 + 1]);
        if (sx1 < a0 || sx0 > a1 || sy1 < b0 || sy0 > b1) continue;
        for (let j = 0; j < nb; j++) {
          const j2 = (j + 1) % nb;
          if (cruzamSegmentos(A[i * 2], A[i * 2 + 1], A[i2 * 2], A[i2 * 2 + 1], B[j * 2], B[j * 2 + 1], B[j2 * 2], B[j2 * 2 + 1])) return false;
        }
      }
    }
  }
  return true;
}

/**
 * A triangulação usa só parte dos vértices dos laços; cada lado da borda (u -> w,
 * vértices usados seguidos no laço) que pulou vértices vira um leque a partir do
 * vértice oposto do triângulo dele. suc[i] = o vértice seguinte no laço de i.
 */
function recolocarNoLaco(tris, suc) {
  const usado = new Uint8Array(suc.length);
  for (let k = 0; k < tris.length; k++) usado[tris[k]] = 1;
  // próximo vértice usado depois de i (no mesmo laço)
  const proxUsado = (i) => { let j = suc[i]; let guarda = 0; while (!usado[j] && guarda++ < suc.length) j = suc[j]; return j; };
  let faltam = false;
  for (let i = 0; i < suc.length; i++) if (!usado[i]) { faltam = true; break; }
  if (!faltam) return tris;
  const pula = (a, b) => suc[a] !== b && usado[a] && proxUsado(a) === b;
  let atual = Array.from(tris);
  for (let volta = 0; volta < 8; volta++) {
    const saida = [];
    let mudou = false;
    for (let k = 0; k < atual.length; k += 3) {
      const t = [atual[k], atual[k + 1], atual[k + 2]];
      let e = -1;
      for (let q = 0; q < 3; q++) if (pula(t[q], t[(q + 1) % 3])) { e = q; break; }
      if (e < 0) { saida.push(t[0], t[1], t[2]); continue; }
      const a = t[e], b = t[(e + 1) % 3], o = t[(e + 2) % 3];
      const cadeia = [a];
      for (let i = suc[a]; i !== b; i = suc[i]) cadeia.push(i);
      cadeia.push(b);
      for (let q = 0; q + 1 < cadeia.length; q++) saida.push(cadeia[q], cadeia[q + 1], o);
      mudou = true;
    }
    atual = saida;
    if (!mudou) break;
  }
  return Uint32Array.from(atual);
}

/**
 * Membrana em disco harmônico: anéis concêntricos (no "mapa" do disco) ligados ao
 * laço e alisados até o equilíbrio (cada ponto no meio dos vizinhos).
 * Devolve { tris (índice < n = vértice do laço; >= n = novos[i - n]), novos }.
 */
export function membranaHarmonica(pts, { maxAneis = 24, iteracoes = 400 } = {}) {
  const n = pts.length / 3;
  if (n < 3) return null;
  // comprimento acumulado (ângulo de cada ponto no disco)
  const acum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    acum[i + 1] = acum[i] + Math.hypot(pts[j * 3] - pts[i * 3], pts[j * 3 + 1] - pts[i * 3 + 1], pts[j * 3 + 2] - pts[i * 3 + 2]);
  }
  const perimetro = acum[n];
  if (!(perimetro > 0)) return null;
  const ang = new Float64Array(n);
  for (let i = 0; i < n; i++) ang[i] = (acum[i] / perimetro) * 2 * Math.PI;
  // centro: média pelos lados
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const l = acum[i + 1] - acum[i];
    cx += (pts[i * 3] + pts[j * 3]) / 2 * l;
    cy += (pts[i * 3 + 1] + pts[j * 3 + 1]) / 2 * l;
    cz += (pts[i * 3 + 2] + pts[j * 3 + 2]) / 2 * l;
  }
  cx /= perimetro; cy /= perimetro; cz /= perimetro;
  const K = Math.max(2, Math.min(maxAneis, Math.round(n / 12)));
  // ponto da borda num ângulo qualquer (interpolado)
  const naBorda = (a) => {
    const s = (a / (2 * Math.PI)) * perimetro;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acum[m] <= s) lo = m; else hi = m; }
    const i = lo, j = (lo + 1) % n;
    const l = acum[lo + 1] - acum[lo];
    const f = l > 0 ? (s - acum[lo]) / l : 0;
    return [pts[i * 3] + (pts[j * 3] - pts[i * 3]) * f, pts[i * 3 + 1] + (pts[j * 3 + 1] - pts[i * 3 + 1]) * f, pts[i * 3 + 2] + (pts[j * 3 + 2] - pts[i * 3 + 2]) * f];
  };
  const novos = [];
  const aneis = []; // { ids, ang }
  aneis.push({ ids: Array.from({ length: n }, (_, i) => i), ang: Array.from(ang) });
  for (let k = 1; k <= K; k++) {
    const r = 1 - k / (K + 1);
    const m = Math.max(3, Math.round(2 * Math.PI * r * (K + 1)));
    const fase = (k % 2) * Math.PI / m; // anéis desencontrados: triângulos melhores
    const ids = [], angs = [];
    for (let q = 0; q < m; q++) {
      const a = fase + (2 * Math.PI * q) / m;
      const b = naBorda(a);
      ids.push(n + novos.length / 3);
      angs.push(a);
      novos.push(cx + (b[0] - cx) * r, cy + (b[1] - cy) * r, cz + (b[2] - cz) * r);
    }
    aneis.push({ ids, ang: angs });
  }
  const centro = n + novos.length / 3;
  novos.push(cx, cy, cz);
  const tris = [];
  for (let k = 0; k < aneis.length - 1; k++) costurar(aneis[k], aneis[k + 1], tris);
  const ultimo = aneis[aneis.length - 1];
  for (let q = 0; q < ultimo.ids.length; q++) tris.push(ultimo.ids[q], ultimo.ids[(q + 1) % ultimo.ids.length], centro);

  // alisar (Gauss-Seidel, pesos iguais): só os pontos de dentro andam
  const nNovos = novos.length / 3;
  const P = new Float64Array(novos);
  const viz = Array.from({ length: nNovos }, () => new Set());
  for (let k = 0; k < tris.length; k += 3) {
    for (let e = 0; e < 3; e++) {
      const a = tris[k + e], b = tris[k + (e + 1) % 3];
      if (a >= n) viz[a - n].add(b);
      if (b >= n) viz[b - n].add(a);
    }
  }
  const listas = viz.map((s) => Int32Array.from(s));
  const pos = (i, e) => (i < n ? pts[i * 3 + e] : P[(i - n) * 3 + e]);
  const tol = (perimetro / n) * 1e-4;
  for (let it = 0; it < iteracoes; it++) {
    let maior = 0;
    for (let v = 0; v < nNovos; v++) {
      const l = listas[v];
      let x = 0, y = 0, z = 0;
      for (let q = 0; q < l.length; q++) { x += pos(l[q], 0); y += pos(l[q], 1); z += pos(l[q], 2); }
      x /= l.length; y /= l.length; z /= l.length;
      const d = Math.abs(x - P[v * 3]) + Math.abs(y - P[v * 3 + 1]) + Math.abs(z - P[v * 3 + 2]);
      if (d > maior) maior = d;
      P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
    }
    if (maior < tol) break;
  }
  return { tris: Uint32Array.from(tris), novos: P, jeito: 'harmonica' };
}

/** Liga dois anéis (de fora e de dentro) por ângulo, com triângulos no sentido do laço. */
function costurar(fora, dentro, tris) {
  const m = fora.ids.length, nd = dentro.ids.length;
  const DOIS_PI = 2 * Math.PI;
  const resto = (x) => ((x % DOIS_PI) + DOIS_PI) % DOIS_PI;
  const a0 = fora.ang[0];
  // começa no ponto de dentro com ângulo logo antes (ou igual) ao primeiro de fora
  let j0 = 0, melhor = Infinity;
  for (let q = 0; q < nd; q++) {
    const d = resto(a0 - dentro.ang[q]);
    if (d < melhor) { melhor = d; j0 = q; }
  }
  // ângulos "desenrolados", medidos a partir do primeiro de fora
  const F = new Float64Array(m + 1), D = new Float64Array(nd + 1);
  for (let i = 0; i < m; i++) F[i] = resto(fora.ang[i] - a0);
  F[m] = DOIS_PI;
  for (let j = 0; j < nd; j++) D[j] = resto(dentro.ang[(j0 + j) % nd] - dentro.ang[j0]) - melhor;
  D[nd] = DOIS_PI - melhor;
  let i = 0, j = 0;
  while (i < m || j < nd) {
    const A = fora.ids[i % m], B = dentro.ids[(j0 + j) % nd];
    if (j >= nd || (i < m && F[i + 1] <= D[j + 1])) {
      tris.push(A, fora.ids[(i + 1) % m], B);
      i++;
    } else {
      tris.push(A, dentro.ids[(j0 + j + 1) % nd], B);
      j++;
    }
  }
}

// ---------------------------------------------------------------------------
// cruzamentos

/**
 * O segmento p -> q atravessa o triângulo (a, b, c)? Pontas e bordas não contam
 * (encostar não é atravessar). Coordenadas em arrays [x, y, z].
 */
function segmentoCruza(p, q, a, b, c) {
  const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
  const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
  const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
  const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
  const det = e1x * hx + e1y * hy + e1z * hz;
  const escala = Math.hypot(e1x, e1y, e1z) * Math.hypot(e2x, e2y, e2z) * Math.hypot(dx, dy, dz);
  if (!(Math.abs(det) > escala * 1e-12)) return false; // paralelos (ou triângulo sem área)
  const inv = 1 / det;
  const sx = p[0] - a[0], sy = p[1] - a[1], sz = p[2] - a[2];
  const u = (sx * hx + sy * hy + sz * hz) * inv;
  const E = 1e-7;
  if (u <= E || u >= 1 - E) return false;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v <= E || u + v >= 1 - E) return false;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t > E && t < 1 - E;
}

/** Os triângulos A e B (3 pontos cada) se atravessam? */
export function triangulosCruzam(A, B) {
  for (let e = 0; e < 3; e++) {
    if (segmentoCruza(A[e], A[(e + 1) % 3], B[0], B[1], B[2])) return true;
    if (segmentoCruza(B[e], B[(e + 1) % 3], A[0], A[1], A[2])) return true;
  }
  return false;
}

/**
 * Grade de espalhamento com triângulos (ids de vértices, 3 por triângulo), para
 * perguntar rápido "este triângulo atravessa algum da grade?".
 * pos(v, e) = coordenada e (0, 1, 2) do vértice v.
 */
export class GradeDeTriangulos {
  /** opcoes.celula: tamanho da célula (mm; padrão pelo tamanho dos triângulos); opcoes.maxCelulas. */
  constructor(tris, pos, { celula = 0, maxCelulas = 8e6 } = {}) {
    this.tris = tris;
    const n = tris.length / 3;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, lado = 0;
    const caixas = new Float64Array(n * 6);
    for (let t = 0; t < n; t++) {
      let a0 = Infinity, b0 = Infinity, c0 = Infinity, a1 = -Infinity, b1 = -Infinity, c1 = -Infinity;
      for (let e = 0; e < 3; e++) {
        const v = tris[t * 3 + e];
        const x = pos(v, 0), y = pos(v, 1), z = pos(v, 2);
        if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y; if (z < c0) c0 = z; if (z > c1) c1 = z;
      }
      caixas.set([a0, b0, c0, a1, b1, c1], t * 6);
      lado += Math.max(a1 - a0, b1 - b0, c1 - c0);
      if (a0 < x0) x0 = a0; if (a1 > x1) x1 = a1; if (b0 < y0) y0 = b0; if (b1 > y1) y1 = b1; if (c0 < z0) z0 = c0; if (c1 > z1) z1 = c1;
    }
    this.caixas = caixas;
    this.min = [x0, y0, z0];
    this.max = [x1, y1, z1];
    const diag = Math.hypot(x1 - x0, y1 - y0, z1 - z0) || 1;
    this.celula = celula > 0 ? Math.max(celula, diag / 2000, 1e-6) : Math.max(n ? (lado / n) * 1.5 : 1, diag / 200, 1e-6);
    this.folga = this.celula * 1e-3;
    this.nx = Math.max(1, Math.floor((x1 - x0) / this.celula) + 2);
    this.ny = Math.max(1, Math.floor((y1 - y0) / this.celula) + 2);
    this.nz = Math.max(1, Math.floor((z1 - z0) / this.celula) + 2);
    // células em CSR (contagem, depois lista)
    const nc = this.nx * this.ny * this.nz;
    if (nc > maxCelulas) this.celula *= Math.cbrt(nc / maxCelulas) * 1.01;
    this.nx = Math.max(1, Math.floor((x1 - x0) / this.celula) + 2);
    this.ny = Math.max(1, Math.floor((y1 - y0) / this.celula) + 2);
    this.nz = Math.max(1, Math.floor((z1 - z0) / this.celula) + 2);
    const total = this.nx * this.ny * this.nz;
    const conta = new Uint32Array(total + 1);
    const cada = (t, f) => {
      const [i0, i1, j0, j1, k0, k1] = this._faixa(caixas[t * 6], caixas[t * 6 + 1], caixas[t * 6 + 2], caixas[t * 6 + 3], caixas[t * 6 + 4], caixas[t * 6 + 5]);
      for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(i + this.nx * (j + this.ny * k));
    };
    for (let t = 0; t < n; t++) cada(t, (c) => { conta[c + 1]++; });
    for (let c = 0; c < total; c++) conta[c + 1] += conta[c];
    const lista = new Uint32Array(conta[total]);
    const pos2 = conta.slice(0, total);
    for (let t = 0; t < n; t++) cada(t, (c) => { lista[pos2[c]++] = t; });
    this.inicio = conta;
    this.lista = lista;
    this.marca = new Int32Array(n).fill(-1);
    this.pergunta = 0;
  }

  _faixa(a0, b0, c0, a1, b1, c1) {
    const f = this.folga, s = this.celula, [x0, y0, z0] = this.min;
    const lim = (v, n) => Math.max(0, Math.min(n - 1, v));
    return [
      lim(Math.floor((a0 - f - x0) / s), this.nx), lim(Math.floor((a1 + f - x0) / s), this.nx),
      lim(Math.floor((b0 - f - y0) / s), this.ny), lim(Math.floor((b1 + f - y0) / s), this.ny),
      lim(Math.floor((c0 - f - z0) / s), this.nz), lim(Math.floor((c1 + f - z0) / s), this.nz),
    ];
  }

  /** O triângulo (a, b, c) atravessa algum da grade? Os que dividem um vértice com ele não contam. */
  cruza(pos, a, b, c) {
    const A = [[pos(a, 0), pos(a, 1), pos(a, 2)], [pos(b, 0), pos(b, 1), pos(b, 2)], [pos(c, 0), pos(c, 1), pos(c, 2)]];
    const a0 = Math.min(A[0][0], A[1][0], A[2][0]), a1 = Math.max(A[0][0], A[1][0], A[2][0]);
    const b0 = Math.min(A[0][1], A[1][1], A[2][1]), b1 = Math.max(A[0][1], A[1][1], A[2][1]);
    const c0 = Math.min(A[0][2], A[1][2], A[2][2]), c1 = Math.max(A[0][2], A[1][2], A[2][2]);
    const f = this.folga;
    if (a1 < this.min[0] - f || a0 > this.max[0] + f || b1 < this.min[1] - f || b0 > this.max[1] + f || c1 < this.min[2] - f || c0 > this.max[2] + f) return false;
    const q = ++this.pergunta;
    const [i0, i1, j0, j1, k0, k1] = this._faixa(a0, b0, c0, a1, b1, c1);
    const T = this.tris, cx = this.caixas;
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cel = i + this.nx * (j + this.ny * k);
      for (let p = this.inicio[cel]; p < this.inicio[cel + 1]; p++) {
        const t = this.lista[p];
        if (this.marca[t] === q) continue;
        this.marca[t] = q;
        if (cx[t * 6 + 3] < a0 - f || cx[t * 6] > a1 + f || cx[t * 6 + 4] < b0 - f || cx[t * 6 + 1] > b1 + f || cx[t * 6 + 5] < c0 - f || cx[t * 6 + 2] > c1 + f) continue;
        const u = T[t * 3], v = T[t * 3 + 1], w = T[t * 3 + 2];
        if (u === a || u === b || u === c || v === a || v === b || v === c || w === a || w === b || w === c) continue;
        const B = [[pos(u, 0), pos(u, 1), pos(u, 2)], [pos(v, 0), pos(v, 1), pos(v, 2)], [pos(w, 0), pos(w, 1), pos(w, 2)]];
        if (triangulosCruzam(A, B)) return true;
      }
    }
    return false;
  }

  /** Chama f(t) para cada triângulo cuja caixa chega a menos de r do ponto (x, y, z). */
  perto(x, y, z, r, f) {
    const marca = ++this.pergunta;
    const [i0, i1, j0, j1, k0, k1] = this._faixa(x - r, y - r, z - r, x + r, y + r, z + r);
    const cx = this.caixas;
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cel = i + this.nx * (j + this.ny * k);
      for (let s = this.inicio[cel]; s < this.inicio[cel + 1]; s++) {
        const t = this.lista[s];
        if (this.marca[t] === marca) continue;
        this.marca[t] = marca;
        if (cx[t * 6 + 3] < x - r || cx[t * 6] > x + r || cx[t * 6 + 4] < y - r || cx[t * 6 + 1] > y + r || cx[t * 6 + 5] < z - r || cx[t * 6 + 2] > z + r) continue;
        f(t);
      }
    }
  }

  /**
   * Primeiro triângulo que o segmento p -> q atravessa (sem contar os que têm o
   * vértice "ignorar"). Devolve a fração do caminho (0…1) ou Infinity.
   * Com todos(fração, lado, triângulo), avisa cada triângulo atravessado (em qualquer ordem).
   * Serve para medir a espessura da peça embaixo de um ponto da superfície.
   */
  segmento(pos, p, q, ignorar = -1, todos = null) {
    const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
    const a0 = Math.min(p[0], q[0]), a1 = Math.max(p[0], q[0]);
    const b0 = Math.min(p[1], q[1]), b1 = Math.max(p[1], q[1]);
    const c0 = Math.min(p[2], q[2]), c1 = Math.max(p[2], q[2]);
    const f = this.folga;
    if (a1 < this.min[0] - f || a0 > this.max[0] + f || b1 < this.min[1] - f || b0 > this.max[1] + f || c1 < this.min[2] - f || c0 > this.max[2] + f) return Infinity;
    const marca = ++this.pergunta;
    const T = this.tris, cx = this.caixas;
    let melhor = Infinity;
    // anda só pelas células que o segmento cruza (3D-DDA); a caixa inteira do segmento
    // seria cara num raio comprido ou inclinado
    const s0 = this.celula, [x0, y0, z0] = this.min;
    const lim = (v, n) => Math.max(0, Math.min(n - 1, v));
    let i = lim(Math.floor((p[0] - x0) / s0), this.nx), j = lim(Math.floor((p[1] - y0) / s0), this.ny), k = lim(Math.floor((p[2] - z0) / s0), this.nz);
    const fi = lim(Math.floor((q[0] - x0) / s0), this.nx), fj = lim(Math.floor((q[1] - y0) / s0), this.ny), fk = lim(Math.floor((q[2] - z0) / s0), this.nz);
    const passoX = dx > 0 ? 1 : -1, passoY = dy > 0 ? 1 : -1, passoZ = dz > 0 ? 1 : -1;
    const proxima = (ponto, origem, d, c, passo) => (d === 0 ? Infinity : ((origem + (c + (passo > 0 ? 1 : 0)) * s0) - ponto) / d);
    let tX = proxima(p[0], x0, dx, i, passoX), tY = proxima(p[1], y0, dy, j, passoY), tZ = proxima(p[2], z0, dz, k, passoZ);
    const dtX = dx === 0 ? Infinity : s0 / Math.abs(dx), dtY = dy === 0 ? Infinity : s0 / Math.abs(dy), dtZ = dz === 0 ? Infinity : s0 / Math.abs(dz);
    for (let guarda = this.nx + this.ny + this.nz + 3; guarda > 0; guarda--) {
      const cel = i + this.nx * (j + this.ny * k);
      for (let s = this.inicio[cel]; s < this.inicio[cel + 1]; s++) {
        const t = this.lista[s];
        if (this.marca[t] === marca) continue;
        this.marca[t] = marca;
        if (cx[t * 6 + 3] < a0 - f || cx[t * 6] > a1 + f || cx[t * 6 + 4] < b0 - f || cx[t * 6 + 1] > b1 + f || cx[t * 6 + 5] < c0 - f || cx[t * 6 + 2] > c1 + f) continue;
        const u = T[t * 3], v = T[t * 3 + 1], w = T[t * 3 + 2];
        if (u === ignorar || v === ignorar || w === ignorar) continue;
        // Möller–Trumbore
        const ux = pos(u, 0), uy = pos(u, 1), uz = pos(u, 2);
        const e1x = pos(v, 0) - ux, e1y = pos(v, 1) - uy, e1z = pos(v, 2) - uz;
        const e2x = pos(w, 0) - ux, e2y = pos(w, 1) - uy, e2z = pos(w, 2) - uz;
        const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
        const det = e1x * hx + e1y * hy + e1z * hz;
        if (det > -1e-14 && det < 1e-14) continue;
        const inv = 1 / det;
        const sx = p[0] - ux, sy = p[1] - uy, sz = p[2] - uz;
        const bu = (sx * hx + sy * hy + sz * hz) * inv;
        if (bu < 0 || bu > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const bv = (dx * qx + dy * qy + dz * qz) * inv;
        if (bv < 0 || bu + bv > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (!(d > 1e-9 && d <= 1)) continue;
        // todos(fração, lado): lado > 0 = o segmento vai no sentido da normal do triângulo (sai por ele)
        if (todos) todos(d, -det, t);
        if (d < melhor) { melhor = d; this.saindo = det < 0; } // saindo: o mais perto foi atravessado de dentro para fora
      }
      if (i === fi && j === fj && k === fk) break;
      // sem "todos", o primeiro acerto antes da próxima célula já é o mais perto
      const tProx = Math.min(tX, tY, tZ);
      if (!todos && melhor <= tProx) break;
      if (tProx > 1) break;
      if (tX === tProx) { i += passoX; tX += dtX; if (i < 0 || i >= this.nx) break; }
      else if (tY === tProx) { j += passoY; tY += dtY; if (j < 0 || j >= this.ny) break; }
      else { k += passoZ; tZ += dtZ; if (k < 0 || k >= this.nz) break; }
    }
    return melhor;
  }
}

/**
 * Atalho: quantos triângulos de "membrana" atravessam a própria membrana (entreSi)
 * ou os de "outros". P: posições (3 por vértice). Para nos testes.
 */
export function algumCruzamento(P, membrana, outros, { entreSi = false } = {}) {
  const pos = (v, e) => P[v * 3 + e];
  let n = 0;
  if (outros.length) {
    const g = new GradeDeTriangulos(outros, pos);
    for (let i = 0; i < membrana.length; i += 3) if (g.cruza(pos, membrana[i], membrana[i + 1], membrana[i + 2])) n++;
  }
  if (entreSi) {
    const g = new GradeDeTriangulos(membrana, pos);
    for (let i = 0; i < membrana.length; i += 3) if (g.cruza(pos, membrana[i], membrana[i + 1], membrana[i + 2])) n++;
  }
  return n;
}
