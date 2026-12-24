// Cabeças trocáveis (etapa 7.3): o pescoço de bola de um boneco dividido e o "lugar padrão"
// de uma cabeça guardada, sem tela e sem mudar a malha.
//
// Lugar padrão: o centro do encaixe na origem, a face do pescoço em z = 0 e a cabeça para
// cima. Do boneco para lá é só um giro (o menor que deixa o pescoço em pé), então a frente da
// cabeça continua para a frente quando ela vai para outro boneco.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { baseDoPlano } from './membrana.js';
import { gruposDeMontagem, voltaParaMontagem } from './montagem.js';

export const TAMANHO_CABECA = Object.freeze([0.25, 4]); // quanto a cabeça pode mudar de tamanho
const GRAU = Math.PI / 180;

const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruzar = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const aplicarGiro = (R, p) => R.map((l) => escalar(l, p));
export const transposta = (R) => [0, 1, 2].map((i) => [R[0][i], R[1][i], R[2][i]]);
export const compor = (A, B) => { const C = transposta(B); return A.map((l) => C.map((c) => escalar(l, c))); };

/** O menor giro que leva o vetor unitário n para +z (linhas da matriz). */
export function giroParaCima(n) {
  const v = cruzar(n, [0, 0, 1]), c = n[2];
  if (c < -0.999999) return [[1, 0, 0], [0, -1, 0], [0, 0, -1]];
  const k = 1 / (1 + c);
  return [
    [c + k * v[0] * v[0], k * v[0] * v[1] - v[2], k * v[0] * v[2] + v[1]],
    [k * v[0] * v[1] + v[2], c + k * v[1] * v[1], k * v[1] * v[2] - v[0]],
    [k * v[0] * v[2] - v[1], k * v[1] * v[2] + v[0], c + k * v[2] * v[2]],
  ];
}

/** De que lado do plano fica a parte (na posição montada): 1 ou −1. */
function ladoDaParte(m, io, T, n, off) {
  const o = m.objetos[io], I = m.indices, P = m.posicoes, passo = Math.max(1, Math.floor(o.numTriangulos / 4000));
  let soma = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t += passo) {
    const v = I[t * 3] * 3, q = aplicarGiro(T.R, [P[v], P[v + 1], P[v + 2]]);
    soma += escalar(q.map((x, e) => x + T.t[e]), n) - off;
  }
  return soma >= 0 ? 1 : -1;
}

/**
 * Os pescoços de bola da malha: [{ grupo, a, b, peca, cabeca (objeto), corpo (objeto), volta (T da
 * cabeça até a montagem), centro (do encaixe), normal (para a cabeça), largura (da face, mm),
 * conector, numero (gravado na face, no lugar padrão, ou null) }]. Tudo na posição montada.
 */
export function pescocosDeBola(m) {
  const r = [];
  for (const g of gruposDeMontagem(m)) {
    for (const e of g.emendas) {
      const c = (e.conectores || []).find((x) => x.tipo === 'bola' && x.pescoco && !x.membro);
      if (!c || !e.plano) continue;
      const pa = g.partes.find((p) => p.numero === e.a), pb = g.partes.find((p) => p.numero === e.b);
      if (!pa || !pb) continue;
      const Ta = voltaParaMontagem(m, m.objetos[pa.io]), Tb = voltaParaMontagem(m, m.objetos[pb.io]);
      if (!Ta || !Tb) continue;
      // a bola vai sempre para o lado de cima do corte (a parte que saiu)
      const n = e.plano.n, base = baseDoPlano(n), la = ladoDaParte(m, pa.io, Ta, n, e.plano.off), lb = ladoDaParte(m, pb.io, Tb, n, e.plano.off);
      const aCabeca = la === lb ? la > 0 : la > lb, cab = aCabeca ? pa : pb, corpo = aCabeca ? pb : pa;
      const noPlano = (x, y) => [0, 1, 2].map((k) => n[k] * e.plano.off + base.u[k] * x + base.v[k] * y);
      const centro = noPlano(c.x, c.y), Q = giroParaCima(n);
      let numero = null;
      if (e.lugar) {
        const l = e.lugar, p = aplicarGiro(Q, noPlano(l.x, l.y).map((x, k) => x - centro[k]));
        const d = aplicarGiro(Q, [0, 1, 2].map((k) => base.u[k] * Math.cos(l.ang) + base.v[k] * Math.sin(l.ang)));
        numero = { x: p[0], y: p[1], ang: Math.atan2(d[1], d[0]), L: l.L, H: l.H };
      }
      r.push({
        grupo: g.id, a: e.a, b: e.b, peca: g.peca, cabeca: cab.io, numeroDaCabeca: cab.numero, corpo: corpo.io, volta: aCabeca ? Ta : Tb, centro, normal: n,
        largura: Math.sqrt(Math.max(0.01, (e.caixa[2] - e.caixa[0]) * (e.caixa[3] - e.caixa[1]))), conector: { D: c.D, folga: c.folga }, numero,
      });
    }
  }
  return r;
}

/** Da malha (onde a cabeça está agora) para o lugar padrão: { R, t }. */
export function paraOPadrao(p) {
  const Q = giroParaCima(p.normal);
  return { R: compor(Q, p.volta.R), t: aplicarGiro(Q, p.volta.t.map((x, e) => x - p.centro[e])) };
}

/** Do lugar padrão para o pescoço p de outro boneco (na posição montada): q = R·(fator·x) + t. giro em graus, em volta do pescoço. */
export function paraOPescoco(p, giro = 0) {
  const c = Math.cos(giro * GRAU), s = Math.sin(giro * GRAU);
  return { R: compor(transposta(giroParaCima(p.normal)), [[c, -s, 0], [s, c, 0], [0, 0, 1]]), t: [...p.centro] };
}

/** O tamanho com que as duas faces do pescoço ficam iguais, de 5 em 5 %. */
export function tamanhoSugerido(larguraDaCabeca, larguraDoPescoco) {
  const f = larguraDoPescoco / larguraDaCabeca;
  if (!(f > 0) || !Number.isFinite(f)) return 1;
  return Math.min(TAMANHO_CABECA[1], Math.max(TAMANHO_CABECA[0], Math.abs(f - 1) < 0.025 ? 1 : Math.round(f * 20) / 20));
}
