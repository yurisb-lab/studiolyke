// Formas planas (2D) para peças feitas de contornos: texto em relevo, chaveiro, placa,
// medalha, bandeja do mapa… Tudo em mm na entrada e na saída.
//
// Por dentro, uma "forma" é uma lista de contornos com pontos inteiros em micrômetros
// (o jeito do Clipper2, licença Boost, registrado como 'clipper' em js/base/bibliotecas.js).
// O Clipper2 faz a união (letras que se tocam viram uma peça só), o contorno em volta
// (borda) e os furos; o resto (texto em contornos, organizar furos) foi escrito do zero.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { biblioteca } from './bibliotecas.js';

/** Micrômetros por mm (pontos inteiros do Clipper2). */
export const ESCALA = 1000;
/** Erro máximo ao trocar uma curva por retas (mm). */
export const TOLERANCIA_CURVA = 0.02;
/** Erro máximo nos arcos do contorno arredondado (mm). */
const TOLERANCIA_ARCO = 0.01;
/** Contornos menores que isso (µm², = 0,01 mm²) são lasquinhas de conta: saem. */
const AREA_MINIMA = 0.01 * ESCALA * ESCALA;

const C = () => biblioteca('clipper');
const um = (mm) => Math.round(mm * ESCALA);

// ---------------------------------------------------------------------------
// texto

/**
 * Altura das maiúsculas da fonte, em unidades da fonte (o "H" quando a fonte não diz).
 */
export function alturaMaiusculaDaFonte(fonte) {
  const os2 = fonte.tables && fonte.tables.os2;
  if (os2 && os2.sCapHeight > 0) return os2.sCapHeight;
  const h = fonte.charToGlyph('H');
  const bb = h && h.getBoundingBox ? h.getBoundingBox() : null;
  if (bb && bb.y2 > 0) return bb.y2;
  return fonte.unitsPerEm * 0.7;
}

/**
 * Texto em contornos.
 * altura: altura das maiúsculas em mm (o "A" de "Ana" fica com essa altura; acentos e
 * pernas do "g" passam um pouco). espacamento: mm a mais (ou a menos) entre as letras.
 * A linha de base fica em y = 0 e o texto começa em x = 0 (y para cima).
 * Devolve { forma, glifos: [{ x0, x1, letra }] (onde cada letra ficou, em mm; letra = null
 * quando a fonte juntou letras numa ligadura) }.
 * pingos: true separa as ligaduras que têm "i" ou "j" (o "fi" de Sofia) e devolve
 * também a forma de cada glifo sozinho, para achar o pingo que encosta na letra do lado.
 */
export function textoEmForma(fonte, texto, { altura = 10, espacamento = 0, pingos = false } = {}) {
  const tamanho = (altura * fonte.unitsPerEm) / alturaMaiusculaDaFonte(fonte); // mm por "em"
  const porUnidade = tamanho / fonte.unitsPerEm;
  let glifos = fonte.stringToGlyphs(String(texto || ''));
  const letras = Array.from(String(texto || ''));
  if (pingos && letras.length !== glifos.length) glifos = soltarPingos(fonte, glifos, letras);
  const comLetra = letras.length === glifos.length; // sem ligaduras: cada glifo é uma letra do texto
  const contornos = [];
  const posicoes = [];
  let x = 0;
  glifos.forEach((g, i) => {
    const caminho = g.getPath(x, 0, tamanho);
    const antes = contornos.length;
    contornosDoCaminho(caminho.commands, contornos);
    posicoes.push({ x0: x, x1: x + (g.advanceWidth || 0) * porUnidade, tinhaDesenho: contornos.length > antes, letra: comLetra ? letras[i] : null, ...(pingos ? { forma: contornos.length > antes ? limpar(C().union(contornos.slice(antes), C().FillRule.NonZero)) : [] } : {}) });
    x += (g.advanceWidth || 0) * porUnidade + espacamento;
    if (i + 1 < glifos.length && fonte.getKerningValue) x += fonte.getKerningValue(g, glifos[i + 1]) * porUnidade;
  });
  const forma = contornos.length ? C().union(contornos, C().FillRule.NonZero) : [];
  return { forma: limpar(forma), glifos: posicoes };
}

/** Troca as ligaduras com "i" ou "j" pelas letras uma a uma (as outras formas da fonte ficam). */
function soltarPingos(fonte, glifos, letras) {
  // quantas letras há em cada desenho: "f_i" e "i_z" pelo nome, "fi" e "ffi" pelo código
  const quantas = (g) => ({ 0xfb00: 2, 0xfb01: 2, 0xfb02: 2, 0xfb03: 3, 0xfb04: 3 }[g.unicode] || String(g.name || '').split('.')[0].split('_').filter(Boolean).length || 1);
  const n = glifos.map(quantas);
  const umaAUma = () => letras.map((l) => fonte.charToGlyph(l));
  if (n.reduce((a, b) => a + b, 0) !== letras.length) return umaAUma(); // não deu para saber quem é quem
  let i = 0;
  const saida = glifos.flatMap((g, k) => { const minhas = letras.slice(i, i += n[k]); return n[k] > 1 ? minhas.map((l) => fonte.charToGlyph(l)) : [g]; });
  return letras.some((l) => l === 'i' || l === 'j') ? saida : glifos;
}

/** Comandos de desenho (y para baixo, como na tela) em contornos de pontos inteiros (y para cima). */
function contornosDoCaminho(cmds, saida) {
  let atual = null;
  let px = 0, py = 0, sx = 0, sy = 0;
  const ponto = (x, y) => { atual.push({ x: um(x), y: um(-y) }); px = x; py = y; };
  const fechar = () => { if (atual && atual.length >= 3) saida.push(atual); atual = null; };
  for (const c of cmds) {
    if (c.type === 'M') {
      fechar();
      atual = [];
      ponto(c.x, c.y);
      sx = c.x; sy = c.y;
    } else if (c.type === 'L') {
      if (!atual) { atual = []; ponto(px, py); }
      ponto(c.x, c.y);
    } else if (c.type === 'Q') {
      if (!atual) { atual = []; ponto(px, py); }
      const x0 = px, y0 = py;
      const n = passosDaCurva([x0, y0, c.x1, c.y1, c.x, c.y]);
      for (let k = 1; k <= n; k++) {
        const t = k / n, s = 1 - t;
        ponto(s * s * x0 + 2 * s * t * c.x1 + t * t * c.x, s * s * y0 + 2 * s * t * c.y1 + t * t * c.y);
      }
    } else if (c.type === 'C') {
      if (!atual) { atual = []; ponto(px, py); }
      const x0 = px, y0 = py;
      const n = passosDaCurva([x0, y0, c.x1, c.y1, c.x2, c.y2, c.x, c.y]);
      for (let k = 1; k <= n; k++) {
        const t = k / n, s = 1 - t;
        const a = s * s * s, b = 3 * s * s * t, d = 3 * s * t * t, e = t * t * t;
        ponto(a * x0 + b * c.x1 + d * c.x2 + e * c.x, a * y0 + b * c.y1 + d * c.y2 + e * c.y);
      }
    } else if (c.type === 'Z') {
      if (atual) { px = sx; py = sy; }
      fechar();
    }
  }
  fechar();
}

/** Quantas retas para uma curva (pelo quanto ela se afasta da corda). */
function passosDaCurva(p) {
  const n = p.length / 2;
  const x0 = p[0], y0 = p[1], x1 = p[p.length - 2], y1 = p[p.length - 1];
  let desvio = 0;
  for (let i = 1; i < n - 1; i++) desvio = Math.max(desvio, distanciaAoSegmento(p[i * 2], p[i * 2 + 1], x0, y0, x1, y1));
  if (desvio <= 1e-9) return 1;
  // a curva se afasta até ~3/4 do desvio dos pontos de controle; o erro cai com o quadrado dos passos
  return Math.max(1, Math.min(64, Math.ceil(Math.sqrt((0.75 * desvio) / TOLERANCIA_CURVA))));
}

function distanciaAoSegmento(x, y, ax, ay, bx, by) {
  const ex = bx - ax, ey = by - ay;
  const ll = ex * ex + ey * ey;
  const t = ll > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / ll)) : 0;
  return Math.hypot(x - ax - ex * t, y - ay - ey * t);
}

// ---------------------------------------------------------------------------
// formas simples

/** Círculo (mm), com lados de no máximo ~0,3 mm (e ao menos 24). */
export function circulo(cx, cy, r) {
  const n = Math.max(24, Math.min(256, Math.ceil((2 * Math.PI * r) / 0.3)));
  const p = [];
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n;
    p.push({ x: um(cx + r * Math.cos(a)), y: um(cy + r * Math.sin(a)) });
  }
  return [p];
}

/** Retângulo (mm). */
export function retangulo(x0, y0, x1, y1) {
  return [[{ x: um(x0), y: um(y0) }, { x: um(x1), y: um(y0) }, { x: um(x1), y: um(y1) }, { x: um(x0), y: um(y1) }]];
}

/**
 * Cápsula: o segmento a–b engordado por r (pontas redondas). Feita à mão: o contorno de
 * uma linha aberta pelo Clipper2 deixa uma "costura" por dentro, que estraga um furo
 * feito depois em cima dela.
 */
export function capsula(ax, ay, bx, by, r) {
  const L = Math.hypot(bx - ax, by - ay);
  if (L < 1e-6) return circulo(ax, ay, r);
  const ang = Math.atan2(by - ay, bx - ax);
  const n = Math.max(12, Math.min(128, Math.ceil((Math.PI * r) / 0.3)));
  const p = [];
  // meia-volta em b (de -90° a +90° em relação à direção a->b), depois em a
  for (let k = 0; k <= n; k++) {
    const a = ang - Math.PI / 2 + (Math.PI * k) / n;
    p.push({ x: um(bx + r * Math.cos(a)), y: um(by + r * Math.sin(a)) });
  }
  for (let k = 0; k <= n; k++) {
    const a = ang + Math.PI / 2 + (Math.PI * k) / n;
    p.push({ x: um(ax + r * Math.cos(a)), y: um(ay + r * Math.sin(a)) });
  }
  return limpar([p]);
}

/**
 * Polígono a partir de pontos [x0, y0, x1, y1, …] (mm), em qualquer sentido. Se as
 * linhas se cruzam, vira a união das voltas.
 */
export function poligono(pts) {
  const p = [];
  for (let i = 0; i + 1 < pts.length; i += 2) p.push({ x: um(pts[i]), y: um(pts[i + 1]) });
  if (p.length < 3) return [];
  return unir([p]);
}

/** Elipse (mm) com centro (cx, cy), raios rx e ry, girada "angulo" graus. */
export function elipse(cx, cy, rx, ry, angulo = 0) {
  const n = Math.max(24, Math.min(256, Math.ceil((Math.PI * (rx + ry)) / 0.3)));
  const a = (angulo * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const p = [];
  for (let k = 0; k < n; k++) {
    const t = (2 * Math.PI * k) / n;
    const x = rx * Math.cos(t), y = ry * Math.sin(t);
    p.push({ x: um(cx + x * ca - y * sa), y: um(cy + x * sa + y * ca) });
  }
  return [p];
}

/** Aumenta (f > 1) ou diminui a forma em volta do ponto (cx, cy). */
export function escalar(forma, f, cx = 0, cy = 0) {
  const ix = um(cx), iy = um(cy);
  return limpar(forma.map((p) => p.map((q) => ({ x: Math.round(ix + (q.x - ix) * f), y: Math.round(iy + (q.y - iy) * f) }))));
}

/** Estica (f > 1) ou aperta a forma só na largura, a partir de x = 0. */
export function esticar(forma, f) {
  return f === 1 ? forma : limpar(forma.map((p) => p.map((q) => ({ x: Math.round(q.x * f), y: q.y }))));
}

/** Arredonda os cantos vivos (de fora e de dentro) com raio r (mm). */
export function arredondar(forma, r) {
  if (!(r > 0)) return forma;
  return inflar(inflar(inflar(forma, -r), 2 * r), -r);
}

/** O ponto mais alto (maior y) da forma, em mm: { x, y }. */
export function pontoMaisAlto(forma) {
  let m = null;
  for (const p of forma) for (const q of p) if (!m || q.y > m.y) m = q;
  return m ? { x: m.x / ESCALA, y: m.y / ESCALA } : null;
}

/** Caminho SVG da forma (y para cima vira y para baixo, como na tela). */
export function caminhoSvgDaForma(forma, casas = 2) {
  return forma.filter((c) => c.length).map((c) => `M${c.map((q) => `${(q.x / ESCALA).toFixed(casas)} ${(-q.y / ESCALA).toFixed(casas)}`).join('L')}Z`).join('');
}

// ---------------------------------------------------------------------------
// operações

/** União de várias formas (regra "não zero": contornos que se cruzam viram um só). */
export function unir(...formas) {
  const todos = formas.flat();
  if (!todos.length) return [];
  const { union, FillRule } = C();
  return limpar(union(todos, FillRule.NonZero));
}

/** a menos b. */
export function subtrair(a, b) {
  if (!a.length) return [];
  if (!b.length) return a;
  const { difference, FillRule } = C();
  return limpar(difference(a, b, FillRule.NonZero));
}

/** a e b ao mesmo tempo (a parte comum). */
export function intersecao(a, b) {
  if (!a.length || !b.length) return [];
  const { intersect, FillRule } = C();
  return limpar(intersect(a, b, FillRule.NonZero));
}

/**
 * Contornos soltos [[x, y, x, y…]…] (mm) viram uma forma. trocando = true: um contorno dentro de
 * outro é furo, em qualquer sentido (desenho e SVG "evenodd"); false: vale o sentido de cada um.
 */
export function deContornos(contornos, { trocando = false } = {}) {
  const lista = contornos.filter((c) => c.length >= 6).map((c) => paraPontos(c)[0]);
  if (!lista.length) return [];
  const { union, FillRule } = C();
  return limpar(union(lista, trocando ? FillRule.EvenOdd : FillRule.NonZero));
}

/** Uma linha (aberta ou fechada) com grossura: o traço do SVG. pontas: 'redonda' | 'reta' | 'quadrada'. */
export function riscoGrosso(pontos, grossura, { fechado = false, pontas = 'reta', cantos = 'reto' } = {}) {
  const [linha] = paraPontos(pontos);
  if (linha.length < 2) return [];
  const { inflatePaths, JoinType, EndType } = C();
  const fim = fechado ? EndType.Joined : { redonda: EndType.Round, quadrada: EndType.Square }[pontas] || EndType.Butt;
  return unir(inflatePaths([linha], um(grossura / 2), cantos === 'redondo' ? JoinType.Round : JoinType.Miter, fim, 4, TOLERANCIA_ARCO * ESCALA));
}

/** Engorda (mm > 0) ou emagrece (mm < 0) a forma, com cantos redondos (reto: cantos vivos). */
export function inflar(forma, mm, { reto = false, erro = TOLERANCIA_ARCO } = {}) {
  if (!forma.length) return [];
  if (Math.abs(mm) < 1e-6) return forma;
  const { inflatePaths, JoinType, EndType } = C();
  return limpar(inflatePaths(forma, um(mm), reto ? JoinType.Miter : JoinType.Round, EndType.Polygon, reto ? 4 : 2, erro * ESCALA));
}

/** Menos pontos, com a linha a no máximo "erro" mm de onde estava. */
export function aliviar(forma, erro = 0.008) {
  return limpar(C().simplifyPaths(forma, erro * ESCALA, true));
}

/** Só os contornos de fora (tapa os furos: o "o" e o "a" viram cheios). */
export function semFuros(forma) {
  return unir(...poligonos(forma).map((p) => paraPontos(p.fora)));
}

// ---------------------------------------------------------------------------
// medidas e saída

/** Área (mm²) da forma (furos descontados). */
export function area(forma) {
  let s = 0;
  for (const p of forma) s += areaDoContorno(p);
  return s / (ESCALA * ESCALA);
}

function areaDoContorno(p) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j].x + p[i].x) * (p[j].y - p[i].y);
  return -a / 2; // positiva no sentido anti-horário (y para cima)
}

/** Caixa (mm): { x0, y0, x1, y1, largura, altura } ou null se vazia. */
export function caixa(forma) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of forma) for (const q of p) {
    if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x;
    if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y;
  }
  if (!Number.isFinite(x0)) return null;
  return { x0: x0 / ESCALA, y0: y0 / ESCALA, x1: x1 / ESCALA, y1: y1 / ESCALA, largura: (x1 - x0) / ESCALA, altura: (y1 - y0) / ESCALA };
}

/** Desloca a forma (mm). */
export function mover(forma, dx, dy) {
  const ix = um(dx), iy = um(dy);
  return forma.map((p) => p.map((q) => ({ x: q.x + ix, y: q.y + iy })));
}

/** Gira a forma em volta de (0, 0): graus no sentido contrário ao do relógio. */
export function girar(forma, graus) {
  const a = (graus * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return limpar(forma.map((p) => p.map((q) => ({ x: Math.round(q.x * c - q.y * s), y: Math.round(q.x * s + q.y * c) }))));
}

/** Espelha em x (em volta de x = 0). */
export function espelharX(forma) {
  return forma.map((p) => p.map((q) => ({ x: -q.x, y: q.y })).reverse());
}

/** Quantas peças soltas a forma tem (contornos de fora). */
export function pecasSoltas(forma) {
  return forma.filter((p) => areaDoContorno(p) > 0).length;
}

/** Algum ponto da forma está dentro (ou na borda) do círculo? */
export function tocaCirculo(forma, cx, cy, r) {
  return area(intersecao(forma, circulo(cx, cy, r))) > 1e-4;
}

/**
 * Polígonos para triangular: [{ fora, furos }], cada um em mm (Float64Array x, y, x, y…),
 * o de fora no sentido anti-horário e os furos no horário.
 */
export function poligonos(forma) {
  const fora = [], furos = [];
  for (const p of forma) {
    const a = areaDoContorno(p);
    if (Math.abs(a) < 1) continue; // menos de 1 µm²: sobra de conta
    (a > 0 ? fora : furos).push({ p, a: Math.abs(a) });
  }
  fora.sort((x, y) => x.a - y.a); // o furo vai para o menor contorno que o contém
  const r = fora.map((f) => ({ fora: paraMm(f.p), furos: [], _p: f.p }));
  for (const h of furos) {
    const q = h.p[0];
    const dono = r.find((f) => dentro(f._p, q.x, q.y));
    if (dono) dono.furos.push(paraMm(h.p));
  }
  for (const f of r) delete f._p;
  return r;
}

/**
 * Polígonos prontos para extrudar (js/base/extrudar.js). A forma encolhe 2 µm antes: onde
 * um furo encosta no contorno num ponto só (ou duas partes se tocam num ponto), o sólido
 * teria uma aresta com quatro faces, que o fatiador estranha; encolhendo, o ponto vira uma
 * frestinha de 4 µm, que não aparece na impressão.
 */
export function poligonosParaExtrudar(forma) {
  return poligonos(inflar(forma, -0.002));
}

/** O ponto mais baixo (menor y) da forma, em mm: { x, y }. */
export function pontoMaisBaixo(forma) {
  let m = null;
  for (const p of forma) for (const q of p) if (!m || q.y < m.y) m = q;
  return m ? { x: m.x / ESCALA, y: m.y / ESCALA } : null;
}

/** Cada peça solta da forma, como uma forma própria (o contorno de fora e os furos dela). */
export function separar(forma) {
  return poligonos(forma).map((p) => [paraPontos(p.fora)[0], ...p.furos.map((h) => paraPontos(h)[0])]);
}

export const TRACO_MINIMO = 0.5; // mm: traço mais fino que isso sai falhado com o bico de 0,4 mm

/**
 * As partes da forma mais finas que "minimo" mm (o que o bico não imprime direito): o que
 * some quando a forma emagrece minimo/2 e engorda de volta. Sobras de cantos vivos (curtas)
 * não contam: só pedaços com mais de 3 × minimo de comprimento.
 */
export function partesFinas(forma, minimo) {
  if (!forma.length) return [];
  const meio = minimo / 2;
  const aberta = inflar(inflar(forma, -meio), meio + 0.005);
  const sobra = subtrair(forma, aberta);
  const finas = separar(sobra).filter((f) => {
    const c = caixa(f);
    return c && Math.max(c.largura, c.altura) > 3 * minimo && area(f) > (minimo * minimo) / 2;
  });
  return finas.length ? unir(...finas) : [];
}

function paraMm(p) {
  const a = new Float64Array(p.length * 2);
  p.forEach((q, i) => { a[i * 2] = q.x / ESCALA; a[i * 2 + 1] = q.y / ESCALA; });
  return a;
}

function paraPontos(a) {
  const p = [];
  for (let i = 0; i < a.length; i += 2) p.push({ x: um(a[i]), y: um(a[i + 1]) });
  return [p];
}

function dentro(p, x, y) {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const xi = p[i].x, yi = p[i].y, xj = p[j].x, yj = p[j].y;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}

/** Tira pontos repetidos em seguida e contornos com menos de 3 pontos. */
function limpar(forma) {
  const r = [];
  for (const p of forma) {
    const q = [];
    for (const pt of p) {
      const u = q[q.length - 1];
      if (u && u.x === pt.x && u.y === pt.y) continue;
      q.push({ x: pt.x, y: pt.y });
    }
    while (q.length > 1 && q[0].x === q[q.length - 1].x && q[0].y === q[q.length - 1].y) q.pop();
    if (q.length >= 3 && Math.abs(areaDoContorno(q)) >= AREA_MINIMA) r.push(q);
  }
  return r;
}

/** Contornos [[x, y, x, y…]] com um ponto a cada "passo" mm no máximo (para acompanhar a curva). */
export function comMaisPontos(contornos, passo = 0.8) {
  return contornos.map((l) => {
    const r = [], n = l.length / 2;
    for (let i = 0; i < n; i++) {
      const x = l[i * 2], y = l[i * 2 + 1], j = (i + 1) % n, dx = l[j * 2] - x, dy = l[j * 2 + 1] - y, k = Math.max(1, Math.ceil(Math.hypot(dx, dy) / passo));
      for (let q = 0; q < k; q++) r.push(x + (dx * q) / k, y + (dy * q) / k);
    }
    return r;
  });
}
