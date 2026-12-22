// Corte por plano (etapa 1.7): a geometria que a tela e as operações usam.
//
//   plano = { origem: [x, y, z], normal: [x, y, z] } (mm, coordenadas da placa)
//   d(p)  = (p − origem) · normal   > 0: lado "de cima" (+), < 0: lado "de baixo" (−)
//
// Aqui ficam: a seção para a prévia (o contorno do corte, avisos de lascas e
// ilhas), os planos dos comandos ("Z = 40", "3 partes", "caber na A1", "frente
// e trás"), o plano perto da linha da cor e a análise do "pôr de pé" (plano de
// apoio, corte mínimo e estabilidade). Tudo em typed arrays, sem copiar a malha.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { todasAsPartes } from '../../base/projeto.js';
import { baseDoPlano } from './membrana.js';
import { IMPRESSORA } from '../../config.js';

export const EIXOS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export const AREA_ILHA = 4; // mm²: contorno menor que isso é um "pedacinho" solto
export const LASCA = 1.5; // mm: parte mais fina que isso é uma "lasca"
export const MARGEM_MESA = 2; // mm de folga em cada medida da mesa no "caber na A1"

export function normalizar(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  if (!(l > 0)) throw new Error('A direção do plano é inválida.');
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Plano pronto para as contas: { n (unitária), off, origem }. */
export function planoDe(p) {
  const n = normalizar(p.normal);
  const o = p.origem;
  return { n, off: n[0] * o[0] + n[1] * o[1] + n[2] * o[2], origem: [o[0], o[1], o[2]] };
}

/** Eixo ('x', 'y', 'z') de uma normal alinhada, ou null. */
export function eixoDaNormal(n) {
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  for (const [e, v] of Object.entries(EIXOS)) {
    if (Math.abs(Math.abs(n[0] * v[0] + n[1] * v[1] + n[2] * v[2]) / l - 1) < 1e-9) return e;
  }
  return null;
}

const umaCasa = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Nome curto de um plano ("Z = 40 mm" quando alinhado a um eixo). */
export function nomeDoPlano(plano, caixa) {
  const e = eixoDaNormal(plano.normal);
  if (e && caixa) {
    const i = 'xyz'.indexOf(e);
    return `em ${e.toUpperCase()} = ${umaCasa(plano.origem[i] - caixa.min[i])} mm`;
  }
  return 'inclinado';
}

/** Índices dos objetos a olhar (null = todos). */
export function objetosAlvo(malha, objetos) {
  if (!objetos) return malha.objetos.map((_, i) => i);
  return objetos.filter((i) => i >= 0 && i < malha.objetos.length);
}

/** Partes normais (sem modificadores) dos objetos da lista: [{ t0, t1, objeto }]. */
function faixasNormais(malha, objetos) {
  const quero = new Set(objetos);
  return todasAsPartes(malha)
    .filter(({ parte, indiceObjeto }) => quero.has(indiceObjeto) && (!parte.subtipo || parte.subtipo === 'normal_part'))
    .map(({ parte, indiceObjeto }) => ({ t0: parte.primeiroTriangulo, t1: parte.primeiroTriangulo + parte.numTriangulos, objeto: indiceObjeto }));
}

/** Caixa dos objetos (só as partes normais): { min, max, tamanho, centro }. */
export function caixaDeObjetos(malha, objetos) {
  const p = malha.posicoes, idx = malha.indices;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const f of faixasNormais(malha, objetosAlvo(malha, objetos))) {
    for (let k = f.t0 * 3; k < f.t1 * 3; k++) {
      const v = idx[k] * 3;
      for (let e = 0; e < 3; e++) { const x = p[v + e]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
    }
  }
  if (!Number.isFinite(lo[0])) return null;
  return { min: lo, max: hi, tamanho: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], centro: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] };
}

// ---------------------------------------------------------------------------
// seção (prévia ao vivo)

/**
 * Seção do plano nos objetos: o contorno do corte e o que avisar.
 * Devolve {
 *   segmentos: Float32Array (6 por segmento, para a tela),
 *   lacos: [{ area (mm², + = contorno, − = furo), perimetro, fechado }],
 *   area (mm² da seção), contornos, ilhas (contornos menores que AREA_ILHA),
 *   acima, abaixo (quanto da peça fica de cada lado, em mm),
 *   cruzados: [objetos que o plano atravessa], abertos (linhas que não fecham)
 * }
 * perto: [x, y, z] (opcional, "só neste contorno" da etapa 2.3b): fica só o laço
 * mais perto deste ponto (segmentos, área e contornos dele).
 */
export function secao(malha, plano, { objetos = null, maxSegmentos = 400000, perto = null } = {}) {
  const { n, off } = planoDe(plano);
  const p = malha.posicoes, idx = malha.indices;
  const nV = p.length / 3;
  const alvo = objetosAlvo(malha, objetos);
  const faixas = faixasNormais(malha, alvo);
  const d = (v) => p[v * 3] * n[0] + p[v * 3 + 1] * n[1] + p[v * 3 + 2] * n[2] - off;
  // segmentos: do lado em que a borda sai do + para o lado em que entra
  // (assim os contornos ficam no sentido anti-horário vistos de +n)
  const segIni = [], segFim = []; // chaves dos lados da malha
  const pts = new Map(); // chave -> [x, y, z]
  const ponto = (a, b) => {
    const lo = a < b ? a : b, hi = a < b ? b : a;
    const k = lo * nV + hi;
    if (!pts.has(k)) {
      const dl = d(lo), dh = d(hi);
      const t = dl / (dl - dh);
      pts.set(k, [p[lo * 3] + (p[hi * 3] - p[lo * 3]) * t, p[lo * 3 + 1] + (p[hi * 3 + 1] - p[lo * 3 + 1]) * t, p[lo * 3 + 2] + (p[hi * 3 + 2] - p[lo * 3 + 2]) * t]);
    }
    return k;
  };
  const porObjeto = new Map(alvo.map((i) => [i, { acima: -Infinity, abaixo: Infinity }]));
  let acima = -Infinity, abaixo = Infinity;
  for (const f of faixas) {
    const lim = porObjeto.get(f.objeto);
    for (let t = f.t0; t < f.t1; t++) {
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      const da = d(a), db = d(b), dc = d(c);
      const mx = Math.max(da, db, dc), mn = Math.min(da, db, dc);
      if (mx > lim.acima) lim.acima = mx;
      if (mn < lim.abaixo) lim.abaixo = mn;
      if (mx <= 0 || mn > 0) continue;
      const v = [a, b, c], s = [da > 0, db > 0, dc > 0];
      let sai = -1, entra = -1;
      for (let q = 0; q < 3; q++) {
        const r = (q + 1) % 3;
        if (s[q] && !s[r]) sai = ponto(v[q], v[r]);
        else if (!s[q] && s[r]) entra = ponto(v[q], v[r]);
      }
      if (sai >= 0 && entra >= 0 && segIni.length < maxSegmentos) { segIni.push(sai); segFim.push(entra); }
    }
  }
  const cruzados = [];
  for (const [i, lim] of porObjeto) {
    if (lim.acima > 0 && lim.abaixo < 0) cruzados.push(i);
    if (lim.acima > acima) acima = lim.acima;
    if (lim.abaixo < abaixo) abaixo = lim.abaixo;
  }
  const segmentos = new Float32Array(segIni.length * 6);
  for (let i = 0; i < segIni.length; i++) {
    segmentos.set(pts.get(segIni[i]), i * 6);
    segmentos.set(pts.get(segFim[i]), i * 6 + 3);
  }
  // laços: cada segmento termina onde o próximo começa
  const proximo = new Map();
  segIni.forEach((k, i) => proximo.set(k, i));
  const usado = new Uint8Array(segIni.length);
  const { u, v } = baseDoPlano(n);
  const lacos = [];
  let abertos = 0;
  for (let i0 = 0; i0 < segIni.length; i0++) {
    if (usado[i0]) continue;
    let i = i0, area = 0, perimetro = 0, fechado = false;
    const x0 = pts.get(segIni[i0]);
    let guarda = 0;
    const meus = [];
    for (;;) {
      usado[i] = 1;
      meus.push(i);
      const A = pts.get(segIni[i]), B = pts.get(segFim[i]);
      const ax = A[0] * u[0] + A[1] * u[1] + A[2] * u[2] - (x0[0] * u[0] + x0[1] * u[1] + x0[2] * u[2]);
      const ay = A[0] * v[0] + A[1] * v[1] + A[2] * v[2] - (x0[0] * v[0] + x0[1] * v[1] + x0[2] * v[2]);
      const bx = B[0] * u[0] + B[1] * u[1] + B[2] * u[2] - (x0[0] * u[0] + x0[1] * u[1] + x0[2] * u[2]);
      const by = B[0] * v[0] + B[1] * v[1] + B[2] * v[2] - (x0[0] * v[0] + x0[1] * v[1] + x0[2] * v[2]);
      area += (ax * by - bx * ay) / 2;
      perimetro += Math.hypot(bx - ax, by - ay);
      const j = proximo.get(segFim[i]);
      if (j === undefined) break;
      if (j === i0) { fechado = true; break; }
      if (usado[j] || ++guarda > segIni.length) break;
      i = j;
    }
    if (!fechado) abertos++;
    lacos.push({ area, perimetro, fechado, segs: meus });
  }
  let segmentosFinais = segmentos;
  if (perto && lacos.length) {
    // só o laço mais perto do ponto
    let melhor = null, dm = Infinity;
    for (const l of lacos) {
      for (const i of l.segs) {
        const dd = distanciaAoSegmento(perto, segmentos, i);
        if (dd < dm) { dm = dd; melhor = l; }
      }
    }
    lacos.length = 0;
    lacos.push(melhor);
    if (melhor.area < 0) melhor.area = -melhor.area;
    segmentosFinais = new Float32Array(melhor.segs.length * 6);
    melhor.segs.forEach((i, k) => segmentosFinais.set(segmentos.subarray(i * 6, i * 6 + 6), k * 6));
  }
  for (const l of lacos) delete l.segs;
  let area = 0, contornos = 0, ilhas = 0;
  for (const l of lacos) {
    area += l.area;
    if (l.area > 0) { contornos++; if (l.area < AREA_ILHA) ilhas++; }
  }
  return {
    segmentos: segmentosFinais,
    lacos,
    area: Math.max(0, area),
    contornos,
    ilhas,
    acima: Number.isFinite(acima) ? Math.max(0, acima) : 0,
    abaixo: Number.isFinite(abaixo) ? Math.max(0, -abaixo) : 0,
    cruzados,
    abertos,
  };
}

/** Distância do ponto ao segmento i (6 números por segmento). */
function distanciaAoSegmento(q, s, i) {
  const ax = s[i * 6], ay = s[i * 6 + 1], az = s[i * 6 + 2];
  const bx = s[i * 6 + 3] - ax, by = s[i * 6 + 4] - ay, bz = s[i * 6 + 5] - az;
  const l2 = bx * bx + by * by + bz * bz;
  let t = l2 > 0 ? ((q[0] - ax) * bx + (q[1] - ay) * by + (q[2] - az) * bz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(ax + bx * t - q[0], ay + by * t - q[1], az + bz * t - q[2]);
}

/** Avisos da prévia, em português simples. */
export function avisosDaSecao(s) {
  const r = [];
  if (!s.cruzados.length) { r.push('O plano não atravessa a peça.'); return r; }
  if (s.acima > 0 && s.acima < LASCA) r.push(`A parte de cima vai sair muito fina (${s.acima.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm).`);
  if (s.abaixo > 0 && s.abaixo < LASCA) r.push(`A parte de baixo vai sair muito fina (${s.abaixo.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm).`);
  if (s.ilhas) r.push(`${s.ilhas} pedacinho${s.ilhas === 1 ? '' : 's'} pequeno${s.ilhas === 1 ? '' : 's'} (menos de 2 × 2 mm) vai${s.ilhas === 1 ? '' : 'ão'} sair solto${s.ilhas === 1 ? '' : 's'}.`);
  if (s.abertos) r.push('A malha tem furos aqui: o corte pode não fechar.');
  return r;
}

// ---------------------------------------------------------------------------
// planos dos comandos

/** n partes iguais ao longo do eixo (dentro da caixa). */
export function planosIguais(caixa, eixo, n) {
  const e = 'xyz'.indexOf(eixo);
  if (e < 0) throw new Error(`Eixo ${eixo} não existe.`);
  const k = Math.round(n);
  if (!(k >= 2 && k <= 20)) throw new Error('Escolha de 2 a 20 partes.');
  const r = [];
  for (let i = 1; i < k; i++) {
    const o = [...caixa.centro];
    o[e] = caixa.min[e] + (caixa.tamanho[e] * i) / k;
    r.push({ origem: o, normal: [...EIXOS[eixo]] });
  }
  return r;
}

/** Cortes retos para cada parte caber na mesa (padrão: A1, 256 × 256 × 256 mm). */
export function planosParaCaber(caixa, mesa = IMPRESSORA, margem = MARGEM_MESA) {
  const limites = [mesa.mesaX - margem, mesa.mesaY - margem, mesa.alturaMax - margem];
  const r = [];
  const partes = [1, 1, 1];
  for (let e = 0; e < 3; e++) {
    const k = Math.ceil(caixa.tamanho[e] / limites[e] - 1e-9);
    partes[e] = Math.max(1, k);
    if (k > 1) r.push(...planosIguais(caixa, 'xyz'[e], k));
  }
  return { planos: r, partes };
}

const numero = (s) => Number(String(s).replace(',', '.'));

/**
 * Lê um comando de corte em português. caixa: a caixa da peça.
 * Devolve { planos, texto } ou { erro }.
 *   "Z = 40" / "z 40 mm" / "altura 40"  → 40 mm acima do ponto mais baixo da peça
 *   "3 partes" / "3 partes em x"         → partes iguais (no eixo maior, se não disser)
 *   "metade" / "meio"                    → 2 partes no eixo maior
 *   "caber na A1"                        → o mínimo de cortes retos para caber na mesa
 *   "frente e trás", "esquerda e direita", "cima e baixo"
 */
/** O texto é o comando "caber na A1"? */
export function ehComandoCaber(texto) {
  const t = String(texto || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return /caber|^a1$|na mesa/.test(t);
}

export function interpretarComando(texto, caixa) {
  if (!caixa) return { erro: 'Abra uma peça primeiro.' };
  const t = String(texto || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!t) return { erro: 'Escreva um comando, por exemplo "Z = 40", "3 partes" ou "caber na A1".' };
  const maior = 'xyz'[caixa.tamanho.indexOf(Math.max(...caixa.tamanho))];
  const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  let m = /^(?:corte\s+)?(?:em\s+)?([xyz]|altura)\s*(?:=|:)?\s*(-?\d+(?:[.,]\d+)?)\s*(?:mm)?$/.exec(t);
  if (m) {
    const eixo = m[1] === 'altura' ? 'z' : m[1];
    const e = 'xyz'.indexOf(eixo);
    const valor = numero(m[2]);
    if (!(valor > 0 && valor < caixa.tamanho[e])) return { erro: `${eixo.toUpperCase()} = ${fmt(valor)} mm fica fora da peça (ela tem ${fmt(caixa.tamanho[e])} mm em ${eixo.toUpperCase()}).` };
    const o = [...caixa.centro];
    o[e] = caixa.min[e] + valor;
    return { planos: [{ origem: o, normal: [...EIXOS[eixo]] }], texto: `${eixo.toUpperCase()} = ${fmt(valor)} mm` };
  }
  m = /^(\d+)\s*(?:partes|pedacos|pecas)(?:\s+iguais)?(?:\s+(?:em|no|na|pelo|pela)?\s*([xyz]))?$/.exec(t);
  if (m) {
    const n = Number(m[1]);
    const eixo = m[2] || maior;
    if (!(n >= 2 && n <= 20)) return { erro: 'Escolha de 2 a 20 partes.' };
    return { planos: planosIguais(caixa, eixo, n), texto: `${n} partes iguais em ${eixo.toUpperCase()}` };
  }
  if (/^(?:na\s+)?(?:metade|meio)$/.test(t)) return { planos: planosIguais(caixa, maior, 2), texto: `metade em ${maior.toUpperCase()}` };
  if (/caber|^a1$|na mesa/.test(t)) {
    const { planos, partes } = planosParaCaber(caixa);
    if (!planos.length) return { erro: 'A peça já cabe na mesa da A1 (256 × 256 mm). Não precisa cortar.' };
    return { planos, texto: `caber na A1 (${partes.join(' × ')} partes)` };
  }
  if (/frente.*tras|tras.*frente/.test(t)) return { planos: [{ origem: [...caixa.centro], normal: [0, 1, 0] }], texto: 'frente e trás' };
  if (/esquerda.*direita|direita.*esquerda/.test(t)) return { planos: [{ origem: [...caixa.centro], normal: [1, 0, 0] }], texto: 'esquerda e direita' };
  if (/cima.*baixo|baixo.*cima/.test(t)) return { planos: [{ origem: [...caixa.centro], normal: [0, 0, 1] }], texto: 'cima e baixo' };
  return { erro: 'Não entendi o comando. Exemplos: "Z = 40", "3 partes em X", "caber na A1", "frente e trás".' };
}

// ---------------------------------------------------------------------------
// plano perto da linha da cor (quando o recorte pela cor não fecha)

/**
 * Plano que melhor acompanha a borda da seleção (triângulos com mascara[t] ≠ 0):
 * passa pelo meio da borda, com a normal média dela. Devolve { origem, normal } ou null.
 */
export function planoDaSelecao(malha, viz, mascara) {
  const p = malha.posicoes, idx = malha.indices;
  const n = mascara.length;
  let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0, peso = 0;
  for (let t = 0; t < n; t++) {
    if (!mascara[t]) continue;
    for (let e = 0; e < 3; e++) {
      const w = viz[t * 3 + e];
      if (w >= 0 && mascara[w]) continue;
      const a = idx[t * 3 + e] * 3, b = idx[t * 3 + (e + 1) % 3] * 3;
      // Newell: soma de a × b sobre a borda orientada
      nx += (p[a + 1] - p[b + 1]) * (p[a + 2] + p[b + 2]);
      ny += (p[a + 2] - p[b + 2]) * (p[a] + p[b]);
      nz += (p[a] - p[b]) * (p[a + 1] + p[b + 1]);
      const l = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
      cx += ((p[a] + p[b]) / 2) * l; cy += ((p[a + 1] + p[b + 1]) / 2) * l; cz += ((p[a + 2] + p[b + 2]) / 2) * l;
      peso += l;
    }
  }
  if (!(peso > 0) || !(Math.hypot(nx, ny, nz) > 1e-9)) return null;
  return { origem: [cx / peso, cy / peso, cz / peso], normal: normalizar([nx, ny, nz]) };
}

/**
 * Corte reto perto da cor (etapa 1.11c6): as duas cores da linha (a da seleção e a do
 * outro lado), quanto a linha se afasta do plano (a faixa a repintar) e de que lado do
 * plano fica a seleção. corDe(t): a cor (filamento) do triângulo t, ou 0 se tem várias.
 * Devolve { cores: [peça, corpo], faixa, lado, ponto (da linha, no plano) } ou null (as cores não dão duas).
 */
export function coresDaLinha(malha, viz, mascara, plano, corDe) {
  const p = malha.posicoes, idx = malha.indices;
  const n = normalizar(plano.normal), o = plano.origem;
  const dist = (v) => (p[v * 3] - o[0]) * n[0] + (p[v * 3 + 1] - o[1]) * n[1] + (p[v * 3 + 2] - o[2]) * n[2];
  const peca = new Map(), corpo = new Map();
  const somar = (mapa, t) => { const c = corDe(t); if (c > 0) mapa.set(c, (mapa.get(c) || 0) + 1); };
  const longe = [];
  let lado = 0, ponto = null, dPonto = Infinity;
  for (let t = 0; t < mascara.length; t++) {
    if (!mascara[t]) continue;
    somar(peca, t);
    lado += dist(idx[t * 3]);
    for (let e = 0; e < 3; e++) {
      const w = viz[t * 3 + e];
      if (w < 0 || mascara[w]) continue;
      somar(corpo, w);
      const v = idx[t * 3 + e], dv = dist(v);
      longe.push(Math.abs(dv));
      // um ponto da linha, posto no plano: o contorno do corte é o que passa por ele
      if (Math.abs(dv) < dPonto) { dPonto = Math.abs(dv); ponto = [p[v * 3] - dv * n[0], p[v * 3 + 1] - dv * n[1], p[v * 3 + 2] - dv * n[2]]; }
    }
  }
  const maior = (mapa, fora = 0) => { let m = 0, c = 0; for (const [k, v] of mapa) if (k !== fora && v > m) { m = v; c = k; } return c; };
  const a = maior(peca), b = maior(corpo, a);
  if (!a || !b) return null;
  longe.sort((x, y) => x - y);
  const p90 = longe.length ? longe[Math.floor(longe.length * 0.9)] : 0;
  return { cores: [a, b], faixa: Math.min(8, Math.max(1.5, p90)), lado: lado >= 0 ? 1 : -1, ponto };
}

// ---------------------------------------------------------------------------
// pôr de pé: plano de apoio, corte mínimo e estabilidade

/** Volume e centro de massa das partes normais de um objeto. */
export function centroDeMassa(malha, objeto) {
  const p = malha.posicoes, idx = malha.indices;
  let V = 0, mx = 0, my = 0, mz = 0;
  for (const f of faixasNormais(malha, [objeto])) {
    for (let t = f.t0; t < f.t1; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const v = (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
      V += v;
      mx += v * (p[a] + p[b] + p[c]) / 4;
      my += v * (p[a + 1] + p[b + 1] + p[c + 1]) / 4;
      mz += v * (p[a + 2] + p[b + 2] + p[c + 2]) / 4;
    }
  }
  if (!(Math.abs(V) > 0)) return null;
  return { volume: Math.abs(V), centro: [mx / V, my / V, mz / V] };
}

/** Fecho convexo 2D (cadeia monótona). pts: [[x, y]…] → contorno anti-horário. */
export function fechoConvexo(pts) {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (P.length < 3) return P;
  const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const baixo = [], cima = [];
  for (const q of P) {
    while (baixo.length >= 2 && cruz(baixo[baixo.length - 2], baixo[baixo.length - 1], q) <= 0) baixo.pop();
    baixo.push(q);
  }
  for (let i = P.length - 1; i >= 0; i--) {
    const q = P[i];
    while (cima.length >= 2 && cruz(cima[cima.length - 2], cima[cima.length - 1], q) <= 0) cima.pop();
    cima.push(q);
  }
  baixo.pop(); cima.pop();
  return baixo.concat(cima);
}

/** Distância (com sinal: + dentro) de um ponto à borda de um polígono convexo anti-horário. */
function folgaNoConvexo(casco, x, y) {
  if (casco.length < 3) return -Infinity;
  let menor = Infinity;
  for (let i = 0; i < casco.length; i++) {
    const a = casco[i], b = casco[(i + 1) % casco.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const l = Math.hypot(ex, ey);
    if (!(l > 0)) continue;
    const dist = (ex * (y - a[1]) - ey * (x - a[0])) / l; // + à esquerda (dentro)
    if (dist < menor) menor = dist;
  }
  return menor;
}

/**
 * Plano de apoio sob o centro de massa: o mais alto plano que fica embaixo de
 * todos os pontos, medido na vertical do centro. Se a peça está de pé (mais ou
 * menos), é o plano que toca as solas. Inclinação até ~25°.
 * Devolve a normal para baixo (unitária) e o deslocamento s = max(p · normal).
 */
function planoDeApoio(p, verts, centro) {
  // amostra dos vértices da faixa de baixo (até 30k pontos)
  let zmin = Infinity, zmax = -Infinity;
  for (const v of verts) { const z = p[v * 3 + 2]; if (z < zmin) zmin = z; if (z > zmax) zmax = z; }
  const faixa = zmin + Math.max(2, (zmax - zmin) * 0.35);
  const baixos = [];
  for (const v of verts) if (p[v * 3 + 2] <= faixa) baixos.push(v);
  const passo = Math.max(1, Math.floor(baixos.length / 30000));
  const n = Math.ceil(baixos.length / passo);
  const X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n);
  for (let i = 0, j = 0; i < baixos.length; i += passo, j++) {
    const v = baixos[i] * 3;
    X[j] = p[v] - centro[0]; Y[j] = p[v + 1] - centro[1]; Z[j] = p[v + 2];
  }
  // altura do plano z = a x + b y + c na vertical do centro (x = y = 0): c = min(z − a x − b y)
  const altura = (a, b) => {
    let c = Infinity;
    for (let i = 0; i < n; i++) { const h = Z[i] - a * X[i] - b * Y[i]; if (h < c) c = h; }
    return c;
  };
  const LIM = Math.tan((25 * Math.PI) / 180);
  let melhor = [0, 0], valor = altura(0, 0);
  const G = 12;
  for (let i = -G; i <= G; i++) {
    for (let j = -G; j <= G; j++) {
      const a = (i / G) * LIM, b = (j / G) * LIM;
      const h = altura(a, b);
      if (h > valor + 1e-9) { valor = h; melhor = [a, b]; }
    }
  }
  // refina (busca em padrão, passo caindo pela metade)
  let passoAng = LIM / G;
  while (passoAng > 1e-5) {
    let mudou = false;
    for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const a = melhor[0] + da * passoAng, b = melhor[1] + db * passoAng;
      if (Math.abs(a) > LIM || Math.abs(b) > LIM) continue;
      const h = altura(a, b);
      if (h > valor + 1e-12) { valor = h; melhor = [a, b]; mudou = true; }
    }
    if (!mudou) passoAng /= 2;
  }
  let [a, b] = melhor;
  // quase reto: fica reto (a peça já está nivelada)
  if (Math.abs(a) < 2e-4 && Math.abs(b) < 2e-4 && Math.abs(altura(0, 0) - valor) < 0.02) { a = 0; b = 0; }
  const normal = normalizar([a, b, -1]);
  let s = -Infinity;
  for (const v of verts) { const q = p[v * 3] * normal[0] + p[v * 3 + 1] * normal[1] + p[v * 3 + 2] * normal[2]; if (q > s) s = q; }
  return { normal, s };
}

/**
 * Análise do "pôr de pé" de um objeto.
 *   anguloAlvo: estabilidade pedida (graus que a peça aguenta inclinar sem tombar)
 *   areaMinima: área mínima de apoio (mm²), para grudar na mesa
 *   corte:      quanto cortar embaixo (mm); null = o mínimo que deixa firme
 *   corteMax:   até quanto pode cortar sozinho (mm)
 * Devolve {
 *   normal (para baixo), s, corte, origem (ponto do plano de corte),
 *   angulo (graus até tombar; < 0 = tomba sozinha), area (mm²), altura (do centro de massa),
 *   inclinacao (graus que a peça vai girar), firme, jaFirme, contorno (Float32Array, para a tela),
 *   face (Float32Array, 3 por ponto: o contorno convexo do que encosta na mesa, na ordem)
 * } ou null.
 */
export function analisarApoio(malha, objeto, { anguloAlvo = 10, areaMinima = 20, corte = null, corteMax = null } = {}) {
  const cm = centroDeMassa(malha, objeto);
  if (!cm) return null;
  const p = malha.posicoes, idx = malha.indices;
  const faixas = faixasNormais(malha, [objeto]);
  const usado = new Uint8Array(p.length / 3);
  const verts = [];
  for (const f of faixas) for (let k = f.t0 * 3; k < f.t1 * 3; k++) { const v = idx[k]; if (!usado[v]) { usado[v] = 1; verts.push(v); } }
  if (!verts.length) return null;
  const { normal, s } = planoDeApoio(p, verts, cm.centro);
  const { u, v } = baseDoPlano(normal);
  const q = (k, e) => p[k * 3] * e[0] + p[k * 3 + 1] * e[1] + p[k * 3 + 2] * e[2];
  let menorQ = Infinity;
  for (const k of verts) { const h = q(k, normal); if (h < menorQ) menorQ = h; }
  const altoTotal = s - menorQ;
  const limite = corteMax != null ? corteMax : Math.min(10, Math.max(0.5, altoTotal * 0.12));
  // triângulos que chegam perto do plano de apoio (para as seções)
  const perto = [];
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      const a = q(idx[t * 3], normal), b = q(idx[t * 3 + 1], normal), c = q(idx[t * 3 + 2], normal);
      if (Math.max(a, b, c) >= s - limite - 1e-6) perto.push(t);
    }
  }
  const cx = cm.centro[0] * u[0] + cm.centro[1] * u[1] + cm.centro[2] * u[2];
  const cy = cm.centro[0] * v[0] + cm.centro[1] * v[1] + cm.centro[2] * v[2];
  const cn = cm.centro[0] * normal[0] + cm.centro[1] * normal[1] + cm.centro[2] * normal[2];
  // seção à profundidade "corte" acima do ponto mais baixo
  const medir = (prof) => {
    const nivel = s - Math.max(prof, 1e-4);
    const pts = [];
    const seg = [];
    let area = 0;
    for (const t of perto) {
      const ids = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]];
      const ds = ids.map((k) => q(k, normal) - nivel);
      const sobre = ds.map((x) => x > 0);
      if (sobre[0] === sobre[1] && sobre[1] === sobre[2]) continue;
      const cruz = [];
      for (let e = 0; e < 3; e++) {
        const r = (e + 1) % 3;
        if (sobre[e] === sobre[r]) continue;
        const tt = ds[e] / (ds[e] - ds[r]);
        const P = [0, 1, 2].map((c) => p[ids[e] * 3 + c] + (p[ids[r] * 3 + c] - p[ids[e] * 3 + c]) * tt);
        cruz.push({ P, sai: sobre[e] && !sobre[r] });
      }
      if (cruz.length !== 2) continue;
      // área da seção (Green): do ponto em que a borda sai do lado de baixo da peça
      const [A, B] = cruz[0].sai ? [cruz[0].P, cruz[1].P] : [cruz[1].P, cruz[0].P];
      const ax = A[0] * u[0] + A[1] * u[1] + A[2] * u[2] - cx, ay = A[0] * v[0] + A[1] * v[1] + A[2] * v[2] - cy;
      const bx = B[0] * u[0] + B[1] * u[1] + B[2] * u[2] - cx, by = B[0] * v[0] + B[1] * v[1] + B[2] * v[2] - cy;
      area += (ax * by - bx * ay) / 2;
      pts.push([ax, ay], [bx, by]);
      seg.push(...A, ...B);
    }
    const casco = fechoConvexo(pts);
    const folga = folgaNoConvexo(casco, 0, 0);
    const altura = nivel - cn; // centro de massa acima do plano
    const angulo = altura > 0 ? (Math.atan2(folga, altura) * 180) / Math.PI : -90;
    return { area: Math.abs(area), angulo, altura, seg, casco };
  };
  let escolhido = corte;
  let m0 = medir(0);
  const jaFirme = m0.angulo >= anguloAlvo && m0.area >= areaMinima;
  if (escolhido == null) {
    escolhido = 0;
    if (!jaFirme) {
      // o menor corte (passos de 0,1 mm) que deixa firme; se não der, o mais firme até o limite
      let melhor = { prof: 0, angulo: m0.angulo };
      escolhido = null;
      for (let prof = 0.1; prof <= limite + 1e-9; prof = Math.round((prof + 0.1) * 10) / 10) {
        const r = medir(prof);
        if (r.angulo >= anguloAlvo && r.area >= areaMinima) { escolhido = prof; break; }
        if (r.angulo > melhor.angulo + 0.05) melhor = { prof, angulo: r.angulo };
      }
      if (escolhido == null) escolhido = melhor.prof;
    }
  }
  const r = escolhido > 0 ? medir(escolhido) : m0;
  const nivel = s - escolhido;
  // a face que vai para a mesa (como no Bambu Studio: um polígono só, unindo os dois pés)
  const face = new Float32Array(r.casco.length * 3);
  r.casco.forEach(([x, y], i) => {
    for (let e = 0; e < 3; e++) face[i * 3 + e] = u[e] * (x + cx) + v[e] * (y + cy) + normal[e] * nivel;
  });
  return {
    normal,
    s,
    corte: escolhido,
    origem: [normal[0] * nivel, normal[1] * nivel, normal[2] * nivel],
    angulo: r.angulo,
    area: r.area,
    altura: r.altura,
    inclinacao: (Math.acos(Math.min(1, -normal[2])) * 180) / Math.PI,
    firme: r.angulo >= anguloAlvo && r.area >= areaMinima,
    jaFirme,
    alvo: anguloAlvo,
    limite,
    contorno: Float32Array.from(r.seg),
    face,
    centro: cm.centro,
  };
}
