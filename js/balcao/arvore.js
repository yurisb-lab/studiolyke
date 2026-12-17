// Árvore de palavras (Balcão, bloco 4.5): arte vazada numa peça única, como as árvores
// da vida de MDF, para imprimir deitada na A1.
//
// Receita (só números e textos; a mesma receita com a mesma semente sai igual):
//   { largura, densidade: 'leve'|'media'|'cheia', semente, tracoMinimo }
//
// Como a árvore cresce (tudo em mm, y para cima, o pé do tronco em (0, 0)):
//   1. a copa é uma mancha oval com a borda ondulada; dentro dela caem "pontos de luz"
//      espalhados por igual;
//   2. o tronco sobe do chão e os galhos crescem passo a passo na direção dos pontos de
//      luz mais perto (colonização de espaço): cada ponto alcançado sai da lista, e os
//      galhos se dividem sozinhos onde a luz puxa para lados diferentes;
//   3. a grossura de cada galho vem de quantas pontas ele segura (o tronco é o mais
//      grosso e as pontas têm o traço mínimo);
//   4. folhas nas pontas e ao longo dos galhos finos, sem se amontoar;
//   5. tudo vira uma forma só (galhos, folhas e o pé do tronco), com os cantinhos entre
//      galhos arredondados; pedaço que ficar solto é ligado por um galhinho ou sai.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D (a ideia da colonização de espaço é a de
// Runions, Lane e Prusinkiewicz, 2007).

import { unir, inflar, intersecao, retangulo, caixa, area, separar, pecasSoltas, ESCALA } from '../base/formas2d.js';
import { ARVORE_PADRAO, LIMITES_ARVORE, DENSIDADES, ALTURA_MAXIMA_ARVORE } from './padroes.js';

/** Erro com texto para o Yuri. */
export class ErroArvore extends Error {}

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
const um = (mm) => Math.round(mm * ESCALA);

/**
 * Quanto de cada coisa em cada densidade (frações da largura da árvore).
 * luz: distância entre os pontos de luz; folha: comprimento da folha; lado: chance de
 * folha ao longo dos galhos finos; ponta: chance de folhas extras nas pontas;
 * raminho: chance de um raminho curto com folhas saindo de um galho fino.
 */
const TABELA = {
  leve: { luz: 0.07, folha: 0.055, lado: 0.2, ponta: 0.35, raminho: 0.08 },
  media: { luz: 0.052, folha: 0.05, lado: 0.32, ponta: 0.6, raminho: 0.16 },
  cheia: { luz: 0.042, folha: 0.046, lado: 0.45, ponta: 0.8, raminho: 0.26 },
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
  return r;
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

/** A borda da copa: oval com ondas suaves (cada semente ondula diferente). */
function fazerCopa(W, rnd) {
  const rx = W / 2;
  const ry = rx * 0.8;
  const tronco = W * 0.26; // altura do tronco à vista (do chão até onde a copa começa)
  const cy = tronco + ry * 0.86;
  const ondas = [[3, 0.07, rnd() * 6.283], [5, 0.04, rnd() * 6.283], [7, 0.025, rnd() * 6.283]];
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
function crescer(copa, luz, W, rnd, livre) {
  const passo = W * 0.014;
  const alcance = W * 0.24; // até onde um ponto de luz puxa
  const colheita = W * 0.032; // perto assim, o ponto foi alcançado
  const x = [], y = [], pai = [];
  const novo = (nx, ny, p) => { x.push(nx); y.push(ny); pai.push(p); return x.length - 1; };

  // o tronco: sobe do chão balançando um pouco
  const lado = rnd() < 0.5 ? -1 : 1;
  const balanco = W * 0.012 * lado;
  let ultimo = novo(0, 0, -1);
  const topo = copa.tronco + copa.ry * 0.05;
  const nTronco = Math.max(2, Math.ceil(topo / passo));
  for (let k = 1; k <= nTronco; k++) {
    const t = k / nTronco;
    ultimo = novo(balanco * Math.sin(Math.PI * t * 0.9), t * topo, ultimo);
  }
  const fimTronco = x.length;

  // o nó mais perto de cada ponto de luz (atualizado só com os nós novos)
  const maisPerto = luz.map(() => ({ no: -1, d: Infinity }));
  const atualizar = (de) => {
    luz.forEach((a, i) => {
      if (!a.vivo) return;
      const m = maisPerto[i];
      for (let n = de; n < x.length; n++) {
        const d = Math.hypot(a.x - x[n], a.y - y[n]);
        if (d < m.d) { m.d = d; m.no = n; }
      }
    });
  };
  atualizar(0);
  const filhosPerto = new Map(); // nó -> [[x, y]] dos filhos (para não crescer duas vezes no mesmo lugar)
  for (let volta = 0; volta < 700 && x.length < 6000; volta++) {
    const puxa = new Map();
    luz.forEach((a, i) => {
      if (!a.vivo) return;
      const m = maisPerto[i];
      if (m.no < 0 || m.d > alcance) return;
      const v = puxa.get(m.no) || [0, 0];
      v[0] += (a.x - x[m.no]) / m.d;
      v[1] += (a.y - y[m.no]) / m.d;
      puxa.set(m.no, v);
    });
    if (!puxa.size) break;
    const antes = x.length;
    for (const [n, v] of puxa) {
      let dx = v[0], dy = v[1];
      const l = Math.hypot(dx, dy);
      if (l < 1e-6) continue;
      dx = dx / l + (rnd() - 0.5) * 0.3;
      dy = dy / l + (rnd() - 0.5) * 0.3 + 0.06; // um pouco para cima (os galhos buscam o céu)
      const l2 = Math.hypot(dx, dy);
      const nx = x[n] + (dx / l2) * passo, ny = y[n] + (dy / l2) * passo;
      if (ny < copa.tronco * 0.55) continue;
      if (livre && !livre(nx, ny)) continue;
      const irmaos = filhosPerto.get(n) || [];
      if (irmaos.some(([fx, fy]) => Math.hypot(fx - nx, fy - ny) < passo * 0.45)) continue;
      irmaos.push([nx, ny]);
      filhosPerto.set(n, irmaos);
      novo(nx, ny, n);
    }
    if (x.length === antes) break;
    // pontos alcançados saem
    luz.forEach((a) => {
      if (!a.vivo) return;
      for (let n = antes; n < x.length; n++) if (Math.hypot(a.x - x[n], a.y - y[n]) < colheita) { a.vivo = false; break; }
    });
    atualizar(antes);
  }
  return { x, y, pai, fimTronco, passo };
}

/** Alisa os galhos (os nós de passagem vão para a média dos vizinhos). */
function alisar(esq, voltas = 3) {
  const { x, y, pai } = esq;
  const n = x.length;
  const filhos = new Array(n).fill(0);
  const filho = new Int32Array(n).fill(-1);
  for (let i = 1; i < n; i++) { filhos[pai[i]]++; filho[pai[i]] = i; }
  for (let v = 0; v < voltas; v++) {
    const nx = Float64Array.from(x), ny = Float64Array.from(y);
    for (let i = esq.fimTronco; i < n; i++) {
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
 * pontas que segura (regra de Leonardo: a seção do galho = a soma das seções dos filhos,
 * com expoente 2,2).
 */
function raios(esq, filhos, rMin, rMax) {
  const n = esq.x.length;
  const soma = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    if (!filhos[i]) soma[i] += 1;
    if (esq.pai[i] >= 0) soma[esq.pai[i]] += soma[i];
  }
  const r = new Float64Array(n);
  for (let i = 0; i < n; i++) r[i] = Math.min(rMax, rMin * Math.pow(soma[i], 1 / 2.2));
  return r;
}

// ---------------------------------------------------------------------------
// a árvore inteira

/**
 * O desenho plano da árvore (mm): { forma, medidas, avisos, info }.
 * forma: a peça única (contornos do Clipper, em µm), com o pé do tronco em y = 0.
 */
export function desenharArvore(p) {
  p = normalizarArvore(p);
  const W = p.largura;
  const d = TABELA[p.densidade];
  const rnd = sorteio(p.semente * 7919 + 17);
  const avisos = [];
  const rMin = Math.max(p.tracoMinimo * 0.75, W * 0.0042); // o galho mais fino (diâmetro >= 1,5 × traço mínimo)
  const rMax = W * 0.06;

  const copa = fazerCopa(W, rnd);
  const luz = pontosDeLuz(copa, W * d.luz, rnd, null);
  const esq = crescer(copa, luz, W, rnd, null);
  const { filhos } = alisar(esq);
  const r = raios(esq, filhos, rMin, rMax);
  const { x, y, pai } = esq;
  const n = x.length;

  const pecas = [];
  // galhos
  for (let i = 1; i < n; i++) pecas.push(galho(x[pai[i]], y[pai[i]], r[pai[i]], x[i], y[i], r[i]));

  // pé do tronco: alarga até o chão, com a base reta (para ficar de pé)
  const r0 = r[0];
  const alturaPe = copa.tronco * 0.45;
  const largPe = r0 * 2.6;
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

  // folhas
  const L = W * d.folha;
  const folhas = [];
  const celula = L * 0.5;
  const grade = new Map();
  const ocupado = (cx, cy) => {
    const gx = Math.floor(cx / celula), gy = Math.floor(cy / celula);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const q of grade.get(`${gx + i},${gy + j}`) || []) if (Math.hypot(q[0] - cx, q[1] - cy) < L * 0.48) return true;
    }
    return false;
  };
  const porFolha = (px, py, ang, tam) => {
    const cx = px + Math.cos(ang) * tam * 0.55, cy = py + Math.sin(ang) * tam * 0.55;
    if (ocupado(cx, cy)) return false;
    if (copa.dentro(cx, cy) > 1.12) return false;
    if (cy < copa.tronco * 0.6) return false;
    const k = `${Math.floor(cx / celula)},${Math.floor(cy / celula)}`;
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k).push([cx, cy]);
    folhas.push(folha(px, py, ang, tam, tam * 0.44));
    return true;
  };
  let ladoFolha = 1;
  for (let i = esq.fimTronco; i < n; i++) {
    const a = pai[i];
    const ang = Math.atan2(y[i] - y[a], x[i] - x[a]);
    const tam = L * (0.8 + 0.4 * rnd());
    if (!filhos[i]) {
      porFolha(x[i], y[i], ang + (rnd() - 0.5) * 0.6, tam);
      if (rnd() < d.ponta) porFolha(x[i], y[i], ang + (0.6 + rnd() * 0.4), tam * 0.85);
      if (rnd() < d.ponta * 0.7) porFolha(x[i], y[i], ang - (0.6 + rnd() * 0.4), tam * 0.85);
    } else if (r[i] <= rMin * 2.6 && rnd() < d.raminho) {
      // raminho curto com folhas (o que deixa a copa cheia de detalhe, como no MDF)
      ladoFolha = -ladoFolha;
      const a2 = ang + ladoFolha * (0.6 + rnd() * 0.4);
      const comp = L * (0.6 + rnd() * 0.6);
      const fx = x[i] + Math.cos(a2) * comp, fy = y[i] + Math.sin(a2) * comp;
      if (copa.dentro(fx, fy) < 1.05) {
        const ok = porFolha(fx, fy, a2 + (rnd() - 0.5) * 0.4, tam * 0.9);
        if (ok) {
          pecas.push(galho(x[i], y[i], rMin * 1.05, fx, fy, rMin));
          porFolha(x[i] + Math.cos(a2) * comp * 0.5, y[i] + Math.sin(a2) * comp * 0.5, a2 + ladoFolha * 0.9, tam * 0.75);
        }
      }
    } else if (r[i] <= rMin * 2.6 && rnd() < d.lado) {
      ladoFolha = -ladoFolha;
      porFolha(x[i], y[i], ang + ladoFolha * (0.75 + rnd() * 0.45), tam * 0.9);
    }
  }

  let forma = unir(...pecas, ...folhas);
  forma = intersecao(forma, retangulo(-W, 0, W, W * 2)); // o chão é reto (a árvore fica de pé)
  // cantinhos arredondados entre galhos e vãos estreitos demais fechados (o bico não faz)
  const fecha = Math.max(0.5, p.tracoMinimo * 0.5);
  forma = inflar(inflar(forma, fecha), -fecha);
  forma = ligarSoltas(forma, p.tracoMinimo);
  const pecasFinais = pecasSoltas(forma);
  if (pecasFinais > 1) avisos.push(`A árvore ficou em ${pecasFinais} pedaços: troque a variação.`);

  // a largura pedida é a da peça pronta (as folhas da borda mudam um pouco de árvore para árvore)
  const k = W / caixa(forma).largura;
  forma = escalar(forma, k);
  const c = caixa(forma);
  if (c.altura > ALTURA_MAXIMA_ARVORE) avisos.push(`A árvore ficou com ${fmt(c.altura)} mm de altura: diminua a largura para caber na mesa da A1 (até ${ALTURA_MAXIMA_ARVORE} mm).`);
  return {
    forma,
    receita: p,
    avisos,
    medidas: { largura: c.largura, altura: c.altura, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, area: area(forma) },
    info: { nos: n, galhos: n - 1, folhas: folhas.length, pecas: pecasFinais, galhoMaisFino: 2 * rMin * k },
  };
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
