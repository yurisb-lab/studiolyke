// Operação: endireitar a borda da cor (etapa 2.8a).
//
// A pintura que veio de um gerador (Tripo) ondula 1 a 2 mm em volta da linha onde uma
// listra acaba. Aqui cada borda escolhida vira o plano achado em nucleo/faixas.js: perto
// da borda, cada ponto pintado com uma das duas cores dela fica com a cor do lado do
// plano onde está ("agrega" cor onde faltava e tira onde passava). As outras cores (a
// gola branca, o escudo) ficam como estão.
//
// Só mexe perto da borda: na faixa de "faixa" mm de cada lado do plano, nos triângulos
// ligados (pela superfície) aos lados da borda, e a menos de 2 × faixa + 3 mm deles (a
// manga que passa na mesma altura não muda). Uma borda não pinta além do plano de outra
// borda escolhida quase paralela (listra mais fina que a faixa).
// Triângulos inteiros de um lado do plano só trocam a cor na árvore da pintura (o
// desenho fino das outras cores fica igual); os que o plano corta são pintados de novo
// por amostras, com pedaços de até ~0,1 mm na linha.
//
// Receita: { objeto, bordas: [{ origem, normal, cores: [menos, mais], faixa }], nome }
//   cores[0] = a cor do lado de baixo do plano (contra a normal), cores[1] = a de cima.
// Também é usada pelo corte nas faixas (2.8b), antes de cortar.

import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { corSimples, atualizarResumo, parteEspelhada } from '../../base/pintura.js';
import { trocarCores, pintarPorRegiao, folha, pedacos, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { ArrayCrescente } from '../../base/malha.js';
import { vizinhanca, distanciaPontoTriangulo } from '../nucleo/selecao.js';
import { FICHAS } from '../fichas.js';

const PASSO_MIN = 0.1; // mm: tamanho dos pedaços da pintura na linha
const PROFUNDIDADE_MAX = 7;
const PARALELO = Math.cos((20 * Math.PI) / 180);

export class ErroEndireitar extends Error {}

export const endireitar = {
  ...FICHAS['endireitar'],

  aplicar(malha, p) {
    const info = endireitarMalha(malha, p);
    return { volta: null, tela: 'refazer', info };
  },
};

/**
 * Endireita as bordas da receita na pintura do objeto. Muda malha.pinturaCor.
 * Devolve { bordas, triangulos (que mudaram), area (mm² que trocaram de cor, aprox.), avisos }.
 */
export function endireitarMalha(malha, p, { viz = null } = {}) {
  const o = malha.objetos[p.objeto];
  if (!o) throw new ErroEndireitar('A peça deste passo não existe mais.');
  if (!malha.pinturaCor) throw new ErroEndireitar('Essa peça não tem pintura para endireitar.');
  const bordas = (p.bordas || []).map(bordaDaReceita).filter(Boolean);
  if (!bordas.length) throw new ErroEndireitar('Escolha pelo menos uma borda para endireitar.');
  viz = viz || vizinhanca(malha);
  const avisos = [];
  let triangulos = 0, area = 0;
  for (const b of bordas) {
    const outras = bordas.filter((x) => x !== b && Math.abs(dot(x.n, b.n)) >= PARALELO);
    const r = endireitarBorda(malha, o, b, outras, viz);
    triangulos += r.triangulos;
    area += r.area;
  }
  if (!triangulos) avisos.push('A pintura já estava reta nessas bordas: nada mudou.');
  atualizarResumo(malha);
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  return { bordas: bordas.length, triangulos, area: Math.round(area * 10) / 10, avisos };
}

function bordaDaReceita(b) {
  if (!b || !Array.isArray(b.normal) || !Array.isArray(b.origem) || !Array.isArray(b.cores)) return null;
  const l = Math.hypot(...b.normal.map(Number));
  if (!(l > 0)) return null;
  const n = b.normal.map((x) => Number(x) / l);
  const [A, B] = b.cores.map(Number);
  if (!(A >= 1 && A <= ESTADO_MAXIMO && B >= 1 && B <= ESTADO_MAXIMO) || A === B) return null;
  const faixa = Math.min(20, Math.max(0.2, Number(b.faixa) || 2));
  return { n, off: dot(n, b.origem.map(Number)), A, B, faixa, origem: b.origem.map(Number) };
}

/** Uma borda: acha a região perto dela e troca a cor de cada lado. */
function endireitarBorda(malha, o, b, outras, viz) {
  const P = malha.posicoes, idx = malha.indices;
  const cor = malha.pinturaCor;
  const t0 = o.primeiroTriangulo, t1 = t0 + o.numTriangulos;
  const partes = todasAsPartes(malha).filter((x) => x.objeto === o);
  const filT = new Uint8Array(t1 - t0);
  const espT = new Uint8Array(t1 - t0);
  for (const { parte } of partes) {
    const f = filamentoDaParte(parte, o), e = parteEspelhada(o, parte) ? 1 : 0;
    const a = Math.max(t0, parte.primeiroTriangulo), z = Math.min(t1, parte.primeiroTriangulo + parte.numTriangulos);
    for (let t = a; t < z; t++) { filT[t - t0] = f; espT[t - t0] = e; }
  }
  const { n, off, A, B, faixa } = b;
  const d = (v) => P[v * 3] * n[0] + P[v * 3 + 1] * n[1] + P[v * 3 + 2] * n[2] - off;
  // do lado certo de cada outra borda paralela (onde fica a origem desta)
  const lados = outras.map((x) => ({ x, s: Math.sign(dot(x.n, b.origem) - x.off) || 1 }));
  const dentroDasOutras = (px, py, pz) => {
    for (const { x, s } of lados) if ((px * x.n[0] + py * x.n[1] + pz * x.n[2] - x.off) * s < 0) return false;
    return true;
  };
  // tem A ou B? (efetiva: 0 = filamento da parte)
  const temAB = (t) => {
    const fil = filT[t - t0];
    const e = corSimples(cor, t);
    if (e === 0) return fil === A || fil === B;
    if (e > 0) return e === A || e === B;
    return true; // pintura fina: confere nas amostras
  };
  const corPrincipalAB = (t) => {
    const fil = filT[t - t0];
    const e = corSimples(cor, t);
    const ef = e === 0 ? fil : e;
    return ef === A ? 1 : ef === B ? 2 : e === -1 ? 3 : 0;
  };

  // 1. sementes: triângulos da borda (A encostado em B) perto do plano
  const nT = t1 - t0;
  const visto = new Uint8Array(nT);
  const fila = [];
  const sementes = [];
  const naFaixa = (t) => {
    const da = d(idx[t * 3]), db = d(idx[t * 3 + 1]), dc = d(idx[t * 3 + 2]);
    return Math.min(da, db, dc) <= faixa && Math.max(da, db, dc) >= -faixa;
  };
  for (let t = t0; t < t1; t++) {
    const ct = corPrincipalAB(t);
    if (!ct || !naFaixa(t)) continue;
    let borda = ct === 3;
    for (let k = 0; k < 3 && !borda; k++) {
      const u = viz[t * 3 + k];
      if (u < t0 || u >= t1) continue;
      const cu = corPrincipalAB(u);
      if (cu && cu !== ct) borda = true;
    }
    if (!borda) continue;
    visto[t - t0] = 1;
    fila.push(t);
    sementes.push(t);
  }
  if (!sementes.length) return { triangulos: 0, area: 0 };
  // grade das sementes (perto em linha reta)
  const alcance = 2 * faixa + 3;
  const cel = alcance;
  const grade = new Map();
  const ctr = (t) => {
    const a = idx[t * 3] * 3, bb = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    return [(P[a] + P[bb] + P[c]) / 3, (P[a + 1] + P[bb + 1] + P[c + 1]) / 3, (P[a + 2] + P[bb + 2] + P[c + 2]) / 3];
  };
  for (const t of sementes) {
    const q = ctr(t);
    const k = `${Math.floor(q[0] / cel)},${Math.floor(q[1] / cel)},${Math.floor(q[2] / cel)}`;
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k).push(q);
  }
  const pertoDaBorda = (q) => {
    const gx = Math.floor(q[0] / cel), gy = Math.floor(q[1] / cel), gz = Math.floor(q[2] / cel);
    for (let x = gx - 1; x <= gx + 1; x++) for (let y = gy - 1; y <= gy + 1; y++) for (let z = gz - 1; z <= gz + 1; z++) {
      const l = grade.get(`${x},${y},${z}`);
      if (l) for (const s of l) if ((s[0] - q[0]) ** 2 + (s[1] - q[1]) ** 2 + (s[2] - q[2]) ** 2 <= alcance * alcance) return true;
    }
    return false;
  };
  // 2. a região: ligada às sementes pela superfície, na faixa e perto da borda
  for (let i = 0; i < fila.length; i++) {
    const t = fila[i];
    for (let k = 0; k < 3; k++) {
      const u = viz[t * 3 + k];
      if (u < t0 || u >= t1 || visto[u - t0]) continue;
      visto[u - t0] = 1;
      if (!naFaixa(u) || !pertoDaBorda(ctr(u))) continue;
      fila.push(u);
    }
  }

  // 3. a cor nova de cada triângulo da região
  const novos = new Map();
  let area = 0;
  const mapaDoLado = (de, para, fil) => {
    const mapa = new Array(ESTADO_MAXIMO + 1).fill(null);
    for (let s = 0; s <= ESTADO_MAXIMO; s++) {
      const ef = s > 0 ? s : fil;
      if (ef === de) mapa[s] = para === fil ? 0 : para;
    }
    return mapa;
  };
  for (const t of fila) {
    if (!temAB(t)) continue;
    const fil = filT[t - t0], esp = espT[t - t0];
    const va = idx[t * 3], vb = idx[t * 3 + (esp ? 2 : 1)], vc = idx[t * 3 + (esp ? 1 : 2)];
    const da = d(va), db = d(vb), dc = d(vc);
    const pa = [P[va * 3], P[va * 3 + 1], P[va * 3 + 2]], pb = [P[vb * 3], P[vb * 3 + 1], P[vb * 3 + 2]], pc = [P[vc * 3], P[vc * 3 + 1], P[vc * 3 + 2]];
    const todosDentro = dentroDasOutras(...pa) && dentroDasOutras(...pb) && dentroDasOutras(...pc);
    const i0 = cor.inicio[t], i1 = cor.inicio[t + 1];
    let codigo = null;
    if (todosDentro && (da >= 0) === (db >= 0) && (db >= 0) === (dc >= 0)) {
      // inteiro de um lado: só troca a cor na árvore
      const [de, para] = da >= 0 ? [A, B] : [B, A];
      if (i1 === i0) {
        if (fil === de) codigo = folha(para);
      } else {
        const r = trocarCores(cor.codigos, i0, i1, mapaDoLado(de, para, fil));
        if (r && !iguais(r, cor.codigos, i0, i1)) codigo = r;
      }
    } else {
      // o plano corta o triângulo: pinta de novo por amostras
      const original = corOriginal(cor, t, fil, pa, pb, pc);
      const corDe = (x, y, z) => {
        const e = original(x, y, z);
        const ef = e > 0 ? e : fil;
        if ((ef !== A && ef !== B) || !dentroDasOutras(x, y, z)) return e;
        const quer = x * n[0] + y * n[1] + z * n[2] - off >= 0 ? B : A;
        return quer === fil ? 0 : quer;
      };
      const lado = Math.max(dist(pa, pb), dist(pb, pc), dist(pc, pa));
      const prof = Math.max(1, Math.min(PROFUNDIDADE_MAX, Math.ceil(Math.log2(Math.max(1, lado / PASSO_MIN)))));
      const r = pintarPorRegiao(pa, pb, pc, corDe, prof, 0);
      if (!iguais(r, cor.codigos, i0, i1)) codigo = r;
    }
    if (codigo) {
      novos.set(t, codigo);
      area += areaTri(pa, pb, pc) * 0.5; // aproximado: metade muda, em média
    }
  }
  if (!novos.size) return { triangulos: 0, area: 0 };
  // 4. a pintura nova
  const nTri = idx.length / 3;
  const codigos = new ArrayCrescente(Uint8Array, cor.codigos.length + novos.size * 8);
  const inicio = new Uint32Array(nTri + 1);
  for (let t = 0; t < nTri; t++) {
    inicio[t] = codigos.tamanho;
    const c = novos.get(t);
    if (c) { for (let i = 0; i < c.length; i++) codigos.push1(c[i]); continue; }
    const i0 = cor.inicio[t], i1 = cor.inicio[t + 1];
    if (i1 > i0) {
      codigos.garantir(codigos.tamanho + (i1 - i0));
      codigos.dados.set(cor.codigos.subarray(i0, i1), codigos.tamanho);
      codigos.tamanho += i1 - i0;
    }
  }
  inicio[nTri] = codigos.tamanho;
  malha.pinturaCor = { codigos: codigos.final(), inicio, resumo: null };
  return { triangulos: novos.size, area };
}

/** A cor da pintura antiga num ponto do triângulo (0 = sem pintura). */
function corOriginal(cor, t, fil, pa, pb, pc) {
  const i0 = cor.inicio[t], i1 = cor.inicio[t + 1];
  if (i1 === i0) return () => 0;
  const e = corSimples(cor, t);
  if (e >= 0) return () => e;
  if (e === -2) return () => 0;
  const folhas = [];
  pedacos(cor.codigos, i0, i1, pa, pb, pc, (es, x0, y0, z0, x1, y1, z1, x2, y2, z2) => folhas.push([es, x0, y0, z0, x1, y1, z1, x2, y2, z2]));
  return (x, y, z) => {
    const q = [x, y, z];
    let melhor = Infinity, estado = 0;
    for (const f of folhas) {
      const dd = distanciaPontoTriangulo(q, f[1], f[2], f[3], f[4], f[5], f[6], f[7], f[8], f[9]);
      if (dd < melhor) { melhor = dd; estado = f[0]; if (dd === 0) break; }
    }
    return estado;
  };
}

function iguais(r, cod, i0, i1) {
  if (r.length !== i1 - i0) return false;
  for (let i = 0; i < r.length; i++) if (r[i] !== cod[i0 + i]) return false;
  return true;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function areaTri(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
}
