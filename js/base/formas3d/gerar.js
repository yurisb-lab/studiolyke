// A malha das formas prontas (C1b e C1c): cada uma sai fechada, com as medidas exatas,
// apoiada em z = 0 e centrada em x = y = 0. Nada de operação booleana aqui: anéis ligados
// (js/base/torno.js) e contornos com altura (js/base/extrudar.js), leve no PC de 4 GB.
//
//   gerarForma(id, medidas) → { V: Float64Array (x, y, z…), T: Uint32Array (3 por triângulo) }
//
// Usa o earcut; as formas com "desenho" (coração, flor…) usam também o Clipper2.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { desenhar } from '../desenhos.js';
import { novaMontagem, extrudar } from '../extrudar.js';
import { poligonosParaExtrudar } from '../formas2d.js';
import { angulosDaVolta, tornear } from '../torno.js';
import { formaDe, acertarMedidas } from './tabela.js';

const VOLTA = 2 * Math.PI;
const ERRO = 0.02; // mm: até onde a reta foge da curva

/** Quantos lados tem uma volta de raio r: sempre múltiplo de 4 (o diâmetro sai exato em x e em y). */
export function ladosDaVolta(r, maximo = 256) {
  if (!(r > 0)) return 24;
  const n = Math.PI / Math.acos(Math.max(0.5, 1 - ERRO / r));
  return Math.min(maximo, Math.max(24, 4 * Math.ceil(n / 4)));
}

/** Os pontos (raio, altura) de um quarto de volta, do ângulo a0 ao a1, com centro (cr, cz). */
function arco(cr, cz, r, a0, a1, passos) {
  return Array.from({ length: passos + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / passos;
    return [cr + r * Math.cos(a), cz + r * Math.sin(a)];
  });
}

/** Sólido redondo: perfil [[raio, z]…] do centro do fundo ao centro de cima (raio 0 = no eixo). */
function redondo(montagem, perfil, n, inicio = 0) {
  const angulos = inicio ? Float64Array.from({ length: n }, (_, k) => inicio + (VOLTA * k) / n) : angulosDaVolta([], VOLTA / n);
  const aneis = [];
  let antes = null;
  for (const [r, z] of perfil) {
    const p = { r: r < 1e-6 ? 0 : r, z };
    if (antes && Math.abs(antes.r - p.r) < 1e-6 && Math.abs(antes.z - p.z) < 1e-6) continue;
    aneis.push(p.r === 0 ? { centro: true, z } : { r: p.r, z });
    antes = p;
  }
  tornear(montagem, angulos, aneis);
}

const passosDoCanto = (r) => Math.max(2, Math.ceil(ladosDaVolta(r, 96) / 4));
const QUARTO = Math.PI / 2;

/**
 * Caixa com cantos: anéis empilhados de baixo para cima. Cada anel é um retângulo de cantos
 * redondos (ou cortados); "todos" fecha também em cima e embaixo. Os pontos repetidos (canto
 * do tamanho da caixa) são soldados no fim.
 */
function caixaComCantos({ largura, fundo, altura, canto: r, jeito, onde }) {
  const k = jeito === 'chanfro' ? 1 : passosDoCanto(r);
  const hx = largura / 2 - r, hy = fundo / 2 - r;
  // cada anel: [raio do canto, z]
  const aneis = onde === 'pe'
    ? [[r, 0], [r, altura]]
    : [...arco(0, r, r, -QUARTO, 0, k), ...arco(0, altura - r, r, 0, QUARTO, k)];
  const volta = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let i = 0; i <= k; i++) {
      const a = (a0 + i / k) * QUARTO;
      volta.push([sx * hx, sy * hy, Math.cos(a), Math.sin(a)]);
    }
  }
  const n = volta.length, V = [], T = [];
  for (const [raio, z] of aneis) for (const [x, y, c, s] of volta) V.push(x + raio * c, y + raio * s, z);
  for (let i = 0; i + 1 < aneis.length; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j, b = i * n + ((j + 1) % n);
      T.push(a, b, b + n, a, b + n, a + n);
    }
  }
  const topo = (aneis.length - 1) * n;
  // canto do tamanho da caixa: em cima e embaixo sobra só uma linha, sem tampa
  if (Math.abs(aneis[0][0]) < 1e-9 && Math.min(hx, hy) < 1e-6) return soldar(V, T);
  const c0 = V.length / 3;
  V.push(0, 0, aneis[0][1], 0, 0, aneis[aneis.length - 1][1]);
  for (let j = 0; j < n; j++) {
    const j1 = (j + 1) % n;
    T.push(c0, j1, j, c0 + 1, topo + j, topo + j1);
  }
  return soldar(V, T);
}

/** Junta pontos iguais e tira os triângulos que ficaram sem área por causa disso. */
function soldar(V, T) {
  const mapa = new Map(), de = [], P = [];
  for (let v = 0; v < V.length / 3; v++) {
    const p = [V[v * 3], V[v * 3 + 1], V[v * 3 + 2]].map((x) => Math.round(x * 1e6) / 1e6 + 0);
    const ch = p.join(',');
    if (!mapa.has(ch)) { mapa.set(ch, P.length / 3); P.push(...p); }
    de.push(mapa.get(ch));
  }
  const saida = [];
  for (let t = 0; t < T.length; t += 3) {
    const a = de[T[t]], b = de[T[t + 1]], c = de[T[t + 2]];
    if (a !== b && b !== c && a !== c) saida.push(a, b, c);
  }
  return { V: Float64Array.from(P), T: Uint32Array.from(saida) };
}

/** Sólido de cantos retos: os pontos e as faces (listas de pontos, vistas de fora no sentido anti-horário). */
function facetado(pontos, faces) {
  const T = [];
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) T.push(f[0], f[i], f[i + 1]);
  return { V: Float64Array.from(pontos.flat()), T: Uint32Array.from(T) };
}

const fino = (v) => Math.round(v * 1e4) / 1e4;
const laco = (pontos) => Float64Array.from(pontos.flat(), fino);
const volta = (n, r, a0 = 0) => Array.from({ length: n }, (_, k) => [r * Math.cos(a0 + (VOLTA * k) / n), r * Math.sin(a0 + (VOLTA * k) / n)]);
const aoContrario = (pontos) => [...pontos].reverse();

/** Os polígonos planos ({ fora, furos }) das formas de contorno. */
function contorno(f, p) {
  if (f.desenho) return poligonosParaExtrudar(desenhar(f.desenho, p.largura).corpo);
  if (f.id === 'placa') {
    const { largura: L, fundo: F, canto: r } = p;
    if (!(r > 0)) return [{ fora: laco([[-L / 2, -F / 2], [L / 2, -F / 2], [L / 2, F / 2], [-L / 2, F / 2]]), furos: [] }];
    const k = passosDoCanto(r), pts = [];
    for (const [sx, sy, q] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
      for (const [x, y] of arco(sx * (L / 2 - r), sy * (F / 2 - r), r, q * QUARTO, (q + 1) * QUARTO, k)) pts.push([fino(x), fino(y)]);
    }
    return [{ fora: laco(pts.filter((q, i) => { const a = pts[(i + pts.length - 1) % pts.length]; return q[0] !== a[0] || q[1] !== a[1]; })), furos: [] }];
  }
  if (f.id === 'estrela') {
    const n = p.pontas;
    return [{ fora: laco(Array.from({ length: 2 * n }, (_, k) => {
      const a = QUARTO + (Math.PI * k) / n, r = (k % 2 ? p.miolo : p.diametro) / 2;
      return [r * Math.cos(a), r * Math.sin(a)];
    })), furos: [] }];
  }
  if (f.id === 'seta') {
    const { largura: L, fundo: F, haste: h } = p, x = L / 2 - Math.min(F * 0.6, L * 0.6);
    const pts = h < F ? [[-L / 2, -h / 2], [x, -h / 2], [x, -F / 2], [L / 2, 0], [x, F / 2], [x, h / 2], [-L / 2, h / 2]]
      : [[-L / 2, -F / 2], [x, -F / 2], [L / 2, 0], [x, F / 2], [-L / 2, F / 2]];
    return [{ fora: laco(pts), furos: [] }];
  }
  // engrenagem simples: dentes retos de base larga, para enfeite e puxador (não é para transmissão)
  const R = p.diametro / 2, r = R - p.dente, passo = VOLTA / p.dentes, pts = [];
  for (let k = 0; k < p.dentes; k++) {
    const a = QUARTO + k * passo;
    for (const [raio, d] of [[r, -0.32], [R, -0.17], [R, 0], [R, 0.17], [r, 0.32]]) pts.push([raio * Math.cos(a + d * passo), raio * Math.sin(a + d * passo)]);
  }
  return [{ fora: laco(pts), furos: p.furo > 0.2 ? [laco(aoContrario(volta(ladosDaVolta(p.furo / 2), p.furo / 2)))] : [] }];
}

const GERAR = {
  caixa(p) {
    if (p.canto > 0) return caixaComCantos(p);
    const x = p.largura / 2, y = p.fundo / 2, z = p.altura;
    return facetado(
      [[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]],
      [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
    );
  },
  cunha(p) {
    // sobe da frente para trás
    const x = p.largura / 2, y = p.fundo / 2, z = p.altura;
    return facetado(
      [[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0], [x, y, z], [-x, y, z]],
      [[0, 3, 2, 1], [0, 1, 4, 5], [2, 3, 5, 4], [1, 2, 4], [0, 5, 3]],
    );
  },
  piramide(p) {
    const x = p.largura / 2, y = p.fundo / 2;
    return facetado(
      [[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0], [0, 0, p.altura]],
      [[0, 3, 2, 1], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]],
    );
  },
  cilindro(p, mo) {
    const R = p.diametro / 2, r = p.canto, h = p.altura, k = p.jeito === 'chanfro' ? 1 : passosDoCanto(r);
    const lado = r > 0 ? [...arco(R - r, r, r, -QUARTO, 0, k), ...arco(R - r, h - r, r, 0, QUARTO, k)] : [[R, 0], [R, h]];
    redondo(mo, [[0, 0], ...lado, [0, h]], ladosDaVolta(R));
  },
  esfera(p, mo) {
    const R = p.diametro / 2, n = ladosDaVolta(R, 128);
    redondo(mo, arco(0, R, R, -QUARTO, QUARTO, n / 2), n);
  },
  'meia-esfera'(p, mo) {
    const R = p.diametro / 2, n = ladosDaVolta(R, 128);
    redondo(mo, [[0, 0], ...arco(0, 0, R, 0, QUARTO, n / 4)], n);
  },
  cone(p, mo) {
    redondo(mo, [[0, 0], [p.diametro / 2, 0], [p.ponta / 2, p.altura], [0, p.altura]], ladosDaVolta(Math.max(p.diametro, p.ponta) / 2));
  },
  tubo(p, mo) {
    const R = p.diametro / 2, r = p.furo / 2;
    redondo(mo, [[r, 0], [R, 0], [R, p.altura], [r, p.altura]], ladosDaVolta(R));
  },
  rosquinha(p, mo) {
    const g = p.grossura / 2, k = ladosDaVolta(g, 64);
    redondo(mo, arco(p.diametro / 2 - g, g, g, -QUARTO, VOLTA - QUARTO, k).slice(0, -1), ladosDaVolta(p.diametro / 2, 160));
  },
  prisma(p, mo) {
    const R = p.diametro / 2;
    redondo(mo, [[0, 0], [R, 0], [R, p.altura], [0, p.altura]], p.lados, -QUARTO + Math.PI / p.lados);
  },
  capsula(p, mo) {
    const R = p.diametro / 2, n = ladosDaVolta(R, 128), k = n / 4;
    redondo(mo, [...arco(0, R, R, -QUARTO, 0, k), ...arco(0, p.altura - R, R, 0, QUARTO, k)], n);
  },
};

/** A malha da forma, com as medidas acertadas: { V, T, medidas }. */
export function gerarForma(id, medidas) {
  const f = formaDe(id), p = acertarMedidas(id, medidas), mo = novaMontagem();
  let r = null;
  if (f.grupo === 'contorno') extrudar(mo, contorno(f, p), 0, p.altura);
  else r = GERAR[id](p, mo);
  if (!r) r = { V: mo.pos.final(), T: mo.tri.final() };
  return { ...r, medidas: p };
}

/** A forma precisa do Clipper2? (coração, flor…) */
export const usaClipper = (id) => !!(formaDe(id) || {}).desenho;
