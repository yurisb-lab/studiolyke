// Relevo dos Mapas: transforma a grade de alturas (terreno.js) numa peça fechada para
// imprimir, no formato escolhido (quadrado, retângulo, círculo ou contorno de município).
// Escrito do zero, sem biblioteca.
//
// Como a peça é montada (tudo em mm, centrada na origem, y para o norte, z para cima):
//   1. o contorno da peça vira anéis (o de fora no sentido anti-horário, os buracos no
//      horário);
//   2. uma grade regular (um ponto a cada "passo" mm) cobre a peça; cada ponto sabe se
//      está dentro e a que distância do contorno;
//   3. cada célula vira o pedaço dela que fica dentro: inteira (dois triângulos) ou
//      cortada onde o contorno cruza os lados dela (como nas "marching squares"). O ponto
//      de corte de um lado é o mesmo para as duas células vizinhas, então a malha fecha
//      sem frestas; cantos agudos do contorno ficam arredondados em menos de um passo;
//   4. a borda de cima desce até z = 0 (as paredes) e o fundo é plano.
// Altura: z = base + (max(h, nível da água) − h_ref) × escala × exagero, em que h_ref é o
// ponto mais baixo da área (ou o nível da água) e a escala é a mesma do chão (mm por metro).

import { criarMalha } from '../base/malha.js';
import { estimarGramas } from '../base/pecas.js';
import { alturaEm } from './terreno.js';
import { contornoEmMm } from './geo.js';
import { normalizar, PASSO_EXPORTAR } from './padroes.js';
import { filamentosDaMalha } from '../base/filamentos-ams.js';
import { SLOTS } from './filamentos.js';

const IDENTIDADE = null;

export class ErroRelevo extends Error {}

/** Área com sinal de um anel [x0, y0, x1, y1, …] (positiva = anti-horário). */
export function areaDoAnel(p) {
  let a = 0;
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n;
    a += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
  }
  return a / 2;
}

function inverter(p) {
  const q = new Array(p.length);
  for (let i = 0, n = p.length / 2; i < n; i++) { q[i * 2] = p[(n - 1 - i) * 2]; q[i * 2 + 1] = p[(n - 1 - i) * 2 + 1]; }
  return q;
}

/** Põe pontos no anel para nenhum lado passar de "passo" mm (e tira pontos repetidos). */
export function densificar(p, passo) {
  const q = [];
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2], ay = p[i * 2 + 1];
    const bx = p[((i + 1) % n) * 2], by = p[((i + 1) % n) * 2 + 1];
    const d = Math.hypot(bx - ax, by - ay);
    if (d < 1e-9) continue;
    const k = Math.max(1, Math.ceil(d / passo - 1e-9));
    for (let s = 0; s < k; s++) q.push(ax + ((bx - ax) * s) / k, ay + ((by - ay) * s) / k);
  }
  return q;
}

/**
 * O contorno da peça em mm: { aneis: [{ pontos, buraco }], largura, profundidade }.
 * "poligono" (formato município, M1c) já vem em mm, centrado: [{ pontos, buraco }].
 */
export function contornoDaPeca(r, passo = PASSO_EXPORTAR, poligono = null) {
  let aneis, largura, profundidade;
  if (r.formato === 'municipio' && poligono && poligono.aneis && poligono.aneis.length) {
    aneis = poligono.aneis.map((a) => ({ pontos: [...a.pontos], buraco: !!a.buraco }));
    largura = poligono.largura;
    profundidade = poligono.profundidade;
  } else if (r.formato === 'circulo') {
    largura = profundidade = r.largura;
    const raio = r.largura / 2;
    const n = Math.max(64, Math.ceil((Math.PI * r.largura) / passo));
    const pontos = [];
    for (let i = 0; i < n; i++) pontos.push(raio * Math.cos((2 * Math.PI * i) / n), raio * Math.sin((2 * Math.PI * i) / n));
    aneis = [{ pontos, buraco: false }];
  } else {
    largura = r.largura;
    profundidade = r.formato === 'retangulo' ? r.profundidade : r.largura;
    const x = largura / 2, y = profundidade / 2;
    aneis = [{ pontos: [-x, -y, x, -y, x, y, -x, y], buraco: false }];
  }
  for (const a of aneis) {
    a.pontos = densificar(a.pontos, passo);
    const area = areaDoAnel(a.pontos);
    if ((area < 0) !== a.buraco) a.pontos = inverter(a.pontos); // fora: anti-horário; buraco: horário
  }
  return { aneis: aneis.filter((a) => a.pontos.length >= 6), largura, profundidade };
}

/** Lista crescente de inteiros, com arrays que crescem sozinhos (para não estourar a memória). */
function lista(tipo, inicial) {
  let dados = new tipo(inicial), n = 0;
  return {
    push(...v) {
      if (n + v.length > dados.length) { const d = new tipo(Math.max(dados.length * 2, n + v.length)); d.set(dados); dados = d; }
      for (const x of v) dados[n++] = x;
    },
    get tamanho() { return n; },
    final() { return dados.slice(0, n); },
    get dados() { return dados; },
  };
}

/**
 * Monta o relevo: { malha, medidas, avisos, info }.
 * receita: a do app (padroes.js); dados: a grade de alturas (terreno.js).
 * opcoes.passo: mm entre os pontos da malha; opcoes.poligono: contorno do município (mm);
 * opcoes.filamentos: os quatro filamentos dos Mapas ({ cor }) que vão no 3MF.
 */
export function gerarRelevo(receita, dados, { passo = PASSO_EXPORTAR, poligono = null, filamentos = SLOTS } = {}) {
  let r = normalizar(receita);
  if (!dados || !dados.alturas || !dados.area) throw new ErroRelevo('Ainda não há alturas desta área.');
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!poligono && r.formato === 'municipio' && r.municipio) poligono = contornoEmMm(r.municipio.poligonos, r.largura, Math.min(passo / 2, 0.25));
  if (poligono) r = { ...r, formato: 'municipio' }; // contorno dado: a peça segue ele
  const contorno = contornoDaPeca(r, passo, poligono);
  const W = contorno.largura, H = contorno.profundidade;
  if (!contorno.aneis.length || !(W > 0) || !(H > 0)) throw new ErroRelevo('O contorno da peça ficou vazio.');

  // ----- alturas -----
  const larguraM = dados.area.larguraM;
  const escala = (W / larguraM) * (r.exagero / 100); // mm de altura por metro
  const ref = Math.max(dados.min, r.nivelAgua);
  const zDe = (x, y) => {
    const h = alturaEm(dados, (x + W / 2) / W, (H / 2 - y) / H);
    return r.base + (Math.max(h, r.nivelAgua) - ref) * escala;
  };

  // ----- grade: dentro/fora e distância até o contorno -----
  const nx = Math.max(2, Math.round(W / passo)), ny = Math.max(2, Math.round(H / passo));
  const sx = W / nx, sy = H / ny;
  const NX = nx + 1, NY = ny + 1;
  const retangular = r.formato === 'quadrado' || r.formato === 'retangulo';
  // d > 0 dentro, d < 0 fora; |d| = distância ao contorno (só importa perto dele)
  const d = new Float32Array(NX * NY);
  if (retangular) {
    d.fill(1e9); // a grade cobre o retângulo certinho: tudo dentro, a borda é a da grade
  } else {
    d.fill(-1e9);
    const todos = contorno.aneis.map((a) => a.pontos);
    const cortes = [];
    for (let j = 0; j < NY; j++) {
      const y = -H / 2 + j * sy;
      cortes.length = 0;
      for (const p of todos) {
        for (let i = 0, n = p.length / 2, k = n - 1; i < n; k = i++) {
          const yi = p[i * 2 + 1], yk = p[k * 2 + 1];
          if ((yi > y) !== (yk > y)) cortes.push(p[i * 2] + ((y - yi) * (p[k * 2] - p[i * 2])) / (yk - yi));
        }
      }
      cortes.sort((a, b) => a - b);
      for (let c = 0; c + 1 < cortes.length; c += 2) {
        const i0 = Math.max(0, Math.ceil((cortes[c] + W / 2) / sx));
        const i1 = Math.min(nx, Math.floor((cortes[c + 1] + W / 2) / sx));
        for (let i = i0; i <= i1; i++) d[j * NX + i] = 1e9;
      }
    }
    // distância de verdade só perto do contorno (até 1,5 célula)
    const alcance = 1.5 * Math.max(sx, sy);
    for (const p of todos) {
      for (let i = 0, n = p.length / 2; i < n; i++) {
        const ax = p[i * 2], ay = p[i * 2 + 1], bx = p[((i + 1) % n) * 2], by = p[((i + 1) % n) * 2 + 1];
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - alcance + W / 2) / sx));
        const i1 = Math.min(nx, Math.ceil((Math.max(ax, bx) + alcance + W / 2) / sx));
        const j0 = Math.max(0, Math.floor((Math.min(ay, by) - alcance + H / 2) / sy));
        const j1 = Math.min(ny, Math.ceil((Math.max(ay, by) + alcance + H / 2) / sy));
        const dx = bx - ax, dy = by - ay, dd = dx * dx + dy * dy || 1e-12;
        for (let j = j0; j <= j1; j++) {
          const y = -H / 2 + j * sy;
          for (let ii = i0; ii <= i1; ii++) {
            const x = -W / 2 + ii * sx;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / dd));
            const dist = Math.hypot(ax + t * dx - x, ay + t * dy - y);
            const k = j * NX + ii;
            if (dist < Math.abs(d[k])) d[k] = d[k] > 0 ? dist : -dist;
          }
        }
      }
    }
    // ponto bem em cima do contorno conta como dentro
    for (let k = 0; k < d.length; k++) if (d[k] >= 0 && d[k] < 1e-6) d[k] = 1e-6;
  }

  // ----- pontos -----
  const pos = lista(Float32Array, 3 * (NX * NY + 4096));
  const tri = lista(Uint32Array, 6 * nx * ny + 4096);
  const novoPonto = (x, y, z) => { const v = pos.tamanho / 3; pos.push(x, y, z); return v; };
  const indice = new Int32Array(NX * NY).fill(-1);
  const pontoDaGrade = (k) => {
    if (indice[k] < 0) {
      const i = k % NX, j = (k - i) / NX;
      const x = -W / 2 + i * sx, y = -H / 2 + j * sy;
      indice[k] = novoPonto(x, y, zDe(x, y));
    }
    return indice[k];
  };
  // ponto onde o contorno cruza o lado entre os pontos a (dentro) e b (fora) da grade
  const cruzamentos = new Map();
  const pontoNoLado = (a, b) => {
    const chave = Math.min(a, b) * 2 + (Math.abs(a - b) === 1 ? 0 : 1);
    let v = cruzamentos.get(chave);
    if (v === undefined) {
      const t = Math.min(0.98, Math.max(0.02, d[a] / (d[a] - d[b])));
      const ia = a % NX, ja = (a - ia) / NX, ib = b % NX, jb = (b - ib) / NX;
      const x = -W / 2 + (ia + (ib - ia) * t) * sx, y = -H / 2 + (ja + (jb - ja) * t) * sy;
      v = novoPonto(x, y, zDe(x, y));
      cruzamentos.set(chave, v);
    }
    return v;
  };

  // ----- superfície de cima: célula por célula, cortada no contorno -----
  // Cada célula vira o pedaço dela que fica dentro (quadrado, triângulo, trapézio,
  // pentágono ou hexágono, todos convexos), em leque. Os lados que ficam na borda
  // (no contorno ou na beira da grade) vão para "proximo", no sentido anti-horário.
  const proximo = new Map(); // ponto -> próximo ponto da borda de cima
  const bordaRepetida = [];
  const naBorda = (u, v) => { if (proximo.has(u)) bordaRepetida.push(u); proximo.set(u, v); };
  const poli = [], tipo = [], ladoDe = [];
  let celulas = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const c = [j * NX + i, j * NX + i + 1, (j + 1) * NX + i + 1, (j + 1) * NX + i];
      const den = [d[c[0]] > 0, d[c[1]] > 0, d[c[2]] > 0, d[c[3]] > 0];
      const quantos = den[0] + den[1] + den[2] + den[3];
      if (!quantos) continue;
      celulas++;
      const beira = [j === 0, i === nx - 1, j === ny - 1, i === 0]; // lado k da célula está na beira da grade?
      if (quantos === 4) {
        const a = pontoDaGrade(c[0]), b = pontoDaGrade(c[1]), cc = pontoDaGrade(c[2]), dd = pontoDaGrade(c[3]);
        tri.push(a, b, cc, a, cc, dd);
        const v = [a, b, cc, dd];
        for (let k = 0; k < 4; k++) if (beira[k]) naBorda(v[k], v[(k + 1) % 4]);
        continue;
      }
      // sela (dois cantos opostos dentro): separados ou ligados pelo meio
      const sela = quantos === 2 && den[0] === den[2];
      const ligada = sela && (d[c[0]] + d[c[1]] + d[c[2]] + d[c[3]]) > 0;
      poli.length = 0; tipo.length = 0; ladoDe.length = 0;
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        if (den[k]) { poli.push(pontoDaGrade(c[k])); tipo.push('canto'); ladoDe.push(k); }
        if (den[k] !== den[k2]) {
          poli.push(den[k] ? pontoNoLado(c[k], c[k2]) : pontoNoLado(c[k2], c[k]));
          tipo.push('corte'); ladoDe.push(k);
        }
      }
      const emitir = (vs, tp, ld) => {
        for (let k = 1; k + 1 < vs.length; k++) tri.push(vs[0], vs[k], vs[k + 1]);
        for (let k = 0; k < vs.length; k++) {
          const k2 = (k + 1) % vs.length;
          const u = vs[k], v = vs[k2];
          if (tp[k] === 'corte' && tp[k2] === 'corte') { naBorda(u, v); continue; } // o contorno passa aqui
          // lado da célula na beira da grade: o lado comum de u e v
          const lu = tp[k] === 'canto' ? [ld[k], (ld[k] + 3) % 4] : [ld[k]];
          const lv = tp[k2] === 'canto' ? [ld[k2], (ld[k2] + 3) % 4] : [ld[k2]];
          const comum = lu.find((x) => lv.includes(x));
          if (comum !== undefined && beira[comum]) naBorda(u, v);
        }
      };
      if (sela && !ligada) {
        // dois triângulos separados: cada canto de dentro com os dois cortes vizinhos
        for (let q = 0; q < poli.length; q++) {
          if (tipo[q] !== 'canto') continue;
          const n = poli.length;
          const pr = (q + n - 1) % n, nx_ = (q + 1) % n;
          emitir([poli[q], poli[nx_], poli[pr]], [tipo[q], tipo[nx_], tipo[pr]], [ladoDe[q], ladoDe[nx_], ladoDe[pr]]);
        }
      } else {
        emitir([...poli], [...tipo], [...ladoDe]);
      }
    }
  }
  const nTopo = tri.tamanho / 3;
  if (!nTopo) throw new ErroRelevo('A peça ficou vazia: aumente o tamanho.');
  if (bordaRepetida.length) throw new ErroRelevo('O contorno ficou embolado demais para montar a borda. Simplifique o contorno ou aumente a peça.');

  // ----- bordas (anéis) de cima -----
  const aneisTopo = [];
  const usados = new Set();
  for (const inicio of proximo.keys()) {
    if (usados.has(inicio)) continue;
    const anel = [];
    let v = inicio;
    while (!usados.has(v)) {
      usados.add(v);
      anel.push(v);
      v = proximo.get(v);
      if (v === undefined) throw new ErroRelevo('A borda da peça não fechou.');
    }
    if (v !== inicio) throw new ErroRelevo('A borda da peça não fechou.');
    aneisTopo.push(anel);
  }

  // ----- paredes e fundo -----
  const P = () => pos.dados;
  const fundoDe = new Int32Array(Math.ceil(pos.tamanho / 3) + 1).fill(-1);
  const pontoDeBaixo = (v) => {
    if (fundoDe[v] < 0) { const p = P(); fundoDe[v] = novoPonto(p[v * 3], p[v * 3 + 1], 0); }
    return fundoDe[v];
  };
  for (const anel of aneisTopo) {
    const n = anel.length;
    for (let k = 0; k < n; k++) {
      const at = anel[k], bt = anel[(k + 1) % n];
      const ab = pontoDeBaixo(at), bb = pontoDeBaixo(bt);
      tri.push(ab, bb, bt, ab, bt, at);
    }
  }
  if (retangular || r.formato === 'circulo') {
    // peça convexa: o fundo é um leque a partir do centro (poucos triângulos)
    const centro = novoPonto(0, 0, 0);
    for (const anel of aneisTopo) {
      for (let k = 0; k < anel.length; k++) tri.push(centro, pontoDeBaixo(anel[(k + 1) % anel.length]), pontoDeBaixo(anel[k]));
    }
  } else {
    // contorno qualquer: o fundo é a cópia plana da superfície de cima, virada para baixo
    const tdados = tri.dados;
    for (let t = 0; t < nTopo; t++) {
      const a = tdados[t * 3], b = tdados[t * 3 + 1], c = tdados[t * 3 + 2];
      tri.push(pontoDeBaixo(a), pontoDeBaixo(c), pontoDeBaixo(b));
    }
  }

  const posicoes = pos.final();
  const indices = tri.final();
  if (indices.length / 3 > 4_000_000) throw new ErroRelevo('A peça ficou grande demais para montar aqui.');

  // ----- medidas -----
  let zMax = 0;
  for (let i = 2; i < posicoes.length; i += 3) if (posicoes[i] > zMax) zMax = posicoes[i];
  let volume = 0, areaSup = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const ux = posicoes[b] - posicoes[a], uy = posicoes[b + 1] - posicoes[a + 1], uz = posicoes[b + 2] - posicoes[a + 2];
    const vx = posicoes[c] - posicoes[a], vy = posicoes[c + 1] - posicoes[a + 1], vz = posicoes[c + 2] - posicoes[a + 2];
    const nxx = uy * vz - uz * vy, nyy = uz * vx - ux * vz, nzz = ux * vy - uy * vx;
    areaSup += Math.hypot(nxx, nyy, nzz) / 2;
    volume += (posicoes[a] * nxx + posicoes[a + 1] * nyy + posicoes[a + 2] * nzz) / 6;
  }
  const avisos = [];
  const desnivel = Math.max(0, dados.max - ref);
  if (desnivel * escala < 2) {
    avisos.push(`O relevo ficou baixinho (${fmt(desnivel * escala)} mm acima da base). Aumente o exagero ou escolha uma área com mais morro.`);
  }
  if (dados.faltaram > 0) avisos.push('Parte da área ficou sem dados de altura e saiu plana.');

  const nome = `Relevo ${r.lugar || ''}`.trim();
  const malha = criarMalha({
    posicoes,
    indices,
    objetos: [{
      nome, primeiroTriangulo: 0, numTriangulos: indices.length / 3, extrusora: r.faixas[0].filamento, matriz: IDENTIDADE, imprimivel: true, config: [],
      partes: [{ nome: 'Relevo', subtipo: 'normal_part', primeiroTriangulo: 0, numTriangulos: indices.length / 3, matriz: IDENTIDADE, extrusora: r.faixas[0].filamento, config: [] }],
    }],
  });
  malha.nome = nome;
  malha.filamentos = filamentosDaMalha(filamentos);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    malha,
    receita: r,
    medidas: {
      largura: W, profundidade: H, altura: zMax, base: r.base,
      relevo: zMax - r.base, // mm do ponto mais baixo ao mais alto
      escala: larguraM / W, // metros de chão por mm de peça
      desnivel, // m entre o ponto mais baixo (ou a água) e o mais alto
      volume, gramas: estimarGramas(volume, areaSup),
    },
    avisos,
    // para as cores (M2a): z (mm) de uma altitude a (m) = base + (max(a, nivel) − ref) × escalaZ
    alturas: { base: r.base, ref, escalaZ: escala, nivel: r.nivelAgua, min: dados.min, max: dados.max },
    info: { triangulos: indices.length / 3, celulas, triangulosTopo: nTopo, aneis: aneisTopo.length, passo, ms: t1 - t0 },
  };
}

const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
