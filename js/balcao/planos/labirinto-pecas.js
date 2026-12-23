// As peças da caixa labirinto (bloco P, etapas P5a e P5b): o pote, com os canais cavados
// por fora, e a capa, com um pino por dentro que corre neles.
//
//   medidasDaCaixa(r)             todas as medidas, num lugar só
//   raioDoLabirinto(m, lab)       o raio do pote em cada ponto (é o que cava os canais)
//   pote(m, lab) e capa(m, …)     os anéis do torno (js/base/torno.js)
//   conferirCaminho(m, lab, p)    leva o pino pelo caminho inteiro e devolve a menor folga
//
// O pote imprime em pé e a capa com a boca para cima. Os lados dos canais e do pino têm
// 45°: nada precisa de suporte. Na capa impressa o pino fica no ângulo π; virada para
// fechar a caixa (x troca de sinal), ele cai no ângulo 0, a coluna da partida.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { angulosDaVolta, tornear } from '../../base/torno.js';
import { DIFICULDADES } from './labirinto-caminho.js';

const VOLTA = 2 * Math.PI;
export const CANAL = Object.freeze({
  fundura: 2.2, // mm
  meia: 1.2, // mm: metade da largura no fundo do canal (em cima, soma a fundura)
  crista: 1.2, // mm: parede entre dois canais, na superfície
  parede: 1.2, // mm: atrás do canal, até o lado de dentro
});
const PINO = Object.freeze({ ponta: 1, sobra: 0.3 }); // mm: raio da ponta; vão entre ela e o fundo do canal
export const FUNDO = 2, PAREDE_CAPA = 2, TOPO_CAPA = 2.4; // mm
const ALTURA_PE = 8, ALTURA_PE_TESTE = 4;
const BOCA_AO_PINO = 4.4; // mm da boca da capa ao meio do pino
const VAO_TOPO = 0.5; // mm entre a borda do pote e o teto da capa
const CHANFRO = 0.6;
export const CHANFRO_TOPO = 0.8;
const PASSO = 0.8; // mm: passo da malha em volta
export const MEIA_BOCA = CANAL.meia + CANAL.fundura; // metade do canal na superfície
export const FOLGA_MINIMA = 0.15; // mm: menos que isso no caminho, o pino raspa

/**
 * Todas as medidas da caixa. r: { diametro, altura } por dentro, folgaGiro (por lado),
 * dificuldade e fora ('canelado' | 'facetado' | 'liso'). teste: o anel de teste, com um
 * canal só, em volta, e a saída.
 */
export function medidasDaCaixa(r, { teste = false, folga = r.folgaGiro } = {}) {
  const dentro = r.diametro / 2;
  const canal = dentro + CANAL.parede; // raio no fundo do canal
  const labirinto = canal + CANAL.fundura; // raio da superfície do pote
  const capa = labirinto + folga; // raio de dentro da capa
  const pe = teste ? ALTURA_PE_TESTE : ALTURA_PE;
  const primeira = pe + BOCA_AO_PINO; // altura do meio da linha de baixo
  const resto = MEIA_BOCA + CANAL.crista; // do meio da última linha até a borda
  const minimo = 2 * MEIA_BOCA + CANAL.crista;
  const passo = teste ? minimo : Math.max(minimo, DIFICULDADES[r.dificuldade].passo);
  const topo = teste ? primeira + resto : FUNDO + r.altura;
  const linhas = teste ? 1 : Math.max(2, Math.floor((topo - resto - primeira) / passo + 1e-9) + 1);
  const subida = linhas > 1 ? (topo - resto - primeira) / (linhas - 1) : 0;
  return {
    dentro, canal, labirinto, capa, folga, pe, topo, primeira, linhas, subida, teste,
    colunas: Math.floor((VOLTA * labirinto) / passo + 1e-9),
    fora: capa + PAREDE_CAPA, // raio de fora no ponto mais fino
    estilo: r.fora,
    pino: { ponta: PINO.ponta, altura: CANAL.fundura + folga - PINO.sobra, z: BOCA_AO_PINO },
    alturaCapa: topo - pe + (teste ? 0 : VAO_TOPO + TOPO_CAPA),
  };
}

export const anguloDaColuna = (m, c) => (VOLTA * c) / m.colunas;
export const alturaDaLinha = (m, l) => m.primeira + l * m.subida;

/** Distância entre dois ângulos, de -π a π. */
const desvio = (a, b) => { const d = (((a - b) % VOLTA) + VOLTA) % VOLTA; return d > Math.PI ? d - VOLTA : d; };

/** Fundura (0 a 1) de um canal reto a uma distância d do meio dele. */
const perfil = (d, fundo, boca) => Math.max(0, Math.min(1, (boca - Math.abs(d)) / (boca - fundo)));

/** O raio da superfície do pote em (ângulo, altura): a borda do pé para cima. */
export function raioDoLabirinto(m, lab) {
  // em volta, as distâncias viram ângulos; o fundo do canal é medido no raio do fundo
  const fundoA = CANAL.meia / m.canal, bocaA = MEIA_BOCA / m.labirinto;
  return (a, z) => {
    const passoA = VOLTA / m.colunas;
    const c0 = ((Math.round(a / passoA) % m.colunas) + m.colunas) % m.colunas;
    const da = desvio(a, anguloDaColuna(m, c0));
    let f = 0;
    const l1 = m.linhas > 1 ? Math.max(0, Math.min(m.linhas - 1, Math.floor((z - m.primeira) / m.subida))) : 0;
    for (let l = l1; l <= Math.min(l1 + 1, m.linhas - 1); l++) {
      const dz = z - alturaDaLinha(m, l), casa = l * m.colunas + c0;
      const pa = perfil(da, fundoA, bocaA), pz = perfil(dz, CANAL.meia, MEIA_BOCA);
      f = Math.max(f, Math.min(pa, pz)); // a casa
      const lado = da >= 0 ? casa : l * m.colunas + ((c0 + m.colunas - 1) % m.colunas);
      if (lab.direita[lado]) f = Math.max(f, pz); // o canal deitado
      const sobe = lab.cima[casa] || casa === lab.saida, desce = l > 0 && lab.cima[casa - m.colunas];
      if ((dz >= 0 && sobe) || (dz <= 0 && desce)) f = Math.max(f, pa); // o canal em pé
    }
    return m.labirinto - CANAL.fundura * f;
  };
}

/** O lado de fora da capa e do pé: { raio(ângulo), marcas }. riscos: quantos riscos no anel de teste. */
function ladoDeFora(m, riscos = 0) {
  if (riscos) {
    // riscos em pé, do lado oposto ao do pino
    const meio = 1 / m.fora, rampa = 0.6 / m.fora, onde = Array.from({ length: riscos }, (_, i) => ((i - (riscos - 1) / 2) * 5) / m.fora);
    return {
      raio: (a) => m.fora + 0.8 * Math.max(...onde.map((o) => perfil(desvio(a, o), meio, meio + rampa))),
      marcas: onde.flatMap((o) => [-meio - rampa, -meio, meio, meio + rampa].map((x) => o + x)),
    };
  }
  if (m.teste || m.estilo === 'liso') return { raio: () => m.fora, marcas: [] };
  if (m.estilo === 'facetado') {
    const n = 12, p = VOLTA / n;
    return {
      raio: (a) => m.fora / Math.cos(a - p * Math.round(a / p)),
      marcas: Array.from({ length: n }, (_, i) => (i + 0.5) * p),
    };
  }
  const n = 4 * Math.round((VOLTA * m.fora) / 7 / 4); // múltiplo de 4: igual visto dos dois lados
  return { raio: (a) => m.fora + 0.45 * (1 + Math.cos(n * a)), marcas: Array.from({ length: 2 * n }, (_, i) => (i * VOLTA) / (2 * n)) };
}

/** Raio de fora mais largo (a caixa fechada). */
export function raioMaximo(m) {
  const { raio, marcas } = ladoDeFora(m);
  return Math.max(raio(0), ...marcas.map(raio));
}

/** O pote (ou o anel de dentro do teste): { angulos, alturas, raio, por(montagem) }. */
export function pote(m, lab) {
  const raio = raioDoLabirinto(m, lab), fora = ladoDeFora(m);
  const marcas = [...fora.marcas];
  for (let c = 0; c < m.colunas; c++) for (const s of [-1, 1]) marcas.push(anguloDaColuna(m, c) + (s * CANAL.meia) / m.canal, anguloDaColuna(m, c) + (s * MEIA_BOCA) / m.labirinto);
  const angulos = angulosDaVolta(marcas, PASSO / m.labirinto);
  const alturas = [m.pe];
  for (let l = 0; l < m.linhas; l++) for (const d of [-MEIA_BOCA, -CANAL.meia, CANAL.meia, MEIA_BOCA]) alturas.push(alturaDaLinha(m, l) + d);
  alturas.push(m.topo - CHANFRO);
  const noTopo = (a) => Math.min(raio(a, m.topo), m.labirinto - CHANFRO); // borda chanfrada: a capa entra fácil
  const aneis = [
    { r: (a) => fora.raio(a) - CHANFRO, z: 0 }, { r: fora.raio, z: CHANFRO }, { r: fora.raio, z: m.pe },
    ...alturas.map((z) => ({ r: (a) => raio(a, z), z })), { r: noTopo, z: m.topo }, { r: m.dentro, z: m.topo },
  ];
  if (m.teste) aneis.push({ r: m.dentro, z: 0 });
  else { aneis.unshift({ centro: true, z: 0 }); aneis.push({ r: m.dentro, z: FUNDO }, { centro: true, z: FUNDO }); }
  return { angulos, alturas: [...alturas, m.topo], raio, noTopo, por: (montagem) => tornear(montagem, angulos, aneis) };
}

/** Quanto o pino sai da parede da capa a uma distância d do meio dele (mm). */
export const saidaDoPino = (m, d) => m.pino.altura * Math.max(0, Math.min(1, (m.pino.ponta + m.pino.altura - d) / m.pino.altura));

/**
 * A capa como sai da impressora, com a boca para cima (ou o anel de fora do teste).
 * desde: altura onde o torno começa (embaixo dela fica a fatia do nome).
 */
export function capa(m, { desde = 0, riscos = 0 } = {}) {
  const fora = ladoDeFora(m, riscos), H = m.alturaCapa, zPino = H - m.pino.z;
  const alcance = m.pino.ponta + m.pino.altura, fino = 0.35;
  const n = Math.ceil(alcance / fino) + 1;
  const perto = Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) * fino);
  const angulos = angulosDaVolta([...fora.marcas, ...perto.map((d) => Math.PI + d / m.capa)], PASSO / m.fora);
  const dentro = (z) => (a) => m.capa - saidaDoPino(m, Math.hypot(m.capa * desvio(a, Math.PI), z - zPino));
  const teto = m.teste ? 0 : TOPO_CAPA;
  const alturasPino = perto.map((d) => zPino + d).filter((z) => z > teto + 0.1 && z < H - CHANFRO - 0.05).reverse();
  const aneis = [
    ...(desde ? [{ r: (a) => fora.raio(a) - CHANFRO_TOPO, z: desde }] : [{ r: (a) => fora.raio(a) - CHANFRO, z: 0 }]),
    { r: fora.raio, z: desde ? desde + CHANFRO_TOPO : CHANFRO }, { r: fora.raio, z: H },
    { r: m.capa + CHANFRO, z: H }, { r: m.capa, z: H - CHANFRO },
    ...alturasPino.map((z) => ({ r: dentro(z), z })), { r: m.capa, z: teto },
  ];
  if (!m.teste) { aneis.unshift({ centro: true, z: desde }); aneis.push({ centro: true, z: teto }); }
  /** Contorno da tampa (a fatia do nome), do tamanho do primeiro anel: [x, y, x, y, …]. */
  const contorno = () => Array.from(angulos).flatMap((a) => { const r = fora.raio(a) - CHANFRO_TOPO; return [r * Math.cos(a), r * Math.sin(a)]; });
  return { angulos, contorno, por: (montagem) => tornear(montagem, angulos, aneis) };
}

/** O raio da malha do pote (e não o da conta) em (ângulo, altura), triângulo por triângulo. */
export function raioNaMalha(m, p) {
  const { angulos: A, alturas: Z } = p, n = A.length;
  const valores = Z.map((z) => Float64Array.from(A, (a) => (z === m.topo ? p.noTopo(a) : p.raio(a, z))));
  const buscar = (l, x) => { let lo = 0, hi = l.length - 1; while (lo < hi) { const k = (lo + hi + 1) >> 1; if (l[k] <= x) lo = k; else hi = k - 1; } return lo; };
  return (a, z) => {
    const ang = ((a % VOLTA) + VOLTA) % VOLTA;
    const j = buscar(A, ang), k = (j + 1) % n, i = Math.min(Z.length - 2, buscar(Z, z));
    const u = (ang - A[j]) / ((k ? A[k] : VOLTA) - A[j]), v = (z - Z[i]) / (Z[i + 1] - Z[i]);
    const a0 = valores[i][j], a1 = valores[i][k], b0 = valores[i + 1][j], b1 = valores[i + 1][k];
    // a mesma diagonal do torno
    if (Math.abs(a0 - b1) >= Math.abs(a1 - b0) - 1e-9) return u >= v ? a0 + u * (a1 - a0) + v * (b1 - a1) : a0 + v * (b0 - a0) + u * (b1 - b0);
    return u + v <= 1 ? a0 + u * (a1 - a0) + v * (b0 - a0) : b1 + (1 - u) * (b0 - b1) + (1 - v) * (a1 - b1);
  };
}

/** Vão (mm, na direção do raio) entre o pino e o pote com o pino no ponto; negativo = bate. */
export function vaoDoPino(m, raio, angulo, z) {
  const alcance = m.pino.ponta + m.pino.altura;
  let menor = Infinity;
  for (let k = 0; k <= 8; k++) {
    // da ponta à base, em voltas
    const d = k === 0 ? 0 : m.pino.ponta + ((k - 1) / 7) * (alcance - m.pino.ponta);
    const voltas = k === 0 ? 1 : 24;
    for (let i = 0; i < voltas; i++) {
      const t = (i * VOLTA) / voltas, y = z + d * Math.sin(t);
      if (y > m.topo || y < m.pe) continue; // já saiu do pote
      menor = Math.min(menor, m.capa - saidaDoPino(m, d) - raio(angulo + (d * Math.cos(t)) / m.capa, y));
    }
  }
  return menor;
}

/** Os pontos por onde o meio do pino passa, da caixa fechada até sair pela borda. */
export function pontosDoCaminho(m, lab, passo = 1) {
  const pontos = [];
  let a = anguloDaColuna(m, lab.caminho[0] % m.colunas), z = alturaDaLinha(m, 0);
  const ir = (a1, z1) => {
    const n = Math.max(1, Math.ceil(Math.hypot((a1 - a) * m.labirinto, z1 - z) / passo));
    for (let i = 1; i <= n; i++) pontos.push([a + ((a1 - a) * i) / n, z + ((z1 - z) * i) / n]);
    a = a1; z = z1;
  };
  pontos.push([a, z]);
  for (const casa of lab.caminho.slice(1)) {
    const c = casa % m.colunas;
    ir(a + desvio(anguloDaColuna(m, c), a), alturaDaLinha(m, (casa - c) / m.colunas));
  }
  ir(a, m.topo + m.pino.ponta + m.pino.altura);
  return pontos;
}

/** Leva o pino da partida até fora do pote, pela malha de verdade: a menor folga (mm). */
export function conferirCaminho(m, lab, p) {
  const raio = raioNaMalha(m, p);
  return Math.min(...pontosDoCaminho(m, lab).map(([a, z]) => vaoDoPino(m, raio, a, z)));
}

/** O labirinto do anel de teste: um canal em volta e uma saída. */
export function labirintoDoTeste(m) {
  return { colunas: m.colunas, linhas: 1, direita: new Uint8Array(m.colunas).fill(1), cima: new Uint8Array(m.colunas), saida: 0, caminho: [...Array(m.colunas).keys(), 0] };
}
