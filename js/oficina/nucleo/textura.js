// Textura em relevo (fase 5): onde ela está na peça e que altura tem em cada ponto.
//
// A marca viaja com os triângulos: um byte (128 + número da textura) no começo do dado que as
// operações já carregam para a pintura de suporte do Bambu (malha.pinturaOutros). Cortar, furar
// ou encaixar cria faces novas sem marca: elas ficam lisas sozinhas.
//
// O desenho é preso à peça: as contas usam o lugar dela no 3MF (objeto.matriz), que toda
// operação atualiza ao mover. Por isso o padrão continua igual de uma parte para a outra.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { amostra, ladrilho, misturar, JEITOS, PADROES } from './padroes-textura.js';

export const MARCA = 128;
export const MAXIMO_TEXTURAS = 120;

/** A textura de cada triângulo (0 = lisa), ou null se a malha não tem nenhuma. */
export function marcasDaMalha(malha) {
  const o = malha.pinturaOutros;
  if (!malha.texturas || !o) return null;
  const n = o.inicio.length - 1, r = new Uint8Array(n);
  let tem = false;
  for (let t = 0; t < n; t++) if (o.inicio[t + 1] > o.inicio[t] && o.atributos[o.inicio[t]] >= MARCA) { r[t] = o.atributos[o.inicio[t]] - MARCA; if (malha.texturas[r[t]]) tem = true; else r[t] = 0; }
  return tem ? r : null;
}

/** Grava as marcas, sem mexer na pintura de suporte e costura. */
export function gravarMarcas(malha, marcas) {
  const o = malha.pinturaOutros, n = marcas.length, inicio = new Uint32Array(n + 1);
  const de = (t) => { const i = o ? o.inicio[t] : 0; return o && o.inicio[t + 1] > i && o.atributos[i] >= MARCA ? i + 1 : i; };
  let k = 0;
  for (let t = 0; t < n; t++) { k += (marcas[t] ? 1 : 0) + (o ? o.inicio[t + 1] - de(t) : 0); inicio[t + 1] = k; }
  const atributos = new Uint8Array(k);
  k = 0;
  for (let t = 0; t < n; t++) {
    if (marcas[t]) atributos[k++] = MARCA + marcas[t];
    if (o) for (let i = de(t); i < o.inicio[t + 1]; i++) atributos[k++] = o.atributos[i];
  }
  malha.pinturaOutros = k ? { atributos, inicio } : null;
}

/** Tira do cadastro as texturas que nenhum triângulo usa mais. */
export function limparTexturas(malha) {
  const marcas = marcasDaMalha(malha), usadas = new Set(marcas || []), fica = {};
  for (const id of usadas) { const x = id && malha.texturas && malha.texturas[id]; if (x && x.resto) usadas.add(x.resto); } // o que continua em volta do adesivo
  for (const [id, x] of Object.entries(malha.texturas || {})) if (usadas.has(Number(id))) fica[id] = x;
  malha.texturas = Object.keys(fica).length ? fica : null;
}

// --- o lugar do desenho -----------------------------------------------------------------

const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const linhasDa = (o) => { const m = o.matriz || [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; return [0, 1, 2].map((i) => [m[i * 3], m[i * 3 + 1], m[i * 3 + 2]]); };

/** Como a peça está virada agora (três eixos): fica guardado na textura, para "em pé" ser o que se vê ao pôr. */
export const viradaDoObjeto = (o) => linhasDa(o).map(unit);

/**
 * O lugar do desenho: { e: três eixos na malha, o: origem, s: quanto a peça cresceu }. p no
 * desenho = ((p − o) · e), em mm; ao aumentar a peça o desenho não cresce.
 */
export function quadroDoObjeto(o, vira = null) {
  const linhas = linhasDa(o), eu = linhas.map(unit), s = linhas.map((l) => Math.hypot(...l) || 1), v = vira || eu;
  const m = o.matriz || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const e = [0, 1, 2].map((k) => [0, 1, 2].map((c) => eu[0][c] * v[0][k] + eu[1][c] * v[1][k] + eu[2][c] * v[2][k]));
  return { e, o: [m[9], m[10], m[11]], s, eu, v };
}
export const noQuadro = (q, p) => { const d = [p[0] - q.o[0], p[1] - q.o[1], p[2] - q.o[2]]; return q.e.map((e) => escalar(d, e)); };
export const viraNoQuadro = (q, n) => q.e.map((e) => escalar(n, e));
/** Do desenho para a medida de fábrica da peça (sem o tamanho), e de volta: o meio e o adesivo acompanham quando ela cresce. */
export const semTamanho = (q, x) => { const l = q.v.map((v, i) => escalar(v, x) / q.s[i]); return [0, 1, 2].map((k) => l[0] * q.v[0][k] + l[1] * q.v[1][k] + l[2] * q.v[2][k]); };
const comTamanho = (q, x) => { const l = q.v.map((v, i) => escalar(v, x) * q.s[i]); return [0, 1, 2].map((k) => l[0] * q.v[0][k] + l[1] * q.v[1][k] + l[2] * q.v[2][k]); };

/** Para onde olha cada lado, e os eixos do desenho nele (a, b), de quem vê de fora. */
export const LADOS = {
  frente: { nome: 'Frente', n: [0, -1, 0], a: [1, 0, 0], b: [0, 0, 1] },
  tras: { nome: 'Trás', n: [0, 1, 0], a: [-1, 0, 0], b: [0, 0, 1] },
  direita: { nome: 'Direita', n: [1, 0, 0], a: [0, 1, 0], b: [0, 0, 1] },
  esquerda: { nome: 'Esquerda', n: [-1, 0, 0], a: [0, -1, 0], b: [0, 0, 1] },
  cima: { nome: 'Cima', n: [0, 0, 1], a: [1, 0, 0], b: [0, 1, 0] },
  baixo: { nome: 'Baixo', n: [0, 0, -1], a: [-1, 0, 0], b: [0, 1, 0] },
};

export const PROJECOES = [
  ['triplanar', 'Em toda a peça', 'Segue a superfície de todos os lados, com a passagem macia'],
  ['caixa', 'Caixa', 'Um desenho reto em cada lado, trocando na quina'],
  ['cilindro', 'Em volta', 'Enrola na peça em pé, sem emenda: copo, vaso, cabo'],
  ['esfera', 'Bola', 'Enrola numa peça redonda'],
  ['reta', 'De um lado', 'Só no que olha para o lado escolhido'],
  ['adesivo', 'Adesivo', 'Um pedaço do desenho no lugar que você tocar'],
];

/** Os eixos do adesivo para uma face que olha para n: em pé, como se lê. */
export function eixosDoAdesivo(n, giro = 0) {
  const d = unit(n), cima = Math.abs(d[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1];
  let a = unit([cima[1] * d[2] - cima[2] * d[1], cima[2] * d[0] - cima[0] * d[2], cima[0] * d[1] - cima[1] * d[0]]);
  let b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  const c = Math.cos((giro * Math.PI) / 180), s = Math.sin((giro * Math.PI) / 180);
  [a, b] = [a.map((x, e) => x * c + b[e] * s), b.map((x, e) => x * c - a[e] * s)];
  return { n: d, a, b };
}

const DURO = { triplanar: 5, caixa: 24 }; // quão de repente um lado passa para o outro

/**
 * As contas de uma textura, iguais na tela e no arquivo. t: { camadas, projecao, lado, adesivo:
 * { p, n, giro, largura }, meio, raio }; q: quadroDoObjeto. Devolve { camadas: [{ l (ladrilho),
 * ku, kv (1 ÷ mm do ladrilho), c, s, forca, jeito, raio }], … }.
 */
export function prepararTextura(t, q) {
  const adesivo = t.projecao === 'adesivo', meio = comTamanho(q, t.meio), raio = Math.max(0.5, t.raio * ((q.s[0] + q.s[1] + q.s[2]) / 3));
  const camadas = t.camadas.slice(0, 3).map((c) => {
    const um = adesivo && (c.padrao === 'foto' || c.padrao === 'lyke'), l = ladrilho(c, um);
    if (!l) return null;
    const em = t.projecao === 'cilindro' || t.projecao === 'esfera', giro = em ? Math.round((c.giro || 0) / 90) * 90 : c.giro || 0;
    const mm = um ? t.adesivo.largura / l.lados[0] : c.tamanho, lu = l.lados[0] * mm, lv = l.lados[1] * mm;
    // em volta: um número inteiro de ladrilhos, para não ter emenda
    const volta = giro % 180 ? lv : lu, R = em ? (Math.max(1, Math.round((2 * Math.PI * raio) / volta)) * volta) / (2 * Math.PI) : raio;
    return { l, um, lu, lv, ku: 1 / lu, kv: 1 / lv, c: Math.cos((giro * Math.PI) / 180), s: Math.sin((giro * Math.PI) / 180), forca: c.forca ?? 1, jeito: Math.max(0, JEITOS.indexOf(c.mistura || 'somar')), raio: R };
  }).filter(Boolean);
  const eixos = adesivo ? eixosDoAdesivo(t.adesivo.n, t.adesivo.giro) : LADOS[t.lado] || LADOS.frente;
  const p0 = camadas[0], larg = adesivo ? t.adesivo.largura : 0;
  return {
    camadas, projecao: t.projecao, meio, raio, eixos,
    centro: adesivo ? comTamanho(q, t.adesivo.p) : meio,
    mx: larg / 2, my: adesivo && p0 && p0.um ? p0.lv / 2 : larg / 2,
  };
}

const maciez = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Uma função (p, n) → altura de 0 a 1, com p e n no quadro da peça; −1 fora do desenho. */
export function alturaDaTextura(x) {
  const { camadas, projecao, meio, eixos, centro, mx, my } = x;
  // a, b: mm no plano do desenho; para quem enrola, a é o ângulo (voltas × raio da camada)
  const noPlano = (a, b, angulo) => {
    let h = 0;
    for (let i = 0; i < camadas.length; i++) {
      const c = camadas[i], A = angulo ? a * c.raio : a, B = angulo === 2 ? b * c.raio : b, u = (A * c.c + B * c.s) * c.ku, v = (B * c.c - A * c.s) * c.kv;
      const k = c.um ? amostra(c.l, Math.min(0.999, Math.max(0.001, u + 0.5)), Math.min(0.999, Math.max(0.001, v + 0.5))) : amostra(c.l, u, v);
      h = i ? misturar(h, k, JEITOS[c.jeito], c.forca) : k;
    }
    return h;
  };
  if (!camadas.length) return () => -1;
  if (projecao === 'reta') {
    return (p, n) => { const f = escalar(n, eixos.n); return f < 0.15 ? -1 : noPlano(escalar(p, eixos.a), escalar(p, eixos.b), 0); };
  }
  if (projecao === 'adesivo') {
    return (p, n) => {
      const d = [p[0] - centro[0], p[1] - centro[1], p[2] - centro[2]], a = escalar(d, eixos.a), b = escalar(d, eixos.b);
      if (escalar(n, eixos.n) < 0.25 || Math.abs(a) > mx || Math.abs(b) > my || Math.abs(escalar(d, eixos.n)) > Math.max(mx, my)) return -1;
      return noPlano(a, b, 0);
    };
  }
  if (projecao === 'cilindro' || projecao === 'esfera') {
    const bola = projecao === 'esfera';
    return (p, n) => {
      const dx = p[0] - meio[0], dy = p[1] - meio[1], ang = Math.atan2(dy, dx);
      if (bola) return noPlano(ang, Math.atan2(p[2] - meio[2], Math.hypot(dx, dy)), 2);
      const topo = maciez(0.7, 0.85, Math.abs(n[2])); // a tampa do copo leva o desenho reto
      const lado = topo < 1 ? noPlano(ang, p[2], 1) : 0;
      return topo > 0 ? lado * (1 - topo) + noPlano(n[2] < 0 ? -p[0] : p[0], p[1], 0) * topo : lado;
    };
  }
  const duro = DURO[projecao] || DURO.triplanar;
  return (p, n) => {
    let wx = Math.abs(n[0]) ** duro, wy = Math.abs(n[1]) ** duro, wz = Math.abs(n[2]) ** duro;
    const s = wx + wy + wz || 1;
    wx /= s; wy /= s; wz /= s;
    let h = 0, w = 0;
    if (wx > 0.02) { h += wx * noPlano(n[0] < 0 ? -p[1] : p[1], p[2], 0); w += wx; }
    if (wy > 0.02) { h += wy * noPlano(n[1] < 0 ? p[0] : -p[0], p[2], 0); w += wy; }
    if (wz > 0.02) { h += wz * noPlano(n[2] < 0 ? -p[0] : p[0], p[1], 0); w += wz; }
    return h / (w || 1);
  };
}

/** A parte mais fina do desenho, em mm, por camada: [{ nome, mm, minimo (tamanho para o bico fazer) }]. */
export function finezas(t, bico) {
  return t.camadas.map((c) => {
    const p = PADROES[c.padrao], um = t.projecao === 'adesivo' && (c.padrao === 'foto' || c.padrao === 'lyke'), mm = (um ? t.adesivo.largura : c.tamanho) * p.fino;
    return { nome: p.nome, mm, minimo: Math.ceil((bico / p.fino) * 2) / 2 };
  }).filter((x) => x.mm < bico);
}
