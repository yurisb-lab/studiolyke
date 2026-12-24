// Dobradiça no lugar do corte (etapa 7.5): cotovelo, joelho e quadril que dobram.
//
// Na parte de fora (canela, antebraço) fica uma lingueta redonda; na de dentro, duas bochechas
// redondas em volta dela. O eixo passa pelo plano do corte e é um pedaço do próprio filamento
// de 1,75 mm, enfiado por um furinho do lado. Para dobrar, as duas faces ganham uma rampa no
// lado para onde a junta fecha; do outro lado elas encostam e a junta para reta.
//
// O quadro da dobradiça: x = o eixo, y = para onde dobra, z = a normal do corte (para a parte
// de fora). No conector: ang (direção do eixo no plano), r (raio da lingueta), w (largura dela),
// a: [de, até] (a peça ao longo do eixo), X e Y (a face inteira no quadro), dois (dobra para os
// dois lados), entra (−1 ou 1: por onde o filamento entra) e L (comprimento do pedaço).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { todasAsPartes } from '../../base/projeto.js';
import { criarContexto } from '../nucleo/selecao.js';
import { baseDoPlano } from '../nucleo/membrana.js';
import { parteEmCores } from '../nucleo/detalhes.js';
import { naRegiao, dentro, normalizarConector } from '../nucleo/encaixes.js';
import { paraManifold, matrizDe, ErroBooleana } from './booleana.js';
import { corDoTriangulo } from './recorte-dentro.js';
import { novoTrabalho, criarVertice } from './recortar.js';
import { novoLado, grade, trianguloPerto, cabemOsRaios } from './conectores.js';
import { DOBRADICA, FIO, FOLGA, PAREDE } from '../padroes.js';

const VOLTAS = 48; // lados do redondo (múltiplo de 4: tem ponto bem no plano do corte)
const EMENDA = 0.02; // mm: quanto o que muda de lado entra na parte nova, para fundir

/** Distância do ponto até a borda da região na direção (dx, dy). */
function alcance(R, x, y, dx, dy) {
  let t = Infinity;
  for (const l of [R.fora, ...R.furos]) {
    const xy = l.xy, k = xy.length / 2;
    for (let i = 0, j = k - 1; i < k; j = i++) {
      const ax = xy[j * 2] - x, ay = xy[j * 2 + 1] - y, ex = xy[i * 2] - x - ax, ey = xy[i * 2 + 1] - y - ay, det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-12) continue;
      const s = (ax * ey - ay * ex) / det, q = (ax * dy - ay * dx) / det;
      if (s > 1e-6 && q >= 0 && q <= 1 && s < t) t = s;
    }
  }
  return t;
}

/** A caixa das regiões no quadro (ex, ey) com centro em (x, y): [x0, x1, y0, y1]. */
function caixaNoQuadro(regs, x, y, ex, ey) {
  const c = [Infinity, -Infinity, Infinity, -Infinity];
  for (const R of regs) for (let i = 0; i < R.fora.xy.length; i += 2) {
    const px = R.fora.xy[i] - x, py = R.fora.xy[i + 1] - y, a = px * ex + py * ey, b = -px * ey + py * ex;
    c[0] = Math.min(c[0], a); c[1] = Math.max(c[1], a); c[2] = Math.min(c[2], b); c[3] = Math.max(c[3], b);
  }
  return c;
}

/**
 * As medidas da dobradiça no ponto dela, com as duas faces em volta (muda o conector: quem o
 * arrasta para outro lugar ganha o tamanho que cabe ali). false: não cabe.
 */
export function acertarNaFace(c, R, outro) {
  const ex = Math.cos(c.ang), ey = Math.sin(c.ang), f = c.folga, r2 = (x) => Math.round(x * 100) / 100;
  const ate = (a, b) => Math.min(alcance(R, c.x, c.y, a, b), alcance(outro, c.x, c.y, a, b));
  const a0 = ate(-ex, -ey), a1 = ate(ex, ey), alto = Math.min(ate(ey, -ex), ate(-ey, ex)), w = Math.min(c.w, 2 * (Math.min(a0, a1) - f - DOBRADICA.bochecha)), r = Math.min(c.r, alto - f - DOBRADICA.pele);
  if (!(w >= DOBRADICA.lingueta[0] - 0.02 && r >= DOBRADICA.raio[0] - 0.02)) return false;
  const q = caixaNoQuadro([R, outro], c.x, c.y, ex, ey);
  Object.assign(c, { r: r2(r), w: r2(w), a: [-r2(a0), r2(a1)], X: [r2(q[0]), r2(q[1])], Y: [r2(q[2]), r2(q[3])] });
  c.rh = c.h = c.r + f;
  return true;
}

/** A lingueta e as bochechas ficam dentro da peça, dos dois lados do corte? s: o meio de cada bochecha. */
export function cabeNaCarne(trab, geo, L, { x, y, ang, r, w, folga: f }) {
  const s = w / 2 + f + DOBRADICA.bochecha * 0.6, ex = Math.cos(ang) * s, ey = Math.sin(ang) * s;
  const cand = trianguloPerto(trab, geo, L, x, y, s + 1, r + f + PAREDE + 0.5);
  return cabemOsRaios(trab, geo, L, cand, [[x, y, r + f + PAREDE], [x + ex, y + ey, r + f], [x - ex, y - ey, r + f]]);
}

/**
 * Onde a dobradiça cabe nesta junta (o mais no meio possível), ou null. dobra: para onde a parte
 * de fora dobra ([x, y, z]); dois: para os dois lados; entrada: o lado por onde o filamento
 * entra ([x, y, z], o de dentro do boneco, que aparece menos).
 */
export function escolherDobradica(trab, geo, L, regMenos, regMais, { folga = FOLGA, dobra, dois = false, entrada = null }) {
  const { u, v } = geo.base, noPlano = (q) => [0, 1].map((k) => q.reduce((s, c, e) => s + c * [u, v][k][e], 0));
  let [dx, dy] = noPlano(dobra || [0, 0, 1]);
  const l = Math.hypot(dx, dy);
  if (l < 1e-6) { dx = 0; dy = 1; } else { dx /= l; dy /= l; }
  const ang = Math.atan2(dy, dx) - Math.PI / 2, ex = Math.cos(ang), ey = Math.sin(ang), f = folga;
  const fundo = DOBRADICA.raio[0] + f + DOBRADICA.pele, bochecha = DOBRADICA.bochecha, wMin = DOBRADICA.lingueta[0];
  let melhor = null;
  for (const R of regMenos) {
    const g = grade(R, regMais, Math.min(fundo, wMin / 2 + f + bochecha) * 0.7);
    if (!g) continue;
    const passo = Math.max(1, Math.floor(g.pts.length / 400));
    for (let i = 0; i < g.pts.length; i += passo) {
      const q = g.pts[i], ate = (x, y, a, b) => Math.min(alcance(R, x, y, a, b), alcance(q.outro, x, y, a, b));
      const a0 = ate(q.x, q.y, -ex, -ey), a1 = ate(q.x, q.y, ex, ey), y0 = ate(q.x, q.y, ey, -ex), y1 = ate(q.x, q.y, -ey, ex);
      const meio = Math.min(a0, a1), alto = Math.min(y0, y1);
      if (meio < wMin / 2 + f + bochecha || alto < fundo) continue;
      const w = Math.min(DOBRADICA.lingueta[1], Math.max(wMin, 0.36 * (a0 + a1)), 2 * (meio - f - bochecha));
      // a bochecha precisa de parede em volta do filamento
      const s = w / 2 + f + bochecha * 0.6, parede = FIO / 2 + f + 0.9;
      if ([-1, 1].some((k) => { const x = q.x + ex * s * k, y = q.y + ey * s * k; return !naRegiao(R, x, y) || !naRegiao(q.outro, x, y) || ate(x, y, ey, -ex) < parede || ate(x, y, -ey, ex) < parede; })) continue;
      const nota = Math.min(alto, DOBRADICA.raio[1] + f + DOBRADICA.pele) + 0.25 * Math.min(meio, 12) - 0.02 * Math.abs(a0 - a1) - 0.02 * Math.abs(y0 - y1);
      if (!melhor || nota > melhor.nota) melhor = { nota, q, R, a0, a1, w, alto };
    }
  }
  if (!melhor) return null;
  const { q, R, a0, a1, w, alto } = melhor;
  for (let r = Math.min(DOBRADICA.raio[1], alto - f - DOBRADICA.pele); r >= DOBRADICA.raio[0] - 1e-9; r = r > DOBRADICA.raio[0] + 0.5 ? r - 0.5 : r > DOBRADICA.raio[0] + 1e-6 ? DOBRADICA.raio[0] : 0) {
    if (!cabeNaCarne(trab, geo, L, { x: q.x, y: q.y, ang, r, w, folga: f })) continue;
    const c = caixaNoQuadro([R, q.outro], q.x, q.y, ex, ey), [px, py] = entrada ? noPlano(entrada) : [0, 0], entra = px * ex + py * ey < -1e-6 ? -1 : 1;
    const r2 = (x) => Math.round(x * 100) / 100;
    return normalizarConector({ tipo: 'dobradica', x: q.x, y: q.y, ang, r: r2(r - 0.005), w: r2(w - 0.005), a: [-r2(a0), r2(a1)], X: [r2(c[0]), r2(c[1])], Y: [r2(c[2]), r2(c[3])], dois: !!dois, entra }, f);
  }
  return null;
}

/** Os sólidos da dobradiça no lugar dela (origem e quadro do plano). guardar: para liberar depois. */
export function solidosDaDobradica(wasm, c, plano, guardar) {
  const { Manifold, CrossSection } = wasm, base = baseDoPlano(plano.n), f = c.folga, { r, w, X, Y } = c;
  const ex = Math.cos(c.ang), ey = Math.sin(c.ang), eixo = (a, b) => [0, 1, 2].map((e) => base.u[e] * a + base.v[e] * b);
  const O = [0, 1, 2].map((e) => plano.n[e] * plano.off + base.u[e] * c.x + base.v[e] * c.y), M = matrizDe(eixo(ex, ey), eixo(-ey, ex), plano.n, O);
  const x0 = X[0] - 1, x1 = X[1] + 1, noLugar = (s) => guardar(s.transform(M));
  const disco = (raio, de, ate) => guardar(guardar(guardar(Manifold.cylinder(ate - de, raio, raio, VOLTAS)).rotate([0, 90, 0])).translate([de, 0, 0]));
  // desenho em (y, z) puxado ao longo do eixo
  const puxar = (pts) => guardar(guardar(guardar(new CrossSection([pts], 'Positive')).extrude(x1 - x0)).transform(matrizDe([0, 1, 0], [0, 0, 1], [1, 0, 0], [x0, 0, 0])));
  const abre = ((c.dois ? DOBRADICA.abreDois : DOBRADICA.abre) * Math.PI) / 180;
  const setor = (s, z, raio) => { // a rampa do lado s de y, para cima (z = 1) ou para baixo
    // (passa um pouco do plano do corte: rente a ele sobraria uma película sem grossura)
    const p = [[0, 0], [s * raio, -0.3 * z]];
    for (let k = 0; k <= 6; k++) { const t = (abre * k) / 6; p.push([s * raio * Math.cos(t), z * raio * Math.sin(t)]); }
    return puxar(s * z > 0 ? p : p.reverse());
  };
  const juntar = (l) => guardar(Manifold.union(l)), alto = Math.max(Y[1], c.dois ? -Y[0] : 0) / Math.cos(abre) + 0.5;
  const lados = c.dois ? [1, -1] : [1], m = w / 2;
  const lingueta = disco(r, -m, m), bochechas = juntar([disco(r, x0, -m - f), disco(r, m + f, x1)]);
  const vaoDaLingueta = disco(r + f, -m - f, m + f), vaoDasBochechas = juntar([disco(r + f, x0, -m), disco(r + f, m, x1)]);
  const rampaDentro = juntar(lados.map((s) => setor(s, -1, alto)));
  const encosto = c.dois ? [] : [puxar([[Y[0] - 1, -0.02], [0, -0.02], [0, DOBRADICA.encosto], [Y[0] - 1, DOBRADICA.encosto]])];
  const rampaFora = juntar([...lados.map((s) => setor(s, 1, 1.3 * alto)), ...encosto]);
  const [de, ate] = furoDoEixo(c), furo = juntar([disco(FIO / 2 + f, de, ate), disco(FIO / 2 + f + DOBRADICA.livre, Math.max(de, -m - f / 2), Math.min(ate, m + f / 2))]);
  return {
    lingueta: noLugar(lingueta), bochechas: noLugar(bochechas), furo: noLugar(furo),
    tiraDeDentro: noLugar(juntar([guardar(rampaDentro.subtract(bochechas)), vaoDaLingueta])),
    tiraDeFora: noLugar(juntar([guardar(rampaFora.subtract(lingueta)), vaoDasBochechas])),
  };
}

/** O furo do eixo no quadro: [de, até]. Cego do lado contrário da entrada, onde a bochecha tem carne. */
export function furoDoEixo({ a, w, folga, entra }) {
  const perto = entra < 0 ? -a[0] : a[1], longe = entra < 0 ? a[1] : -a[0], bochecha = longe - w / 2 - folga;
  const fim = bochecha >= DOBRADICA.cego ? Math.min(longe - 1, w / 2 + folga + DOBRADICA.pega) : longe + 2;
  return entra < 0 ? [-perto - 2, fim] : [-fim, perto + 2];
}

/** O comprimento do pedaço de filamento (mm, de meio em meio). */
export function filamentoDaDobradica(c) {
  const [de, ate] = furoDoEixo(c), total = Math.min(ate, c.a[1]) - Math.max(de, c.a[0]);
  return Math.floor((total - 0.4) * 2) / 2;
}

/** A parte cuja face cortada cobre o ponto q do plano, do lado s (1: a de fora). Índice em todasAsPartes, ou −1. */
function parteNaFace(m, partes, plano, base, x, y, s) {
  const P = m.posicoes, I = m.indices, xy = new Float64Array(6);
  for (let k = 0; k < partes.length; k++) {
    const { parte } = partes[k];
    if (parte.subtipo && parte.subtipo !== 'normal_part') continue;
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      let fora = false;
      const q = [0, 1, 2].map((e) => I[t * 3 + e] * 3);
      for (let e = 0; e < 3 && !fora; e++) {
        const v = q[e];
        if (Math.abs(P[v] * plano.n[0] + P[v + 1] * plano.n[1] + P[v + 2] * plano.n[2] - plano.off) > 0.02) { fora = true; break; }
        xy[e * 2] = P[v] * base.u[0] + P[v + 1] * base.u[1] + P[v + 2] * base.u[2];
        xy[e * 2 + 1] = P[v] * base.v[0] + P[v + 1] * base.v[1] + P[v + 2] * base.v[2];
      }
      if (fora || !dentro(xy, x, y)) continue;
      const area = (xy[2] - xy[0]) * (xy[5] - xy[1]) - (xy[4] - xy[0]) * (xy[3] - xy[1]);
      if (area * s < 0) return k; // (a face da parte de fora olha para baixo, contra a normal)
    }
  }
  return -1;
}

/**
 * Faz as dobradiças nas partes já cortadas (as faces ainda lisas). conectores: os do corte, com
 * o plano de cada um; montar: montarResultado, do corte. Devolve as que não deram: [{ c, motivo }].
 */
export function fazerDobradicas(m, planos, conectores, montar) {
  const falhas = [];
  for (const c of conectores) {
    if (c.tipo !== 'dobradica') continue;
    try {
      if (!temBiblioteca('manifold')) throw new ErroBooleana('uma parte do app não carregou, sem internet na primeira vez');
      fazerUma(m, planos[c.plano], c, montar);
    } catch (e) {
      if (!(e instanceof ErroBooleana)) throw e;
      falhas.push({ c, motivo: e.message });
    }
  }
  return falhas;
}

function fazerUma(m, plano, c, montar) {
  const wasm = biblioteca('manifold'), lixo = [], guardar = (x) => { lixo.push(x); return x; };
  const partes = todasAsPartes(m), base = baseDoPlano(plano.n);
  const kFora = parteNaFace(m, partes, plano, base, c.x, c.y, 1), kDentro = parteNaFace(m, partes, plano, base, c.x, c.y, -1);
  if (kFora < 0 || kDentro < 0) throw new ErroBooleana('não achei as duas faces do corte');
  try {
    const S = solidosDaDobradica(wasm, c, plano, guardar), trab = novoTrabalho(m), ctx = criarContexto(m);
    const bb = [S.tiraDeDentro, S.tiraDeFora, S.furo].map((s) => s.boundingBox()), caixa = [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.min(...bb.map((b) => b.min[i])) : Math.max(...bb.map((b) => b.max[i - 3]))));
    const levar = (k) => {
      const w = parteEmCores(trab, ctx, k, [caixa]), entrada = paraManifold(wasm, trab, w.L, w.sel.length, { inverter: w.sinal < 0 });
      guardar(entrada.m);
      return { k, w, entrada };
    };
    const novas = new Map(), fora = levar(kFora), dentroP = levar(kDentro), n = plano.n.map((x) => x * EMENDA);
    const fazer = (de, outro, tira, entra, s) => {
      const a = guardar(de.entrada.m.subtract(tira)), b = guardar(guardar(outro.entrada.m.intersect(entra)).translate(n.map((x) => x * s)));
      const r = guardar(guardar(a.add(b)).subtract(S.furo));
      if (r.status() !== 'NoError' || r.isEmpty()) throw new ErroBooleana('a conta de sólidos falhou');
      novas.set(de.k, deVoltaDeDois(trab, limpo(wasm, de.entrada.m, r, guardar), de, outro));
    };
    fazer(fora, dentroP, S.tiraDeFora, S.lingueta, 1);
    fazer(dentroP, fora, S.tiraDeDentro, S.bochechas, -1);
    // as outras cores que encostam (incrustação): só perdem o que a junta tira
    partes.forEach(({ parte, objeto }, k) => {
      if (k === kFora || k === kDentro || (parte.subtipo && parte.subtipo !== 'normal_part') || (objeto !== partes[kFora].objeto && objeto !== partes[kDentro].objeto) || !toca(m, parte, caixa)) return;
      const p = levar(k), v = p.entrada.m.volume(), r = guardar(guardar(p.entrada.m.subtract(objeto === partes[kFora].objeto ? S.tiraDeFora : S.tiraDeDentro)).subtract(S.furo));
      if (r.volume() > v - 1e-3) return;
      if (r.isEmpty()) throw new ErroBooleana('a junta engole uma cor inteira');
      novas.set(k, deVoltaDeDois(trab, r, p, null));
    });
    const cortado = new Uint8Array(m.objetos.length);
    for (const k of novas.keys()) cortado[partes[k].indiceObjeto] = 1;
    montar(m, trab, partes.map((_, k) => (novas.has(k) ? { lado: 'ambos', menos: novas.get(k), mais: novoLado(1) } : { lado: '-' })), cortado, [], '+');
  } finally {
    for (const x of lixo) x.delete();
  }
}

/** Sem as lascas soltas que a conta deixa (o que já era solto antes fica). */
function limpo(wasm, antes, r, guardar) {
  const l = r.decompose();
  l.forEach(guardar);
  if (l.length < 2) return r;
  const a = antes.decompose();
  a.forEach(guardar);
  if (l.length <= a.length) return r;
  const total = r.volume(), ficam = l.filter((x) => x.volume() < -0.01 || x.volume() > Math.max(1, 0.005 * total));
  return ficam.length === l.length || !ficam.length ? r : guardar(wasm.Manifold.compose(ficam));
}

function toca(m, parte, c) {
  const P = m.posicoes, I = m.indices, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = parte.primeiroTriangulo * 3; i < (parte.primeiroTriangulo + parte.numTriangulos) * 3; i++) for (let e = 0; e < 3; e++) { const x = P[I[i] * 3 + e]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
  return [0, 1, 2].every((e) => lo[e] <= c[e + 3] && hi[e] >= c[e]);
}

/**
 * O sólido pronto → triângulos do trabalho: o que não mudou volta com a pintura inteira, o pedaço
 * cortado leva a cor de onde veio (desta parte ou da outra) e a face nova sai na cor da parte.
 */
function deVoltaDeDois(trab, res, de, outro) {
  const out = res.getMesh(), np = out.numProp, V = out.vertProperties, T = out.triVerts, { entrada, w } = de;
  const ids = new Int32Array(V.length / np), usados = new Set(), lado = novoLado(T.length / 3);
  for (let k = 0; k < ids.length; k++) {
    const ja = entrada.chaves.get(`${V[k * np]},${V[k * np + 1]},${V[k * np + 2]}`);
    if (ja !== undefined && !usados.has(ja)) { ids[k] = ja; usados.add(ja); } else ids[k] = criarVertice(trab, V[k * np], V[k * np + 1], V[k * np + 2], false);
  }
  const run = out.runOriginalID, ri = out.runIndex;
  for (let r = 0; r < run.length; r++) {
    const fonte = run[r] === entrada.id0 ? de : outro && run[r] === outro.entrada.id0 ? outro : null;
    for (let t = ri[r] / 3; t < ri[r + 1] / 3; t++) {
      const a = ids[T[t * 3]];
      let b = ids[T[t * 3 + 1]], c = ids[T[t * 3 + 2]];
      if (entrada.inverter) { const x = b; b = c; c = x; }
      const i = fonte && out.faceID ? out.faceID[t] : -1;
      if (i < 0 || i >= fonte.entrada.n) { lado.push(a, b, c, -1, 0); continue; }
      const cor = () => corDoTriangulo(trab.malha, fonte.w, i);
      if (fonte !== de) { lado.push(a, b, c, -1, cor() || fonte.w.fil); continue; }
      const L = entrada.T, tem = (x) => x === L[i * 3] || x === L[i * 3 + 1] || x === L[i * 3 + 2];
      if (w.orig[i] >= 0 && tem(a) && tem(b) && tem(c)) lado.push(a, b, c, w.orig[i], 0);
      else lado.push(a, b, c, -1, cor());
    }
  }
  return lado;
}
