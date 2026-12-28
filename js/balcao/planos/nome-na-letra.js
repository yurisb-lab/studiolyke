// Onde o nome cabe dentro da letra (etapa 4.7b): o app procura sozinho o lugar e o ângulo.
//
//   nomeReto     o maior retângulo de texto que cabe na letra. A letra vira um quadriculado de
//                0,5 mm; uma tabela de somas diz num passo só se um retângulo cai inteiro nela
//   nomeEmArco   letra por letra, numa roda que acompanha a barriga do C, do G, do O…
//   nomeNaLetra  tenta em pé, subindo pela perna; se ficar pequeno, tenta em arco e deitado
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { inflar, subtrair, unir, mover, girar, escalar, caixa, area, ESCALA } from '../../base/formas2d.js';

const PASSO = 0.5; // mm do quadriculado
const EM_PE = [50, 130, 5], DEITADO = [-25, 25, 5]; // graus: de, até, de quanto em quanto

/** O quadriculado da forma: quantos quadradinhos estão fora dela em cada retângulo (tabela de somas). */
function quadricular(forma) {
  const c = caixa(forma);
  if (!c) return null;
  const nx = Math.ceil(c.largura / PASSO) + 1, ny = Math.ceil(c.altura / PASSO) + 1, W = nx + 1;
  const somas = new Int32Array(W * (ny + 1));
  for (let j = 0; j < ny; j++) {
    const y = (c.y0 + (j + 0.5) * PASSO) * ESCALA, xs = [];
    for (const l of forma) for (let i = 0, k = l.length - 1; i < l.length; k = i++) {
      if ((l[i].y > y) !== (l[k].y > y)) xs.push((l[i].x + ((l[k].x - l[i].x) * (y - l[i].y)) / (l[k].y - l[i].y)) / ESCALA);
    }
    xs.sort((a, b) => a - b);
    let soma = 0, k = 0;
    for (let i = 0; i < nx; i++) {
      const x = c.x0 + (i + 0.5) * PASSO;
      while (k < xs.length && xs[k] < x) k++;
      soma += k % 2 ? 0 : 1;
      somas[(j + 1) * W + i + 1] = somas[j * W + i + 1] + soma;
    }
  }
  return { c, nx, ny, W, somas };
}

/** O lugar de um retângulo w × h (mm) dentro do quadriculado: o centro que dá a menor "nota". */
function achar(q, w, h, nota) {
  const a = Math.ceil(w / PASSO), b = Math.ceil(h / PASSO), { W, somas, c } = q;
  let m = null;
  for (let j = 0; j + b <= q.ny; j++) for (let i = 0; i + a <= q.nx; i++) {
    if (somas[(j + b) * W + i + a] - somas[j * W + i + a] - somas[(j + b) * W + i] + somas[j * W + i]) continue;
    const x = c.x0 + (i + a / 2) * PASSO, y = c.y0 + (j + b / 2) * PASSO, n = nota(x, y);
    if (!m || n < m.n) m = { x, y, n };
  }
  return m;
}

/**
 * O nome em linha reta dentro da forma (já com a margem tirada): { forma, altura, angulo } ou
 * null. nome: o texto com maiúsculas de 10 mm, centrado em 0,0. teto: a maior altura.
 */
export function nomeReto(util, nome, { teto = 7.5, angulos = EM_PE } = {}) {
  const cb = caixa(nome);
  let melhor = null;
  for (let g = angulos[0]; g <= angulos[1]; g += angulos[2]) {
    const q = quadricular(girar(util, -g));
    if (!q) continue;
    const a = (g * Math.PI) / 180;
    // à esquerda primeiro (como nas letras com perna); no empate, mais no meio da altura
    const nota = (x, y) => x * Math.cos(a) - y * Math.sin(a) + 0.05 * Math.abs(x * Math.sin(a) + y * Math.cos(a));
    const cabe = (alt) => achar(q, (cb.largura * alt) / 10, (cb.altura * alt) / 10, nota);
    // só interessa ângulo que ganha do melhor até aqui (ou empata, mais à esquerda)
    let lo = melhor ? Math.max(1, melhor.altura - 0.3) : 1, onde = cabe(lo);
    if (!onde) continue;
    let hi = teto;
    const noTeto = cabe(teto);
    if (noTeto) { lo = teto; onde = noTeto; } else for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2, x = cabe(m); if (x) { lo = m; onde = x; } else hi = m; }
    if (!melhor || lo > melhor.altura + 0.3 || (lo > melhor.altura - 0.3 && onde.n < melhor.onde.n)) melhor = { altura: lo, angulo: g, onde };
  }
  if (!melhor) return null;
  const { altura, angulo, onde } = melhor;
  return { forma: girar(mover(escalar(nome, altura / 10), onde.x, onde.y), angulo), altura, angulo };
}

/**
 * O nome numa roda dentro da forma (já com a margem tirada). letras: [{ forma, x0, x1 }], cada uma
 * com maiúsculas de 10 mm, na linha de base e começando em x = 0; x0 e x1 = o lugar na palavra.
 */
export function nomeEmArco(util, letras, { teto = 7.5 } = {}) {
  const c = caixa(util);
  if (!c || !letras.length) return null;
  const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2, total = letras[letras.length - 1].x1;
  const fazer = (alt, r, dx, meio) => letras.map((l) => {
    const k = alt / 10, a = meio + ((((l.x0 + l.x1) / 2 - total / 2) * k) / r) * (180 / Math.PI);
    const f = girar(mover(escalar(l.forma, k), (-(l.x1 - l.x0) / 2) * k, -alt * 0.45), a + 90);
    return mover(f, cx + dx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180));
  });
  const cabe = (...onde) => {
    const partes = fazer(...onde);
    // letra por letra: a primeira que não cabe já responde
    return partes.every((p) => !p.length || area(subtrair(p, util)) < 0.02) && partes;
  };
  let melhor = null;
  const H = c.altura;
  for (let r = H * 0.24; r < H * 0.5; r += Math.max(1, H * 0.02)) for (const dx of [0, H * 0.08, -H * 0.08]) for (const meio of [180, 200, 220]) {
    let lo = melhor ? melhor.altura + 0.15 : 1.5, partes = lo < teto && cabe(lo, r, dx, meio), hi = teto;
    if (!partes) continue;
    const noTeto = cabe(teto, r, dx, meio);
    if (noTeto) { lo = teto; partes = noTeto; } else for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2, p = cabe(m, r, dx, meio); if (p) { lo = m; partes = p; } else hi = m; }
    melhor = { altura: lo, partes, raio: r, angulo: meio };
    if (lo >= teto) return { ...melhor, forma: unir(...partes), arco: true };
  }
  return melhor && { ...melhor, forma: unir(...melhor.partes), arco: true };
}

const PEQUENO = 0.85; // abaixo disto do teto, vale tentar os outros jeitos

/** O nome no melhor lugar da letra: { forma, altura, arco? } ou null. margem: mm até a beirada. */
export function nomeNaLetra(letra, nome, letras, { margem = 1.6, teto = 7.5, arco = true } = {}) {
  const util = inflar(letra, -margem);
  let r = nomeReto(util, nome, { teto });
  if (r && r.altura >= teto * PEQUENO) return r;
  if (arco) { const a = nomeEmArco(util, letras, { teto }); if (a && (!r || a.altura > r.altura * 1.12)) r = a; }
  if (r && r.altura >= teto * PEQUENO) return r;
  const d = nomeReto(util, nome, { teto, angulos: DEITADO });
  return d && (!r || d.altura > r.altura * 1.12) ? d : r;
}
