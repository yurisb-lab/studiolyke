// Conectores do corte: pino (etapa 1.7), biscoito em arco (etapa 2.1) e ímã (etapa 2.5a).
//
// Os dois entram do mesmo jeito: um furo igual nas duas faces cortadas (com folga,
// chanfro na entrada e reservatório de cola no fundo) e uma peça solta, impressa
// deitada, que entra metade em cada lado. Só vão onde cabem com parede de 1,2 mm.
//
// Biscoito em arco: uma lente chata (duas meias-luas, como o biscoito da marcenaria),
// atravessando o corte. O rasgo de cada lado é a meia-lente com folga: a boca é um
// retângulo (comprimento × espessura) e o fundo é um arco. Vai na direção comprida da
// face; nas faces compridas vão dois. Se não couber, tenta menor; se nem assim, pino.
//
// Ímã: o furo do pino no tamanho do ímã de disco (diâmetro + folga, altura + 0,2 mm de
// cola), igual nas duas faces; não sai peça solta. Se o tamanho pedido não couber,
// tenta os outros tamanhos (mais baixos); não troca por pino (o ímã é para soltar).
//
// Pinos de boneco (etapa 7.1c): o pino em D (chato: true) tem um lado chato no furo e no
// pino, então a parte não gira; "ang" é a direção para onde o lado chato olha. O pino de
// filamento ('fio') é um furo para um pedaço do próprio filamento de 1,75 mm: não sai peça.
//
// Tudo aqui é feito com triângulos diretos (sem operações booleanas): o furo é uma
// pilha de "anéis" (polígonos em profundidades crescentes) ligados entre si.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { ArrayCrescente } from '../../base/malha.js';
import { coord, criarVertice } from './recortar.js';
import { acertarNaFace, cabeNaCarne } from './dobradica.js';
import {
  FOLGA, PAREDE, COLA, CHANFRO, PINO_PADRAO, DIAMETRO_MINIMO,
  BISCOITO_PADRAO, COMPRIMENTOS_BISCOITO, BISCOITO_NORMAL, ESPESSURA_BISCOITO,
  IMA_PADRAO, TAMANHOS_IMA, COLA_IMA, FIO, COMPRIMENTOS_FIO, BOLA_PESCOCO, BOLAS_DA_JUNTA, hasteDaBola,
} from '../padroes.js';
import {
  medidasDoBiscoito, nomeDoConector, dentro, naRegiao, distanciaABorda,
  problemaNoPlano, encostam, redondo, normalizarConector, saiSolto, ladoChato, medidasDaBola,
} from '../nucleo/encaixes.js';

export { medidasDoBiscoito, nomeDoConector, dentro, naRegiao, distanciaABorda };

const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Lista de triângulos de um lado (vértices, triângulo de origem, cor). */
export function novoLado(n) {
  const T = new ArrayCrescente(Uint32Array, n * 3 + 64);
  const O = new ArrayCrescente(Int32Array, n + 64);
  const E = new ArrayCrescente(Uint8Array, n + 64);
  return {
    T, O, E,
    push(a, b, c, o, e) { T.push3(a, b, c); O.push1(o); E.push1(e); },
    get n() { return O.tamanho; },
  };
}

// ---------------------------------------------------------------------------
// regiões da seção (no plano do corte, coordenadas u, v)

/**
 * Grade de pontos dentro da região R (lado de baixo) que também estão numa região do
 * lado de cima, com a distância até a borda mais perto (das duas). Devolve null se a
 * região é pequena demais para "minimo" de folga.
 */
export function grade(R, regMais, minimo) {
  const xy = R.fora.xy;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < xy.length; i += 2) { x0 = Math.min(x0, xy[i]); x1 = Math.max(x1, xy[i]); y0 = Math.min(y0, xy[i + 1]); y1 = Math.max(y1, xy[i + 1]); }
  const w = x1 - x0, h = y1 - y0;
  if (Math.min(w, h) < 2 * minimo) return null;
  let passo = Math.max(0.25, Math.min(2, Math.min(w, h) / 40));
  passo = Math.max(passo, Math.sqrt((w * h) / 6000));
  const nx = Math.max(1, Math.ceil(w / passo)), ny = Math.max(1, Math.ceil(h / passo));
  const d = new Float64Array(nx * ny).fill(-1);
  const outros = new Array(nx * ny).fill(null);
  const pts = [];
  for (let iy = 0; iy < ny; iy++) {
    const y = y0 + passo / 2 + iy * passo;
    for (let ix = 0; ix < nx; ix++) {
      const x = x0 + passo / 2 + ix * passo;
      if (!naRegiao(R, x, y)) continue;
      const outro = regMais.find((q) => naRegiao(q, x, y));
      if (!outro) continue;
      const dd = Math.min(distanciaABorda(R, x, y), distanciaABorda(outro, x, y));
      d[iy * nx + ix] = dd;
      outros[iy * nx + ix] = outro;
      if (dd >= minimo) pts.push({ x, y, d: dd, outro });
    }
  }
  return { R, x0, y0, passo, nx, ny, d, outros, pts };
}

// ---------------------------------------------------------------------------
// escolher os conectores de uma parte

/**
 * Escolhe os conectores de cada região da seção (biscoito, ou pino se o biscoito não
 * couber; ou só pino). opcoes = { biscoito, pino } (receita). Devolve a lista, cada um
 * com a posição no plano (x, y) e as medidas.
 */
export function escolherConectores(trab, geo, L, regMenos, regMais, opcoes, nome, avisos) {
  const r = [];
  const { biscoito, pino, ima } = opcoes;
  for (const R of regMenos) {
    if (ima) {
      r.push(...escolherImas(trab, geo, L, [R], regMais, ima, nome, avisos));
    } else if (biscoito) {
      const b = escolherBiscoitos(trab, geo, L, R, regMais, biscoito, nome, avisos);
      if (b.length) { r.push(...b); continue; }
      const folga = Number.isFinite(biscoito.folga) ? biscoito.folga : FOLGA;
      // (o pino do lugar do biscoito é automático: não avisa se ficar menor)
      const p = escolherPinos(trab, geo, L, [R], regMais, pino || { ...PINO_PADRAO, folga }, nome, []);
      if (p.length) {
        const aviso = `Em "${nome}" o biscoito não coube: usei pino.`;
        if (!avisos.includes(aviso)) avisos.push(aviso);
        r.push(...p);
      }
    } else if (pino) {
      r.push(...escolherPinos(trab, geo, L, [R], regMais, pino, nome, avisos));
    }
  }
  return r;
}

/**
 * Conectores postos à mão (painel de conectores, etapa 2.1b): cada um vai onde está,
 * se couber nesta parte (centro numa região dos dois lados, parede, fundura e sem
 * encostar nos outros). lista = [{ c (normalizado), feito, motivo }] do plano; os que
 * não são desta parte ficam para as outras. Devolve os que entram nesta parte.
 */
export function conectoresManuais(trab, geo, L, regMenos, regMais, lista) {
  const r = [];
  for (const item of lista) {
    if (item.feito) continue;
    const c = item.c;
    const R = regMenos.find((q) => naRegiao(q, c.x, c.y));
    if (!R) continue; // de outra parte (ou fora: fica "fora" no fim)
    const outro = regMais.find((q) => naRegiao(q, c.x, c.y));
    const prob = c.tipo === 'dobradica' ? (!outro ? 'fora' : acertarNaFace(c, R, outro) ? null : 'dobradica') : problemaNoPlano([R, outro], c);
    if (prob) { item.motivo = prob; continue; }
    const fundo = c.tipo === 'dobradica' ? cabeNaCarne(trab, geo, L, c) : redondo(c)
      ? cabeNaFundura(trab, geo, L, c.x, c.y, c.rh, c.h)
      : fundoDoBiscoitoCabe(trab, geo, L, c.x, c.y, c.ang, medidasDoBiscoito(c.C, c.t, c.folga));
    if (!fundo) { item.motivo = 'raso'; continue; }
    if (r.some((o) => encostam(o, c))) { item.motivo = 'encosta'; continue; }
    item.feito = true;
    item.motivo = null;
    r.push(c);
  }
  return r;
}

// ---------------------------------------------------------------------------
// pinos

/** Tamanhos a tentar: o pedido e, se não couber, menores (até Ø3 mm). O de filamento só encurta. */
function tamanhosDoPino(pino) {
  if (pino.fio) return COMPRIMENTOS_FIO.map((L) => ({ D: FIO, L }));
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
    const g = grade(R, regMais, (pino.fio ? FIO : DIAMETRO_MINIMO) / 2 + folga + PAREDE);
    if (!g || !g.pts.length) continue;
    const pts = g.pts;
    let aceito = null;
    for (const { D, L: comp } of tamanhos) {
      const rh = D / 2 + folga;
      const prof = comp / 2 + COLA;
      const bons = pts.filter((q) => q.d >= rh + PAREDE);
      if (!bons.length) continue;
      if (pino.insistir) { // (7.1b) outros lugares e direções, se o melhor não servir
        const serve = (l) => l.every((q) => cabeNaFundura(trab, geo, L, q.x, q.y, rh, prof));
        const escolha = lugaresDosPinos(bons, pino.quantos, D, rh).find(serve);
        if (!escolha) continue;
        aceito = escolha.map((q) => ({ x: q.x, y: q.y, D, L: comp, rh, h: prof }));
        break;
      }
      const escolha = posicoesDosPinos(bons, pino.quantos, D, rh);
      if (escolha.every((q) => cabeNaFundura(trab, geo, L, q.x, q.y, rh, prof))) { aceito = escolha.map((q) => ({ x: q.x, y: q.y, D, L: comp, rh, h: prof })); break; }
      // dois não cabem: tenta um só
      if (escolha.length > 1) {
        const um = posicoesDosPinos(bons, 1, D, rh);
        if (cabeNaFundura(trab, geo, L, um[0].x, um[0].y, rh, prof)) { aceito = um.map((q) => ({ x: q.x, y: q.y, D, L: comp, rh, h: prof })); break; }
      }
    }
    if (!aceito) continue;
    if (pino.fio) { r.push(...aceito.map((q) => ({ tipo: 'fio', ang: 0, folga, ...q }))); continue; }
    const pedido = Math.max(DIAMETRO_MINIMO, Number(pino.diametro) || PINO_PADRAO.diametro);
    if (aceito[0].D < pedido - 1e-9 || aceito[0].L < (Number(pino.comprimento) || PINO_PADRAO.comprimento) - 1e-9) {
      avisos.push(`Em "${nome}" o pino pedido não cabia: ficou Ø${fmt(aceito[0].D)} × ${fmt(aceito[0].L)} mm.`);
    }
    const giro = Number.isFinite(pino.chato) ? { chato: true, ang: pino.chato } : { ang: 0 };
    r.push(...aceito.map((q) => ({ tipo: 'pino', ...giro, folga, ...q })));
  }
  return r;
}

// ---------------------------------------------------------------------------
// ímãs (etapa 2.5a)

/** Tamanhos a tentar: o pedido e, se não couber, os da lista com diâmetro e altura iguais ou menores. */
function tamanhosDoIma(ima) {
  const c = normalizarConector({ tipo: 'ima', D: ima.diametro, H: ima.altura });
  const r = [{ D: c.D, H: c.H }];
  for (const t of TAMANHOS_IMA) {
    if (t.D <= c.D + 1e-9 && t.H <= c.H + 1e-9 && !r.some((x) => Math.abs(x.D - t.D) < 1e-9 && Math.abs(x.H - t.H) < 1e-9)) r.push({ D: t.D, H: t.H });
  }
  return r;
}

/** Escolhe onde vão os ímãs (um ou dois por região, como os pinos), com parede e fundura. */
function escolherImas(trab, geo, L, regMenos, regMais, ima, nome, avisos) {
  const folga = Number.isFinite(ima.folga) ? ima.folga : FOLGA;
  const tamanhos = tamanhosDoIma({ ...IMA_PADRAO, ...ima });
  const r = [];
  for (const R of regMenos) {
    const menor = Math.min(...tamanhos.map((t) => t.D));
    const g = grade(R, regMais, menor / 2 + folga + PAREDE);
    if (!g || !g.pts.length) continue;
    let aceito = null;
    for (const { D, H } of tamanhos) {
      const rh = D / 2 + folga, prof = H + COLA_IMA;
      const bons = g.pts.filter((q) => q.d >= rh + PAREDE);
      if (!bons.length) continue;
      const escolha = posicoesDosPinos(bons, ima.quantos, D, rh);
      const tenta = escolha.length > 1 ? [escolha, posicoesDosPinos(bons, 1, D, rh)] : [escolha];
      for (const lista of tenta) {
        if (lista.every((q) => cabeNaFundura(trab, geo, L, q.x, q.y, rh, prof))) { aceito = lista.map((q) => ({ x: q.x, y: q.y, D, H, rh, h: prof })); break; }
      }
      if (aceito) break;
    }
    if (!aceito) continue;
    const pedido = tamanhos[0];
    if (aceito[0].D < pedido.D - 1e-9 || aceito[0].H < pedido.H - 1e-9) {
      const aviso = `Em "${nome}" o ímã de ${fmt(pedido.D)} × ${fmt(pedido.H)} mm não cabia: o furo ficou para ímã de ${fmt(aceito[0].D)} × ${fmt(aceito[0].H)} mm.`;
      if (!avisos.includes(aviso)) avisos.push(aviso);
    }
    r.push(...aceito.map((q) => ({ tipo: 'ima', ang: 0, folga, ...q })));
  }
  return r;
}

/** Lugares para tentar, do melhor para o pior: um pino, ou pares em quatro direções (só pares). */
function lugaresDosPinos(bons, quantos, D, rh) {
  if (quantos === 2) return [0, 1, 2, 3].map((k) => posicoesDosPinos(bons, 2, D, rh, (k * Math.PI) / 4)).filter((l) => l.length === 2);
  const { mx, my } = eixoMaior(bons), nota = (q) => q.d - 0.01 * Math.hypot(q.x - mx, q.y - my), r = [];
  for (const q of [...bons].sort((a, b) => nota(b) - nota(a))) {
    if (r.length >= 24) break;
    if (!r.some(([p]) => Math.hypot(p.x - q.x, p.y - q.y) < 1)) r.push([q]);
  }
  return r;
}

/**
 * 1 pino no ponto mais folgado (perto do meio, se houver empate); 2 pinos: um em cada
 * metade da região (pelo eixo maior), perto do meio de cada metade, com parede folgada.
 */
function posicoesDosPinos(bons, quantos, D, rh, giro = 0) {
  const eixo = eixoMaior(bons), { mx, my } = eixo;
  const ex = eixo.ex * Math.cos(giro) - eixo.ey * Math.sin(giro), ey = eixo.ex * Math.sin(giro) + eixo.ey * Math.cos(giro);
  const melhor = (lista, nota) => lista.reduce((a, b) => (nota(b) > nota(a) ? b : a));
  const um = () => [melhor(bons, (q) => q.d - 0.01 * Math.hypot(q.x - mx, q.y - my))];
  if (quantos === 1 || quantos === '1') return um();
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

/** Centro e direção principal (eixo maior) de uma nuvem de pontos {x, y}. */
function eixoMaior(pts) {
  let mx = 0, my = 0;
  for (const q of pts) { mx += q.x; my += q.y; }
  mx /= pts.length; my /= pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const q of pts) { sxx += (q.x - mx) ** 2; syy += (q.y - my) ** 2; sxy += (q.x - mx) * (q.y - my); }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { mx, my, ang, ex: Math.cos(ang), ey: Math.sin(ang) };
}

const CELULA_PERTO = 4; // mm: grade dos triângulos no plano e na fundura (para achar os de perto rápido)
const gradesPerto = new WeakMap(); // L -> grade

/** Grade 3D dos triângulos de L (no plano e na distância a ele), montada uma vez por corte de parte. */
function gradeDoPlano(trab, geo, L) {
  const ja = gradesPerto.get(L);
  if (ja && ja.geo === geo) return ja;
  const { u, v } = geo.base, { n, off } = geo;
  const pos = (id, e) => coord(trab, id, e);
  const nL = L.length / 3;
  // caixa de cada triângulo: [a0, a1, b0, b1, d0, d1] (com 0,001 mm de sobra: o arredondamento não tira ninguém)
  const caixas = new Float32Array(nL * 6);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nL; i++) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, d0 = Infinity, d1 = -Infinity;
    for (let q = 0; q < 3; q++) {
      const id = L[i * 3 + q];
      const X = pos(id, 0), Y = pos(id, 1), Z = pos(id, 2);
      const a = X * u[0] + Y * u[1] + Z * u[2], b = X * v[0] + Y * v[1] + Z * v[2];
      const d = X * n[0] + Y * n[1] + Z * n[2] - off;
      if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b;
      if (d < d0) d0 = d; if (d > d1) d1 = d;
    }
    const c = [a0 - 0.001, a1 + 0.001, b0 - 0.001, b1 + 0.001, d0 - 0.001, d1 + 0.001];
    caixas.set(c, i * 6);
    for (let e = 0; e < 3; e++) { if (c[e * 2] < lo[e]) lo[e] = c[e * 2]; if (c[e * 2 + 1] > hi[e]) hi[e] = c[e * 2 + 1]; }
  }
  const N = [0, 1, 2].map((e) => (nL ? Math.max(1, Math.ceil((hi[e] - lo[e]) / CELULA_PERTO) + 1) : 1));
  const celula = (x, e) => Math.min(N[e] - 1, Math.max(0, Math.floor((x - lo[e]) / CELULA_PERTO)));
  const total = N[0] * N[1] * N[2];
  const cada = (i, f) => {
    const a0 = celula(caixas[i * 6], 0), a1 = celula(caixas[i * 6 + 1], 0);
    const b0 = celula(caixas[i * 6 + 2], 1), b1 = celula(caixas[i * 6 + 3], 1);
    const d0 = celula(caixas[i * 6 + 4], 2), d1 = celula(caixas[i * 6 + 5], 2);
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (let d = d0; d <= d1; d++) f((a * N[1] + b) * N[2] + d);
  };
  // contagem e depois as listas (um array só)
  const inicio = new Uint32Array(total + 1);
  for (let i = 0; i < nL; i++) cada(i, (k) => { inicio[k + 1]++; });
  for (let k = 1; k <= total; k++) inicio[k] += inicio[k - 1];
  const lista = new Uint32Array(inicio[total]);
  const cheio = inicio.slice(0, total);
  for (let i = 0; i < nL; i++) cada(i, (k) => { lista[cheio[k]++] = i; });
  const g = { geo, lo, N, celula, inicio, lista, caixas, marca: new Uint32Array(nL), vez: 0 };
  gradesPerto.set(L, g);
  return g;
}

/**
 * Triângulos da parte perto do ponto (x, y) do plano, num raio (em ordem crescente).
 * alcance (mm): só os que chegam a essa distância do plano (um raio de teste que só
 * precisa de "alcance" mm não liga para o que está mais longe).
 */
export function trianguloPerto(trab, geo, L, x, y, raio, alcance = Infinity) {
  const g = gradeDoPlano(trab, geo, L);
  const cand = [];
  const C = g.caixas;
  if (!C.length) return cand;
  const al = Math.min(alcance, 1e9);
  const i0 = g.celula(x - raio, 0), i1 = g.celula(x + raio, 0);
  const j0 = g.celula(y - raio, 1), j1 = g.celula(y + raio, 1);
  const k0 = g.celula(-al, 2), k1 = g.celula(al, 2);
  if (++g.vez >= 0xffffffff) { g.marca.fill(0); g.vez = 1; }
  const vez = g.vez;
  for (let a = i0; a <= i1; a++) {
    for (let b = j0; b <= j1; b++) {
      for (let d = k0; d <= k1; d++) {
        const k = (a * g.N[1] + b) * g.N[2] + d;
        for (let p = g.inicio[k], fim = g.inicio[k + 1]; p < fim; p++) {
          const i = g.lista[p];
          if (g.marca[i] === vez) continue;
          g.marca[i] = vez;
          const c = i * 6;
          if (C[c + 1] < x - raio || C[c] > x + raio || C[c + 3] < y - raio || C[c + 2] > y + raio) continue;
          if (C[c + 4] > al || C[c + 5] < -al) continue;
          cand.push(i);
        }
      }
    }
  }
  return cand.sort((p, q) => p - q);
}

/**
 * Os raios de teste cabem nos dois lados? testes = [[x, y, precisa]] no plano: do
 * ponto, para dentro da peça (pela normal), tem de haver pelo menos "precisa" mm.
 */
export function cabemOsRaios(trab, geo, L, cand, testes) {
  const { n, off, base: { u, v } } = geo;
  for (const s of [-1, 1]) {
    const dir = [n[0] * s, n[1] * s, n[2] * s];
    for (const [x, y, precisa] of testes) {
      const o = [0, 1, 2].map((e) => n[e] * off + u[e] * x + v[e] * y);
      if (primeiroToque(trab, L, cand, o, dir) < precisa) return false;
    }
  }
  return true;
}

/** O furo cabe nos dois lados (fundo + parede antes de chegar na superfície)? */
function cabeNaFundura(trab, geo, L, x, y, rh, prof) {
  const raio = rh + PAREDE;
  const cand = trianguloPerto(trab, geo, L, x, y, raio, prof + PAREDE + 0.5);
  const testes = [[x, y, prof + PAREDE]];
  for (let k = 0; k < 8; k++) testes.push([x + Math.cos((k * Math.PI) / 4) * raio, y + Math.sin((k * Math.PI) / 4) * raio, prof]);
  return cabemOsRaios(trab, geo, L, cand, testes);
}

/** Distância até a primeira superfície no raio (Möller–Trumbore, os dois lados). */
export function primeiroToque(trab, L, cand, o, d) {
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

// ---------------------------------------------------------------------------
// biscoito em arco

/** Tamanhos a tentar: o pedido (ou 40 mm, no automático) e menores. */
function tamanhosDoBiscoito(bisc) {
  const pedido = Number(bisc.comprimento);
  const t = Math.min(ESPESSURA_BISCOITO[1], Math.max(ESPESSURA_BISCOITO[0], Number(bisc.espessura) || BISCOITO_PADRAO.espessura));
  const lista = Number.isFinite(pedido) && pedido > 0
    ? [pedido, ...COMPRIMENTOS_BISCOITO.filter((c) => c < pedido - 1e-9)]
    : [...COMPRIMENTOS_BISCOITO];
  return lista.filter((C) => C >= 3 * t).map((C) => ({ C, t }));
}

/**
 * Biscoitos de uma região (nenhum, um ou dois). Procura pela direção comprida da face
 * (e, se não der, outras direções), do maior tamanho ao menor.
 */
function escolherBiscoitos(trab, geo, L, R, regMais, bisc, nome, avisos) {
  const folga = Number.isFinite(bisc.folga) ? bisc.folga : FOLGA;
  const tamanhos = tamanhosDoBiscoito(bisc);
  if (!tamanhos.length) return [];
  const menor = medidasDoBiscoito(tamanhos[tamanhos.length - 1].C, tamanhos[tamanhos.length - 1].t, folga);
  const g = grade(R, regMais, menor.b0 + PAREDE);
  if (!g || !g.pts.length) return [];
  const { ang } = eixoMaior(g.pts);
  const angulos = [ang, ang + Math.PI / 2, ang + Math.PI / 4, ang - Math.PI / 4];
  const quantos = bisc.quantos === 1 || bisc.quantos === '1' ? 1 : bisc.quantos === 2 || bisc.quantos === '2' ? 2 : 'auto';
  const pedido = Number(bisc.comprimento);
  let aceito = null;
  // 1º: dois (faces compridas), 2º: um
  for (const dois of quantos === 1 ? [false] : [true, false]) {
    for (const { C, t } of tamanhos) {
      if (dois && quantos === 'auto' && C < BISCOITO_NORMAL) continue;
      const md = medidasDoBiscoito(C, t, folga);
      for (const a of angulos) {
        aceito = biscoitosNaDirecao(trab, geo, L, g, md, a, dois, quantos === 2);
        if (aceito) break;
      }
      if (aceito) break;
    }
    if (aceito) break;
  }
  if (!aceito) return [];
  const C = aceito[0].C;
  if ((Number.isFinite(pedido) && pedido > 0 && C < pedido - 1e-9) || C < BISCOITO_NORMAL - 1e-9) {
    const aviso = `Em "${nome}" o biscoito ficou menor: ${fmt(C)} mm de comprimento (o maior que cabia com parede).`;
    if (!avisos.includes(aviso)) avisos.push(aviso);
  }
  return aceito;
}

/** O rasgo do biscoito cabe na fundura dos dois lados (com parede no fundo e dos lados)? */
function fundoDoBiscoitoCabe(trab, geo, L, x, y, ang, md) {
  const ex = Math.cos(ang), ey = Math.sin(ang);
  const testes = [];
  const a = md.meia(0);
  let fundo = 0;
  for (let k = -4; k <= 4; k++) {
    const s = (a * k) / 4.5;
    const d = md.profundidade(s); // fundo do rasgo ali
    testes.push([x + ex * s, y + ey * s, d + PAREDE]);
    fundo = Math.max(fundo, d + PAREDE);
    for (const w of [-1, 1]) {
      const ww = w * (md.b + PAREDE);
      testes.push([x + ex * s - ey * ww, y + ey * s + ex * ww, d]);
    }
  }
  const cand = trianguloPerto(trab, geo, L, x, y, md.a0 + md.b0 + PAREDE, fundo + 0.5);
  return cabemOsRaios(trab, geo, L, cand, testes);
}

/** Um ou dois biscoitos com o comprimento na direção "ang" (ou null). */
function biscoitosNaDirecao(trab, geo, L, g, md, ang, dois, forcarDois) {
  const ex = Math.cos(ang), ey = Math.sin(ang);
  const r = md.b0 + PAREDE; // folga que a linha do meio precisa ter até a borda
  const bons = g.pts.filter((q) => q.d >= r);
  if (!bons.length) return null;
  let mx = 0, my = 0;
  for (const q of bons) { mx += q.x; my += q.y; }
  mx /= bons.length; my /= bons.length;
  const proj = (q) => (q.x - mx) * ex + (q.y - my) * ey;
  const perp = (q) => -(q.x - mx) * ey + (q.y - my) * ex;
  let lo = Infinity, hi = -Infinity;
  for (const q of bons) { const p = proj(q); if (p < lo) lo = p; if (p > hi) hi = p; }
  if (hi - lo < 2 * md.a0 - 2 * g.passo) return null;
  // amostras ao longo do comprimento (das pontas para o meio: falham antes)
  const nAm = Math.max(4, Math.ceil(md.a0 / 0.5));
  const amostras = [];
  for (let k = nAm; k >= 0; k--) { const s = (md.a0 * k) / nAm; amostras.push(s); if (k) amostras.push(-s); }
  let exatas = 0;
  const linhaCabe = (q) => {
    // primeiro pela grade (a distância à borda muda no máximo 1 mm por mm andado)
    let duvida = false;
    for (const s of amostras) {
      const x = q.x + ex * s, y = q.y + ey * s;
      const ix = Math.round((x - g.x0 - g.passo / 2) / g.passo), iy = Math.round((y - g.y0 - g.passo / 2) / g.passo);
      if (ix < 0 || iy < 0 || ix >= g.nx || iy >= g.ny) return false;
      const k = iy * g.nx + ix;
      const dg = g.d[k];
      if (dg < 0 || g.outros[k] !== q.outro) { duvida = true; continue; }
      const dist = Math.hypot(x - (g.x0 + g.passo / 2 + ix * g.passo), y - (g.y0 + g.passo / 2 + iy * g.passo));
      if (dg + dist < r) return false;
      if (dg - dist < r) duvida = true;
    }
    if (!duvida) return true;
    // perto do limite: confere de verdade (poucas vezes)
    if (++exatas > 60) return false;
    for (const s of amostras) {
      const x = q.x + ex * s, y = q.y + ey * s;
      if (!naRegiao(q.outro, x, y)) return false;
      if (distanciaABorda(q.outro, x, y) < r) return false;
    }
    for (const s of amostras) {
      const x = q.x + ex * s, y = q.y + ey * s;
      if (!naRegiao(g.R, x, y) || distanciaABorda(g.R, x, y) < r) return false;
    }
    return true;
  };
  const fundoCabe = (q) => fundoDoBiscoitoCabe(trab, geo, L, q.x, q.y, ang, md);
  const passa = (q) => linhaCabe(q) && fundoCabe(q);
  const achar = (alvo, filtro) => {
    const lista = bons.filter(filtro).map((q) => ({ q, nota: Math.abs(proj(q) - alvo) + 0.5 * Math.abs(perp(q)) - 0.3 * Math.min(q.d, r + 3) }));
    lista.sort((a, b) => a.nota - b.nota);
    let tentativas = 0;
    for (const { q } of lista) {
      if (++tentativas > 150) break;
      if (passa(q)) return q;
    }
    return null;
  };
  const novo = (q) => ({ tipo: 'biscoito', x: q.x, y: q.y, ang, C: md.C, t: md.t, folga: md.folga });
  if (dois) {
    if (!forcarDois && hi - lo < 6 * md.a0) return null;
    const meio = (lo + hi) / 2, sep = md.a0 + PAREDE / 2;
    const qa = achar(lo + (hi - lo) / 4, (q) => proj(q) <= meio - sep);
    if (!qa) return null;
    const qb = achar(hi - (hi - lo) / 4, (q) => proj(q) >= meio + sep);
    if (!qb) return null;
    return [novo(qa), novo(qb)];
  }
  const q = achar((lo + hi) / 2, () => true);
  return q ? [novo(q)] : null;
}

// ---------------------------------------------------------------------------
// o furo (anéis) e a peça solta

export const segmentosDoFuro = (r) => Math.max(24, Math.min(64, Math.round((2 * Math.PI * r) / 0.5)));

/**
 * Anéis do furo, da boca ao fundo, em coordenadas do conector: [a, w, d] (a = ao
 * longo do comprimento, w = de través, d = profundidade). Cada anel tem o mesmo número
 * de pontos, no sentido anti-horário; pontos repetidos num anel viram um vértice só
 * (o fundo do pino é um ponto; o do biscoito, uma linha). lado: −1 (embaixo do corte) ou 1; só a
 * junta do pescoço tem furos diferentes: a haste embaixo (no corpo), a bola em cima (na cabeça).
 */
export function aneisDoFuro(c, lado = 1) {
  if (c.pescoco && lado < 0) return aneisDaHaste(c, segmentosDoFuro(c.rh));
  if (c.tipo === 'biscoito') {
    const md = medidasDoBiscoito(c.C, c.t, c.folga);
    const ret = (a, w, d) => [[a, -w, d], [a, w, d], [-a, w, d], [-a, -w, d]];
    const aneis = [ret(md.meia(0) + CHANFRO, md.b + CHANFRO, 0), ret(md.meia(CHANFRO), md.b, CHANFRO)];
    // arco do fundo, pelo ângulo a partir do fim do chanfro
    for (let j = 1; j < md.N; j++) {
      const f = md.phi * (1 - j / md.N);
      const a = md.Rq * Math.sin(f);
      aneis.push(ret(a, md.b, md.zc + md.Rq * Math.cos(f) + md.cola(a)));
    }
    aneis.push(ret(0, md.b, md.fundo)); // a linha do fundo (pontos repetidos)
    return aneis;
  }
  const S = segmentosDoFuro(c.rh);
  if (c.tipo === 'bola') return aneisDaBola(c, S);
  if (c.chato) {
    // em D: o arco vai de uma ponta do lado chato (em +a) à outra
    const f = ladoChato(c.D, c.folga ?? FOLGA);
    const anelD = (sobra, d) => {
      const r = c.rh + sobra, t0 = Math.acos((f + sobra) / r);
      return Array.from({ length: S }, (_, k) => { const t = t0 + ((2 * Math.PI - 2 * t0) * k) / (S - 1); return [r * Math.cos(t), r * Math.sin(t), d]; });
    };
    return [anelD(CHANFRO, 0), anelD(0, CHANFRO), anelD(0, c.h), Array.from({ length: S }, () => [0, 0, c.h])];
  }
  const anel = (r, d) => Array.from({ length: S }, (_, k) => [r * Math.cos((2 * Math.PI * k) / S), r * Math.sin((2 * Math.PI * k) / S), d]);
  return [anel(c.rh + CHANFRO, 0), anel(c.rh, CHANFRO), anel(c.rh, c.h), anel(0, c.h)];
}

/**
 * O furo no corpo para a bola do pescoço: uma conchinha (a barriga da bola passa um pouco para
 * baixo do corte) e, no fundo dela, o furo da haste, com o reservatório de cola.
 */
function aneisDaHaste(c, S) {
  const folga = c.folga ?? FOLGA, { R, centro } = medidasDaBola(c.D, folga), { haste, pe } = hasteDaBola(c.D), rh = haste / 2 + folga, fundo = pe + COLA, N = 5;
  const anel = (r, d) => Array.from({ length: S }, (_, k) => [r * Math.cos((2 * Math.PI * k) / S), r * Math.sin((2 * Math.PI * k) / S), d]);
  const t0 = Math.acos(centro / R), t1 = Math.asin(rh / R), aneis = [];
  for (let j = 0; j <= N; j++) { const t = t0 + ((t1 - t0) * j) / N; aneis.push(anel(R * Math.sin(t), R * Math.cos(t) - centro)); }
  return [...aneis, anel(rh, fundo), Array.from({ length: S }, () => [0, 0, fundo])];
}

/** Encaixe da bola: chanfro, a boca (menor que a bola) e a esfera com a folga, até o fundo. */
function aneisDaBola(c, S) {
  const { R, boca, centro } = medidasDaBola(c.D, c.folga ?? FOLGA);
  const anel = (r, d) => Array.from({ length: S }, (_, k) => [r * Math.cos((2 * Math.PI * k) / S), r * Math.sin((2 * Math.PI * k) / S), d]);
  const t0 = Math.asin(Math.min(1, boca / R)), N = 14; // do ângulo da boca ao fundo da esfera
  const aneis = [anel(boca + CHANFRO, 0)];
  for (let j = 0; j < N; j++) { const t = t0 + ((Math.PI - t0) * j) / N; aneis.push(anel(R * Math.sin(t), centro - R * Math.cos(t))); }
  aneis.push(Array.from({ length: S }, () => [0, 0, centro + R]));
  return aneis;
}

/** A peça solta (pino, biscoito ou bola), deitada na mesa. Vértices novos no trab. Ímã e filamento não têm (null). */
export function criarSolto(trab, c) {
  if (!saiSolto(c)) return null;
  if (c.tipo === 'bola') return c.pescoco ? criarBolaDoPescoco(trab, c) : criarBola(trab, c.D);
  return c.tipo === 'biscoito' ? criarBiscoito(trab, c.C, c.t) : criarPino(trab, c.D, c.L, !!c.chato);
}

/** Bola do pescoço para testar: um pezinho de segurar, a haste e a bola, em pé. */
function criarBola(trab, D) {
  const S = 40, r = D / 2, h = BOLA_PESCOCO.haste / 2, pe = D / 2 + 2, alto = 4, vao = 2;
  const centro = alto + vao + Math.sqrt(r * r - h * h), t0 = Math.asin(h / r), N = 18;
  const perfil = [[pe - CHANFRO, 0], [pe, CHANFRO], [pe, alto], [h, alto]];
  for (let j = 0; j < N; j++) { const t = t0 + ((Math.PI - t0) * j) / N; perfil.push([r * Math.sin(t), centro - r * Math.cos(t)]); }
  const aneis = perfil.map(([x, z]) => Array.from({ length: S }, (_, k) => criarVertice(trab, x * Math.cos((2 * Math.PI * k) / S), x * Math.sin((2 * Math.PI * k) / S), z, false)));
  return solido(trab, aneis, [criarVertice(trab, 0, 0, 0, false), criarVertice(trab, 0, 0, centro + r, false)]);
}

/** A bola do pescoço de verdade: a haste, que é colada no corpo, e a bola na ponta. Sai em pé. */
function criarBolaDoPescoco(trab, c) {
  const S = 40, r = c.D / 2, { haste, pe } = hasteDaBola(c.D), h = haste / 2, centro = pe + medidasDaBola(c.D, c.folga ?? FOLGA).centro, t0 = Math.asin(h / r), N = 18;
  const perfil = [[h - CHANFRO, 0], [h, CHANFRO]];
  for (let j = 0; j < N; j++) { const t = t0 + ((Math.PI - t0) * j) / N; perfil.push([r * Math.sin(t), centro - r * Math.cos(t)]); }
  const aneis = perfil.map(([x, z]) => Array.from({ length: S }, (_, k) => criarVertice(trab, x * Math.cos((2 * Math.PI * k) / S), x * Math.sin((2 * Math.PI * k) / S), z, false)));
  return solido(trab, aneis, [criarVertice(trab, 0, 0, 0, false), criarVertice(trab, 0, 0, centro + r, false)]);
}

/**
 * Lugar da bola na face do pescoço (só uma, o mais no meio que couber com parede), ou null.
 * No pescoço a medida é fixa: é o que deixa trocar a cabeça de um boneco pela de outro. No
 * ombro (membro, 7.5) vale a maior que couber.
 */
export function escolherBola(trab, geo, L, regMenos, regMais, folga = FOLGA, membro = false) {
  for (const { D } of membro ? BOLAS_DA_JUNTA : [BOLA_PESCOCO]) for (const R of regMenos) {
    const c = normalizarConector({ tipo: 'bola', D, pescoco: true, membro }, folga);
    const g = grade(R, regMais, c.rh + CHANFRO + PAREDE);
    const l = g && g.pts.length ? lugaresDosPinos(g.pts, 1, c.D, c.rh).find(([q]) => cabeNaFundura(trab, geo, L, q.x, q.y, c.rh, c.h)) : null;
    if (l) return { ...c, x: l[0].x, y: l[0].y };
  }
  return null;
}

/** Liga anéis empilhados (mesmo número de pontos) e fecha as pontas com leques. */
function solido(trab, aneis, centros) {
  const S = aneis[0].length;
  const lado = novoLado(S * 2 * (aneis.length + 1));
  for (let j = 0; j + 1 < aneis.length; j++) {
    for (let k = 0; k < S; k++) {
      const k2 = (k + 1) % S;
      lado.push(aneis[j][k], aneis[j + 1][k], aneis[j + 1][k2], -1, 0);
      lado.push(aneis[j][k], aneis[j + 1][k2], aneis[j][k2], -1, 0);
    }
  }
  const [c0, c1] = centros;
  const ult = aneis[aneis.length - 1];
  for (let k = 0; k < S; k++) {
    const k2 = (k + 1) % S;
    lado.push(c0, aneis[0][k], aneis[0][k2], -1, 0);
    lado.push(c1, ult[k2], ult[k], -1, 0);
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

/**
 * Pino solto, deitado no eixo X, com um lado achatado embaixo (fica firme na mesa
 * e o achatado deixa a cola respirar) e chanfro nas pontas. chato (7.1c): o achatado é
 * mais fundo e casa com o lado chato do furo em D.
 */
function criarPino(trab, D, comp, chato = false) {
  const r = D / 2;
  const ch = Math.min(CHANFRO, r * 0.25);
  const yf = chato ? -ladoChato(D) : -0.8 * r; // altura do achatado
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
  return solido(trab, aneis, [c0, c1]);
}

/**
 * Biscoito solto, deitado: a lente (comprimento C em X, altura 2H em Y) com espessura t
 * em Z, e chanfro em volta embaixo e em cima (entra fácil e não faz "pé de elefante").
 */
function criarBiscoito(trab, C, t) {
  const md = medidasDoBiscoito(C, t);
  const ch = Math.min(CHANFRO, t * 0.15);
  const dc = md.Rb - md.H; // distância do centro de cada disco ao eixo X
  const M = Math.max(12, Math.min(40, Math.ceil((md.Rb * 2 * Math.asin(C / 2 / md.Rb)) / 0.8)));
  const perfil = (raio) => {
    const ponta = Math.sqrt(Math.max(0, raio * raio - dc * dc));
    const th = Math.asin(Math.min(1, ponta / raio));
    const pts = [];
    for (let k = 0; k <= M; k++) { const a = th - (2 * th * k) / M; pts.push([raio * Math.sin(a), -dc + raio * Math.cos(a)]); }
    for (let k = 1; k < M; k++) { const a = -th + (2 * th * k) / M; pts.push([raio * Math.sin(a), dc - raio * Math.cos(a)]); }
    return pts;
  };
  const fino = perfil(md.Rb - ch), cheio = perfil(md.Rb);
  const camadas = [[fino, 0], [cheio, ch], [cheio, t - ch], [fino, t]];
  const aneis = camadas.map(([p, z]) => p.map(([x, y]) => criarVertice(trab, x, y, z, false)));
  const c0 = criarVertice(trab, 0, 0, 0, false), c1 = criarVertice(trab, 0, 0, t, false);
  return solido(trab, aneis, [c0, c1]);
}
