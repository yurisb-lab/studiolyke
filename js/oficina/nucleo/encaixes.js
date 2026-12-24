// Contas dos conectores no plano do corte (etapa 2.1), sem malha: as medidas do
// biscoito em arco e do pino, a "boca" de cada um na face e se ela cabe na seção com
// parede. Leve: a tela usa (painel de conectores, enquanto arrasta) e o corte também.
//
// Coordenadas no plano do corte: x, y na base (u, v) de baseDoPlano(normal); "ang" é
// a direção do comprimento do biscoito (radianos, a partir de u).
// Região: { fora: { xy }, furos: [{ xy }] }, xy = [x0, y0, x1, y1, …].
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import {
  FOLGA, PAREDE, COLA, CHANFRO, PINO_PADRAO, DIAMETRO_MINIMO,
  BISCOITO_PADRAO, BISCOITO_FUNDO, BISCOITO_FUNDO_MAX, ESPESSURA_BISCOITO,
  IMA_PADRAO, COLA_IMA, DIAMETRO_IMA, ALTURA_IMA, LADO_CHATO, FIO, COMPRIMENTOS_FIO, BOLA_PESCOCO, hasteDaBola,
} from '../padroes.js';

export const COMPRIMENTO_BISCOITO = Object.freeze([12, 40]); // mm (mín., máx.)
export const DIAMETRO_PINO = Object.freeze([DIAMETRO_MINIMO, 12]); // mm
export { DIAMETRO_IMA, ALTURA_IMA };

/** Conector de furo redondo (pino, em D ou não, ímã, filamento, bola): boca e contas iguais. */
export const redondo = (c) => c.tipo !== 'biscoito';

/** O conector sai impresso, solto? (o ímã é comprado; o pino de filamento e o eixo da dobradiça são cortados do rolo) */
export const saiSolto = (c) => c.tipo !== 'ima' && c.tipo !== 'fio' && c.tipo !== 'dobradica';

/** Comprimento do pedaço de filamento (mín., máx.), mm. */
export const COMPRIMENTO_FIO = Object.freeze([6, 30]);

/** Do centro do pino até o lado chato (mm), com a folga (furo) ou sem (pino). */
export const ladoChato = (D, folga = 0) => (D / 2) * LADO_CHATO + folga;

/**
 * Encaixe da bola do pescoço: raio, profundidade do centro (depois do chanfro), raio da
 * boca (menor que a bola: o clique) e o fundo.
 */
export function medidasDaBola(D, folga = FOLGA) {
  const R = D / 2 + folga, boca = D / 2 - BOLA_PESCOCO.clique;
  const centro = CHANFRO + Math.sqrt(Math.max(0, R * R - boca * boca));
  return { R, boca, centro, fundo: centro + R };
}

const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * Medidas do biscoito (C = comprimento, t = espessura) e do rasgo.
 * A lente é a interseção de dois discos de raio Rb; cada metade tem altura H.
 * O arco do rasgo é o do biscoito com a folga (raio Rb + folga, mesmo centro): a folga
 * é a mesma em toda a volta (o biscoito não fica jogando). O reservatório de cola é um
 * fundo a mais no meio (COLA no centro, sumindo até 1/4 do comprimento de cada lado).
 */
export function medidasDoBiscoito(C, t, folga = FOLGA) {
  const H = Math.min(BISCOITO_FUNDO_MAX, BISCOITO_FUNDO * C);
  const Rb = (C * C / 4 + H * H) / (2 * H);
  const Rp = Rb + folga;
  const zc = H - Rb; // profundidade do centro dos arcos (negativa: fora da peça)
  const b = t / 2 + folga; // meia largura do rasgo
  // o arco do fundo vira N retas, do fim do chanfro ao meio; os pontos ficam um tiquinho
  // fora do círculo (Rq), para as retas não comerem a folga
  const phi = Math.acos(Math.min(1, (CHANFRO - zc) / Rp));
  const N = Math.max(6, Math.min(40, Math.ceil((Rp * phi) / 0.7)));
  const Rq = Rp / Math.cos(phi / N);
  const meia = (d) => Math.sqrt(Math.max(0, Rq * Rq - (d - zc) * (d - zc))); // meio comprimento do rasgo na profundidade d
  const ac = C / 4; // até onde vai o reservatório de cola
  const cola = (a) => (Math.abs(a) < ac ? COLA * (1 - (a / ac) ** 2) : 0);
  const profundidade = (a) => zc + Math.sqrt(Math.max(0, Rq * Rq - a * a)) + cola(a); // fundo do rasgo em a
  const fundo = profundidade(0);
  return { C, t, H, Rb, Rp, Rq, zc, b, phi, N, fundo, folga, meia, cola, profundidade, a0: meia(0) + CHANFRO, b0: b + CHANFRO };
}

/**
 * Conector de uma receita com as medidas dentro dos limites (e as contas do furo do
 * pino: rh = raio do furo, h = profundidade). folga: a do conector, ou esta.
 */
export function normalizarConector(c, folga = FOLGA) {
  const f = Number.isFinite(c.folga) ? c.folga : folga;
  const base = { plano: Number(c.plano) || 0, x: Number(c.x) || 0, y: Number(c.y) || 0, folga: f };
  if (c.tipo === 'pino') {
    const D = Math.min(DIAMETRO_PINO[1], Math.max(DIAMETRO_PINO[0], Number(c.D) || PINO_PADRAO.diametro));
    const L = Math.min(40, Math.max(2 * D, Number(c.L) || PINO_PADRAO.comprimento));
    const furo = { D, L, rh: D / 2 + f, h: L / 2 + COLA };
    return c.chato ? { ...base, tipo: 'pino', chato: true, ang: Number(c.ang) || 0, ...furo } : { ...base, tipo: 'pino', ang: 0, ...furo };
  }
  if (c.tipo === 'fio') {
    const L = Math.min(COMPRIMENTO_FIO[1], Math.max(COMPRIMENTO_FIO[0], Number(c.L) || COMPRIMENTOS_FIO[0]));
    return { ...base, tipo: 'fio', ang: 0, D: FIO, L, rh: FIO / 2 + f, h: L / 2 + COLA };
  }
  if (c.tipo === 'bola') {
    const D = Number(c.D) || BOLA_PESCOCO.D, md = medidasDaBola(D, f);
    return { ...base, tipo: 'bola', ang: 0, D, rh: md.R, h: c.pescoco ? Math.max(md.fundo, hasteDaBola(D).pe + COLA) : md.fundo, ...(c.pescoco ? { pescoco: true } : {}), ...(c.membro ? { membro: true } : {}) }; // (pescoco: a haste vai no corpo e o encaixe na cabeça)
  }
  if (c.tipo === 'dobradica') { // (7.5: as medidas vêm de ops/dobradica.js)
    const r = Number(c.r) || 3, par = (l) => (Array.isArray(l) ? l.map(Number) : [-r, r]);
    return { ...base, tipo: 'dobradica', ang: Number(c.ang) || 0, r, w: Number(c.w) || 2, a: par(c.a), X: par(c.X), Y: par(c.Y), dois: !!c.dois, entra: c.entra < 0 ? -1 : 1, rh: r + f, h: r + f };
  }
  if (c.tipo === 'ima') {
    const D = Math.min(DIAMETRO_IMA[1], Math.max(DIAMETRO_IMA[0], Number(c.D) || IMA_PADRAO.diametro));
    const H = Math.min(ALTURA_IMA[1], Math.max(ALTURA_IMA[0], Number(c.H) || IMA_PADRAO.altura));
    return { ...base, tipo: 'ima', ang: 0, D, H, rh: D / 2 + f, h: H + COLA_IMA };
  }
  const C = Math.min(COMPRIMENTO_BISCOITO[1], Math.max(COMPRIMENTO_BISCOITO[0], Number(c.C) || 30));
  const t = Math.min(ESPESSURA_BISCOITO[1], Math.max(ESPESSURA_BISCOITO[0], Number(c.t) || BISCOITO_PADRAO.espessura));
  return { ...base, tipo: 'biscoito', ang: Number(c.ang) || 0, C, t };
}

/** Só o que vai na receita (sem as contas), com 0,01 mm. */
export function paraReceita(c) {
  const r2 = (v) => Math.round(v * 100) / 100;
  const r = { plano: c.plano || 0, tipo: c.tipo, x: r2(c.x), y: r2(c.y) };
  if (c.tipo === 'pino') Object.assign(r, { D: c.D, L: c.L }, c.chato ? { chato: true, ang: Math.round(c.ang * 1e4) / 1e4 } : {});
  else if (c.tipo === 'fio') r.L = c.L;
  else if (c.tipo === 'bola') Object.assign(r, { D: c.D }, c.pescoco ? { pescoco: true } : {}, c.membro ? { membro: true } : {});
  else if (c.tipo === 'dobradica') Object.assign(r, { ang: Math.round(c.ang * 1e4) / 1e4, r: c.r, w: c.w, a: c.a, X: c.X, Y: c.Y, dois: c.dois, entra: c.entra });
  else if (c.tipo === 'ima') Object.assign(r, { D: c.D, H: c.H });
  else Object.assign(r, { ang: Math.round(c.ang * 1e4) / 1e4, C: c.C, t: c.t });
  if (Number.isFinite(c.folga)) r.folga = c.folga;
  return r;
}

/** Nome do conector (e da peça solta; o ímã não tem peça solta). */
export function nomeDoConector(c) {
  if (c.tipo === 'ima') return `Ímã Ø${fmt(c.D)} × ${fmt(c.H)} mm`;
  if (c.tipo === 'fio') return `Pino de filamento de ${fmt(c.L)} mm`;
  if (c.tipo === 'bola') return `Bola ${c.membro ? 'da junta' : 'do pescoço'} Ø${fmt(c.D)} mm`;
  if (c.tipo === 'dobradica') return `Dobradiça (lingueta de ${fmt(c.w)} mm)`;
  return c.tipo === 'pino' ? `Pino${c.chato ? ' em D' : ''} Ø${fmt(c.D)} × ${fmt(c.L)} mm` : `Biscoito ${fmt(c.C)} × ${fmt(c.t)} mm`;
}

/** Meias medidas da boca na face (com o chanfro): { a (comprimento), b (largura) }. */
export function boca(c) {
  if (c.tipo === 'dobradica') return { a: (c.a[1] - c.a[0]) / 2, b: c.r + (c.folga ?? FOLGA) };
  if (redondo(c)) {
    const r = (Number.isFinite(c.rh) ? c.rh : (c.tipo === 'fio' ? FIO : c.D) / 2 + (c.folga ?? FOLGA)) + CHANFRO;
    return { a: r, b: r };
  }
  const md = medidasDoBiscoito(c.C, c.t, c.folga ?? FOLGA);
  return { a: md.a0, b: md.b0 };
}

// ---------------------------------------------------------------------------
// regiões

export function dentro(xy, x, y) {
  let r = false;
  const n = xy.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = xy[i * 2], yi = xy[i * 2 + 1], xj = xy[j * 2], yj = xy[j * 2 + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}

export const naRegiao = (r, x, y) => dentro(r.fora.xy, x, y) && !r.furos.some((f) => dentro(f.xy, x, y));

/** Distância do ponto às bordas da região (contorno e furos). */
export function distanciaABorda(r, x, y) {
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

/** Pontos da linha do meio do conector (o biscoito, ao longo do comprimento; o pino, o centro). */
export function linhaDoMeio(c, passo = 0.5) {
  if (redondo(c)) return [[c.x, c.y]];
  const { a } = boca(c);
  const ex = Math.cos(c.ang), ey = Math.sin(c.ang);
  const n = Math.max(4, Math.ceil(a / passo));
  const pts = [];
  // das pontas para o meio (falham antes)
  for (let k = n; k >= 0; k--) {
    const s = (a * k) / n;
    pts.push([c.x + ex * s, c.y + ey * s]);
    if (k) pts.push([c.x - ex * s, c.y - ey * s]);
  }
  return pts;
}

/** Folga que a linha do meio precisa ter até a borda (boca + parede). */
export function folgaDaLinha(c) {
  if (redondo(c)) return (Number.isFinite(c.rh) ? c.rh : c.D / 2 + (c.folga ?? FOLGA)) + PAREDE;
  return boca(c).b + PAREDE;
}

/**
 * A boca cabe na face com parede? regs = as regiões que precisam conter o conector
 * (no corte: a de cada lado). Devolve null (cabe) ou o motivo ('fora' ou 'parede').
 */
export function problemaNoPlano(regs, c) {
  if (!regs.length || regs.some((r) => !r || !naRegiao(r, c.x, c.y))) return 'fora';
  const r = folgaDaLinha(c);
  for (const [x, y] of linhaDoMeio(c)) {
    for (const R of regs) if (!naRegiao(R, x, y) || distanciaABorda(R, x, y) < r - 1e-9) return 'parede';
  }
  return null;
}

/** As bocas de dois conectores ficam a menos de 1,2 mm uma da outra? (retângulos girados) */
export function encostam(c1, c2, margem = PAREDE) {
  const caixa = (c) => {
    const { a, b } = boca(c);
    const ang = redondo(c) && c.tipo !== 'dobradica' ? 0 : c.ang;
    return { x: c.x, y: c.y, a: a + margem / 2, b: b + margem / 2, ex: Math.cos(ang), ey: Math.sin(ang) };
  };
  const A = caixa(c1), B = caixa(c2);
  const dx = B.x - A.x, dy = B.y - A.y;
  // separação por eixos (os dois eixos de cada retângulo)
  for (const [ux, uy] of [[A.ex, A.ey], [-A.ey, A.ex], [B.ex, B.ey], [-B.ey, B.ex]]) {
    const proj = (R) => R.a * Math.abs(R.ex * ux + R.ey * uy) + R.b * Math.abs(-R.ey * ux + R.ex * uy);
    if (Math.abs(dx * ux + dy * uy) > proj(A) + proj(B)) return false;
  }
  return true;
}

export const MOTIVOS = Object.freeze({
  fora: 'fora da peça',
  parede: 'perto demais da borda (precisa de 1,2 mm de parede)',
  raso: 'a peça é rasa ali (o furo passaria do outro lado)',
  dobradica: 'não cabe uma dobradiça ali (precisa de uns 7 × 7 mm em volta)',
  encosta: 'encostado em outro conector',
});

// ---------------------------------------------------------------------------
// tamanho mudado depois do corte (etapa 2.1c)

/** O corte põe conectores? (automático com biscoito/pino, ou lista à mão com algum) */
export function corteTemConector(params) {
  if (!params || params.descartar) return false;
  if (temEmenda(params) || params.tala) return true; // perfil (2.5b) e tala (2.5c) são refeitos no tamanho
  if (Array.isArray(params.conectores)) return params.conectores.length > 0;
  return !!(params.biscoito || params.pino || params.ima);
}

/**
 * O que muda na receita do corte quando as peças que saíram dele mudam de tamanho
 * (fator f, igual nos três eixos): o tamanho acumulado (escala) e, se a lista foi
 * posta à mão, os lugares dos conectores, que acompanham a face (x, y crescem em volta
 * do centro de baixo das peças cortadas). O tamanho dos conectores e a folga não mudam.
 * painel = o painel do corte (objetos, centro, planos, conectores).
 */
export function receitaNoTamanho(params, painel, f, base) {
  const antes = params.escala && Number(params.escala.fator) > 0 ? Number(params.escala.fator) : 1;
  const fator = Math.round(antes * f * 1e9) / 1e9;
  const novo = { escala: Math.abs(fator - 1) < 1e-9 ? undefined : { fator, objetos: [...painel.objetos] } };
  if (Array.isArray(params.conectores)) {
    const c0 = painel.centro || [0, 0, 0];
    novo.conectores = params.conectores.map((c) => {
      const pl = painel.planos[c.plano];
      if (!pl) return { ...c };
      const { u, v } = base(pl.normal);
      const cu = c0[0] * u[0] + c0[1] * u[1] + c0[2] * u[2];
      const cv = c0[0] * v[0] + c0[1] * v[1] + c0[2] * v[2];
      const r = (x) => Math.round(x * 1e4) / 1e4;
      return { ...c, x: r(f * c.x + (1 - f) * cu), y: r(f * c.y + (1 - f) * cv) };
    });
  }
  return novo;
}

// ---------------------------------------------------------------------------
// folga do perfil (etapa 2.2a)

/** A folga (mm por lado) com que o corte foi feito. */
export function folgaDaReceita(params) {
  const em = temEmenda(params) ? params.emenda.folga : undefined;
  return em ?? (params.biscoito && params.biscoito.folga) ?? (params.pino && params.pino.folga) ?? (params.ima && params.ima.folga) ?? (params.tala && params.tala.folga) ?? FOLGA;
}

/** O corte tem emenda com perfil (degrau ou rabo de andorinha, etapa 2.5b)? */
export const temEmenda = (params) => !!(params && params.emenda && params.emenda.tipo && params.emenda.tipo !== 'reta');

/** O que muda na receita do corte para usar outra folga (biscoito, pino, ímã, emenda, tala e os postos à mão). */
export function receitaComFolga(params, folga, perfil = undefined) {
  const novo = {};
  if (params.biscoito) novo.biscoito = { ...params.biscoito, folga };
  if (params.pino) novo.pino = { ...params.pino, folga };
  if (params.ima) novo.ima = { ...params.ima, folga };
  if (temEmenda(params)) novo.emenda = { ...params.emenda, folga };
  if (params.tala) novo.tala = { ...params.tala, folga };
  if (Array.isArray(params.conectores)) novo.conectores = params.conectores.map((c) => ({ ...c, folga }));
  if (perfil !== undefined) novo.perfil = perfil;
  return novo;
}
