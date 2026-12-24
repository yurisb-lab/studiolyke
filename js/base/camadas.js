// Camadas: um sólido feito de contornos em alturas diferentes, com a malha ligada de um para o
// outro. É daqui que saem a parede inclinada, a borda arredondada ou chanfrada, a caixa aberta
// com parede certa e as divisórias (aba Criar, C4b, C6a a C6c), sem conta de sólidos.
//
//   empilhar(montagem, niveis, { aro })   niveis: [{ forma, z }…], na ordem de quem percorre a
//        casca: do meio do fundo para fora, para cima, para dentro, e descendo até o fundo de
//        dentro. Dois níveis com a mesma forma viram parede em pé; formas diferentes têm de caber
//        uma dentro da outra (com folga): entre elas nasce uma faixa. aro: o último nível liga no
//        primeiro (peça sem fundo).
//   solidoDoContorno(montagem, forma, opcoes)   o sólido inteiro a partir de um contorno
//
// As formas são as de js/base/formas2d.js (Clipper2). A faixa entre dois contornos é triangulada
// com os pontos dos dois e só depois ganha altura: por isso fecha sempre, mesmo quando um pedaço
// fino some no caminho.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm; z para cima.

import { biblioteca } from './bibliotecas.js';
import { tampa, indiceDeArestas } from './extrudar.js';
import { aliviar, inflar as inflarFino, subtrair, area, caixa, pecasSoltas, retangulo, unir, ESCALA } from './formas2d.js';

const inflar = (forma, mm, { reto = false } = {}) => inflarFino(forma, mm, { reto, erro: 0.03 });
const PASSO = 0.005; // mm: dois contornos mais perto que isso são o mesmo

const areaDe = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j].x * p[i].y - p[i].x * p[j].y; return a / 2; };
function dentro(p, q) {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i].y > q.y) !== (p[j].y > q.y) && q.x < ((p[j].x - p[i].x) * (q.y - p[i].y)) / (p[j].y - p[i].y) + p[i].x) r = !r;
  }
  return r;
}

/** Põe na montagem o sólido dos níveis. Devolve quantos triângulos entraram. */
export function empilhar(montagem, niveis, { aro = false } = {}) {
  const { pos, tri } = montagem, antes = tri.tamanho / 3;
  const feitos = [];
  for (const n of niveis) {
    const u = feitos[feitos.length - 1];
    if (u && u.forma === n.forma && Math.abs(u.z - n.z) < 1e-9) continue;
    feitos.push({ forma: n.forma, z: n.z, area: n.forma.reduce((s, c) => s + areaDe(c), 0), lacos: n.forma.map((c) => {
      const inicio = pos.tamanho / 3;
      for (const q of c) pos.push3(q.x / ESCALA, q.y / ESCALA, n.z);
      return { c, inicio };
    }) });
  }
  const nada = { forma: [], lacos: [], area: 0 };
  const lista = aro ? [...feitos, feitos[0]] : [nada, ...feitos, nada];
  for (let i = 0; i + 1 < lista.length; i++) {
    const a = lista[i], b = lista[i + 1];
    const par = a.lacos.length === b.lacos.length && a.lacos.length ? pares(a, b) : null;
    if (a.forma === b.forma || par) {
      if (a.lacos.length) parede(tri, a, b, par);
    } else if (a.area >= b.area) faixa(montagem, a, b, false);
    else faixa(montagem, b, a, true);
  }
  return tri.tamanho / 3 - antes;
}

function parede(tri, a, b, par) {
  a.lacos.forEach(({ c, inicio }, k) => {
    const n = c.length, { inicio: outro } = par ? par[k].laco : b.lacos[k], r = par ? par[k].r : 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, u = outro + ((i + r) % n), v = outro + ((j + r) % n);
      tri.push3(inicio + i, inicio + j, v);
      tri.push3(inicio + i, v, u);
    }
  });
}

/**
 * Dois contornos paralelos, canto por canto (parede inclinada de caixa): então a parede são faces
 * planas de um para o outro. Devolve o par de cada contorno, ou null se algum canto nasceu ou sumiu.
 */
function pares(a, b) {
  if (a.forma === b.forma) return null;
  const livres = [...b.lacos], r = [];
  for (const { c } of a.lacos) {
    const n = c.length;
    let feito = null;
    for (const l of livres) {
      if (l.c.length !== n) continue;
      let i0 = 0, menor = Infinity;
      l.c.forEach((q, i) => { const d = (q.x - c[0].x) ** 2 + (q.y - c[0].y) ** 2; if (d < menor) { menor = d; i0 = i; } });
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        const p = c[i], q = c[(i + 1) % n], u = l.c[(i + i0) % n], v = l.c[(i + 1 + i0) % n];
        const ax = q.x - p.x, ay = q.y - p.y, bx = v.x - u.x, by = v.y - u.y, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
        if (Math.min(la, lb) > 60) ok = ax * bx + ay * by > 0.998 * la * lb;
        // os dois cantos têm de estar de frente um para o outro
        if (ok && la > 60) ok = Math.abs((u.x - p.x) * ax + (u.y - p.y) * ay) / la < 4.5 * Math.abs((u.x - p.x) * ay - (u.y - p.y) * ax) / la + 60;
      }
      if (ok) { feito = l; r.push({ laco: l, r: i0 }); break; }
    }
    if (!feito) return null;
    livres.splice(livres.indexOf(feito), 1);
  }
  return r;
}

/** A região entre o contorno maior e o menor, vista de cima (ou de baixo, se virada). */
function faixa({ pos, tri }, maior, menor, virada) {
  const cai = menor.lacos.length > 0 && Math.abs(maior.z - menor.z) > 1e-9, passo = cai ? distanciaEntre(maior, menor) : 0;
  const todos = [
    ...maior.lacos.map((l) => ({ de: 0, c: l.c, ids: l.c.map((_, i) => l.inicio + i) })),
    ...menor.lacos.map((l) => ({ de: 1, c: [...l.c].reverse(), ids: l.c.map((_, i) => l.inicio + i).reverse() })),
  ].map((l) => ({ ...l, a: areaDe(l.c) }));
  const fora = todos.filter((l) => l.a > 0).sort((x, y) => x.a - y.a).map((l) => ({ ...l, furos: [] }));
  for (const h of todos) {
    if (h.a >= 0) continue;
    const dono = fora.find((f) => f.a > -h.a && dentro(f.c, h.c[0]));
    if (dono) dono.furos.push(h);
  }
  const earcut = biblioteca('earcut');
  for (const f of fora) {
    const plano = [], ids = [], furosIdx = [], de = [], volta = [];
    for (const l of [f, ...f.furos]) {
      if (ids.length) furosIdx.push(ids.length);
      const i0 = ids.length;
      l.c.forEach((q, i) => { plano.push(q.x / ESCALA, q.y / ESCALA); ids.push(l.ids[i]); de.push(l.de); volta.push(i0 + ((i + 1) % l.c.length)); });
    }
    let t = tampa(plano, furosIdx, earcut, indiceDeArestas(plano));
    if (cai) {
      t = melhorar(plano, t, volta);
      t = levantar(plano, t, { de, volta, ids, pos, passo, z: [maior.z, menor.z], lacos: [maior.lacos, menor.lacos] });
    }
    for (let i = 0; i < t.length; i += 3) tri.push3(ids[t[i]], ids[t[i + (virada ? 2 : 1)]], ids[t[i + (virada ? 1 : 2)]]);
  }
}

/** De um ponto (µm) até a linha dos contornos. */
function ateOContorno(lacos, x, y) {
  let m = Infinity;
  for (const { c } of lacos) for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const ex = c[i].x - c[j].x, ey = c[i].y - c[j].y, t = Math.max(0, Math.min(1, ((x - c[j].x) * ex + (y - c[j].y) * ey) / (ex * ex + ey * ey || 1)));
    m = Math.min(m, Math.hypot(x - c[j].x - ex * t, y - c[j].y - ey * t));
  }
  return m;
}
function distanciaEntre(maior, menor) {
  const pts = menor.lacos.flatMap((l) => l.c), pula = Math.max(1, Math.floor(pts.length / 24));
  let m = Infinity;
  for (let i = 0; i < pts.length; i += pula) m = Math.min(m, ateOContorno(maior.lacos, pts[i].x, pts[i].y));
  return m;
}

/** Troca a diagonal de dois triângulos vizinhos até cada ponto ligar no mais perto (Delaunay). */
function melhorar(plano, t, volta) {
  const X = (i) => plano[i * 2], Y = (i) => plano[i * 2 + 1], n = plano.length / 2, chave = (a, b) => a * n + b;
  const dono = new Map(), T = Array.from(t);
  const ligar = (k) => { for (let e = 0; e < 3; e++) dono.set(chave(T[k * 3 + e], T[k * 3 + ((e + 1) % 3)]), k); };
  for (let k = 0; k < T.length / 3; k++) ligar(k);
  const lado = (a, b, c) => (X(b) - X(a)) * (Y(c) - Y(a)) - (Y(b) - Y(a)) * (X(c) - X(a));
  const noCirculo = (a, b, c, d) => {
    const ax = X(a) - X(d), ay = Y(a) - Y(d), bx = X(b) - X(d), by = Y(b) - Y(d), cx = X(c) - X(d), cy = Y(c) - Y(d);
    return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
  };
  const fila = [];
  for (let k = 0; k < T.length / 3; k++) for (let e = 0; e < 3; e++) { const a = T[k * 3 + e], b = T[k * 3 + ((e + 1) % 3)]; if (a < b) fila.push([a, b]); }
  for (let trocas = 0; fila.length && trocas < 40 * n;) {
    const [a, b] = fila.pop();
    if (volta[a] === b || volta[b] === a) continue;
    const k1 = dono.get(chave(a, b)), k2 = dono.get(chave(b, a));
    if (k1 === undefined || k2 === undefined) continue;
    const c = T[k1 * 3] + T[k1 * 3 + 1] + T[k1 * 3 + 2] - a - b, d = T[k2 * 3] + T[k2 * 3 + 1] + T[k2 * 3 + 2] - a - b;
    if (c === d || dono.has(chave(c, d)) || dono.has(chave(d, c))) continue;
    if (!(noCirculo(a, b, c, d) > 1e-10) || lado(a, d, c) < 1e-7 || lado(d, b, c) < 1e-7) continue;
    dono.delete(chave(a, b));
    dono.delete(chave(b, a));
    T.splice(k1 * 3, 3, a, d, c);
    T.splice(k2 * 3, 3, d, b, c);
    ligar(k1);
    ligar(k2);
    trocas++;
    fila.push([a, d], [d, b], [b, c], [c, a]);
  }
  return T;
}

/**
 * Um triângulo com os três pontos no mesmo contorno ficaria deitado, colado na tampa. As linhas
 * que ligam um contorno a ele mesmo ganham um ponto no meio, na altura que a rampa tem ali.
 */
function levantar(plano, T, { de, volta, ids, pos, passo, z, lacos }) {
  const meios = new Map(), n = plano.length / 2, r = [];
  const meio = (a, b) => {
    if (de[a] === undefined || de[a] !== de[b] || volta[a] === b || volta[b] === a) return -1;
    const k = a < b ? a * n + b : b * n + a;
    if (meios.has(k)) return meios.get(k);
    const x = (plano[a * 2] + plano[b * 2]) / 2, y = (plano[a * 2 + 1] + plano[b * 2 + 1]) / 2, q = de[a];
    const f = Math.min(0.95, Math.max(0.02, ateOContorno(lacos[q], x * ESCALA, y * ESCALA) / (passo || 1)));
    const i = ids.length;
    ids.push(pos.tamanho / 3);
    pos.push3(x, y, z[q] + (z[1 - q] - z[q]) * f);
    meios.set(k, i);
    return i;
  };
  for (let i = 0; i < T.length; i += 3) {
    const [a, b, c] = [T[i], T[i + 1], T[i + 2]], ab = meio(a, b), bc = meio(b, c), ca = meio(c, a);
    const q = [a, ...(ab < 0 ? [] : [ab]), b, ...(bc < 0 ? [] : [bc]), c, ...(ca < 0 ? [] : [ca])];
    if (q.length === 3) r.push(a, b, c);
    else if (q.length === 6) r.push(a, ab, ca, ab, b, bc, bc, c, ca, ab, bc, ca);
    else {
      // leque a partir de um ponto do meio (nunca de um canto que ficaria alinhado com o vizinho)
      const s = q.findIndex((v) => v === ab || v === bc || v === ca), l = [...q.slice(s), ...q.slice(0, s)];
      if (l.length === 4) r.push(l[0], l[1], l[2], l[0], l[2], l[3]);
      else {
        // dois meios: o canto entre eles fecha num triângulo, e sobra um quadrilátero
        const j = l.findIndex((v, k) => k > 0 && (v === ab || v === bc || v === ca));
        if (j === 2) r.push(l[0], l[1], l[2], l[0], l[2], l[3], l[0], l[3], l[4]);
        else r.push(l[3], l[4], l[0], l[0], l[1], l[2], l[0], l[2], l[3]);
      }
    }
  }
  return r;
}

/** Cada aresta tem o par dela no sentido contrário? (a malha saiu fechada) */
export function malhaFechada(T, n = T.length) {
  let maior = 0;
  for (let i = 0; i < n; i++) if (T[i] > maior) maior = T[i];
  const base = maior + 1, vistas = new Set();
  for (let t = 0; t < n; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = T[t + e], b = T[t + ((e + 1) % 3)], k = a * base + b;
      if (a === b || vistas.has(k)) return false;
      vistas.add(k);
    }
  }
  for (const k of vistas) if (!vistas.has((k % base) * base + Math.floor(k / base))) return false;
  return true;
}

/** Os contornos cada vez mais para dentro (ou para fora), um a partir do outro: sempre um cabe no outro. */
function escadinha(base, reto) {
  const feitos = [{ s: 0, forma: base }];
  return (s) => {
    const igual = feitos.find((f) => Math.abs(f.s - s) < PASSO);
    if (igual) return igual.forma;
    // parte do vizinho já feito mais perto, do lado de fora
    const perto = feitos.filter((f) => (s > 0 ? f.s < s && f.s >= 0 : f.s > s && f.s <= 0)).sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))[0];
    const forma = inflar(perto.forma, perto.s - s, { reto });
    feitos.push({ s, forma });
    return forma;
  };
}

/** O maior recuo que não faz sumir nenhum pedaço da forma, até o pedido. */
export function recuoQueCabe(forma, r) {
  const n = pecasSoltas(forma);
  let x = r;
  for (let i = 0; i < 12 && x > 0.05; i++, x *= 0.75) if (pecasSoltas(inflar(forma, -x)) >= n) return x;
  return 0;
}

/** Os degraus de uma borda de raio r: [[quanto recua, altura]…], da ponta recuada até a parede. */
function borda(r, jeito) {
  if (!(r > 0)) return [];
  const k = jeito === 'chanfro' ? 1 : Math.max(3, Math.min(8, Math.ceil(Math.PI / 2 / (2 * Math.acos(1 - Math.min(0.5, 0.04 / r))))));
  return Array.from({ length: k }, (_, i) => { const a = (i / k) * (Math.PI / 2); return jeito === 'chanfro' ? [r, 0] : [r * (1 - Math.sin(a)), r * (1 - Math.cos(a))]; });
}

/**
 * Onde ficam as divisórias no vão: a lista das larguras dos vãos vira retângulos.
 * vaos: quantos vãos iguais, ou as larguras de cada um em mm (o último fica com o que sobrar).
 */
function paredesNoMeio(x0, x1, vaos, d) {
  const L = x1 - x0, r = [];
  if (Array.isArray(vaos)) {
    let x = x0;
    for (const v of vaos) { x += v; if (x + d >= x1 - 0.5) break; r.push(x); x += d; }
    return r;
  }
  const cada = (L - (vaos - 1) * d) / vaos;
  if (!(cada > 0.5)) return r;
  for (let i = 1; i < vaos; i++) r.push(x0 + i * cada + (i - 1) * d);
  return r;
}

/** O vão sem as divisórias. sobra: a grossura delas neste nível (a borda redonda afina em cima). */
function comDivisorias(vao, o, divisoria, sobra) {
  const c = caixa(vao), e = (divisoria - sobra) / 2, tiras = [];
  // (as contas dos vãos são no contorno liso, sem a borda)
  for (const x of paredesNoMeio(c.x0 + e, c.x1 - e, o.colunas || 1, divisoria)) tiras.push(retangulo(x + e, c.y0 - 1, x + e + sobra, c.y1 + 1));
  for (const y of paredesNoMeio(c.y0 + e, c.y1 - e, o.linhas || 1, divisoria)) tiras.push(retangulo(c.x0 - 1, y + e, c.x1 + 1, y + e + sobra));
  return tiras.length ? subtrair(vao, unir(...tiras)) : vao;
}

/** A boca de um recipiente, para a tampa: { fora, vao } (o contorno e o vão, na altura de cima). */
export function bocaDoRecipiente(contorno, o) {
  const fora = inflar(aliviar(contorno), -Math.tan(((o.inclinacao || 0) * Math.PI) / 180) * o.altura - 0.002, { reto: !!o.inclinacao });
  const vao = inflar(fora, -o.parede), d = o.divisoria || o.parede;
  return { fora, vao: caixa(vao) ? comDivisorias(vao, o, d, d) : [] };
}

/**
 * O sólido de um contorno. opcoes (mm e graus):
 *   altura, inclinacao (graus: positivo afina para cima), cima e baixo: { r, jeito }
 *   parede (0 = maciço), piso (0 = sem fundo), colunas e linhas (quantos vãos, ou as larguras),
 *   divisoria (grossura)
 * Devolve { cima, baixo, vaos } com o que coube: raios usados e quantos vãos ficaram.
 */
export function solidoDoContorno(montagem, contorno, o) {
  // 2 µm a menos: onde o contorno encosta nele mesmo num ponto só, abre uma frestinha que não se vê
  const forma = inflar(aliviar(contorno), -0.002);
  const h = o.altura, reto = o.reto !== false && !!o.inclinacao;
  let tan = Math.tan(((o.inclinacao || 0) * Math.PI) / 180);
  if (tan > 0 && !inflar(forma, -tan * h, { reto }).length) {
    // inclinada demais: as paredes se encontrariam antes do topo; fica a maior que ainda chega lá
    let a = 0, b = tan;
    for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (inflar(forma, -m * h, { reto }).length) a = m; else b = m; }
    tan = a * 0.97;
  }
  const parede = o.parede > 0 ? o.parede : 0, divisoria = o.divisoria || parede;
  let rc = Math.min((o.cima && o.cima.r) || 0, h * 0.49), rb = Math.min((o.baixo && o.baixo.r) || 0, h * 0.49);
  if (parede) rc = Math.min(rc, parede * 0.45, divisoria * 0.45);
  const inclinacao = (Math.atan(tan) * 180) / Math.PI;
  const noTopo = tan ? inflar(forma, -tan * h, { reto }) : forma;
  if (rc) rc = recuoQueCabe(noTopo.length ? noTopo : forma, rc);
  if (rb) rb = recuoQueCabe(forma, rb);
  const cima = borda(rc, o.cima && o.cima.jeito), baixo = borda(rb, o.baixo && o.baixo.jeito);
  // alturas por onde a casca passa, com quanto ela recua em cada uma
  const inclina = (z) => tan * z;
  const passos = (z0, z1) => { const n = Math.min(40, Math.ceil(Math.abs(tan * (z1 - z0)))); return Array.from({ length: Math.max(0, n - 1) }, (_, i) => [0, z0 + ((z1 - z0) * (i + 1)) / n]); };
  const perfil = [
    ...baixo, [0, rb], ...passos(rb, h - rc), [0, h - rc], ...[...cima].reverse().map(([s, z]) => [s, h - z]),
  ].map(([s, z]) => ({ z, s: s + inclina(z) }));
  const fora = escadinha(forma, reto);
  const niveis = [];
  for (const p of perfil) {
    const f = fora(p.s);
    if (!f.length) break;
    niveis.push({ forma: f, z: p.z });
  }
  if (!niveis.length) niveis.push({ forma, z: 0 }, { forma, z: h });
  if (!parede) { empilhar(montagem, niveis); return { cima: rc, baixo: rb, vaos: 0, inclinacao }; }

  // o vão: o mesmo contorno, "parede" para dentro. Fundo com a mesma curva da borda de baixo
  const piso = Math.min(Math.max(0, o.piso || 0), h * 0.9), ri = piso > 0 ? Math.max(0, rb - Math.min(parede, piso)) : 0;
  const recuo = [
    ...cima.map(([s, z]) => ({ z: h - z, q: -s })), { z: h - rc, q: 0 },
    ...passos(piso + ri, h - rc).reverse().map(([, z]) => ({ z, q: 0 })),
    { z: piso + ri, q: 0 }, ...[...borda(ri, o.baixo && o.baixo.jeito)].reverse().map(([s, z]) => ({ z: piso + z, q: s })),
  ].map((p) => ({ z: p.z, q: p.q + parede + inclina(p.z) }));
  if (!piso && rb) recuo.push(...[...baixo].reverse().map(([, z]) => ({ z, q: parede + inclina(z) }))); // sem fundo: segue a parede de fora
  const qMenor = Math.min(...recuo.map((p) => p.q)), qLiso = Math.min(parede + inclina(0), parede + inclina(h));
  let vao = inflar(forma, -qMenor, { reto: reto || qMenor < 0 });
  const c = caixa(vao), sobra = divisoria - 2 * Math.max(0, qLiso - qMenor);
  if (c && sobra > 0.05) {
    vao = comDivisorias(vao, o, divisoria, sobra);
  }
  if (!vao.length || area(vao) < 0.5) { empilhar(montagem, niveis); return { cima: rc, baixo: rb, vaos: 0, inclinacao }; }
  const porDentro = escadinha(vao, reto);
  for (const p of recuo) {
    const f = porDentro(p.q - qMenor);
    if (!f.length) break;
    niveis.push({ forma: f, z: p.z });
  }
  empilhar(montagem, niveis, { aro: !piso });
  return { cima: rc, baixo: rb, vaos: pecasSoltas(vao), inclinacao };
}
