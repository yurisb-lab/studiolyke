// Proposta de partes (etapa 1.11b): o gerador (Meshy, Tripo) entrega o modelo picado
// em muitos objetos. Peças que se encostam, se atravessam ou ficam uma dentro da outra
// viram PARTES de um objeto só (como "montar" no Bambu Studio): o olho continua uma
// parte separada (com o filamento dele), mas anda junto com a cabeça. Fragmentos
// abertos e pequenos (um pedaço de pele solto) não são peça: vão para a parte vizinha
// (a cor deles vira pintura).
// A proposta é refeita sempre do mesmo jeito a partir da malha (a receita só guarda as
// peças que o Yuri tirou da proposta).

import { GradeDeTriangulos, triangulosCruzam } from './membrana.js';
import { distanciaPontoTriangulo } from './selecao.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { atualizarResumo } from '../../base/pintura.js';
import { arestas } from './reparo.js';
import { juntar } from '../../base/mesa/organizar.js';
import { folha, trocarCores, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';

export const ENCOSTA = 0.05; // mm: mais perto que isso, as peças se encostam
const FRAGMENTO = { fracao: 0.05, lado: 3 }; // aberto e menor que 5 % do vizinho (ou de até 3 mm)

/** Caixa e triângulos de cada objeto. */
function objetosDaMalha(malha) {
  const P = malha.posicoes, I = malha.indices;
  return malha.objetos.map((o, io) => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      for (let k = 0; k < 3; k++) {
        const v = I[t * 3 + k] * 3;
        for (let e = 0; e < 3; e++) { const x = P[v + e]; if (x < min[e]) min[e] = x; if (x > max[e]) max[e] = x; }
      }
    }
    return { io, nome: o.nome, min, max, n: o.numTriangulos, ini: o.primeiroTriangulo, lado: Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) };
  });
}

/** O objeto tem borda aberta? */
function aberto(malha, o) {
  const T = malha.indices.subarray(o.primeiroTriangulo * 3, (o.primeiroTriangulo + o.numTriangulos) * 3);
  const A = arestas(T);
  for (let e = 0; e < A.nE; e++) if (A.cont[e] === 1) return true;
  return false;
}

/**
 * Como duas peças se relacionam: 'atravessa', 'encosta', 'dentro' ou null.
 * gde: a maior (com a grade); peq: a menor.
 */
function relacao(malha, gde, peq, grade, orcamento) {
  const P = malha.posicoes, I = malha.indices;
  const tri = (t) => [0, 1, 2].map((k) => { const v = I[t * 3 + k] * 3; return [P[v], P[v + 1], P[v + 2]]; });
  const pos = (v, e) => P[v * 3 + e];
  let encosta = false, atravessa = false;
  const r2 = ENCOSTA * ENCOSTA;
  for (let t = peq.ini; t < peq.ini + peq.n && !atravessa; t++) {
    if (orcamento.gasto > orcamento.limite) return null;
    orcamento.gasto++;
    const X = tri(t);
    const lo = [0, 1, 2].map((e) => Math.min(X[0][e], X[1][e], X[2][e]) - ENCOSTA);
    const hi = [0, 1, 2].map((e) => Math.max(X[0][e], X[1][e], X[2][e]) + ENCOSTA);
    if ([0, 1, 2].some((e) => hi[e] < gde.min[e] || lo[e] > gde.max[e])) continue;
    const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    grade.perto(c[0], c[1], c[2], r, (s) => {
      if (atravessa) return;
      orcamento.gasto += 0.2;
      const Y = tri(s + gde.ini);
      if (triangulosCruzam(X, Y)) { atravessa = true; return; }
      if (!encosta) {
        for (const p of X) {
          if (distanciaPontoTriangulo(p, ...Y[0], ...Y[1], ...Y[2]) <= r2) { encosta = true; break; }
        }
      }
    });
  }
  if (atravessa) return 'atravessa';
  if (encosta) return 'encosta';
  // inteira dentro (a caixa dentro da caixa e um ponto dentro pela paridade do raio)
  if (![0, 1, 2].every((e) => peq.min[e] >= gde.min[e] && peq.max[e] <= gde.max[e])) return null;
  const v = I[peq.ini * 3] * 3;
  const p = [P[v], P[v + 1], P[v + 2]];
  const longe = gde.lado * 2 + 1;
  const q = [p[0] + 0.5773 * longe, p[1] + 0.5774 * longe, p[2] + 0.5772 * longe];
  let n = 0;
  grade.segmento((u, e) => pos(u, e), p, q, -1, () => { n++; });
  return n & 1 ? 'dentro' : null;
}

/**
 * Proposta de partes da malha. Devolve:
 *   grupos: [{ objetos: [io…] (a maior primeiro), fragmentos: [[io, vizinho]…], nomes }]
 *   pares:  [{ a, b, relacao }]   completo: false se o orçamento acabou (modelo enorme)
 */
export function proporPartes(malha, { limite = 4e6 } = {}) {
  const obs = objetosDaMalha(malha);
  const orcamento = { gasto: 0, limite };
  const grades = new Map();
  const gradeDe = (o) => {
    if (!grades.has(o.io)) {
      const tris = malha.indices.subarray(o.ini * 3, (o.ini + o.n) * 3);
      grades.set(o.io, new GradeDeTriangulos(tris, (v, e) => malha.posicoes[v * 3 + e]));
    }
    return grades.get(o.io);
  };
  const pares = [];
  let completo = true;
  for (let i = 0; i < obs.length && completo; i++) {
    for (let j = i + 1; j < obs.length; j++) {
      const A = obs[i], B = obs[j];
      if (![0, 1, 2].every((e) => A.min[e] <= B.max[e] + ENCOSTA && B.min[e] <= A.max[e] + ENCOSTA)) continue;
      const [peq, gde] = A.n <= B.n ? [A, B] : [B, A];
      // a grade guarda os triângulos pelo índice dentro do objeto (o "s + gde.ini" acima)
      const r = relacao(malha, gde, peq, gradeDe(gde), orcamento);
      if (orcamento.gasto > orcamento.limite) { completo = false; break; }
      if (r) pares.push({ a: A.io, b: B.io, relacao: r });
    }
  }
  // grupos (união)
  const pai = obs.map((_, i) => i);
  const achar = (x) => { while (pai[x] !== x) { pai[x] = pai[pai[x]]; x = pai[x]; } return x; };
  for (const p of pares) pai[achar(p.a)] = achar(p.b);
  const porRaiz = new Map();
  for (const o of obs) {
    const r = achar(o.io);
    if (!porRaiz.has(r)) porRaiz.set(r, []);
    porRaiz.get(r).push(o.io);
  }
  const grupos = [];
  for (const membros of porRaiz.values()) {
    if (membros.length < 2) continue;
    membros.sort((a, b) => obs[b].n - obs[a].n || a - b);
    // fragmentos: abertos e pequenos perto do vizinho (de uma parte só)
    const fragmentos = [];
    for (const io of membros.slice(1)) {
      const o = obs[io];
      const vizinhos = pares.filter((p) => p.a === io || p.b === io).map((p) => (p.a === io ? p.b : p.a))
        .filter((x) => x !== io && obs[x].n > o.n);
      if (!vizinhos.length || malha.objetos[io].partes.length > 1) continue;
      const viz = vizinhos.sort((a, b) => obs[b].n - obs[a].n)[0];
      const pequeno = o.n < obs[viz].n * FRAGMENTO.fracao || o.lado <= FRAGMENTO.lado;
      if (pequeno && aberto(malha, malha.objetos[io])) fragmentos.push([io, viz]);
    }
    grupos.push({ objetos: membros, fragmentos, nomes: membros.map((io) => malha.objetos[io].nome) });
  }
  return { grupos, pares, completo };
}

/**
 * Aplica a proposta (menos as peças em "fora"): cada grupo vira um objeto com partes;
 * cada fragmento entra na parte do vizinho. Devolve { juntados, objetosAntes, objetosDepois, fragmentos }.
 */
export function aplicarPartes(malha, proposta, fora = []) {
  const tirar = new Set(fora);
  const antes = malha.objetos.length;
  // etiqueta: para achar cada peça depois de cada "juntar" (os índices mudam)
  malha.objetos.forEach((o, io) => { o._etiqueta = io; });
  const indiceDe = (io) => malha.objetos.findIndex((o) => o._etiqueta === io);
  let juntados = 0, nFrag = 0;
  for (const g of proposta.grupos) {
    const membros = g.objetos.filter((io) => !tirar.has(io));
    if (membros.length < 2) continue;
    const frag = new Map(g.fragmentos.filter(([io, viz]) => !tirar.has(io) && membros.includes(viz)).map(([io, viz]) => [io, viz]));
    // ordem: cada peça seguida dos fragmentos dela (para virarem a mesma parte)
    const ordem = [];
    for (const io of membros) {
      if (frag.has(io)) continue;
      ordem.push(io);
      const filhos = [...frag].filter(([, viz]) => viz === io).map(([f]) => f);
      ordem.push(...filhos);
    }
    // fragmento cujo vizinho também é fragmento: vai sozinho como parte
    for (const io of frag.keys()) if (!ordem.includes(io)) { ordem.push(io); frag.delete(io); }
    const lista = ordem.map(indiceDe);
    if (lista.some((x) => x < 0)) continue;
    for (const io of ordem) for (const pt of malha.objetos[indiceDe(io)].partes) pt._etiquetaParte = io;
    const r = juntar(malha, lista);
    juntados++;
    // funde cada fragmento na parte de antes dele
    const o = malha.objetos[r.objeto];
    const partes = [];
    const cor = malha.pinturaCor;
    for (const pt of o.partes) {
      const anterior = partes[partes.length - 1];
      if (anterior && frag.has(pt._etiquetaParte)) {
        recolorir(malha, pt, filamentoDaParte(pt, o), filamentoDaParte(anterior, o), cor);
        anterior.numTriangulos += pt.numTriangulos;
        anterior.numVertices = 0;
        anterior.primeiroVertice = 0;
        nFrag++;
        continue;
      }
      partes.push(pt);
    }
    for (const pt of partes) delete pt._etiquetaParte;
    o.partes = partes;
  }
  for (const o of malha.objetos) { delete o._etiqueta; for (const pt of o.partes) delete pt._etiquetaParte; }
  if (malha.pinturaCor && nFrag) atualizarResumo(malha);
  if (malha.arquivo3mf && juntados) malha.arquivo3mf.ordemPreservada = false;
  return { juntados, objetosAntes: antes, objetosDepois: malha.objetos.length, fragmentos: nFrag };
}

/** Triângulos de um fragmento de outro filamento: a cor dele vira pintura na parte nova. */
function recolorir(malha, pt, filDe, filPara, cor) {
  if (filDe === filPara || filDe > ESTADO_MAXIMO) return;
  if (!malha.pinturaCor) {
    const n = malha.indices.length / 3;
    malha.pinturaCor = { codigos: new Uint8Array(0), inicio: new Uint32Array(n + 1), resumo: null };
  }
  const c = malha.pinturaCor;
  const mapa = new Array(ESTADO_MAXIMO + 1).fill(null);
  mapa[0] = filDe;
  const pedacos = [];
  let total = 0;
  const n = malha.indices.length / 3;
  for (let t = 0; t < n; t++) {
    let cod = c.codigos.subarray(c.inicio[t], c.inicio[t + 1]);
    if (t >= pt.primeiroTriangulo && t < pt.primeiroTriangulo + pt.numTriangulos) {
      cod = cod.length ? Uint8Array.from(trocarCores(cod, 0, cod.length, mapa) || cod) : Uint8Array.from(folha(filDe));
    }
    pedacos.push(cod);
    total += cod.length;
  }
  const codigos = new Uint8Array(total), inicio = new Uint32Array(n + 1);
  let k = 0;
  pedacos.forEach((p, t) => { inicio[t] = k; codigos.set(p, k); k += p.length; });
  inicio[n] = k;
  malha.pinturaCor = { codigos, inicio, resumo: null };
}
