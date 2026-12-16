// Operação: corte por plano (etapa 1.7).
//
// Um ou mais planos dividem as peças. Cada parte cortada é fechada por uma tampa
// plana (a mesma membrana do recorte pela cor, js/oficina/nucleo/membrana.js), na cor do
// filamento da parte. A pintura do Bambu continua: os triângulos que o plano não
// corta ficam como estão (com a árvore da pintura), os cortados guardam a cor, e
// os da pintura fina viram os pedaços reais antes (o corte segue o desenho).
//
// Receita: { planos: [{ origem, normal }], objetos: [índices] | null, posicao,
//            pino: null | { diametro, comprimento, quantos, folga }, nome, descartar }
//   objetos:   só estes objetos (null = todos que o plano atravessa)
//   posicao:   'deitada' (cada parte deita pela face cortada, lado a lado) ou 'no-lugar'
//   pino:      furos nas duas faces + pinos soltos (impressos deitados), com folga,
//              chanfro na entrada e reservatório de cola. Só onde cabe com parede.
//   descartar: '+' joga fora o lado de cima (usado pelo "pôr de pé")
// Operação pesada: roda no worker, sem volta rápida; o histórico guarda a receita.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { LevarCores } from '../../base/cor-suave.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { corSimples, atualizarResumo } from '../../base/pintura.js';
import { analisar, folha } from '../../base/io/pintura-bambu.js';
import { criarContexto } from '../nucleo/selecao.js';
import { membranaPlanaComFuros, baseDoPlano, poligonoSimples } from '../nucleo/membrana.js';
import { ArrayCrescente } from '../../base/malha.js';
import { multiplicar } from '../../base/io/3mf.js';
import { biblioteca } from '../../base/bibliotecas.js';
import { IMPRESSORA } from '../../config.js';
import { planoDe, caixaDeObjetos, eixoDaNormal } from '../nucleo/corte.js';
import { ErroRecorte, novoTrabalho, coord, criarVertice, triangulosDaParte, rotacaoParaBaixo } from './recortar.js';

export const FOLGA = 0.15; // mm por lado (perfil eSUN PLA+)
export const PAREDE = 1.2; // mm de parede mínima em volta do furo
export const COLA = 0.4; // mm de reservatório de cola no fundo de cada furo
export const CHANFRO = 0.4; // mm de chanfro na entrada do furo e nas pontas do pino
export const PINO_PADRAO = Object.freeze({ diametro: 5, comprimento: 12, quantos: 'auto', folga: FOLGA });
export const DIAMETRO_MINIMO = 3;

const TOL = 1e-4; // mm: vértice a menos disso do plano conta como em cima dele
const TOLERANCIAS_TAMPA = [0, 0.02, 0.05, 0.1, 0.2, 0.4]; // mm
const AREA_MIUDA = 0.05; // mm²: laço menor que isso ganha tampinha própria
const AFASTAMENTO = 6; // mm entre as peças deitadas
const K = 2 ** 26; // chave de um lado (a, b) = a * K + b
const AJUSTES = [0, 0.013, -0.017, 0.031]; // se a tampa não fechar, o plano anda um tiquinho
const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Erro que pode sumir com o plano um tiquinho deslocado (tampa que não fechou). */
class ErroTampa extends Error {}

export const cortar = {
  tipo: 'cortar',
  editavel: true,
  pesada: true,
  limpaSelecao: true,

  rotulo(p) {
    const n = (p.planos || []).length;
    const onde = p.nome || (n > 1 ? `em ${n} planos` : 'a peça');
    return `Cortar ${onde}${p.pino ? ', com pino' : ''}${p.posicao === 'no-lugar' ? ', no lugar' : ''}`;
  },

  aplicar(malha, p) {
    const info = cortarComPlanos(malha, p);
    return { volta: null, tela: 'refazer', info };
  },
};

/** Nome curto de um plano ("Z = 40 mm" quando alinhado a um eixo). */
export function nomeDoPlano(plano, caixa) {
  const e = eixoDaNormal(plano.normal);
  if (e && caixa) {
    const i = 'xyz'.indexOf(e);
    return `em ${e.toUpperCase()} = ${fmt(plano.origem[i] - caixa.min[i])} mm`;
  }
  return 'inclinado';
}

// ---------------------------------------------------------------------------

/**
 * Corta a malha com os planos da receita (em sequência) e deita/arruma as partes.
 * Muda a malha só no fim (se der erro no meio, ela fica como estava).
 * Devolve { pecas: [{ nome, filamento, triangulos, deitada }], pinos, avisos }.
 */
export function cortarComPlanos(malha, p) {
  const planos = (p.planos || []).map(planoDe);
  if (!planos.length) throw new ErroRecorte('Escolha onde cortar.');
  const posicao = p.posicao === 'no-lugar' ? 'no-lugar' : 'deitada';
  const pino = p.pino ? { ...PINO_PADRAO, ...p.pino } : null;
  const m = copiaRasa(malha);
  const alvo = p.objetos ? new Set(p.objetos) : null;
  m.objetos.forEach((o, i) => { o._origem = i; });
  const caixasOrig = m.objetos.map((_, i) => caixaDeObjetos(m, [i]));
  const nomesOrig = m.objetos.map((o) => o.nome);
  const avisos = [];
  let cortados = 0, pinos = 0;
  for (const plano of planos) {
    const r = cortarMalha(m, plano, {
      alvo: (o) => !alvo || alvo.has(o._origem),
      pino,
      descartar: p.descartar || null,
    });
    cortados += r.cortados;
    pinos += r.pinos;
    for (const a of r.avisos) if (!avisos.includes(a)) avisos.push(a);
  }
  if (!cortados) throw new ErroRecorte('O plano não atravessa a peça: não há nada para cortar. Mova o plano para dentro dela.');
  const pecas = posicionar(m, posicao, caixasOrig, nomesOrig, planos, p.descartar ? null : 'nomear');
  for (const k of ['posicoes', 'indices', 'objetos', 'placas', 'pinturaCor', 'pinturaOutros', 'corSuave']) malha[k] = m[k];
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  if (malha.pinturaCor) atualizarResumo(malha);
  if (pino && !pinos) avisos.push('Não coube nenhum pino: a seção é pequena ou fina demais (precisa de 1,2 mm de parede em volta do furo).');
  return { pecas, pinos, avisos };
}

function copiaRasa(malha) {
  return {
    ...malha,
    objetos: malha.objetos.map((o) => ({ ...o, partes: o.partes.map((x) => ({ ...x })) })),
    placas: malha.placas.map((pl) => ({ ...pl, objetos: [...pl.objetos] })),
  };
}

function cortarMalha(m, plano, opcoes) {
  let ultimo = null;
  for (const aj of AJUSTES) {
    try {
      return cortarUmaVez(m, aj ? { ...plano, off: plano.off + aj } : plano, opcoes);
    } catch (e) {
      if (!(e instanceof ErroTampa)) throw e;
      ultimo = e;
    }
  }
  throw new ErroRecorte(ultimo.message);
}

// ---------------------------------------------------------------------------
// um plano

function cortarUmaVez(m, plano, { alvo, pino, descartar }) {
  const { n, off } = plano;
  const earcut = biblioteca('earcut');
  const trab = novoTrabalho(m);
  const P = m.posicoes, idx = m.indices, nV0 = trab.nV0;
  const dist0 = new Float64Array(nV0);
  for (let v = 0; v < nV0; v++) dist0[v] = P[v * 3] * n[0] + P[v * 3 + 1] * n[1] + P[v * 3 + 2] * n[2] - off;
  const dv = (v) => (v < nV0 ? dist0[v] : coord(trab, v, 0) * n[0] + coord(trab, v, 1) * n[1] + coord(trab, v, 2) * n[2] - off);
  const sg = (v) => { const d = dv(v); return d > TOL ? 1 : d < -TOL ? -1 : 0; };
  const geo = { plano, n, off, base: baseDoPlano(n), dv, sg };
  const partes = todasAsPartes(m);
  const porParte = new Array(partes.length).fill(null);
  const cortado = new Uint8Array(m.objetos.length);
  const comum = { ctx: null, earcut, pino, avisos: [], pinos: [] };

  partes.forEach(({ parte, objeto, indiceObjeto }, k) => {
    porParte[k] = { lado: ladoDaParte(parte, idx, dv, sg) };
    if (porParte[k].lado === 'ambos' && alvo(objeto)) cortado[indiceObjeto] = 1;
  });
  let cortados = 0;
  partes.forEach(({ indiceObjeto }, k) => {
    if (!cortado[indiceObjeto]) return;
    if (porParte[k].lado === 'ambos') porParte[k] = cortarParte(trab, geo, partes, k, comum);
  });
  for (const c of cortado) cortados += c;
  if (!cortados) return { cortados: 0, pinos: 0, avisos: [] };
  montarResultado(m, trab, porParte, cortado, comum.pinos, descartar);
  return { cortados, pinos: comum.pinos.length, avisos: comum.avisos };
}

/** '+', '−' ou 'ambos' (modificadores e partes negativas vão inteiros para o lado do centro). */
function ladoDaParte(parte, idx, dv, sg) {
  const t0 = parte.primeiroTriangulo, t1 = t0 + parte.numTriangulos;
  if (parte.subtipo && parte.subtipo !== 'normal_part') {
    let s = 0, c = 0;
    for (let k = t0 * 3; k < t1 * 3; k++) { s += dv(idx[k]); c++; }
    return c && s / c > 0 ? '+' : '-';
  }
  let pos = false, neg = false;
  for (let k = t0 * 3; k < t1 * 3 && !(pos && neg); k++) {
    const s = sg(idx[k]);
    if (s > 0) pos = true;
    else if (s < 0) neg = true;
  }
  return pos && neg ? 'ambos' : pos ? '+' : '-';
}

function novoLado(n) {
  const T = new ArrayCrescente(Uint32Array, n * 3 + 64);
  const O = new ArrayCrescente(Int32Array, n + 64);
  const E = new ArrayCrescente(Uint8Array, n + 64);
  return {
    T, O, E,
    push(a, b, c, o, e) { T.push3(a, b, c); O.push1(o); E.push1(e); },
    get n() { return O.tamanho; },
  };
}

/**
 * Corta uma parte: os dois lados, as tampas (com os furos dos pinos) e os pinos.
 * Devolve { lado: 'ambos', menos, mais, areaMenos, areaMais }.
 */
function cortarParte(trab, geo, partes, k, comum) {
  const m = trab.malha;
  const { parte, objeto } = partes[k];
  const nome = objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
  const cor = m.pinturaCor;
  const idx = m.indices;
  const { dv, sg, n } = geo;
  const t0 = parte.primeiroTriangulo, t1 = t0 + parte.numTriangulos;
  const cruza = (t) => {
    let p = false, q = false;
    for (let e = 0; e < 3; e++) { const s = sg(idx[t * 3 + e]); if (s > 0) p = true; else if (s < 0) q = true; }
    return p && q;
  };

  // 1. a pintura fina cortada vira os pedaços reais (o corte segue o desenho)
  let L, O = null, E = null;
  let finos = null;
  if (cor) for (let t = t0; t < t1; t++) if (cruza(t) && corSimples(cor, t) === -1) (finos || (finos = [])).push(t);
  if (finos) {
    if (!comum.ctx) comum.ctx = criarContexto(m);
    const mascara = new Uint8Array(idx.length / 3);
    for (const t of finos) mascara[t] = 1;
    const w = triangulosDaParte(trab, comum.ctx, mascara, k);
    L = w.L; O = w.orig; E = w.est;
  } else {
    L = idx.subarray(t0 * 3, t1 * 3);
  }
  const nL = L.length / 3;
  const origDe = (i) => (O ? O[i] : t0 + i);
  const estDe = (i) => (E ? E[i] : 0);
  const corDe = (i) => {
    const o = origDe(i);
    if (o < 0) return estDe(i);
    if (!cor) return 0;
    const s = corSimples(cor, o);
    if (s >= 0) return s;
    if (s === -1) return analisar(cor.codigos, cor.inicio[o], cor.inicio[o + 1]).dominante;
    return 0;
  };
  const pos = (v, e) => coord(trab, v, e);
  const normalDot = (a, b, c) => {
    const ux = pos(b, 0) - pos(a, 0), uy = pos(b, 1) - pos(a, 1), uz = pos(b, 2) - pos(a, 2);
    const vx = pos(c, 0) - pos(a, 0), vy = pos(c, 1) - pos(a, 1), vz = pos(c, 2) - pos(a, 2);
    return (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  };
  let vol = 0;
  for (let i = 0; i < nL; i++) {
    const a = L[i * 3], b = L[i * 3 + 1], c = L[i * 3 + 2];
    vol += pos(a, 0) * (pos(b, 1) * pos(c, 2) - pos(b, 2) * pos(c, 1)) - pos(a, 1) * (pos(b, 0) * pos(c, 2) - pos(b, 2) * pos(c, 0)) + pos(a, 2) * (pos(b, 0) * pos(c, 1) - pos(b, 1) * pos(c, 0));
  }
  const sinal = vol < 0 ? -1 : 1; // malha "do avesso" (STL com as normais para dentro)

  // 2. os dois lados (triângulos cortados viram 1 + 2 triângulos, sem "T")
  const menos = novoLado(nL), mais = novoLado(nL);
  const inter = new Map();
  const noLado = (a, b) => {
    const lo = a < b ? a : b, hi = a < b ? b : a;
    const chave = lo * K + hi;
    let v = inter.get(chave);
    if (v === undefined) {
      const dl = dv(lo), dh = dv(hi);
      const t = dl / (dl - dh);
      v = criarVertice(trab, pos(lo, 0) + (pos(hi, 0) - pos(lo, 0)) * t, pos(lo, 1) + (pos(hi, 1) - pos(lo, 1)) * t, pos(lo, 2) + (pos(hi, 2) - pos(lo, 2)) * t, false);
      inter.set(chave, v);
    }
    return v;
  };
  const V = [0, 0, 0], S = [0, 0, 0];
  for (let i = 0; i < nL; i++) {
    V[0] = L[i * 3]; V[1] = L[i * 3 + 1]; V[2] = L[i * 3 + 2];
    S[0] = sg(V[0]); S[1] = sg(V[1]); S[2] = sg(V[2]);
    const p = S[0] > 0 || S[1] > 0 || S[2] > 0, q = S[0] < 0 || S[1] < 0 || S[2] < 0;
    if (p !== q) { (p ? mais : menos).push(V[0], V[1], V[2], origDe(i), estDe(i)); continue; }
    if (!p) {
      // deitado em cima do plano: fica com o lado que ele "tampa"
      (normalDot(V[0], V[1], V[2]) * sinal > 0 ? menos : mais).push(V[0], V[1], V[2], origDe(i), estDe(i));
      continue;
    }
    const e = corDe(i);
    for (const [s, alvo] of [[1, mais], [-1, menos]]) {
      const poli = [];
      for (let a = 0; a < 3; a++) {
        const b = (a + 1) % 3;
        if (S[a] !== -s) poli.push(V[a]);
        if (S[a] * S[b] < 0) poli.push(noLado(V[a], V[b]));
      }
      for (let j = 1; j + 1 < poli.length; j++) alvo.push(poli[0], poli[j], poli[j + 1], -1, e);
    }
  }

  // 3. bordas do corte e regiões (contorno + furos)
  const regMenos = regioes(trab, geo, lacosDoLado(menos, dv, nome), nome);
  const regMais = regioes(trab, geo, lacosDoLado(mais, dv, nome), nome);

  // 4. pinos (os furos entram nas duas tampas)
  let pinos = [];
  if (comum.pino && regMenos.length && regMais.length) {
    pinos = escolherPinos(trab, geo, L, regMenos, regMais, comum.pino, nome, comum.avisos);
  }

  // 5. tampas e furos
  const areaMenos = tampar(trab, geo, menos, regMenos, pinos, -1, comum.earcut, nome);
  const areaMais = tampar(trab, geo, mais, regMais, pinos, 1, comum.earcut, nome);
  const fil = filamentoDaParte(parte, objeto);
  for (const pn of pinos) comum.pinos.push({ ...pn, lado: criarPino(trab, pn.D, pn.L), fil, objeto, nomeParte: nome });
  return { lado: 'ambos', menos, mais, areaMenos, areaMais };
}

/** Laços da borda do corte num lado (cada um no sentido da borda dos triângulos). */
function lacosDoLado(lado, dv, nome) {
  const T = lado.T.dados, nT = lado.n;
  const zero = (v) => Math.abs(dv(v)) <= TOL;
  const lados = new Set();
  for (let i = 0; i < nT; i++) {
    const a = T[i * 3], b = T[i * 3 + 1], c = T[i * 3 + 2];
    const za = zero(a), zb = zero(b), zc = zero(c);
    if (za + zb + zc < 2) continue;
    if (za && zb) lados.add(a * K + b);
    if (zb && zc) lados.add(b * K + c);
    if (zc && za) lados.add(c * K + a);
  }
  const saidas = new Map();
  let nb = 0;
  for (const chave of lados) {
    const a = Math.floor(chave / K), b = chave - a * K;
    if (lados.has(b * K + a)) continue;
    if (!saidas.has(a)) saidas.set(a, []);
    saidas.get(a).push(b);
    nb++;
  }
  const lacos = [];
  for (const [a0, lista] of saidas) {
    while (lista.length) {
      const laco = [a0];
      let atual = lista.pop();
      let guarda = 0;
      while (atual !== a0) {
        laco.push(atual);
        const prox = saidas.get(atual);
        if (!prox || !prox.length || ++guarda > nb) {
          throw new ErroRecorte(`A malha de "${nome}" tem furos perto do corte (não é fechada). Conserte a malha (por exemplo, no Bambu Studio) e tente de novo.`);
        }
        atual = prox.pop();
      }
      if (laco.length >= 3) lacos.push(laco);
    }
  }
  return lacos;
}

/** Laços em regiões { fora, furos } (cada laço já no sentido da tampa, com xy e área). */
function regioes(trab, geo, lacos, nome) {
  const { u, v } = geo.base;
  const L = lacos.map((ids0) => {
    const ids = ids0.slice().reverse();
    const xy = new Float64Array(ids.length * 2);
    const pts = new Float64Array(ids.length * 3);
    ids.forEach((id, i) => {
      const x = coord(trab, id, 0), y = coord(trab, id, 1), z = coord(trab, id, 2);
      pts[i * 3] = x; pts[i * 3 + 1] = y; pts[i * 3 + 2] = z;
      xy[i * 2] = x * u[0] + y * u[1] + z * u[2];
      xy[i * 2 + 1] = x * v[0] + y * v[1] + z * v[2];
    });
    let area = 0;
    const k = ids.length;
    for (let i = 0, j = k - 1; i < k; j = i++) area += (xy[j * 2] - xy[i * 2]) * (xy[j * 2 + 1] + xy[i * 2 + 1]);
    return { ids, xy, pts, area: area / 2 };
  });
  // laços minúsculos (malha com pontas soltas ou cascas sobrepostas): cada um ganha a
  // própria tampinha em leque, sem entrar na tampa grande
  const miudos = [];
  for (let i = L.length - 1; i >= 0; i--) {
    const a = Math.abs(L[i].area);
    if (a < AREA_MIUDA || (a < 1 && !poligonoSimples(L[i].xy))) miudos.push(...L.splice(i, 1));
  }
  L.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  const prof = new Int32Array(L.length);
  const pai = new Int32Array(L.length).fill(-1);
  for (let i = 0; i < L.length; i++) {
    for (let j = 0; j < i; j++) {
      if (Math.abs(L[j].area) <= Math.abs(L[i].area)) continue;
      if (dentro(L[j].xy, L[i].xy[0], L[i].xy[1])) {
        prof[i]++;
        if (pai[i] < 0 || Math.abs(L[j].area) < Math.abs(L[pai[i]].area)) pai[i] = j;
      }
    }
  }
  const regs = new Map();
  for (let i = 0; i < L.length; i++) if (prof[i] % 2 === 0) regs.set(i, { fora: L[i], furos: [] });
  for (let i = 0; i < L.length; i++) {
    if (prof[i] % 2 === 0) continue;
    const r = regs.get(pai[i]);
    if (!r) throw new ErroTampa(`Não consegui entender a seção de "${nome}".`);
    r.furos.push(L[i]);
  }
  const r = [...regs.values()];
  r.miudos = miudos;
  return r;
}

function dentro(xy, x, y) {
  let r = false;
  const n = xy.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = xy[i * 2], yi = xy[i * 2 + 1], xj = xy[j * 2], yj = xy[j * 2 + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}

const naRegiao = (r, x, y) => dentro(r.fora.xy, x, y) && !r.furos.some((f) => dentro(f.xy, x, y));

/** Distância do ponto às bordas da região (contorno e furos). */
function distanciaABorda(r, x, y) {
  let menor = Infinity;
  for (const l of [r.fora, ...r.furos]) {
    const xy = l.xy, k = xy.length / 2;
    for (let i = 0, j = k - 1; i < k; j = i++) {
      const ax = xy[j * 2], ay = xy[j * 2 + 1], bx = xy[i * 2], by = xy[i * 2 + 1];
      const ex = bx - ax, ey = by - ay;
      const ll = ex * ex + ey * ey;
      const t = ll > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / ll)) : 0;
      const d = Math.hypot(x - ax - ex * t, y - ay - ey * t);
      if (d < menor) menor = d;
    }
  }
  return menor;
}

/**
 * Tampa de um lado: membrana plana por região (furos da seção + furos dos pinos)
 * e, em cada pino, o furo (chanfro, parede e fundo). s = -1 (lado de baixo) ou +1.
 * Devolve a área da tampa (mm², sem os furos dos pinos).
 */
function tampar(trab, geo, lado, regs, pinos, s, earcut, nome) {
  const { n, off, base: { u, v } } = geo;
  let area = 0;
  for (const l of regs.miudos || []) {
    const k = l.ids.length;
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < k; i++) { cx += l.pts[i * 3]; cy += l.pts[i * 3 + 1]; cz += l.pts[i * 3 + 2]; }
    const c = criarVertice(trab, cx / k, cy / k, cz / k, false);
    for (let i = 0; i < k; i++) lado.push(l.ids[i], l.ids[(i + 1) % k], c, -1, 0);
  }
  for (const r of regs) {
    area += Math.abs(r.fora.area) - r.furos.reduce((a, f) => a + Math.abs(f.area), 0);
    const meus = pinos.filter((pn) => naRegiao(r, pn.x, pn.y));
    const aneis = meus.map((pn) => {
      // anel da entrada (com chanfro), no sentido contrário ao do contorno
      const S = segmentosDoFuro(pn.rh);
      const sentido = r.fora.area > 0 ? -1 : 1;
      const raio = pn.rh + CHANFRO;
      const c = [n[0] * off + u[0] * pn.x + v[0] * pn.y, n[1] * off + u[1] * pn.x + v[1] * pn.y, n[2] * off + u[2] * pn.x + v[2] * pn.y];
      const anel = (rr, prof) => {
        const ids = new Array(S);
        for (let k2 = 0; k2 < S; k2++) {
          const a = (sentido * 2 * Math.PI * k2) / S;
          const ca = Math.cos(a) * rr, sa = Math.sin(a) * rr;
          ids[k2] = criarVertice(trab,
            c[0] + u[0] * ca + v[0] * sa + n[0] * prof * s,
            c[1] + u[1] * ca + v[1] * sa + n[1] * prof * s,
            c[2] + u[2] * ca + v[2] * sa + n[2] * prof * s, false);
        }
        return ids;
      };
      const entrada = anel(raio, 0);
      const pts = new Float64Array(S * 3);
      entrada.forEach((id, i) => { pts[i * 3] = coord(trab, id, 0); pts[i * 3 + 1] = coord(trab, id, 1); pts[i * 3 + 2] = coord(trab, id, 2); });
      return { pn, entrada, pts, anel, c };
    });
    const lacos = [r.fora, ...r.furos];
    const ids = [...lacos.flatMap((l) => l.ids), ...aneis.flatMap((a) => a.entrada)];
    // sem simplificar primeiro; se a malha tiver dobrinhas que se cruzam (cascas
    // sobrepostas), simplifica a linha (os pontos tirados voltam em leque)
    const todos = [...lacos.map((l) => l.pts), ...aneis.map((a) => a.pts)];
    let mem = null;
    for (const tol of TOLERANCIAS_TAMPA) { mem = membranaPlanaComFuros(todos, earcut, n, tol); if (mem) break; }
    if (!mem) throw new ErroTampa(`Não consegui fechar o corte de "${nome}" (a seção é complicada demais neste ponto). Mova o plano um pouco e tente de novo.`);
    for (let i = 0; i < mem.tris.length; i += 3) lado.push(ids[mem.tris[i]], ids[mem.tris[i + 1]], ids[mem.tris[i + 2]], -1, 0);
    // furo: entrada -> fim do chanfro -> fundo (a tampa tem a borda entrada[i] -> entrada[i+1])
    for (const a of aneis) {
      const meio = a.anel(a.pn.rh, CHANFRO);
      const fundo = a.anel(a.pn.rh, a.pn.h);
      const S = a.entrada.length;
      for (const [A, B] of [[a.entrada, meio], [meio, fundo]]) {
        for (let k2 = 0; k2 < S; k2++) {
          const k3 = (k2 + 1) % S;
          lado.push(A[k3], A[k2], B[k2], -1, 0);
          lado.push(A[k3], B[k2], B[k3], -1, 0);
        }
      }
      const cf = criarVertice(trab, a.c[0] + n[0] * a.pn.h * s, a.c[1] + n[1] * a.pn.h * s, a.c[2] + n[2] * a.pn.h * s, false);
      for (let k2 = 0; k2 < S; k2++) lado.push(cf, fundo[(k2 + 1) % S], fundo[k2], -1, 0);
    }
  }
  return area;
}

const segmentosDoFuro = (r) => Math.max(24, Math.min(64, Math.round((2 * Math.PI * r) / 0.5)));

// ---------------------------------------------------------------------------
// pinos

/** Tamanhos a tentar: o pedido e, se não couber, menores (até Ø3 mm). */
function tamanhosDoPino(pino) {
  const D0 = Math.max(DIAMETRO_MINIMO, Number(pino.diametro) || PINO_PADRAO.diametro);
  const L0 = Math.max(2 * D0, Number(pino.comprimento) || PINO_PADRAO.comprimento);
  const r = [];
  for (let D = D0; D >= DIAMETRO_MINIMO - 1e-9; D -= 1) {
    for (const L of [L0, Math.max(2 * D, L0 * 0.75), 2 * D]) {
      if (L > L0 + 1e-9 || L < 2 * D - 1e-9) continue;
      if (!r.some((x) => Math.abs(x.D - D) < 1e-9 && Math.abs(x.L - L) < 1e-9)) r.push({ D, L });
    }
  }
  return r;
}

/** Escolhe onde vão os pinos (um ou dois por região), conferindo parede e profundidade. */
function escolherPinos(trab, geo, L, regMenos, regMais, pino, nome, avisos) {
  const folga = Number.isFinite(pino.folga) ? pino.folga : FOLGA;
  const tamanhos = tamanhosDoPino(pino);
  const r = [];
  for (const R of regMenos) {
    // pontos candidatos: grade dentro da região, nos dois lados
    const xy = R.fora.xy;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < xy.length; i += 2) { x0 = Math.min(x0, xy[i]); x1 = Math.max(x1, xy[i]); y0 = Math.min(y0, xy[i + 1]); y1 = Math.max(y1, xy[i + 1]); }
    const w = x1 - x0, h = y1 - y0;
    const precisaMin = DIAMETRO_MINIMO / 2 + folga + PAREDE;
    if (Math.min(w, h) < 2 * precisaMin) continue;
    let passo = Math.max(0.25, Math.min(2, Math.min(w, h) / 40));
    passo = Math.max(passo, Math.sqrt((w * h) / 6000));
    const pts = [];
    for (let y = y0 + passo / 2; y < y1; y += passo) {
      for (let x = x0 + passo / 2; x < x1; x += passo) {
        if (!naRegiao(R, x, y)) continue;
        const outro = regMais.find((q) => naRegiao(q, x, y));
        if (!outro) continue;
        const d = Math.min(distanciaABorda(R, x, y), distanciaABorda(outro, x, y));
        if (d >= precisaMin) pts.push({ x, y, d });
      }
    }
    if (!pts.length) continue;
    let aceito = null;
    for (const { D, L: comp } of tamanhos) {
      const rh = D / 2 + folga;
      const prof = comp / 2 + COLA;
      const bons = pts.filter((q) => q.d >= rh + PAREDE);
      if (!bons.length) continue;
      const escolha = posicoesDosPinos(bons, pino.quantos, D, rh);
      if (escolha.every((q) => cabeNaFundura(trab, geo, L, q.x, q.y, rh, prof))) { aceito = escolha.map((q) => ({ x: q.x, y: q.y, D, L: comp, rh, h: prof })); break; }
      // dois não cabem: tenta um só
      if (escolha.length > 1) {
        const um = posicoesDosPinos(bons, 1, D, rh);
        if (cabeNaFundura(trab, geo, L, um[0].x, um[0].y, rh, prof)) { aceito = um.map((q) => ({ x: q.x, y: q.y, D, L: comp, rh, h: prof })); break; }
      }
    }
    if (!aceito) continue;
    const pedido = Math.max(DIAMETRO_MINIMO, Number(pino.diametro) || PINO_PADRAO.diametro);
    if (aceito[0].D < pedido - 1e-9 || aceito[0].L < (Number(pino.comprimento) || PINO_PADRAO.comprimento) - 1e-9) {
      avisos.push(`Em "${nome}" o pino pedido não cabia: ficou Ø${fmt(aceito[0].D)} × ${fmt(aceito[0].L)} mm.`);
    }
    r.push(...aceito);
  }
  return r;
}

/**
 * 1 pino no ponto mais folgado (perto do meio, se houver empate); 2 pinos: um em cada
 * metade da região (pelo eixo maior), perto do meio de cada metade, com parede folgada.
 */
function posicoesDosPinos(bons, quantos, D, rh) {
  let mx = 0, my = 0;
  for (const q of bons) { mx += q.x; my += q.y; }
  mx /= bons.length; my /= bons.length;
  const melhor = (lista, nota) => lista.reduce((a, b) => (nota(b) > nota(a) ? b : a));
  const um = () => [melhor(bons, (q) => q.d - 0.01 * Math.hypot(q.x - mx, q.y - my))];
  if (quantos === 1 || quantos === '1') return um();
  // eixo maior (direção principal dos pontos)
  let sxx = 0, syy = 0, sxy = 0;
  for (const q of bons) { sxx += (q.x - mx) ** 2; syy += (q.y - my) ** 2; sxy += (q.x - mx) * (q.y - my); }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ex = Math.cos(ang), ey = Math.sin(ang);
  const proj = (q) => (q.x - mx) * ex + (q.y - my) * ey;
  let lo = Infinity, hi = -Infinity;
  for (const q of bons) { const t = proj(q); if (t < lo) lo = t; if (t > hi) hi = t; }
  const comprido = hi - lo;
  if ((quantos === 'auto' && comprido < 5 * D) || comprido < 2 * rh + 2 * CHANFRO + PAREDE) return um();
  const a = bons.filter((q) => proj(q) < 0), b = bons.filter((q) => proj(q) >= 0);
  if (!a.length || !b.length) return um();
  const folgado = rh + PAREDE + 2; // parede a mais não ajuda: aí vale ficar no meio da metade
  const nota = (alvo) => (q) => Math.min(q.d, folgado) - 0.2 * Math.abs(proj(q) - alvo);
  const pa = melhor(a, nota(lo / 2)), pb = melhor(b, nota(hi / 2));
  if (Math.hypot(pa.x - pb.x, pa.y - pb.y) < 2 * (rh + CHANFRO) + PAREDE) return um();
  return [pa, pb];
}

/** O furo cabe nos dois lados (fundo + parede antes de chegar na superfície)? */
function cabeNaFundura(trab, geo, L, x, y, rh, prof) {
  const { n, off, base: { u, v } } = geo;
  const raio = rh + PAREDE;
  const pos = (id, e) => coord(trab, id, e);
  // triângulos perto do eixo do furo
  const cand = [];
  const nL = L.length / 3;
  for (let i = 0; i < nL; i++) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let q = 0; q < 3; q++) {
      const id = L[i * 3 + q];
      const X = pos(id, 0), Y = pos(id, 1), Z = pos(id, 2);
      const a = X * u[0] + Y * u[1] + Z * u[2], b = X * v[0] + Y * v[1] + Z * v[2];
      if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b;
    }
    if (a1 < x - raio || a0 > x + raio || b1 < y - raio || b0 > y + raio) continue;
    cand.push(i);
  }
  const testes = [[0, 0, prof + PAREDE]];
  for (let k = 0; k < 8; k++) testes.push([Math.cos((k * Math.PI) / 4) * raio, Math.sin((k * Math.PI) / 4) * raio, prof]);
  for (const s of [-1, 1]) {
    const dir = [n[0] * s, n[1] * s, n[2] * s];
    for (const [da, db, precisa] of testes) {
      const o = [0, 1, 2].map((e) => n[e] * off + u[e] * (x + da) + v[e] * (y + db));
      if (primeiroToque(trab, L, cand, o, dir) < precisa) return false;
    }
  }
  return true;
}

/** Distância até a primeira superfície no raio (Möller–Trumbore, os dois lados). */
function primeiroToque(trab, L, cand, o, d) {
  let melhor = Infinity;
  const pos = (id, e) => coord(trab, id, e);
  for (const i of cand) {
    const a = L[i * 3], b = L[i * 3 + 1], c = L[i * 3 + 2];
    const ax = pos(a, 0), ay = pos(a, 1), az = pos(a, 2);
    const e1x = pos(b, 0) - ax, e1y = pos(b, 1) - ay, e1z = pos(b, 2) - az;
    const e2x = pos(c, 0) - ax, e2y = pos(c, 1) - ay, e2z = pos(c, 2) - az;
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-14) continue;
    const inv = 1 / det;
    const tx = o[0] - ax, ty = o[1] - ay, tz = o[2] - az;
    const uu = (tx * px + ty * py + tz * pz) * inv;
    if (uu < 0 || uu > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const vv = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
    if (vv < 0 || uu + vv > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 0.01 && t < melhor) melhor = t;
  }
  return melhor;
}

/**
 * Pino solto, deitado no eixo X, com um lado achatado embaixo (fica firme na mesa
 * e o achatado deixa a cola respirar) e chanfro nas pontas. Vértices novos no trab.
 */
function criarPino(trab, D, comp) {
  const r = D / 2;
  const ch = Math.min(CHANFRO, r * 0.25);
  const yf = -0.8 * r; // altura do achatado
  const S = 32;
  const perfil = [];
  for (let k = 0; k < S; k++) {
    const a = (2 * Math.PI * k) / S;
    perfil.push([r * Math.cos(a), Math.max(r * Math.sin(a), yf)]);
  }
  const xs = [0, ch, comp - ch, comp];
  const esc = [(r - ch) / r, 1, 1, (r - ch) / r];
  const aneis = xs.map((x, j) => perfil.map(([a, b]) => criarVertice(trab, x, a * esc[j], b * esc[j] - yf, false)));
  const c0 = criarVertice(trab, 0, 0, -yf, false), c1 = criarVertice(trab, comp, 0, -yf, false);
  const lado = novoLado(S * 8);
  for (let j = 0; j < 3; j++) {
    for (let k = 0; k < S; k++) {
      const k2 = (k + 1) % S;
      lado.push(aneis[j][k], aneis[j + 1][k], aneis[j + 1][k2], -1, 0);
      lado.push(aneis[j][k], aneis[j + 1][k2], aneis[j][k2], -1, 0);
    }
  }
  for (let k = 0; k < S; k++) {
    const k2 = (k + 1) % S;
    lado.push(c0, aneis[0][k], aneis[0][k2], -1, 0);
    lado.push(c1, aneis[3][k2], aneis[3][k], -1, 0);
  }
  // confere o sentido (normais para fora)
  const T = lado.T.dados;
  let vol = 0;
  const pos = (id, e) => coord(trab, id, e);
  for (let i = 0; i < lado.n; i++) {
    const a = T[i * 3], b = T[i * 3 + 1], c = T[i * 3 + 2];
    vol += pos(a, 0) * (pos(b, 1) * pos(c, 2) - pos(b, 2) * pos(c, 1)) - pos(a, 1) * (pos(b, 0) * pos(c, 2) - pos(b, 2) * pos(c, 0)) + pos(a, 2) * (pos(b, 0) * pos(c, 1) - pos(b, 1) * pos(c, 0));
  }
  if (vol < 0) for (let i = 0; i < lado.n; i++) { const x = T[i * 3 + 1]; T[i * 3 + 1] = T[i * 3 + 2]; T[i * 3 + 2] = x; }
  return lado;
}

// ---------------------------------------------------------------------------
// malha nova

/**
 * Monta a malha nova. Cada objeto cortado vira dois: o de baixo fica no lugar dele
 * (mesmo índice, mesma placa) e o de cima entra no fim, na mesma placa; os pinos
 * também. Cada objeto ganha os próprios vértices.
 */
function montarResultado(m, trab, porParte, cortado, pinos, descartar) {
  const partes = todasAsPartes(m);
  const kDe = new Map(partes.map((x, k) => [x.parte, k]));
  const saida = [], extras = [];
  m.objetos.forEach((o, io) => {
    if (!cortado[io]) {
      saida.push({ rec: { ...o }, partes: o.partes.map((p) => ({ rec: { ...p }, fonte: 'original', t0: p.primeiroTriangulo, t1: p.primeiroTriangulo + p.numTriangulos, faixa: true })) });
      return;
    }
    const menos = [], mais = [];
    for (const p of o.partes) {
      const r = porParte[kDe.get(p)];
      const fil = filamentoDaParte(p, o);
      const rec = () => ({ ...p, primeiroVertice: 0, numVertices: 0 });
      if (r.lado === 'ambos') {
        menos.push({ rec: rec(), fonte: 'lado', lado: r.menos, fil });
        mais.push({ rec: rec(), fonte: 'lado', lado: r.mais, fil });
      } else {
        (r.lado === '+' ? mais : menos).push({ rec: rec(), fonte: 'original', t0: p.primeiroTriangulo, t1: p.primeiroTriangulo + p.numTriangulos });
      }
    }
    saida.push({ rec: { ...o, _cortado: true }, partes: menos });
    if (descartar !== '+' && mais.length) extras.push({ rec: { ...o, montagem: null, _cortado: true }, partes: mais, origem: io });
  });
  for (const pn of pinos) {
    const o = pn.objeto;
    const io = m.objetos.indexOf(o);
    const nome = `Pino Ø${fmt(pn.D)} × ${fmt(pn.L)} mm`;
    extras.push({
      rec: { ...o, nome, montagem: null, extrusora: pn.fil, _pino: true, _cortado: false, config: (o.config || []).map((x) => [...x]) },
      partes: [{
        rec: { nome, subtipo: 'normal_part', matriz: (o.partes[0] && o.partes[0].matriz) || null, extrusora: pn.fil, config: [], primeiroVertice: 0, numVertices: 0 },
        fonte: 'lado', lado: pn.lado, fil: pn.fil,
      }],
      origem: io,
    });
  }

  const cor = m.pinturaCor, outros = m.pinturaOutros, idx = m.indices;
  const nTrab = trab.nV0 + trab.novos.tamanho / 3;
  const mapa = new Int32Array(nTrab).fill(-1);
  const tocados = new ArrayCrescente(Int32Array, 4096);
  const posN = new ArrayCrescente(Float64Array, m.posicoes.length + 3 * 4096);
  const T = new ArrayCrescente(Uint32Array, idx.length + 3 * 4096);
  const codigos = new ArrayCrescente(Uint8Array, cor ? cor.codigos.length + 4096 : 16);
  const codIni = new ArrayCrescente(Uint32Array, idx.length / 3 + 4096);
  const outAtr = new ArrayCrescente(Uint8Array, outros ? outros.atributos.length + 16 : 16);
  const outIni = new ArrayCrescente(Uint32Array, outros ? idx.length / 3 + 4096 : 16);
  codIni.push1(0);
  if (outros) outIni.push1(0);
  let temCodigo = !!cor;
  const lev = m.corSuave ? new LevarCores(m) : null; // cor suave acompanha os pedaços
  const id = (v) => {
    let r = mapa[v];
    if (r < 0) {
      r = mapa[v] = posN.tamanho / 3;
      posN.push3(coord(trab, v, 0), coord(trab, v, 1), coord(trab, v, 2));
      tocados.push1(v);
    }
    return r;
  };
  const copiarCodigo = (o) => {
    if (cor) for (let i = cor.inicio[o]; i < cor.inicio[o + 1]; i++) codigos.push1(cor.codigos[i]);
    codIni.push1(codigos.tamanho);
    if (outros) {
      for (let i = outros.inicio[o]; i < outros.inicio[o + 1]; i++) outAtr.push1(outros.atributos[i]);
      outIni.push1(outAtr.tamanho);
    }
  };
  const codigoDaCor = (e, fil) => {
    if (e > 0 && e !== fil) { for (const c of folha(e)) codigos.push1(c); temCodigo = true; }
    codIni.push1(codigos.tamanho);
    if (outros) outIni.push1(outAtr.tamanho);
  };
  const objetosNovos = [];
  for (const ob of [...saida, ...extras]) {
    const rec = ob.rec;
    rec.partes = [];
    rec.primeiroTriangulo = T.tamanho / 3;
    rec._v0 = posN.tamanho / 3;
    for (const pd of ob.partes) {
      const pr = pd.rec;
      pr.primeiroTriangulo = T.tamanho / 3;
      if (pd.fonte === 'original') {
        if (pd.faixa && pr.numVertices > 0) {
          // mesma ordem de vértices do arquivo (o 3MF volta igual)
          const v0 = pr.primeiroVertice, v1 = v0 + pr.numVertices;
          let livre = true;
          for (let vv = v0; vv < v1 && livre; vv++) if (mapa[vv] >= 0) livre = false;
          if (livre) { for (let vv = v0; vv < v1; vv++) id(vv); pr.primeiroVertice = mapa[v0]; } else { pr.primeiroVertice = 0; pr.numVertices = 0; }
        }
        for (let t = pd.t0; t < pd.t1; t++) {
          T.push3(id(idx[t * 3]), id(idx[t * 3 + 1]), id(idx[t * 3 + 2]));
          copiarCodigo(t);
          if (lev) lev.copiar(t);
        }
      } else {
        const LT = pd.lado.T.dados, LO = pd.lado.O.dados, LE = pd.lado.E.dados, nT = pd.lado.n;
        for (let i = 0; i < nT; i++) {
          T.push3(id(LT[i * 3]), id(LT[i * 3 + 1]), id(LT[i * 3 + 2]));
          if (LO[i] >= 0) copiarCodigo(LO[i]); else codigoDaCor(LE[i], pd.fil);
          if (lev) {
            if (LO[i] >= 0) {
              const a = LT[i * 3], b = LT[i * 3 + 1], c = LT[i * 3 + 2];
              lev.de(LO[i], coord(trab, a, 0), coord(trab, a, 1), coord(trab, a, 2), coord(trab, b, 0), coord(trab, b, 1), coord(trab, b, 2), coord(trab, c, 0), coord(trab, c, 1), coord(trab, c, 2));
            } else lev.semOrigem();
          }
        }
      }
      pr.numTriangulos = T.tamanho / 3 - pr.primeiroTriangulo;
      rec.partes.push(pr);
    }
    rec.numTriangulos = T.tamanho / 3 - rec.primeiroTriangulo;
    rec._v1 = posN.tamanho / 3;
    // cada objeto com os próprios vértices
    for (let i = 0; i < tocados.tamanho; i++) mapa[tocados.dados[i]] = -1;
    tocados.tamanho = 0;
    objetosNovos.push(rec);
  }

  const nSaida = saida.length;
  const placas = m.placas.map((pl) => ({ ...pl, objetos: [...pl.objetos] }));
  extras.forEach((ob, j) => {
    const pl = placas.find((x) => x.objetos.includes(ob.origem)) || placas[0];
    if (pl) pl.objetos.push(nSaida + j);
  });
  const Tipo = m.posicoes.constructor === Float32Array ? Float32Array : Float64Array;
  const final = posN.final();
  m.posicoes = Tipo === Float64Array ? final : Float32Array.from(final);
  m.indices = T.final();
  m.objetos = objetosNovos;
  m.placas = placas;
  m.pinturaCor = temCodigo ? { codigos: codigos.final(), inicio: codIni.final(), resumo: null } : null;
  if (lev) m.corSuave = lev.final(m.indices, m.posicoes.length / 3);
  if (outros) m.pinturaOutros = { atributos: outAtr.final(), inicio: outIni.final() };
}

// ---------------------------------------------------------------------------
// depois de cortar: deitar, arrumar e dar nome

/** Área dos triângulos do objeto que estão no plano com a normal "nn" (a face cortada). */
function areaNoPlano(m, o, pl, nn) {
  const p = m.posicoes, idx = m.indices;
  let area = 0;
  for (const parte of o.partes) {
    if (parte.subtipo && parte.subtipo !== 'normal_part') continue;
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      let fora = false;
      for (const v of [a, b, c]) if (Math.abs(p[v] * pl.n[0] + p[v + 1] * pl.n[1] + p[v + 2] * pl.n[2] - pl.off) > 0.05) { fora = true; break; }
      if (fora) continue;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l > 0 && (nx * nn[0] + ny * nn[1] + nz * nn[2]) / l > 0.999) area += l / 2;
    }
  }
  return area;
}

function caixaGirada(m, o, R) {
  const p = m.posicoes;
  const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let v = o._v0; v < o._v1; v++) {
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    for (let e = 0; e < 3; e++) {
      const q = R ? R[e][0] * x + R[e][1] * y + R[e][2] * z : p[v * 3 + e];
      if (q < c[e]) c[e] = q;
      if (q > c[e + 3]) c[e + 3] = q;
    }
  }
  return { min: [c[0], c[1], c[2]], max: [c[3], c[4], c[5]], tamanho: [c[3] - c[0], c[4] - c[1], c[5] - c[2]] };
}

const cabeNaMesa = (cx) => cx.tamanho[0] <= IMPRESSORA.mesaX && cx.tamanho[1] <= IMPRESSORA.mesaY && cx.tamanho[2] <= IMPRESSORA.alturaMax;

/** Gira (R) e desloca (t) os vértices do objeto e a posição dele na placa. */
export function moverObjeto(m, o, R, t) {
  const p = m.posicoes;
  for (let v = o._v0; v < o._v1; v++) {
    let x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    if (R) {
      const nx = R[0][0] * x + R[0][1] * y + R[0][2] * z;
      const ny = R[1][0] * x + R[1][1] * y + R[1][2] * z;
      const nz = R[2][0] * x + R[2][1] * y + R[2][2] * z;
      x = nx; y = ny; z = nz;
    }
    p[v * 3] = x + t[0]; p[v * 3 + 1] = y + t[1]; p[v * 3 + 2] = z + t[2];
  }
  if (o.matriz) o.matriz = comporMatriz(o.matriz, R, t);
}

/** Posição na placa depois de girar (R) e deslocar (t): vetor linha (3MF), primeiro a do objeto. */
export function comporMatriz(matriz, R, t) {
  const Q = R || [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  return multiplicar(matriz, [Q[0][0], Q[1][0], Q[2][0], Q[0][1], Q[1][1], Q[2][1], Q[0][2], Q[1][2], Q[2][2], t[0], t[1], t[2]]);
}

/**
 * Deita cada parte cortada pela maior face cortada (se couber na mesa) e arruma
 * as partes e os pinos lado a lado, onde estava a peça. "no-lugar": as partes
 * ficam onde estavam e os pinos vão ao lado. Dá nome às partes.
 */
function posicionar(m, posicao, caixasOrig, nomesOrig, planos, nomear) {
  const grupos = new Map();
  m.objetos.forEach((o, io) => {
    if (!o._cortado && !o._pino) return;
    if (!grupos.has(o._origem)) grupos.set(o._origem, []);
    grupos.get(o._origem).push(io);
  });
  const info = [];
  for (const [g, lista] of grupos) {
    const base = caixasOrig[g];
    const itens = lista.map((io) => {
      const o = m.objetos[io];
      let R = null;
      if (!o._pino && posicao === 'deitada') {
        let melhor = null, areaM = 0;
        for (const pl of planos) {
          for (const s of [1, -1]) {
            const nn = [pl.n[0] * s, pl.n[1] * s, pl.n[2] * s];
            const a = areaNoPlano(m, o, pl, nn);
            if (a > areaM + 1e-9) { areaM = a; melhor = nn; }
          }
        }
        if (melhor && areaM > 0.5) {
          R = rotacaoParaBaixo(melhor);
          if (!cabeNaMesa(caixaGirada(m, o, R)) && cabeNaMesa(caixaGirada(m, o, null))) R = null;
        }
      }
      return { io, o, R, caixa: caixaGirada(m, o, R) };
    });
    if (posicao === 'deitada') {
      // prateleiras: da esquerda para a direita, a partir do canto da peça original
      const largura = Math.max(IMPRESSORA.mesaX, base.tamanho[0]);
      const ordem = itens.filter((it) => !it.o._pino).sort((a, b) => b.caixa.tamanho[1] - a.caixa.tamanho[1]).concat(itens.filter((it) => it.o._pino));
      let x = base.min[0], y = base.min[1], linha = 0;
      for (const it of ordem) {
        const [sx, sy] = it.caixa.tamanho;
        if (x > base.min[0] && x + sx > base.min[0] + largura) { x = base.min[0]; y += linha + AFASTAMENTO; linha = 0; }
        moverObjeto(m, it.o, it.R, [x - it.caixa.min[0], y - it.caixa.min[1], base.min[2] - it.caixa.min[2]]);
        x += sx + AFASTAMENTO;
        linha = Math.max(linha, sy);
      }
    } else {
      let x = base.max[0] + AFASTAMENTO;
      for (const it of itens) {
        if (!it.o._pino) continue;
        moverObjeto(m, it.o, null, [x - it.caixa.min[0], base.min[1] - it.caixa.min[1], base.min[2] - it.caixa.min[2]]);
        x += it.caixa.tamanho[0] + AFASTAMENTO;
      }
    }
    // nomes: "Peça · parte 1, 2…"
    const pecas = itens.filter((it) => !it.o._pino);
    pecas.sort((a, b) => a.io - b.io);
    pecas.forEach((it, i) => {
      if (nomear && pecas.length > 1) {
        it.o.nome = `${nomesOrig[g]} · parte ${i + 1}`;
        const normais = it.o.partes.filter((p) => !p.subtipo || p.subtipo === 'normal_part');
        if (normais.length === 1 && it.o.partes.length === 1) it.o.partes[0].nome = it.o.nome;
      }
      info.push({ nome: it.o.nome, filamento: it.o.extrusora, triangulos: it.o.numTriangulos, deitada: !!it.R });
    });
  }
  for (const o of m.objetos) { delete o._origem; delete o._cortado; delete o._pino; delete o._v0; delete o._v1; }
  return info;
}
