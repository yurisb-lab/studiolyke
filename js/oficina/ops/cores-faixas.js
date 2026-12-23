// Fatiar nas faixas (etapa 2.8b): cada fatia vira uma peça da cor dela.
//
// Antes do corte, a pintura da peça fica "explícita" (o que era a cor da peça, estado 0,
// vira o número do filamento): assim, depois do corte, as tampas novas (estado 0) não
// contam na escolha da cor. Depois do corte, a cor que cobre mais área de cada fatia
// vira o filamento dela (o estado dessa cor volta a ser 0 = a cor da peça) e as tampas
// e os furos dos conectores ficam dessa cor. O resto da pintura (escudo, gola, detalhes)
// continua pintado como estava.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { trocarCores, folha, analisar, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { corSimples } from '../../base/pintura.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { ArrayCrescente } from '../../base/malha.js';

/** Troca a pintura dos triângulos de "novos" (Map t → array de nibbles) e devolve a pintura nova. */
export function regravar(cor, nTri, novos) {
  const codigos = new ArrayCrescente(Uint8Array, cor.codigos.length + novos.size * 2 + 16);
  const inicio = new Uint32Array(nTri + 1);
  for (let t = 0; t < nTri; t++) {
    inicio[t] = codigos.tamanho;
    const c = novos.get(t);
    if (c) { for (let i = 0; i < c.length; i++) codigos.push1(c[i]); continue; }
    const i0 = cor.inicio[t], i1 = cor.inicio[t + 1];
    if (i1 > i0) {
      codigos.garantir(codigos.tamanho + (i1 - i0));
      codigos.dados.set(cor.codigos.subarray(i0, i1), codigos.tamanho);
      codigos.tamanho += i1 - i0;
    }
  }
  inicio[nTri] = codigos.tamanho;
  return { codigos: codigos.final(), inicio, resumo: null };
}

export const mapaUm = (de, para) => {
  const mapa = new Array(ESTADO_MAXIMO + 1).fill(null);
  mapa[de] = para;
  return mapa;
};

/** As partes normais dos objetos da lista: [{ parte, objeto }]. */
export function partesNormais(m, objetos) {
  const r = [];
  for (const o of objetos) for (const parte of o.partes) if (!parte.subtipo || parte.subtipo === 'normal_part') r.push({ parte, objeto: o });
  return r;
}

/**
 * A pintura dos objetos fica explícita: estado 0 (a cor da peça) vira o número do
 * filamento da parte. Troca m.pinturaCor por uma nova (a de antes não muda).
 */
export function explicitarPintura(m, objetos) {
  const cor = m.pinturaCor;
  const novos = new Map();
  for (const { parte, objeto } of partesNormais(m, objetos)) {
    const fil = filamentoDaParte(parte, objeto);
    if (!(fil >= 1 && fil <= ESTADO_MAXIMO)) continue;
    const mapa = mapaUm(0, fil);
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const i0 = cor.inicio[t], i1 = cor.inicio[t + 1];
      if (i1 === i0) { novos.set(t, folha(fil)); continue; }
      const c = corSimples(cor, t);
      if (c > 0) continue;
      const r = trocarCores(cor.codigos, i0, i1, mapa);
      if (r) novos.set(t, r);
    }
  }
  if (novos.size) m.pinturaCor = regravar(cor, m.indices.length / 3, novos);
}

/** Área (mm²) de cada estado da pintura nas partes normais do objeto (estado 0 = tampas). */
function areasDasCores(m, o) {
  const cor = m.pinturaCor, P = m.posicoes, I = m.indices;
  const areas = new Float64Array(ESTADO_MAXIMO + 1);
  for (const { parte } of partesNormais(m, [o])) {
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      const e = corSimples(cor, t);
      if (e >= 0) { areas[e] += area; continue; }
      const an = analisar(cor.codigos, cor.inicio[t], cor.inicio[t + 1]);
      if (!an.valido) continue;
      for (let s = 0; s <= ESTADO_MAXIMO; s++) areas[s] += an.areas[s] * area;
    }
  }
  return areas;
}

const CELULA = 1.5; // mm: grade do contorno do corte (para achar a beira de cada fatia)
const NO_PLANO = 0.05; // mm: vértice da tampa (o corte pode andar até 0,031 mm para a tampa fechar)

/** Os pontos do contorno do corte (vértices das tampas no plano) do objeto, numa grade. */
function contornoNoPlano(m, o, pl) {
  const P = m.posicoes, I = m.indices, n = pl.n, off = pl.off, { u, v } = pl.base;
  const d = (k) => P[k * 3] * n[0] + P[k * 3 + 1] * n[1] + P[k * 3 + 2] * n[2] - off;
  const grade = new Set();
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    if (Math.abs(d(a)) > NO_PLANO || Math.abs(d(b)) > NO_PLANO || Math.abs(d(c)) > NO_PLANO) continue;
    for (const k of [a, b, c]) {
      const x = P[k * 3] * u[0] + P[k * 3 + 1] * u[1] + P[k * 3 + 2] * u[2];
      const y = P[k * 3] * v[0] + P[k * 3 + 1] * v[1] + P[k * 3 + 2] * v[2];
      grade.add(`${Math.floor(x / CELULA)},${Math.floor(y / CELULA)}`);
    }
  }
  return grade;
}

/**
 * Cada objeto da lista ganha o filamento da cor que cobre mais área dele (fora as
 * tampas). Perto de cada corte de uma borda de cor (bordas: [{ n, off, base, faixa,
 * cores: [a, b] }]), a outra cor da borda que sobrou na fatia (a ondinha da pintura)
 * vira a cor da fatia: a troca de cor fica exatamente no corte.
 * Devolve [{ objeto, filamento, parte: fração da área nessa cor, limpos: triângulos }].
 */
export function colorirPorFaixa(m, objetos, bordas = []) {
  const cor = m.pinturaCor, P = m.posicoes, I = m.indices;
  const novos = new Map();
  const saida = [];
  for (const o of objetos) {
    const areas = areasDasCores(m, o);
    let D = 0, total = 0;
    for (let s = 1; s <= ESTADO_MAXIMO; s++) {
      total += areas[s];
      if (areas[s] > (D ? areas[D] : 0)) D = s;
    }
    if (!D) continue;
    // as bordas que esta fatia toca (o corte passou nela) e a cor "do outro lado"
    const beiras = [];
    for (const b of bordas) {
      if (!b.cores || !b.cores.includes(D)) continue;
      const outra = b.cores[0] === D ? b.cores[1] : b.cores[0];
      if (!(outra >= 1 && outra <= ESTADO_MAXIMO) || outra === D) continue;
      const grade = contornoNoPlano(m, o, b);
      if (grade.size) beiras.push({ b, outra, grade });
    }
    const normal = mapaUm(D, 0);
    let limpos = 0;
    for (const { parte } of partesNormais(m, [o])) {
      for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
        let mapa = normal;
        if (beiras.length) {
          const a = I[t * 3] * 3, bb = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
          const cx = (P[a] + P[bb] + P[c]) / 3, cy = (P[a + 1] + P[bb + 1] + P[c + 1]) / 3, cz = (P[a + 2] + P[bb + 2] + P[c + 2]) / 3;
          for (const { b, outra, grade } of beiras) {
            const dist = cx * b.n[0] + cy * b.n[1] + cz * b.n[2] - b.off;
            if (Math.abs(dist) > b.faixa || Math.abs(dist) < NO_PLANO) continue;
            const { u, v } = b.base;
            const gx = Math.floor((cx * u[0] + cy * u[1] + cz * u[2]) / CELULA), gy = Math.floor((cx * v[0] + cy * v[1] + cz * v[2]) / CELULA);
            let perto = false;
            for (let i = -2; i <= 2 && !perto; i++) for (let j = -2; j <= 2 && !perto; j++) if (grade.has(`${gx + i},${gy + j}`)) perto = true;
            if (!perto) continue;
            if (mapa === normal) mapa = normal.slice();
            mapa[outra] = 0;
          }
        }
        const i0 = cor.inicio[t], i1 = cor.inicio[t + 1];
        if (i1 === i0) continue;
        const r = trocarCores(cor.codigos, i0, i1, mapa);
        if (r) {
          if (mapa !== normal && !iguaisNoMapa(r, trocarCores(cor.codigos, i0, i1, normal))) limpos++;
          novos.set(t, r);
        }
      }
      parte.extrusora = D;
    }
    o.extrusora = D;
    saida.push({ objeto: o, filamento: D, parte: total ? areas[D] / total : 1, limpos });
  }
  if (novos.size) m.pinturaCor = regravar(cor, m.indices.length / 3, novos);
  return saida;
}

const iguaisNoMapa = (a, b) => !!b && a.length === b.length && a.every((x, i) => x === b[i]);
