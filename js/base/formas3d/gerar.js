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
import { solidoDoContorno, malhaFechada } from '../camadas.js';
import { caixa, deContornos, poligonosParaExtrudar, riscoGrosso, unir } from '../formas2d.js';
import { vazar } from '../vazados.js';
import { angulosDaVolta, tornear } from '../torno.js';
import { achatar, formaDoTracado } from '../tracado.js';
import { girarRegiao, regiaoDoPerfil } from '../girar.js';
import { ENCAIXES } from './encaixes.js';
import { LIVRES } from './livres.js';
import { formaDe, acertarMedidas, caixaDoDesenho, temAcabamento } from './tabela.js';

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

/** O contorno de qualquer forma com acabamento, como forma do Clipper2. */
export function contornoPlano(id, p) {
  const f = formaDe(id);
  if (id === 'desenho') return contornoDoDesenho(p);
  if (id === 'texto') return deContornos(p.contornos.map((l) => Array.from(l, (v) => v * (p.letra / p.letraBase))));
  if (f.desenho) return desenhar(f.desenho, p.largura).corpo;
  if (id === 'caixa') {
    const x = p.largura / 2, y = p.fundo / 2, r = p.canto;
    if (!(r > 0)) return deContornos([[-x, -y, x, -y, x, y, -x, y]]);
    if (p.jeito === 'chanfro') return deContornos([[-x + r, -y, x - r, -y, x, -y + r, x, y - r, x - r, y, -x + r, y, -x, y - r, -x, -y + r]]);
    return deContornos([contorno(formaDe('placa'), p)[0].fora]);
  }
  if (id === 'cilindro' || id === 'prisma') return deContornos([volta(id === 'prisma' ? p.lados : ladosDaVolta(p.diametro / 2), p.diametro / 2, id === 'prisma' ? -QUARTO + Math.PI / p.lados : 0).flat()]);
  return deContornos(contorno(f, p).flatMap((x) => [x.fora, ...x.furos]));
}

/** O desenho no tamanho pedido, centrado. Linha aberta vira parede com a grossura do traço. */
function contornoDoDesenho(p) {
  const c = caixaDoDesenho(p);
  if (!c || !(c.largura > 0) || !(c.altura > 0)) return [];
  const erro = ERRO / Math.max(1, p.largura / c.largura, p.fundo / c.altura);
  const riscos = p.traco > 0 ? p.tracado.contornos.filter((x) => !x.fechado) : [];
  let forma = formaDoTracado(p.tracado, erro);
  if (riscos.length) forma = unir(forma, ...riscos.map((x) => riscoGrosso(achatar(x, erro).flat(), p.traco, { pontas: 'redonda', cantos: 'redondo' })));
  // o tamanho pedido é o que sai: mede a forma pronta (a curva em pedaços é um pouco menor que a de verdade)
  const b = caixa(forma);
  if (!b) return [];
  const fx = p.largura / b.largura, fy = p.fundo / b.altura, cx = (b.x0 + b.x1) * 500, cy = (b.y0 + b.y1) * 500;
  return forma.map((l) => l.map((q) => ({ x: Math.round((q.x - cx) * fx), y: Math.round((q.y - cy) * fy) })));
}

/** A forma sai do motor de camadas? (recipiente, borda, inclinação, desenho e texto) */
const porCamadas = (id, p) => temAcabamento(id) && (id === 'desenho' || id === 'texto' || !!(p.parede || p.cima || p.baixo || p.inclinacao));

function comAcabamento(id, p) {
  const forma = contornoPlano(id, p);
  if (!forma.length) throw new Error(id === 'desenho' ? 'O desenho não fecha nenhuma área.' : 'Esta forma ficou vazia.');
  // o canto da caixa ("todos") e a borda do cilindro valem para em cima e embaixo, se nada foi dito
  const padrao = id === 'cilindro' || (id === 'caixa' && p.onde === 'todos') ? p.canto : 0;
  const borda = (v, jeito) => ({ r: v || padrao, jeito: v ? jeito : p.jeito });
  const o = { ...p, cima: borda(p.cima, p.jeitoCima), baixo: borda(p.baixo, p.jeitoBaixo) };
  // um encontro azarado de pontos pode abrir a malha: um raio um pouco menor já desvia dele
  for (const [k, reto] of [[1, true], [1, false], [0.93, false], [0.81, false], [0, true], [0, false]]) {
    const mo = novaMontagem();
    const info = solidoDoContorno(mo, forma, { ...o, reto, cima: { ...o.cima, r: o.cima.r * k }, baixo: { ...o.baixo, r: o.baixo.r * k } });
    const T = mo.tri.final();
    if (T.length && malhaFechada(T)) return { V: mo.pos.final(), T, info };
  }
  throw new Error('Não consegui fechar esta forma com essas medidas. Mude um pouco a parede, a borda ou a inclinação.');
}

const GERAR = {
  vazado(p, mo) {
    const furos = vazar(deContornos(p.regiao, { trocando: true }), p);
    if (!furos.length) throw new Error('Não cabe nenhum furo inteiro nesta face. Diminua o furo ou a margem.');
    extrudar(mo, poligonosParaExtrudar(furos), 0, p.altura);
  },
  torno(p, mo) {
    const forma = regiaoDoPerfil(p.tracado, p);
    if (!forma.length) throw new Error('O perfil não fecha nenhuma área.');
    girarRegiao(mo, forma, p.volta, ladosDaVolta(p.diametro / 2));
  },
  reforco(p) {
    // encosta na mesa (z = 0) e numa parede em y = +raio/2; a curva fica para a frente
    const r = p.raio, x = p.largura / 2, k = passosDoCanto(r), perfil = [[r / 2, 0], ...arco(-r / 2, r, r, -QUARTO, 0, k)];
    const n = perfil.length, pontos = [-x, x].flatMap((a) => perfil.map(([y, z]) => [a, y, z]));
    const tras = perfil.map((_, i) => i);
    return facetado(pontos, [tras, tras.map((i) => i + n).reverse(), ...tras.map((i) => { const j = (i + 1) % n; return [i, i + n, j + n, j]; })]);
  },
  saia(p, mo) {
    const R = p.diametro / 2, r = p.raio;
    redondo(mo, [[0, 0], ...arco(R + r, r, r, -QUARTO, -2 * QUARTO, passosDoCanto(r)), [0, r]], ladosDaVolta(R + r));
  },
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
  if (porCamadas(id, p)) r = comAcabamento(id, p);
  else if (ENCAIXES[id]) r = ENCAIXES[id](id === 'tampa' ? { ...p, forma: contornoPlano(p.caixa.forma, p.caixa.medidas) } : p);
  else if (LIVRES[id]) r = LIVRES[id](p);
  else if (f.grupo === 'contorno') extrudar(mo, contorno(f, p), 0, p.altura);
  else r = GERAR[id](p, mo);
  if (!r) r = { V: mo.pos.final(), T: mo.tri.final() };
  return { ...r, medidas: p };
}

/** A forma precisa do Clipper2? (coração, flor, desenho, texto, e tudo o que é recipiente ou tem borda) */
export const usaClipper = (id, medidas = {}) => { const f = formaDe(id); return !!f && (!!f.desenho || !!f.clipper || f.grupo === 'feita' || !!(medidas && (Number(medidas.parede) || Number(medidas.cima) || Number(medidas.baixo) || Number(medidas.inclinacao)))); };
/** A forma precisa do manifold-3d? (dobradiça, tampa com encaixe, treliça) */
export const usaManifold = (id, medidas = {}) => { const f = formaDe(id); return !!f && (typeof f.solidos === 'function' ? !!f.solidos(medidas || {}) : !!f.solidos); };
