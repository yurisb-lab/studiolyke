// Árvore de palavras (Balcão, bloco 4.5): arte vazada numa peça única, como as árvores
// da vida de MDF, para imprimir deitada na A1.
//
// Receita (só números e textos; a mesma receita com a mesma semente sai igual):
//   { largura, densidade: 'leve'|'media'|'cheia', semente, tracoMinimo,
//     modo: 'valores'|'familia', palavras (uma por linha), fonte, tamanhoPalavras (%),
//     inclinacao (graus), engrossar, estilo: 'organica'|'natural',
//     acabamento: 'folhas'|'delicado'|'caracois', titulo, passarinhos }
//
// Como a árvore cresce (tudo em mm, y para cima, o pé do tronco em (0, 0)):
//   1. a copa é redonda, com ondas leves na borda; dentro dela caem "pontos de luz"
//      espalhados por igual (uma volta deles perto da borda, para a copa sair redonda);
//   2. o tronco sobe do chão e os galhos crescem passo a passo na direção dos pontos de
//      luz mais perto (colonização de espaço): cada ponto alcançado sai da lista, e os
//      galhos se dividem sozinhos onde a luz puxa para lados diferentes;
//   3. a grossura de cada galho vem de quantas pontas ele segura (o tronco é o mais
//      grosso e as pontas têm o traço mínimo);
//   4. folhas nas pontas e ao longo dos galhos finos, sem se amontoar;
//   5. tudo vira uma forma só (galhos, folhas e o pé do tronco), com os cantinhos entre
//      galhos arredondados; pedaço que ficar solto é ligado por um galhinho ou sai.
//
// As palavras (etapa 4.5b) entram DEPOIS: a árvore cresce livre e, para cada palavra, o
// app procura um lugar espalhado pela copa, sem galho grosso passando por ali. A palavra
// ganha um galho próprio que nasce de um galho da árvore, sobe em arco e afina até a
// ponta, passando por baixo das letras (cada letra senta nele, girada pela curva), e solta
// galhinhos com folhas por baixo. Os galhos da árvore que passariam pelas letras são
// podados e os vãos voltam a crescer em volta das palavras. Cedilha e pernas de g, j, p,
// q, y ganham um vão no galho; acentos e pingos, uma perninha até a letra.
// Depois de crescer, a árvore toda é ondulada de leve (galhos retos viram curvas) e a
// grossura segue a regra das árvores de verdade (seção do galho = soma das dos filhos):
// os galhos que sobem do tronco saem grossos e afinam com a altura.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D (a ideia da colonização de espaço é a de
// Runions, Lane e Prusinkiewicz, 2007).

import {
  unir, inflar, subtrair, intersecao, retangulo, caixa, area, separar, pecasSoltas, partesFinas, textoEmForma, pontoMaisBaixo, ESCALA,
} from '../base/formas2d.js';
import { fichaDaFonte } from '../base/fontes.js';
import {
  ARVORE_PADRAO, LIMITES_ARVORE, DENSIDADES, ESTILOS_ARVORE, ACABAMENTOS_ARVORE, ALTURA_MAXIMA_ARVORE, MAX_PALAVRAS, MAX_LETRAS_PALAVRA, MAX_LETRAS_TITULO,
} from './padroes.js';

/** Erro com texto para o Yuri. */
export class ErroArvore extends Error {}

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
const um = (mm) => Math.round(mm * ESCALA);

/**
 * Quanto de cada coisa em cada densidade (frações da largura da árvore).
 * luz: distância entre os pontos de luz (mais luz = mais galhos); folha: comprimento da
 * folha; ao longo: folhas por passo de galho fino (aos pares, dos dois lados); ponta:
 * folhas no cacho de cada ponta; raminho: chance de um raminho curto com folhas.
 */
const TABELA = {
  leve: { luz: 0.056, folha: 0.062, aoLongo: 0.22, ponta: 2, raminho: 0.1 },
  media: { luz: 0.046, folha: 0.06, aoLongo: 0.36, ponta: 3, raminho: 0.18 },
  cheia: { luz: 0.039, folha: 0.058, aoLongo: 0.5, ponta: 3, raminho: 0.28 },
};

/** Receita completa e dentro dos limites (campos que faltam = padrão). */
export function normalizarArvore(p = {}) {
  const r = { ...ARVORE_PADRAO };
  for (const [k, [lo, hi]] of Object.entries(LIMITES_ARVORE)) {
    const v = Number(p[k]);
    if (p[k] != null && p[k] !== '' && Number.isFinite(v)) r[k] = limitar(v, lo, hi);
  }
  if (DENSIDADES.includes(p.densidade)) r.densidade = p.densidade;
  const s = Math.round(Number(p.semente));
  if (Number.isFinite(s) && s >= 1) r.semente = Math.min(s, 999999);
  if (p.modo === 'valores' || p.modo === 'familia') r.modo = p.modo;
  if (typeof p.palavras === 'string') r.palavras = p.palavras.replace(/\r/g, '').split('\n').slice(0, MAX_PALAVRAS + 4).map((l) => l.replace(/\t/g, ' ').slice(0, MAX_LETRAS_PALAVRA + 8)).join('\n');
  if (p.fonte) r.fonte = fichaDaFonte(p.fonte).id;
  if (p.engrossar != null) r.engrossar = p.engrossar === true || p.engrossar === 'sim';
  if (ESTILOS_ARVORE.includes(p.estilo)) r.estilo = p.estilo;
  if (ACABAMENTOS_ARVORE.includes(p.acabamento)) r.acabamento = p.acabamento;
  if (typeof p.titulo === 'string') r.titulo = p.titulo.replace(/[\r\n\t]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, MAX_LETRAS_TITULO);
  if (p.passarinhos != null) r.passarinhos = p.passarinhos === true || p.passarinhos === 'sim';
  return r;
}

/** As palavras da receita: uma por linha, sem linhas vazias, até MAX_PALAVRAS. */
export function listaDePalavras(p) {
  return String(p.palavras || '').split('\n').map((l) => l.trim().replace(/\s+/g, ' ').slice(0, MAX_LETRAS_PALAVRA)).filter(Boolean).slice(0, MAX_PALAVRAS);
}

/** Sorteio com semente (mulberry32): a mesma semente dá a mesma sequência. */
export function sorteio(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// formas pequenas (contornos em mm -> forma do Clipper, sempre no sentido anti-horário)

/** Um contorno (pontos em mm) vira uma forma de um contorno só. */
function contorno(pts) {
  let s = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  const lista = s > 0 ? [...pts].reverse() : pts; // s > 0 = horário (y para cima)
  return [lista.map(([x, y]) => ({ x: um(x), y: um(y) }))];
}

/** Galho entre a (raio ra) e b (raio rb): o fecho dos dois círculos (cone com pontas redondas). */
function galho(ax, ay, ra, bx, by, rb) {
  const pts = [];
  for (const [cx, cy, r] of [[ax, ay, ra], [bx, by, rb]]) {
    const n = limitar(Math.ceil((2 * Math.PI * r) / 0.45), 10, 48);
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return contorno(fecho(pts));
}

/** Fecho convexo (cadeia monótona de Andrew), no sentido anti-horário. */
function fecho(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const baixo = [], cima = [];
  for (const q of p) {
    while (baixo.length >= 2 && cruz(baixo[baixo.length - 2], baixo[baixo.length - 1], q) <= 0) baixo.pop();
    baixo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (cima.length >= 2 && cruz(cima[cima.length - 2], cima[cima.length - 1], q) <= 0) cima.pop();
    cima.push(q);
  }
  return baixo.slice(0, -1).concat(cima.slice(0, -1));
}

/**
 * Folha em forma de amêndoa: nasce em (x, y) (um pouco para trás, para grudar no galho),
 * aponta no ângulo "ang" e tem comprimento L e largura l.
 */
function folha(x, y, ang, L, l) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const n = 14;
  const lado = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const meia = (l / 2) * Math.sin(Math.PI * Math.pow(t, 0.75)) * (1 - 0.15 * t);
    lado.push([-0.1 * L + t * 1.1 * L, meia]);
  }
  const pts = [...lado, ...lado.slice(1, -1).reverse().map(([u, v]) => [u, -v])];
  return contorno(pts.map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]));
}

// ---------------------------------------------------------------------------
// a copa

/** A borda da copa: redonda (um pouco mais larga que alta), com ondas leves (cada semente ondula diferente). */
function fazerCopa(W, rnd) {
  const rx = W / 2;
  const tronco = W * 0.24; // altura do tronco à vista (do chão até onde a copa começa)
  // redonda; nas árvores largas, um pouco achatada para caber na mesa da A1
  const ry = Math.min(rx * 0.9, (ALTURA_MAXIMA_ARVORE * 0.93 - tronco) / 1.92);
  const cy = tronco + ry * 0.86;
  const ondas = [[3, 0.035, rnd() * 6.283], [5, 0.025, rnd() * 6.283], [7, 0.015, rnd() * 6.283]];
  const raio = (ang) => 1 + ondas.reduce((s, [k, a, f]) => s + a * Math.sin(k * ang + f), 0);
  /** Quanto o ponto está "dentro" (0 no centro, 1 na borda). */
  const dentro = (x, y) => {
    const dx = x / rx, dy = (y - cy) / ry;
    return Math.hypot(dx, dy) / raio(Math.atan2(dy, dx));
  };
  return { rx, ry, cx: 0, cy, tronco, raio, dentro };
}

/** Pontos de luz espalhados por igual na copa (sorteio com distância mínima). */
function pontosDeLuz(copa, espaco, rnd, livre) {
  const pts = [];
  const celula = espaco * 0.7;
  const grade = new Map();
  const chave = (x, y) => `${Math.floor(x / celula)},${Math.floor(y / celula)}`;
  const perto = (x, y) => {
    const gx = Math.floor(x / celula), gy = Math.floor(y / celula);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const q of grade.get(`${gx + i},${gy + j}`) || []) if (Math.hypot(q[0] - x, q[1] - y) < espaco * 0.7) return true;
    }
    return false;
  };
  // a borda primeiro: uma volta de pontos perto dela, para os galhos chegarem à borda
  // por igual e a copa sair redonda (não em triângulo)
  const volta = 2 * Math.PI * copa.rx;
  const nBorda = Math.floor(volta / (espaco * 1.25));
  for (let k = 0; k < nBorda; k++) {
    const a = ((k + rnd() * 0.5) / nBorda) * 2 * Math.PI;
    const f = copa.raio(a) * (0.84 + rnd() * 0.06);
    const x = Math.cos(a) * copa.rx * f, y = copa.cy + Math.sin(a) * copa.ry * f;
    if (y < copa.tronco + copa.ry * 0.12 && Math.abs(x) < copa.rx * 0.3) continue; // o vão em cima do tronco
    if (livre && !livre(x, y)) continue;
    if (perto(x, y)) continue;
    pts.push({ x, y, vivo: true });
    const kk = chave(x, y);
    if (!grade.has(kk)) grade.set(kk, []);
    grade.get(kk).push([x, y]);
  }
  const tentativas = Math.ceil((Math.PI * copa.rx * copa.ry) / (espaco * espaco)) * 30;
  for (let t = 0; t < tentativas; t++) {
    const x = (rnd() * 2 - 1) * copa.rx * 1.15;
    const y = copa.cy + (rnd() * 2 - 1) * copa.ry * 1.15;
    if (copa.dentro(x, y) > 0.93) continue;
    if (y < copa.tronco + copa.ry * 0.12 && Math.abs(x) < copa.rx * 0.18) continue; // o vão em cima do tronco
    if (livre && !livre(x, y)) continue;
    if (perto(x, y)) continue;
    pts.push({ x, y, vivo: true });
    const k = chave(x, y);
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k).push([x, y]);
  }
  return pts;
}

// ---------------------------------------------------------------------------
// galhos (colonização de espaço)

/**
 * Cresce o esqueleto: { x, y, pai } (listas); o nó 0 é o pé do tronco.
 * livre(x, y): o nó pode ficar ali? (fora das palavras, na etapa 4.5b)
 */
function crescer(copa, luz, W, rnd, livre, inicio = null) {
  const passo = W * 0.012;
  const alcance = W * 0.17; // até onde um ponto de luz puxa
  const colheita = W * 0.028; // perto assim, o ponto foi alcançado
  const x = [], y = [], pai = [];
  const novo = (nx, ny, p) => { x.push(nx); y.push(ny); pai.push(p); return x.length - 1; };

  let fimTronco;
  if (inicio) {
    // continua uma árvore que já existe (depois da poda): a luz que já está perto de um
    // galho não puxa mais, e só os vãos voltam a crescer
    for (let i = 0; i < inicio.x.length; i++) novo(inicio.x[i], inicio.y[i], inicio.pai[i]);
    fimTronco = inicio.fimTronco;
    for (const a of luz) for (let n = 0; n < x.length; n++) if (Math.hypot(a.x - x[n], a.y - y[n]) < alcance * 0.42) { a.vivo = false; break; }
  } else {
    // o tronco: sobe do chão balançando um pouco
    const lado = rnd() < 0.5 ? -1 : 1;
    const balanco = W * 0.018 * lado;
    let ultimo = novo(0, 0, -1);
    const topo = copa.tronco + copa.ry * 0.05;
    const nTronco = Math.max(2, Math.ceil(topo / passo));
    for (let k = 1; k <= nTronco; k++) {
      const t = k / nTronco;
      ultimo = novo(balanco * Math.sin(Math.PI * t * 0.9), t * topo, ultimo);
    }
    fimTronco = x.length;
  }

  // o nó mais perto de cada ponto de luz. Um nó que não consegue crescer na direção de um
  // ponto (uma palavra no caminho) fica proibido para aquele ponto, que passa a puxar
  // outro nó: assim os galhos contornam as palavras em vez de parar.
  const maisPerto = luz.map(() => ({ no: -1, d: Infinity, proibidos: null }));
  const medir = (i, de) => {
    const a = luz[i], m = maisPerto[i];
    for (let n = de; n < x.length; n++) {
      if (m.proibidos && m.proibidos.has(n)) continue;
      const d = Math.hypot(a.x - x[n], a.y - y[n]);
      if (d < m.d) { m.d = d; m.no = n; }
    }
  };
  const atualizar = (de) => luz.forEach((a, i) => { if (a.vivo) medir(i, de); });
  atualizar(0);
  const filhosPerto = new Map(); // nó -> [[x, y]] dos filhos (para não crescer duas vezes no mesmo lugar)
  const tentar = (n, dx, dy) => {
    const l2 = Math.hypot(dx, dy);
    for (const giro of [0, 0.45, -0.45, 0.9, -0.9]) {
      const c = Math.cos(giro), s = Math.sin(giro);
      const ux = (dx * c - dy * s) / l2, uy = (dx * s + dy * c) / l2;
      const nx = x[n] + ux * passo, ny = y[n] + uy * passo;
      if (ny < copa.tronco * 0.55) continue;
      if (livre && !livre(nx, ny)) continue;
      const irmaos = filhosPerto.get(n) || [];
      if (irmaos.some(([fx, fy]) => Math.hypot(fx - nx, fy - ny) < passo * 0.45)) return false;
      irmaos.push([nx, ny]);
      filhosPerto.set(n, irmaos);
      novo(nx, ny, n);
      return true;
    }
    return false;
  };
  for (let volta = 0; volta < 900 && x.length < 7000; volta++) {
    const puxa = new Map();
    luz.forEach((a, i) => {
      if (!a.vivo) return;
      const m = maisPerto[i];
      if (m.no < 0 || m.d > alcance) return;
      const v = puxa.get(m.no) || [0, 0, []];
      v[0] += (a.x - x[m.no]) / m.d;
      v[1] += (a.y - y[m.no]) / m.d;
      v[2].push(i);
      puxa.set(m.no, v);
    });
    if (!puxa.size) break;
    const antes = x.length;
    let travados = 0;
    for (const [n, v] of puxa) {
      const l = Math.hypot(v[0], v[1]);
      const ok = l > 1e-6 && tentar(n, v[0] / l + (rnd() - 0.5) * 0.3, v[1] / l + (rnd() - 0.5) * 0.3 + 0.06); // um pouco para cima
      if (ok) continue;
      // travou: os pontos que puxavam este nó passam a puxar outro
      travados++;
      for (const i of v[2]) {
        const m = maisPerto[i];
        if (!m.proibidos) m.proibidos = new Set();
        m.proibidos.add(n);
        m.no = -1; m.d = Infinity;
        medir(i, 0);
      }
    }
    if (x.length === antes && !travados) break;
    // pontos alcançados saem
    luz.forEach((a) => {
      if (!a.vivo) return;
      for (let n = antes; n < x.length; n++) if (Math.hypot(a.x - x[n], a.y - y[n]) < colheita) { a.vivo = false; break; }
    });
    atualizar(antes);
  }
  return { x, y, pai, fimTronco, passo, raioFixo: inicio ? inicio.raioFixo : [] };
}

/**
 * Tira do esqueleto os nós marcados em "sai" (e os filhos deles já vêm marcados).
 * esq.novoIndice[nó antigo] = nó novo (ou -1); esq.raioFixo começa vazio (o galho de
 * cada palavra põe ali [nó, raio]).
 */
function podar(esq, sai) {
  const novoIndice = new Int32Array(esq.x.length).fill(-1);
  const x = [], y = [], pai = [];
  for (let i = 0; i < esq.x.length; i++) {
    if (sai[i]) continue;
    novoIndice[i] = x.length;
    x.push(esq.x[i]); y.push(esq.y[i]);
    pai.push(esq.pai[i] < 0 ? -1 : novoIndice[esq.pai[i]]);
  }
  return { x, y, pai, fimTronco: esq.fimTronco, passo: esq.passo, raioFixo: [], novoIndice };
}

/**
 * Um campo de ondas suave (mm): empurra cada nó um pouco para o lado, conforme o lugar.
 * Aplicado à árvore toda, deixa os galhos retos (o que sobe do tronco, principalmente)
 * com curvas de galho de verdade, sem soltar nada. Some perto do chão (o pé fica firme).
 */
function fazerOndas(W, copa, rnd) {
  const A = W * 0.026;
  const f1 = (2 * Math.PI) / (W * (0.32 + rnd() * 0.08)), f2 = (2 * Math.PI) / (W * (0.19 + rnd() * 0.05));
  const a1 = rnd() * 6.283, a2 = rnd() * 6.283, a3 = rnd() * 6.283, a4 = rnd() * 6.283;
  return (px, py) => {
    const peso = limitar(py / (copa.tronco * 0.9), 0, 1);
    return [
      A * peso * (Math.sin(py * f1 + a1) + 0.45 * Math.sin(py * f2 + px * f2 * 0.6 + a2)),
      A * 0.6 * peso * (Math.sin(px * f1 + a3) + 0.45 * Math.sin(px * f2 - py * f2 * 0.5 + a4)),
    ];
  };
}

/** Ondula os nós a partir de "desde" (os novos, presos a nós já ondulados, ondulam a partir do ponto onde nascem). */
function ondular(esq, ondas, desde = 0) {
  const { x, y, pai } = esq;
  const base = new Map(); // nó novo -> deslocamento do primeiro nó novo daquele galho
  for (let i = desde; i < x.length; i++) {
    const [dx, dy] = ondas(x[i], y[i]);
    let b0 = [0, 0];
    if (desde > 0) {
      const p = pai[i];
      if (p < desde) b0 = [dx, dy]; // nasce aqui: o galho novo parte do nó já ondulado
      else b0 = base.get(p);
      base.set(i, b0);
    }
    x[i] += dx - b0[0];
    y[i] += dy - b0[1];
  }
}

/** Alisa os galhos (os nós de passagem vão para a média dos vizinhos). */
function alisar(esq, voltas = 3, desde = esq.fimTronco) {
  const { x, y, pai } = esq;
  const n = x.length;
  const filhos = new Array(n).fill(0);
  const filho = new Int32Array(n).fill(-1);
  for (let i = 1; i < n; i++) { filhos[pai[i]]++; filho[pai[i]] = i; }
  for (let v = 0; v < voltas; v++) {
    const nx = Float64Array.from(x), ny = Float64Array.from(y);
    for (let i = desde; i < n; i++) {
      if (filhos[i] !== 1 || pai[i] < 0) continue;
      const a = pai[i], b = filho[i];
      nx[i] = (x[a] + 2 * x[i] + x[b]) / 4;
      ny[i] = (y[a] + 2 * y[i] + y[b]) / 4;
    }
    for (let i = 0; i < n; i++) { x[i] = nx[i]; y[i] = ny[i]; }
  }
  return { filhos };
}

/**
 * Raio de cada nó: as pontas têm o raio mínimo e cada galho engrossa com o número de
 * pontas que segura (regra de Leonardo: a seção do galho = a soma das seções dos filhos).
 */
function raios(esq, filhos, rMin, rMax, rTronco) {
  const n = esq.x.length;
  const soma = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    if (!filhos[i]) soma[i] += 1;
    if (esq.pai[i] >= 0) soma[esq.pai[i]] += soma[i];
  }
  const r = new Float64Array(n);
  // seção do galho = soma das seções dos filhos (expoente 2): os galhos que sobem do tronco
  // saem grossos e vão afinando com a altura, até a ponta
  for (let i = 0; i < n; i++) r[i] = Math.min(i < esq.fimTronco ? rMax : rTronco * 0.88, rMin * Math.sqrt(soma[i]));
  // o tronco é firme: nunca mais fino que rTronco (afina só um pouco até a copa)
  for (let i = 0; i < esq.fimTronco; i++) {
    const t = i / Math.max(1, esq.fimTronco - 1);
    r[i] = Math.max(r[i], rTronco * (1 - 0.18 * t));
  }
  return r;
}

// ---------------------------------------------------------------------------
// a árvore inteira

// ---------------------------------------------------------------------------
// palavras

/** Gira (ang, radianos) em volta do (0, 0) e desloca (dx, dy mm) a forma. */
function girarMover(forma, ang, dx, dy) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const ix = dx * ESCALA, iy = dy * ESCALA;
  return forma.map((ct) => ct.map((q) => ({ x: Math.round(q.x * c - q.y * s + ix), y: Math.round(q.x * s + q.y * c + iy) })));
}

/** Caixa girada (centro, meias medidas e ângulo) -> os 4 cantos. */
function cantos(b) {
  const c = Math.cos(b.ang), s = Math.sin(b.ang);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.cx + i * b.hx * c - j * b.hy * s, b.cy + i * b.hx * s + j * b.hy * c]);
}

/** O ponto (x, y) está dentro da caixa girada b? */
function dentroDaCaixa(b, x, y) {
  const c = Math.cos(b.ang), s = Math.sin(b.ang);
  const u = (x - b.cx) * c + (y - b.cy) * s, v = -(x - b.cx) * s + (y - b.cy) * c;
  return Math.abs(u) <= b.hx && Math.abs(v) <= b.hy;
}

/** Duas caixas giradas se encostam? (eixos separadores) */
function caixasSeTocam(a, b) {
  const ca = cantos(a), cb = cantos(b);
  for (const ang of [a.ang, a.ang + Math.PI / 2, b.ang, b.ang + Math.PI / 2]) {
    const ex = Math.cos(ang), ey = Math.sin(ang);
    const pa = ca.map(([x, y]) => x * ex + y * ey), pb = cb.map(([x, y]) => x * ex + y * ey);
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}

/**
 * A palavra num galho curvo (coordenadas próprias: o galho é um arco que sobe nas duas
 * pontas, com o meio da palavra em u = 0). Cada letra senta no galho girada pela curva,
 * e o galho afina da ponta de dentro (lado do tronco) para a de fora, onde passa um pouco
 * da palavra. lado: +1 = o galho cresce para a direita (a ponta de dentro é o começo da
 * palavra); -1 = para a esquerda. curva: quanto o galho vira de uma ponta à outra (rad).
 * Devolve { letras, desce, nos: [[u, v, r]] (de dentro para fora), noLetras: [i0, i1],
 * caixa, inicio: { u, v, du, dv } (o começo do galho e a direção para fora), engrossadas }.
 */
function palavraCurva(fonte, texto, altura, p, lado, curva, rb, rMin, passo, margem, afinar = true) {
  const traco = p.tracoMinimo;
  const inteira = textoEmForma(fonte, texto, { altura });
  if (!inteira.forma.length) return null;
  const letrasDoTexto = Array.from(texto.normalize('NFC'));
  const glifos = inteira.glifos.length === letrasDoTexto.length ? inteira.glifos : null;
  const Lw = glifos ? glifos[glifos.length - 1].x1 : caixa(inteira.forma).x1;
  const um0 = Lw / 2;
  const k = curva / Math.max(1, Lw); // curvatura (1/mm)
  const C = (s) => (Math.abs(k) < 1e-6 ? [s, 0] : [Math.sin(k * s) / k, (1 - Math.cos(k * s)) / k]);
  const rFim = afinar ? Math.max(rMin * 1.1, rb * 0.45) : rb; // afina bem até a ponta (galho, não varal)
  const tDentro = (s) => limitar(lado > 0 ? (s + Lw / 2) / Lw : (Lw / 2 - s) / Lw, 0, 1);
  const raio = (s) => rb + (rFim - rb) * tDentro(s);
  const abre = 1 + Math.max(0, k) * altura * 0.35; // numa curva para cima, as letras se afastam um pouco
  let engrossadas = false;
  const engrossar = (g) => {
    if (!p.engrossar) return g;
    // com folga: a peça ainda vai ser ajustada à largura pedida (pode encolher um pouco)
    const alvo = traco * 1.15;
    const finas = partesFinas(g, alvo);
    if (!finas.length) return g;
    engrossadas = true;
    return unir(g, inflar(finas, alvo / 2));
  };
  const corte = -altura * 0.06;
  const pecasLetras = [], pecasDesce = [];
  const porNaCurva = (forma, uCentro) => {
    const s = (uCentro - um0) * abre;
    const phi = k * s;
    const [cx, cy] = C(s);
    const sobe = raio(s) * 0.55;
    return (f) => girarMover(girarMover(f, 0, -uCentro, 0), phi, cx - Math.sin(phi) * sobe, cy + Math.cos(phi) * sobe);
  };
  if (glifos) {
    letrasDoTexto.forEach((ch, i) => {
      if (!glifos[i].tinhaDesenho) return;
      let g = textoEmForma(fonte, ch, { altura }).forma;
      if (!g.length) return;
      g = engrossar(girarMover(g, 0, glifos[i].x0, 0));
      const mover = porNaCurva(g, (glifos[i].x0 + glifos[i].x1) / 2);
      pecasLetras.push(mover(g));
      const d = intersecao(g, retangulo(-1e3, -1e3, 1e3, corte));
      if (d.length) pecasDesce.push(mover(d));
    });
  } else {
    const g = engrossar(inteira.forma);
    const mover = porNaCurva(g, um0);
    pecasLetras.push(mover(g));
    const d = intersecao(g, retangulo(-1e3, -1e3, 1e3, corte));
    if (d.length) pecasDesce.push(mover(d));
  }
  const letras = unir(...pecasLetras);
  const desce = pecasDesce.length ? unir(...pecasDesce) : [];
  // o galho: da ponta de dentro (um pouco antes da primeira letra) até depois da última
  const sDentro = lado > 0 ? -Lw / 2 * abre - margem * 0.3 : Lw / 2 * abre + margem * 0.3;
  const sLetraFora = lado > 0 ? Lw / 2 * abre : -Lw / 2 * abre;
  const sFora = sLetraFora + lado * altura * 0.45;
  const nos = [];
  const nPassos = Math.max(3, Math.ceil(Math.abs(sFora - sDentro) / passo));
  let i0 = -1, i1 = -1;
  for (let q = 0; q <= nPassos; q++) {
    const s = sDentro + ((sFora - sDentro) * q) / nPassos;
    const alem = (s - sLetraFora) * lado; // > 0 depois da última letra: afina até a ponta
    const rr = alem > 0 ? rFim - (rFim - rMin) * Math.min(1, alem / (altura * 0.45)) : raio(s);
    const [cx, cy] = C(s);
    nos.push([cx, cy, rr]);
    if (alem <= 0) { if (i0 < 0) i0 = q; i1 = q; }
  }
  const phi0 = k * sDentro;
  const inicio = { u: nos[0][0], v: nos[0][1], du: Math.cos(phi0) * lado, dv: Math.sin(phi0) * lado };
  const ramoLetras = [];
  for (let q = Math.max(1, i0); q <= i1 + 1 && q < nos.length; q++) ramoLetras.push(galho(...nos[q - 1], ...nos[q]));
  const cx = caixa(unir(letras, ...ramoLetras));
  return { letras, desce, nos, noLetras: [i0, i1], ramoLetras, caixa: cx, inicio, engrossadas, altura };
}

/**
 * A palavra pronta (coordenadas próprias): as letras, o galho embaixo delas (com um vão em
 * volta da cedilha e das pernas de g, j, p, q, y) e uma perninha até a letra ou o galho de
 * baixo para cada acento e pingo.
 */
function palavraNoGalho(m, traco) {
  let base = unir(...m.ramoLetras);
  if (m.desce.length) base = subtrair(base, inflar(m.desce, Math.max(0.8, traco * 0.7)));
  let forma = unir(m.letras, base);
  const perna = traco * 1.05;
  for (let volta = 0; volta < 30; volta++) {
    const pecas = separar(forma).map((f) => ({ f, c: caixa(f), a: area(f) })).sort((q, w) => w.a - q.a);
    if (pecas.length <= 1) break;
    const principal = pecas[0].f;
    const { f: solta, c: cs } = pecas[1];
    const baixo = pontoMaisBaixo(solta);
    const xm = limitar(baixo.x, cs.x0 + perna / 2, cs.x1 - perna / 2);
    const faixa = (y0, y1) => retangulo(xm - perna / 2, y0, xm + perna / 2, y1);
    const dentro = intersecao(solta, faixa(cs.y0 - 1, cs.y1 + 1));
    const fundo = dentro.length ? caixa(dentro).y0 : cs.y0;
    const embaixo = intersecao(principal, faixa(m.caixa.y0 - 1, fundo));
    if (embaixo.length) forma = unir(forma, faixa(caixa(embaixo).y1 - 0.3, fundo + 0.3));
    else forma = ligarSoltas(forma, traco, 1); // nada embaixo (raro): pelo ponto mais perto
  }
  return forma;
}

/**
 * Senta cada palavra num galho próprio que nasce de um galho da árvore: o galhinho sai de
 * um nó perto da ponta de dentro da palavra (o lado do tronco), faz uma curva suave e corre
 * por baixo das letras, para fora e subindo, como um galho que cresce para a borda da copa,
 * e termina afinando um pouco depois da palavra (a ponta ganha folhas). Os galhos da árvore
 * que passariam pelas letras são podados depois.
 * Devolve { postas: [{ texto, m, ang, ox, oy, caixa, no, nos: [[x, y, r]] }], naoCouberam }.
 */
function sentarPalavras(palavras, fonte, p, copa, W, rnd, esq, r, rMin, rTronco, margem) {
  const { x, y, pai } = esq;
  const n = x.length;
  const A = Math.PI * copa.rx * copa.ry;
  const fracao = { leve: 0.2, media: 0.17, cheia: 0.15 }[p.densidade];
  const medidas = palavras.map((t) => {
    const c = caixa(textoEmForma(fonte, t, { altura: 10 }).forma);
    return c ? { prop: c.largura / 10, alto: (c.y1 - Math.min(0, c.y0)) / 10 } : { prop: 0.6 * t.length, alto: 1.3 };
  });
  const soma = medidas.reduce((s, m) => s + m.prop * m.alto * 1.15, 0) || 1;
  const h0 = Math.min(W * 0.09, Math.sqrt((fracao * A) / soma)) * (p.tamanhoPalavras / 100);
  const maxRad = (p.inclinacao * Math.PI) / 180;
  // nós por célula (procura rápida dos nós perto de um ponto)
  const cel = W * 0.04;
  const grade = new Map();
  for (let i = esq.fimTronco; i < n; i++) {
    const k = `${Math.floor(x[i] / cel)},${Math.floor(y[i] / cel)}`;
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k).push(i);
  }
  const nosPerto = (px, py, raio) => {
    const out = [];
    const g0 = Math.floor((px - raio) / cel), g1 = Math.floor((px + raio) / cel);
    const j0 = Math.floor((py - raio) / cel), j1 = Math.floor((py + raio) / cel);
    for (let i = g0; i <= g1; i++) for (let j = j0; j <= j1; j++) for (const q of grade.get(`${i},${j}`) || []) {
      if (Math.hypot(x[q] - px, y[q] - py) <= raio) out.push(q);
    }
    return out;
  };
  const protegidos = new Set(); // nós que seguram galhos de palavras (não podem ser podados)
  const postas = [], naoCouberam = [];
  const ordem = palavras.map((t, i) => i).sort((a, b) => (a === 0 ? -1 : b === 0 ? 1 : medidas[b].prop - medidas[a].prop));
  for (const iw of ordem) {
    const texto = palavras[iw];
    let altura = h0;
    if (p.modo === 'valores') altura *= iw === 0 ? 1.2 : 0.88 + 0.24 * rnd();
    altura = Math.min(altura, (W * 0.55) / Math.max(0.1, medidas[iw].prop));
    // o galho faz um arco: sobe saindo da árvore e se abaixa na ponta (negativo = arco,
    // como galho; positivo seria uma barriga, como varal)
    const curva = -Math.min(0.26 + 0.14 * rnd(), maxRad * 1.1);
    let posta = null;
    for (let tentativa = 0; tentativa < 7 && !posta; tentativa++, altura *= 0.9) {
      const rb = limitar(altura * 0.19, rMin * 1.6, rTronco * 0.4);
      // da 4ª tentativa em diante, menos exigente (galho um pouco mais grosso podado, mais
      // perto da borda, apoio mais longe), para a palavra não ficar de fora
      const frouxo = tentativa >= 3;
      const modelos = {};
      let melhor = null;
      const passoBusca = W * 0.025;
      for (let gx = -copa.rx; gx <= copa.rx; gx += passoBusca) {
        for (let gy = copa.cy - copa.ry * 0.7; gy <= copa.cy + copa.ry; gy += passoBusca) {
          // o galho da palavra cresce para fora (para o lado de gx)
          const lado = Math.abs(gx) < copa.rx * 0.08 ? (rnd() < 0.5 ? -1 : 1) : Math.sign(gx);
          if (!(lado in modelos)) modelos[lado] = palavraCurva(fonte, texto, altura, p, lado, curva, rb, rMin, esq.passo, margem);
          const m = modelos[lado];
          if (!m) break;
          const c = m.caixa;
          // inclinação: sobe um pouco para fora, mais quanto mais longe do meio
          const ang = lado * limitar((gx / copa.rx) * lado, 0, 1) * maxRad * 0.5;
          const ux = Math.cos(ang), uy = Math.sin(ang);
          const cu = (c.x0 + c.x1) / 2, cv = (c.y0 + c.y1) / 2;
          const ox = gx - (cu * ux - cv * uy), oy = gy - (cu * uy + cv * ux);
          const P = (u, v) => [ox + u * ux - v * uy, oy + u * uy + v * ux];
          const b = { cx: gx, cy: gy, hx: c.largura / 2 + margem, hy: c.altura / 2 + margem, ang };
          if (cantos(b).some(([qx, qy]) => copa.dentro(qx, qy) > (frouxo ? 0.95 : 0.9) || qy < copa.cy - copa.ry * (frouxo ? 0.7 : 0.62))) continue;
          if (postas.some((o) => caixasSeTocam({ ...b, hx: b.hx + margem, hy: b.hy + margem }, o.caixa))) continue;
          // galho grosso atravessando a palavra: não (o corte apareceria)
          let ruim = false, podados = 0;
          for (const q of nosPerto(gx, gy, Math.hypot(b.hx, b.hy) + rTronco)) {
            if (!dentroDaCaixa({ ...b, hx: b.hx + r[q], hy: b.hy + r[q] }, x[q], y[q])) continue;
            if (r[q] > rMin * (frouxo ? 3.6 : 2.6) || protegidos.has(q)) { ruim = true; break; }
            podados++;
          }
          if (ruim) continue;
          const [sx, sy] = P(m.inicio.u, m.inicio.v);
          const dir = [m.inicio.du * ux - m.inicio.dv * uy, m.inicio.du * uy + m.inicio.dv * ux]; // para fora
          // nó de apoio: atrás e abaixo da ponta de dentro, grosso o bastante, fora da palavra
          let apoio = null;
          for (const q of nosPerto(sx, sy, altura * (frouxo ? 2.4 : 1.6) + rTronco)) {
            if (r[q] < rb * 0.75) continue;
            if (dentroDaCaixa({ ...b, hx: b.hx + r[q] + margem, hy: b.hy + r[q] + margem }, x[q], y[q])) continue;
            const dx = sx - x[q], dy = sy - y[q];
            const d = Math.hypot(dx, dy);
            if (d < altura * 0.35) continue;
            const frente = (dx * dir[0] + dy * dir[1]) / d; // o galho vem de trás
            if (frente < 0.15) continue;
            if (y[q] > sy + rb) continue; // vem de baixo ou do lado
            const nota = -d * (1.3 - frente);
            if (!apoio || nota > apoio.nota) apoio = { q, nota, d };
          }
          if (!apoio) continue;
          // o apoio não pode depender de um nó que será podado (dentro de uma palavra)
          let quebrado = false;
          for (let q = apoio.q; q >= 0 && !quebrado; q = pai[q]) {
            if (dentroDaCaixa(b, x[q], y[q]) || postas.some((o) => dentroDaCaixa(o.caixa, x[q], y[q]))) quebrado = true;
          }
          if (quebrado) continue;
          // a curva do apoio até o começo do galho da palavra (Bézier com as tangentes dos galhos)
          const q0 = apoio.q;
          const tq = pai[q0] >= 0 ? [x[q0] - x[pai[q0]], y[q0] - y[pai[q0]]] : [0, 1];
          const lt = Math.hypot(...tq) || 1;
          const k1 = apoio.d * 0.4;
          const t0 = [(tq[0] / lt + dir[0]) / 2, (tq[1] / lt + dir[1]) / 2];
          const lt0 = Math.hypot(...t0) || 1;
          const B = [[x[q0], y[q0]], [x[q0] + (t0[0] / lt0) * k1, y[q0] + (t0[1] / lt0) * k1], [sx - dir[0] * k1, sy - dir[1] * k1], [sx, sy]];
          const nCurva = Math.max(2, Math.ceil(apoio.d / esq.passo));
          const nos = [];
          const r0 = Math.min(r[q0] * 0.85, m.nos[0][2] * 1.5);
          for (let kk = 1; kk < nCurva; kk++) {
            const t = kk / nCurva, s = 1 - t;
            const px = s * s * s * B[0][0] + 3 * s * s * t * B[1][0] + 3 * s * t * t * B[2][0] + t * t * t * B[3][0];
            const py = s * s * s * B[0][1] + 3 * s * s * t * B[1][1] + 3 * s * t * t * B[2][1] + t * t * t * B[3][1];
            nos.push([px, py, r0 + (m.nos[0][2] - r0) * t]);
          }
          if (nos.some(([px, py]) => dentroDaCaixa({ ...b, hx: b.hx - margem * 1.3, hy: b.hy - margem }, px, py) || postas.some((o) => dentroDaCaixa(o.caixa, px, py)))) continue;
          for (const [u, v, rr] of m.nos) nos.push([...P(u, v), rr]);
          if (nos.some(([px, py]) => copa.dentro(px, py) > 1.02 || postas.some((o) => dentroDaCaixa(o.caixa, px, py)))) continue;
          let nota;
          if (!postas.length) nota = -Math.abs(gy - (copa.cy + copa.ry * 0.25)) - Math.abs(gx) * 0.8;
          else {
            const dOutras = Math.min(...postas.map((o) => Math.hypot(o.caixa.cx - gx, o.caixa.cy - gy) - (o.caixa.hx + b.hx) * 0.5));
            const dBorda = (1 - copa.dentro(gx, gy)) * copa.ry;
            nota = Math.min(dOutras, dBorda * 1.6);
          }
          nota += -podados * W * 0.0015 - apoio.d * 0.05 + rnd() * W * 0.01;
          if (!melhor || nota > melhor.nota) melhor = { nota, m, ang, ox, oy, caixa: b, no: q0, nos, lado, iLetras: [nCurva - 1 + m.noLetras[0], nCurva - 1 + m.noLetras[1]] };
        }
      }
      if (melhor) posta = { texto, altura, ...melhor };
    }
    if (posta) {
      postas.push(posta);
      for (let q = posta.no; q >= 0; q = pai[q]) protegidos.add(q);
    } else naoCouberam.push(texto);
  }
  return { postas, naoCouberam };
}

/**
 * Onde galhos e folhas podem ficar: fora das palavras engordadas pela margem. Vira uma
 * grade de células de 0,5 mm (preenchida linha a linha pelo contorno), para a pergunta
 * "está livre?" sair rápida mesmo com milhares de galhos.
 */
function mascaraLivre(formas, margem) {
  const gordas = formas.map((f) => inflar(f, margem));
  const tudo = gordas.flat();
  const cx = caixa(tudo);
  if (!cx) return () => true;
  const cel = 0.5;
  const x0 = cx.x0 - cel, y0 = cx.y0 - cel;
  const nx = Math.ceil((cx.x1 - x0) / cel) + 2, ny = Math.ceil((cx.y1 - y0) / cel) + 2;
  const grade = new Uint8Array(nx * ny);
  // arestas em mm
  const arestas = [];
  for (const c of tudo) {
    for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
      arestas.push([c[j].x / ESCALA, c[j].y / ESCALA, c[i].x / ESCALA, c[i].y / ESCALA]);
    }
  }
  // cada forma engordada pinta a grade pela regra par-ímpar (os miolos que sobraram ficam livres)
  let inicio = 0;
  for (const g of gordas) {
    let nArestas = 0;
    for (const c of g) nArestas += c.length;
    const minhas = arestas.slice(inicio, inicio + nArestas);
    inicio += nArestas;
    for (let j = 0; j < ny; j++) {
      const yy = y0 + (j + 0.5) * cel;
      const cortes = [];
      for (const [ax, ay, bx, by] of minhas) {
        if ((ay > yy) !== (by > yy)) cortes.push(ax + ((yy - ay) * (bx - ax)) / (by - ay));
      }
      if (!cortes.length) continue;
      cortes.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cortes.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((cortes[k] - x0) / cel - 0.5)), i1 = Math.min(nx - 1, Math.floor((cortes[k + 1] - x0) / cel - 0.5));
        for (let i = i0; i <= i1; i++) grade[j * nx + i] = 1;
      }
    }
  }
  // distância (mm) de cada célula até a área ocupada (chanfro 3-4, duas passadas)
  const dist = new Float32Array(nx * ny);
  const LONGE = 1e9;
  for (let k = 0; k < dist.length; k++) dist[k] = grade[k] ? 0 : LONGE;
  const a = cel, b = cel * Math.SQRT2;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    let v = dist[k];
    if (i > 0) v = Math.min(v, dist[k - 1] + a);
    if (j > 0) {
      v = Math.min(v, dist[k - nx] + a);
      if (i > 0) v = Math.min(v, dist[k - nx - 1] + b);
      if (i < nx - 1) v = Math.min(v, dist[k - nx + 1] + b);
    }
    dist[k] = v;
  }
  for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const k = j * nx + i;
    let v = dist[k];
    if (i < nx - 1) v = Math.min(v, dist[k + 1] + a);
    if (j < ny - 1) {
      v = Math.min(v, dist[k + nx] + a);
      if (i < nx - 1) v = Math.min(v, dist[k + nx + 1] + b);
      if (i > 0) v = Math.min(v, dist[k + nx - 1] + b);
    }
    dist[k] = v;
  }
  const celula = (px, py) => {
    const i = Math.floor((px - x0) / cel), j = Math.floor((py - y0) / cel);
    return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i;
  };
  const livre = (px, py) => { const k = celula(px, py); return k < 0 || !grade[k]; };
  /** Distância (mm) do ponto até as palavras engordadas (0 dentro; longe = Infinity). */
  livre.distancia = (px, py) => { const k = celula(px, py); return k < 0 || dist[k] >= LONGE ? Infinity : dist[k]; };
  return livre;
}

// ---------------------------------------------------------------------------
// estilo orgânico (o padrão desde a 4.5b): as palavras primeiro, os galhos em volta

/**
 * Acabamentos do estilo orgânico (frações da largura ou da altura das letras).
 * folha: tamanho da folha; luz: distância entre os pontos de luz do preenchimento;
 * berco: grossura do galho embaixo da palavra (× altura das letras); caracol: voltas do
 * caracol na ponta de cada berço (0 = termina em folhas); galho: multiplica o galho mais fino.
 */
const ACABAMENTOS = {
  folhas: { folha: 0.07, gorda: 0.55, entre: 0.7, ate: 1, luz: 0.032, miolo: 0.8, berco: 0.12, caracol: 0, galho: 1.3 },
  delicado: { folha: 0.05, gorda: 0.5, entre: 0.8, ate: 1, luz: 0.04, miolo: 0.82, berco: 0.08, caracol: 1, galho: 1.0 },
  caracois: { folha: 0.07, gorda: 0.55, entre: 1.3, ate: 0.4, luz: 0.075, miolo: 0.88, berco: 0.16, caracol: 1.35, galho: 1.6 },
};
const AJUSTE_DENSIDADE = { leve: { luz: 1.3, folhas: 0.65 }, media: { luz: 1, folhas: 1 }, cheia: { luz: 0.82, folhas: 1.25 } };

/** A copa do estilo orgânico: redonda (oval só nas árvores largas, para caber na mesa). */
function copaRedonda(W) {
  const rx = W / 2;
  const tronco = W * 0.2;
  const ry = Math.min(rx, (ALTURA_MAXIMA_ARVORE * 0.93 - tronco) / 1.9);
  const cy = tronco + ry * 0.88;
  return { rx, ry, cx: 0, cy, tronco, raio: () => 1, dentro: (x, y) => Math.hypot(x / rx, (y - cy) / ry) };
}

/**
 * Arruma as palavras em fileiras dentro da copa redonda, do maior tamanho que cabe (na
 * ordem digitada; o app escolhe quantas fileiras e quem vai em cada uma). As fileiras de
 * cima e de baixo inclinam as palavras das pontas, acompanhando o círculo. O título, se
 * houver, fica em cima, maior, encostado na borda da copa.
 * Devolve [{ texto, altura, m, ang, ox, oy, rb, linha, titulo, caixa }].
 */
function arrumarPalavras(palavras, titulo, fonte, p, copa, W, rMin, acab, passo, margem) {
  const larguraDe = (t) => {
    const c = caixa(textoEmForma(fonte, t, { altura: 10 }).forma);
    return c ? c.largura / 10 : 0.6 * t.length;
  };
  const f = acab.miolo; // o miolo das palavras; o resto, até a borda, é das folhas
  const corda = (yy) => {
    const v = (yy - copa.cy) / (copa.ry * f);
    return v * v >= 1 ? 0 : 2 * copa.rx * f * Math.sqrt(1 - v * v);
  };
  const ALTO = 1.62, VAO = 0.42, VAO_X = 0.95, PONTA = 0.45; // em alturas de letra
  const fundo = copa.cy - copa.ry * 0.6;
  let topo = copa.cy + copa.ry * 0.86;
  const itens = [];
  const tam = p.tamanhoPalavras / 100;
  const rbDe = (h) => Math.max(rMin * acab.galho * 1.3, h * acab.berco);
  const modelo = (texto, h) => palavraCurva(fonte, texto, h, p, 1, 0, rbDe(h), rMin, passo, margem, false);

  if (titulo) {
    const lt = larguraDe(titulo);
    const hT = Math.min(W * 0.17, (copa.rx * 1.15) / lt) * Math.min(1.15, tam);
    const m = modelo(titulo, hT);
    if (m) {
      const c = caixa(m.letras);
      const oy = copa.cy + copa.ry * 1.02 - c.y1; // o topo do título encosta na borda de cima
      itens.push({ texto: titulo, altura: hT, m, ang: 0, ox: 0, oy, rb: rbDe(hT), linha: -1, titulo: true });
      topo = oy - rbDe(hT) - VAO * hT * 0.9;
    }
  }
  const n = palavras.length;
  if (n) {
    const props = palavras.map(larguraDe);
    // o bloco de fileiras cabe na copa com a fileira de cima em y1?
    const cabeEm = (h, cortes, y1) => {
      for (let k = 0; k + 1 < cortes.length; k++) {
        const y0 = y1 - ALTO * h;
        if (y0 < fundo - 1e-6) return false;
        let w = 0;
        for (let i = cortes[k]; i < cortes[k + 1]; i++) w += props[i] * h;
        w += (cortes[k + 1] - cortes[k] - 1) * VAO_X * h + 2 * PONTA * h;
        if (w > Math.min(corda(y1), corda(y0))) return false;
        y1 = y0 - VAO * h;
      }
      return true;
    };
    const alturaDoBloco = (h, nL) => nL * ALTO * h + (nL - 1) * VAO * h;
    // devolve a posição (y da fileira de cima) em que cabe, ou null
    const cabe = (h, cortes) => {
      const folga = topo - fundo - alturaDoBloco(h, cortes.length - 1);
      if (folga < 0) return null;
      // do meio da folga para os lados: prefere o bloco centrado
      for (const t of [0.5, 0.38, 0.62, 0.25, 0.75, 0.12, 0.88, 0, 1]) {
        const y1 = topo - folga * t;
        if (cabeEm(h, cortes, y1)) return y1;
      }
      return null;
    };
    const maior = (cortes) => {
      let lo = 0, hi = W * 0.22;
      for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; if (cabe(mid, cortes) != null) lo = mid; else hi = mid; }
      return lo;
    };
    // todas as divisões em fileiras (na ordem), até 7 fileiras
    let melhor = { h: -1, cortes: null };
    const tentar = (cortes) => {
      const h = maior(cortes);
      // empate: prefere fileiras de tamanho parecido
      if (h > melhor.h * 1.002) melhor = { h, cortes: cortes.slice() };
    };
    const gerar = (cortes, de) => {
      if (de === n) { tentar([...cortes, n]); return; }
      if (cortes.length > 7) return;
      for (let fim = de + 1; fim <= n; fim++) {
        cortes.push(de);
        if (fim === n) tentar([...cortes, n]);
        else gerar2(cortes, fim);
        cortes.pop();
      }
    };
    const gerar2 = (cortes, de) => {
      for (let fim = de + 1; fim <= n; fim++) {
        if (cortes.length >= 7) break;
        cortes.push(de);
        if (fim === n) tentar([...cortes, n]);
        else gerar2(cortes, fim);
        cortes.pop();
      }
    };
    gerar([], 0);
    const cortes = melhor.cortes;
    const hCabe = melhor.h;
    let h = Math.max(Math.min(hCabe, W * 0.11 * tam), 1);
    const nLinhas = cortes.length - 1;
    const altura = alturaDoBloco(h, nLinhas);
    let y1 = cabe(h, cortes) ?? topo - Math.max(0, topo - fundo - altura) * 0.5;
    const meio = y1 - altura / 2;
    const maxRad = (p.inclinacao * Math.PI) / 180;
    for (let k = 0; k < nLinhas; k++) {
      const y0 = y1 - ALTO * h;
      const idx = [];
      for (let i = cortes[k]; i < cortes[k + 1]; i++) idx.push(i);
      const larg = idx.map((i) => props[i] * h);
      const usado = larg.reduce((s, v) => s + v, 0) + (idx.length - 1) * VAO_X * h;
      const disp = Math.min(corda(y1), corda(y0)) - 2 * PONTA * h;
      const sobra = Math.max(0, disp - usado);
      const vaoExtra = (sobra * 0.55) / (idx.length + 1);
      let x = -(usado + vaoExtra * (idx.length - 1)) / 2;
      const rb = rbDe(h);
      const yLinha = y0 + rb; // o centro do galho embaixo da fileira
      const t = nLinhas > 1 ? limitar(((y0 + y1) / 2 - meio) / (altura / 2), -1, 1) : 0;
      idx.forEach((i, j) => {
        const m = modelo(palavras[i], h);
        const xc = x + larg[j] / 2;
        x += larg[j] + VAO_X * h + vaoExtra;
        if (!m) return;
        const ang = limitar(-(xc / copa.rx) * 0.55 * t, -maxRad, maxRad);
        itens.push({ texto: palavras[i], altura: h, m, ang, ox: xc, oy: yLinha, rb, linha: k, titulo: false });
      });
      y1 = y0 - VAO * h;
    }
  }
  for (const w of itens) {
    const c = caixa(w.m.letras);
    const cu = (c.x0 + c.x1) / 2, cv = (c.y0 + c.y1) / 2 - w.rb / 2;
    const co = Math.cos(w.ang), si = Math.sin(w.ang);
    w.caixa = { cx: w.ox + cu * co - cv * si, cy: w.oy + cu * si + cv * co, hx: c.largura / 2, hy: (c.altura + w.rb * 1.6) / 2, ang: w.ang };
  }
  return itens;
}

/**
 * Os dois braços do berço de uma palavra (coordenadas da palavra: o galho embaixo das
 * letras em y = 0, o meio da palavra em x = 0): de cada lado, o galho corre por baixo das
 * letras, faz a curva para cima passando da última letra e sobe pelo lado; termina num
 * caracol para fora (acabamentos delicado e caracóis) ou numa pontinha com folhas.
 * Devolve [[u, v, r, semFolha]] por lado (do meio para a ponta).
 */
function bracosDoBerco(w, acab, rMin, passo) {
  const c = caixa(w.m.letras);
  const h = w.altura, rb = w.rb;
  const lados = [];
  for (const s of [-1, 1]) {
    const pts = [];
    const xa = (s > 0 ? c.x1 : c.x0) + s * h * 0.12;
    for (let u = passo; u < Math.abs(xa); u += passo) pts.push([s * u, 0, rb, false]);
    const rho = h * 0.36;
    const nArco = Math.max(3, Math.ceil((rho * Math.PI) / 2 / passo));
    for (let k = 1; k <= nArco; k++) {
      const a = -Math.PI / 2 + (s * (k / nArco) * Math.PI) / 2;
      pts.push([xa + rho * Math.cos(a) * (s > 0 ? 1 : 1), rho + rho * Math.sin(a), rb * (1 - 0.1 * (k / nArco)), false]);
    }
    // sobe pelo lado da palavra
    let [px, py] = pts[pts.length - 1];
    const sobe = rb * 0.55 + h * (acab.caracol ? 0.62 : 0.78);
    while (py < sobe) { py += passo; pts.push([px, py, rb * 0.88, false]); }
    // a ponta: caracol para fora, ou uma curvinha para fora (com folhas)
    let dir = Math.PI / 2;
    const voltas = acab.caracol ? acab.caracol * Math.PI * 1.25 : 0.6;
    const r0 = acab.caracol ? h * 0.2 : h * 0.5;
    let virado = 0;
    while (virado < voltas) {
      const t = virado / voltas;
      const raioCurva = r0 * (1 - 0.75 * t);
      const dTh = passo / raioCurva;
      dir -= s * dTh;
      virado += dTh;
      px += Math.cos(dir) * passo;
      py += Math.sin(dir) * passo;
      const rr = acab.caracol ? Math.max(rMin * acab.galho, rb * 0.88 * (1 - 0.6 * t)) : Math.max(rMin, rb * 0.8 * (1 - 0.5 * t));
      pts.push([px, py, rr, !!acab.caracol]);
    }
    lados.push(pts);
  }
  return lados;
}

/** Um passarinho de perfil, olhando para a direita (vira = -1: para a esquerda), com os pés em (x, y). */
function passarinho(x, y, s, vira) {
  const P = (pts) => contorno(pts.map(([u, v]) => [x + vira * u, y + v]));
  const elipse = (cx, cy, a, b, giro) => {
    const pts = [];
    for (let k = 0; k < 28; k++) {
      const t = (k / 28) * 2 * Math.PI;
      const u = a * Math.cos(t), v = b * Math.sin(t);
      pts.push([cx + u * Math.cos(giro) - v * Math.sin(giro), cy + u * Math.sin(giro) + v * Math.cos(giro)]);
    }
    return P(pts);
  };
  const perna = Math.max(0.9, s * 0.07);
  return unir(
    elipse(0, s * 0.42, s * 0.4, s * 0.25, 0.25), // corpo
    elipse(s * 0.33, s * 0.74, s * 0.17, s * 0.16, 0), // cabeça
    P([[s * 0.46, s * 0.8], [s * 0.66, s * 0.74], [s * 0.46, s * 0.68]]), // bico
    P([[-s * 0.25, s * 0.42], [-s * 0.72, s * 0.22], [-s * 0.7, s * 0.08], [-s * 0.2, s * 0.26]]), // rabo
    P([[-perna / 2, -s * 0.05], [perna / 2, -s * 0.05], [perna / 2 + s * 0.02, s * 0.24], [-perna / 2 + s * 0.02, s * 0.24]]), // pernas
    P([[s * 0.12 - perna / 2, -s * 0.05], [s * 0.12 + perna / 2, -s * 0.05], [s * 0.12 + perna / 2, s * 0.24], [s * 0.12 - perna / 2, s * 0.24]]),
  );
}

/** Fila de prioridade simples (menor custo primeiro). */
function filaMinima() {
  const c = [], k = [];
  return {
    get tamanho() { return c.length; },
    por(custo, chave) {
      c.push(custo); k.push(chave);
      let i = c.length - 1;
      while (i > 0) {
        const pa = (i - 1) >> 1;
        if (c[pa] <= c[i]) break;
        [c[pa], c[i]] = [c[i], c[pa]]; [k[pa], k[i]] = [k[i], k[pa]];
        i = pa;
      }
    },
    tirar() {
      const topoC = c[0], topoK = k[0];
      const ultC = c.pop(), ultK = k.pop();
      if (c.length) {
        c[0] = ultC; k[0] = ultK;
        let i = 0;
        for (;;) {
          const a = 2 * i + 1, b = a + 1;
          let m = i;
          if (a < c.length && c[a] < c[m]) m = a;
          if (b < c.length && c[b] < c[m]) m = b;
          if (m === i) break;
          [c[m], c[i]] = [c[i], c[m]]; [k[m], k[i]] = [k[i], k[m]];
          i = m;
        }
      }
      return [topoC, topoK];
    },
  };
}

/**
 * A rede para os caminhos dos galhos: uma grade sobre a copa. Passar perto das letras
 * custa mais (os galhos correm pelo meio dos vãos), dentro delas não passa.
 */
function criarRede(copa, livre, W, hRef) {
  const c = Math.max(1, W / 150);
  const x0 = -copa.rx * 1.05, y0 = copa.tronco * 0.6;
  const nx = Math.ceil((copa.rx * 2.1) / c), ny = Math.ceil((copa.cy + copa.ry * 1.06 - y0) / c);
  const custo = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const px = x0 + (i + 0.5) * c, py = y0 + (j + 0.5) * c;
    const den = copa.dentro(px, py);
    if (!livre(px, py) || den > 0.97) { custo[j * nx + i] = Infinity; continue; }
    const dd = livre.distancia(px, py);
    custo[j * nx + i] = 1 + 4 * Math.exp(-(Number.isFinite(dd) ? dd : 1e3) / (hRef * 0.35)) + Math.max(0, den - 0.72) * 10;
  }
  const dono = new Int32Array(nx * ny).fill(-1); // o nó da árvore naquela célula
  const celula = (px, py) => {
    const i = Math.floor((px - x0) / c), j = Math.floor((py - y0) / c);
    return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i;
  };
  const marcar = (no, px, py) => {
    const k = celula(px, py);
    if (k < 0) return;
    const i0 = k % nx, j0 = (k - i0) / nx;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = i0 + di, j = j0 + dj;
      if (i >= 0 && j >= 0 && i < nx && j < ny && dono[j * nx + i] < 0) dono[j * nx + i] = no;
    }
  };
  /** Do ponto (px, py) até a árvore pelo caminho mais barato: [nó onde chega, [[x, y]…] da árvore até o ponto]. */
  const caminho = (px, py) => {
    const ini = celula(px, py);
    if (ini < 0) return null;
    const dist = new Float32Array(nx * ny).fill(Infinity);
    const veio = new Int32Array(nx * ny).fill(-1);
    const fila = filaMinima();
    dist[ini] = 0;
    fila.por(0, ini);
    const viz = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (fila.tamanho) {
      const [dk, k] = fila.tirar();
      if (dk > dist[k]) continue;
      if (dono[k] >= 0) {
        const pts = [];
        for (let q = k; q >= 0; q = veio[q]) { const i = q % nx; pts.push([x0 + (i + 0.5) * c, y0 + ((q - i) / nx + 0.5) * c]); }
        return [dono[k], pts];
      }
      const i0 = k % nx, j0 = (k - i0) / nx;
      for (const [di, dj, l] of viz) {
        const i = i0 + di, j = j0 + dj;
        if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
        const k2 = j * nx + i;
        const cc = custo[k2];
        if (cc === Infinity && dono[k2] < 0) continue;
        const nd = dk + (Number.isFinite(cc) ? cc : 1) * l * c;
        if (nd < dist[k2]) { dist[k2] = nd; veio[k2] = k; fila.por(nd, k2); }
      }
    }
    return null;
  };
  return { marcar, caminho, celula, c };
}

/** Alisa uma linha (Chaikin), sem mexer nas pontas, e refaz os pontos a cada "passo" mm. */
function alisarLinha(pts, passo, voltas = 3) {
  let q = pts;
  for (let v = 0; v < voltas && q.length > 2; v++) {
    const novo = [q[0]];
    for (let i = 0; i + 1 < q.length; i++) {
      const [ax, ay] = q[i], [bx, by] = q[i + 1];
      if (i > 0) novo.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]);
      if (i + 1 < q.length - 1) novo.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    novo.push(q[q.length - 1]);
    q = novo;
  }
  const saida = [q[0]];
  let sobra = 0;
  for (let i = 0; i + 1 < q.length; i++) {
    const [ax, ay] = q[i], [bx, by] = q[i + 1];
    const l = Math.hypot(bx - ax, by - ay);
    let t = passo - sobra;
    while (t <= l) { saida.push([ax + ((bx - ax) * t) / l, ay + ((by - ay) * t) / l]); t += passo; }
    sobra = l - (t - passo);
  }
  const fim = q[q.length - 1], ult = saida[saida.length - 1];
  if (Math.hypot(fim[0] - ult[0], fim[1] - ult[1]) > passo * 0.3) saida.push(fim);
  else saida[saida.length - 1] = fim;
  return saida;
}

/**
 * O esqueleto do estilo orgânico: o tronco, as palavras arrumadas na copa, o berço de
 * cada uma, os galhos do tronco até cada berço (pelos vãos, emendando nos que já
 * existem) e o preenchimento dos espaços vazios até a borda redonda.
 */
function esqueletoOrganico(p, fonte, W, rnd, rMin, rMax, rTronco, margem, palavras) {
  const acab = ACABAMENTOS[p.acabamento];
  const dens = AJUSTE_DENSIDADE[p.densidade];
  const copa = copaRedonda(W);
  const passo = W * 0.012;
  const titulo = String(p.titulo || '').trim();
  const itens = arrumarPalavras(palavras, titulo, fonte, p, copa, W, rMin, acab, passo, margem);
  const hRef = itens.length ? Math.min(...itens.map((w) => w.altura)) : W * 0.08;

  // o tronco
  const x = [], y = [], pai = [];
  const novo = (nx, ny, pa) => { x.push(nx); y.push(ny); pai.push(pa); return x.length - 1; };
  const lado0 = rnd() < 0.5 ? -1 : 1;
  const topo = copa.tronco * 0.8;
  const nTronco = Math.max(2, Math.ceil(topo / passo));
  let ult = novo(0, 0, -1);
  for (let k = 1; k <= nTronco; k++) ult = novo(W * 0.012 * lado0 * Math.sin(Math.PI * (k / nTronco) * 0.9), (k / nTronco) * topo, ult);
  const fimTronco = x.length;
  const raioFixo = [];
  const semFolha = new Set();

  // a máscara das letras (e dos passarinhos, depois)
  const mundo = (w, u, v) => {
    const co = Math.cos(w.ang), si = Math.sin(w.ang);
    return [w.ox + u * co - v * si, w.oy + u * si + v * co];
  };
  const soLetras = itens.map((w) => girarMover(w.m.letras, w.ang, w.ox, w.oy));
  let livre = soLetras.length ? mascaraLivre(soLetras, margem) : () => true;
  if (!livre.distancia) livre.distancia = () => Infinity;

  // os braços de cada berço (em coordenadas do mundo, cortados onde encostariam em outra palavra)
  const bracos = itens.map((w) => bracosDoBerco(w, acab, rMin, passo).map((lado) => {
    const out = [];
    for (const [u, v, rr, sem] of lado) {
      const [px, py] = mundo(w, u, v);
      if (copa.dentro(px, py) > 1.02) break;
      if (itens.some((o) => o !== w && dentroDaCaixa({ ...o.caixa, hx: o.caixa.hx + margem + rr, hy: o.caixa.hy + margem + rr }, px, py))) break;
      out.push([px, py, rr, sem]);
    }
    return out;
  }));

  // passarinhos pousados no alto da copa, um de cada lado, olhando para fora
  const formasExtras = [];
  const poleiros = [];
  if (p.passarinhos) {
    const sAve = Math.max(W * 0.08, 10);
    for (const lado of [-1, 1]) {
      for (const giro of [0.6, 0.5, 0.72, 0.42, 0.85]) {
        const a = Math.PI / 2 + lado * giro;
        const fx = Math.cos(a) * copa.rx * 0.86, fy = copa.cy + Math.sin(a) * copa.ry * 0.86;
        const ave = passarinho(fx, fy, sAve, -lado);
        const cb = caixa(ave);
        const pontos = [[cb.x0, cb.y0], [cb.x1, cb.y0], [cb.x0, cb.y1], [cb.x1, cb.y1], [(cb.x0 + cb.x1) / 2, (cb.y0 + cb.y1) / 2]];
        if (itens.some((o) => pontos.some(([qx, qy]) => dentroDaCaixa({ ...o.caixa, hx: o.caixa.hx + margem * 2, hy: o.caixa.hy + margem * 2 }, qx, qy)))) continue;
        formasExtras.push(ave);
        poleiros.push([fx, fy, sAve]);
        break;
      }
    }
  }
  if (formasExtras.length) {
    livre = mascaraLivre([...soLetras, ...formasExtras], margem);
  }

  // a rede dos caminhos (pelos vãos entre as palavras)
  const rede = criarRede(copa, livre, W, hRef);
  for (let i = Math.max(0, fimTronco - 3); i < fimTronco; i++) rede.marcar(i, x[i], y[i]);
  // dois braços grossos saem do alto do tronco, abrindo para os lados por baixo da
  // fileira de baixo (o tronco se divide, como nas árvores de MDF)
  const comuns = itens.filter((w) => !w.titulo);
  if (comuns.length) {
    const yBaixo = Math.min(...comuns.map((w) => w.oy));
    const deBaixo = comuns.filter((w) => w.oy < yBaixo + 1);
    const hB = deBaixo[0].altura;
    const xe = Math.min(...deBaixo.map((w) => w.caixa.cx - w.caixa.hx)), xd = Math.max(...deBaixo.map((w) => w.caixa.cx + w.caixa.hx));
    const x0 = x[fimTronco - 1], y0 = y[fimTronco - 1];
    for (const [tx, lado] of [[xe - hB * 0.5, -1], [xd + hB * 0.5, 1]]) {
      const ty = yBaixo + hB * 0.9;
      const c1 = [x0 + lado * W * 0.02, y0 + (ty - y0) * 0.35], c2 = [tx - lado * hB * 0.6, ty - (ty - y0) * 0.55];
      const comp = Math.hypot(tx - x0, ty - y0) * 1.3;
      const nP = Math.max(4, Math.ceil(comp / passo));
      let ant = fimTronco - 1;
      for (let k = 1; k <= nP; k++) {
        const t = k / nP, u = 1 - t;
        const px = u * u * u * x0 + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * tx;
        const py = u * u * u * y0 + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * ty;
        if (!livre(px, py) || copa.dentro(px, py) > 0.95) break;
        ant = novo(px, py, ant);
        raioFixo.push([ant, rTronco * (0.62 - 0.36 * t), 'min']);
        semFolha.add(ant);
        rede.marcar(ant, px, py);
      }
    }
  }
  const rCaminho = Math.max(rMin * acab.galho * 1.5, hRef * acab.berco * 0.85);
  // de baixo para cima, do meio para fora; o título por último
  const ordem = itens.map((w, i) => i).sort((a, b) => {
    const A = itens[a], B = itens[b];
    if (A.titulo !== B.titulo) return A.titulo ? 1 : -1;
    return A.oy - B.oy || Math.abs(A.ox) - Math.abs(B.ox);
  });
  for (const iw of ordem) {
    const w = itens[iw];
    const [ax, ay] = mundo(w, 0, 0); // o meio do berço
    const nxv = -Math.sin(w.ang), nyv = Math.cos(w.ang);
    let achou = null;
    for (let desce = w.rb + margem + rede.c * 1.5; desce < w.altura * 2 && !achou; desce += rede.c) {
      const sx = ax - nxv * desce, sy = ay - nyv * desce;
      if (!livre(sx, sy)) continue;
      achou = rede.caminho(sx, sy);
      if (achou) achou.push([sx, sy]);
    }
    let noA;
    if (achou) {
      const [noPai, pts] = achou;
      const linha = alisarLinha([[x[noPai], y[noPai]], ...pts.slice(1), [ax, ay]], passo, 6);
      let ant = noPai;
      for (let k = 1; k < linha.length; k++) {
        ant = novo(linha[k][0], linha[k][1], ant);
        raioFixo.push([ant, rCaminho, 'faixa']);
        semFolha.add(ant); // os galhos de dentro ficam limpos (as folhas vão por fora)
        rede.marcar(ant, linha[k][0], linha[k][1]);
      }
      noA = ant;
    } else {
      // sem caminho (raro): liga direto ao topo do tronco
      noA = novo(ax, ay, fimTronco - 1);
    }
    raioFixo.push([noA, w.rb]);
    w.no = noA;
    // os braços do berço saem do meio dele
    for (const lado of bracos[iw]) {
      let ant = noA;
      for (const [px, py, rr, sem] of lado) {
        ant = novo(px, py, ant);
        raioFixo.push([ant, rr]);
        if (sem) semFolha.add(ant);
        rede.marcar(ant, px, py);
      }
    }
  }

  // o galho de cada passarinho: chega por baixo dos pés e passa um pouco dos dois lados
  for (const [fx, fy, sAve] of poleiros) {
    const sx = fx, sy = fy - rCaminho - margem;
    const achou = livre(sx, sy) ? rede.caminho(sx, sy) : null;
    if (!achou) continue;
    const [noPai, pts] = achou;
    const linha = alisarLinha([[x[noPai], y[noPai]], ...pts.slice(1), [sx, sy]], passo);
    let ant = noPai;
    for (let k = 1; k < linha.length; k++) {
      ant = novo(linha[k][0], linha[k][1], ant);
      raioFixo.push([ant, rMin * acab.galho * 1.6, 'min']);
      rede.marcar(ant, linha[k][0], linha[k][1]);
    }
    const rPoleiro = Math.max(rMin * acab.galho * 1.3, sAve * 0.06);
    for (const l of [-1, 1]) {
      let q = ant;
      for (let u = passo; u <= sAve * 0.45; u += passo) {
        q = novo(sx + l * u, sy + rPoleiro * 0.2 * (u / sAve), q);
        raioFixo.push([q, rPoleiro]);
        semFolha.add(q);
      }
    }
  }

  // os raminhos (no lugar do crescimento ao acaso, que deixava a árvore com cara de
  // assombrada): cada um sai de perto da borda redonda e chega à árvore pelo caminho mais
  // barato, emendando nos que já existem; as folhas vão em pares, arrumadas como num ramo
  // de louro, maiores perto do galho e menores na ponta, com uma folha na ponta
  const L = W * acab.folha;
  const folhas = [];
  const gradeF = new Map();
  const celF = L;
  const pertoDeFolha = (cx, cy, dMin) => {
    const gx = Math.floor(cx / celF), gy = Math.floor(cy / celF);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const [qx, qy] of gradeF.get(`${gx + i},${gy + j}`) || []) if (Math.hypot(qx - cx, qy - cy) < dMin) return true;
    }
    return false;
  };
  const cabeFolha = (px, py, ang, tam) => {
    const ex = Math.cos(ang), ey = Math.sin(ang), nx = -ey, ny = ex;
    const meia = tam * acab.gorda * 0.5;
    for (const [u, v] of [[0.2, 0], [0.5, 1], [0.5, -1], [0.8, 0.5], [0.8, -0.5], [1.0, 0]]) {
      const qx = px + ex * tam * u + nx * meia * v, qy = py + ey * tam * u + ny * meia * v;
      if (!livre(qx, qy) || copa.dentro(qx, qy) > 1.07) return false;
    }
    return true;
  };
  const porFolha = (px, py, ang, tam) => {
    const cx = px + Math.cos(ang) * tam * 0.55, cy = py + Math.sin(ang) * tam * 0.55;
    if (pertoDeFolha(cx, cy, tam * 0.62)) return false;
    if (!cabeFolha(px, py, ang, tam)) return false;
    const k = `${Math.floor(cx / celF)},${Math.floor(cy / celF)}`;
    if (!gradeF.has(k)) gradeF.set(k, []);
    gradeF.get(k).push([cx, cy]);
    folhas.push(folha(px, py, ang, tam, tam * acab.gorda));
    return true;
  };
  const rRamo = rMin * acab.galho;
  const ramo = (tx, ty) => {
    if (!livre(tx, ty)) return;
    const achou = rede.caminho(tx, ty);
    if (!achou) return;
    const [noPai, pts] = achou;
    let linha = alisarLinha([[x[noPai], y[noPai]], ...pts.slice(1), [tx, ty]], passo, 4);
    if (linha.length < 3) return;
    const comp = (linha.length - 1) * passo;
    // a ponta: caracol (no acabamento de caracóis) ou reta
    if (acab.caracol >= 1.3) {
      const [ax, ay] = linha[linha.length - 2], [bx, by] = linha[linha.length - 1];
      let dir = Math.atan2(by - ay, bx - ax), px = bx, py = by;
      const giro = Math.sign(Math.sin(dir - Math.atan2(by - copa.cy, bx))) || 1;
      const r0 = L * 0.55;
      for (let virado = 0; virado < Math.PI * 1.6;) {
        const rc = r0 * (1 - 0.55 * (virado / (Math.PI * 1.6)));
        const dTh = passo / rc;
        dir += giro * dTh; virado += dTh;
        px += Math.cos(dir) * passo; py += Math.sin(dir) * passo;
        if (!livre(px, py)) break;
        linha.push([px, py]);
      }
    }
    let ant = noPai;
    const nos = [];
    for (let k = 1; k < linha.length; k++) {
      ant = novo(linha[k][0], linha[k][1], ant);
      const t = k / (linha.length - 1);
      raioFixo.push([ant, Math.max(rRamo, rRamo * (1.9 - 0.9 * t))]);
      semFolha.add(ant);
      rede.marcar(ant, linha[k][0], linha[k][1]);
      nos.push(linha[k]);
    }
    // as folhas: da ponta para trás, em pares
    const n = linha.length;
    const tangente = (k) => {
      const a = linha[Math.max(0, k - 1)], b = linha[Math.min(n - 1, k + 1)];
      return Math.atan2(b[1] - a[1], b[0] - a[0]);
    };
    const fimFolhas = acab.caracol >= 1.3 ? n - 1 - Math.round((Math.PI * L * 0.8) / passo) : n - 1;
    if (acab.caracol < 1.3) porFolha(linha[n - 1][0], linha[n - 1][1], tangente(n - 1), L * 0.8);
    const entre = Math.max(1, Math.round((L * acab.entre) / passo));
    const ate = Math.min(comp * acab.ate, L * 9) / passo;
    for (let k = fimFolhas - Math.round(entre * 0.6), c = 0; k > 0 && fimFolhas - k <= ate; k -= entre, c++) {
      const ang = tangente(k);
      const dTip = (fimFolhas - k) * passo;
      const tam = L * (0.7 + 0.35 * Math.min(1, dTip / (L * 5)));
      const abre = 0.8 + 0.15 * Math.sin(c * 1.7);
      porFolha(linha[k][0], linha[k][1], ang + abre, tam);
      porFolha(linha[k][0], linha[k][1], ang - abre, tam);
    }
  };
  // o miolo (as fileiras de palavras e os vãos entre elas) fica só com os galhos dos berços
  const miolo = soLetras.length ? mascaraLivre([...soLetras, ...formasExtras], margem + hRef * 0.55) : livre;
  // a volta de fora (de cima para baixo, alternando os lados) e uma volta de dentro
  const espaco = W * acab.luz * dens.luz * 1.5;
  for (const [fr, desloca] of [[0.93, 0], [0.8, 0.5], [0.66, 0.25]]) {
    const nVolta = Math.max(8, Math.round((2 * Math.PI * copa.rx * fr) / espaco));
    const angulos = [];
    for (let k = 0; k < nVolta; k++) {
      const a = Math.PI / 2 + ((k + desloca) / nVolta) * 2 * Math.PI;
      const desdeBaixo = Math.abs(Math.atan2(Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2)));
      if (desdeBaixo < 0.55) continue; // o vão em cima do tronco
      angulos.push(a);
    }
    angulos.sort((a, b) => Math.sin(b) - Math.sin(a));
    for (const a of angulos) {
      const tx = Math.cos(a) * copa.rx * fr, ty = copa.cy + Math.sin(a) * copa.ry * fr;
      if (fr < 0.9 && (!miolo(tx, ty) || pertoDeFolha(tx, ty, L * 1.2))) continue;
      ramo(tx, ty);
    }
  }
  const esq = { x, y, pai, fimTronco, passo, raioFixo };
  const { filhos } = alisar(esq, 0, x.length);
  const r = raios(esq, filhos, rRamo, rMax, rTronco);
  for (const [q, rr, tipo] of esq.raioFixo) {
    r[q] = tipo === 'min' ? Math.max(r[q], rr) : tipo === 'faixa' ? limitar(r[q], rr, Math.max(rr * 1.5, rTronco * limitar(1.05 - (y[q] - topo) / (copa.ry * 0.7), 0, 1))) : Math.max(rr, Math.min(r[q], rr * 1.25));
  }
  esq.semFolha = semFolha;
  formasExtras.push(...folhas);

  const postas = itens.map((w) => ({ ...w }));
  const d = { folha: acab.folha, gorda: acab.gorda, aoLongo: 0, ponta: 0, raminho: 0, folhaNoGalho: 0 };
  return { copa, esq, filhos, r, postas, livre, d, formasExtras };
}

/**
 * O desenho plano da árvore (mm): { forma, medidas, avisos, info, palavras }.
 * forma: a peça única (contornos do Clipper, em µm), com o pé do tronco em y = 0.
 * fonte: a fonte já lida (opentype.js), só precisa se houver palavras.
 */
export function desenharArvore(p, fonte = null) {
  p = normalizarArvore(p);
  const W = p.largura;
  let d = TABELA[p.densidade];
  const rnd = sorteio(p.semente * 7919 + 17);
  const avisos = [];
  const rMin = Math.max(p.tracoMinimo * 0.75, W * 0.0042); // o galho mais fino (diâmetro >= 1,5 × traço mínimo)
  const rMax = W * 0.05;
  const rTronco = W * (p.estilo === 'organica' ? 0.058 : 0.048); // o tronco: ~10 % da largura da árvore
  const margem = Math.max(1.8, p.tracoMinimo * 1.5); // vão entre as letras e as folhas e raminhos

  const palavras = listaDePalavras(p);
  const titulo = p.estilo === 'organica' ? p.titulo : '';
  if ((palavras.length || titulo) && !fonte) throw new ErroArvore('A fonte das palavras ainda não chegou.');
  let copa, esq, filhos, r, postas = [], livre = null, formasPalavras = [], formasExtras = [], naoCouberam = [];
  if (p.estilo === 'organica') {
    // as palavras primeiro, os galhos em volta delas (como as árvores de palavras de MDF)
    ({ copa, esq, filhos, r, postas, livre, d, formasExtras } = esqueletoOrganico(p, fonte, W, rnd, rMin, rMax, rTronco, margem, palavras));
    formasPalavras = postas.map((w) => girarMover(palavraNoGalho(w.m, p.tracoMinimo), w.ang, w.ox, w.oy));
  } else {
    // 1. a árvore cresce livre (as palavras ainda não entram)
    copa = fazerCopa(W, rnd);
    const luz = pontosDeLuz(copa, W * d.luz, rnd, null);
    esq = crescer(copa, luz, W, rnd, null);
    const ondas = fazerOndas(W, copa, rnd);
    ondular(esq, ondas);
    ({ filhos } = alisar(esq));
    r = raios(esq, filhos, rMin, rMax, rTronco);

    // 2. cada palavra senta num galho de verdade
    const rndPalavras = sorteio(p.semente * 104729 + 3); // as palavras não mudam a árvore à toa
    const lugares = palavras.length ? sentarPalavras(palavras, fonte, p, copa, W, rndPalavras, esq, r, rMin, rTronco, margem) : { postas: [], naoCouberam: [] };
    postas = lugares.postas;
    naoCouberam = lugares.naoCouberam;
    if (lugares.naoCouberam.length) {
      avisos.push(`${lugares.naoCouberam.length === 1 ? 'Não coube' : 'Não couberam'}: ${lugares.naoCouberam.map((t) => `"${t}"`).join(', ')}. Diminua o tamanho das palavras, use menos palavras, aumente a árvore ou troque a variação.`);
    }

    if (postas.length) {
      formasPalavras = postas.map((w) => girarMover(palavraNoGalho(w.m, p.tracoMinimo), w.ang, w.ox, w.oy));
      const soLetras = postas.map((w) => girarMover(w.m.letras, w.ang, w.ox, w.oy));
      livre = mascaraLivre(soLetras, margem);
      // poda: galho que passaria por cima das letras sai (com o que vem depois dele)
      const protegido = new Uint8Array(esq.x.length);
      for (const w of postas) for (let q = w.no; q >= 0; q = esq.pai[q]) protegido[q] = 1;
      const sai = new Uint8Array(esq.x.length);
      for (let i = esq.fimTronco; i < esq.x.length; i++) {
        sai[i] = sai[esq.pai[i]] || (!protegido[i] && !livre(esq.x[i], esq.y[i])) ? 1 : 0;
      }
      esq = podar(esq, sai);
      // o galho de cada palavra entra no esqueleto (com o raio dele) e solta galhinhos por
      // baixo das letras, alternando a abertura, como um galho de verdade
      for (const w of postas) {
        let ant = esq.novoIndice[w.no];
        const indices = [];
        for (const [qx, qy, rr] of w.nos) {
          esq.x.push(qx); esq.y.push(qy); esq.pai.push(ant);
          ant = esq.x.length - 1;
          indices.push(ant);
          esq.raioFixo.push([ant, rr]);
        }
        const passoRaminho = Math.max(esq.passo * 2, w.altura * (0.55 + rnd() * 0.2));
        let andado = passoRaminho * 0.6, vez = 0;
        for (let j = Math.max(1, w.iLetras[0]); j <= w.iLetras[1] && j < w.nos.length; j++) {
          andado += Math.hypot(w.nos[j][0] - w.nos[j - 1][0], w.nos[j][1] - w.nos[j - 1][1]);
          if (andado < passoRaminho) continue;
          andado = 0;
          vez++;
          const dx0 = w.nos[j][0] - w.nos[j - 1][0], dy0 = w.nos[j][1] - w.nos[j - 1][1];
          const l0 = Math.hypot(dx0, dy0) || 1;
          const dx = dx0 / l0, dy = dy0 / l0;
          const bx = w.lado > 0 ? dy : -dy, by = w.lado > 0 ? -dx : dx; // para baixo do galho
          const a = vez % 2 ? 0.55 + rnd() * 0.25 : 1.0 + rnd() * 0.3;
          let ux = dx * Math.cos(a) + bx * Math.sin(a), uy = dy * Math.cos(a) + by * Math.sin(a);
          const comp = w.altura * (0.45 + rnd() * 0.3);
          const nPassos = Math.max(2, Math.round(comp / esq.passo));
          const pts = [];
          let px = w.nos[j][0], py = w.nos[j][1], ok = true;
          for (let q = 0; q < nPassos; q++) {
            // vira um pouco para fora, como o galho de onde sai
            ux += dx * 0.08; uy += dy * 0.08;
            const lu = Math.hypot(ux, uy); ux /= lu; uy /= lu;
            px += ux * esq.passo; py += uy * esq.passo;
            if (!livre(px, py) || copa.dentro(px, py) > 1 || py < copa.tronco * 0.7) { ok = false; break; }
            pts.push([px, py]);
          }
          if (!ok || pts.length < 2) continue;
          let p2 = indices[j];
          pts.forEach(([qx, qy], q) => {
            esq.x.push(qx); esq.y.push(qy); esq.pai.push(p2);
            p2 = esq.x.length - 1;
            esq.raioFixo.push([p2, rMin * (1.15 - 0.15 * (q / pts.length))]);
          });
        }
      }
      // os vãos que a poda deixou voltam a crescer (fora das palavras)
      const antes = esq.x.length;
      const luz2 = pontosDeLuz(copa, W * d.luz, rnd, livre);
      esq = crescer(copa, luz2, W, rnd, livre, esq);
      ondular(esq, ondas, antes);
      filhos = alisar(esq, 3, antes).filhos;
      r = raios(esq, filhos, rMin, rMax, rTronco);
      for (const [q, rb] of esq.raioFixo) r[q] = Math.max(rb, Math.min(r[q], rb * 1.4));
    }
  }
  const { x, y, pai } = esq;
  const n = x.length;

  const pecas = [];
  // galhos
  for (let i = 1; i < n; i++) pecas.push(galho(x[pai[i]], y[pai[i]], r[pai[i]], x[i], y[i], r[i]));

  // pé do tronco: alarga até o chão, com a base reta (para ficar de pé)
  const r0 = r[0];
  const alturaPe = copa.tronco * 0.55;
  const largPe = r0 * 1.75;
  const pe = [];
  const N = 24;
  for (let k = 0; k <= N; k++) {
    const t = k / N; // 0 = chão, 1 = topo do pé
    const yy = t * alturaPe;
    pe.push([r0 + (largPe - r0) * Math.pow(1 - t, 2.4), yy]);
  }
  const xTronco = (yy) => { // o tronco balança: acompanha o x do nó na altura yy
    for (let i = 1; i < esq.fimTronco; i++) if (y[i] >= yy) return x[i - 1] + ((x[i] - x[i - 1]) * (yy - y[i - 1])) / ((y[i] - y[i - 1]) || 1);
    return 0;
  };
  const contornoPe = [
    ...pe.map(([u, v]) => [xTronco(v) + u, v]),
    ...pe.slice().reverse().map(([u, v]) => [xTronco(v) - u, v]),
  ];
  pecas.push(contorno(contornoPe));
  // raízes aparentes: saem dos lados do pé e descem arqueadas até o chão
  for (const lado of [-1, 1]) {
    const comp = r0 * (1.9 + rnd() * 0.6);
    const xa = xTronco(alturaPe * 0.5) + lado * r0 * 0.55, ya = alturaPe * 0.5;
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      pts.push([xa + lado * comp * Math.sin((t * Math.PI) / 2), ya * Math.pow(1 - t, 1.5), r0 * (0.5 - 0.36 * t)]);
    }
    for (let k = 1; k < pts.length; k++) pecas.push(galho(...pts[k - 1], ...pts[k]));
  }
  const ligacoes = [];

  // folhas
  const L = W * d.folha;
  const folhas = [];
  const celula = L * 0.6;
  const grade = new Map();
  const ocupado = (cx, cy) => {
    const gx = Math.floor(cx / celula), gy = Math.floor(cy / celula);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const q of grade.get(`${gx + i},${gy + j}`) || []) if (Math.hypot(q[0] - cx, q[1] - cy) < L * 0.6) return true;
    }
    return false;
  };
  const longeDasPalavras = (px, py, ang, tam) => {
    if (!livre) return true;
    const ex = Math.cos(ang), ey = Math.sin(ang), nx = -ey, ny = ex;
    const meia = tam * 0.24;
    for (const [u, v] of [[0.15, 0], [0.5, 1], [0.5, -1], [0.75, 0.6], [0.75, -0.6], [1.0, 0]]) {
      const qx = px + ex * tam * u + nx * meia * v, qy = py + ey * tam * u + ny * meia * v;
      if (!livre(qx, qy)) return false;
    }
    return true;
  };
  const porFolha = (px, py, ang, tam) => {
    const cx = px + Math.cos(ang) * tam * 0.55, cy = py + Math.sin(ang) * tam * 0.55;
    if (ocupado(cx, cy)) return false;
    if (copa.dentro(cx, cy) > 1.12) return false;
    if (cy < copa.tronco * 0.6) return false;
    if (!longeDasPalavras(px, py, ang, tam)) return false;
    const k = `${Math.floor(cx / celula)},${Math.floor(cy / celula)}`;
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k).push([cx, cy]);
    folhas.push(folha(px, py, ang, tam, tam * (d.gorda || 0.44)));
    return true;
  };
  let ladoFolha = 1;
  for (let i = esq.fimTronco; i < n; i++) {
    const a = pai[i];
    const ang = Math.atan2(y[i] - y[a], x[i] - x[a]);
    const tam = L * (0.8 + 0.4 * rnd());
    if (esq.semFolha && esq.semFolha.has(i)) continue; // berço das palavras e caracóis: limpos
    if (!filhos[i]) {
      // cacho na ponta: uma para a frente e as outras abertas dos dois lados
      porFolha(x[i], y[i], ang + (rnd() - 0.5) * 0.5, tam);
      for (let f = 1; f < d.ponta; f++) {
        const s2 = f % 2 ? 1 : -1;
        porFolha(x[i], y[i], ang + s2 * (0.55 + rnd() * 0.45), tam * 0.85);
      }
      continue;
    }
    if (r[i] > (d.folhaNoGalho || rMin * 3.2)) continue; // galho grosso: sem folha colada
    if (rnd() < d.raminho) {
      // raminho curto com folhas (o que deixa a copa cheia de detalhe, como no MDF)
      ladoFolha = -ladoFolha;
      const a2 = ang + ladoFolha * (0.6 + rnd() * 0.4);
      const comp = L * (0.6 + rnd() * 0.6);
      const fx = x[i] + Math.cos(a2) * comp, fy = y[i] + Math.sin(a2) * comp;
      if (copa.dentro(fx, fy) < 1.05 && (!livre || (livre(fx, fy) && livre((x[i] + fx) / 2, (y[i] + fy) / 2)))) {
        const ok = porFolha(fx, fy, a2 + (rnd() - 0.5) * 0.4, tam * 0.9);
        if (ok) {
          pecas.push(galho(x[i], y[i], rMin * 1.05, fx, fy, rMin));
          porFolha(x[i] + Math.cos(a2) * comp * 0.5, y[i] + Math.sin(a2) * comp * 0.5, a2 + ladoFolha * 0.9, tam * 0.75);
          porFolha(fx, fy, a2 - ladoFolha * 0.7, tam * 0.75);
        }
      }
    } else if (rnd() < d.aoLongo) {
      // folhas aos pares ao longo do galho, abertas para a frente
      const abre = 0.7 + rnd() * 0.35;
      porFolha(x[i], y[i], ang + abre, tam * 0.9);
      porFolha(x[i], y[i], ang - abre, tam * 0.9);
    }
  }

  let forma = unir(...pecas, ...folhas, ...ligacoes, ...formasExtras);
  forma = intersecao(forma, retangulo(-W, 0, W, W * 2)); // o chão é reto (a árvore fica de pé)
  // cantinhos arredondados entre galhos e vãos estreitos demais fechados (o bico não faz);
  // as letras entram depois, para não perderem o miolo
  const fecha = Math.max(0.5, p.tracoMinimo * 0.5);
  forma = inflar(inflar(forma, fecha), -fecha);
  if (formasPalavras.length) {
    // folga garantida em volta das letras (o vão precisa sair na impressão)
    const letras = unir(...postas.map((w) => girarMover(w.m.letras, w.ang, w.ox, w.oy)));
    forma = subtrair(forma, inflar(letras, Math.max(1, p.tracoMinimo)));
    forma = unir(forma, ...formasPalavras);
  }
  forma = ligarSoltas(forma, p.tracoMinimo);
  const pecasFinais = pecasSoltas(forma);
  if (pecasFinais > 1) avisos.push(`A árvore ficou em ${pecasFinais} pedaços: troque a variação.`);

  // a largura pedida é a da peça pronta (as folhas da borda mudam um pouco de árvore para árvore)
  const k = W / caixa(forma).largura;
  forma = escalar(forma, k);
  const c = caixa(forma);
  if (c.altura > ALTURA_MAXIMA_ARVORE) avisos.push(`A árvore ficou com ${fmt(c.altura)} mm de altura: diminua a largura para caber na mesa da A1 (até ${ALTURA_MAXIMA_ARVORE} mm).`);

  // letras finas demais para o bico (depois do tamanho final)
  const infoPalavras = postas.map((w) => {
    const letras = escalar(girarMover(w.m.letras, w.ang, w.ox, w.oy), k);
    const finas = partesFinas(letras, p.tracoMinimo);
    const traco = finas.length ? tracoDasLetras(letras, p.tracoMinimo) : null;
    return { texto: w.texto, altura: w.altura * k, angulo: (w.ang * 180) / Math.PI, fina: finas.length > 0, traco, engrossadas: w.m.engrossadas };
  });
  const finas = infoPalavras.filter((q) => q.fina);
  if (finas.length) avisos.push(avisoDeLetraFina(finas, p, W));

  return {
    forma,
    receita: p,
    avisos,
    medidas: { largura: c.largura, altura: c.altura, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, area: area(forma) },
    info: {
      nos: n, galhos: n - 1, folhas: folhas.length, pecas: pecasFinais, galhoMaisFino: 2 * rMin * k,
      palavras: postas.length, naoCouberam, alturaPalavras: postas.length ? Math.min(...infoPalavras.map((q) => q.altura)) : 0,
    },
    palavras: infoPalavras,
  };
}

/** O traço mais fino das letras (mm), aproximado: a maior espessura que ainda não some. */
function tracoDasLetras(letras, minimo) {
  let lo = 0.1, hi = minimo;
  for (let k = 0; k < 6; k++) {
    const m = (lo + hi) / 2;
    if (partesFinas(letras, m).length) hi = m; else lo = m;
  }
  return lo;
}

/** O aviso das letras finas, com o que fazer. */
function avisoDeLetraFina(finas, p, W) {
  const nomes = finas.map((q) => `"${q.texto}"`).join(', ');
  const pior = Math.min(...finas.map((q) => q.traco || p.tracoMinimo / 2));
  const fator = p.tracoMinimo / Math.max(0.1, pior);
  const tamanho = Math.ceil((p.tamanhoPalavras * fator) / 5) * 5;
  const largura = Math.ceil((W * fator) / 5) * 5;
  let conselho;
  if (tamanho <= LIMITES_ARVORE.tamanhoPalavras[1]) conselho = `aumente o tamanho das palavras para ${tamanho} %`;
  else if (largura <= LIMITES_ARVORE.largura[1]) conselho = `aumente a árvore para ${largura} mm`;
  else conselho = 'use uma fonte mais grossa (Lilita One, Titan One, Luckiest Guy) ou menos palavras';
  return `${finas.length === 1 ? 'Tem' : 'Têm'} traço com menos de ${fmt(p.tracoMinimo)} mm (o mais fino, ${fmt(pior)} mm): ${nomes}. Pode sair falhado com o bico de 0,4 mm: ${conselho}${p.engrossar ? '' : ', ou marque "Engrossar traços finos"'}.`;
}

/**
 * Liga à peça principal os pedaços que ficaram soltos (por um galhinho com o traço
 * mínimo até o ponto mais perto); pedacinhos menores que um grão saem.
 */
export function ligarSoltas(forma, traco, maxVoltas = 40) {
  const minimo = (traco * 3) ** 2; // mm²
  for (let volta = 0; volta < maxVoltas; volta++) {
    const pecas = separar(forma).map((f) => ({ f, a: area(f) })).sort((a, b) => b.a - a.a);
    if (pecas.length <= 1) return forma;
    const principal = pecas[0].f;
    const pequenas = pecas.slice(1).filter((q) => q.a < minimo);
    if (pequenas.length) {
      forma = unir(principal, ...pecas.slice(1).filter((q) => q.a >= minimo).map((q) => q.f));
      continue;
    }
    // a solta maior vai primeiro (as outras costumam pegar carona no galhinho dela)
    const solta = pecas[1].f;
    const [a, b] = pontosMaisPerto(solta, principal);
    const raio = traco * 0.6;
    forma = unir(forma, galho(a[0], a[1], raio, b[0], b[1], raio));
  }
  return forma;
}

/** O par de pontos mais perto entre os contornos de fora de duas formas (mm). */
function pontosMaisPerto(a, b) {
  const pts = (f) => {
    const r = [];
    for (const c of f) for (const q of c) r.push([q.x / ESCALA, q.y / ESCALA]);
    return r;
  };
  const pa = pts(a), pb = pts(b);
  const ca = caixa(a);
  const margem = Math.max(ca.largura, ca.altura) + 40;
  const perto = pb.filter(([x, y]) => x > ca.x0 - margem && x < ca.x1 + margem && y > ca.y0 - margem && y < ca.y1 + margem);
  const lista = perto.length ? perto : pb;
  let melhor = Infinity, par = [pa[0], lista[0]];
  for (const p of pa) for (const q of lista) {
    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
    if (d < melhor) { melhor = d; par = [p, q]; }
  }
  // um pouco para dentro de cada lado, para o galhinho grudar de verdade
  const [p, q] = par;
  const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
  const e = 0.3;
  return [[p[0] - (dx / l) * e, p[1] - (dy / l) * e], [q[0] + (dx / l) * e, q[1] + (dy / l) * e]];
}

/** Aumenta (k > 1) ou diminui a forma em volta do (0, 0). */
function escalar(forma, k) {
  return forma.map((c) => c.map((q) => ({ x: Math.round(q.x * k), y: Math.round(q.y * k) })));
}

/** Caminho SVG (atributo d) da forma, em mm, com y para baixo (como a tela). */
export function caminhoSvg(forma, casas = 2) {
  const partes = [];
  for (const c of forma) {
    if (!c.length) continue;
    partes.push(`M${c.map((q) => `${(q.x / ESCALA).toFixed(casas)} ${(-q.y / ESCALA).toFixed(casas)}`).join('L')}Z`);
  }
  return partes.join('');
}
