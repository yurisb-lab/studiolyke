// Operação: recortar a seleção pela cor (etapa 1.6).
//
// A região selecionada (um sapato, uma perna…) sai do corpo como uma peça
// separada e maciça. O corte segue exatamente a linha onde a cor muda (inclusive
// o contorno da pintura fina do Bambu) e é fechado nos dois lados pela mesma
// membrana (js/oficina/nucleo/membrana.js): a peça recortada fica toda na cor dela e o
// corpo fecha o corte na cor original dele.
//
// Receita: { selecao (compacta, ver selecao.js), completar, fecharBuracos, posicao, nome, linha, faixa }
//   completar:     completa a seleção pela cor sem olhar a visibilidade (pega o lado de trás)
//   fecharBuracos: manchas pequenas de outra cor dentro da seleção vão junto com a peça
//   posicao:       'deitada' (ao lado do corpo, apoiada no corte) ou 'no-lugar' (montada)
//   linha:         'alisar' (a linha da cor vira uma linha lisa sobre a pele), 'reto' (o
//                  encontro da pele com um plano) ou 'seguir' (cada ponto da pintura, como
//                  antes da 1.11c3; receitas antigas sem "linha" seguem assim)
//   faixa:         quanto a linha alisada pode sair da linha da cor (mm, padrão 1,5)
//   encaixe:       'pino' (um pino em cada face do recorte, 1.11c5) ou 'nenhum' (receitas antigas)
//   folga:         folga do pino por lado (mm; vem do perfil de folga)
// Operação pesada: roda no worker, sem volta rápida (o desfazer reabre o ponto de
// restauração ou o original). O histórico guarda só a receita.
//
// Passo a passo (por parte do modelo):
//   1. Os triângulos da borda da pintura fina viram os pedaços reais (a árvore do
//      Bambu), e os vizinhos que ganham um ponto no meio do lado são divididos
//      para a malha continuar fechada (sem "T").
//   2. Regiões ligadas: as selecionadas viram peças; das não selecionadas, a maior
//      é o corpo; as outras viram peças na cor original (ex.: o pé abaixo de uma
//      meia listrada). Manchas finas ficam só pintadas (aviso).
//   3. Cada linha de corte (laço) ganha uma membrana; ela não pode atravessar a peça.
//   4. A malha é montada de novo: o corpo fica no objeto original, cada peça vira
//      um objeto novo na mesma placa.

import { LevarCores } from '../../base/cor-suave.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { corSimples, parteEspelhada, atualizarResumo } from '../../base/pintura.js';
import { pedacos, analisar, folha, trocarCores, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { vizinhanca, expandir, INTEIRO, MENOS, completarSemEngolir, criarContexto, mascaraDasRegioes } from '../nucleo/selecao.js';
import { membranaPlana, membranaPlanaComFuros, membranaHarmonica, GradeDeTriangulos, direcoesParaTentar, vetorDeArea } from '../nucleo/membrana.js';
import { ArrayCrescente } from '../../base/malha.js';
import { multiplicar } from '../../base/io/3mf.js';
import { biblioteca } from '../../base/bibliotecas.js';
import { pintarMalha } from './pintar.js';
import { alisarLinhaDaSelecao, FAIXA_PADRAO } from './linha-corte.js';
import { FICHAS } from '../fichas.js';
import { FOLGA } from '../padroes.js';
import { recortarPorDentro } from './recorte-dentro.js';
import { furarPinos } from './pinos-recorte.js';

export const ESPESSURA_MINIMA = 0.8; // mm: abaixo disso a "peça" é só uma casquinha (incrustação)
const FRACAO_BURACO = 0.25; // fechar buracos: manchas com menos de 25% da área da peça
const AFASTAMENTO = 6; // mm entre o corpo e as peças deitadas

export const recortar = {
  ...FICHAS['recortar'],

  aplicar(malha, p) {
    const nTri = malha.indices.length / 3;
    // regiões guardadas pela cor e um ponto (dividir automático, 2.6a) ou a seleção pronta
    let mascara = Array.isArray(p.regioes) ? mascaraDasRegioes(malha, criarContexto(malha), p.regioes) : expandir(p.selecao, nTri);
    if (!mascara) throw new Error(Array.isArray(p.regioes) ? 'A cor deste passo não está mais na peça.' : 'A seleção deste passo é de outra versão do modelo.');
    // cor suave (modelo colorido): antes divide na linha da cor e pinta a região
    let mantidas = [];
    if (p.pintar) {
      // (completar pela cor suave antes: depois de pintar, a cor de trás já não conta)
      if (p.completar !== false) ({ mascara, mantidas } = completarSemEngolir(malha, criarContexto(malha), mascara));
      mascara = pintarMalha(malha, mascara, p.pintar).mascara;
    }
    const info = recortarMalha(malha, mascara, {
      completar: p.completar !== false,
      fecharBuracos: p.fecharBuracos !== false,
      posicao: p.posicao === 'no-lugar' ? 'no-lugar' : 'deitada',
      mantidas,
      linha: p.linha === 'alisar' || p.linha === 'reto' ? p.linha : 'seguir',
      faixa: p.faixa == null ? FAIXA_PADRAO : Number(p.faixa),
      // 1.11c5 (receitas antigas: sem pino)
      encaixe: p.encaixe === 'pino' ? 'pino' : 'nenhum',
      folga: Number(p.folga) > 0 ? Number(p.folga) : FOLGA,
    });
    return { volta: null, tela: 'refazer', info };
  },
};

/** Erro com texto para o Yuri (sem jargão). */
export class ErroRecorte extends Error {}

/** Área de trabalho de uma operação: posições originais + vértices criados. (o corte usa também) */
export function novoTrabalho(malha) {
  return {
    malha,
    P0: malha.posicoes,
    nV0: malha.posicoes.length / 3,
    novos: new ArrayCrescente(Float64Array, 3 * 4096), // vértices criados (pedaços, membranas)
    mapa: new Map(), // posição -> vértice criado (para soldar os pedaços)
  };
}

// ---------------------------------------------------------------------------

/**
 * Recorta a seleção (Uint8Array por triângulo, ver selecao.js). Muda a malha.
 * Devolve { pecas: [{ nome, filamento, triangulos, volume }], ignoradas, avisos }.
 */
export function recortarMalha(malha, mascaraEntrada, opcoes = {}) {
  const { completar = true, fecharBuracos = true, posicao = 'deitada', linha = 'seguir', faixa = FAIXA_PADRAO, encaixe = 'nenhum', folga = FOLGA } = opcoes;
  const earcut = biblioteca('earcut');
  let mascara = mascaraEntrada;
  let ctx = criarContexto(malha);
  // partes de uma cor só: completar pela cor pegaria a parte inteira; fica a seleção de antes
  const mantidas = new Set(opcoes.mantidas || []);
  if (completar) {
    const c = completarSemEngolir(malha, ctx, mascara);
    mascara = c.mascara;
    for (const k of c.mantidas) mantidas.add(k);
  }
  // 1.11c3: a linha da cor vira uma linha lisa (a pintura acompanha) antes de recortar
  let infoLinha = null;
  if (linha === 'alisar' || linha === 'reto') {
    infoLinha = alisarLinhaDaSelecao(malha, mascara, { modo: linha, faixa });
    mascara = infoLinha.mascara;
    ctx = criarContexto(malha);
  }

  const partes = todasAsPartes(malha);
  const trab = novoTrabalho(malha);

  // partes com algo selecionado (só partes normais: modificadores ficam de fora)
  const porParte = new Map();
  for (let t = 0; t < mascara.length; t++) {
    if (!mascara[t]) continue;
    const k = ctx.parteDe[t];
    if (partes[k].parte.subtipo && partes[k].parte.subtipo !== 'normal_part') continue;
    porParte.set(k, (porParte.get(k) || 0) + 1);
  }
  if (!porParte.size) throw new ErroRecorte('Selecione o que quer recortar (a varinha por cor pega a região inteira).');

  const resultados = new Map(); // índice da parte -> { corpo, pecas } ou { inteira }
  const avisos = [];
  let ignoradas = 0;
  for (const k of [...porParte.keys()].sort((a, b) => a - b)) {
    // a parte inteira selecionada (uma peça solta, pega pela casca): sai inteira,
    // como um objeto separado, sem corte (a malha nem precisa ser fechada)
    const r = parteToda(malha, mascara, partes[k].parte)
      ? { k, inteira: true, corpo: null, pecas: [], ignoradas: 0 }
      : recortarParte(trab, ctx, mascara, k, { fecharBuracos, earcut, faceDentro: opcoes.faceDentro === 'sempre' });
    resultados.set(k, r);
    ignoradas += r.ignoradas;
    if (r.avisos) avisos.push(...r.avisos);
    // 1.11c5: pinos nas faces do recorte (plana ou curva)
    if (encaixe === 'pino' && r.corpo && r.pecas.length) avisos.push(...furarPinos(trab, r, { folga, posicao }));
    if (r.porDentro) avisos.push(`A linha da cor em "${r.nome}" não fecha com uma tampa reta: a face de encaixe foi feita por dentro da peça (curva, entrando reta na pele nos primeiros 1,2 mm).`);
  }
  // um objeto com todas as partes selecionadas já é uma peça separada: fica como está
  const objetosInteiros = [];
  malha.objetos.forEach((o) => {
    const ks = [];
    partes.forEach((x, k) => { if (x.objeto === o && (!x.parte.subtipo || x.parte.subtipo === 'normal_part')) ks.push(k); });
    if (!ks.length || !ks.every((k) => resultados.get(k) && resultados.get(k).inteira)) return;
    for (const k of ks) resultados.delete(k);
    objetosInteiros.push(o.nome);
  });
  if (![...resultados.values()].some((r) => r.inteira || (r.corpo && r.pecas.length))) {
    if (objetosInteiros.length) {
      throw new ErroRecorte(`A seleção pega o objeto "${objetosInteiros[0]}" inteiro: ele já é uma peça separada. Para recortar só um pedaço dele, marque o pedaço com o laço (ou a varinha por cor) e recorte de novo.`);
    }
    throw new ErroRecorte('A região selecionada é fina demais para virar uma peça (parece só uma pintura na superfície, como um olho ou um sorriso). Para isso, use "Separar seleção" (incrustação), logo abaixo.');
  }
  const pecasInfo = montarMalha(trab, resultados, posicao);
  if (malha.pinturaCor) atualizarResumo(malha);
  for (const p of pecasInfo) {
    if (p.inteira) avisos.push(`"${p.nome}" já era uma peça solta: saiu inteira, no mesmo lugar, como um objeto separado.`);
  }
  for (const k of mantidas) {
    if (!resultados.has(k) || resultados.get(k).inteira) continue;
    avisos.push(`"${nomeDaParte(partes[k])}" é de uma cor só: completar pela cor pegaria a parte inteira, então recortei só o que estava selecionado.`);
  }
  if (ignoradas) avisos.push(`${ignoradas} mancha${ignoradas === 1 ? '' : 's'} fina${ignoradas === 1 ? '' : 's'} demais para virar peça ficaram só pintadas.`);
  if (infoLinha) avisos.push(...infoLinha.avisos);
  const linhaInfo = infoLinha ? { alisadas: infoLinha.alisadas, retas: infoLinha.retas, repintados: infoLinha.repintados } : null;
  return { pecas: pecasInfo, ignoradas, avisos, linha: linhaInfo };
}

/** Nome para as mensagens: "objeto › parte" (ou só o objeto, se ele tem uma parte). */
function nomeDaParte({ parte, objeto }) {
  return objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
}

/** Todos os triângulos da parte estão selecionados por inteiro? */
function parteToda(malha, mascara, parte) {
  const t1 = parte.primeiroTriangulo + parte.numTriangulos;
  if (!(parte.numTriangulos > 0)) return false;
  for (let t = parte.primeiroTriangulo; t < t1; t++) if (mascara[t] !== INTEIRO) return false;
  return true;
}

// ---------------------------------------------------------------------------
// posições

export const coord = (trab, v, e) => (v < trab.nV0 ? trab.P0[v * 3 + e] : trab.novos.dados[(v - trab.nV0) * 3 + e]);

export function criarVertice(trab, x, y, z, soldar = true) {
  const chave = soldar ? `${x}|${y}|${z}` : null;
  if (chave) {
    const ja = trab.mapa.get(chave);
    if (ja !== undefined) return ja;
  }
  const id = trab.nV0 + trab.novos.tamanho / 3;
  trab.novos.push3(x, y, z);
  if (chave) trab.mapa.set(chave, id);
  return id;
}

/** Vértice já criado no meio do lado p-q (ou undefined). */
function meio(trab, p, q) {
  const x = (coord(trab, p, 0) + coord(trab, q, 0)) / 2;
  const y = (coord(trab, p, 1) + coord(trab, q, 1)) / 2;
  const z = (coord(trab, p, 2) + coord(trab, q, 2)) / 2;
  return trab.mapa.get(`${x}|${y}|${z}`);
}

/** Todos os vértices criados em cima do lado p -> q, em ordem (pontos do meio, recursivo). */
function pontosNoLado(trab, p, q, saida, prof = 0) {
  if (prof > 40) return;
  const m = meio(trab, p, q);
  // lado de comprimento zero (dois vértices no mesmo lugar): o "meio" é a própria ponta
  if (m === undefined || m === p || m === q) return;
  pontosNoLado(trab, p, m, saida, prof + 1);
  saida.push(m);
  pontosNoLado(trab, m, q, saida, prof + 1);
}

/** Todas as posições (originais + criadas) num array só, para os testes de cruzamento. */
function todasAsPosicoes(trab, extras = null) {
  const n0 = trab.nV0 * 3, nn = trab.novos.tamanho, ne = extras ? extras.length : 0;
  const P = new Float64Array(n0 + nn + ne);
  P.set(trab.P0);
  P.set(trab.novos.dados.subarray(0, nn), n0);
  if (extras) P.set(extras, n0 + nn);
  return P;
}

export function volumeDe(trab, tris, sinal = 1) {
  let v = 0;
  for (let k = 0; k < tris.length; k += 3) {
    const a = tris[k], b = tris[k + 1], c = tris[k + 2];
    const ax = coord(trab, a, 0), ay = coord(trab, a, 1), az = coord(trab, a, 2);
    const bx = coord(trab, b, 0), by = coord(trab, b, 1), bz = coord(trab, b, 2);
    const cx = coord(trab, c, 0), cy = coord(trab, c, 1), cz = coord(trab, c, 2);
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return (v / 6) * sinal;
}

export function areaDe(trab, a, b, c) {
  const ux = coord(trab, b, 0) - coord(trab, a, 0), uy = coord(trab, b, 1) - coord(trab, a, 1), uz = coord(trab, b, 2) - coord(trab, a, 2);
  const vx = coord(trab, c, 0) - coord(trab, a, 0), vy = coord(trab, c, 1) - coord(trab, a, 1), vz = coord(trab, c, 2) - coord(trab, a, 2);
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

// ---------------------------------------------------------------------------
// 1. pedaços da pintura fina e divisão dos vizinhos

/**
 * Uma parte vira a lista de triângulos de trabalho:
 *   L (3 por triângulo, vértices globais), orig (triângulo original ou -1),
 *   est (cor da folha nos triângulos novos: 0 = a do filamento da parte), sel (1 = selecionado)
 * escolher(t, cor) (opcional, usado pela incrustação): o valor de "sel" de cada pedaço,
 * pelo triângulo original t e pela cor (filamento) que sai ali; sem ele, vale a seleção.
 */
export function triangulosDaParte(trab, ctx, mascara, k, escolher = null) {
  const malha = trab.malha;
  const { parte, objeto } = todasAsPartes(malha)[k];
  const fil = filamentoDaParte(parte, objeto);
  const espelhada = parteEspelhada(objeto, parte);
  const cor = malha.pinturaCor;
  const idx = malha.indices;
  const t0 = parte.primeiroTriangulo, t1 = t0 + parte.numTriangulos;
  const viz = ctx.viz;
  const fino = (t) => cor && corSimples(cor, t) === -1;

  const L = new ArrayCrescente(Uint32Array, parte.numTriangulos * 3 + 1024);
  const orig = new ArrayCrescente(Int32Array, parte.numTriangulos + 256);
  const est = new ArrayCrescente(Uint8Array, parte.numTriangulos + 256);
  const sel = new ArrayCrescente(Uint8Array, parte.numTriangulos + 256);

  const virou = new Map(); // triângulo original -> 'pedacos' | 'leque'
  const folhas = []; // [t, estado, a, b, c, selecionado]
  const pelaMascara = (v, ef) => (v === INTEIRO ? 1 : v === 0 ? 0 : v < MENOS ? (ef === v ? 1 : 0) : (ef !== v - MENOS ? 1 : 0));
  const escolherFolha = (t, ef) => (escolher ? escolher(t, ef) : pelaMascara(mascara[t], ef));

  const materializar = (t) => {
    virou.set(t, 'pedacos');
    const ia = idx[t * 3], ib = idx[t * 3 + (espelhada ? 2 : 1)], ic = idx[t * 3 + (espelhada ? 1 : 2)];
    const A = [coord(trab, ia, 0), coord(trab, ia, 1), coord(trab, ia, 2)];
    const B = [coord(trab, ib, 0), coord(trab, ib, 1), coord(trab, ib, 2)];
    const C = [coord(trab, ic, 0), coord(trab, ic, 1), coord(trab, ic, 2)];
    const id = (x, y, z) => {
      if (x === A[0] && y === A[1] && z === A[2]) return ia;
      if (x === B[0] && y === B[1] && z === B[2]) return ib;
      if (x === C[0] && y === C[1] && z === C[2]) return ic;
      return criarVertice(trab, x, y, z);
    };
    const r = pedacos(cor.codigos, cor.inicio[t], cor.inicio[t + 1], A, B, C, (es, x0, y0, z0, x1, y1, z1, x2, y2, z2) => {
      const a = id(x0, y0, z0), b = id(x1, y1, z1), c = id(x2, y2, z2);
      const ef = es > 0 ? es : fil;
      // na malha a parte espelhada guarda a ordem invertida
      if (espelhada) folhas.push(t, es, a, c, b, escolherFolha(t, ef));
      else folhas.push(t, es, a, b, c, escolherFolha(t, ef));
    });
    if (r < 0) throw new ErroRecorte('A pintura de um triângulo está quebrada; não consegui recortar por ela.');
  };

  // borda da seleção na pintura fina
  let fila = [];
  for (let t = t0; t < t1; t++) {
    const v = mascara[t];
    if (v && v !== INTEIRO && fino(t)) { materializar(t); fila.push(t); }
  }
  // vizinhos que ganharam um ponto no meio de um lado: pintura fina vira pedaços
  // também (e espalha); os outros são divididos em leque
  while (fila.length) {
    const prox = [];
    for (const t of fila) {
      for (let e = 0; e < 3; e++) {
        const u = viz[t * 3 + e];
        if (u < t0 || u >= t1 || virou.has(u)) continue;
        let tem = false;
        for (let q = 0; q < 3 && !tem; q++) {
          if (meio(trab, idx[u * 3 + q], idx[u * 3 + (q + 1) % 3]) !== undefined) tem = true;
        }
        if (!tem) continue;
        if (fino(u)) { materializar(u); prox.push(u); } else virou.set(u, 'leque');
      }
    }
    fila = prox;
  }

  // triângulos que ficam como estão
  for (let t = t0; t < t1; t++) {
    if (virou.has(t)) continue;
    L.push3(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]);
    orig.push1(t);
    est.push1(0);
    const v = mascara[t];
    if (!escolher && (v === 0 || v === INTEIRO)) sel.push1(v ? 1 : 0);
    else {
      // "só a cor F" num triângulo de uma cor só (sem pintura fina)
      const e = cor ? corSimples(cor, t) : 0;
      sel.push1(escolherFolha(t, e > 0 ? e : fil));
    }
  }
  // triângulo (a, b, c) com pontos novos nos lados: divide sem deixar "T"
  const lado = [];
  const emitir = (a, b, c, estado, s) => {
    const poligono = [];
    const temPonto = [false, false, false];
    const cantos = [a, b, c];
    for (let e = 0; e < 3; e++) {
      poligono.push(cantos[e]);
      lado.length = 0;
      pontosNoLado(trab, cantos[e], cantos[(e + 1) % 3], lado);
      if (lado.length) temPonto[e] = true;
      for (const m of lado) poligono.push(m);
    }
    const add = (x, y, z) => { L.push3(x, y, z); orig.push1(-1); est.push1(estado); sel.push1(s); };
    if (poligono.length === 3) { add(a, b, c); return; }
    // canto cujos dois lados não têm ponto: leque a partir dele
    for (let e = 0; e < 3; e++) {
      if (temPonto[e] || temPonto[(e + 2) % 3]) continue;
      const i0 = poligono.indexOf(cantos[e]);
      const n = poligono.length;
      for (let q = 1; q < n - 1; q++) add(cantos[e], poligono[(i0 + q) % n], poligono[(i0 + q + 1) % n]);
      return;
    }
    // senão, leque a partir do centro
    const cx = (coord(trab, a, 0) + coord(trab, b, 0) + coord(trab, c, 0)) / 3;
    const cy = (coord(trab, a, 1) + coord(trab, b, 1) + coord(trab, c, 1)) / 3;
    const cz = (coord(trab, a, 2) + coord(trab, b, 2) + coord(trab, c, 2)) / 3;
    const m = criarVertice(trab, cx, cy, cz, false);
    for (let q = 0; q < poligono.length; q++) add(poligono[q], poligono[(q + 1) % poligono.length], m);
  };
  for (let i = 0; i < folhas.length; i += 6) emitir(folhas[i + 2], folhas[i + 3], folhas[i + 4], folhas[i + 1], folhas[i + 5]);
  for (const [t, jeito] of virou) {
    if (jeito !== 'leque') continue;
    const e = cor ? corSimples(cor, t) : 0;
    emitir(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2], e > 0 ? e : 0, escolher ? escolher(t, e > 0 ? e : fil) : mascara[t] ? 1 : 0);
  }
  return { L: L.final(), orig: orig.final(), est: est.final(), sel: sel.final(), fil, espelhada, pintados: virou.size };
}

// ---------------------------------------------------------------------------
// 2. regiões e laços

/** Regiões ligadas pelos lados entre triângulos com o mesmo "sel". */
export function regioes(viz, sel) {
  const n = sel.length;
  const comp = new Int32Array(n).fill(-1);
  let nc = 0;
  const fila = new Int32Array(n);
  for (let t = 0; t < n; t++) {
    if (comp[t] >= 0) continue;
    const s = sel[t];
    let ini = 0, fim = 0;
    fila[fim++] = t;
    comp[t] = nc;
    while (ini < fim) {
      const u = fila[ini++];
      for (let e = 0; e < 3; e++) {
        const w = viz[u * 3 + e];
        if (w >= 0 && comp[w] < 0 && sel[w] === s) { comp[w] = nc; fila[fim++] = w; }
      }
    }
    nc++;
  }
  return { comp, nc };
}

/**
 * Laços da borda entre o selecionado e o resto. Cada laço anda no sentido da borda
 * da região selecionada. Devolve [{ ids, regiaoSel, regiaoResto }].
 */
export function lacos(L, viz, sel, comp) {
  const n = sel.length;
  const usado = new Uint8Array(n * 3);
  const lista = [];
  for (let t0 = 0; t0 < n; t0++) {
    if (!sel[t0]) continue;
    for (let k0 = 0; k0 < 3; k0++) {
      if (usado[t0 * 3 + k0] || sel[viz[t0 * 3 + k0]]) continue;
      const ids = [];
      const restos = new Set();
      let t = t0, k = k0, guarda = 0;
      do {
        usado[t * 3 + k] = 1;
        ids.push(L[t * 3 + k]);
        restos.add(comp[viz[t * 3 + k]]);
        const b = L[t * 3 + (k + 1) % 3];
        // gira em volta de b, por dentro da região, até achar o próximo lado da borda
        let tt = t, kk = (k + 1) % 3, giro = 0;
        for (;;) {
          const u = viz[tt * 3 + kk];
          if (!sel[u]) break;
          const c = L[tt * 3 + (kk + 1) % 3];
          let q = -1;
          for (let j = 0; j < 3; j++) if (L[u * 3 + j] === c && L[u * 3 + (j + 1) % 3] === b) { q = j; break; }
          if (q < 0) throw new ErroRecorte('A malha tem triângulos virados ao contrário perto do corte; não consegui recortar.');
          tt = u;
          kk = (q + 1) % 3;
          if (++giro > 10000) throw new ErroRecorte('A malha está estranha perto do corte (vértice com triângulos demais).');
        }
        t = tt;
        k = kk;
        if (++guarda > 50_000_000) throw new ErroRecorte('A linha de corte não fecha.');
      } while (!(t === t0 && k === k0));
      lista.push({ ids, regiaoSel: comp[t0], regiaoResto: comp[viz[t0 * 3 + k0]], restos });
    }
  }
  return lista;
}

/** O laço passa duas vezes pelo mesmo vértice? (a seleção encosta nela mesma num ponto) */
function lacoBeliscado(ids) {
  return repetidos(ids).length > 0;
}

function repetidos(ids) {
  const vistos = new Set(), r = [];
  for (const v of ids) {
    if (vistos.has(v)) r.push(v);
    vistos.add(v);
  }
  return r;
}

/**
 * Divide os lados que ligam dois vértices da linha de corte sem fazer parte dela
 * (ponto no meio, triângulos em leque). Muda w.L, w.orig, w.est, w.sel.
 * Devolve quantos lados dividiu (0 = nada mudou).
 */
function separarCordas(trab, w, viz) {
  const { L, orig, est, sel } = w;
  const n = sel.length;
  const naBorda = new Set();
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      if (sel[t] !== sel[viz[t * 3 + k]]) { naBorda.add(L[t * 3 + k]); naBorda.add(L[t * 3 + (k + 1) % 3]); }
    }
  }
  const meios = new Map();
  const chave = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      const u = viz[t * 3 + k];
      if (u < t || sel[t] !== sel[u]) continue;
      const a = L[t * 3 + k], b = L[t * 3 + (k + 1) % 3];
      if (!naBorda.has(a) || !naBorda.has(b)) continue;
      const m = criarVertice(trab, (coord(trab, a, 0) + coord(trab, b, 0)) / 2, (coord(trab, a, 1) + coord(trab, b, 1)) / 2, (coord(trab, a, 2) + coord(trab, b, 2)) / 2, false);
      meios.set(chave(a, b), m);
    }
  }
  if (!meios.size) return 0;
  const cor = trab.malha.pinturaCor;
  const L2 = new ArrayCrescente(Uint32Array, L.length + meios.size * 12);
  const orig2 = new ArrayCrescente(Int32Array, n + meios.size * 4);
  const est2 = new ArrayCrescente(Uint8Array, n + meios.size * 4);
  const sel2 = new ArrayCrescente(Uint8Array, n + meios.size * 4);
  for (let t = 0; t < n; t++) {
    const cantos = [L[t * 3], L[t * 3 + 1], L[t * 3 + 2]];
    const m = [0, 1, 2].map((e) => meios.get(chave(cantos[e], cantos[(e + 1) % 3])));
    if (m[0] === undefined && m[1] === undefined && m[2] === undefined) {
      L2.push3(cantos[0], cantos[1], cantos[2]); orig2.push1(orig[t]); est2.push1(est[t]); sel2.push1(sel[t]);
      continue;
    }
    // cor do triângulo dividido (os pedaços novos não guardam a árvore da pintura)
    let e = est[t];
    if (orig[t] >= 0) {
      const o = orig[t];
      const s = cor ? corSimples(cor, o) : 0;
      if (s >= 0) e = s;
      else if (s === -1) e = analisar(cor.codigos, cor.inicio[o], cor.inicio[o + 1]).dominante;
      else e = 0;
    }
    const poligono = [];
    for (let q = 0; q < 3; q++) { poligono.push(cantos[q]); if (m[q] !== undefined) poligono.push(m[q]); }
    const add = (a, b, c) => { L2.push3(a, b, c); orig2.push1(-1); est2.push1(e); sel2.push1(sel[t]); };
    let feito = false;
    for (let q = 0; q < 3 && !feito; q++) {
      if (m[q] !== undefined || m[(q + 2) % 3] !== undefined) continue;
      const i0 = poligono.indexOf(cantos[q]);
      for (let j = 1; j < poligono.length - 1; j++) add(cantos[q], poligono[(i0 + j) % poligono.length], poligono[(i0 + j + 1) % poligono.length]);
      feito = true;
    }
    if (!feito) {
      const c = criarVertice(trab,
        (coord(trab, cantos[0], 0) + coord(trab, cantos[1], 0) + coord(trab, cantos[2], 0)) / 3,
        (coord(trab, cantos[0], 1) + coord(trab, cantos[1], 1) + coord(trab, cantos[2], 1)) / 3,
        (coord(trab, cantos[0], 2) + coord(trab, cantos[1], 2) + coord(trab, cantos[2], 2)) / 3, false);
      for (let j = 0; j < poligono.length; j++) add(poligono[j], poligono[(j + 1) % poligono.length], c);
    }
  }
  w.L = L2.final(); w.orig = orig2.final(); w.est = est2.final(); w.sel = sel2.final();
  return meios.size;
}

// ---------------------------------------------------------------------------
// 3. membranas

/**
 * Membrana de um laço. jeito: 'plana' ou 'harmonica'. Devolve
 * { tris (ids globais; vértices novos com id >= base), novos, jeito } ou null.
 * Os ids dos vértices novos começam em "base" (ainda não criados em trab.novos).
 */
export function pontosDoLaco(trab, laco) {
  const n = laco.ids.length;
  const pts = new Float64Array(n * 3);
  laco.ids.forEach((v, i) => { pts[i * 3] = coord(trab, v, 0); pts[i * 3 + 1] = coord(trab, v, 1); pts[i * 3 + 2] = coord(trab, v, 2); });
  return pts;
}

/** Simplificações do laço a tentar (mm), pelo tamanho dele. */
function tolerancias(pts) {
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pts.length; i += 3) for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], pts[i + e]); hi[e] = Math.max(hi[e], pts[i + e]); }
  const d = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  return [0, Math.max(0.02, d * 0.003), Math.max(0.05, d * 0.01), Math.max(0.1, d * 0.03)];
}

function membranaDoLaco(trab, laco, earcut, jeito, base, normal = null, tol = null) {
  const n = laco.ids.length;
  const pts = pontosDoLaco(trab, laco);
  let m = null;
  if (jeito === 'plana') {
    for (const t of tol == null ? tolerancias(pts) : [tol]) { m = membranaPlana(pts, earcut, normal, t); if (m) break; }
  } else m = membranaHarmonica(pts);
  if (!m) return null;
  const tris = new Uint32Array(m.tris.length);
  for (let i = 0; i < m.tris.length; i++) {
    const j = m.tris[i];
    tris[i] = j < n ? laco.ids[j] : base + (j - n);
  }
  return { tris, novos: m.novos, jeito: m.jeito };
}

/** Volume (assinado) da membrana + área dela, usando as posições novas quando houver. */
function volumeEAreaDaMembrana(trab, mem, base) {
  const pos = (v, e) => (v >= base ? mem.novos[(v - base) * 3 + e] : coord(trab, v, e));
  let vol = 0, area = 0;
  const t = mem.tris;
  for (let k = 0; k < t.length; k += 3) {
    const a = t[k], b = t[k + 1], c = t[k + 2];
    const ax = pos(a, 0), ay = pos(a, 1), az = pos(a, 2);
    const bx = pos(b, 0), by = pos(b, 1), bz = pos(b, 2);
    const cx = pos(c, 0), cy = pos(c, 1), cz = pos(c, 2);
    vol += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  return { vol: vol / 6, area };
}

// ---------------------------------------------------------------------------

function recortarParte(trab, ctx, mascara, k, { fecharBuracos, earcut, faceDentro = false }) {
  const malha = trab.malha;
  const nome = nomeDaParte(todasAsPartes(malha)[k]);
  const w = triangulosDaParte(trab, ctx, mascara, k);
  let { L, sel } = w;
  let nLoc = sel.length;
  let viz = vizinhanca({ posicoes: { length: (trab.nV0 + trab.novos.tamanho / 3) * 3 }, indices: L });
  for (let i = 0; i < viz.length; i++) {
    if (viz[i] < 0) throw new ErroRecorte(`A malha de "${nome}" tem furos (não é fechada). Conserte a malha (por exemplo, no Bambu Studio) e tente de novo.`);
  }
  // lado de fora da parte (STL "do avesso" tem volume negativo)
  const sinal = volumeDe(trab, L) < 0 ? -1 : 1;
  const areaTri = new Float64Array(nLoc);
  const volTri = new Float64Array(nLoc);
  for (let t = 0; t < nLoc; t++) {
    areaTri[t] = areaDe(trab, L[t * 3], L[t * 3 + 1], L[t * 3 + 2]);
    volTri[t] = volumeDe(trab, L.subarray(t * 3, t * 3 + 3));
  }

  let ignoradas = 0;
  let estado = null;
  // cada triângulo muda de lado no máximo uma vez: uma região fina dos dois lados (ex.: a
  // face de um recorte anterior encostada na pele) ficava trocando de lado sem parar
  const travado = new Uint8Array(nLoc);
  for (let volta = 0; volta < 40; volta++) {
    const { comp, nc } = regioes(viz, sel);
    const area = new Float64Array(nc);
    const volC = new Float64Array(nc);
    const selDe = new Uint8Array(nc);
    for (let t = 0; t < nLoc; t++) { area[comp[t]] += areaTri[t]; volC[comp[t]] += volTri[t]; selDe[comp[t]] = sel[t]; }
    const restos = [], selecionadas = [];
    for (let c = 0; c < nc; c++) (selDe[c] ? selecionadas : restos).push(c);
    if (!restos.length) {
      // a cor pega a parte toda (pintura fina de uma cor só): a parte sai inteira
      if (volta === 0) return { k, inteira: true, corpo: null, pecas: [], ignoradas: 0 };
      throw new ErroRecorte(`Em "${nome}" a seleção acabou pegando a parte inteira. Marque só o pedaço que quer recortar (com o laço, por exemplo) e tente de novo.`);
    }
    if (!selecionadas.length) {
      if (ignoradas) throw new ErroRecorte(`A região selecionada em "${nome}" é fina demais para virar uma peça (parece só uma pintura na superfície, como um olho ou um sorriso). Para isso, use "Separar seleção" (incrustação), logo abaixo.`);
      return { k, nome, corpo: null, pecas: [], ignoradas, w };
    }
    const corpo = restos.reduce((a, b) => (area[b] > area[a] ? b : a));
    const lista = lacos(L, viz, sel, comp);
    const lacosDe = new Map();
    for (const l of lista) {
      for (const c of [l.regiaoSel, ...l.restos]) {
        if (!lacosDe.has(c)) lacosDe.set(c, []);
        lacosDe.get(c).push(l);
      }
    }
    // a seleção encosta nela mesma num vértice: os triângulos de fora que tocam
    // esse vértice entram na peça (a cor deles não muda; o corte desvia um triângulo)
    const beliscos = new Set();
    for (const l of lista) for (const v of repetidos(l.ids)) beliscos.add(v);
    let mudouBelisco = false;
    if (beliscos.size) {
      for (let t = 0; t < nLoc; t++) {
        if (!sel[t] && (beliscos.has(L[t * 3]) || beliscos.has(L[t * 3 + 1]) || beliscos.has(L[t * 3 + 2]))) { sel[t] = 1; mudouBelisco = true; }
      }
      if (mudouBelisco) continue;
    }
    let mudou = false;
    const decisao = new Uint8Array(nc).fill(255); // 255 = fica como está
    const marcar = (c, valor) => { decisao[c] = valor; mudou = true; };
    const aplicarDecisoes = () => {
      let n = 0;
      for (let t = 0; t < nLoc; t++) {
        const d = decisao[comp[t]];
        if (d === 255 || travado[t] || sel[t] === d) continue;
        sel[t] = d; travado[t] = 1; n++;
      }
      return n;
    };
    // membranas (rascunho) e "espessura" de cada região: volume ÷ área do corte.
    // ~0 = casquinha na superfície; negativa = cavidade (ex.: o encaixe oco de um pino)
    for (const l of lista) {
      l.mem = membranaDoLaco(trab, l, earcut, 'plana', 0) || membranaDoLaco(trab, l, earcut, 'harmonica', 1 << 30);
      l.medida = l.mem ? volumeEAreaDaMembrana(trab, l.mem, l.mem.jeito === 'plana' ? Infinity : 1 << 30) : null;
    }
    const espessura = (c, ehSel) => {
      const ls = lacosDe.get(c) || [];
      if (ls.some((l) => !l.medida)) return Infinity; // sem membrana: decide depois
      let v = volC[c], a = 0;
      for (const l of ls) {
        v += ehSel ? -l.medida.vol : l.medida.vol; // a peça recortada usa a membrana invertida
        a += l.medida.area;
      }
      return a > 0 ? (v * sinal) / a : Infinity;
    };
    for (const c of selecionadas) {
      if (espessura(c, true) < ESPESSURA_MINIMA) { marcar(c, 0); ignoradas++; }
    }
    for (const c of restos) {
      if (c === corpo) continue;
      const e = espessura(c, false);
      if (e < -ESPESSURA_MINIMA) continue; // cavidade: fica com o corpo (membrana com furo)
      if (e < ESPESSURA_MINIMA) { marcar(c, 1); continue; } // casquinha dentro da seleção
      // buraco pequeno dentro da seleção (um logo em relevo, um cadarço…)
      if (fecharBuracos) {
        const vizinhas = new Set((lacosDe.get(c) || []).map((l) => l.regiaoSel));
        if (vizinhas.size === 1 && area[c] < FRACAO_BURACO * area[[...vizinhas][0]]) marcar(c, 1);
      }
    }
    if (mudou && aplicarDecisoes()) continue;
    estado = true;
    break;
  }
  // manchas demais para decidir pelas membranas: a face por dentro não depende delas
  if (!estado) return porDentroOuErro(trab, w, viz, { k, nome, sinal, ignoradas, motivo: 'manchas' });
  // (testes: a face por dentro sempre, sem tentar a tampa reta)
  if (faceDentro) return porDentroOuErro(trab, w, viz, { k, nome, sinal, ignoradas, motivo: 'torta' });

  // Lados da malha que ligam dois pontos da linha de corte sem serem a linha: a
  // membrana plana poderia usar o mesmo lado e a malha deixaria de ser fechada.
  // Esses lados ganham um ponto no meio (a forma não muda).
  if (separarCordas(trab, w, viz)) {
    ({ L, sel } = w);
    nLoc = sel.length;
    viz = vizinhanca({ posicoes: { length: (trab.nV0 + trab.novos.tamanho / 3) * 3 }, indices: L });
  }
  const { comp, nc } = regioes(viz, sel);
  const area = new Float64Array(nc);
  const selDe = new Uint8Array(nc);
  for (let t = 0; t < nLoc; t++) { area[comp[t]] += areaDe(trab, L[t * 3], L[t * 3 + 1], L[t * 3 + 2]); selDe[comp[t]] = sel[t]; }
  const lista = lacos(L, viz, sel, comp);
  for (const l of lista) {
    if (lacoBeliscado(l.ids)) return porDentroOuErro(trab, w, viz, { k, nome, sinal, ignoradas, motivo: 'belisco' });
  }

  // membranas definitivas: não podem atravessar a peça
  const pos = (v, e) => coord(trab, v, e);
  const superficie = new GradeDeTriangulos(L, pos);
  const aceitar = (mem) => {
    // cria os vértices de dentro da membrana e troca os ids temporários
    if (!mem.novos.length) return mem.tris;
    const base = 1 << 30;
    const primeiro = trab.nV0 + trab.novos.tamanho / 3;
    for (let i = 0; i < mem.novos.length; i += 3) criarVertice(trab, mem.novos[i], mem.novos[i + 1], mem.novos[i + 2], false);
    const tris = new Uint32Array(mem.tris.length);
    for (let i = 0; i < tris.length; i++) tris[i] = mem.tris[i] >= base ? primeiro + (mem.tris[i] - base) : mem.tris[i];
    return tris;
  };
  const cruza = (tris) => {
    for (let i = 0; i < tris.length; i += 3) if (superficie.cruza(pos, tris[i], tris[i + 1], tris[i + 2])) return true;
    // a membrana não pode atravessar ela mesma
    const propria = new GradeDeTriangulos(tris, pos);
    for (let i = 0; i < tris.length; i += 3) if (propria.cruza(pos, tris[i], tris[i + 1], tris[i + 2])) return true;
    return false;
  };
  const ptsDe = new Map(lista.map((l) => [l, pontosDoLaco(trab, l)]));
  const tamanho = new Map(lista.map((l) => { const v = vetorDeArea(ptsDe.get(l)); return [l, Math.hypot(v[0], v[1], v[2])]; }));

  // Laços um dentro do outro, no mesmo plano (a perna cortada na altura do encaixe
  // oco do pino): uma membrana só, com furo.
  const grupos = [];
  const porSel = new Map();
  for (const l of lista) {
    if (!porSel.has(l.regiaoSel)) porSel.set(l.regiaoSel, []);
    porSel.get(l.regiaoSel).push(l);
  }
  for (const ls of porSel.values()) {
    if (ls.length < 2) continue;
    ls.sort((a, b) => tamanho.get(b) - tamanho.get(a));
    const livre = new Set(ls);
    for (const l0 of ls) {
      if (!livre.has(l0)) continue;
      livre.delete(l0);
      const dentroDele = [...livre].filter((li) => lacoDentroDe(ptsDe.get(li), ptsDe.get(l0)));
      if (!dentroDele.length) continue;
      const g = [l0, ...dentroDele];
      const lacosPts = g.map((l) => ptsDe.get(l));
      const ids = g.flatMap((l) => l.ids);
      let tris = null;
      for (const tol of tolerancias(lacosPts[0])) {
        for (const d of direcoesParaTentar(lacosPts[0], 24)) {
          const m = membranaPlanaComFuros(lacosPts, earcut, d, tol);
          if (!m) continue;
          const t = Uint32Array.from(m.tris, (j) => ids[j]);
          if (!cruza(t)) { tris = t; break; }
        }
        if (tris) break;
      }
      if (!tris) continue;
      g[0].tris = tris;
      for (let i = 1; i < g.length; i++) { g[i].tris = new Uint32Array(0); livre.delete(g[i]); }
      grupos.push(g);
    }
  }
  for (const l of lista) {
    if (l.tris) continue;
    // a plana na direção média; se atravessar a peça, em outras direções e com o
    // laço simplificado; por fim a harmônica
    let tris = null;
    const pts = ptsDe.get(l);
    const direcoes = direcoesParaTentar(pts, 24);
    for (const tol of tolerancias(pts)) {
      for (let i = 0; i < direcoes.length && !tris; i++) {
        const m = membranaDoLaco(trab, l, earcut, 'plana', 0, direcoes[i], tol);
        if (m && !cruza(m.tris)) tris = m.tris;
      }
      if (tris) break;
    }
    if (!tris) {
      const m = membranaDoLaco(trab, l, earcut, 'harmonica', 1 << 30);
      const t = m ? aceitar(m) : null;
      if (t && !cruza(t)) tris = t;
    }
    if (!tris) return porDentroOuErro(trab, w, viz, { k, nome, sinal, ignoradas, motivo: 'torta' });
    l.tris = tris;
  }
  // membranas de laços diferentes não podem se cruzar
  if (lista.length > 1) {
    const todas = new ArrayCrescente(Uint32Array, 3 * 1024);
    for (const l of lista) for (let i = 0; i < l.tris.length; i++) todas.push1(l.tris[i]);
    const T = todas.final();
    const g = new GradeDeTriangulos(T, pos);
    for (let i = 0; i < T.length; i += 3) {
      if (g.cruza(pos, T[i], T[i + 1], T[i + 2])) return porDentroOuErro(trab, w, viz, { k, nome, sinal, ignoradas, motivo: 'cruzam' });
    }
  }

  // 4. peças: regiões ligadas por uma membrana com furo são a mesma peça
  const pai = Int32Array.from({ length: nc }, (_, i) => i);
  const raiz = (c) => { while (pai[c] !== c) { pai[c] = pai[pai[c]]; c = pai[c]; } return c; };
  const unir = (a, b) => { a = raiz(a); b = raiz(b); if (a !== b) pai[b] = a; };
  for (const g of grupos) {
    const ss = g.map((l) => l.regiaoSel);
    const rs = g.flatMap((l) => [...l.restos]);
    for (const x of ss) unir(ss[0], x);
    for (const x of rs) unir(rs[0], x);
  }
  // a maior região de fora (com as ligadas a ela) é o corpo
  let corpo = -1;
  for (let c = 0; c < nc; c++) if (!selDe[c] && (corpo < 0 || area[c] > area[corpo])) corpo = c;
  corpo = raiz(corpo);
  const conjuntos = new Map();
  for (let c = 0; c < nc; c++) {
    const r = raiz(c);
    if (!conjuntos.has(r)) conjuntos.set(r, []);
    conjuntos.get(r).push(c);
  }
  const juntar = (r) => {
    const membros = new Set(conjuntos.get(r));
    const ehSel = !!selDe[r];
    const tris = new ArrayCrescente(Uint32Array, 3 * 1024);
    const de = new ArrayCrescente(Int32Array, 1024); // triângulo de trabalho, ou -1 = membrana
    for (let t = 0; t < nLoc; t++) {
      if (!membros.has(comp[t])) continue;
      tris.push3(L[t * 3], L[t * 3 + 1], L[t * 3 + 2]);
      de.push1(t);
    }
    let maior = null, areaMaior = -1;
    for (const l of lista) {
      const toca = ehSel ? membros.has(l.regiaoSel) : [...l.restos].some((c) => membros.has(c));
      if (!toca || !l.tris.length) continue;
      let areaL = 0;
      const nx = [0, 0, 0];
      for (let i = 0; i < l.tris.length; i += 3) {
        let a = l.tris[i], b = l.tris[i + 1], cc = l.tris[i + 2];
        if (ehSel) { const x = b; b = cc; cc = x; } // a peça recortada usa a membrana invertida
        tris.push3(a, b, cc);
        de.push1(-1);
        const ux = coord(trab, b, 0) - coord(trab, a, 0), uy = coord(trab, b, 1) - coord(trab, a, 1), uz = coord(trab, b, 2) - coord(trab, a, 2);
        const vx = coord(trab, cc, 0) - coord(trab, a, 0), vy = coord(trab, cc, 1) - coord(trab, a, 1), vz = coord(trab, cc, 2) - coord(trab, a, 2);
        const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        nx[0] += n[0]; nx[1] += n[1]; nx[2] += n[2];
        areaL += 0.5 * Math.hypot(n[0], n[1], n[2]);
      }
      if (areaL > areaMaior) { areaMaior = areaL; maior = nx.map((x) => x * sinal); }
    }
    const T = tris.final();
    const volume = volumeDe(trab, T, sinal);
    if (!(volume > 0)) throw new ErroRecorte(`O fechamento do corte em "${nome}" saiu do avesso. Ajuste a seleção e tente de novo.`);
    return { tris: T, de: de.final(), normalCorte: maior, volume, ehSel };
  };
  const corpoPeca = juntar(corpo);
  const pecas = [];
  for (const [r] of conjuntos) if (r !== corpo && selDe[r]) pecas.push(juntar(r));
  for (const [r] of conjuntos) if (r !== corpo && !selDe[r]) pecas.push(juntar(r));
  return { k, nome, corpo: corpoPeca, pecas, ignoradas, w, sinal };
}

/**
 * 1.11c4: a tampa reta e a bolha não fecham o corte sem atravessar a peça; a face de
 * encaixe é calculada por dentro (voxels + manifold). Sem o manifold, o erro de antes.
 */
function porDentroOuErro(trab, w, viz, { k, nome, sinal, ignoradas, motivo }) {
  const r = recortarPorDentro(trab, w, viz, { nome, sinal });
  if (r && r.vazio) return { k, nome, corpo: null, pecas: [], ignoradas: ignoradas + 1, w };
  if (r) return { k, nome, corpo: r.corpo, pecas: r.pecas, ignoradas, w, sinal, avisos: r.avisos, porDentro: true };
  if (motivo === 'manchas') throw new ErroRecorte(`Não consegui decidir o recorte de "${nome}" (a seleção tem manchas demais). Tente com a varinha em "Só a região tocada".`);
  if (motivo === 'belisco') throw new ErroRecorte(`A seleção em "${nome}" encosta nela mesma num ponto. Use Crescer ou Encolher (0,5 mm) e tente de novo.`);
  if (motivo === 'cruzam') throw new ErroRecorte(`Dois cortes em "${nome}" se cruzam por dentro da peça. Recorte uma região de cada vez.`);
  throw new ErroRecorte(`A linha da cor em "${nome}" é torta demais para fechar o corte sem atravessar a peça. Ajuste a seleção (Crescer ou Encolher, ou o laço) para a linha ficar mais reta, ou use o corte reto: o app põe um plano perto da linha da cor.`);
}

/**
 * O laço "a" está dentro do laço "b", quase no mesmo plano? (um furo da seção)
 * Projeta no plano de b: todos os pontos de a perto do plano e o primeiro dentro de b.
 */
function lacoDentroDe(a, b) {
  const nb = vetorDeArea(b);
  const l = Math.hypot(nb[0], nb[1], nb[2]);
  if (!(l > 0)) return false;
  const w = [nb[0] / l, nb[1] / l, nb[2] / l];
  const n = b.length / 3;
  let cx = 0, cy = 0, cz = 0;
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < b.length; i += 3) {
    cx += b[i]; cy += b[i + 1]; cz += b[i + 2];
    for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], b[i + e]); hi[e] = Math.max(hi[e], b[i + e]); }
  }
  cx /= n; cy /= n; cz /= n;
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  for (let i = 0; i < a.length; i += 3) {
    const d = (a[i] - cx) * w[0] + (a[i + 1] - cy) * w[1] + (a[i + 2] - cz) * w[2];
    if (Math.abs(d) > diag * 0.35) return false;
  }
  // dentro (projeção no plano de b)
  const u = Math.abs(w[0]) < 0.9 ? [0, -w[2], w[1]] : [-w[2], 0, w[0]];
  const lu = Math.hypot(u[0], u[1], u[2]);
  u[0] /= lu; u[1] /= lu; u[2] /= lu;
  const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  const px = a[0] * u[0] + a[1] * u[1] + a[2] * u[2], py = a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
  let r = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = b[i * 3] * u[0] + b[i * 3 + 1] * u[1] + b[i * 3 + 2] * u[2], yi = b[i * 3] * v[0] + b[i * 3 + 1] * v[1] + b[i * 3 + 2] * v[2];
    const xj = b[j * 3] * u[0] + b[j * 3 + 1] * u[1] + b[j * 3 + 2] * u[2], yj = b[j * 3] * v[0] + b[j * 3 + 1] * v[1] + b[j * 3 + 2] * v[2];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}

// ---------------------------------------------------------------------------
// 5. malha nova

/** Cor (filamento) que mais aparece numa peça, pela área. */
function corDominante(trab, peca, w) {
  const cor = trab.malha.pinturaCor;
  const areas = new Float64Array(ESTADO_MAXIMO + 1);
  const { L, orig, est, fil } = w;
  for (let i = 0; i < peca.de.length; i++) {
    const t = peca.de[i];
    if (t < 0) continue;
    const a = areaDe(trab, L[t * 3], L[t * 3 + 1], L[t * 3 + 2]);
    const o = orig[t];
    if (o < 0) { areas[est[t] > 0 ? est[t] : fil] += a; continue; }
    const e = cor ? corSimples(cor, o) : 0;
    if (e === -1) {
      const an = analisar(cor.codigos, cor.inicio[o], cor.inicio[o + 1]);
      if (an.valido) for (let s = 0; s <= ESTADO_MAXIMO; s++) if (an.areas[s] > 0) areas[s > 0 ? s : fil] += a * an.areas[s];
    } else areas[e > 0 ? e : fil] += a;
  }
  let melhor = fil;
  for (let e = 1; e <= ESTADO_MAXIMO; e++) if (areas[e] > areas[melhor]) melhor = e;
  return melhor;
}

/** Código da pintura de um triângulo de trabalho numa peça de filamento "para" (a parte era "fil"). */
export function codigoNaPeca(trab, w, t, para) {
  const cor = trab.malha.pinturaCor;
  const fil = w.fil;
  if (t < 0) return []; // membrana: a cor da peça
  const o = w.orig[t];
  if (o < 0) {
    const ef = w.est[t] > 0 ? w.est[t] : fil;
    return ef === para ? [] : folha(ef);
  }
  if (!cor) return fil === para ? [] : folha(fil);
  const i0 = cor.inicio[o], i1 = cor.inicio[o + 1];
  if (para === fil) return cor.codigos.subarray(i0, i1);
  const e = corSimples(cor, o);
  if (e === 0) return folha(fil);
  if (e > 0) return e === para ? [] : folha(e);
  if (e === -2) return cor.codigos.subarray(i0, i1);
  const mapa = new Array(ESTADO_MAXIMO + 1).fill(null);
  mapa[0] = fil;
  mapa[para] = 0;
  const r = trocarCores(cor.codigos, i0, i1, mapa);
  return r || cor.codigos.subarray(i0, i1);
}

/** Rotação que leva o vetor n para (0, 0, -1), como matriz 3×3 (linhas). */
export function rotacaoParaBaixo(n) {
  const l = Math.hypot(n[0], n[1], n[2]);
  if (!(l > 0)) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const a = [n[0] / l, n[1] / l, n[2] / l];
  const b = [0, 0, -1];
  const v = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (c < -0.999999) return [[1, 0, 0], [0, -1, 0], [0, 0, -1]]; // virado para cima: meia volta em x
  const k = 1 / (1 + c);
  return [
    [v[0] * v[0] * k + c, v[0] * v[1] * k - v[2], v[0] * v[2] * k + v[1]],
    [v[1] * v[0] * k + v[2], v[1] * v[1] * k + c, v[1] * v[2] * k - v[0]],
    [v[2] * v[0] * k - v[1], v[2] * v[1] * k + v[0], v[2] * v[2] * k + c],
  ];
}

/**
 * Monta a malha nova (posições, índices, pintura, objetos, partes e placas). Uma peça pode
 * trazer o filamento (para) e o nome dela prontos. lugar(objeto, sx, sy, sz) (opcional):
 * diz onde pôr cada peça deitada ({ centro }); sem ele, em fila ao lado do objeto.
 */
export function montarMalha(trab, resultados, posicao, { lugar = null } = {}) {
  const malha = trab.malha;
  const partes = todasAsPartes(malha);
  const idx = malha.indices;
  const cor = malha.pinturaCor;
  const outros = malha.pinturaOutros;
  const nTriAntes = idx.length / 3;

  // posições de trabalho: originais + criadas; as peças ganham cópias próprias
  const extras = new ArrayCrescente(Float64Array, 3 * 1024); // cópias das peças
  const baseExtras = trab.nV0 + trab.novos.tamanho / 3;
  const pos = (v, e) => (v < baseExtras ? coord(trab, v, e) : extras.dados[(v - baseExtras) * 3 + e]);

  // cada triângulo final: vértices + de onde vem a pintura
  const T = new ArrayCrescente(Uint32Array, idx.length + 3 * 4096);
  const codIni = [0];
  const codigos = new ArrayCrescente(Uint8Array, cor ? cor.codigos.length + 4096 : 16);
  const outIni = [0];
  const outAtr = new ArrayCrescente(Uint8Array, outros ? outros.atributos.length + 16 : 16);
  let temCodigo = !!cor;
  const empurrarCodigo = (c) => {
    for (let i = 0; i < c.length; i++) codigos.push1(c[i]);
    if (c.length) temCodigo = true;
    codIni.push(codigos.tamanho);
  };
  const lev = malha.corSuave ? new LevarCores(malha) : null; // cor suave acompanha os pedaços
  const levar = (o, a, b, c) => {
    if (!lev) return;
    if (o < 0) { lev.semOrigem(); return; }
    lev.de(o, coord(trab, a, 0), coord(trab, a, 1), coord(trab, a, 2), coord(trab, b, 0), coord(trab, b, 1), coord(trab, b, 2), coord(trab, c, 0), coord(trab, c, 1), coord(trab, c, 2));
  };
  const copiarOriginal = (t) => {
    if (lev) lev.copiar(t);
    T.push3(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]);
    empurrarCodigo(cor ? cor.codigos.subarray(cor.inicio[t], cor.inicio[t + 1]) : []);
    if (outros) for (let i = outros.inicio[t]; i < outros.inicio[t + 1]; i++) outAtr.push1(outros.atributos[i]);
    outIni.push(outAtr.tamanho);
  };
  const emitirPeca = (r, peca, para, mapaVert = null) => {
    const { w } = r;
    for (let i = 0; i < peca.de.length; i++) {
      let a = peca.tris[i * 3], b = peca.tris[i * 3 + 1], c = peca.tris[i * 3 + 2];
      levar(peca.de[i] >= 0 ? w.orig[peca.de[i]] : -1, a, b, c);
      if (mapaVert) { a = mapaVert.get(a); b = mapaVert.get(b); c = mapaVert.get(c); }
      T.push3(a, b, c);
      const t = peca.de[i];
      empurrarCodigo(codigoNaPeca(trab, w, t, para));
      const o = t >= 0 ? w.orig[t] : -1;
      if (outros && o >= 0) for (let q = outros.inicio[o]; q < outros.inicio[o + 1]; q++) outAtr.push1(outros.atributos[q]);
      outIni.push(outAtr.tamanho);
    }
  };

  // caixa do objeto (para pôr as peças deitadas ao lado)
  const caixaObjeto = (o) => {
    const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) {
      const v = idx[t];
      for (let e = 0; e < 3; e++) { const x = coord(trab, v, e); if (x < c[e]) c[e] = x; if (x > c[e + 3]) c[e + 3] = x; }
    }
    return c;
  };

  const objetosNovos = [];
  const novasPecas = []; // { objetoOrigem (índice), peca, r, para, nome }
  const inteiras = []; // partes selecionadas inteiras: saem do objeto como estão
  const parteIndice = new Map(partes.map((p, i) => [p.parte, i]));

  // objetos de antes, na mesma ordem
  for (const o of malha.objetos) {
    const novo = { ...o, partes: [], primeiroTriangulo: T.tamanho / 3 };
    for (const p of o.partes) {
      const k = parteIndice.get(p);
      const r = resultados.get(k);
      if (r && r.inteira) { inteiras.push({ objeto: o, parte: p }); continue; }
      const np = { ...p, primeiroTriangulo: T.tamanho / 3 };
      if (r && r.corpo) {
        emitirPeca(r, r.corpo, r.w.fil);
        np.primeiroVertice = 0;
        np.numVertices = 0;
      } else {
        for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) copiarOriginal(t);
      }
      np.numTriangulos = T.tamanho / 3 - np.primeiroTriangulo;
      novo.partes.push(np);
      if (r && r.corpo) {
        r.pecas.forEach((peca, i) => {
          const para = peca.para || (peca.ehSel ? corDominante(trab, peca, r.w) : r.w.fil);
          novasPecas.push({ objeto: o, novoObjeto: novo, parte: np, peca, r, para, i });
        });
      }
    }
    novo.numTriangulos = T.tamanho / 3 - novo.primeiroTriangulo;
    objetosNovos.push(novo);
  }

  // peças novas: um objeto cada, com vértices próprios
  const indiceDe = new Map(malha.objetos.map((o, i) => [o, i]));
  const cursor = new Map(); // objeto -> próximo x livre
  const info = [];
  const contagem = new Map();

  // partes inteiras: viram um objeto cada, no mesmo lugar, com a pintura e os vértices delas
  for (const { objeto, parte } of inteiras) {
    const primeiro = T.tamanho / 3;
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) copiarOriginal(t);
    const nT = T.tamanho / 3 - primeiro;
    const fil = filamentoDaParte(parte, objeto);
    const nomePeca = parte.nome || `${objeto.nome} · parte`;
    let volume = 0;
    for (let t = primeiro; t < primeiro + nT; t++) volume += volumeDe(trab, T.dados.subarray(t * 3, t * 3 + 3));
    objetosNovos.push({
      nome: nomePeca,
      primeiroTriangulo: primeiro,
      numTriangulos: nT,
      matriz: objeto.matriz || null,
      imprimivel: objeto.imprimivel,
      extrusora: fil,
      config: (objeto.config || []).map((x) => [...x]),
      montagem: null,
      origemRecorte: indiceDe.get(objeto),
      partes: [{
        ...parte,
        primeiroTriangulo: primeiro,
        numTriangulos: nT,
        extrusora: fil,
        config: (parte.config || []).map((x) => [...x]),
      }],
    });
    info.push({ nome: nomePeca, filamento: fil, triangulos: nT, volume: Math.abs(volume), deitada: false, inteira: true });
  }
  for (const np of novasPecas) {
    const { objeto, parte, peca, r, para } = np;
    const usados = [];
    const mapaVert = new Map();
    for (let i = 0; i < peca.tris.length; i++) {
      const v = peca.tris[i];
      if (!mapaVert.has(v)) { mapaVert.set(v, baseExtras + extras.tamanho / 3 + usados.length); usados.push(v); }
    }
    let R = null, desloc = [0, 0, 0];
    if (posicao === 'deitada' && peca.normalCorte) {
      R = rotacaoParaBaixo(peca.normalCorte);
      // caixa depois de girar
      const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const v of usados) {
        const x = coord(trab, v, 0), y = coord(trab, v, 1), z = coord(trab, v, 2);
        for (let e = 0; e < 3; e++) {
          const q = R[e][0] * x + R[e][1] * y + R[e][2] * z;
          if (q < c[e]) c[e] = q; if (q > c[e + 3]) c[e + 3] = q;
        }
      }
      if (lugar) {
        const { centro } = lugar(indiceDe.get(objeto), c[3] - c[0], c[4] - c[1], c[5] - c[2]);
        desloc = [centro[0] - (c[0] + c[3]) / 2, centro[1] - (c[1] + c[4]) / 2, centro[2] - c[2]];
      } else {
        const co = caixaObjeto(objeto);
        const x0 = cursor.has(objeto) ? cursor.get(objeto) : co[3] + AFASTAMENTO;
        desloc = [x0 - c[0], (co[1] + co[4]) / 2 - (c[1] + c[4]) / 2, co[2] - c[2]];
        cursor.set(objeto, x0 + (c[3] - c[0]) + AFASTAMENTO);
      }
    }
    for (const v of usados) {
      let x = coord(trab, v, 0), y = coord(trab, v, 1), z = coord(trab, v, 2);
      if (R) {
        const nx = R[0][0] * x + R[0][1] * y + R[0][2] * z;
        const ny = R[1][0] * x + R[1][1] * y + R[1][2] * z;
        const nz = R[2][0] * x + R[2][1] * y + R[2][2] * z;
        x = nx + desloc[0]; y = ny + desloc[1]; z = nz + desloc[2];
      }
      extras.push3(x, y, z);
    }
    const primeiro = T.tamanho / 3;
    emitirPeca(r, peca, para, mapaVert);
    const nT = T.tamanho / 3 - primeiro;
    // posição na placa: a do objeto de origem seguida do giro (a parte guarda as mesmas coordenadas locais)
    let matriz = objeto.matriz || null, imagem = parte.imagem, G = null;
    if (R) {
      G = [R[0][0], R[1][0], R[2][0], R[0][1], R[1][1], R[2][1], R[0][2], R[1][2], R[2][2], desloc[0], desloc[1], desloc[2]];
      if (matriz) matriz = multiplicar(matriz, G);
      else if (imagem) imagem = { ...imagem, giro: imagem.giro ? multiplicar(imagem.giro, G) : G };
    }
    // os pinos soltos (1.11c5) contam à parte: "… · pino 1"
    const chaveConta = peca.pino ? `pino|${indiceDe.get(objeto)}` : objeto;
    const n = (contagem.get(chaveConta) || 0) + 1;
    contagem.set(chaveConta, n);
    const nomePeca = peca.nome || `${objeto.nome} · ${peca.pino ? 'pino' : 'recorte'} ${n}`;
    objetosNovos.push({
      nome: nomePeca,
      primeiroTriangulo: primeiro,
      numTriangulos: nT,
      matriz,
      imprimivel: objeto.imprimivel,
      extrusora: para,
      config: (objeto.config || []).map((x) => [...x]),
      montagem: null,
      origemRecorte: indiceDe.get(objeto),
      partes: [{
        nome: nomePeca,
        subtipo: 'normal_part',
        primeiroTriangulo: primeiro,
        numTriangulos: nT,
        primeiroVertice: 0,
        numVertices: 0,
        matriz: parte.matriz,
        ...(imagem ? { imagem } : {}),
        extrusora: para,
        config: (parte.config || []).map((x) => [...x]),
      }],
    });
    info.push({ nome: nomePeca, filamento: para, triangulos: nT, volume: peca.volume, deitada: !!R, giro: G });
  }

  // posições finais: só os vértices usados, na mesma ordem (as faixas das outras partes continuam juntas)
  const indicesTrab = T.final();
  const nTrab = baseExtras + extras.tamanho / 3;
  const novoId = new Int32Array(nTrab).fill(-1);
  for (let i = 0; i < indicesTrab.length; i++) novoId[indicesTrab[i]] = 0;
  let n = 0;
  for (let v = 0; v < nTrab; v++) if (novoId[v] === 0) novoId[v] = n++;
  const Tipo = malha.posicoes.constructor === Float32Array ? Float32Array : Float64Array;
  const posicoes = new Tipo(n * 3);
  for (let v = 0; v < nTrab; v++) {
    const d = novoId[v];
    if (d < 0) continue;
    posicoes[d * 3] = pos(v, 0); posicoes[d * 3 + 1] = pos(v, 1); posicoes[d * 3 + 2] = pos(v, 2);
  }
  for (let i = 0; i < indicesTrab.length; i++) indicesTrab[i] = novoId[indicesTrab[i]];
  for (const o of objetosNovos) {
    for (const p of o.partes) {
      if (!(p.numVertices > 0)) continue;
      // faixa antiga -> nova (vértices que sobraram, que continuam em sequência)
      let primeiro = -1, conta = 0;
      for (let v = p.primeiroVertice; v < p.primeiroVertice + p.numVertices; v++) {
        if (novoId[v] >= 0) { if (primeiro < 0) primeiro = novoId[v]; conta++; }
      }
      p.primeiroVertice = primeiro < 0 ? 0 : primeiro;
      p.numVertices = conta;
    }
  }

  // placas: a peça vai para a mesma placa do objeto de onde saiu
  const placas = malha.placas.map((pl) => ({ ...pl, objetos: [...pl.objetos] }));
  objetosNovos.forEach((o, i) => {
    if (o.origemRecorte == null) return;
    const pl = placas.find((x) => x.objetos.includes(o.origemRecorte)) || placas[0];
    if (pl) pl.objetos.push(i);
    delete o.origemRecorte;
  });

  if (lev) malha.corSuave = lev.final(indicesTrab, n);
  malha.posicoes = posicoes;
  malha.indices = indicesTrab;
  malha.objetos = objetosNovos;
  malha.placas = placas;
  if (temCodigo) {
    malha.pinturaCor = { codigos: codigos.final(), inicio: Uint32Array.from(codIni), resumo: null };
  } else malha.pinturaCor = null;
  if (outros) malha.pinturaOutros = { atributos: outAtr.final(), inicio: Uint32Array.from(outIni) };
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  malha.triangulosAntesDoRecorte = nTriAntes;
  return info;
}
