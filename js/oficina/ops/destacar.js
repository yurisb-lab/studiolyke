// Operação: destacar detalhe (bloco 2.12). O olho, a pupila, a sobrancelha ou o brasão
// pintado vira uma peça solta de uma cor só, e a peça de baixo ganha o rebaixo dela.
//
// Receita: { detalhes: [{ cor, ponto, caixa }], profundidade, folga, perfil, nome }
//   cor e ponto = a mancha (como na incrustação); caixa = onde ela está na peça
//
//   1. as manchas de cor da parte (js/oficina/nucleo/detalhes.js) e quem está dentro de quem;
//   2. cada detalhe tem uma direção (para onde ele olha) e o contorno dele visto de frente,
//      com os dentinhos da pintura alisados. Detalhes que se encostam usam a mesma direção;
//   3. a peça é o corpo cortado por esse contorno, com o fundo reto (imprime deitada, sem
//      suporte) e um degrau de 0,3 mm embaixo, para entrar fácil;
//   4. o rebaixo é o contorno com a folga em volta. A peça assenta numa beirada de 1 mm; no
//      meio há 0,3 mm para a cola. Embaixo dele fica pelo menos 1,2 mm de parede;
//   5. detalhe dentro de detalhe empilha: a pupila encaixa no olho, que encaixa no rosto. Uma
//      ilha da cor de baixo (o brilho branco da pupila) não vira peça: o que está embaixo
//      sobe por um furo até aparecer;
//   6. as peças vão deitadas para um lugar livre da placa, no filamento da cor delas, e o que
//      sobrou da pintura em volta do rebaixo fica na cor da peça de baixo.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { atualizarResumo } from '../../base/pintura.js';
import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { todasAsPartes } from '../../base/projeto.js';
import { criarContexto } from '../nucleo/selecao.js';
import { GradeRaios } from '../nucleo/raios.js';
import { eixosDe } from '../nucleo/encaixe-formato.js';
import { parteEmCores, manchasDaParte, normalArea, ilhasDaMancha, corEmVolta, temNaFrente, MOTIVOS, COLA_DETALHE } from '../nucleo/detalhes.js';
import { paraManifold, matrizDe, ErroBooleana } from './booleana.js';
import { deVoltaFechado, corDoTriangulo, FACE_NOVA } from './recorte-dentro.js';
import { novoTrabalho, coord, montarMalha } from './recortar.js';
import { lugaresDosPinos, semLascas } from './encaixar-pecas.js';
import { FOLGA, PAREDE, DETALHE } from '../padroes.js';
import { FICHAS } from '../fichas.js';

const BEIRA_COLA = 1; // mm: a beirada onde a peça assenta
const DEGRAU = 0.3; // mm: o degrau embaixo da peça (entra fácil, e a primeira camada não alarga)
const PISO = PAREDE + COLA_DETALHE; // mm entre o fundo da pupila e o fundo do olho
const SOBRA = 0.5; // mm: o cortador passa disto acima do ponto mais alto
const FECHA = 0.15, ABRE = 0.25; // mm: alisam os dentinhos da pintura (reentrâncias e pontas)
const LISO = 0.05; // mm: o contorno fica com menos pontos (parede lisa, sem ondinhas)
const LARGURA = 1; // mm: detalhe mais fino que isso não imprime firme
const LARGURA_PINO = 0.8; // mm: o brilho que sobe por dentro da pupila
const VOLUME_MIN = 0.5; // mm³
const PERTO = 3; // mm: a mancha tem de estar perto do ponto guardado
const PERDA = 0.12; // parte do detalhe que pode sumir no alisado sem aviso
const MESMO_LADO = 0.9; // cosseno: vizinhos que olham quase para o mesmo lado usam a mesma direção
const BRILHO_AVISO = 0.5; // mm²: ilha miúda que some sem aviso (ruído da pintura)

export const destacarDetalhe = {
  ...FICHAS['destacar-detalhe'],

  aplicar(malha, p, { aoProgresso = null } = {}) {
    const info = destacarDetalhes(malha, p, { aoProgresso });
    return { volta: null, tela: 'refazer', info };
  },
};

/** Erro com texto para o Yuri. */
export class ErroDestacar extends Error {}

const limitar = (x, a, b, padrao) => (Number.isFinite(Number(x)) && x != null ? Math.min(b, Math.max(a, Number(x))) : padrao);
const mm = (x, c = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: c });

/**
 * Destaca os detalhes da receita. Muda a malha. Devolve { feitos, pecas: [{ nome, filamento,
 * volume, … }], ficaram: [{ cor, motivo }], folga, avisos }.
 */
export function destacarDetalhes(malha, p = {}, { aoProgresso = null } = {}) {
  if (!temBiblioteca('manifold')) throw new ErroDestacar('A biblioteca do encaixe (manifold) não carregou. Confira a internet e tente de novo.');
  const pedidos = (p.detalhes || []).filter((d) => d && d.cor > 0 && Array.isArray(d.ponto));
  if (!pedidos.length) throw new ErroDestacar('Nenhum detalhe escolhido.');
  const folga = limitar(p.folga, 0.05, 0.5, FOLGA), profundidade = limitar(p.profundidade, DETALHE.min, DETALHE.max, DETALHE.profundidade);
  const wasm = biblioteca('manifold'), ctx = criarContexto(malha), trab = novoTrabalho(malha), partes = todasAsPartes(malha);
  const porParte = new Map();
  for (const d of pedidos) {
    const k = parteDoPonto(malha, ctx, partes, d);
    if (k < 0) continue;
    if (!porParte.has(k)) porParte.set(k, []);
    porParte.get(k).push(d);
  }
  if (!porParte.size) throw new ErroDestacar('Os detalhes escolhidos não estão mais na peça.');
  const lugar = lugaresDosPinos(malha), resultados = new Map(), avisos = [], ficaram = [];
  let i = 0, feitos = 0;
  for (const [k, lista] of porParte) {
    const { parte, objeto } = partes[k], nome = objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
    const andar = (x) => { if (aoProgresso) aoProgresso((0.95 * (i + x)) / porParte.size); };
    const r = destacarNaParte(wasm, { malha, trab, ctx, k, lista, folga, profundidade, nome, objeto, andar });
    i++;
    avisos.push(...r.avisos);
    ficaram.push(...r.ficaram);
    if (!r.pecas.length) continue;
    feitos += r.feitos;
    resultados.set(k, r);
  }
  if (!resultados.size) throw new ErroDestacar(`Não deu para destacar: ${ficaram.length ? ficaram[0].motivo : 'os detalhes escolhidos não estão mais na peça'}.`);
  const pecas = montarMalha(trab, resultados, 'deitada', { lugar });
  if (malha.pinturaCor) atualizarResumo(malha);
  const motivos = new Map();
  for (const f of ficaram) motivos.set(f.motivo, (motivos.get(f.motivo) || 0) + 1);
  for (const [m, n] of motivos) avisos.push(`${n === 1 ? '1 detalhe ficou só pintado' : `${n} detalhes ficaram só pintados`}: ${m}.`);
  if (aoProgresso) aoProgresso(1);
  return { feitos, pecas, ficaram, folga, avisos, painel: { feitos, avisos } };
}

/** A parte com o triângulo dessa cor mais perto do ponto guardado (-1: não está mais lá). */
function parteDoPonto(malha, ctx, partes, d) {
  const P = malha.posicoes, I = malha.indices, q = d.ponto;
  let k = -1, melhor = PERTO * PERTO;
  for (let t = 0; t < ctx.nTri; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    // a caixa do triângulo passa perto? (o triângulo pode ser grande, com pintura fina dentro)
    let s = 0;
    for (let e = 0; e < 3; e++) {
      const x = Math.max(Math.min(P[a + e], P[b + e], P[c + e]) - q[e], 0, q[e] - Math.max(P[a + e], P[b + e], P[c + e]));
      s += x * x;
    }
    if (s >= melhor) continue;
    const { parte } = partes[ctx.parteDe[t]];
    if (parte.subtipo && parte.subtipo !== 'normal_part') continue;
    melhor = s;
    k = ctx.parteDe[t];
    if (s === 0) break;
  }
  return k;
}

function destacarNaParte(wasm, { malha, trab, ctx, k, lista, folga, profundidade, nome, objeto, andar }) {
  const w = parteEmCores(trab, ctx, k, lista.map((d) => d.caixa || [0, 1, 2, 3, 4, 5].map((e) => d.ponto[e % 3] + (e < 3 ? -20 : 20))));
  for (let e = 0; e < w.viz.length; e++) if (w.viz[e] < 0) throw new ErroDestacar(`"${nome}" não é fechada: use Consertar › Conferir antes`);
  const { comp, lista: manchas } = manchasDaParte(trab, w), { L } = w;
  const avisos = [], ficaram = [];
  // a mancha de cada pedido
  const escolhidas = new Map();
  for (const d of lista) {
    let c = -1, dm = PERTO * PERTO;
    for (let t = 0; t < comp.length; t++) {
      if (w.sel[t] !== d.cor) continue;
      let s = 0;
      for (let e = 0; e < 3; e++) s += ((coord(trab, L[t * 3], e) + coord(trab, L[t * 3 + 1], e) + coord(trab, L[t * 3 + 2], e)) / 3 - d.ponto[e]) ** 2;
      if (s < dm) { dm = s; c = comp[t]; }
    }
    if (c < 0) ficaram.push({ cor: d.cor, motivo: 'ele não está mais na peça' });
    else escolhidas.set(c, d);
  }
  const lixo = [], guardar = (x) => { lixo.push(x); return x; };
  try {
    let entrada;
    try {
      entrada = paraManifold(wasm, trab, L, comp.length, { inverter: w.sinal < 0 });
    } catch (e) {
      if (!(e instanceof ErroBooleana)) throw e;
      throw new ErroDestacar(`"${nome}" não é fechada: use Consertar › Conferir antes`);
    }
    guardar(entrada.m);
    const conta = { wasm, malha, trab, w, comp, manchas, guardar, folga, profundidade, m0: entrada.m, grade: null, objeto };
    // o que não dá certo sai da lista e o resto é planejado de novo (o fundo do olho depende da pupila)
    const quais = new Set(escolhidas.keys());
    let planos = [];
    while (quais.size) {
      planos = planejar(conta, quais);
      const ruim = planos.filter((x) => x.motivo);
      if (!ruim.length) break;
      for (const x of ruim) { quais.delete(x.c); ficaram.push({ cor: manchas[x.c].cor, motivo: x.motivo }); }
      planos = [];
    }
    if (!planos.length) return { pecas: [], avisos, ficaram, feitos: 0 };
    andar(0.3);
    for (const a of new Set(planos.flatMap((x) => x.avisos))) avisos.push(a);

    // os sólidos: cada peça, e o corpo com todos os rebaixos
    const corDe = (i) => corDoTriangulo(malha, w, i), saida = novasListas(w), pecas = [];
    let n = 0;
    for (const x of planos) {
      let s = guardar(conta.bloco.intersect(x.molde));
      for (const y of planos) {
        if (y === x || x.cadeia.has(y.c)) continue; // (o que está em volta dele não o corta)
        if (!y.cadeia.has(x.c) && y.ordem > x.ordem) continue;
        s = guardar(s.subtract(y.rebaixo));
      }
      let feito = false;
      for (const m of s.decompose()) {
        guardar(m);
        if (m.volume() < VOLUME_MIN || !temPele(m, entrada, x, comp)) continue;
        const l = deVoltaFechado(trab, m, entrada, corDe);
        pecas.push({ tris: l.T.final(), de: new Int32Array(l.n).fill(-1), normalCorte: x.d.map((v) => -v), volume: m.volume(), ehSel: true, para: manchas[x.c].cor, nome: `${objeto.nome} · detalhe ${++n}` });
        feito = true;
      }
      if (!feito) ficaram.push({ cor: manchas[x.c].cor, motivo: 'a peça dele sairia vazia' });
      andar(0.3 + (0.4 * (x.ordem + 1)) / planos.length);
    }
    const pedacos = entrada.m.decompose().map(guardar), corpo = { m: entrada.m.subtract(guardar(wasm.Manifold.union(planos.map((x) => x.rebaixo)))), volumes: pedacos.map((x) => x.volume()) };
    const limpo = semLascas(wasm, corpo);
    guardar(corpo.m);
    if (corpo.m.isEmpty()) throw new ErroDestacar(`"${nome}" sumiria`);
    if (limpo.soltas) avisos.push(`"${nome}" ficou com ${limpo.soltas === 1 ? 'um pedaço solto' : `${limpo.soltas} pedaços soltos`} a mais: a parede entre os detalhes era fina.`);
    // o que sobrou da pintura em volta do rebaixo fica na cor da peça de baixo
    const sobra = new Map();
    for (const x of planos) if (!x.pai) for (const c of x.leva) sobra.set(c, x.embaixo);
    const dentro = maisComum(planos.filter((x) => !x.pai).map((x) => x.embaixo));
    const l = deVoltaFechado(trab, corpo.m, entrada, corDe), T = l.T.dados, de = new Int32Array(l.n);
    const faceDe = origemDasFaces(corpo.m, entrada);
    for (let t = 0; t < l.n; t++) {
      const i = faceDe[t], resto = i >= 0 ? sobra.get(comp[i]) : undefined;
      if (l.O.dados[t] >= 0 && resto === undefined) de[t] = l.O.dados[t];
      else de[t] = saida.nova(T[t * 3], T[t * 3 + 1], T[t * 3 + 2], resto !== undefined ? resto : l.E.dados[t] === FACE_NOVA ? dentro : l.E.dados[t]);
    }
    saida.fechar();
    andar(1);
    return { k, nome, w, corpo: { tris: l.T.final(), de, normalCorte: null, volume: corpo.m.volume(), ehSel: false }, pecas, avisos, ficaram, feitos: planos.length };
  } finally {
    for (const x of lixo) x.delete();
  }
}

const maisComum = (l) => { const n = new Map(); for (const x of l) n.set(x, (n.get(x) || 0) + 1); return [...n].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0])[0]; };

/** Pedaços novos no fim das listas de trabalho (com a cor deles). */
export function novasListas(w) {
  const L = [], E = [], n0 = w.sel.length;
  return {
    nova(a, b, c, cor) { L.push(a, b, c); E.push(cor); return n0 + E.length - 1; },
    fechar() {
      const junta = (Tipo, a, b) => { const r = new Tipo(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
      w.orig = junta(Int32Array, w.orig, new Int32Array(E.length).fill(-1));
      w.L = junta(Uint32Array, w.L, L);
      w.est = junta(Uint8Array, w.est, E);
      w.sel = junta(Uint8Array, w.sel, E);
    },
  };
}

/** De qual triângulo do corpo veio cada triângulo do sólido (-1 = face nova), na ordem do deVoltaFechado. */
export function origemDasFaces(m, entrada) {
  const out = m.getMesh(), de = new Int32Array(out.triVerts.length / 3).fill(-1);
  let q = 0;
  for (let r = 0; r < out.runOriginalID.length; r++) for (let t = out.runIndex[r] / 3; t < out.runIndex[r + 1] / 3; t++) {
    de[q++] = out.runOriginalID[r] === entrada.id0 ? out.faceID[t] : -1;
  }
  return de;
}

/** O pedaço tem a pele do detalhe? (o que mais o cortador pegou não é dele) */
function temPele(m, entrada, x, comp) {
  for (const i of origemDasFaces(m, entrada)) if (i >= 0 && x.leva.has(comp[i])) return true;
  return false;
}

// ---------------------------------------------------------------------------
// o plano: direção, contorno, fundo, rebaixo

/**
 * Planeja os detalhes escolhidos (manchas). Devolve, por detalhe, { c, ordem, pai, cadeia (os
 * que estão em volta), leva (manchas que saem com ele), embaixo (cor), d, molde, rebaixo, avisos }
 * ou { c, motivo }.
 */
function planejar(conta, quais) {
  const { trab, w, comp, manchas, profundidade } = conta;
  const xs = [...quais].map((c) => ({ c, avisos: [], ...ilhasDaMancha(manchas, c) }));
  for (const x of xs) {
    if (!x.fora) { x.motivo = 'ele já é uma peça solta'; continue; }
    x.dentro = new Set(x.ilhas.flatMap((i) => i.manchas));
    x.embaixo = corEmVolta(manchas, x.c, x.fora);
    x.area = manchas[x.c].area + x.ilhas.reduce((s, i) => s + i.area, 0);
  }
  if (xs.some((x) => x.motivo)) return xs;
  for (const x of xs) {
    const emVolta = xs.filter((y) => y !== x && y.dentro.has(x.c)).sort((a, b) => a.area - b.area);
    x.pai = emVolta[0] || null;
    x.cadeia = new Set(emVolta.map((y) => y.c));
  }
  // de fora para dentro; os do mesmo nível, do maior para o menor
  xs.sort((a, b) => a.cadeia.size - b.cadeia.size || b.area - a.area);
  xs.forEach((x, i) => { x.ordem = i; });

  // ilhas: outro detalhe (fica o buraco cheio), a cor de baixo aparecendo (fica o furo) ou pintura miúda
  const donos = new Map(); // mancha → detalhes que têm triângulos dela no contorno
  for (const x of xs) {
    x.leva = new Set([x.c]);
    x.furos = [];
    for (const ilha of x.ilhas) {
      const tem = ilha.manchas.some((c) => quais.has(c));
      if (!tem && ilha.manchas.length === 1 && manchas[ilha.manchas[0]].cor === x.embaixo) x.furos.push({ manchas: new Set(ilha.manchas), tris: [] });
      else {
        for (const c of ilha.manchas) x.leva.add(c);
        if (!tem && ilha.manchas.some((c) => manchas[c].cor !== manchas[x.c].cor && manchas[c].area > BRILHO_AVISO)) x.avisos.push('O que estava pintado dentro de um detalhe saiu: cada peça tem uma cor só.');
      }
    }
    x.tris = [];
    for (const c of x.leva) { if (!donos.has(c)) donos.set(c, []); donos.get(c).push(x.tris); }
    for (const f of x.furos) for (const c of f.manchas) { if (!donos.has(c)) donos.set(c, []); donos.get(c).push(f.tris); }
  }
  for (let t = 0; t < comp.length; t++) { const l = donos.get(comp[t]); if (l) for (const tris of l) tris.push(t); }

  // direção: a mesma para quem está dentro de quem, e para os que se encostam e olham para o mesmo lado
  for (const x of xs) {
    const s = [0, 1, 2].map((e) => [x.c, ...x.dentro].reduce((v, c) => v + manchas[c].soma[e], 0)), l = Math.hypot(...s) || 1;
    x.olha = s.map((v) => v / l);
  }
  const junto = (x, y) => manchas[x.c].viz.has(y.c) && x.olha[0] * y.olha[0] + x.olha[1] * y.olha[1] + x.olha[2] * y.olha[2] > MESMO_LADO;
  const grupo = new Map(xs.map((x) => [x, x]));
  const raiz = (x) => { while (grupo.get(x) !== x) x = grupo.get(x); return x; };
  for (const x of xs) for (const y of xs) if (x !== y && (y.cadeia.has(x.c) || junto(x, y))) grupo.set(raiz(y), raiz(x));
  const somas = new Map();
  for (const x of xs) {
    if (x.pai) continue; // (já está na área do que o cerca)
    const s = somas.get(raiz(x)) || [0, 0, 0];
    for (const c of [x.c, ...x.dentro]) for (let e = 0; e < 3; e++) s[e] += manchas[c].soma[e];
    somas.set(raiz(x), s);
  }
  for (const x of xs) {
    const s = somas.get(raiz(x)), l = Math.hypot(...s);
    x.d = l > 0 ? s.map((v) => v / l) : [0, 0, 1];
    x.E = eixosDe(x.d);
    x.lim = alturas(trab, w.L, x.tris, x.d);
    if (viradoParaTras(trab, w, x) > 0.15) { x.motivo = MOTIVOS.volta; continue; }
    if (tampado(conta, x)) x.motivo = MOTIVOS.frente;
  }
  if (xs.some((x) => x.motivo)) return xs;

  // contorno de frente
  for (const x of xs) contorno(conta, x);
  if (xs.some((x) => x.motivo)) return xs;

  // só o pedaço do corpo em volta dos detalhes: as contas de cada um ficam leves
  recortarBloco(conta, xs);

  // fundo: de dentro para fora (o olho desce mais que a pupila)
  for (let prof = profundidade; ; prof = Math.max(DETALHE.min, prof - 0.5)) {
    for (const x of [...xs].reverse()) {
      x.fundo = x.lim[0] - prof;
      for (const y of xs) if (y.pai === x) x.fundo = Math.min(x.fundo, y.fundo - PISO);
    }
    const finos = xs.filter((x) => !x.pai && !temParede(conta, x));
    if (!finos.length) {
      if (prof < profundidade) xs[0].avisos.push(`A parede é fina ali: o detalhe entra ${mm(prof)} mm em vez de ${mm(profundidade)} mm.`);
      break;
    }
    if (prof <= DETALHE.min) {
      for (const x of finos) x.motivo = MOTIVOS.fina;
      return xs;
    }
  }
  for (const x of xs) solidos(conta, x);
  return xs;
}

/** [menor, maior] altura dos triângulos na direção d. */
function alturas(trab, L, tris, d) {
  let a = Infinity, b = -Infinity;
  for (const t of tris) for (let q = 0; q < 3; q++) {
    const v = L[t * 3 + q], h = coord(trab, v, 0) * d[0] + coord(trab, v, 1) * d[1] + coord(trab, v, 2) * d[2];
    if (h < a) a = h;
    if (h > b) b = h;
  }
  return [a, b];
}

function viradoParaTras(trab, w, x) {
  let tras = 0, tudo = 0;
  for (const t of x.tris) {
    const n = normalArea(trab, w.L, t, w.sinal), a = Math.hypot(...n), s = n[0] * x.d[0] + n[1] * x.d[1] + n[2] * x.d[2];
    tudo += a;
    if (s < -0.2 * a) tras += a;
  }
  return tudo > 0 ? tras / tudo : 1;
}

/** Tem outra parte da peça na frente do detalhe, no caminho de saída? */
function tampado(conta, x) {
  const { malha, trab, w, objeto } = conta;
  if (!conta.grade) conta.grade = new GradeRaios(malha, [{ t0: objeto.primeiroTriangulo, t1: objeto.primeiroTriangulo + objeto.numTriangulos }]);
  return temNaFrente(trab, w, x.tris, x.d, conta.grade, x.lim[1] - x.lim[0] + conta.profundidade + 2);
}

/** Os triângulos vistos de frente, juntos numa área (CrossSection). */
function deFrente({ wasm, trab, w, guardar }, tris, [e1, e2]) {
  const polis = [];
  for (const t of tris) {
    const q = [0, 1, 2].map((k) => { const v = w.L[t * 3 + k], p = [0, 1, 2].map((e) => coord(trab, v, e)); return [p[0] * e1[0] + p[1] * e1[1] + p[2] * e1[2], p[0] * e2[0] + p[1] * e2[1] + p[2] * e2[2]]; });
    const a = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
    if (Math.abs(a) < 1e-9) continue;
    polis.push(a > 0 ? q : [q[0], q[2], q[1]]);
  }
  return guardar(new wasm.CrossSection(polis, 'Positive'));
}

/** Cresce (mm > 0) ou encolhe uma área, com as quinas arredondadas. */
const crescer = ({ guardar }, a, mmQue) => guardar(a.offset(mmQue, 'Round', 2, 32));

/** Área sem dentinhos: fecha as reentrâncias de até 2 × fecha mm e tira as pontas de até 2 × abre mm. */
const alisar = (conta, a, fecha, abre) => crescer(conta, crescer(conta, crescer(conta, a, fecha), -fecha - abre), abre);

function contorno(conta, x) {
  const { guardar, folga } = conta, bruto = deFrente(conta, x.tris, x.E);
  let cs = bruto;
  // o furo por onde a cor de baixo aparece; miúdo demais para subir um pino, é tampado
  for (const f of x.furos) {
    const furo = alisar(conta, deFrente(conta, f.tris, x.E), 0.05, 0.1), pino = crescer(conta, furo, -folga);
    if (crescer(conta, pino, -LARGURA_PINO / 2).isEmpty()) {
      cs = guardar(cs.add(crescer(conta, furo, 0.1)));
      for (const c of f.manchas) x.leva.add(c);
      if (conta.manchas[[...f.manchas][0]].area > BRILHO_AVISO) x.avisos.push('Um brilho pequeno demais (menos de 1 mm) saiu: pinte de novo na peça se quiser.');
    } else f.area = furo;
  }
  cs = alisar(conta, cs, FECHA, ABRE);
  for (const f of x.furos) if (f.area) cs = guardar(cs.subtract(f.area));
  cs = guardar(cs.simplify(LISO));
  if (cs.isEmpty() || crescer(conta, cs, -LARGURA / 2).isEmpty()) { x.motivo = `ele é fino demais (menos de ${mm(LARGURA)} mm de largura)`; return; }
  if (cs.area() < (1 - PERDA) * bruto.area()) x.avisos.push('Pontas mais finas que 0,5 mm não viraram peça: ficaram na cor da peça de baixo.');
  x.cs = cs;
  x.boca = crescer(conta, cs, folga);
}

/** conta.bloco: o corpo só nas caixas em volta dos detalhes (com o fundo e a parede de baixo). */
function recortarBloco(conta, xs) {
  const { wasm, guardar } = conta, niveis = 1 + Math.max(...xs.map((x) => x.cadeia.size));
  const caixas = xs.filter((x) => !x.pai).map((x) => {
    const b = x.boca.bounds(), t = [b.max[0] - b.min[0] + 1, b.max[1] - b.min[1] + 1];
    const c = guardar(guardar(wasm.CrossSection.square(t)).translate([b.min[0] - 0.5, b.min[1] - 0.5]));
    return reto(conta, x, c, x.lim[0] - conta.profundidade - (niveis + 1) * PISO, x.lim[1] + 2 * SOBRA);
  });
  conta.bloco = guardar(conta.m0.intersect(guardar(wasm.Manifold.union(caixas))));
}

/** Um sólido reto com a forma da área, da altura z0 até z1 na direção do detalhe. */
function reto({ guardar }, x, area, z0, z1) {
  const m = guardar(guardar(area.extrude(z1 - z0)).translate([0, 0, z0]));
  return guardar(m.transform(matrizDe(x.E[0], x.E[1], x.E[2], [0, 0, 0])));
}

/** Embaixo do rebaixo (e do lugar da cola) sobra a parede mínima? */
function temParede(conta, x) {
  const s = reto(conta, x, x.boca, x.fundo - PISO, x.fundo), dentro = conta.guardar(conta.bloco.intersect(s));
  return dentro.volume() >= 0.97 * s.volume();
}

/** O molde da peça (com o degrau embaixo) e o rebaixo (com a folga e o lugar da cola). */
function solidos(conta, x) {
  const { guardar } = conta, topo = x.lim[1] + SOBRA;
  const base = crescer(conta, x.cs, -DEGRAU);
  x.molde = reto(conta, x, x.cs, x.fundo + DEGRAU, topo);
  if (!base.isEmpty()) x.molde = guardar(x.molde.add(reto(conta, x, base, x.fundo, x.fundo + DEGRAU + 0.01)));
  x.rebaixo = reto(conta, x, x.boca, x.fundo, topo);
  const cola = crescer(conta, x.cs, -BEIRA_COLA);
  if (cola.area() > 1) x.rebaixo = guardar(x.rebaixo.add(reto(conta, x, cola, x.fundo - COLA_DETALHE, x.fundo + 0.01)));
}
