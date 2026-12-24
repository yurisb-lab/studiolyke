// A argola que nasce da peça e o furo para o cordão: onde ficam, o desenho e se a parede dá.
// A prévia e a operação usam as mesmas contas.
//
// Nada aqui muda a malha. Escrito do zero para o Fatiador L.Y.K.E 3D.

import { eixosDaFace } from './superficie.js';
import { ARGOLA, PAREDE } from '../padroes.js';

const VOLTAS = 24; // pontos em volta do furo onde a parede é medida
const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const limitar = (x, a, b, padrao) => (x != null && Number.isFinite(Number(x)) ? Math.min(b, Math.max(a, Number(x))) : padrao);

/** Medidas pedidas, dentro dos limites. */
export const medidas = (p) => ({
  furo: limitar(p.furo, ARGOLA.furoMin, ARGOLA.furoMax, ARGOLA.furo),
  parede: limitar(p.parede, PAREDE, ARGOLA.paredeMax, ARGOLA.parede),
  espessura: limitar(p.espessura, ARGOLA.espessuraMin, ARGOLA.espessuraMax, ARGOLA.espessura),
});

/**
 * Onde a argola fica. [t0, t1): os triângulos do objeto. Devolve { E (direita, eixo do furo, para
 * fora), centro (do lado chato, na superfície), alto (do centro do furo), R, r, esp, funda, deitada, noAr }.
 * Deitada (o furo olha para cima), ela desce até a mesa quando o toque foi perto dela.
 */
export function lugarDaArgola(malha, p, [t0, t1]) {
  const E = eixosDaFace(p.normal, p.giro || 0), m = medidas(p), centro = p.ponto.slice(), deitada = Math.abs(E[1][2]) > 0.9;
  let noAr = false;
  if (deitada) {
    let chao = Infinity;
    for (let i = t0 * 3; i < t1 * 3; i++) chao = Math.min(chao, malha.posicoes[malha.indices[i] * 3 + 2]);
    const baixo = Math.max(0, centro[2] - m.espessura / 2 - chao);
    centro[2] = chao + m.espessura / 2 + (baixo < ARGOLA.assenta ? 0 : baixo);
    noAr = baixo >= ARGOLA.assenta;
  }
  return { E, centro, alto: m.furo / 2 + ARGOLA.sobe, R: m.furo / 2 + m.parede, r: m.furo / 2, esp: m.espessura, funda: ARGOLA.funda, deitada, noAr };
}

/** Contorno de fora da argola no plano dela: [x, y, x, y…], x = direita, y = para fora da peça. */
export function contornoDaArgola({ R, alto, funda }, n = 32) {
  const l = [-R, -funda, R, -funda];
  for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n; l.push(R * Math.cos(a), alto + R * Math.sin(a)); }
  return l;
}

export const circulo2 = (x, y, r, n = 32) => Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n; return [x + r * Math.cos(a), y + r * Math.sin(a)]; }).flat();

/** Pares de pontos (linhas) de um contorno do plano (eixos a e b) posto em "origem". */
function linhasDe(contorno, origem, a, b, saida) {
  const n = contorno.length / 2, em = (i) => [0, 1, 2].map((e) => origem[e] + contorno[(i % n) * 2] * a[e] + contorno[(i % n) * 2 + 1] * b[e]);
  for (let i = 0; i < n; i++) saida.push(...em(i), ...em(i + 1));
}

/** O desenho da argola na peça (a prévia). */
export function linhasDaArgola(l) {
  const s = [];
  for (const lado of [-0.5, 0.5]) {
    const o = l.centro.map((x, e) => x + lado * l.esp * l.E[1][e]);
    linhasDe(contornoDaArgola({ ...l, funda: 0 }), o, l.E[0], l.E[2], s);
    linhasDe(circulo2(0, l.alto, l.r), o, l.E[0], l.E[2], s);
  }
  return Float32Array.from(s);
}

/**
 * O furo reto, da face tocada até sair do outro lado. [t0, t1): os triângulos da parte.
 * Devolve { E, r, fundo (mm até sair), alto (mm acima do ponto), fora (pontos em volta, com
 * a parede mínima, que caem fora da peça), espessura }.
 */
export function medirFuro(malha, p, [t0, t1], sinal = 1) {
  const E = eixosDaFace(p.normal, 0), r = medidas(p).furo / 2, R = r + PAREDE, P = malha.posicoes, I = malha.indices;
  const pontos = [[0, 0]];
  for (const q of [r, R]) for (let i = 0; i < VOLTAS; i++) { const a = (2 * Math.PI * (i + 0.37)) / VOLTAS; pontos.push([q * Math.cos(a), q * Math.sin(a)]); }
  const cruza = pontos.map(() => []); // [altura, entra (+1) ou sai (−1)]
  for (let t = t0; t < t1; t++) {
    const q = [];
    for (let k = 0; k < 3; k++) { const v = I[t * 3 + k] * 3, d = [P[v] - p.ponto[0], P[v + 1] - p.ponto[1], P[v + 2] - p.ponto[2]]; q.push(escalar(d, E[0]), escalar(d, E[1]), escalar(d, E[2])); }
    if (Math.min(q[0], q[3], q[6]) > R || Math.max(q[0], q[3], q[6]) < -R || Math.min(q[1], q[4], q[7]) > R || Math.max(q[1], q[4], q[7]) < -R) continue;
    const D = (q[4] - q[7]) * (q[0] - q[6]) + (q[6] - q[3]) * (q[1] - q[7]);
    if (Math.abs(D) < 1e-12) continue;
    pontos.forEach(([x, y], i) => {
      const a = ((q[4] - q[7]) * (x - q[6]) + (q[6] - q[3]) * (y - q[7])) / D, b = ((q[7] - q[1]) * (x - q[6]) + (q[0] - q[6]) * (y - q[7])) / D, c = 1 - a - b;
      if (a >= 0 && b >= 0 && c >= 0) cruza[i].push([a * q[2] + b * q[5] + c * q[8], Math.sign(D) * sinal]);
    });
  }
  let fundo = 0, alto = 0, fora = 0, espessura = 0;
  cruza.forEach((l, i) => {
    // entra pela face mais perto da tocada e sai na primeira que olha para o outro lado
    const entra = l.filter((x) => x[1] > 0).sort((x, y) => Math.abs(x[0]) - Math.abs(y[0]))[0];
    const sai = entra && l.filter((x) => x[1] < 0 && x[0] < entra[0]).sort((x, y) => y[0] - x[0])[0];
    if (!sai || Math.abs(entra[0]) > R * 1.5) { fora++; return; }
    if (i > VOLTAS) return; // (os de fora só medem a parede)
    fundo = Math.max(fundo, -sai[0]);
    alto = Math.max(alto, entra[0]);
    if (!i) espessura = entra[0] - sai[0];
  });
  return { E, r, fundo, alto, fora, espessura };
}

/** O desenho do furo: a boca, a saída e o caminho. */
export function linhasDoFuro(f, ponto) {
  const s = [], c = circulo2(0, 0, f.r);
  for (const h of [f.alto, -f.fundo]) linhasDe(c, ponto.map((x, e) => x + h * f.E[2][e]), f.E[0], f.E[1], s);
  for (let i = 0; i < 4; i++) for (const h of [f.alto, -f.fundo]) s.push(...[0, 1, 2].map((e) => ponto[e] + h * f.E[2][e] + c[i * 16] * f.E[0][e] + c[i * 16 + 1] * f.E[1][e]));
  return Float32Array.from(s);
}
