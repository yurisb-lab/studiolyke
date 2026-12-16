// Placa de teste de folga (etapa 2.2b). Uma placa pequena com cinco rasgos de biscoito e
// cinco furos de pino, cada coluna com uma folga (0,10 a 0,30 mm), o número da folga em
// relevo (em centésimos: 10, 15, 20…) e um biscoito e um pino soltos, iguais aos do corte.
// Imprime com o filamento do perfil; o rasgo/furo que encaixa melhor diz a folga certa.
//
// Os rasgos e furos saem do próprio corte (cortarComPlanos com os conectores postos à
// mão, cada um com a sua folga): é a mesma geometria que as peças cortadas vão ter.
// A placa é a metade de baixo de uma caixa cortada ao meio, com a face cortada para cima
// (os rasgos abertos em cima, fáceis de ver e de testar).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { criarMalha, ArrayCrescente } from '../../base/malha.js';
import { IDENTIDADE } from '../../base/projeto.js';
import { novaMontagem } from '../../base/extrudar.js';
import { cortarComPlanos } from './cortar.js';

export const FOLGAS_TESTE = Object.freeze([0.1, 0.15, 0.2, 0.25, 0.3]);
export const BISCOITO_TESTE = Object.freeze({ C: 16, t: 3 });
export const PINO_TESTE = Object.freeze({ D: 5, L: 10 });

const ESPESSURA = 8; // mm da placa (o rasgo do biscoito de 16 mm tem ~4,6 mm de fundo)
const PASSO = 14; // mm entre as colunas
const MARGEM = 7; // mm da borda até o centro da primeira coluna
const LARGURA_Y = 46; // mm
const Y_BISCOITO = 15, Y_NUMEROS = 25.6, Y_PINO = 36.5; // centros, mm
const ALTURA_NUMERO = 4.6, LARGURA_DIGITO = 2.8, TRACO = 0.8, ESPACO_DIGITOS = 0.8, RELEVO = 0.6;

/** Texto da folga em centésimos de mm ("10", "15", "20"…). */
export const centesimos = (f) => String(Math.round(f * 100));

/**
 * A placa como malha (objetos: a placa com os números, o biscoito e o pino soltos).
 * nome = nome do perfil (vai no nome do objeto). Devolve { malha, colunas }.
 * colunas = [{ folga, x, biscoito: { cabe }, pino: { cabe } }].
 */
export function criarPlacaDeFolga({ nome = '', folgas = FOLGAS_TESTE } = {}) {
  const lista = [...folgas];
  if (!lista.length || lista.length > 8) throw new Error('A placa leva de 1 a 8 folgas.');
  if (lista.some((f) => !(f >= 0.05 && f <= 0.5) || Math.abs(f * 100 - Math.round(f * 100)) > 1e-6)) throw new Error('As folgas da placa vão de 0,05 a 0,50 mm, em centésimos.');
  const largura = 2 * MARGEM + (lista.length - 1) * PASSO;
  const caixa = caixaFechada(largura, LARGURA_Y, 2 * ESPESSURA);
  const base = criarMalha({ posicoes: caixa.posicoes, indices: caixa.indices, objetos: [{ nome: 'Placa', primeiroTriangulo: 0, numTriangulos: caixa.indices.length / 3, extrusora: 1 }] });
  // plano z = ESPESSURA, normal +z: na base do plano, x_plano = −y e y_plano = x (ang 0 = ao longo de −y)
  const conectores = [];
  lista.forEach((folga, k) => {
    const x = MARGEM + k * PASSO;
    conectores.push({ plano: 0, tipo: 'biscoito', x: -Y_BISCOITO, y: x, ang: 0, C: BISCOITO_TESTE.C, t: BISCOITO_TESTE.t, folga });
    conectores.push({ plano: 0, tipo: 'pino', x: -Y_PINO, y: x, D: PINO_TESTE.D, L: PINO_TESTE.L, folga });
  });
  const r = cortarComPlanos(base, {
    planos: [{ origem: [0, 0, ESPESSURA], normal: [0, 0, 1] }],
    posicao: 'no-lugar',
    biscoito: { folga: lista[0] },
    conectores,
  });
  const colunas = lista.map((folga, k) => ({
    folga, x: MARGEM + k * PASSO,
    biscoito: { cabe: r.painel.conectores[2 * k].cabe },
    pino: { cabe: r.painel.conectores[2 * k + 1].cabe },
  }));
  if (colunas.some((c) => !c.biscoito.cabe || !c.pino.cabe)) throw new Error('A placa de teste não fechou: algum rasgo ficou de fora.');

  // a montagem final: a placa (metade de baixo) + os números + um biscoito + um pino
  const m = base;
  const pos = new ArrayCrescente(Float64Array, 1 << 16);
  const tri = new ArrayCrescente(Uint32Array, 1 << 16);
  const copiar = (o, dx = 0, dy = 0) => {
    const mapa = new Map();
    const t0 = tri.tamanho / 3;
    for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) {
      const v = m.indices[t];
      let u = mapa.get(v);
      if (u === undefined) {
        u = pos.tamanho / 3;
        mapa.set(v, u);
        pos.push3(m.posicoes[v * 3] + dx, m.posicoes[v * 3 + 1] + dy, m.posicoes[v * 3 + 2]);
      }
      tri.push1(u);
    }
    return { t0, n: tri.tamanho / 3 - t0 };
  };
  const placa = m.objetos[0];
  const biscoito = m.objetos.find((o) => /^Biscoito/.test(o.nome));
  const pino = m.objetos.find((o) => /^Pino/.test(o.nome));
  const pPlaca = copiar(placa);
  // números em relevo em cima da placa, um por coluna
  const numeros = novaMontagem();
  for (const c of colunas) desenharNumero(numeros, centesimos(c.folga), c.x, Y_NUMEROS, ESPESSURA, ESPESSURA + RELEVO);
  const pNum = colar(pos, tri, numeros);
  // soltos ao lado da placa (já deitados, como saem do corte)
  const lado = (o, y) => {
    const cx = caixaDe(m, o);
    return copiar(o, largura + 6 - cx.min[0], y - cx.min[1]);
  };
  const pBis = lado(biscoito, 4);
  const pPin = lado(pino, 4 + caixaDe(m, biscoito).tamanho[1] + 6);

  const posicoes = Float32Array.from(pos.final());
  const indices = tri.final();
  const parte = (nomeParte, p) => ({ nome: nomeParte, subtipo: 'normal_part', primeiroTriangulo: p.t0, numTriangulos: p.n, matriz: IDENTIDADE, extrusora: 1, config: [] });
  const objeto = (nomeObj, partes) => ({
    nome: nomeObj, primeiroTriangulo: partes[0].primeiroTriangulo, numTriangulos: partes.reduce((s, p) => s + p.numTriangulos, 0),
    extrusora: 1, matriz: null, imprimivel: true, config: [], partes,
  });
  const titulo = `Placa de teste de folga${nome ? ` · ${nome}` : ''}`;
  const malha = criarMalha({
    posicoes, indices,
    objetos: [
      objeto(titulo, [parte('Placa', pPlaca), parte('Números', pNum)]),
      objeto(biscoito.nome, [parte(biscoito.nome, pBis)]),
      objeto(pino.nome, [parte(pino.nome, pPin)]),
    ],
  });
  malha.nome = titulo;
  return { malha, colunas, medidas: { largura, profundidade: LARGURA_Y, espessura: ESPESSURA } };
}

// ---------------------------------------------------------------------------

function caixaFechada(sx, sy, sz) {
  const pos = [0, 0, 0, sx, 0, 0, sx, sy, 0, 0, sy, 0, 0, 0, sz, sx, 0, sz, sx, sy, sz, 0, sy, sz];
  const q = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]];
  const idx = [];
  for (const [a, b, c, d] of q) idx.push(a, b, c, a, c, d);
  return { posicoes: new Float64Array(pos), indices: new Uint32Array(idx) };
}

function caixaDe(m, o) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) {
    const v = m.indices[t] * 3;
    for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], m.posicoes[v + e]); hi[e] = Math.max(hi[e], m.posicoes[v + e]); }
  }
  return { min: lo, max: hi, tamanho: [0, 1, 2].map((e) => hi[e] - lo[e]) };
}

function colar(pos, tri, montagem) {
  const base = pos.tamanho / 3, t0 = tri.tamanho / 3;
  const P = montagem.pos.final(), T = montagem.tri.final();
  for (let i = 0; i < P.length; i += 3) pos.push3(P[i], P[i + 1], P[i + 2]);
  for (let i = 0; i < T.length; i++) tri.push1(T[i] + base);
  return { t0, n: tri.tamanho / 3 - t0 };
}

// --- números de sete traços (sem fonte: só retângulos que se encostam) -------------

// traços acesos de cada algarismo: a (cima), b (direita alto), c (direita baixo),
// d (baixo), e (esquerda baixo), f (esquerda alto), g (meio)
const TRACOS = {
  0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg',
};

/**
 * Um algarismo numa grade de 3 colunas (traço, vão, traço) por 5 linhas (traço, vão,
 * traço, vão, traço): quais células acendem. Os cantos acendem se a linha ou o traço de
 * pé que chega neles está aceso. Devolve cheia(linha, coluna).
 */
function celulasDoAlgarismo(d) {
  const on = new Set(TRACOS[d] || '');
  // vãos: linha 1 (baixo: e, c) e 3 (alto: f, b)
  const vert = { 1: [on.has('e'), on.has('c')], 3: [on.has('f'), on.has('b')] };
  const linhas = [];
  for (let r = 0; r < 5; r++) {
    if (r % 2 === 1) { linhas.push([vert[r][0], false, vert[r][1]]); continue; }
    const h = on.has(r === 0 ? 'd' : r === 2 ? 'g' : 'a');
    const acima = r < 4 ? vert[r + 1] : [false, false];
    const abaixo = r > 0 ? vert[r - 1] : [false, false];
    linhas.push([h || acima[0] || abaixo[0], h, h || acima[1] || abaixo[1]]);
  }
  return (r, c) => r >= 0 && r < 5 && c >= 0 && c < 3 && linhas[r][c];
}

/**
 * Extruda as células cheias de uma grade (xs: 4 bordas, ys: 6 bordas) de z0 a z1 como
 * UMA casca fechada: os cantos da grade são vértices comuns, então as células vizinhas
 * dividem as arestas e só as bordas de fora ganham parede.
 */
function extrudarGrade(montagem, xs, ys, cheia, z0, z1) {
  const { pos, tri } = montagem;
  const vert = new Map();
  const v = (i, j, k) => {
    const chave = `${i},${j},${k}`;
    let u = vert.get(chave);
    if (u === undefined) {
      u = pos.tamanho / 3;
      vert.set(chave, u);
      pos.push3(xs[i], ys[j], k ? z1 : z0);
    }
    return u;
  };
  const quad = (a, b, c, d) => { tri.push3(a, b, c); tri.push3(a, c, d); };
  for (let r = 0; r < ys.length - 1; r++) {
    for (let c = 0; c < xs.length - 1; c++) {
      if (!cheia(r, c)) continue;
      // em volta da célula, no sentido anti-horário visto de cima
      const cantos = [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]];
      quad(...cantos.map(([i, j]) => v(i, j, 1)));
      quad(...[...cantos].reverse().map(([i, j]) => v(i, j, 0)));
      const vizinhos = [[r - 1, c], [r, c + 1], [r + 1, c], [r, c - 1]];
      for (let k = 0; k < 4; k++) {
        if (cheia(...vizinhos[k])) continue;
        const [ai, aj] = cantos[k], [bi, bj] = cantos[(k + 1) % 4];
        quad(v(ai, aj, 0), v(bi, bj, 0), v(bi, bj, 1), v(ai, aj, 1));
      }
    }
  }
}

/** Extruda o número (só algarismos) centrado em cx, com a base em cy. */
function desenharNumero(montagem, texto, cx, cy, z0, z1) {
  if (!/^\d+$/.test(texto)) throw new Error(`A placa só escreve folgas inteiras em centésimos (${texto}).`);
  const total = texto.length * LARGURA_DIGITO + ESPACO_DIGITOS * (texto.length - 1);
  let x = cx - total / 2;
  const L = LARGURA_DIGITO, H = ALTURA_NUMERO, s = TRACO, meio = (H - s) / 2;
  for (const ch of texto) {
    const xs = [x, x + s, x + L - s, x + L];
    const ys = [cy, cy + s, cy + meio, cy + meio + s, cy + H - s, cy + H];
    extrudarGrade(montagem, xs, ys, celulasDoAlgarismo(Number(ch)), z0, z1);
    x += L + ESPACO_DIGITOS;
  }
}
