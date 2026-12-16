// Diagnóstico da malha (etapa 1.11a): o que está errado no modelo, em palavras simples,
// e onde (as marcas na tela). Usa as mesmas contas do conserto (js/oficina/nucleo/reparo.js):
// o diagnóstico é o conserto leve "de mentira", que conta o que faria.
//
// Unidade de conserto = uma parte do modelo, ou várias partes costuradas (pedaços que
// o gerador cortou no lugar errado, com a borda de um encostada na borda do outro).

import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { corSimples } from '../../base/pintura.js';
import { analisar } from '../../base/io/pintura-bambu.js';
import { GradeDeTriangulos } from './membrana.js';
import { proporPartes } from './partes.js';
import {
  extrair, arestas, verticesDeBorda, processarLocal, cascas, ehSujeira, triangulosCruzam,
  ITENS_PADRAO, TOL_SOLDA, TOL_COSTURA, Uniao, FURO_GRANDE,
} from './reparo.js';

export { ITENS_PADRAO, FURO_GRANDE };
export const MAX_MARCAS = 120000; // triângulos marcados na tela, no máximo (por tipo)
const PARTE_NORMAL = (p) => !p.subtipo || p.subtipo === 'normal_part';

/** Triângulos de uma parte (lista). */
function trisDaParte(parte) {
  const l = new Uint32Array(parte.numTriangulos);
  for (let i = 0; i < l.length; i++) l[i] = parte.primeiroTriangulo + i;
  return l;
}

/**
 * Peças cortadas pelo gerador: partes cuja borda aberta encosta na borda de outra.
 * Devolve { grupos: [[k, …]] (só os de 2 ou mais, a maior parte primeiro), pares }.
 */
export function acharEmendas(malha, partes = todasAsPartes(malha), tol = TOL_COSTURA) {
  const P = malha.posicoes, idx = malha.indices;
  const bordas = []; // por parte: Float64Array de pontos da borda
  partes.forEach(({ parte }, k) => {
    if (!PARTE_NORMAL(parte) || parte.numTriangulos < 4) { bordas.push(null); return; }
    const local = extrair(P, idx, trisDaParte(parte));
    const A = arestas(local.T);
    const vs = verticesDeBorda(A);
    const pts = new Float64Array(vs.length * 3);
    vs.forEach((v, i) => { pts[i * 3] = local.V[v * 3]; pts[i * 3 + 1] = local.V[v * 3 + 1]; pts[i * 3 + 2] = local.V[v * 3 + 2]; });
    bordas.push(pts);
  });
  const grade = new Map();
  const cel = Math.max(tol, 1e-6);
  const chave = (x, y, z) => `${Math.floor(x / cel)},${Math.floor(y / cel)},${Math.floor(z / cel)}`;
  bordas.forEach((pts, k) => {
    if (!pts) return;
    for (let i = 0; i < pts.length; i += 3) {
      const c = chave(pts[i], pts[i + 1], pts[i + 2]);
      if (!grade.has(c)) grade.set(c, []);
      grade.get(c).push(k, i);
    }
  });
  const contagem = new Map(); // "a,b" -> pontos da borda de a que encostam em b
  const t2 = tol * tol;
  bordas.forEach((pts, k) => {
    if (!pts) return;
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i], y = pts[i + 1], z = pts[i + 2];
      const ix = Math.floor(x / cel), iy = Math.floor(y / cel), iz = Math.floor(z / cel);
      const achou = new Set();
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const l = grade.get(`${ix + a},${iy + b},${iz + c}`);
        if (!l) continue;
        for (let q = 0; q < l.length; q += 2) {
          const j = l[q];
          if (j === k || achou.has(j)) continue;
          const o = bordas[j], w = l[q + 1];
          const dx = o[w] - x, dy = o[w + 1] - y, dz = o[w + 2] - z;
          if (dx * dx + dy * dy + dz * dz <= t2) achou.add(j);
        }
      }
      for (const j of achou) {
        const ch = k < j ? `${k},${j}` : `${j},${k}`;
        contagem.set(ch, (contagem.get(ch) || 0) + 1);
      }
    }
  });
  const u = new Uniao(partes.length);
  const pares = [];
  for (const [ch, n] of contagem) {
    const [a, b] = ch.split(',').map(Number);
    const menor = Math.min(bordas[a].length, bordas[b].length) / 3;
    // (cada ponto conta dos dois lados: n ~ 2 × pontos encostados)
    const encostados = n / 2;
    if (encostados >= 6 && encostados >= menor * 0.05) {
      u.unir(a, b);
      pares.push({ a, b, pontos: Math.round(encostados) });
    }
  }
  const grupos = new Map();
  pares.forEach(({ a, b }) => {
    for (const k of [a, b]) {
      const r = u.achar(k);
      if (!grupos.has(r)) grupos.set(r, new Set());
      grupos.get(r).add(k);
    }
  });
  const lista = [...grupos.values()].map((s) => [...s].sort((a, b) => partes[b].parte.numTriangulos - partes[a].parte.numTriangulos || a - b));
  return { grupos: lista, pares };
}

/** Cor da pintura de um triângulo original (para a tampa de um furo): 0 = sem pintura. */
export function corDoTriangulo(malha, t) {
  const cor = malha.pinturaCor;
  if (!cor) return 0;
  const e = corSimples(cor, t);
  if (e >= 0) return e;
  if (e === -1) {
    const a = analisar(cor.codigos, cor.inicio[t], cor.inicio[t + 1]);
    return a.valido ? a.dominante : 0;
  }
  return 0;
}

/**
 * Unidades de conserto: cada parte normal sozinha, ou um grupo costurado (a parte
 * maior recebe as outras). Devolve { unidades: [{ alvo (k), partes: [k…] }], absorvidas: Set(k) }.
 */
export function planejarUnidades(malha, itens, partes = todasAsPartes(malha), emendas = null) {
  const grupos = itens.costurar ? (emendas || acharEmendas(malha, partes)).grupos : [];
  const absorvidas = new Set();
  const doAlvo = new Map();
  for (const g of grupos) {
    doAlvo.set(g[0], g);
    for (const k of g.slice(1)) absorvidas.add(k);
  }
  const unidades = [];
  partes.forEach(({ parte }, k) => {
    if (!PARTE_NORMAL(parte) || absorvidas.has(k)) return;
    unidades.push({ alvo: k, partes: doAlvo.get(k) || [k] });
  });
  return { unidades, absorvidas, grupos };
}

/**
 * Monta a malha local de uma unidade (as partes em sequência) e roda o conserto.
 * filDe(k) = filamento de cada parte (os pedaços de outra cor levam a cor como pintura).
 */
export function consertarUnidade(malha, unidade, itens, partes, { earcut, comMarcas = false, espessura, lado } = {}) {
  const lista = [];
  for (const k of unidade.partes) {
    const pt = partes[k].parte;
    for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) lista.push(t);
  }
  const local = extrair(malha.posicoes, malha.indices, lista);
  const filAlvo = filamentoDaParte(partes[unidade.alvo].parte, partes[unidade.alvo].objeto);
  const faixas = unidade.partes.map((k) => ({ ini: partes[k].parte.primeiroTriangulo, fim: partes[k].parte.primeiroTriangulo + partes[k].parte.numTriangulos, fil: filamentoDaParte(partes[k].parte, partes[k].objeto) }));
  const filDoTri = (t) => { for (const f of faixas) if (t >= f.ini && t < f.fim) return f.fil; return filAlvo; };
  const corDoVizinho = (t) => {
    const c = corDoTriangulo(malha, t);
    if (c > 0) return c;
    const f = filDoTri(t);
    return f !== filAlvo ? f : -1;
  };
  const r = processarLocal(local, itens, {
    earcut,
    corDoVizinho,
    comMarcas,
    tolSolda: unidade.partes.length > 1 ? TOL_COSTURA : TOL_SOLDA,
    espessura,
    lado,
  });
  r.filDoTri = filDoTri;
  r.filAlvo = filAlvo;
  return r;
}

// ---------------------------------------------------------------------------

/** Posições dos triângulos (9 por triângulo) para marcar na tela. */
function posicoesDosTriangulos(malha, conjunto) {
  const P = malha.posicoes, idx = malha.indices;
  const n = Math.min(conjunto.size, MAX_MARCAS);
  const out = new Float32Array(n * 9);
  let i = 0;
  for (const t of conjunto) {
    if (i >= n) break;
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k] * 3;
      out[i * 9 + k * 3] = P[v]; out[i * 9 + k * 3 + 1] = P[v + 1]; out[i * 9 + k * 3 + 2] = P[v + 2];
    }
    i++;
  }
  return out;
}

/**
 * Cascas que se atravessam (de partes diferentes ou da mesma), depois do conserto
 * "de mentira". cascasG: [{ V, tris (Uint32Array, índices em V), min, max, nome }].
 */
export function acharCruzamentos(cascasG, { orcamento = 3e6 } = {}) {
  const pares = [];
  let gasto = 0, completo = true;
  const tri = (C, t) => [0, 1, 2].map((k) => { const v = C.tris[t * 3 + k] * 3; return [C.V[v], C.V[v + 1], C.V[v + 2]]; });
  for (let i = 0; i < cascasG.length && completo; i++) {
    for (let j = i + 1; j < cascasG.length && completo; j++) {
      const A = cascasG[i], B = cascasG[j];
      if (![0, 1, 2].every((e) => A.min[e] <= B.max[e] && B.min[e] <= A.max[e])) continue;
      const [peq, gde] = A.tris.length <= B.tris.length ? [A, B] : [B, A];
      if (!gde.grade) gde.grade = new GradeDeTriangulos(gde.tris, (v, e) => gde.V[v * 3 + e]);
      const g = gde.grade;
      gasto += gde.tris.length / 30;
      let achou = null;
      for (let t = 0; t < peq.tris.length / 3 && !achou; t++) {
        const X = tri(peq, t);
        const lo = [0, 1, 2].map((e) => Math.min(X[0][e], X[1][e], X[2][e]));
        const hi = [0, 1, 2].map((e) => Math.max(X[0][e], X[1][e], X[2][e]));
        if ([0, 1, 2].some((e) => hi[e] < gde.min[e] || lo[e] > gde.max[e])) continue;
        gasto++;
        const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
        const r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
        g.perto(c[0], c[1], c[2], r, (s) => {
          if (achou) return;
          if (triangulosCruzam(X, tri(gde, s))) achou = [(X[0][0] + X[1][0] + X[2][0]) / 3, (X[0][1] + X[1][1] + X[2][1]) / 3, (X[0][2] + X[1][2] + X[2][2]) / 3];
        });
      }
      if (achou) pares.push({ a: i, b: j, ponto: achou });
      if (gasto > orcamento) completo = false;
    }
  }
  return { pares, completo };
}

/**
 * Diagnóstico completo do modelo. Devolve um objeto simples (vai do worker para a tela):
 *   total:   contagens somadas (furos, viradas, avesso, sujeira, leques, soldados,
 *            achatados, repetidos, oca, emendas, cruzamentos…)
 *   pecas:   por unidade: { nome, partes, relatorio }
 *   emendas: [{ nomes }]   cruzamentos: [{ nomes, ponto }]
 *   marcas:  Float32Arrays para a tela (furos, furosGrandes, leques: segmentos;
 *            viradas, sujeira, oca: triângulos; cruzamentos: pontos)
 *   problemas: algo que vale consertar; bambuPedeReparo: borda aberta, leque ou face virada
 */
export function diagnosticar(malha, { earcut, itens = ITENS_PADRAO, aoProgresso = null } = {}) {
  const proposta = proporPartes(malha);
  const partes = todasAsPartes(malha);
  const emendas = acharEmendas(malha, partes);
  const { unidades, grupos } = planejarUnidades(malha, itens, partes, emendas);
  const nomeDa = (k) => {
    const { parte, objeto } = partes[k];
    return objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
  };
  const total = {
    furos: 0, furosGrandes: 0, maiorFuro: 0, viradas: 0, avesso: 0, sujeira: 0, sujeiraTriangulos: 0,
    leques: 0, soldados: 0, achatados: 0, repetidos: 0, oca: 0, emendas: 0, pedacosCosturados: 0, folhas: 0,
    partesGrupos: proposta.grupos.length, partesPecas: proposta.grupos.reduce((s, g) => s + g.objetos.length, 0),
    cruzamentos: 0, cruzamentosCompleto: true, triangulos: malha.indices.length / 3,
  };
  const pecas = [];
  const segFuros = [], segGrandes = [], segLeques = [];
  const viradas = new Set(), sujeira = new Set(), oca = new Set(), folhas = new Set();
  const cascasG = [];
  unidades.forEach((u, i) => {
    if (aoProgresso) aoProgresso(i / Math.max(1, unidades.length));
    const r = consertarUnidade(malha, u, itens, partes, { earcut, comMarcas: true });
    const rel = r.relatorio;
    for (const ch of ['furos', 'furosGrandes', 'viradas', 'avesso', 'sujeira', 'sujeiraTriangulos', 'leques', 'soldados', 'achatados', 'repetidos', 'oca', 'folhas']) total[ch] += rel[ch];
    total.maiorFuro = Math.max(total.maiorFuro, rel.maiorFuro);
    // (a solda de pedaços costurados é a própria costura: não conta como "pontos repetidos")
    if (u.partes.length > 1) total.soldados -= rel.soldados;
    pecas.push({ nome: nomeDa(u.alvo), partes: u.partes.map(nomeDa), relatorio: { ...rel, tampas: undefined } });
    const m = r.marcas;
    for (const f of m.furos) (f.grande ? segGrandes : segFuros).push(f.segmentos);
    if (m.leques.length) segLeques.push(Float64Array.from(m.leques));
    for (const t of m.viradas) if (t >= 0) viradas.add(t);
    for (const t of m.sujeira) if (t >= 0) sujeira.add(t);
    for (const t of m.oca) if (t >= 0) oca.add(t);
    for (const t of m.folhas) if (t >= 0) folhas.add(t);
    // cascas do resultado (para os cruzamentos), sem as minúsculas
    const { lista } = cascas(r.local);
    for (const c of lista) {
      if (c.tris.length < 12 || ehSujeira(c)) continue;
      const tris = new Uint32Array(c.tris.length * 3);
      c.tris.forEach((t, j) => { tris[j * 3] = r.local.T[t * 3]; tris[j * 3 + 1] = r.local.T[t * 3 + 1]; tris[j * 3 + 2] = r.local.T[t * 3 + 2]; });
      cascasG.push({ V: r.local.V, tris, min: c.min, max: c.max, nome: nomeDa(u.alvo) });
    }
  });
  total.emendas = grupos.length;
  total.pedacosCosturados = grupos.reduce((s, g) => s + g.length, 0);
  const cz = acharCruzamentos(cascasG);
  total.cruzamentos = cz.pares.length;
  total.cruzamentosCompleto = cz.completo;
  const juntar = (lista) => {
    let n = 0;
    for (const a of lista) n += a.length;
    const out = new Float32Array(n);
    let o = 0;
    for (const a of lista) { out.set(a, o); o += a.length; }
    return out;
  };
  const marcas = {
    furos: juntar(segFuros),
    furosGrandes: juntar(segGrandes),
    leques: juntar(segLeques),
    viradas: posicoesDosTriangulos(malha, viradas),
    sujeira: posicoesDosTriangulos(malha, sujeira),
    oca: posicoesDosTriangulos(malha, oca),
    folhas: posicoesDosTriangulos(malha, folhas),
    cruzamentos: Float32Array.from(cz.pares.flatMap((p) => p.ponto)),
  };
  const problemas = total.furos + total.viradas + total.avesso + total.sujeira + total.leques + total.oca + total.emendas + total.folhas + total.partesGrupos > 0;
  return {
    total,
    pecas,
    emendas: grupos.map((g) => ({ nomes: g.map(nomeDa) })),
    // proposta de partes (1.11b): cada grupo com as peças (índice e nome) e os fragmentos
    partes: proposta.grupos.map((g) => ({
      objetos: g.objetos.map((io) => ({ io, nome: malha.objetos[io].nome, fragmento: g.fragmentos.some(([f]) => f === io) })),
    })),
    cruzamentos: cz.pares.map((p) => ({ nomes: [cascasG[p.a].nome, cascasG[p.b].nome], ponto: p.ponto })),
    marcas,
    problemas,
    bambuPedeReparo: total.furos + total.leques + total.viradas + total.avesso + total.folhas > 0,
  };
}

/** Buffers das marcas (para devolver do worker sem copiar). */
export function transferiveisDoDiagnostico(d) {
  return d ? Object.values(d.marcas).map((a) => a.buffer) : [];
}

/**
 * Frases do resumo, em português simples ("14 furos, 2 mil faces viradas…").
 * Devolve [{ chave, texto, n }] só dos itens que apareceram.
 */
export function frasesDoResumo(total) {
  const mil = (n) => (n >= 2000 ? `${Math.round(n / 1000).toLocaleString('pt-BR')} mil` : n.toLocaleString('pt-BR'));
  const s = (n, um, varios) => `${mil(n)} ${n === 1 ? um : varios}`;
  const l = [];
  if (total.emendas) l.push({ chave: 'costurar', n: total.pedacosCosturados, texto: `${total.pedacosCosturados} pedaços cortados no lugar errado (viram ${total.emendas === 1 ? 'uma peça' : `${total.emendas} peças`})` });
  if (total.partesGrupos) l.push({ chave: 'partes', n: total.partesPecas, texto: `${total.partesPecas} peças que se encostam ou se atravessam (viram ${total.partesGrupos === 1 ? 'um objeto' : `${total.partesGrupos} objetos`} com partes)` });
  if (total.folhas) l.push({ chave: 'folhas', n: total.folhas, texto: s(total.folhas, 'superfície sem espessura (folha)', 'superfícies sem espessura (folhas)') });
  if (total.furos) l.push({ chave: 'furos', n: total.furos, texto: s(total.furos, 'furo', 'furos') + (total.furosGrandes ? ` (${total.furosGrandes} ${total.furosGrandes === 1 ? 'grande' : 'grandes'})` : '') });
  if (total.viradas) l.push({ chave: 'virar', n: total.viradas, texto: s(total.viradas, 'face virada', 'faces viradas') });
  if (total.avesso) l.push({ chave: 'virar', n: total.avesso, texto: s(total.avesso, 'peça do avesso', 'peças do avesso') });
  if (total.leques) l.push({ chave: 'leques', n: total.leques, texto: s(total.leques, 'aresta em leque', 'arestas em leque') });
  if (total.oca) l.push({ chave: 'macica', n: total.oca, texto: total.oca === 1 ? 'peça oca (parede por dentro)' : `${total.oca} paredes por dentro (peça oca)` });
  if (total.sujeira) l.push({ chave: 'sujeira', n: total.sujeira, texto: s(total.sujeira, 'sujeira solta', 'sujeiras soltas') });
  if (total.soldados) l.push({ chave: 'soldar', n: total.soldados, texto: s(total.soldados, 'ponto repetido', 'pontos repetidos') });
  if (total.achatados + total.repetidos) l.push({ chave: 'limpar', n: total.achatados + total.repetidos, texto: s(total.achatados + total.repetidos, 'triângulo achatado ou repetido', 'triângulos achatados ou repetidos') });
  if (total.cruzamentos) l.push({ chave: 'cruzamentos', n: total.cruzamentos, texto: s(total.cruzamentos, 'par de partes se atravessando', 'pares de partes se atravessando') });
  return l;
}
