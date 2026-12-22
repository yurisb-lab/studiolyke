// Recorte pela cor com a face de encaixe por dentro (etapa 1.11c4).
//
// Usado pelo "Recortar pela cor" quando a linha da cor de uma parte não fecha com a tampa
// reta nem com a bolha sem atravessar a peça. O cortador vem de js/oficina/nucleo/face-dentro.js
// e o corte é a conta de sólidos do manifold-3d (a peça ∩ cortador e a peça − cortador):
// as duas peças ficam com a mesma face, e o que o manifold não mexe volta com a pintura
// inteira (js/oficina/ops/booleana.js). Sai no mesmo formato das peças do recorte normal,
// então a montagem da malha é a mesma.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { corSimples } from '../../base/pintura.js';
import { analisar, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { cortadorPorDentro, CASCA_PADRAO } from '../nucleo/face-dentro.js';
import { paraManifold } from './booleana.js';
import { novoLado } from './conectores.js';
import { criarVertice } from './recortar.js';
import { coord, volumeDe, areaDe } from './recortar.js';

export const FACE_NOVA = 255; // marca das faces que vieram do cortador
const VOLUME_SEM_MATERIAL = 0.05; // mm³: casca sem volume, some sem aviso
const VOLUME_MINIMO = 1; // mm³: pedacinho menor que isso volta para o lado vizinho (aviso)

/** Cor (estado da pintura; 0 = a do filamento da parte) que um pedaço do triângulo local i leva. */
export function corDoTriangulo(malha, w, i) {
  const o = w.orig[i];
  if (o < 0) return w.est[i];
  const cor = malha.pinturaCor;
  if (!cor) return 0;
  const e = corSimples(cor, o);
  if (e >= 0) return e;
  const an = analisar(cor.codigos, cor.inicio[o], cor.inicio[o + 1]);
  if (!an.valido) return 0;
  let melhor = 0;
  for (let s = 1; s <= ESTADO_MAXIMO; s++) if (an.areas[s] > an.areas[melhor]) melhor = s;
  return melhor;
}

/**
 * Recorta a parte (w: triângulos de trabalho de recortar.js, com "sel" já decidido) pela
 * face por dentro. Muda w (os pedaços que o manifold criou entram no fim das listas).
 * Devolve { corpo, pecas, avisos } (formato do recortarParte) ou null se não deu.
 */
export function recortarPorDentro(trab, w, viz, { nome, sinal, casca = CASCA_PADRAO }) {
  if (!temBiblioteca('manifold')) return null;
  const wasm = biblioteca('manifold');
  const { L, sel } = w;
  const n = sel.length;
  // posições locais (só os vértices da parte)
  const local = new Map();
  const Tl = new Uint32Array(n * 3);
  const xyz = [];
  for (let i = 0; i < n * 3; i++) {
    const v = L[i];
    let k = local.get(v);
    if (k === undefined) { k = local.size; local.set(v, k); xyz.push(coord(trab, v, 0), coord(trab, v, 1), coord(trab, v, 2)); }
    Tl[i] = k;
  }
  const P = Float64Array.from(xyz);
  const cort = cortadorPorDentro(P, Tl, n, sel, viz, { casca });
  if (!cort.T.length) return null;

  const { Manifold, Mesh } = wasm;
  const lixo = [];
  let entrada = null;
  try {
    entrada = paraManifold(wasm, trab, L, n, { inverter: sinal < 0 });
    lixo.push(entrada.m);
    const mesh = new Mesh({ numProp: 3, vertProperties: cort.V, triVerts: cort.T });
    const cm = new Manifold(mesh);
    lixo.push(cm);
    if (cm.status() !== 'NoError') return null;
    let dentroM = entrada.m.intersect(cm);
    lixo.push(dentroM);
    let foraM = entrada.m.subtract(cm);
    lixo.push(foraM);
    // lascas (pedacinhos que a face cortou numa dobra da pele, como a barra da camisa
    // sobre a calça) voltam para o lado vizinho: o cortador perde (ou ganha) esse
    // pedaço e a conta é refeita, então nada some e nada fica solto
    const lascas = (m, pularMaior) => {
      const partes = m.decompose();
      lixo.push(...partes);
      let maior = -1;
      if (pularMaior) partes.forEach((q, i) => { if (maior < 0 || q.volume() > partes[maior].volume()) maior = i; });
      return partes.filter((q, i) => i !== maior && Math.abs(q.volume()) < VOLUME_MINIMO);
    };
    const tirar = lascas(dentroM, false), por = lascas(foraM, true);
    if (tirar.length || por.length) {
      let c2 = cm;
      if (tirar.length) { const u = Manifold.union(tirar); lixo.push(u); c2 = c2.subtract(u); lixo.push(c2); }
      if (por.length) { const u = Manifold.union(por); lixo.push(u); c2 = c2.add(u); lixo.push(c2); }
      dentroM = entrada.m.intersect(c2); lixo.push(dentroM);
      foraM = entrada.m.subtract(c2); lixo.push(foraM);
    }
    const O = Int32Array.from({ length: n }, (_, i) => i);
    const E = new Uint8Array(n);
    const corDe = (i) => corDoTriangulo(trab.malha, w, i);
    const ladoSel = deVoltaFechado(trab, dentroM, entrada, corDe);
    const ladoFora = deVoltaFechado(trab, foraM, entrada, corDe);
    return montarPecas(trab, w, [ladoSel, ladoFora], { nome, sinal });
  } catch (e) {
    if (e && /fechada/.test(e.message || '')) return null;
    throw e;
  } finally {
    for (const m of lixo) m.delete();
  }
}

/**
 * Resultado do manifold → triângulos do trabalho, com a mesma ligação dos vértices que
 * o manifold devolveu (cada ponto dele vira um vértice só; um ponto de antes volta com o
 * id de antes). Triângulo igual ao de antes: O = o triângulo local (pintura inteira);
 * pedaço: O = -1 e E = a cor do triângulo de onde veio; face do cortador: E = FACE_NOVA.
 */
export function deVoltaFechado(trab, res, entrada, corDe) {
  const out = res.getMesh();
  const np = out.numProp, VP = out.vertProperties, TV = out.triVerts;
  const nV = VP.length / np, nT = TV.length / 3;
  const ids = new Int32Array(nV);
  const usados = new Set();
  for (let k = 0; k < nV; k++) {
    const x = VP[k * np], y = VP[k * np + 1], z = VP[k * np + 2];
    const ja = entrada.chaves.get(`${x},${y},${z}`);
    if (ja !== undefined && !usados.has(ja)) { ids[k] = ja; usados.add(ja); } else ids[k] = criarVertice(trab, x, y, z, false);
  }
  const lado = novoLado(nT);
  const T = entrada.T;
  const run = out.runOriginalID, ri = out.runIndex;
  for (let r = 0; r < run.length; r++) {
    const doCorpo = run[r] === entrada.id0;
    for (let t = ri[r] / 3; t < ri[r + 1] / 3; t++) {
      let a = ids[TV[t * 3]], b = ids[TV[t * 3 + 1]], c = ids[TV[t * 3 + 2]];
      if (entrada.inverter) { const x = b; b = c; c = x; }
      const i = doCorpo && out.faceID ? out.faceID[t] : -1;
      if (!doCorpo || i < 0 || i >= entrada.n) { lado.push(a, b, c, -1, FACE_NOVA); continue; }
      const A = T[i * 3], B = T[i * 3 + 1], C = T[i * 3 + 2];
      const igual = (a === A || a === B || a === C) && (b === A || b === B || b === C) && (c === A || c === B || c === C);
      lado.push(a, b, c, igual ? i : -1, igual ? 0 : corDe(i));
    }
  }
  return lado;
}

/** Os dois lados do manifold viram as peças (regiões ligadas) no formato do recortarParte. */
function montarPecas(trab, w, [ladoSel, ladoFora], { nome, sinal }) {
  // os pedaços novos entram no fim das listas de trabalho
  const n0 = w.sel.length;
  const nNovos = [ladoSel, ladoFora].reduce((s, l) => { let c = 0; for (let i = 0; i < l.n; i++) if (l.O.dados[i] < 0 && l.E.dados[i] !== FACE_NOVA) c++; return s + c; }, 0);
  const L2 = new Uint32Array((n0 + nNovos) * 3); L2.set(w.L);
  const orig2 = new Int32Array(n0 + nNovos).fill(-1); orig2.set(w.orig);
  const est2 = new Uint8Array(n0 + nNovos); est2.set(w.est);
  const sel2 = new Uint8Array(n0 + nNovos); sel2.set(w.sel);
  let prox = n0;

  const lados = [ladoSel, ladoFora].map((l, ladoIdx) => {
    const T = l.T.dados, nT = l.n;
    const de = new Int32Array(nT);
    for (let i = 0; i < nT; i++) {
      const o = l.O.dados[i], e = l.E.dados[i];
      if (o >= 0) de[i] = o;
      else if (e === FACE_NOVA) de[i] = -1;
      else {
        L2[prox * 3] = T[i * 3]; L2[prox * 3 + 1] = T[i * 3 + 1]; L2[prox * 3 + 2] = T[i * 3 + 2];
        est2[prox] = e; sel2[prox] = ladoIdx === 0 ? 1 : 0;
        de[i] = prox++;
      }
    }
    return { T, nT, de, ehSel: ladoIdx === 0 };
  });
  w.L = L2; w.orig = orig2; w.est = est2; w.sel = sel2;

  // regiões ligadas (pelos vértices) de cada lado
  const pecasDe = (lado) => {
    const { T, nT, de } = lado;
    // ligadas pela posição: um ponto que o manifold duplicou (encosto num ponto só)
    // não separa a peça em duas
    const porPos = new Map();
    const chaveDe = (v) => { const x = `${Math.fround(coord(trab, v, 0))},${Math.fround(coord(trab, v, 1))},${Math.fround(coord(trab, v, 2))}`; let c = porPos.get(x); if (c === undefined) { c = v; porPos.set(x, v); } return c; };
    const pai = new Map();
    const raiz = (v) => { let r = v; while (pai.get(r) !== r) r = pai.get(r); let x = v; while (pai.get(x) !== r) { const p = pai.get(x); pai.set(x, r); x = p; } return r; };
    const K = new Uint32Array(nT * 3);
    for (let i = 0; i < nT * 3; i++) { K[i] = chaveDe(T[i]); if (!pai.has(K[i])) pai.set(K[i], K[i]); }
    for (let i = 0; i < nT; i++) {
      const a = raiz(K[i * 3]), b = raiz(K[i * 3 + 1]), c = raiz(K[i * 3 + 2]);
      if (b !== a) pai.set(b, a);
      const c2 = raiz(c);
      if (c2 !== a) pai.set(c2, a);
    }
    const grupos = new Map();
    for (let i = 0; i < nT; i++) {
      const r = raiz(K[i * 3]);
      if (!grupos.has(r)) grupos.set(r, []);
      grupos.get(r).push(i);
    }
    return [...grupos.values()].map((lista) => {
      const tris = new Uint32Array(lista.length * 3);
      const deP = new Int32Array(lista.length);
      const nc = [0, 0, 0];
      let area = 0, areaFace = 0;
      const faces = [];
      lista.forEach((i, q) => {
        const a = T[i * 3], b = T[i * 3 + 1], c = T[i * 3 + 2];
        tris[q * 3] = a; tris[q * 3 + 1] = b; tris[q * 3 + 2] = c;
        deP[q] = de[i];
        const ar = areaDe(trab, a, b, c);
        area += ar;
        if (de[i] < 0) {
          const ux = coord(trab, b, 0) - coord(trab, a, 0), uy = coord(trab, b, 1) - coord(trab, a, 1), uz = coord(trab, b, 2) - coord(trab, a, 2);
          const vx = coord(trab, c, 0) - coord(trab, a, 0), vy = coord(trab, c, 1) - coord(trab, a, 1), vz = coord(trab, c, 2) - coord(trab, a, 2);
          const m = [(uy * vz - uz * vy) * sinal, (uz * vx - ux * vz) * sinal, (ux * vy - uy * vx) * sinal];
          nc[0] += m[0]; nc[1] += m[1]; nc[2] += m[2];
          areaFace += ar;
          faces.push({ m, k: [K[i * 3], K[i * 3 + 1], K[i * 3 + 2]] });
        }
      });
      const volume = volumeDe(trab, tris, sinal);
      return { tris, de: deP, normalCorte: areaFace > 0 ? nc : null, volume, ehSel: lado.ehSel, area, areaFace, faces };
    });
  };
  const sel = pecasDe(lados[0]);
  const fora = pecasDe(lados[1]);
  if (!fora.length || !sel.length) return null;
  const corpo = fora.reduce((a, b) => (b.area > a.area ? b : a));
  const avisos = [];
  const pecas = [];
  let miudos = 0;
  for (const p of [...sel, ...fora]) {
    if (p === corpo) continue;
    if (Math.abs(p.volume) < VOLUME_SEM_MATERIAL) continue; // casquinha sem volume (a face roçou a pele)
    if (Math.abs(p.volume) < VOLUME_MINIMO || !p.normalCorte) {
      miudos++; continue;
    }
    pecas.push(p);
  }
  // nada que vire peça (só pintinhas da cor nesta parte): fica como está
  if (!pecas.some((p) => p.ehSel)) return { vazio: true, avisos };
  if (miudos) avisos.push(`Em "${nome}", ${miudos} pedacinho${miudos === 1 ? '' : 's'} com menos de ${VOLUME_MINIMO} mm³ ficaram de fora do recorte.`);
  // direção de encaixe: a face de cada peça deve olhar para um lado só (sai sem prender)
  for (const p of pecas) {
    if (!p.ehSel) continue;
    const prende = areaQuePrende(p);
    if (prende > 0.03) avisos.push(`Em "${nome}", ${Math.round(prende * 100)}% da face de encaixe de uma peça volta para trás: ela pode prender na hora de montar. Confira na peça e, se precisar, ajuste a seleção.`);
  }
  for (const p of pecas) { delete p.faces; delete p.area; delete p.areaFace; }
  delete corpo.faces; delete corpo.area; delete corpo.areaFace;
  return { corpo, pecas, avisos, miudos };
}

/**
 * Quanto a face de encaixe prende: cada pedaço ligado da face (um encaixe com uma peça
 * vizinha) deve olhar para um lado só. Devolve a maior fração de área que olha para trás
 * da direção média do seu pedaço.
 */
export function areaQuePrende(p) {
  // pedaços ligados da face (pelos vértices)
  const pai = new Map();
  const raiz = (v) => { let r = v; while (pai.get(r) !== r) r = pai.get(r); return r; };
  for (const f of p.faces) for (const v of f.k) if (!pai.has(v)) pai.set(v, v);
  for (const f of p.faces) {
    const a = raiz(f.k[0]);
    for (const v of [f.k[1], f.k[2]]) { const b = raiz(v); if (b !== a) pai.set(b, a); }
  }
  const grupos = new Map();
  for (const f of p.faces) {
    const r = raiz(f.k[0]);
    if (!grupos.has(r)) grupos.set(r, []);
    grupos.get(r).push(f.m);
  }
  let pior = 0;
  for (const ms of grupos.values()) {
    const d = [0, 0, 0];
    let total = 0;
    for (const m of ms) { d[0] += m[0]; d[1] += m[1]; d[2] += m[2]; total += Math.hypot(m[0], m[1], m[2]); }
    if (total < 2 * 2) continue; // pedaço minúsculo (menos de ~2 mm²)
    // a melhor direção para encaixar: a média e direções em volta dela (até 60°)
    const l = Math.hypot(d[0], d[1], d[2]);
    if (!(l > 0)) { pior = 1; continue; }
    const z = [d[0] / l, d[1] / l, d[2] / l];
    const x = Math.abs(z[0]) < 0.9 ? [0, -z[2], z[1]] : [-z[2], 0, z[0]];
    const lx = Math.hypot(x[0], x[1], x[2]); x[0] /= lx; x[1] /= lx; x[2] /= lx;
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    let melhor = 1;
    for (let a = 0; a <= 60 && melhor > 0; a += 10) {
      const voltas = a === 0 ? 1 : 12;
      for (let q = 0; q < voltas; q++) {
        const th = (a * Math.PI) / 180, ph = (q * 2 * Math.PI) / voltas;
        const sx = Math.sin(th) * Math.cos(ph), sy = Math.sin(th) * Math.sin(ph), cz = Math.cos(th);
        const dir = [z[0] * cz + x[0] * sx + y[0] * sy, z[1] * cz + x[1] * sx + y[1] * sy, z[2] * cz + x[2] * sx + y[2] * sy];
        let tras = 0;
        for (const m of ms) {
          const ar = Math.hypot(m[0], m[1], m[2]);
          if (ar > 0 && (m[0] * dir[0] + m[1] * dir[1] + m[2] * dir[2]) / ar < -0.05) tras += ar;
        }
        melhor = Math.min(melhor, tras / total);
      }
    }
    pior = Math.max(pior, melhor);
  }
  return pior;
}
