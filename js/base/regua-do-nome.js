// O chaveiro escolar: a régua do tamanho do nome, o enfeite que pousa em cima dele e a ponta que
// encosta no fim. Serve ao Balcão (planos/escolar.js) e à Personalização (esticar.js).
//
//   regua(r, x0, x1)  r: { y: [de baixo, de cima], miolo: [de baixo, de cima], passo, largura, inicio, fundos: [10 medidas] }
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { caixa, inflar, intersecao, mover, retangulo, subtrair, unir } from './formas2d.js';

/** Empurra a forma para a direita até ficar a "vao" da outra: quanto andou. */
export function encostar(parada, forma, vao) {
  const p = inflar(parada, vao), a = caixa(p), b = caixa(forma);
  let sim = a.x1 - b.x0, nao = a.x0 - b.x1;
  if (!intersecao(p, retangulo(a.x0 - 1, b.y0, a.x1 + 1, b.y1)).length) return sim;
  for (let i = 0; i < 14; i++) { const m = (sim + nao) / 2; if (intersecao(p, unir(mover(forma, m, 0), rastro(forma, m, sim))).length) nao = m; else sim = m; }
  return sim;
}
/** Os lugares por onde a forma passa entre um empurrão e outro (para não pular uma ponta fina). */
const rastro = (forma, de, ate) => unir(...Array.from({ length: 6 }, (_, i) => mover(forma, de + ((ate - de) * i) / 5, 0)));

/** O enfeite pousa no nome, perto do meio e onde ele fica mais baixo (fora do acento): { x, y } do pé dele. */
export function pousar(enfeite, branco) {
  const n = caixa(branco), e = caixa(enfeite), alvo = inflar(branco, 0.1), meio = (n.x0 + n.x1) / 2;
  let melhor = null;
  for (let k = -4; k <= 4; k++) {
    const x = meio + k * Math.min(1.5, n.largura / 20) - (e.x0 + e.x1) / 2;
    let livre = n.y1 + 1 - e.y0, bate = n.y0 - e.y0;
    // desce em passos: o primeiro toque vale (não atravessa o acento)
    for (let y = livre; y > bate; y -= 0.5) { if (intersecao(mover(enfeite, x, y), alvo).length) { bate = y; break; } livre = y; }
    for (let i = 0; i < 6; i++) { const m = (livre + bate) / 2; if (intersecao(mover(enfeite, x, m), alvo).length) bate = m; else livre = m; }
    const nota = livre + Math.abs(k) * 0.35;
    if (!melhor || nota < melhor.nota) melhor = { x, y: livre, nota };
  }
  return melhor;
}

/** A régua de x0 a x1: a faixa inteira e o miolo colorido, sem os risquinhos. */
export function regua(r, x0, x1) {
  const riscos = [];
  for (let k = Math.ceil((x0 - r.inicio) / r.passo), x; (x = r.inicio + k * r.passo) < x1 - r.passo / 2; k++) riscos.push(retangulo(x - r.largura / 2, r.miolo[1] - r.fundos[((k % 10) + 10) % 10], x + r.largura / 2, r.miolo[1] + 0.01));
  const miolo = retangulo(x0, r.miolo[0], x1, r.miolo[1]);
  return { faixa: retangulo(x0, r.y[0], x1, r.y[1]), miolo: riscos.length ? subtrair(miolo, unir(...riscos)) : miolo };
}
