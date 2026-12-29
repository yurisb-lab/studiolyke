// O furo deitado do lápis: um furo redondo por dentro da base, que atravessa o nome de ponta a
// ponta ou entra por um lado só (às vezes com uma caixinha em volta da boca, a "luva"). Serve à
// Personalização (o furo do arquivo acompanha o nome novo) e ao Balcão (nome no lápis e alfabeto).
//
// O furo corre no eixo x (ao longo do nome) ou y (de baixo para cima); "t" é a posição ao longo
// dele, "u" a posição de lado, "z" a altura do meio dele.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { area, arredondar, caixa, circulo, intersecao, poligonosParaExtrudar, retangulo, subtrair } from './formas2d.js';
import { novaMontagem, extrudar } from './extrudar.js';
import { comSolidos } from './solidos.js';

export const PAREDE = 1.2; // mm: a menor parede em volta do furo
const CURTA = 0.12; // quanto da parede do furo pode faltar na base (o reforço completa)

/** Um retângulo pelas medidas do furo (de lado, ao longo). */
export const faixa = (eixo, u0, u1, t0, t1) => (eixo === 'x' ? retangulo(t0, u0, t1, u1) : retangulo(u0, t0, u1, t1));
export const aoLongo = (eixo, c) => (eixo === 'x' ? [c.x0, c.x1] : [c.y0, c.y1]);
export const deLado = (eixo, c) => (eixo === 'x' ? [c.y0, c.y1] : [c.x0, c.x1]);

/** Onde a base começa, em frente ao furo, do lado da boca (nada dela fica no caminho do lápis). */
export function beirada({ eixo, r, abre0 }, u, base) {
  const f = intersecao(base, faixa(eixo, u - r - 0.5, u + r + 0.5, -1e3, 1e3));
  return f.length ? aoLongo(eixo, caixa(f))[abre0 ? 0 : 1] : null;
}

/** A caixinha no lugar: da boca até passar do fundo do furo. */
export function formaDaLuva({ eixo }, { u, boca, fundo, dentro }, { a, b, canto }) {
  const f = faixa(eixo, u + a, u + b, ...[boca, fundo + PAREDE * dentro].sort((x, y) => x - y));
  return canto > 0.05 ? arredondar(f, canto) : f;
}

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

/** O furo como sólido, para tirar da base: { V, T } (já girado com o nome). */
export function solidoDoFuro({ eixo, z, r }, { u, boca, fundo, dentro, passa }, giro = 0) {
  const fora = passa ? boca : boca - dentro, [t0, t1] = [fora, fundo].sort((x, y) => x - y), m = novaMontagem();
  const redondo = poligonosParaExtrudar(circulo(u, z, r));
  if (eixo === 'x') extrudar(m, redondo, t0, t1); else extrudar(m, redondo, -t1, -t0);
  // de pé para deitado: o de lado e a altura do furo, e ao longo dele
  const P = m.pos.final(), V = new Float64Array(P.length);
  for (let i = 0; i < P.length; i += 3) { V[i] = eixo === 'x' ? P[i + 2] : P[i]; V[i + 1] = eixo === 'x' ? P[i] : -P[i + 2]; V[i + 2] = P[i + 1]; }
  const a = (giro * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < V.length; i += 3) { const x = V[i], y = V[i + 1]; V[i] = c * x - s * y; V[i + 1] = s * x + c * y; }
  return { V, T: m.tri.final() };
}

/**
 * Para o "solidos" do montarPeca: o que "encher(montagem)" põe, sem os furos. furos: os de
 * solidoDoFuro. Precisa do manifold carregado (js/base/solidos.js).
 */
export const comFuros = (enchimentos, furos) => (m) => {
  const { V, T } = comSolidos(({ de, soma, menos }) => {
    const solidos = enchimentos.map((encher) => { const s = novaMontagem(); return encher(s) ? de({ V: s.pos.final(), T: s.tri.final() }) : null; });
    return menos(soma(solidos), furos.map(de));
  });
  // pontos a menos de 1 µm viram um só (na mesa, iam cair no mesmo lugar), e o triângulo que sumiu sai
  const v0 = m.pos.tamanho / 3, t0 = m.tri.tamanho, vistos = new Map(), novo = new Uint32Array(V.length / 3);
  for (let i = 0; i < V.length; i += 3) {
    const [x, y, z] = [V[i], V[i + 1], V[i + 2]].map((v) => Math.round(v * 1000) / 1000), chave = `${x},${y},${z}`;
    if (!vistos.has(chave)) { vistos.set(chave, v0 + vistos.size); m.pos.push3(x, y, z); }
    novo[i / 3] = vistos.get(chave);
  }
  for (let i = 0; i < T.length; i += 3) { const [a, b, c] = [novo[T[i]], novo[T[i + 1]], novo[T[i + 2]]]; if (a !== b && b !== c && c !== a) m.tri.push3(a, b, c); }
  return (m.tri.tamanho - t0) / 3;
};
