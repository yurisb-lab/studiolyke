// Marchetaria (bloco 3.5): acha as faces planas pintadas com duas cores ou mais, que podem
// virar um quebra-cabeça (js/oficina/ops/marchetaria.js).
//
// Face = os triângulos ligados que ficam numa faixa de altura fina (o relevo de um logo entra
// junto) e não olham para trás. Superfície curva não serve: a face continuaria depois da faixa,
// e isso é medido na borda dela.
//
// Nada aqui muda a malha. Escrito do zero para o Fatiador L.Y.K.E 3D.

import { todasAsPartes } from '../../base/projeto.js';
import { criarContexto } from './selecao.js';
import { GradeRaios } from './raios.js';
import { parteEmCores, normalArea, temNaFrente } from './detalhes.js';
import { novoTrabalho, coord } from '../ops/recortar.js';
import { PAREDE, MARCHETARIA } from '../padroes.js';

export const RELEVO = 1; // mm: para cima e para baixo do plano da face
const AREA_FACE = 150; // mm²
const AREA_COR = 4; // mm²: cor com menos que isso não conta
const DEITADO = Math.cos((25 * Math.PI) / 180); // para achar o plano, só o que olha para o mesmo lado
const ATRAS = -0.1; // cosseno: triângulo que olha para trás não é da face
const CURVA_MAX = 0.25; // parte da borda onde a face pode continuar em curva
const MAXIMO = 12; // faces na lista

export const MOTIVOS = Object.freeze({
  curva: 'ela é curva: use Destacar detalhe',
  frente: 'outra parte da peça está na frente, e as peças não sairiam retas',
  fina: `a peça é fina ali: o rebaixo precisa de ${String(MARCHETARIA.min).replace('.', ',')} mm e sobra de ${String(PAREDE).replace('.', ',')} mm embaixo`,
});

const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mil = (x) => Math.round(x * 1000) / 1000;

/** Tabelas por triângulo: normal (unitária), área e altura na direção d. */
export function normaisDe(trab, w) {
  const n = w.sel.length, N = new Float32Array(n * 3), A = new Float32Array(n);
  for (let t = 0; t < n; t++) {
    const v = normalArea(trab, w.L, t, w.sinal), a = Math.hypot(...v);
    A[t] = a;
    if (a > 0) { N[t * 3] = v[0] / a; N[t * 3 + 1] = v[1] / a; N[t * 3 + 2] = v[2] / a; }
  }
  return { N, A };
}

const altura = (trab, v, d) => coord(trab, v, 0) * d[0] + coord(trab, v, 1) * d[1] + coord(trab, v, 2) * d[2];

/**
 * Os triângulos ligados a t0 dentro da faixa de altura h0 ± faixa, na direção d. cos: o quanto
 * precisam olhar para d. marca/vez: quem já entrou.
 */
export function encherFace(trab, w, { N, A }, t0, d, h0, { faixa = RELEVO, cos = ATRAS, marca, vez }) {
  const tris = [t0];
  marca[t0] = vez;
  const cabe = (t) => {
    if (A[t] > 1e-9 && N[t * 3] * d[0] + N[t * 3 + 1] * d[1] + N[t * 3 + 2] * d[2] < cos) return false;
    for (let q = 0; q < 3; q++) if (Math.abs(altura(trab, w.L[t * 3 + q], d) - h0) > faixa) return false;
    return true;
  };
  for (let i = 0; i < tris.length; i++) for (let e = 0; e < 3; e++) {
    const u = w.viz[tris[i] * 3 + e];
    if (u < 0 || marca[u] === vez || !cabe(u)) continue;
    marca[u] = vez;
    tris.push(u);
  }
  return tris;
}

/** O plano médio dos triângulos: { d, h }. */
function planoDe(trab, w, { N, A }, tris) {
  const s = [0, 0, 0];
  for (const t of tris) for (let e = 0; e < 3; e++) s[e] += N[t * 3 + e] * A[t];
  const l = Math.hypot(...s) || 1, d = s.map((x) => x / l);
  let h = 0, a = 0;
  for (const t of tris) for (let q = 0; q < 3; q++) { h += altura(trab, w.L[t * 3 + q], d) * A[t]; a += A[t]; }
  return { d, h: a > 0 ? h / a : 0 };
}

/**
 * As faces do modelo que dão marchetaria: { faces: [{ id, objeto, parte, nome, normal, altura (do
 * plano), ponto, caixa, tamanho: [mm, mm], area, cores: [{ cor, area }] (da maior para a menor),
 * base (cor sugerida), lados (tem outra cor pintada fora da face?), profundidade (a que cabe),
 * linhas (borda das cores), motivo }], avisos }.
 */
export function acharFaces(malha, { aoProgresso = null } = {}) {
  if (!malha.pinturaCor) return { faces: [], avisos: [] };
  const ctx = criarContexto(malha), partes = todasAsPartes(malha), faces = [];
  partes.forEach(({ parte, objeto }, k) => {
    if (aoProgresso) aoProgresso(k / partes.length);
    if ((parte.subtipo && parte.subtipo !== 'normal_part') || !(parte.numTriangulos > 0)) return;
    const trab = novoTrabalho(malha), w = parteEmCores(trab, ctx, k);
    if (w.sel.every((c) => c === w.sel[0])) return;
    const tab = normaisDe(trab, w), n = w.sel.length, visto = new Int32Array(n), marca = new Int32Array(n);
    const ordem = Uint32Array.from({ length: n }, (_, t) => t).sort((a, b) => tab.A[b] - tab.A[a]), io = malha.objetos.indexOf(objeto);
    let vez = 0, grade = null;
    for (const t0 of ordem) {
      if (visto[t0] || !(tab.A[t0] > 0)) continue;
      // primeiro só o que olha para o mesmo lado, para achar o plano; depois a faixa com o relevo
      const d0 = [0, 1, 2].map((e) => tab.N[t0 * 3 + e]), perto = encherFace(trab, w, tab, t0, d0, altura(trab, w.L[t0 * 3], d0), { faixa: 0.5, cos: DEITADO, marca: visto, vez: 1 });
      if (perto.reduce((s, t) => s + tab.A[t], 0) < AREA_FACE) continue;
      const { d, h } = planoDe(trab, w, tab, perto), tris = encherFace(trab, w, tab, t0, d, h, { marca, vez: ++vez });
      const face = medirFace(trab, w, tab, tris, d, marca, vez);
      if (!face) continue;
      for (const t of tris) visto[t] = 1;
      if (!grade) grade = new GradeRaios(malha, [{ t0: objeto.primeiroTriangulo, t1: objeto.primeiroTriangulo + objeto.numTriangulos }]);
      const pintados = tris.filter((t) => w.sel[t] !== face.base), cabe = profundidadeQueCabe(trab, w, tab, pintados, d, h, grade);
      const motivo = face.curva > CURVA_MAX ? MOTIVOS.curva : temNaFrente(trab, w, pintados, d, grade, 2 * RELEVO + MARCHETARIA.profundidade + 2) ? MOTIVOS.frente : cabe < MARCHETARIA.min ? MOTIVOS.fina : '';
      faces.push({ objeto: io, parte: k, nome: objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome, normal: d.map((x) => Math.round(x * 1e6) / 1e6), altura: mil(h), profundidade: cabe, motivo, ...face });
    }
  });
  faces.sort((a, b) => (a.motivo ? 1 : 0) - (b.motivo ? 1 : 0) || b.area - a.area);
  if (aoProgresso) aoProgresso(1);
  return { faces: faces.slice(0, MAXIMO).map((f, id) => ({ id, ...f })), avisos: [] };
}

/** Cores, base, borda e se a face é curva; null se não tiver duas cores de verdade. */
function medirFace(trab, w, { N, A }, tris, d, marca, vez) {
  const { L, viz, sel } = w, deFrente = (t) => Math.max(0, N[t * 3] * d[0] + N[t * 3 + 1] * d[1] + N[t * 3 + 2] * d[2]) * A[t];
  const areas = new Map();
  for (const t of tris) areas.set(sel[t], (areas.get(sel[t]) || 0) + deFrente(t));
  const cores = [...areas].map(([cor, area]) => ({ cor, area })).filter((c) => c.area >= AREA_COR).sort((a, b) => b.area - a.area);
  if (cores.length < 2) return null;
  const p = (v) => [0, 1, 2].map((e) => coord(trab, v, e)), linhas = [], caixa = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  let borda = 0, curva = 0, ponto = null, melhor = -1;
  for (const t of tris) {
    if (A[t] > melhor && sel[t] !== cores[0].cor) { melhor = A[t]; const q = [0, 1, 2].map((i) => p(L[t * 3 + i])); ponto = [0, 1, 2].map((e) => mil((q[0][e] + q[1][e] + q[2][e]) / 3)); }
    for (let q = 0; q < 3; q++) {
      const a = p(L[t * 3 + q]), u = viz[t * 3 + q];
      for (let e = 0; e < 3; e++) { caixa[e] = Math.min(caixa[e], a[e]); caixa[e + 3] = Math.max(caixa[e + 3], a[e]); }
      if (u < 0 || (marca[u] === vez && sel[u] === sel[t])) continue;
      const b = p(L[t * 3 + ((q + 1) % 3)]);
      if (marca[u] === vez) { if (t < u) linhas.push(...a, ...b); continue; }
      const l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      borda += l;
      if (N[u * 3] * d[0] + N[u * 3 + 1] * d[1] + N[u * 3 + 2] * d[2] > 0.5 && deFrente(t) > 0.5 * A[t]) curva += l;
    }
  }
  // fica na base a cor que mais aparece fora da face; se ela não aparece, a maior da face
  const fora = new Map();
  for (let t = 0; t < sel.length; t++) if (marca[t] !== vez) fora.set(sel[t], (fora.get(sel[t]) || 0) + A[t]);
  const base = [...fora].sort((a, b) => b[1] - a[1]).map(([c]) => c)[0] ?? cores[0].cor;
  const eixo = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], lado = (v) => { let lo = Infinity, hi = -Infinity; for (const t of tris) for (let q = 0; q < 3; q++) { const x = altura(trab, L[t * 3 + q], v); lo = Math.min(lo, x); hi = Math.max(hi, x); } return hi - lo; };
  const u = [eixo[1] * d[2] - eixo[2] * d[1], eixo[2] * d[0] - eixo[0] * d[2], eixo[0] * d[1] - eixo[1] * d[0]], lu = Math.hypot(...u), e1 = u.map((x) => x / lu), e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
  const totalFora = [...fora.values()].reduce((s, x) => s + x, 0);
  return {
    cores, base, ponto, caixa: caixa.map(mil), tamanho: [lado(e1), lado(e2)], area: cores.reduce((s, c) => s + c.area, 0), curva: borda > 0 ? curva / borda : 0,
    lados: totalFora > 0 && (fora.get(base) || 0) < 0.98 * totalFora, linhas: Float32Array.from(linhas),
  };
}

/** Quanto o rebaixo pode entrar (mm), medido por raios para dentro, deixando a parede mínima. */
function profundidadeQueCabe(trab, w, { N, A }, tris, d, h, grade) {
  const passo = Math.max(1, Math.floor(tris.length / 400)), para = d.map((x) => -x), fundos = [];
  for (let i = 0; i < tris.length; i += passo) {
    const t = tris[i];
    if (!(A[t] > 0) || N[t * 3] * d[0] + N[t * 3 + 1] * d[1] + N[t * 3 + 2] * d[2] < 0.7) continue;
    const c = [0, 1, 2].map((e) => (coord(trab, w.L[t * 3], e) + coord(trab, w.L[t * 3 + 1], e) + coord(trab, w.L[t * 3 + 2], e)) / 3);
    const b = grade.raio(c.map((x, e) => x + para[e] * 0.02), para);
    fundos.push((b ? b.t : 0) - Math.max(0, h - escalar(c, d)));
  }
  if (!fundos.length) return 0;
  fundos.sort((a, b) => a - b);
  const e = fundos[Math.floor(0.03 * fundos.length)] - PAREDE;
  return Math.max(0, Math.min(MARCHETARIA.max, Math.floor(e * 2 + 0.05) / 2));
}
