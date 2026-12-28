// Personalização (4.11c): o furo do lápis. É um furo redondo e deitado, por dentro da base, que
// atravessa o nome de ponta a ponta ou entra por um lado só (às vezes com uma caixinha em volta
// da boca, a "luva"). A base que acompanha o nome leva o furo junto, do mesmo tamanho.
//
// Tudo no quadro do texto desentortado. O furo corre no eixo x (ao longo do nome) ou y (de baixo
// para cima); "t" é a posição ao longo dele, "u" a posição de lado.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { area, arredondar, caixa, circulo, intersecao, poligonos, poligonosParaExtrudar, retangulo, separar, subtrair } from '../base/formas2d.js';
import { novaMontagem, extrudar } from '../base/extrudar.js';
import { caixaDosTris, corte, daVista, vistaDe } from './cortes.js';

const PAREDE = 1.2; // mm: a menor parede em volta do furo
const RAIO = [1.5, 12]; // mm: de canudo fino a caneta grossa
const CURTA = 0.12; // quanto da parede do furo pode faltar na base (o reforço completa)
const FATIAS = 14;
const VISTA = { x: 'direita', y: 'frente' }; // de onde o furo aparece redondo

/** Os furos redondos de uma forma: [{ x, y, r }]. */
export function furosRedondos(S) {
  return poligonos(S).flatMap((p) => p.furos).map((h) => {
    let s = 0, cx = 0, cy = 0;
    const n = h.length / 2;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, k = h[i * 2] * h[j * 2 + 1] - h[j * 2] * h[i * 2 + 1]; s += k; cx += (h[i * 2] + h[j * 2]) * k; cy += (h[i * 2 + 1] + h[j * 2 + 1]) * k; }
    const x = cx / (3 * s), y = cy / (3 * s), r = Math.sqrt(Math.abs(s) / 2 / Math.PI);
    let pior = 0;
    for (let i = 0; i < n; i++) pior = Math.max(pior, Math.abs(Math.hypot(h[i * 2] - x, h[i * 2 + 1] - y) - r));
    return { x, y, r, redondo: r >= 0.7 && r <= 15 && pior < Math.max(0.15, 0.1 * r) };
  }).filter((f) => f.redondo);
}

/** Um retângulo pelas medidas do furo (de lado, ao longo). */
const faixa = (eixo, u0, u1, t0, t1) => (eixo === 'x' ? retangulo(t0, u0, t1, u1) : retangulo(u0, t0, u1, t1));
const aoLongo = (eixo, c) => (eixo === 'x' ? [c.x0, c.x1] : [c.y0, c.y1]);
const deLado = (eixo, c) => (eixo === 'x' ? [c.y0, c.y1] : [c.x0, c.x1]);

/** Os pontos com o nome deitado, vistos ao longo do furo. */
function vistaAoLongo(P, giro, eixo) {
  const a = (-giro * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), Q = new Float64Array(P.length);
  for (let i = 0; i < P.length; i += 3) { Q[i] = c * P[i] - s * P[i + 1]; Q[i + 1] = s * P[i] + c * P[i + 1]; Q[i + 2] = P[i + 2]; }
  return vistaDe(Q, VISTA[eixo]);
}

/**
 * O furo deitado de uma das partes (as mesmas do lerBase), ou null:
 * { ip, eixo, u, z, r, t0, t1, abre0, abre1 }  abre: aquela ponta sai da peça.
 */
export function acharFuro(partes, giro) {
  for (const { ip, P, ix, tris } of partes) {
    const cx = caixaDosTris(P, ix, tris);
    if (cx.z1 - cx.z0 < 2 * (RAIO[0] + PAREDE)) continue; // chaveiro fino: não cabe furo deitado
    for (const eixo of ['y', 'x']) {
      const V = vistaAoLongo(P, giro, eixo), c = caixaDosTris(V, ix, tris), alto = c.z1 - c.z0, grupos = [];
      const S = (w) => corte(V, ix, tris, w);
      for (let k = 0; k < FATIAS; k++) {
        const w = c.z0 + ((k + 0.4137) / FATIAS) * alto;
        for (const f of furosRedondos(S(w))) {
          if (f.r < RAIO[0] || f.r > RAIO[1]) continue;
          const g = grupos.find((q) => Math.abs(q.x - f.x) < 0.3 && Math.abs(q.y - f.y) < 0.15 && Math.abs(q.r - f.r) < 0.15);
          if (g) g.ws.push(w); else grupos.push({ ...f, ws: [w] });
        }
      }
      const g = grupos.filter((q) => q.ws.length > 1).sort((a, b) => b.ws.length - a.ws.length)[0];
      if (!g) continue;
      // até onde o miolo do furo está vazio, para cada lado
      const miolo = circulo(g.x, g.y, 0.8 * g.r), vazio = (w) => area(intersecao(S(w), miolo)) < 0.01 * area(miolo);
      const ponta = (de, sinal, fim) => {
        let bom = de, ruim = null;
        while (ruim === null) {
          const w = bom + sinal * 1.5;
          if ((w - fim) * sinal >= 0) { if (vazio(fim - sinal * 0.05)) return [fim, true]; ruim = fim; } else if (vazio(w)) bom = w; else ruim = w;
        }
        for (let i = 0; i < 8; i++) { const m = (bom + ruim) / 2; if (vazio(m)) bom = m; else ruim = m; }
        return [bom, false];
      };
      const [w0, sai0] = ponta(g.ws[0], -1, c.z0), [w1, sai1] = ponta(g.ws[g.ws.length - 1], 1, c.z1);
      if (!sai0 && !sai1) continue; // um vazio lá dentro, sem boca
      const meio = { ip, eixo, u: g.x, z: g.y, r: g.r };
      return eixo === 'x' ? { ...meio, t0: w0, t1: w1, abre0: sai0, abre1: sai1 } : { ...meio, t0: -w1, t1: -w0, abre0: sai1, abre1: sai0 };
    }
  }
  return null;
}

/** Onde a base começa, em frente ao furo, do lado da boca (nada dela fica no caminho do lápis). */
function beirada({ eixo, r, abre0 }, u, base) {
  const f = intersecao(base, faixa(eixo, u - r - 0.5, u + r + 0.5, -1e3, 1e3));
  return f.length ? aoLongo(eixo, caixa(f))[abre0 ? 0 : 1] : null;
}

/** O vazio que o furo deixa numa fatia na altura do meio dele. */
export const vaoDoFuro = ({ eixo, u, r, t0, t1, abre0, abre1 }) => faixa(eixo, u - r, u + r, t0 - (abre0 ? 1 : 0), t1 + (abre1 ? 1 : 0));

/**
 * A caixinha em volta da boca, que passa do contorno das letras: { a, b, sobra, canto } (de lado
 * a lado do furo, quanto passa da base, quina), ou null.
 */
export function lerLuva(furo, S, contorno) {
  if (furo.abre0 === furo.abre1) return null;
  const { eixo, u, r, abre0 } = furo, boca = abre0 ? furo.t0 : furo.t1, dentro = abre0 ? 1 : -1, b = beirada(furo, u, contorno);
  const sobra = b === null ? 0 : (b - boca) * dentro;
  if (sobra < 0.4) return null;
  const f = separar(intersecao(S, faixa(eixo, -1e3, 1e3, ...[boca - dentro, boca + 0.9 * sobra * dentro].sort((x, y) => x - y))))
    .find((q) => { const [u0, u1] = deLado(eixo, caixa(q)); return u0 < u && u1 > u; });
  if (!f) return null;
  const [u0, u1] = deLado(eixo, caixa(f)), falta = Math.max(0, (u1 - u0) * 0.9 * sobra - area(f));
  if (u1 - u0 < 2 * r || u1 - u0 > 6 * r) return null;
  return { a: u0 - u, b: u1 - u, sobra, canto: Math.min((u1 - u0) / 2 - 0.05, Math.sqrt(falta / 0.43)) };
}

/** A caixinha no lugar: da boca até passar do fundo do furo. */
export function formaDaLuva({ eixo }, { u, boca, fundo, dentro }, { a, b, canto }) {
  const f = faixa(eixo, u + a, u + b, ...[boca, fundo + PAREDE * dentro].sort((x, y) => x - y));
  return canto > 0.05 ? arredondar(f, canto) : f;
}

/** O lugar do furo no arquivo, do jeito que formaDaLuva pede. */
export const lugarNoArquivo = ({ u, t0, t1, abre0 }) => ({ u, boca: abre0 ? t0 : t1, fundo: abre0 ? t1 : t0, dentro: abre0 ? 1 : -1 });

/**
 * O furo no nome novo. base: o contorno em volta das letras novas; velhas e letras: as do arquivo e
 * as novas. Devolve { u, boca, fundo, dentro, reforco } (reforco: a parede que faltar em volta).
 */
export function lugarDoFuro(furo, luva, base, velhas, letras) {
  const { eixo, r, t0, t1 } = furo, passa = furo.abre0 && furo.abre1, dentro = furo.abre0 ? 1 : -1, cl = caixa(letras), R = r + PAREDE;
  let u0 = furo.u;
  if (eixo === 'y') { const cv = caixa(velhas); u0 = cl.x0 + ((furo.u - cv.x0) / cv.largura) * cl.largura; }
  if (passa) {
    const [a, b] = aoLongo(eixo, caixa(base));
    // tem parede de ponta a ponta, mesmo embaixo do braço do T; numa ponta redonda (O) nada passa da base
    const reforco = b - a > 2 * R ? arredondar(faixa(eixo, u0 - R, u0 + R, a + 1.8, b - 1.8), 2) : [];
    return { u: u0, boca: a - 1, fundo: b + 1, dentro: 1, passa, reforco };
  }
  const em = (u) => {
    const b = beirada(furo, u, base);
    if (b === null) return null;
    const boca = b - (luva ? luva.sobra : 0) * dentro, fundo = boca + (t1 - t0) * dentro;
    const parede = faixa(eixo, u - R, u + R, ...[b, fundo + PAREDE * dentro].sort((x, y) => x - y));
    return { u, boca, fundo, dentro, reforco: parede, falta: area(subtrair(parede, base)) / area(parede) };
  };
  // perto de onde estava; anda para o lado se ali a base for curta demais para o furo
  let bom = em(u0);
  const [a, b] = deLado(eixo, caixa(base));
  if (eixo === 'y') for (let d = 1; d <= cl.largura / 3 && !(bom && bom.falta < CURTA); d++) for (const u of [u0 - d, u0 + d]) {
    if (u - R < a || u + R > b) continue;
    const p = em(u);
    if (p && (!bom || p.falta < bom.falta - 0.03)) bom = p;
  }
  return bom || { u: u0, boca: 0, fundo: 0, dentro, reforco: [] };
}

/** O furo como sólido, para tirar da base: { V, T } na vista (já girado com o nome). */
export function solidoDoFuro({ eixo, z, r }, { u, boca, fundo, dentro, passa }, giro) {
  const fora = passa ? boca : boca - dentro, [t0, t1] = [fora, fundo].sort((x, y) => x - y), m = novaMontagem();
  const redondo = poligonosParaExtrudar(circulo(u, z, r));
  if (eixo === 'x') extrudar(m, redondo, t0, t1); else extrudar(m, redondo, -t1, -t0);
  const V = daVista(m.pos.final(), VISTA[eixo]), a = (giro * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < V.length; i += 3) { const x = V[i], y = V[i + 1]; V[i] = c * x - s * y; V[i + 1] = s * x + c * y; }
  return { V, T: m.tri.final() };
}
