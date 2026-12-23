// Destacar detalhe (bloco 2.12): acha os detalhes pintados que dão peça (olho, pupila,
// sobrancelha, brasão).
//
// Detalhe = uma mancha de uma cor só, cercada por outra cor, que olha para um lado só (dá
// para tirar reto). A mancha que dá a volta (sapato, listra) não é detalhe. O que está
// dentro dela conta junto: a pupila no meio do olho, o brilho no meio da pupila.
// A conta de quem está dentro de quem é pela ligação das manchas, não pela forma.
//
// Nada aqui muda a malha. O corte é em js/oficina/ops/destacar.js, com as mesmas manchas.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { todasAsPartes } from '../../base/projeto.js';
import { corSimples } from '../../base/pintura.js';
import { criarContexto, vizinhanca } from './selecao.js';
import { GradeRaios } from './raios.js';
import { PAREDE, DETALHE } from '../padroes.js';
import { novoTrabalho, triangulosDaParte, regioes, coord, volumeDe } from '../ops/recortar.js';

export const AREA_MIN = 2; // mm²: menos que isso não dá uma peça
const PARTE_MAX = 0.3; // o detalhe (com o que tem dentro) é no máximo esta parte da pele
const LADO_MIN = 0.45; // quanto ele olha para um lado só (1 = plano; 0,5 = meia bola)
const COSTAS_MAX = 0.06; // parte da área que pode olhar para trás
const GROSSURA_MIN = 0.45; // mm: área ÷ meia volta (uma linha pintada não vira peça)
const MAXIMO = 60; // na lista
const NA_FRENTE = 0.04; // parte do detalhe que pode ter outra coisa na frente
const RUGA = 0.3; // mm: mais perto que isso é a própria pele enrugada
export const COLA_DETALHE = 0.3; // mm: o lugar da cola no meio do rebaixo

/**
 * Triângulos de trabalho de uma parte, com a cor de cada um em "sel": a pintura fina do
 * Bambu vira triângulos de verdade (toda, ou só dentro das caixas dadas).
 */
export function parteEmCores(trab, ctx, k, caixas = null) {
  const m = trab.malha, { parte } = todasAsPartes(m)[k], cor = m.pinturaCor;
  const mascara = new Uint8Array(ctx.nTri), P = m.posicoes, I = m.indices;
  if (cor) {
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      if (corSimples(cor, t) !== -1) continue;
      if (caixas && !caixas.some((c) => [0, 1, 2].every((e) => {
        const a = P[I[t * 3] * 3 + e], b = P[I[t * 3 + 1] * 3 + e], d = P[I[t * 3 + 2] * 3 + e];
        return Math.min(a, b, d) <= c[e + 3] + 1 && Math.max(a, b, d) >= c[e] - 1;
      }))) continue;
      mascara[t] = 1;
    }
  }
  const w = triangulosDaParte(trab, ctx, mascara, k, (t, ef) => Math.min(255, ef));
  w.viz = vizinhanca({ posicoes: { length: trab.nV0 * 3 + trab.novos.tamanho }, indices: w.L });
  w.sinal = volumeDe(trab, w.L) < 0 ? -1 : 1;
  return w;
}

/** As manchas de cor da parte e quem encosta em quem: { comp, lista: [{ cor, area, soma, viz: Map(mancha → mm de borda) }] }. */
export function manchasDaParte(trab, w) {
  const { L, sel, viz, sinal } = w, { comp, nc } = regioes(viz, sel);
  const lista = Array.from({ length: nc }, () => ({ cor: 0, area: 0, soma: [0, 0, 0], viz: new Map() }));
  for (let t = 0; t < sel.length; t++) {
    const m = lista[comp[t]], n = normalArea(trab, L, t, sinal);
    m.cor = sel[t];
    m.area += Math.hypot(n[0], n[1], n[2]);
    for (let e = 0; e < 3; e++) m.soma[e] += n[e];
    for (let e = 0; e < 3; e++) {
      const u = viz[t * 3 + e];
      if (u < 0 || comp[u] === comp[t]) continue;
      m.viz.set(comp[u], (m.viz.get(comp[u]) || 0) + lado(trab, L[t * 3 + e], L[t * 3 + ((e + 1) % 3)]));
    }
  }
  return { comp, lista };
}

/** Normal para fora × área (mm²) do triângulo t. */
export function normalArea(trab, L, t, sinal) {
  const a = L[t * 3], b = L[t * 3 + 1], c = L[t * 3 + 2], u = [0, 0, 0], v = [0, 0, 0];
  for (let e = 0; e < 3; e++) { const x = coord(trab, a, e); u[e] = coord(trab, b, e) - x; v[e] = coord(trab, c, e) - x; }
  return [(u[1] * v[2] - u[2] * v[1]) * sinal / 2, (u[2] * v[0] - u[0] * v[2]) * sinal / 2, (u[0] * v[1] - u[1] * v[0]) * sinal / 2];
}

const lado = (trab, a, b) => Math.hypot(coord(trab, a, 0) - coord(trab, b, 0), coord(trab, a, 1) - coord(trab, b, 1), coord(trab, a, 2) - coord(trab, b, 2));

/**
 * O que a mancha c cerca: { ilhas: [{ manchas: [ids], area }], fora: Set(ids), areaFora }.
 * Tirando a mancha da pele, o pedaço maior que sobra é o lado de fora; os outros são ilhas.
 */
export function ilhasDaMancha(lista, c) {
  const visto = new Set([c]), pedacos = [];
  for (const s of lista[c].viz.keys()) {
    if (visto.has(s)) continue;
    const manchas = [s];
    visto.add(s);
    let area = 0;
    for (let i = 0; i < manchas.length; i++) {
      area += lista[manchas[i]].area;
      for (const u of lista[manchas[i]].viz.keys()) if (!visto.has(u)) { visto.add(u); manchas.push(u); }
    }
    pedacos.push({ manchas, area });
  }
  if (!pedacos.length) return { ilhas: [], fora: null, areaFora: 0 };
  const fora = pedacos.reduce((a, b) => (b.area > a.area ? b : a));
  return { ilhas: pedacos.filter((p) => p !== fora), fora: new Set(fora.manchas), areaFora: fora.area };
}

/** A cor em volta da mancha pelo lado de fora (a que mais encosta nela). */
export function corEmVolta(lista, c, fora) {
  const mm = new Map();
  for (const [u, x] of lista[c].viz) if (fora.has(u)) mm.set(lista[u].cor, (mm.get(lista[u].cor) || 0) + x);
  return [...mm].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

/**
 * Os detalhes do modelo que dão para destacar.
 * Devolve { detalhes: [{ id, objeto, parte, nome, cor, embaixo (cor em volta), area, ponto,
 *   caixa, tamanho: [mm, mm], dentro (id do detalhe em volta, ou null), linhas (Float32Array:
 *   tracinhos da borda), lado (para onde ele olha), motivo ('' ou por que não dá) }], volta (quantas manchas dão a volta), finas, avisos }.
 */
export function acharDetalhes(malha, { aoProgresso = null } = {}) {
  const vazio = { detalhes: [], volta: 0, finas: 0, avisos: [] };
  if (!malha.pinturaCor) return vazio;
  const ctx = criarContexto(malha), partes = todasAsPartes(malha), avisos = [];
  const grades = new Map(); // objeto → grade de raios
  let achados = [], volta = 0, finas = 0;
  partes.forEach(({ parte, objeto }, k) => {
    if (aoProgresso) aoProgresso(k / partes.length);
    if ((parte.subtipo && parte.subtipo !== 'normal_part') || !(parte.numTriangulos > 0)) return;
    const trab = novoTrabalho(malha), w = parteEmCores(trab, ctx, k), { comp, lista } = manchasDaParte(trab, w);
    if (lista.length < 2) return;
    const daParte = [];
    lista.forEach((m, c) => {
      const { ilhas, fora, areaFora } = ilhasDaMancha(lista, c);
      if (!fora) return; // uma casca inteira de uma cor: já é uma peça solta
      const ids = [c, ...ilhas.flatMap((i) => i.manchas)];
      const area = ids.reduce((s, i) => s + lista[i].area, 0), soma = [0, 1, 2].map((e) => ids.reduce((s, i) => s + lista[i].soma[e], 0));
      if (area > PARTE_MAX * (area + areaFora)) return; // é o corpo (ou quase)
      if (area < AREA_MIN) { finas++; return; }
      let borda = 0;
      for (const [u, x] of m.viz) if (fora.has(u)) borda += x;
      if ((2 * area) / borda < GROSSURA_MIN) { finas++; return; }
      const l = Math.hypot(...soma);
      if (l < LADO_MIN * area) { volta++; return; }
      daParte.push({ c, ids: new Set(ids), area, d: soma.map((x) => x / l), embaixo: corEmVolta(lista, c, fora), fora, costas: 0, tris: [] });
    });
    if (!daParte.length) return;
    const donos = lista.map((_, i) => daParte.filter((x) => x.ids.has(i)));
    for (let t = 0; t < comp.length; t++) {
      for (const x of donos[comp[t]]) {
        x.tris.push(t);
        const n = normalArea(trab, w.L, t, w.sinal);
        const s = n[0] * x.d[0] + n[1] * x.d[1] + n[2] * x.d[2];
        if (s < -0.2 * Math.hypot(...n)) x.costas -= s;
      }
    }
    const io = malha.objetos.indexOf(objeto);
    if (!grades.has(io)) grades.set(io, new GradeRaios(malha, [{ t0: objeto.primeiroTriangulo, t1: objeto.primeiroTriangulo + objeto.numTriangulos }]));
    for (const x of daParte) {
      if (x.costas > COSTAS_MAX * x.area) { volta++; continue; }
      // a ilha da mesma cor do que está embaixo (o brilho da pupila) sai do que está embaixo
      achados.push({ ...medidas(trab, w, comp, x), motivo: naoDa(trab, w, x, grades.get(io), malha), objeto: io, parte: k, nome: objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome, cor: lista[x.c].cor, embaixo: x.embaixo, area: x.area, ids: x.ids, c: x.c });
    }
  });
  achados.sort((a, b) => b.area - a.area);
  // dentro de quem: o menor detalhe que cerca este (e a ilha que é só o fundo aparecendo sai da lista)
  const cerca = (a) => achados.filter((b) => b !== a && b.parte === a.parte && b.ids.has(a.c) && b.area > a.area).pop() || null;
  const pais = new Map(achados.map((a) => [a, cerca(a)]));
  const fica = achados.filter((a) => { const p = pais.get(a); return !(p && a.cor === p.embaixo); });
  if (fica.length > MAXIMO) avisos.push(`A pintura tem muitos detalhes: os ${MAXIMO} maiores entram na lista.`);
  const lista = fica.slice(0, MAXIMO), id = new Map(lista.map((a, i) => [a, i]));
  const paiNaLista = (a) => { let p = pais.get(a); while (p && !id.has(p)) p = pais.get(p); return p ? id.get(p) : null; };
  const detalhes = lista.map((a, i) => ({
    id: i, objeto: a.objeto, parte: a.parte, nome: a.nome, cor: a.cor, embaixo: a.embaixo, area: a.area,
    ponto: a.ponto, caixa: a.caixa, tamanho: a.tamanho, dentro: paiNaLista(a), motivo: a.motivo, linhas: a.linhas, lado: a.lado,
  }));
  return { detalhes, volta, finas, avisos };
}

/** Por que não dá para destacar, medido por raios ('' = dá). */
function naoDa(trab, w, x, grade, malha) {
  let baixo = Infinity, alto = -Infinity;
  for (const t of x.tris) for (let q = 0; q < 3; q++) { const h = altura(trab, w.L[t * 3 + q], x.d); baixo = Math.min(baixo, h); alto = Math.max(alto, h); }
  if (temNaFrente(trab, w, x.tris, x.d, grade, alto - baixo + DETALHE.profundidade + 2)) return MOTIVOS.frente;
  // para dentro: até onde vai a peça embaixo dele? (cascas que se atravessam contam como uma só)
  const precisa = baixo - DETALHE.min - COLA_DETALHE - PAREDE, para = x.d.map((v) => -v), P = malha.posicoes, I = malha.indices;
  let finos = 0, n = 0;
  for (const { p, h } of amostras(trab, w, x.tris, x.d)) {
    let o = p.map((v, e) => v + para[e] * 1e-3), fundo = h, dentro = 1;
    for (let vez = 0; vez < 12 && dentro > 0; vez++) {
      const b = grade.raio(o, para);
      if (!b) break;
      fundo -= b.t;
      const [A, B, C] = [0, 1, 2].map((q) => I[b.triangulo * 3 + q] * 3), u = [0, 1, 2].map((e) => P[B + e] - P[A + e]), v = [0, 1, 2].map((e) => P[C + e] - P[A + e]), N = vetorial(u, v);
      dentro += escalar(N, para) * w.sinal > 0 ? -1 : 1;
      o = o.map((y, e) => y + para[e] * (b.t + 1e-3));
    }
    n++;
    if (fundo > precisa) finos++;
  }
  return finos > NA_FRENTE * n + 1 ? MOTIVOS.fina : '';
}

export const MOTIVOS = Object.freeze({
  volta: 'ele dá a volta na peça e não sairia reto',
  frente: 'outra parte da peça está na frente, e ele não sairia reto',
  fina: `sobrariam menos de ${String(PAREDE).replace('.', ',')} mm de parede embaixo dele`,
});

const altura = (trab, v, d) => coord(trab, v, 0) * d[0] + coord(trab, v, 1) * d[1] + coord(trab, v, 2) * d[2];

/** Até ~400 pontos dos triângulos que olham para d: [{ p, h (altura em d) }]. */
function amostras(trab, w, tris, d) {
  const passo = Math.max(1, Math.floor(tris.length / 400)), r = [];
  for (let i = 0; i < tris.length; i += passo) {
    const t = tris[i], N = normalArea(trab, w.L, t, w.sinal), l = Math.hypot(...N);
    if (!(l > 0) || escalar(N, d) < 0.2 * l) continue;
    const p = [0, 1, 2].map((e) => (coord(trab, w.L[t * 3], e) + coord(trab, w.L[t * 3 + 1], e) + coord(trab, w.L[t * 3 + 2], e)) / 3);
    r.push({ p, h: escalar(p, d) });
  }
  return r;
}

/** Tem outra parte da peça na frente, até "curso" mm na direção de saída d? */
export function temNaFrente(trab, w, tris, d, grade, curso) {
  const pontos = amostras(trab, w, tris, d);
  let bate = 0;
  for (const { p } of pontos) {
    const b = grade.raio(p.map((v, e) => v + d[e] * 0.02), d, { maxDist: curso });
    if (b && b.t > RUGA) bate++;
  }
  return bate > NA_FRENTE * pontos.length + 1;
}

/** Ponto da mancha (para a receita), caixa, tamanho de frente e a borda dela em tracinhos. */
function medidas(trab, w, comp, x) {
  const { L, viz } = w, caixa = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], linhas = [];
  const centro = [0, 0, 0];
  let n = 0;
  const meioDe = (t) => [0, 1, 2].map((e) => (coord(trab, L[t * 3], e) + coord(trab, L[t * 3 + 1], e) + coord(trab, L[t * 3 + 2], e)) / 3);
  const eixo = Math.abs(x.d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; // o "para cima" de quem olha de frente
  const u = unitario(vetorial(eixo, x.d)), v = vetorial(x.d, u), lim = [Infinity, Infinity, -Infinity, -Infinity];
  for (const t of x.tris) {
    for (let q = 0; q < 3; q++) {
      const p = [0, 1, 2].map((e) => coord(trab, L[t * 3 + q], e));
      for (let e = 0; e < 3; e++) { caixa[e] = Math.min(caixa[e], p[e]); caixa[e + 3] = Math.max(caixa[e + 3], p[e]); }
      const a = escalar(p, u), b = escalar(p, v);
      lim[0] = Math.min(lim[0], a); lim[1] = Math.min(lim[1], b); lim[2] = Math.max(lim[2], a); lim[3] = Math.max(lim[3], b);
      const viz1 = viz[t * 3 + q];
      if (comp[t] === x.c && viz1 >= 0 && !x.ids.has(comp[viz1])) for (const z of [L[t * 3 + q], L[t * 3 + ((q + 1) % 3)]]) for (let e = 0; e < 3; e++) linhas.push(coord(trab, z, e));
    }
    if (comp[t] === x.c) { const c = meioDe(t); for (let e = 0; e < 3; e++) centro[e] += c[e]; n++; }
  }
  let ponto = null, dm = Infinity;
  for (const t of x.tris) {
    if (comp[t] !== x.c) continue;
    const c = meioDe(t), d = (c[0] - centro[0] / n) ** 2 + (c[1] - centro[1] / n) ** 2 + (c[2] - centro[2] / n) ** 2;
    if (d < dm) { dm = d; ponto = c; }
  }
  const mil = (y) => Math.round(y * 1000) / 1000;
  return { ponto: ponto.map(mil), caixa: caixa.map(mil), tamanho: [lim[2] - lim[0], lim[3] - lim[1]], linhas: Float32Array.from(linhas), lado: x.d.map(mil) };
}

const vetorial = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unitario = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
