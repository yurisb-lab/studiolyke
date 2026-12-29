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
    // vértice de baixo do ponto único u = base + 2u; o de cima = base + 2u + 1. Pontos
    // repetidos (um furo encostando no contorno bem num canto) viram o mesmo vértice.
    const base = pos.tamanho / 3;
    const unico = [];
    const vistos = new Map();
    let n = 0;
    const inicios = [];
    for (const l of lacos) {
      if (n) furosIdx.push(n);
      inicios.push(n);
      const k = l.length / 2;
      for (let i = 0; i < k; i++) {
        const x = l[i * 2], y = l[i * 2 + 1];
        plano.push(x, y);
        const chave = `${x},${y}`;
        let u = vistos.get(chave);
        if (u === undefined) {
          u = vistos.size;
          vistos.set(chave, u);
          pos.push3(x, y, z0);
          pos.push3(x, y, z1);
        }
        unico.push(u);
      }
      n += k;
    }
    /** Os pontos (do plano) viram vértices únicos, sem dois iguais em seguida. */
    const vertices = (lista) => {
      const r = [];
      for (const i of lista) { const u = unico[i]; if (r[r.length - 1] !== u) r.push(u); }
      return r;
    };
    // pontos que caem no meio de uma aresta (o earcut pula pontos alinhados; o Clipper2 às
    // vezes entrega um furo encostando num ponto do contorno): a parede e a tampa são
    // divididas neles, senão a malha fica com fresta
    const naAresta = indiceDeArestas(plano);
    // paredes: aresta a -> b do laço (o sólido fica à esquerda), a normal para a direita (fora)
    lacos.forEach((l, j) => {
      const k = l.length / 2, i0 = inicios[j];
      for (let i = 0; i < k; i++) {
        const cadeia = vertices([i0 + i, ...naAresta(i0 + i, i0 + ((i + 1) % k)), i0 + ((i + 1) % k)]);
        for (let q = 0; q + 1 < cadeia.length; q++) {
          const a = base + 2 * cadeia[q], b = base + 2 * cadeia[q + 1];
          tri.push3(a, b, b + 1);
          tri.push3(a, b + 1, a + 1);
        }
      }
    });
    // tampa (anti-horário visto de cima = normal para cima) e fundo (ao contrário)
    const t = tampa(plano, furosIdx, earcut, naAresta);
    for (let i = 0; i < t.length; i += 3) {
      const p = unico[t[i]], q = unico[t[i + 1]], r = unico[t[i + 2]];
      if (p === q || q === r || r === p) continue;
      tri.push3(base + 2 * p + 1, base + 2 * q + 1, base + 2 * r + 1);
      tri.push3(base + 2 * p, base + 2 * r, base + 2 * q);
    }
  }
  return tri.tamanho / 3 - antes;
}

/**
 * Triângulos da tampa (índices dos pontos, todos no sentido anti-horário). Um triângulo
 * com um ponto no meio de uma aresta é dividido nele (leque a partir do canto oposto),
 * do mesmo jeito que a parede: assim cada aresta tem um par do outro lado.
 */
export function tampa(plano, furosIdx, earcut, naAresta) {
  const t = earcut(plano, furosIdx, 2);
  const fila = [];
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i], b = t[i + 1], c = t[i + 2];
    const ax = plano[a * 2], ay = plano[a * 2 + 1];
    const cruz = (plano[b * 2] - ax) * (plano[c * 2 + 1] - ay) - (plano[b * 2 + 1] - ay) * (plano[c * 2] - ax);
    // triângulo achatado (três pontos alinhados): não cobre nada; a aresta do vizinho
    // que passa pelo ponto do meio é dividida abaixo
    if (Math.abs(cruz) < 1e-8) continue;
    fila.push(cruz > 0 ? [a, b, c] : [a, c, b]);
  }
  const saida = [];
  let voltas = 0;
  while (fila.length) {
    const tr = fila.pop();
    let dividiu = false;
    for (let k = 0; k < 3 && voltas < 1e6; k++) {
      const a = tr[k], b = tr[(k + 1) % 3], c = tr[(k + 2) % 3];
      const meio = naAresta(a, b);
      if (!meio.length) continue;
      const cadeia = [a, ...meio, b];
      for (let q = 0; q + 1 < cadeia.length; q++) fila.push([cadeia[q], cadeia[q + 1], c]);
      dividiu = true;
      voltas++;
      break;
    }
    if (!dividiu) saida.push(tr[0], tr[1], tr[2]);
  }
  return saida;
}

/**
 * Índice dos pontos por x: naAresta(i, j) devolve os pontos que ficam no meio do segmento
 * i–j (alinhados, sem ser as pontas), em ordem de i para j. Os pontos vêm da grade de 1 µm
 * das formas, então "alinhado" é conta exata (folga bem abaixo de 1 µm²).
 */
export function indiceDeArestas(plano) {
  const n = plano.length / 2;
  const ordem = new Uint32Array(n);
  for (let i = 0; i < n; i++) ordem[i] = i;
  ordem.sort((p, q) => plano[p * 2] - plano[q * 2]);
  const xs = new Float64Array(n);
  for (let i = 0; i < n; i++) xs[i] = plano[ordem[i] * 2];
  // na grade de 1 µm, a conta de três pontos fora de linha dá pelo menos 1e-6 mm²: a folga nunca
  // passa da metade disso, senão, numa aresta comprida, um ponto quase alinhado contava como alinhado
  const FOLGA = 1e-7, TETO = 5e-7;
  const PERTO = 1e-9; // mm²: o mesmo ponto
  return (i, j) => {
    const ax = plano[i * 2], ay = plano[i * 2 + 1], bx = plano[j * 2], by = plano[j * 2 + 1];
    const dx = bx - ax, dy = by - ay;
    const L2 = dx * dx + dy * dy;
    if (L2 <= PERTO) return [];
    const folga = Math.min(TETO, FOLGA * Math.sqrt(L2));
    const x0 = Math.min(ax, bx) - 1e-6, x1 = Math.max(ax, bx) + 1e-6;
    const y0 = Math.min(ay, by) - 1e-6, y1 = Math.max(ay, by) + 1e-6;
    // primeiro ponto com x >= x0 (busca binária)
    let lo = 0, hi = n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x0) lo = m + 1; else hi = m; }
    const achados = [];
    for (let s = lo; s < n && xs[s] <= x1; s++) {
      const p = ordem[s];
      if (p === i || p === j) continue;
      const px = plano[p * 2], py = plano[p * 2 + 1];
      if (py < y0 || py > y1) continue;
      const cruz = dx * (py - ay) - dy * (px - ax);
      if (Math.abs(cruz) > folga) continue;
      const tt = ((px - ax) * dx + (py - ay) * dy) / L2;
      const da = (px - ax) ** 2 + (py - ay) ** 2, db = (px - bx) ** 2 + (py - by) ** 2;
      if (tt <= 0 || tt >= 1 || da <= PERTO || db <= PERTO) continue;
      achados.push([tt, p]);
    }
    achados.sort((u, v) => u[0] - v[0]);
    return achados.map((u) => u[1]);
  };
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
