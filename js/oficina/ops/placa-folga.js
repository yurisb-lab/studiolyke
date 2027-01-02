// Placa de teste de folga (etapa 2.2b). Uma placa pequena com cinco colunas, cada uma com
// uma folga (0,10 a 0,30 mm) e o número dela em relevo (em centésimos: 10, 15, 20…). De
// baixo para cima: rasgo do biscoito, número, furo do pino e, desde a 7.1c, furo do pino em
// D, furo do pino de filamento (1,75 mm) e o encaixe da bola do pescoço. Do lado, soltos: um
// biscoito, um pino, um pino em D e a bola (o de filamento é um pedaço do rolo).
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
import { filamentoDaDobradica } from './dobradica.js';
import { BOLA_PESCOCO } from '../padroes.js';
import { celulasDoAlgarismo, gradeDoAlgarismo } from '../nucleo/algarismos.js';

export const FOLGAS_TESTE = Object.freeze([0.1, 0.15, 0.2, 0.25, 0.3]);
export const BISCOITO_TESTE = Object.freeze({ C: 16, t: 3 });
export const PINO_TESTE = Object.freeze({ D: 5, L: 10 });
export const PINO_D_TESTE = Object.freeze({ D: 4, L: 10 }); // o tamanho comum nos bonecos
export const FIO_TESTE = Object.freeze({ L: 10 });

const ESPESSURA = 8; // mm da placa (o rasgo do biscoito de 16 mm tem ~4,6 mm de fundo)
const PASSO = 14; // mm entre as colunas
const MARGEM = 7; // mm da borda até o centro da primeira coluna
const LARGURA_Y = 69; // mm
const Y_BISCOITO = 15, Y_NUMEROS = 25.6, Y_PINO = 36.5, Y_PINO_D = 45, Y_FIO = 52, Y_BOLA = 61; // centros, mm
const ALTURA_NUMERO = 4.6, LARGURA_DIGITO = 2.8, TRACO = 0.8, ESPACO_DIGITOS = 0.8, RELEVO = 0.6;

/** Texto da folga em centésimos de mm ("10", "15", "20"…). */
export const centesimos = (f) => String(Math.round(f * 100));

/**
 * A placa como malha (objetos: a placa com os números, o biscoito, os pinos e a bola soltos).
 * nome = nome do perfil (vai no nome do objeto). Devolve { malha, colunas }.
 * colunas = [{ folga, x, biscoito: { cabe }, pino, pinoD, fio, bola }].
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
    conectores.push({ plano: 0, tipo: 'pino', chato: true, ang: 0, x: -Y_PINO_D, y: x, D: PINO_D_TESTE.D, L: PINO_D_TESTE.L, folga });
    conectores.push({ plano: 0, tipo: 'fio', x: -Y_FIO, y: x, L: FIO_TESTE.L, folga });
    conectores.push({ plano: 0, tipo: 'bola', x: -Y_BOLA, y: x, D: BOLA_PESCOCO.D, folga });
  });
  const r = cortarComPlanos(base, {
    planos: [{ origem: [0, 0, ESPESSURA], normal: [0, 0, 1] }],
    posicao: 'no-lugar',
    biscoito: { folga: lista[0] },
    conectores,
  });
  const colunas = lista.map((folga, k) => ({
    folga, x: MARGEM + k * PASSO,
    ...Object.fromEntries(['biscoito', 'pino', 'pinoD', 'fio', 'bola'].map((q, i) => [q, { cabe: r.painel.conectores[5 * k + i].cabe }])),
  }));
  if (r.painel.conectores.some((c) => !c.cabe)) throw new Error('A placa de teste não fechou: algum rasgo ficou de fora.');

  // a montagem final: a placa (metade de baixo) + os números + um de cada solto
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
  const soltos = [/^Biscoito/, /^Pino Ø/, /^Pino em D/, /^Bola/].map((q) => m.objetos.find((o) => q.test(o.nome)));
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
  let y = 4;
  const pSoltos = soltos.map((o) => { const p = lado(o, y); y += caixaDe(m, o).tamanho[1] + 6; return p; });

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
      ...soltos.map((o, i) => objeto(o.nome, [parte(o.nome, pSoltos[i])])),
    ],
  });
  malha.nome = titulo;
  return { malha, colunas, medidas: { largura, profundidade: LARGURA_Y, espessura: ESPESSURA } };
}

/** As folgas das dobradiças de teste (7.5) e a barrinha delas: largura, fundo e altura de cada metade. */
export const FOLGAS_DOBRADICA = Object.freeze([0.1, 0.2, 0.3]);
const BARRA = Object.freeze({ x: 13, y: 11, z: 20 });

/**
 * Dobradiças de teste (7.5): uma por folga, com o número nas duas metades. Todas em pé, com a
 * junta para cima, sem suporte. É o mesmo corte do boneco. Precisa do earcut e do manifold.
 * Devolve { malha, filamento (mm do eixo), folgas }.
 */
export function criarDobradicasDeTeste({ nome = '', folgas = FOLGAS_DOBRADICA } = {}) {
  const pos = [], idx = [], objetos = [], lista = [...folgas], passo = BARRA.x + 7;
  lista.forEach((f, k) => {
    const c = caixaFechada(BARRA.x, BARRA.y, 2 * BARRA.z), b = pos.length / 3;
    objetos.push({ nome: `B${k}`, primeiroTriangulo: idx.length / 3, numTriangulos: c.indices.length / 3, extrusora: 1 });
    for (let i = 0; i < c.posicoes.length; i += 3) pos.push(c.posicoes[i] + k * passo, c.posicoes[i + 1], c.posicoes[i + 2]);
    for (const v of c.indices) idx.push(v + b);
  });
  const m = criarMalha({ posicoes: Float32Array.from(pos), indices: Uint32Array.from(idx), objetos });
  // na base do plano z: x = −y da mesa e y = x da mesa; o eixo (ang 90°) segue o x da mesa
  const conectores = lista.map((folga, k) => ({ plano: 0, tipo: 'dobradica', x: -BARRA.y / 2, y: k * passo + BARRA.x / 2, ang: Math.PI / 2, r: 6, w: 4.6, a: [-1, 1], entra: 1, folga }));
  const r = cortarComPlanos(m, { planos: [{ origem: [0, 0, BARRA.z], normal: [0, 0, 1] }], posicao: 'no-lugar', biscoito: { folga: lista[0] }, conectores });
  if (r.dobradicas !== lista.length || r.avisos.some((a) => /Não deu/.test(a))) throw new Error('As dobradiças de teste não fecharam.');
  const P = [], T = [], objs = [];
  const por = (o, levar, folga, k, qual) => {
    const t0 = T.length / 3, mapa = new Map();
    for (let i = o.primeiroTriangulo * 3; i < (o.primeiroTriangulo + o.numTriangulos) * 3; i++) {
      const v = m.indices[i];
      if (!mapa.has(v)) { mapa.set(v, P.length / 3); P.push(...levar(m.posicoes[v * 3], m.posicoes[v * 3 + 1], m.posicoes[v * 3 + 2])); }
      T.push(mapa.get(v));
    }
    const t1 = T.length / 3, n = novaMontagem(), frente = qual ? BARRA.y + 9 : 0;
    // o número em pé, na frente da metade
    desenharNumero(n, centesimos(folga), k * passo + BARRA.x / 2, 5, -0.2, RELEVO);
    const N = n.pos.final(), base = P.length / 3;
    for (let i = 0; i < N.length; i += 3) P.push(N[i], frente - N[i + 2], N[i + 1]);
    for (const v of n.tri.final()) T.push(v + base);
    const parte = (nomeParte, a, b) => ({ nome: nomeParte, subtipo: 'normal_part', primeiroTriangulo: a, numTriangulos: b - a, matriz: IDENTIDADE, extrusora: 1, config: [] }), fim = T.length / 3;
    objs.push({ nome: `Dobradiça ${centesimos(folga)} · ${qual ? 'de fora' : 'de dentro'}`, primeiroTriangulo: t0, numTriangulos: fim - t0, extrusora: 1, matriz: null, imprimivel: true, config: [], partes: [parte('Metade', t0, t1), parte('Número', t1, fim)] });
  };
  lista.forEach((folga, k) => {
    const metades = m.objetos.filter((o) => o.nome.startsWith(`B${k}`)).sort((a, b) => caixaDe(m, a).min[2] - caixaDe(m, b).min[2]);
    por(metades[0], (x, y, z) => [x, y, z], folga, k, 0);
    // a de fora vira de ponta-cabeça: a lingueta também fica para cima
    por(metades[1], (x, y, z) => [x, BARRA.y - y + BARRA.y + 9, 2 * BARRA.z - z], folga, k, 1);
  });
  const titulo = `Dobradiças de teste${nome ? ` · ${nome}` : ''}`, malha = criarMalha({ posicoes: Float32Array.from(P), indices: Uint32Array.from(T), objetos: objs });
  malha.nome = titulo;
  return { malha, filamento: filamentoDaDobradica(r.painel.conectores[0]), folgas: lista };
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

// --- números de sete traços (sem fonte: só retângulos que se encostam; ver nucleo/algarismos.js)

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
export function desenharNumero(montagem, texto, cx, cy, z0, z1) {
  if (!/^\d+$/.test(texto)) throw new Error(`A placa só escreve folgas inteiras em centésimos (${texto}).`);
  const total = texto.length * LARGURA_DIGITO + ESPACO_DIGITOS * (texto.length - 1);
  let x = cx - total / 2;
  const L = LARGURA_DIGITO, H = ALTURA_NUMERO, s = TRACO;
  for (const ch of texto) {
    const { xs, ys } = gradeDoAlgarismo(x, cy, L, H, s);
    extrudarGrade(montagem, xs, ys, celulasDoAlgarismo(Number(ch)), z0, z1);
    x += L + ESPACO_DIGITOS;
  }
}
