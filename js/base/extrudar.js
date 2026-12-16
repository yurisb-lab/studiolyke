// Extrusão: polígonos planos (de js/base/formas2d.js) viram sólidos fechados entre duas
// alturas: tampa em cima, fundo embaixo e paredes. Cada ponto do contorno vira um vértice
// embaixo e um em cima, divididos com as paredes, então a malha sai fechada (cada aresta
// com duas faces), pronta para o fatiador. Tudo em mm; z para cima.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. A tampa é triangulada pelo earcut (ISC),
// registrado como 'earcut' em js/base/bibliotecas.js.

import { biblioteca } from './bibliotecas.js';
import { ArrayCrescente } from './malha.js';

/** Onde juntar os sólidos: posições (x, y, z) e triângulos (índices). */
export function novaMontagem() {
  return { pos: new ArrayCrescente(Float64Array, 4096), tri: new ArrayCrescente(Uint32Array, 4096) };
}

/**
 * Extruda os polígonos [{ fora, furos }] de z0 a z1 dentro da montagem.
 * (fora no sentido anti-horário e furos no horário, como poligonos() entrega.)
 * Devolve quantos triângulos entraram.
 */
export function extrudar(montagem, polis, z0, z1) {
  if (!(z1 > z0)) return 0;
  const earcut = biblioteca('earcut');
  const { pos, tri } = montagem;
  const antes = tri.tamanho / 3;
  for (const pl of polis) {
    const lacos = [pl.fora, ...pl.furos];
    const plano = [];
    const furosIdx = [];
    const base = pos.tamanho / 3; // vértice de baixo do ponto i = base + 2i; o de cima = base + 2i + 1
    let n = 0;
    const inicios = [];
    for (const l of lacos) {
      if (n) furosIdx.push(n);
      inicios.push(n);
      const k = l.length / 2;
      for (let i = 0; i < k; i++) {
        const x = l[i * 2], y = l[i * 2 + 1];
        plano.push(x, y);
        pos.push3(x, y, z0);
        pos.push3(x, y, z1);
      }
      n += k;
    }
    // paredes: aresta a -> b do laço (o sólido fica à esquerda), a normal para a direita (fora)
    lacos.forEach((l, j) => {
      const k = l.length / 2, i0 = inicios[j];
      for (let i = 0; i < k; i++) {
        const a = base + 2 * (i0 + i), b = base + 2 * (i0 + ((i + 1) % k));
        tri.push3(a, b, b + 1);
        tri.push3(a, b + 1, a + 1);
      }
    });
    // tampa (anti-horário visto de cima = normal para cima) e fundo (ao contrário)
    const t = tampa(plano, furosIdx, lacos.map((l) => l.length / 2), earcut);
    for (let i = 0; i < t.length; i += 3) {
      const p = t[i], q = t[i + 1], r = t[i + 2];
      tri.push3(base + 2 * p + 1, base + 2 * q + 1, base + 2 * r + 1);
      tri.push3(base + 2 * p, base + 2 * r, base + 2 * q);
    }
  }
  return tri.tamanho / 3 - antes;
}

/**
 * Triângulos da tampa (índices dos pontos, todos no sentido anti-horário). O earcut pula
 * pontos alinhados com os vizinhos; a parede usa todos, então o triângulo que passou
 * por cima de um ponto pulado é dividido nele (sem isso a malha ficaria com fresta).
 */
function tampa(plano, furosIdx, tamanhos, earcut) {
  const t = earcut(plano, furosIdx, 2);
  const tris = [];
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i], b = t[i + 1], c = t[i + 2];
    const ax = plano[a * 2], ay = plano[a * 2 + 1];
    const cruz = (plano[b * 2] - ax) * (plano[c * 2 + 1] - ay) - (plano[b * 2 + 1] - ay) * (plano[c * 2] - ax);
    tris.push(cruz >= 0 ? [a, b, c] : [a, c, b]);
  }
  const usado = new Uint8Array(plano.length / 2);
  for (const tr of tris) for (const v of tr) usado[v] = 1;
  let ini = 0;
  for (const k of tamanhos) {
    // trechos de pontos pulados entre dois pontos usados (a ... b)
    for (let i = 0; i < k; i++) {
      const a = ini + i;
      if (!usado[a] || usado[ini + ((i + 1) % k)]) continue;
      const meio = [];
      let j = (i + 1) % k;
      while (!usado[ini + j] && meio.length < k) { meio.push(ini + j); j = (j + 1) % k; }
      const b = ini + j;
      const ti = tris.findIndex((tr) => (tr[0] === a && tr[1] === b) || (tr[1] === a && tr[2] === b) || (tr[2] === a && tr[0] === b));
      if (ti < 0) continue;
      const tr = tris[ti];
      const c = tr[(tr.indexOf(b) + 1) % 3];
      const cadeia = [a, ...meio, b];
      tris.splice(ti, 1);
      for (let q = 0; q + 1 < cadeia.length; q++) tris.push([cadeia[q], cadeia[q + 1], c]);
      for (const v of meio) usado[v] = 1;
    }
    ini += k;
  }
  return tris.flat();
}

/** Volume (mm³) de uma faixa de triângulos fechada. */
export function volumeDe(posicoes, indices, t0 = 0, t1 = indices.length / 3) {
  let v = 0;
  for (let t = t0; t < t1; t++) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const ax = posicoes[a], ay = posicoes[a + 1], az = posicoes[a + 2];
    const bx = posicoes[b], by = posicoes[b + 1], bz = posicoes[b + 2];
    const cx = posicoes[c], cy = posicoes[c + 1], cz = posicoes[c + 2];
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}
