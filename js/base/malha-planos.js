// Divide os triângulos de uma malha em planos paralelos (x, y ou z = valor), sem tirar nada: a
// superfície é a mesma, só com pontos novos nas alturas pedidas. A malha fechada continua
// fechada, porque o ponto novo de cada aresta é um só para os dois triângulos dela. Serve para
// torcer, dobrar e enrolar: sem pontos no caminho, uma parede reta não tem como virar curva.
//
//   dividirEmPlanos(V, T, eixo, valores) → { V, T, de }   de[t] = o triângulo de onde veio cada um
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

const JUNTO = 1e-6; // mm: ponto mais perto do plano que isso já está nele

export function dividirEmPlanos(V, T, eixo, valores) {
  const planos = [...valores].sort((a, b) => a - b), n = V.length / 3, novos = [], meios = new Map();
  let total = n;
  const cota = (i) => (i < n ? V[i * 3 + eixo] : novos[(i - n) * 3 + eixo]);
  const coord = (i, e) => (i < n ? V[i * 3 + e] : novos[(i - n) * 3 + e]);
  // o ponto da aresta (a, b) no plano k; a conta sai sempre da mesma ponta, para dar o mesmo número
  const meio = (a, b, k) => {
    const [p, q] = a < b ? [a, b] : [b, a], chave = `${p}/${q}/${k}`;
    let i = meios.get(chave);
    if (i !== undefined) return i;
    const f = (planos[k] - cota(p)) / (cota(q) - cota(p));
    for (let e = 0; e < 3; e++) novos.push(e === eixo ? planos[k] : coord(p, e) + (coord(q, e) - coord(p, e)) * f);
    i = total++;
    meios.set(chave, i);
    return i;
  };
  // o primeiro plano acima de c
  const acima = (c) => { let a = 0, b = planos.length; while (a < b) { const m = (a + b) >> 1; if (planos[m] > c + JUNTO) b = m; else a = m + 1; } return a; };
  const saida = [], de = [];
  for (let t = 0; t < T.length; t += 3) {
    let poli = [T[t], T[t + 1], T[t + 2]];
    const c = poli.map(cota), menor = Math.min(...c), maior = Math.max(...c);
    // cada aresta com os pontos de todos os planos que ela cruza, na ordem
    const volta = [];
    for (let e = 0; e < 3; e++) {
      const a = poli[e], b = poli[(e + 1) % 3], ca = c[e], cb = c[(e + 1) % 3];
      volta.push(a);
      const k0 = acima(Math.min(ca, cb)), l = [];
      for (let k = k0; k < planos.length && planos[k] < Math.max(ca, cb) - JUNTO; k++) l.push(meio(a, b, k));
      volta.push(...(ca <= cb ? l : l.reverse()));
    }
    if (volta.length === 3) { saida.push(...poli); de.push(t / 3); continue; }
    // de baixo para cima: cada faixa entre dois planos é um polígono convexo
    poli = volta;
    for (let k = acima(menor); k < planos.length && planos[k] < maior - JUNTO; k++) {
      const lado = poli.map((i) => { const d = cota(i) - planos[k]; return Math.abs(d) <= JUNTO ? 0 : Math.sign(d); });
      leque(poli.filter((_, i) => lado[i] <= 0), saida, de, t / 3, cota);
      poli = poli.filter((_, i) => lado[i] >= 0);
    }
    leque(poli, saida, de, t / 3, cota);
  }
  const P = new Float64Array(total * 3);
  P.set(V);
  P.set(novos, n * 3);
  return { V: P, T: Uint32Array.from(saida), de: Uint32Array.from(de) };
}

/** Os triângulos de uma faixa convexa (até 5 pontos, os de baixo e os de cima no mesmo plano). */
function leque(p, saida, de, t, cota) {
  const n = p.length;
  if (n < 3) return;
  // começa num ponto que não esteja no meio de uma linha reta do contorno
  let s = 0;
  if (n > 3) { const menor = Math.min(...p.map(cota)); s = p.findIndex((i, k) => cota(i) - menor <= JUNTO && cota(p[(k + 1) % n]) - menor > JUNTO); if (s < 0) s = 0; }
  for (let i = 1; i + 1 < n; i++) { saida.push(p[s], p[(s + i) % n], p[(s + i + 1) % n]); de.push(t); }
}
