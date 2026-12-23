// Cor da textura (imagem) na malha, para modelos GLB/OBJ/PLY com textura.
//
// Modelos feitos por IA costumam ter poucos triângulos e o desenho todo na imagem
// (um olho inteiro dentro de um triângulo só). Para a cor não sumir, a superfície é
// dividida onde a imagem muda (o lado do triângulo é partido no meio, e o vizinho
// também, para a malha continuar fechada), até a imagem ficar bem representada ou
// acabar o orçamento de triângulos do aparelho. Depois a cor de cada canto é lida
// na imagem (malha.corSuave, ver cor-suave.js).

import { ArrayCrescente } from './malha.js';
import { LINEAR, paraSrgb } from './cor-suave.js';

const LADO_MIN_TEXEL = 1.5; // não divide um lado menor que 1,5 pixel da imagem
const DIFERENCA_COR = 10; // diferença (0–255, no pior canal) que pede divisão
const PASSOS_MAX = 14;

// ---------------------------------------------------------------------------
// leitura da imagem

/**
 * textura = { largura, altura, dados (RGBA, bytes), repetirS, repetirT }
 * repetir: 'repetir' (padrão), 'espelhar' ou 'esticar' (clamp).
 * Devolve a cor (sRGB, 0–255, com casas) em out[0..2], com filtro bilinear.
 */
export function amostrar(tx, u, v, out) {
  const w = tx.largura, h = tx.altura, d = tx.dados;
  const x = ajustar(u, tx.repetirS) * w - 0.5;
  const y = ajustar(v, tx.repetirT) * h - 0.5;
  let x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  let x1 = x0 + 1, y1 = y0 + 1;
  x0 = pixel(x0, w, tx.repetirS); x1 = pixel(x1, w, tx.repetirS);
  y0 = pixel(y0, h, tx.repetirT); y1 = pixel(y1, h, tx.repetirT);
  const i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4, i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
  const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, e = fx * fy;
  out[0] = d[i00] * a + d[i10] * b + d[i01] * c + d[i11] * e;
  out[1] = d[i00 + 1] * a + d[i10 + 1] * b + d[i01 + 1] * c + d[i11 + 1] * e;
  out[2] = d[i00 + 2] * a + d[i10 + 2] * b + d[i01 + 2] * c + d[i11 + 2] * e;
  return out;
}

function ajustar(u, modo) {
  if (modo === 'esticar') return u < 0 ? 0 : u > 1 ? 1 : u;
  if (modo === 'espelhar') {
    const t = u - 2 * Math.floor(u / 2);
    return t > 1 ? 2 - t : t;
  }
  return u - Math.floor(u);
}

function pixel(i, n, modo) {
  if (i >= 0 && i < n) return i;
  if (modo === 'esticar') return i < 0 ? 0 : n - 1;
  if (modo === 'espelhar') return i < 0 ? 0 : n - 1;
  return ((i % n) + n) % n;
}

// ---------------------------------------------------------------------------
// divisão onde a imagem muda

/**
 * Divide os triângulos texturizados onde a imagem muda e lê a cor de cada canto.
 * entrada = {
 *   posicoes (Float32Array), indices (Uint32Array), objetos (faixas de triângulos),
 *   cores    Uint8Array 9/tri: cor-base de cada canto (sRGB; multiplica a textura)
 *   tex      Uint16Array 1/tri: 0 = sem textura; k = texturas[k - 1]
 *   uv       Float32Array 6/tri: u, v de cada canto
 *   texturas [{ largura, altura, dados, repetirS, repetirT }]
 * }
 * opcoes = { orcamento (triângulos no fim), aoProgresso(f) }
 * Devolve { posicoes, indices, objetos, corSuave, divididos, noLimite }.
 */
export function aplicarTextura(entrada, { orcamento = 2_000_000, aoProgresso = null } = {}) {
  let { posicoes, indices, cores, tex, uv } = entrada;
  const { texturas } = entrada;
  let objetos = entrada.objetos;
  const nTriInicial = indices.length / 3;
  let noLimite = false;

  // lado mínimo no espaço do modelo: 1/2000 do tamanho da peça
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < posicoes.length; i += 3) {
    for (let e = 0; e < 3; e++) { const x = posicoes[i + e]; if (x < min[e]) min[e] = x; if (x > max[e]) max[e] = x; }
  }
  const diag = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;
  const ladoMin2 = (diag / 2000) ** 2;

  const pos = new ArrayCrescente(Float32Array, posicoes.length + 3 * 4096);
  pos.dados.set(posicoes);
  pos.tamanho = posicoes.length;
  posicoes = null;

  // triângulos a conferir (os de agora todos; depois só os que nasceram da divisão)
  let conferir = new Uint8Array(nTriInicial).fill(1);
  const amostraA = [0, 0, 0], amostraB = [0, 0, 0], amostraM = [0, 0, 0];

  for (let passo = 0; passo < PASSOS_MAX; passo++) {
    if (aoProgresso) aoProgresso(passo / PASSOS_MAX);
    const nT = indices.length / 3;
    const P = pos.dados;
    // 1) lados que pedem divisão: chave do lado -> nota (o lado mais comprido em pixels primeiro)
    const pedidos = new Map();
    const K = 67108864; // 2^26
    const chave = (a, b) => (a < b ? a * K + b : b * K + a);
    for (let t = 0; t < nT; t++) {
      if (!conferir[t] || !tex[t]) continue;
      const tx = texturas[tex[t] - 1];
      if (!tx) continue;
      const w = tx.largura, h = tx.altura;
      const o = t * 6;
      let dentro = false;
      const lados = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const k2 = (k + 1) % 3;
        const u0 = uv[o + k * 2], v0 = uv[o + k * 2 + 1], u1 = uv[o + k2 * 2], v1 = uv[o + k2 * 2 + 1];
        const L = Math.hypot((u1 - u0) * w, (v1 - v0) * h);
        lados[k] = L;
        if (L < LADO_MIN_TEXEL) continue;
        const a = indices[t * 3 + k], b = indices[t * 3 + k2];
        const dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2];
        if (dx * dx + dy * dy + dz * dz < ladoMin2) { lados[k] = 0; continue; }
        // a cor ao longo do lado é a reta entre as pontas?
        amostrar(tx, u0, v0, amostraA);
        amostrar(tx, u1, v1, amostraB);
        const m = Math.min(12, Math.floor(L));
        let muda = false;
        for (let i = 1; i < m && !muda; i++) {
          const s = i / m;
          amostrar(tx, u0 + (u1 - u0) * s, v0 + (v1 - v0) * s, amostraM);
          for (let e = 0; e < 3; e++) {
            if (Math.abs(amostraM[e] - (amostraA[e] + (amostraB[e] - amostraA[e]) * s)) > DIFERENCA_COR) { muda = true; break; }
          }
        }
        if (muda) {
          const c = chave(a, b);
          const nota = pedidos.get(c);
          if (nota === undefined || nota < L) pedidos.set(c, L);
        }
      }
      // miolo: um desenho pequeno no meio do triângulo (sem tocar os lados)
      if (lados[0] + lados[1] + lados[2] > 4 * LADO_MIN_TEXEL) {
        for (const [wa, wb] of [[1 / 3, 1 / 3], [2 / 3, 1 / 6], [1 / 6, 2 / 3], [1 / 6, 1 / 6]]) {
          const wc = 1 - wa - wb;
          const u = uv[o] * wa + uv[o + 2] * wb + uv[o + 4] * wc;
          const v = uv[o + 1] * wa + uv[o + 3] * wb + uv[o + 5] * wc;
          amostrar(tx, u, v, amostraM);
          amostrar(tx, uv[o], uv[o + 1], amostraA);
          const ra = amostraA[0], ga = amostraA[1], ba = amostraA[2];
          amostrar(tx, uv[o + 2], uv[o + 3], amostraA);
          const rb = amostraA[0], gb = amostraA[1], bb = amostraA[2];
          amostrar(tx, uv[o + 4], uv[o + 5], amostraA);
          const er = Math.abs(amostraM[0] - (ra * wa + rb * wb + amostraA[0] * wc));
          const eg = Math.abs(amostraM[1] - (ga * wa + gb * wb + amostraA[1] * wc));
          const eb = Math.abs(amostraM[2] - (ba * wa + bb * wb + amostraA[2] * wc));
          if (er > DIFERENCA_COR || eg > DIFERENCA_COR || eb > DIFERENCA_COR) { dentro = true; break; }
        }
      }
      if (dentro) {
        for (let k = 0; k < 3; k++) {
          if (lados[k] < LADO_MIN_TEXEL) continue;
          const c = chave(indices[t * 3 + k], indices[t * 3 + (k + 1) % 3]);
          const nota = pedidos.get(c);
          if (nota === undefined || nota < lados[k]) pedidos.set(c, lados[k]);
        }
      }
    }
    if (!pedidos.size) break;
    // 2) orçamento: cada lado dividido cria até 2 triângulos
    const sobra = orcamento - nT;
    if (sobra < 4) { noLimite = true; break; }
    let marcados = pedidos;
    if (pedidos.size * 2 > sobra) {
      noLimite = true;
      const lista = [...pedidos].sort((x, y) => y[1] - x[1]).slice(0, Math.floor(sobra / 2));
      if (!lista.length) break;
      marcados = new Map(lista);
    }
    // 3) divide (os vizinhos de um lado marcado também, para não abrir frestas)
    const r = dividir(pos, indices, cores, tex, uv, objetos, marcados, chave);
    indices = r.indices; cores = r.cores; tex = r.tex; uv = r.uv; objetos = r.objetos; conferir = r.novos;
    if (noLimite) break;
  }

  // 4) cor de cada canto: imagem × cor-base
  const nT = indices.length / 3;
  const corSuave = new Uint8Array(nT * 9);
  const q = [0, 0, 0];
  for (let t = 0; t < nT; t++) {
    const tx = tex[t] ? texturas[tex[t] - 1] : null;
    for (let k = 0; k < 3; k++) {
      const o = t * 9 + k * 3;
      if (!tx) {
        corSuave[o] = cores[o]; corSuave[o + 1] = cores[o + 1]; corSuave[o + 2] = cores[o + 2];
        continue;
      }
      amostrar(tx, uv[t * 6 + k * 2], uv[t * 6 + k * 2 + 1], q);
      for (let e = 0; e < 3; e++) {
        const a = q[e], i0 = Math.floor(a), fr = a - i0;
        const lin = i0 >= 255 ? LINEAR[255] : LINEAR[i0] * (1 - fr) + LINEAR[i0 + 1] * fr;
        corSuave[o + e] = cores[o + e] === 255 ? paraSrgb(lin) : paraSrgb(lin * LINEAR[cores[o + e]]);
      }
    }
  }
  if (aoProgresso) aoProgresso(1);
  return { posicoes: pos.final(), indices, objetos, corSuave, divididos: nT - nTriInicial, noLimite };
}

/**
 * Uma rodada de divisão: cada triângulo vira 1 a 4, conforme os lados marcados. Os pedaços
 * de um triângulo saem seguidos, na ordem dele. tex: um número por triângulo, que passa para
 * os pedaços; uv: pode ser null.
 */
export function dividir(pos, indices, cores, tex, uv, objetos, marcados, chave) {
  const nT = indices.length / 3;
  const meios = new Map(); // chave do lado -> vértice do meio
  const meioDe = (a, b) => {
    const c = chave(a, b);
    let m = meios.get(c);
    if (m === undefined) {
      const P = pos.dados;
      m = pos.tamanho / 3;
      pos.push3((P[a * 3] + P[b * 3]) / 2, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2);
      meios.set(c, m);
    }
    return m;
  };
  // quantos filhos cada triângulo terá
  const filhos = new Uint8Array(nT);
  let total = 0;
  for (let t = 0; t < nT; t++) {
    let n = 0;
    for (let k = 0; k < 3; k++) if (marcados.has(chave(indices[t * 3 + k], indices[t * 3 + (k + 1) % 3]))) n++;
    filhos[t] = n + 1;
    total += n + 1;
  }
  const I = new Uint32Array(total * 3);
  const C = new Uint8Array(total * 9);
  const X = new tex.constructor(total);
  const U = uv ? new Float32Array(total * 6) : null;
  const novos = new Uint8Array(total);
  const novoInicio = new Uint32Array(nT + 1);
  // cantos de trabalho: 6 possíveis (3 cantos + 3 meios), com vértice, cor e uv
  const V = new Int32Array(6);
  const CR = new Float32Array(18);
  const UV = new Float32Array(12);
  let o = 0;
  const emitir = (t, i, j, k) => {
    I[o * 3] = V[i]; I[o * 3 + 1] = V[j]; I[o * 3 + 2] = V[k];
    for (let e = 0; e < 3; e++) {
      C[o * 9 + e] = Math.round(CR[i * 3 + e]);
      C[o * 9 + 3 + e] = Math.round(CR[j * 3 + e]);
      C[o * 9 + 6 + e] = Math.round(CR[k * 3 + e]);
    }
    if (U) {
      U[o * 6] = UV[i * 2]; U[o * 6 + 1] = UV[i * 2 + 1];
      U[o * 6 + 2] = UV[j * 2]; U[o * 6 + 3] = UV[j * 2 + 1];
      U[o * 6 + 4] = UV[k * 2]; U[o * 6 + 5] = UV[k * 2 + 1];
    }
    X[o] = tex[t];
    o++;
  };
  const P = () => pos.dados;
  const dist2 = (a, b) => {
    const p = P();
    const dx = p[a * 3] - p[b * 3], dy = p[a * 3 + 1] - p[b * 3 + 1], dz = p[a * 3 + 2] - p[b * 3 + 2];
    return dx * dx + dy * dy + dz * dz;
  };
  for (let t = 0; t < nT; t++) {
    novoInicio[t] = o;
    for (let k = 0; k < 3; k++) {
      V[k] = indices[t * 3 + k];
      for (let e = 0; e < 3; e++) CR[k * 3 + e] = cores[t * 9 + k * 3 + e];
      if (uv) { UV[k * 2] = uv[t * 6 + k * 2]; UV[k * 2 + 1] = uv[t * 6 + k * 2 + 1]; }
    }
    if (filhos[t] === 1) { emitir(t, 0, 1, 2); continue; }
    const marca = [false, false, false];
    for (let k = 0; k < 3; k++) {
      const k2 = (k + 1) % 3;
      if (!marcados.has(chave(V[k], V[k2]))) continue;
      marca[k] = true;
      V[3 + k] = meioDe(V[k], V[k2]);
      for (let e = 0; e < 3; e++) CR[(3 + k) * 3 + e] = (CR[k * 3 + e] + CR[k2 * 3 + e]) / 2;
      UV[(3 + k) * 2] = (UV[k * 2] + UV[k2 * 2]) / 2;
      UV[(3 + k) * 2 + 1] = (UV[k * 2 + 1] + UV[k2 * 2 + 1]) / 2;
    }
    const ini = o;
    const n = marca[0] + marca[1] + marca[2];
    if (n === 3) {
      emitir(t, 0, 3, 5); emitir(t, 3, 1, 4); emitir(t, 5, 4, 2); emitir(t, 3, 4, 5);
    } else if (n === 1) {
      const k = marca[0] ? 0 : marca[1] ? 1 : 2;
      const a = k, b = (k + 1) % 3, c = (k + 2) % 3, m = 3 + k;
      emitir(t, a, m, c); emitir(t, m, b, c);
    } else {
      // dois lados: o que falta é o lado (k, k+1)
      const k = !marca[0] ? 0 : !marca[1] ? 1 : 2;
      const a = k, b = (k + 1) % 3, c = (k + 2) % 3;
      const mbc = 3 + b, mca = 3 + c; // meios dos lados (b,c) e (c,a)
      emitir(t, mca, mbc, c);
      // quadrilátero a, b, mbc, mca: diagonal mais curta
      if (dist2(V[a], V[mbc]) <= dist2(V[b], V[mca])) { emitir(t, a, b, mbc); emitir(t, a, mbc, mca); } else { emitir(t, a, b, mca); emitir(t, b, mbc, mca); }
    }
    for (let i = ini; i < o; i++) novos[i] = 1;
  }
  novoInicio[nT] = o;
  const novosObjetos = objetos.map((ob) => {
    const p0 = novoInicio[ob.primeiroTriangulo], p1 = novoInicio[ob.primeiroTriangulo + ob.numTriangulos];
    return { ...ob, primeiroTriangulo: p0, numTriangulos: p1 - p0 };
  });
  return { indices: I, cores: C, tex: X, uv: U, objetos: novosObjetos, novos };
}

// ---------------------------------------------------------------------------
// imagens

/**
 * Decodificador de imagem do navegador (worker ou página): bytes PNG/JPG/WebP ->
 * { largura, altura, dados (RGBA) }. ladoMax: reduz imagens maiores que isso.
 */
export async function decodificarImagemNavegador(bytes, tipo = '', ladoMax = 4096) {
  const blob = new Blob([bytes], { type: tipo || tipoDaImagem(bytes) });
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  let w = bmp.width, h = bmp.height;
  const escala = Math.min(1, ladoMax / Math.max(w, h));
  w = Math.max(1, Math.round(w * escala)); h = Math.max(1, Math.round(h * escala));
  const tela = new OffscreenCanvas(w, h);
  const ctx = tela.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  const img = ctx.getImageData(0, 0, w, h);
  return { largura: w, altura: h, dados: img.data, reduzida: escala < 1 };
}

/** Tipo da imagem pelos primeiros bytes. */
export function tipoDaImagem(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'image/webp';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  return '';
}
