// Alisar a linha do corte (etapa 1.11c3), escrito do zero. Usado pelo "Recortar pela cor".
//
// A linha onde a cor muda segue cada pontinho da pintura (escadinha, dentes). Antes de
// recortar, ela é trocada por uma linha lisa:
//   - "alisar": a linha anda sobre a pele da peça, alisada (cada ponto vai para o meio
//     dos vizinhos e volta para a pele), sem sair de uma faixa em volta da linha
//     original (padrão 1,5 mm);
//   - "reto": a linha vira o encontro da pele com um plano (o que melhor passa pela
//     linha original), se ele couber na faixa; senão, alisa.
// A pintura acompanha a linha nova: os triângulos perto da linha são pintados de novo
// (pintura fina do Bambu) com a cor da peça de um lado e a do corpo do outro. Depois o
// recorte segue essa pintura e fecha o corte com a mesma membrana nas duas peças: a face
// de encaixe sai lisa (plana, quando a linha cabe num plano).

import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { corSimples, parteEspelhada, atualizarResumo } from '../../base/pintura.js';
import { pedacos, pintarPorRegiao } from '../../base/io/pintura-bambu.js';
import { vizinhanca, INTEIRO, MENOS, criarContexto } from '../nucleo/selecao.js';
import { GradeDeTriangulos } from '../nucleo/membrana.js';
import { novoTrabalho, triangulosDaParte, regioes, lacos, pontosDoLaco } from './recortar.js';

export const LINHAS = ['alisar', 'reto', 'seguir'];
export const FAIXA_PADRAO = 1.5;
export const FAIXA_MIN = 0.3;
export const FAIXA_MAX = 5;
const PASSO = 0.25; // mm entre os pontos da linha alisada
const DETALHE = 0.12; // mm: tamanho do menor pedaço da pintura nova
const BEIRADA = 30; // graus: abaixo disso, a face de encaixe encosta inclinada demais na pele
const CURVA = 2; // mm: a linha alisada que sai mais que isso de um plano dá face curva

/**
 * Troca a linha da seleção por uma linha lisa (muda a pintura da malha).
 * Devolve { mascara (nova), avisos, linhas: [{ antes, depois }] (Float32Array em pares
 * de pontos, para mostrar), alisadas, retas, puladas }.
 */
export function alisarLinhaDaSelecao(malha, mascara, { modo = 'alisar', faixa = FAIXA_PADRAO } = {}) {
  if (!['alisar', 'reto'].includes(modo)) throw new Error(`Jeito da linha desconhecido: ${modo}`);
  if (!(faixa >= FAIXA_MIN - 1e-9 && faixa <= FAIXA_MAX + 1e-9)) throw new Error('A faixa da linha vai de 0,3 a 5 mm.');
  const ctx = criarContexto(malha);
  const partes = todasAsPartes(malha);
  const trab = novoTrabalho(malha);
  const nova = mascara.slice();
  const codigosNovos = new Map(); // triângulo -> códigos da pintura nova
  const avisos = [], linhas = [];
  let alisadas = 0, retas = 0, puladas = 0, semCor = 0, foraDoPlano = 0;
  const beiradas = [], curvas = [];

  partes.forEach(({ parte, objeto }, k) => {
    if (parte.subtipo && parte.subtipo !== 'normal_part') return;
    const t0 = parte.primeiroTriangulo, t1 = t0 + parte.numTriangulos;
    let algum = false, todos = true;
    for (let t = t0; t < t1; t++) { if (mascara[t]) algum = true; if (mascara[t] !== INTEIRO) todos = false; }
    if (!algum || todos) return;
    // linha original (com os pedaços da pintura fina), como o recorte vê
    let w, lista;
    try {
      w = triangulosDaParte(trab, ctx, mascara, k);
      const viz = vizinhanca({ posicoes: { length: (trab.nV0 + trab.novos.tamanho / 3) * 3 }, indices: w.L });
      for (let i = 0; i < viz.length; i++) if (viz[i] < 0) return; // malha aberta: o recorte explica
      const { comp } = regioes(viz, w.sel);
      lista = lacos(w.L, viz, w.sel, comp);
    } catch {
      return; // malha estranha perto do corte: o recorte explica
    }
    const fil = filamentoDaParte(parte, objeto);
    const espelhada = parteEspelhada(objeto, parte);
    const cor = malha.pinturaCor;
    const corDoTrabalho = (tw) => {
      const o = w.orig[tw];
      let e = o >= 0 ? (cor ? corSimples(cor, o) : 0) : w.est[tw];
      if (e < 0) e = 0;
      return e > 0 ? e : fil;
    };
    // lado de cada aresta da linha: aresta (a, b) no triângulo selecionado, (b, a) no de fora
    const M = trab.nV0 + trab.novos.tamanho / 3 + 1;
    const triDaAresta = new Map();
    for (let t = 0; t < w.sel.length; t++) {
      for (let e = 0; e < 3; e++) triDaAresta.set(w.L[t * 3 + e] * M + w.L[t * 3 + ((e + 1) % 3)], t);
    }
    const pos = (v) => [coordDe(trab, v, 0), coordDe(trab, v, 1), coordDe(trab, v, 2)];
    const superficie = new Perto(malha.posicoes, malha.indices.subarray(t0 * 3, t1 * 3));
    const dadosDosLacos = [];

    for (const l of lista) {
      const n = l.ids.length;
      const pts = pontosDoLaco(trab, l);
      let perimetro = 0;
      for (let i = 0; i < n; i++) perimetro += dist(pts, i, pts, (i + 1) % n);
      if (perimetro < 4 * faixa || n < 6) { puladas++; continue; } // laço pequeno (olho, pinta): fica
      // cores dos dois lados (pelo comprimento)
      const peso = [new Map(), new Map()];
      const amostras = [];
      for (let i = 0; i < n; i++) {
        const a = l.ids[i], b = l.ids[(i + 1) % n];
        const len = dist(pts, i, pts, (i + 1) % n);
        const ts = triDaAresta.get(a * M + b), tf = triDaAresta.get(b * M + a);
        if (ts !== undefined) { const c = corDoTrabalho(ts); peso[0].set(c, (peso[0].get(c) || 0) + len); amostras.push([ts, 1]); }
        if (tf !== undefined) { const c = corDoTrabalho(tf); peso[1].set(c, (peso[1].get(c) || 0) + len); amostras.push([tf, -1]); }
      }
      const maior = (m) => [...m].reduce((x, y) => (y[1] > x[1] ? y : x), [0, -1])[0];
      const filPeca = maior(peso[0]), filCorpo = maior(peso[1]);
      if (!filPeca || !filCorpo || filPeca === filCorpo) { semCor++; continue; }

      // linha de pontos com o mesmo espaço
      const passo = Math.min(PASSO, perimetro / 40);
      const Q0 = reamostrar(pts, passo);
      let jeito = modo, plano = null, Q = null;
      if (jeito === 'reto') {
        plano = planoQuePassa(Q0);
        if (plano.desvio > faixa) { jeito = 'alisar'; foraDoPlano++; plano = null; }
        else Q = linhaNoPlano(Q0, plano, superficie);
      }
      if (jeito === 'alisar') Q = alisarSobreAPele(Q0, superficie, faixa, passo);
      const celula = Math.max(0.25, faixa / 3);
      const gradeQ0 = new GradeDeSegmentos(Q0, celula);
      const gradeQ = jeito === 'alisar' ? new GradeDeSegmentos(Q, celula) : null;
      if (gradeQ) gradeQ.alcance = faixa * 3 + 1;
      const lado = (p, nrm) => (plano
        ? (p[0] - plano.c[0]) * plano.n[0] + (p[1] - plano.c[1]) * plano.n[1] + (p[2] - plano.c[2]) * plano.n[2]
        : gradeQ.lado(p, nrm));
      // de que lado é "dentro" (a peça): pelos triângulos dos dois lados da linha de antes
      let voto = 0;
      for (const [tw, s] of amostras) {
        const a = pos(w.L[tw * 3]), b = pos(w.L[tw * 3 + 1]), c = pos(w.L[tw * 3 + 2]);
        const centro = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
        const v = lado(centro, normalDe(a, b, c));
        if (v !== 0) voto += Math.sign(v) * s;
      }
      if (Math.abs(voto) < amostras.length * 0.2) { puladas++; continue; } // não deu para saber o lado
      const sigma = Math.sign(voto);
      dadosDosLacos.push({ gradeQ0, dentro: (p, nrm) => sigma * lado(p, nrm) > 0, filPeca, filCorpo });
      if (jeito === 'reto') retas++; else alisadas++;
      linhas.push({ antes: segmentos(Q0), depois: segmentos(Q) });
      // a face de encaixe: plana? encosta muito inclinada na pele (beirada fina)?
      const pl = plano || planoQuePassa(Q);
      if (pl.desvio > CURVA) curvas.push(nomeDe(parte, objeto, partes));
      let fino = 0, total = 0;
      for (let i = 0; i < Q.length / 3; i++) {
        const t = superficie.mais(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]);
        if (t < 0) continue;
        const I = superficie.tris;
        const nS = normalDe(ponto(malha.posicoes, I[t * 3]), ponto(malha.posicoes, I[t * 3 + 1]), ponto(malha.posicoes, I[t * 3 + 2]));
        const l2 = Math.hypot(nS[0], nS[1], nS[2]);
        if (!(l2 > 0)) continue;
        const cos = Math.abs((nS[0] * pl.n[0] + nS[1] * pl.n[1] + nS[2] * pl.n[2]) / l2);
        total++;
        if ((Math.acos(Math.min(1, cos)) * 180) / Math.PI < BEIRADA) fino++;
      }
      if (total && fino / total > 0.15) beiradas.push(nomeDe(parte, objeto, partes));
    }
    if (!dadosDosLacos.length) return;

    // pinta de novo os triângulos perto da linha de antes
    const P = malha.posicoes, I = malha.indices;
    const raio = faixa * 1.25;
    // pontos repetidos na mesma posição (onde a pele encosta nela mesma): o recorte junta
    // os pontos novos pela posição, e ali juntaria pontos de pedaços que não se ligam;
    // esses triângulos ficam com a pintura de antes
    const repetidos = pontosRepetidos(P, I, t0, t1);
    for (let t = t0; t < t1; t++) {
      if (repetidos.has(I[t * 3]) || repetidos.has(I[t * 3 + 1]) || repetidos.has(I[t * 3 + 2])) continue;
      const a = ponto(P, I[t * 3]), b = ponto(P, I[t * 3 + 1]), c = ponto(P, I[t * 3 + 2]);
      const centro = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      const r = Math.max(dist3(centro, a), dist3(centro, b), dist3(centro, c));
      let perto = false;
      const ate = raio + r;
      for (const d of dadosDosLacos) if (d.gradeQ0.temPerto(centro, ate)) { perto = true; break; }
      if (!perto) continue;
      const nrm = normalDe(a, b, c);
      const antiga = corAntiga(malha, t, espelhada, a, b, c);
      const v = mascara[t];
      const dentroAntes = (ef) => (v === INTEIRO ? true : v === 0 ? false : v < MENOS ? ef === v : ef !== v - MENOS);
      let mudou = false;
      const corDe = (x, y, z) => {
        const p = [x, y, z];
        const es = antiga(p);
        let melhor = null, dMelhor = raio;
        for (const d of dadosDosLacos) {
          const dd = d.gradeQ0.distancia(p, dMelhor);
          if (dd <= dMelhor) { dMelhor = dd; melhor = d; }
        }
        if (!melhor) return es;
        const ef = es > 0 ? es : fil;
        const agora = melhor.dentro(p, nrm);
        if (agora === dentroAntes(ef)) return es;
        mudou = true;
        const alvo = agora ? melhor.filPeca : melhor.filCorpo;
        return alvo === fil ? 0 : alvo;
      };
      const maiorLado = Math.max(dist3(a, b), dist3(b, c), dist3(c, a));
      const prof = Math.max(1, Math.min(6, Math.ceil(Math.log2(maiorLado / DETALHE))));
      const [fa, fb, fc] = espelhada ? [a, c, b] : [a, b, c];
      const codigos = pintarPorRegiao(fa, fb, fc, corDe, prof);
      if (!mudou) continue;
      codigosNovos.set(t, codigos);
      // na seleção nova, o pedaço da cor da peça
      let filPeca = dadosDosLacos[0].filPeca;
      if (dadosDosLacos.length > 1) {
        // (só os laços perto contam: procurar longe varria a grade inteira, minutos no cartoon boy)
        let dm = raio + r;
        for (const d of dadosDosLacos) { const dd = d.gradeQ0.distancia(centro, dm); if (dd <= dm) { dm = dd; filPeca = d.filPeca; } }
      }
      // triângulo de uma cor só: inteiro dentro ou fora (o recorte divide os vizinhos em
      // leque e, nesses, qualquer código conta como "selecionado")
      const uma = umaCor(codigos);
      if (uma === null) nova[t] = filPeca;
      else nova[t] = (uma > 0 ? uma : fil) === filPeca ? INTEIRO : 0;
    }
  });

  if (codigosNovos.size) {
    const cor = malha.pinturaCor;
    const nT = malha.indices.length / 3;
    let total = 0;
    for (let t = 0; t < nT; t++) total += codigosNovos.has(t) ? codigosNovos.get(t).length : cor ? cor.inicio[t + 1] - cor.inicio[t] : 0;
    const codigos = new Uint8Array(total), inicio = new Uint32Array(nT + 1);
    let o = 0;
    for (let t = 0; t < nT; t++) {
      inicio[t] = o;
      if (codigosNovos.has(t)) { const c = codigosNovos.get(t); for (let i = 0; i < c.length; i++) codigos[o++] = c[i]; }
      else if (cor) { codigos.set(cor.codigos.subarray(cor.inicio[t], cor.inicio[t + 1]), o); o += cor.inicio[t + 1] - cor.inicio[t]; }
    }
    inicio[nT] = o;
    malha.pinturaCor = { codigos, inicio, resumo: null };
    atualizarResumo(malha);
  }
  if (semCor) avisos.push(`${semCor === 1 ? 'Uma linha' : `${semCor} linhas`} do corte não separa${semCor === 1 ? '' : 'm'} duas cores (seleção pelo laço numa cor só): ficou como estava. Para alisar, pinte antes a região.`);
  if (foraDoPlano) avisos.push(`A linha não cabe num plano sem sair ${String(faixa).replace('.', ',')} mm da cor: foi alisada em vez de reta.`);
  for (const nome of new Set(beiradas)) avisos.push(`Em "${nome}" a face de encaixe encosta muito inclinada na pele: a beirada fica fina e quebra fácil. Tente a linha "Reta" ou mude a seleção.`);
  for (const nome of new Set(curvas)) avisos.push(`Em "${nome}" a linha não fica num plano: a face de encaixe sai curva. Confira se a peça entra sem prender.`);
  return { mascara: nova, avisos, linhas, alisadas, retas, puladas, repintados: codigosNovos.size };
}

// ---------------------------------------------------------------------------

const coordDe = (trab, v, e) => (v < trab.nV0 ? trab.P0[v * 3 + e] : trab.novos.dados[(v - trab.nV0) * 3 + e]);
const ponto = (P, v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
const dist = (A, i, B, j) => Math.hypot(A[i * 3] - B[j * 3], A[i * 3 + 1] - B[j * 3 + 1], A[i * 3 + 2] - B[j * 3 + 2]);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function normalDe(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

/** Pontos da parte que estão na mesma posição de outro ponto. */
function pontosRepetidos(P, I, t0, t1) {
  const primeiro = new Map(), r = new Set();
  for (let i = t0 * 3; i < t1 * 3; i++) {
    const v = I[i];
    const k = `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`;
    const w = primeiro.get(k);
    if (w === undefined) primeiro.set(k, v);
    else if (w !== v) { r.add(v); r.add(w); }
  }
  return r;
}

/** Estado da pintura quando os códigos são de uma cor só (0 = a da parte), senão null. */
function umaCor(codigos) {
  if (!codigos.length) return 0;
  const c = Uint8Array.from(codigos);
  const e = corSimples({ codigos: c, inicio: Uint32Array.of(0, c.length) }, 0);
  return e >= 0 ? e : null;
}

function nomeDe(parte, objeto, partes) {
  const doObjeto = partes.filter((x) => x.objeto === objeto).length;
  return doObjeto > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
}

/** Cor antiga (estado; 0 = a da parte) num ponto do triângulo t. */
function corAntiga(malha, t, espelhada, a, b, c) {
  const cor = malha.pinturaCor;
  if (!cor) return () => 0;
  const e = corSimples(cor, t);
  if (e >= 0) return () => e;
  if (e === -2) return () => 0;
  const [fa, fb, fc] = espelhada ? [a, c, b] : [a, b, c];
  const folhas = [];
  pedacos(cor.codigos, cor.inicio[t], cor.inicio[t + 1], fa, fb, fc, (es, x0, y0, z0, x1, y1, z1, x2, y2, z2) => folhas.push([es, x0, y0, z0, x1, y1, z1, x2, y2, z2]));
  return (p) => {
    let melhor = -Infinity, estado = 0;
    for (const f of folhas) {
      const m = minimoBaricentrico(p, f);
      if (m > melhor) { melhor = m; estado = f[0]; }
    }
    return estado;
  };
}

function minimoBaricentrico(p, f) {
  const [, ax, ay, az, bx, by, bz, cx, cy, cz] = f;
  const v0x = bx - ax, v0y = by - ay, v0z = bz - az, v1x = cx - ax, v1y = cy - ay, v1z = cz - az;
  const v2x = p[0] - ax, v2y = p[1] - ay, v2z = p[2] - az;
  const d00 = v0x * v0x + v0y * v0y + v0z * v0z, d01 = v0x * v1x + v0y * v1y + v0z * v1z, d11 = v1x * v1x + v1y * v1y + v1z * v1z;
  const d20 = v2x * v0x + v2y * v0y + v2z * v0z, d21 = v2x * v1x + v2y * v1y + v2z * v1z;
  const den = d00 * d11 - d01 * d01;
  if (!(Math.abs(den) > 1e-30)) return -Infinity;
  const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
  return Math.min(1 - v - w, v, w);
}

/** Laço fechado com pontos no mesmo espaço (≈ passo). */
function reamostrar(pts, passo) {
  const n = pts.length / 3;
  const acum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) acum[i + 1] = acum[i] + dist(pts, i, pts, (i + 1) % n);
  const total = acum[n];
  const m = Math.max(8, Math.round(total / passo));
  const Q = new Float64Array(m * 3);
  let j = 0;
  for (let k = 0; k < m; k++) {
    const s = (k * total) / m;
    while (j < n - 1 && acum[j + 1] < s) j++;
    const len = acum[j + 1] - acum[j];
    const f = len > 0 ? (s - acum[j]) / len : 0;
    const a = j * 3, b = ((j + 1) % n) * 3;
    for (let e = 0; e < 3; e++) Q[k * 3 + e] = pts[a + e] + (pts[b + e] - pts[a + e]) * f;
  }
  return Q;
}

/** Plano que melhor passa pelos pontos: { c, n, desvio (maior distância) }. */
function planoQuePassa(Q) {
  const m = Q.length / 3;
  const c = [0, 0, 0];
  for (let i = 0; i < m; i++) for (let e = 0; e < 3; e++) c[e] += Q[i * 3 + e] / m;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < m; i++) {
    const d = [Q[i * 3] - c[0], Q[i * 3 + 1] - c[1], Q[i * 3 + 2] - c[2]];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b];
  }
  const n = menorAutovetor(C);
  let desvio = 0;
  for (let i = 0; i < m; i++) desvio = Math.max(desvio, Math.abs((Q[i * 3] - c[0]) * n[0] + (Q[i * 3 + 1] - c[1]) * n[1] + (Q[i * 3 + 2] - c[2]) * n[2]));
  return { c, n, desvio };
}

/** Autovetor do menor autovalor de uma matriz 3×3 simétrica (Jacobi). */
function menorAutovetor(A0) {
  const A = A0.map((l) => l.slice());
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 50; it++) {
    let p = 0, q = 1;
    if (Math.abs(A[0][2]) > Math.abs(A[p][q])) { p = 0; q = 2; }
    if (Math.abs(A[1][2]) > Math.abs(A[p][q])) { p = 1; q = 2; }
    if (Math.abs(A[p][q]) < 1e-14) break;
    const th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
    const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
    const co = 1 / Math.sqrt(t * t + 1), s = t * co;
    for (let k = 0; k < 3; k++) {
      const akp = A[k][p], akq = A[k][q];
      A[k][p] = co * akp - s * akq; A[k][q] = s * akp + co * akq;
    }
    for (let k = 0; k < 3; k++) {
      const apk = A[p][k], aqk = A[q][k];
      A[p][k] = co * apk - s * aqk; A[q][k] = s * apk + co * aqk;
    }
    for (let k = 0; k < 3; k++) {
      const vkp = V[k][p], vkq = V[k][q];
      V[k][p] = co * vkp - s * vkq; V[k][q] = s * vkp + co * vkq;
    }
  }
  let i = 0;
  if (A[1][1] < A[i][i]) i = 1;
  if (A[2][2] < A[i][i]) i = 2;
  const n = [V[0][i], V[1][i], V[2][i]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** A linha no plano: cada ponto vai para o plano e volta para a pele (algumas vezes). */
function linhaNoPlano(Q0, pl, superficie) {
  const Q = Q0.slice();
  const p = [0, 0, 0];
  for (let i = 0; i < Q.length; i += 3) {
    for (let it = 0; it < 6; it++) {
      const d = (Q[i] - pl.c[0]) * pl.n[0] + (Q[i + 1] - pl.c[1]) * pl.n[1] + (Q[i + 2] - pl.c[2]) * pl.n[2];
      p[0] = Q[i] - d * pl.n[0]; p[1] = Q[i + 1] - d * pl.n[1]; p[2] = Q[i + 2] - d * pl.n[2];
      const q = superficie.projetar(p);
      if (!q) break;
      Q[i] = q[0]; Q[i + 1] = q[1]; Q[i + 2] = q[2];
    }
  }
  return Q;
}

/**
 * Alisa o laço sobre a pele: cada ponto vai para o meio dos vizinhos (muitas vezes),
 * volta para a pele e não sai mais que "faixa" do ponto de antes (é isso que impede o
 * laço de encolher; um laço em volta da perna volta para a pele a cada passo).
 */
function alisarSobreAPele(Q0, superficie, faixa, passo) {
  const m = Q0.length / 3;
  const Q = Q0.slice(), novo = new Float64Array(Q.length);
  const voltas = Math.min(400, Math.ceil(2 * (faixa / passo) ** 2));
  for (let it = 0; it < voltas; it++) {
    for (let i = 0; i < m; i++) {
      const a = ((i + m - 1) % m) * 3, b = ((i + 1) % m) * 3, c = i * 3;
      for (let e = 0; e < 3; e++) novo[c + e] = Q[c + e] + 0.5 * ((Q[a + e] + Q[b + e]) / 2 - Q[c + e]);
    }
    Q.set(novo);
    if (it % 3 === 2) prenderNaPele(Q, Q0, superficie, faixa);
  }
  prenderNaPele(Q, Q0, superficie, faixa);
  return Q;
}

function prenderNaPele(Q, Q0, superficie, faixa) {
  // o laço não encolhe: o tamanho médio (distância ao centro) volta a ser o de antes
  const m = Q.length / 3;
  const c = [0, 0, 0], c0 = [0, 0, 0];
  for (let i = 0; i < Q.length; i += 3) for (let e = 0; e < 3; e++) { c[e] += Q[i + e] / m; c0[e] += Q0[i + e] / m; }
  let r = 0, r0 = 0;
  for (let i = 0; i < Q.length; i += 3) {
    r += Math.hypot(Q[i] - c[0], Q[i + 1] - c[1], Q[i + 2] - c[2]);
    r0 += Math.hypot(Q0[i] - c0[0], Q0[i + 1] - c0[1], Q0[i + 2] - c0[2]);
  }
  if (r > 0) {
    const f = r0 / r;
    for (let i = 0; i < Q.length; i += 3) for (let e = 0; e < 3; e++) Q[i + e] = c[e] + (Q[i + e] - c[e]) * f;
  }
  const p = [0, 0, 0];
  for (let i = 0; i < Q.length; i += 3) {
    let dx = Q[i] - Q0[i], dy = Q[i + 1] - Q0[i + 1], dz = Q[i + 2] - Q0[i + 2];
    const d = Math.hypot(dx, dy, dz);
    if (d > faixa) { const f = faixa / d; dx *= f; dy *= f; dz *= f; }
    p[0] = Q0[i] + dx; p[1] = Q0[i + 1] + dy; p[2] = Q0[i + 2] + dz;
    const q = superficie.projetar(p);
    if (q) { Q[i] = q[0]; Q[i + 1] = q[1]; Q[i + 2] = q[2]; } else { Q[i] = p[0]; Q[i + 1] = p[1]; Q[i + 2] = p[2]; }
  }
}

/** Chave numérica de uma célula da grade (até ±65 mil células em cada eixo). */
const chaveCelula = (x, y, z) => ((x + 65536) * 131072 + (y + 65536)) * 131072 + (z + 65536);

/** Pares de pontos (para LineSegments) de um laço fechado. */
function segmentos(Q) {
  const m = Q.length / 3;
  const out = new Float32Array(m * 6);
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    for (let e = 0; e < 3; e++) { out[i * 6 + e] = Q[i * 3 + e]; out[i * 6 + 3 + e] = Q[j * 3 + e]; }
  }
  return out;
}

/** Pele da parte: o triângulo e o ponto mais perto. */
class Perto {
  constructor(V, tris) {
    this.V = V;
    this.tris = tris;
    let soma = 0;
    const n = Math.min(tris.length / 3, 2000);
    for (let t = 0; t < n; t++) soma += Math.hypot(V[tris[t * 3] * 3] - V[tris[t * 3 + 1] * 3], V[tris[t * 3] * 3 + 1] - V[tris[t * 3 + 1] * 3 + 1], V[tris[t * 3] * 3 + 2] - V[tris[t * 3 + 1] * 3 + 2]);
    this.r0 = Math.max(0.1, n ? (2 * soma) / n : 1);
    this.grade = new GradeDeTriangulos(tris, (v, e) => V[v * 3 + e], { celula: this.r0, maxCelulas: 4e6 });
  }

  mais(x, y, z) {
    const r = this.projetarCom([x, y, z]);
    return r ? r.t : -1;
  }

  projetar(p) {
    const r = this.projetarCom(p);
    return r ? r.q : null;
  }

  projetarCom(p) {
    const { V, tris } = this;
    for (let r = this.r0, volta = 0; volta < 6; r *= 2.5, volta++) {
      let melhor = r * r, achou = -1, q = null;
      this.grade.perto(p[0], p[1], p[2], r, (t) => {
        const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, c = tris[t * 3 + 2] * 3;
        const x = pontoMaisPerto(p, V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2]);
        const d = (x[0] - p[0]) ** 2 + (x[1] - p[1]) ** 2 + (x[2] - p[2]) ** 2;
        if (d <= melhor) { melhor = d; achou = t; q = x; }
      });
      if (achou >= 0) return { t: achou, q };
    }
    return null;
  }
}

/** Ponto do triângulo mais perto de p. */
function pontoMaisPerto(p, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = p[0] - ax, apy = p[1] - ay, apz = p[2] - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return [ax, ay, az];
  const bpx = p[0] - bx, bpy = p[1] - by, bpz = p[2] - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return [bx, by, bz];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [ax + v * abx, ay + v * aby, az + v * abz]; }
  const cpx = p[0] - cx, cpy = p[1] - cy, cpz = p[2] - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return [cx, cy, cz];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [ax + w * acx, ay + w * acy, az + w * acz]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [bx + w * (cx - bx), by + w * (cy - by), bz + w * (cz - bz)];
  }
  const den = 1 / (va + vb + vc);
  const v = vb * den, w = vc * den;
  return [ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w];
}

/** Laço fechado em grade: distância até a linha e de que lado da linha está um ponto. */
class GradeDeSegmentos {
  constructor(Q, celula) {
    this.Q = Q;
    this.m = Q.length / 3;
    this.cel = celula;
    this.mapa = new Map();
    this.visto = new Int32Array(this.m);
    this.vez = 0;
    this.lo = [Infinity, Infinity, Infinity];
    this.hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < Q.length; i += 3) for (let e = 0; e < 3; e++) { this.lo[e] = Math.min(this.lo[e], Q[i + e]); this.hi[e] = Math.max(this.hi[e], Q[i + e]); }
    for (let i = 0; i < this.m; i++) {
      const j = (i + 1) % this.m;
      const lo = [0, 1, 2].map((e) => Math.floor(Math.min(Q[i * 3 + e], Q[j * 3 + e]) / celula));
      const hi = [0, 1, 2].map((e) => Math.floor(Math.max(Q[i * 3 + e], Q[j * 3 + e]) / celula));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
        const k = chaveCelula(x, y, z);
        let l = this.mapa.get(k);
        if (!l) { l = []; this.mapa.set(k, l); }
        l.push(i);
      }
    }
  }

  /** Segmento mais perto (até "ate" mm): { i, q, d } ou null. Procura em anéis crescentes. */
  maisPerto(p, ate) {
    const { cel, lo, hi } = this;
    // longe da caixa da linha: nada perto
    for (let e = 0; e < 3; e++) if (p[e] < lo[e] - ate || p[e] > hi[e] + ate) return null;
    const cx = Math.floor(p[0] / cel), cy = Math.floor(p[1] / cel), cz = Math.floor(p[2] / cel);
    // sem limite: até cobrir a caixa da linha inteira
    const longe = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) + Math.max(Math.abs(p[0] - lo[0]), Math.abs(p[1] - lo[1]), Math.abs(p[2] - lo[2]));
    const rMax = Math.ceil(Math.min(ate, longe) / cel) + 1;
    this.vez++;
    let melhor = null, dm = ate * ate;
    let feito = -1; // anel já visto
    for (let r = 1; ; r = Math.min(rMax, r * 2)) {
      for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) for (let z = cz - r; z <= cz + r; z++) {
        // as células do miolo já foram vistas na volta anterior
        if (Math.abs(x - cx) <= feito && Math.abs(y - cy) <= feito && Math.abs(z - cz) <= feito) continue;
        const l = this.mapa.get(chaveCelula(x, y, z));
        if (!l) continue;
        for (const i of l) {
          if (this.visto[i] === this.vez) continue;
          this.visto[i] = this.vez;
          const d = this.distancia2(p, i);
          if (d.d2 <= dm) { dm = d.d2; melhor = { i, q: d.q, d: Math.sqrt(d.d2) }; }
        }
      }
      feito = r;
      // achou mais perto que o raio já coberto: é o mais perto de todos
      if ((melhor && melhor.d <= r * cel) || r >= rMax) return melhor;
    }
  }

  distancia2(p, i) {
    const { Q, m } = this;
    const j = (i + 1) % m;
    const ax = Q[i * 3], ay = Q[i * 3 + 1], az = Q[i * 3 + 2];
    const dx = Q[j * 3] - ax, dy = Q[j * 3 + 1] - ay, dz = Q[j * 3 + 2] - az;
    const l2 = dx * dx + dy * dy + dz * dz;
    let f = l2 > 0 ? ((p[0] - ax) * dx + (p[1] - ay) * dy + (p[2] - az) * dz) / l2 : 0;
    f = Math.max(0, Math.min(1, f));
    const q = [ax + f * dx, ay + f * dy, az + f * dz];
    return { q, d2: (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 };
  }

  /**
   * Há linha a menos de "ate" mm? Responde rápido pelo grosso (células de "ate" mm) antes
   * da conta fina: a maior parte da pele está longe da linha.
   */
  temPerto(p, ate) {
    if (!this.grosso) {
      const C = Math.max(1, ate);
      const g = new Set();
      const { Q, m } = this;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        const lo = [0, 1, 2].map((e) => Math.floor(Math.min(Q[i * 3 + e], Q[j * 3 + e]) / C));
        const hi = [0, 1, 2].map((e) => Math.floor(Math.max(Q[i * 3 + e], Q[j * 3 + e]) / C));
        for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) g.add(chaveCelula(x, y, z));
      }
      this.grosso = { C, g };
    }
    const { C, g } = this.grosso;
    const k = Math.ceil(ate / C);
    const cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C), cz = Math.floor(p[2] / C);
    for (let x = cx - k; x <= cx + k; x++) for (let y = cy - k; y <= cy + k; y++) for (let z = cz - k; z <= cz + k; z++) if (g.has(chaveCelula(x, y, z))) return this.distancia(p, ate) <= ate;
    return false;
  }

  distancia(p, ate) {
    const r = this.maisPerto(p, ate);
    return r ? r.d : Infinity;
  }

  /** Lado do ponto (sinal): (tangente × normal da pele) · (p − q). Muito longe: 0. */
  lado(p, nrm) {
    const r = this.maisPerto(p, this.alcance);
    if (!r) return 0;
    const { Q, m } = this;
    // tangente média em volta do ponto mais perto (mais estável nas curvas)
    const i0 = (r.i + m - 1) % m, i2 = (r.i + 2) % m;
    const tx = Q[i2 * 3] - Q[i0 * 3], ty = Q[i2 * 3 + 1] - Q[i0 * 3 + 1], tz = Q[i2 * 3 + 2] - Q[i0 * 3 + 2];
    const sx = ty * nrm[2] - tz * nrm[1], sy = tz * nrm[0] - tx * nrm[2], sz = tx * nrm[1] - ty * nrm[0];
    return sx * (p[0] - r.q[0]) + sy * (p[1] - r.q[1]) + sz * (p[2] - r.q[2]);
  }
}
