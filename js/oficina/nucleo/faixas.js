// Faixas de cor (bloco 2.8): acha as bordas entre duas cores que são quase uma linha
// reta (um plano), como as listras de uma camisa pintada pelo Tripo, onde a borda
// ondula 1 a 2 mm para cima e para baixo.
//
// Para cada objeto:
//   1. a cor de cada triângulo (a de maior área nele) e os lados entre duas cores;
//   2. por par de cores, os lados viram pedaços ligados (cada borda é um laço);
//   3. um plano por borda, achado de jeito robusto (amostras + ajuste pelos pontos que
//      ficam perto), juntando os pedaços da mesma borda que a pintura quebrou (o escudo
//      no meio da listra) e deixando de fora o ruído e a outra borda da mesma listra;
//   4. o lado de cada cor (a de baixo e a de cima do plano), quanto a borda ondula,
//      o plano alinhado ao eixo (opcional) e a seção do objeto no plano: o corte só
//      serve onde o contorno da seção acompanha a borda da cor ("contorno bom"). Se o
//      plano também passa por outro lugar sem mudar de cor (a manga), o corte vale só
//      no contorno bom ("limite", como o "separar isto" da etapa 2.3b).
//
// Tudo em mm, nas coordenadas da malha. Roda no worker (e nos testes, no Node).

import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { criarContexto, corPrincipal } from './selecao.js';
import { baseDoPlano } from './membrana.js';
import { perfilDeCores, alturaNaFrente } from './macicas.js';
import { dobrasParaDentro, linhaDaBorda } from './marcas.js';

// faixas maciças: a borda pode ser um pouco inclinada (a barra da camisa sobe do lado)
const DEITADA = Math.cos((25 * Math.PI) / 180);

export const COMPRIMENTO_MIN = 20; // mm de borda para valer como borda reta
export const SEMENTE_MIN = 6; // mm: pedaço menor que isso é ruído da pintura
export const ONDULA_MAX = 4; // mm (p90): ondulando mais que isso, a borda é curva
export const PERTO = 2.5; // mm do plano para um ponto contar como da borda
export const ALINHAR_GRAUS = 8; // perto assim de X, Y ou Z, o plano fica reto no eixo
export const FAIXA_MIN = 1.5; // mm de cada lado do plano que a pintura pode mudar
export const FAIXA_MAX = 8;
export const COBERTURA_BOA = 0.25; // fração do contorno da seção que acompanha a borda
export const COBERTURA_CERTA = 0.9; // acompanha quase todo: já vem marcada mesmo fora do eixo
const CONTORNO_MIN = 5; // mm: contorno menor que isso não conta
const TENTATIVAS = 80;
const MAX_PLANOS = 24;

const EIXOS = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const NOMES_EIXO = ['x', 'y', 'z'];

/**
 * Bordas retas entre cores do objeto io. Devolve
 * { objeto, nome, bordas: [Borda], curvas (bordas grandes que não são retas), avisos }.
 * Borda = { id, cores: [menos, mais], comprimento, livre: Plano, alinhada: Plano | null }
 * Plano = { origem, normal, ondula (p90, mm), maximo (mm), faixa (mm, para endireitar),
 *           eixo ('x' | 'y' | 'z' | null), contornos: { bons, outros }, cortavel,
 *           limite (null | [x, y, z] num ponto do contorno bom), ponto ([x, y, z] no
 *           contorno bom: acha o pedaço a cortar), altura (posição ao longo da normal) }
 * Para as faixas maciças (macicas.js): perfil (área de cada cor por altura) e, em cada borda
 * deitada, deitada = { z (altura na frente da peça), frente (quanto dela fica na frente), faixa }.
 */
export function acharFaixas(malha, io, { ctx = null, aoProgresso = null } = {}) {
  const avisos = [];
  const o = malha.objetos[io];
  if (!o) throw new Error('A peça não existe mais.');
  const base = { objeto: io, nome: o.nome, bordas: [], curvas: 0, avisos };
  if (!malha.pinturaCor) {
    avisos.push(malha.corSuave
      ? 'Modelo colorido (cor suave): pinte as cores antes ("Pintar seleção"), para o app saber quais são as faixas.'
      : 'Essa peça não tem pintura: as faixas vêm da pintura do Bambu (cores pintadas na peça).');
    return base;
  }
  ctx = ctx || criarContexto(malha);
  const P = malha.posicoes, idx = malha.indices, viz = ctx.viz;
  const t0 = o.primeiroTriangulo, t1 = t0 + o.numTriangulos;
  const partes = todasAsPartes(malha);
  const fils = partes.map(({ parte, objeto }) => filamentoDaParte(parte, objeto));
  const ehNormal = partes.map(({ parte }) => !parte.subtipo || parte.subtipo === 'normal_part');
  const corT = new Uint8Array(t1 - t0);
  for (let t = t0; t < t1; t++) corT[t - t0] = Math.min(255, corPrincipal(malha.pinturaCor, t, fils[ctx.parteDe[t]]));
  const perfil = perfilDeCores(malha, o, (t) => (ehNormal[ctx.parteDe[t]] ? corT[t - t0] : 0));
  if (aoProgresso) aoProgresso(0.1);

  // 1. lados entre duas cores (cada um uma vez), por par de cores
  const pares = new Map(); // chave -> { cores, lados: [] } (lado = índice em L*)
  const LA = [], LB = [], LT = [], LU = [];
  for (let t = t0; t < t1; t++) {
    if (!ehNormal[ctx.parteDe[t]]) continue;
    const ct = corT[t - t0];
    for (let k = 0; k < 3; k++) {
      const u = viz[t * 3 + k];
      if (u <= t || u >= t1) continue;
      const cu = corT[u - t0];
      if (cu === ct) continue;
      const lo = Math.min(ct, cu), hi = Math.max(ct, cu);
      const chave = lo * 256 + hi;
      if (!pares.has(chave)) pares.set(chave, { cores: [lo, hi], lados: [] });
      pares.get(chave).lados.push(LA.length);
      LA.push(idx[t * 3 + k]); LB.push(idx[t * 3 + (k + 1) % 3]); LT.push(t); LU.push(u);
    }
  }
  const nL = LA.length;
  const MX = new Float64Array(nL * 3), W = new Float64Array(nL);
  for (let i = 0; i < nL; i++) {
    const a = LA[i] * 3, b = LB[i] * 3;
    MX[i * 3] = (P[a] + P[b]) / 2; MX[i * 3 + 1] = (P[a + 1] + P[b + 1]) / 2; MX[i * 3 + 2] = (P[a + 2] + P[b + 2]) / 2;
    W[i] = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]);
  }
  if (aoProgresso) aoProgresso(0.25);

  // 2. pedaços ligados de cada par; 3. planos
  const achados = [];
  let curvas = 0;
  for (const par of pares.values()) {
    const pedacos = pedacosLigados(par.lados, LA, LB, W);
    const r = planosDoPar(pedacos, MX, W);
    curvas += r.curvas;
    for (const pl of r.planos) achados.push({ cores: par.cores, todos: par.lados, ...pl });
  }
  const centroT = (t, s) => {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    s[0] = (P[a] + P[b] + P[c]) / 3; s[1] = (P[a + 1] + P[b + 1] + P[c + 1]) / 3; s[2] = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    return s;
  };
  const tmp = [0, 0, 0], tmp2 = [0, 0, 0];
  // a cor de baixo (contra a normal n) de uma borda: em cada lado da borda, qual dos dois
  // triângulos está mais para cima (a borda ondula em volta do plano, então vale o lado
  // a lado). −1 se não dá para dizer.
  const quemEmbaixo = (ac, n) => {
    const votos = new Map(ac.cores.map((c) => [c, 0]));
    for (const i of ac.lados) {
      const s = dot(n, centroT(LT[i], tmp)) - dot(n, centroT(LU[i], tmp2));
      const ct = corT[LT[i] - t0], cu = corT[LU[i] - t0];
      votos.set(ct, votos.get(ct) + Math.sign(s) * W[i]);
      votos.set(cu, votos.get(cu) - Math.sign(s) * W[i]);
    }
    const [c0, c1] = ac.cores;
    if (Math.sign(votos.get(c0)) === Math.sign(votos.get(c1))) return -1;
    return votos.get(c0) < votos.get(c1) ? c0 : c1;
  };
  juntarParecidos(achados, MX, W, quemEmbaixo);
  if (aoProgresso) aoProgresso(0.6);

  // 4. lados das cores, ondulação, plano alinhado e seção
  const bordas = [];
  let dobras = null;
  for (const ac of achados) {
    let n = ac.normal;
    // a normal aponta para o lado "de cima" do eixo mais forte
    let m = 0;
    for (let e = 1; e < 3; e++) if (Math.abs(n[e]) > Math.abs(n[m])) m = e;
    if (n[m] < 0) n = n.map((x) => -x);
    const off = dot(n, ac.centro);
    const menos = quemEmbaixo(ac, n);
    if (menos < 0) continue; // confusa
    const cores = menos === ac.cores[0] ? [ac.cores[0], ac.cores[1]] : [ac.cores[1], ac.cores[0]];
    const livre = medirPlano(malha, io, n, ac.lados, MX, W, ctx);
    let alinhada = null;
    let eixo = -1;
    for (let e = 0; e < 3; e++) if (Math.abs(n[e]) >= Math.cos((ALINHAR_GRAUS * Math.PI) / 180)) eixo = e;
    if (eixo >= 0 && Math.abs(n[eixo]) < 1 - 1e-12) alinhada = medirPlano(malha, io, EIXOS[eixo], ac.lados, MX, W, ctx);
    if (eixo >= 0) {
      livre.eixo = Math.abs(n[eixo]) >= 1 - 1e-12 ? NOMES_EIXO[eixo] : null;
      if (alinhada) alinhada.eixo = NOMES_EIXO[eixo];
    }
    const pl = alinhada || livre;
    // já vem marcada: dá para cortar e é listra (reta no eixo ou acompanhando a volta toda)
    const sugerida = pl.cortavel && (!!pl.eixo || pl.cobertura >= COBERTURA_CERTA);
    bordas.push({ cores, comprimento: arred(ac.comprimento), livre, alinhada, sugerida, deitada: null });
    if (n[2] >= DEITADA) {
      dobras = dobras || dobrasParaDentro(malha, ctx.viz, t0, t0 + o.numTriangulos);
      bordas[bordas.length - 1].deitada = { ...alturaNaFrente(ac.lados, MX, W, perfil.cy, pl.altura), ...linhaDaBorda(ac.lados, MX, W, dobras, {
        todos: ac.todos,
        paraCima: (i) => Math.sign(centroT(LT[i], tmp)[2] - centroT(LU[i], tmp2)[2]) * (corT[LT[i] - t0] === cores[1] ? 1 : -1),
      }) };
    }
  }
  // de baixo para cima (pela altura no eixo mais forte), as maiores primeiro no empate
  bordas.sort((a, b) => {
    const pa = a.alinhada || a.livre, pb = b.alinhada || b.livre;
    return pa.origem[2] - pb.origem[2] || b.comprimento - a.comprimento;
  });
  bordas.forEach((b, i) => { b.id = i + 1; });
  if (aoProgresso) aoProgresso(1);
  if (curvas) avisos.push(`${curvas === 1 ? 'Uma borda de cor é curva' : `${curvas} bordas de cor são curvas`} (não seguem um plano): ficam como estão.`);
  return { ...base, bordas, curvas, perfil };
}

// ---------------------------------------------------------------------------
// pedaços e planos

/** Pedaços ligados (lados que dividem um ponto) de um par de cores, os maiores primeiro. */
function pedacosLigados(lados, LA, LB, W) {
  const pai = new Map();
  const achar = (v) => {
    let r = v;
    while (pai.get(r) !== r) r = pai.get(r);
    while (pai.get(v) !== r) { const p = pai.get(v); pai.set(v, r); v = p; }
    return r;
  };
  for (const i of lados) {
    for (const v of [LA[i], LB[i]]) if (!pai.has(v)) pai.set(v, v);
    const a = achar(LA[i]), b = achar(LB[i]);
    if (a !== b) pai.set(a, b);
  }
  const grupos = new Map();
  for (const i of lados) {
    const r = achar(LA[i]);
    if (!grupos.has(r)) grupos.set(r, { lados: [], comprimento: 0 });
    const g = grupos.get(r);
    g.lados.push(i);
    g.comprimento += W[i];
  }
  return [...grupos.values()].sort((a, b) => b.comprimento - a.comprimento);
}

/**
 * Planos de um par de cores: o maior pedaço que sobrou é a semente; o plano dele é
 * achado por amostras (robusto à outra borda da mesma listra e ao ruído) e ajustado;
 * os outros pedaços que ficam quase todos perto dele entram na mesma borda.
 */
function planosDoPar(pedacos, MX, W) {
  const planos = [];
  let curvas = 0;
  const fila = pedacos.filter((p) => p.comprimento >= SEMENTE_MIN / 2);
  for (let volta = 0; volta < MAX_PLANOS * 2 && fila.length; volta++) {
    fila.sort((a, b) => b.comprimento - a.comprimento);
    const semente = fila.shift();
    if (semente.comprimento < SEMENTE_MIN) break;
    const pl = planoRobusto(semente.lados, MX, W);
    if (!pl) { if (semente.comprimento >= COMPRIMENTO_MIN) curvas++; continue; }
    // o que ficou longe do plano volta para a fila (pode ser a outra borda da listra)
    const dentro = [], fora = [];
    for (const i of semente.lados) (Math.abs(distancia(pl, MX, i)) <= PERTO ? dentro : fora).push(i);
    const cf = soma(fora, W);
    if (cf >= SEMENTE_MIN) fila.push({ lados: fora, comprimento: cf });
    // pedaços da mesma borda (a pintura quebrada no meio)
    let juntos = dentro;
    for (let k = fila.length - 1; k >= 0; k--) {
      const p = fila[k];
      let perto = 0;
      for (const i of p.lados) if (Math.abs(distancia(pl, MX, i)) <= PERTO) perto += W[i];
      if (perto >= 0.7 * p.comprimento) { juntos = juntos.concat(p.lados); fila.splice(k, 1); }
    }
    const ajuste = ajustar(juntos, MX, W, pl);
    const lados = juntos.filter((i) => Math.abs(distancia(ajuste, MX, i)) <= PERTO);
    const comprimento = soma(lados, W);
    if (comprimento < COMPRIMENTO_MIN) continue;
    const res = lados.map((i) => Math.abs(distancia(ajuste, MX, i)));
    const p90 = quantil(res, lados.map((i) => W[i]), 0.9);
    if (p90 > ONDULA_MAX || comprimento < 0.6 * soma(juntos, W)) { curvas++; continue; }
    planos.push({ normal: ajuste.n, centro: ajuste.c, lados, comprimento });
    if (planos.length >= MAX_PLANOS) break;
  }
  return { planos, curvas };
}

/**
 * Bordas do mesmo par de cores que são o mesmo plano (a pintura partiu a borda em
 * pedaços um pouco tortos): viram uma só, com o plano ajustado de novo.
 */
function juntarParecidos(achados, MX, W, quemEmbaixo) {
  const cos = Math.cos((2 * ALINHAR_GRAUS * Math.PI) / 180);
  for (let mudou = true; mudou;) {
    mudou = false;
    for (let i = 0; i < achados.length && !mudou; i++) {
      for (let j = i + 1; j < achados.length && !mudou; j++) {
        const a = achados[i], b = achados[j];
        if (a.cores[0] !== b.cores[0] || a.cores[1] !== b.cores[1]) continue;
        if (Math.abs(dot(a.normal, b.normal)) < cos) continue;
        const pa = { n: a.normal, c: a.centro };
        let perto = 0;
        for (const k of b.lados) if (Math.abs(distancia(pa, MX, k)) <= PERTO * 1.5) perto += W[k];
        if (perto < 0.6 * b.comprimento) continue;
        // as duas bordas de uma listra fina ficam perto, mas com as cores trocadas
        const ea = quemEmbaixo(a, a.normal);
        if (ea < 0 || ea !== quemEmbaixo(b, a.normal)) continue;
        const lados = a.lados.concat(b.lados);
        const aj = ajustar(lados, MX, W, pa);
        // juntas, a borda tem que continuar reta
        const res = lados.map((k) => Math.abs(distancia(aj, MX, k)));
        if (quantil(res, lados.map((k) => W[k]), 0.9) > ONDULA_MAX) continue;
        achados[i] = { cores: a.cores, todos: a.todos, normal: aj.n, centro: aj.c, lados, comprimento: a.comprimento + b.comprimento };
        achados.splice(j, 1);
        mudou = true;
      }
    }
  }
}

/** Plano por amostras de 3 pontos (o que tem mais borda perto), depois ajustado. */
function planoRobusto(lados, MX, W) {
  const n = lados.length;
  if (n < 3) return null;
  let semente = 12345 + n;
  const aleatorio = () => { semente = (semente * 1103515245 + 12345) & 0x7fffffff; return semente / 0x7fffffff; };
  let melhor = null, melhorPerto = -1;
  for (let k = 0; k < TENTATIVAS; k++) {
    const a = lados[Math.floor(aleatorio() * n)], b = lados[Math.floor(aleatorio() * n)], c = lados[Math.floor(aleatorio() * n)];
    const u = sub(MX, b, a), v = sub(MX, c, a);
    const nn = cruz(u, v);
    const l = Math.hypot(...nn);
    if (l < 1e-6 * Math.max(1e-9, Math.hypot(...u) * Math.hypot(...v)) || l < 1e-9) continue;
    const pl = { n: nn.map((x) => x / l), c: [MX[a * 3], MX[a * 3 + 1], MX[a * 3 + 2]] };
    let perto = 0;
    for (const i of lados) if (Math.abs(distancia(pl, MX, i)) <= PERTO) perto += W[i];
    if (perto > melhorPerto) { melhorPerto = perto; melhor = pl; }
  }
  if (!melhor) return null;
  let pl = melhor;
  for (let it = 0; it < 3; it++) {
    const ds = lados.filter((i) => Math.abs(distancia(pl, MX, i)) <= PERTO);
    if (ds.length < 3) return null;
    pl = ajustar(ds, MX, W, pl);
  }
  return pl;
}

/** Plano dos mínimos quadrados (pesado pelo comprimento de cada lado). */
function ajustar(lados, MX, W, antes) {
  let sw = 0;
  const c = [0, 0, 0];
  for (const i of lados) { const w = W[i]; sw += w; for (let e = 0; e < 3; e++) c[e] += MX[i * 3 + e] * w; }
  if (!(sw > 0)) return antes;
  for (let e = 0; e < 3; e++) c[e] /= sw;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const i of lados) {
    const w = W[i];
    const d = [MX[i * 3] - c[0], MX[i * 3 + 1] - c[1], MX[i * 3 + 2] - c[2]];
    for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) C[r][s] += w * d[r] * d[s];
  }
  const n = menorAutovetor(C);
  if (antes && dot(n, antes.n) < 0) for (let e = 0; e < 3; e++) n[e] = -n[e];
  return { n, c };
}

/** Autovetor do menor autovalor de uma matriz simétrica 3 × 3 (Jacobi). */
export function menorAutovetor(M) {
  const A = M.map((l) => l.slice());
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 60; it++) {
    let p = 0, q = 1;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (Math.abs(A[i][j]) > Math.abs(A[p][q])) { p = i; q = j; }
    if (Math.abs(A[p][q]) < 1e-14) break;
    const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]);
    const cs = Math.cos(th), sn = Math.sin(th);
    for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = cs * a - sn * b; A[k][q] = sn * a + cs * b; }
    for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = cs * a - sn * b; A[q][k] = sn * a + cs * b; }
    for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = cs * a - sn * b; V[k][q] = sn * a + cs * b; }
  }
  let k = 0;
  for (let i = 1; i < 3; i++) if (A[i][i] < A[k][k]) k = i;
  const n = [V[0][k], V[1][k], V[2][k]];
  const l = Math.hypot(...n) || 1;
  return n.map((x) => x / l);
}

// ---------------------------------------------------------------------------
// medir um plano: ondulação, faixa para endireitar, seção

/**
 * O plano de normal n que passa no meio da borda (os lados dela): quanto a borda
 * ondula, a faixa para endireitar e os contornos da seção do objeto no plano.
 */
function medirPlano(malha, io, n, lados, MX, W, ctx) {
  let sw = 0, soff = 0;
  for (const i of lados) { soff += (MX[i * 3] * n[0] + MX[i * 3 + 1] * n[1] + MX[i * 3 + 2] * n[2]) * W[i]; sw += W[i]; }
  const off = soff / sw;
  const pl = { n, c: n.map((x) => x * off) };
  const res = lados.map((i) => Math.abs(distancia(pl, MX, i)));
  const pesos = lados.map((i) => W[i]);
  const ondula = quantil(res, pesos, 0.9);
  const maximo = quantil(res, pesos, 0.99);
  const faixa = Math.min(FAIXA_MAX, Math.max(FAIXA_MIN, Math.ceil((maximo + 0.5) * 2) / 2));
  // centro da borda no plano (para desenhar)
  const c = [0, 0, 0];
  for (const i of lados) for (let e = 0; e < 3; e++) c[e] += (MX[i * 3 + e] * W[i]) / sw;
  const dc = dot(n, c) - off;
  const origem = c.map((x, e) => x - n[e] * dc);
  const sec = contornosDaSecao(malha, io, n, off, lados, MX, Math.max(PERTO, ondula + 1));
  const bons = sec.filter((l) => l.bom), outros = sec.filter((l) => !l.bom);
  const cortavel = bons.length >= 1 && (outros.length === 0 || bons.length === 1);
  return {
    origem: origem.map(arred), normal: n.map((x) => Math.round(x * 1e9) / 1e9), altura: arred(off),
    ondula: arred(ondula), maximo: arred(maximo), faixa, eixo: null,
    contornos: { bons: bons.length, outros: outros.length },
    cortavel,
    cobertura: arred(bons.length ? bons[0].cobertura : 0),
    limite: cortavel && outros.length ? bons[0].ponto : null,
    ponto: bons.length ? bons[0].ponto : origem.map(arred),
    raio: arred(bons.length ? bons[0].raio : 10),
  };
}

/**
 * Contornos da seção do objeto io no plano (n, off): cada laço com o comprimento,
 * quanto dele fica perto da borda da cor (bom = acompanha a borda), um ponto em cima
 * dele (o meio de um segmento perto da borda) e o raio (para desenhar o plano).
 */
function contornosDaSecao(malha, io, n, off, lados, MX, tol) {
  const P = malha.posicoes, idx = malha.indices;
  const o = malha.objetos[io];
  const t0 = o.primeiroTriangulo, t1 = t0 + o.numTriangulos;
  const nV = P.length / 3;
  const d = (v) => P[v * 3] * n[0] + P[v * 3 + 1] * n[1] + P[v * 3 + 2] * n[2] - off;
  const pts = new Map();
  const ponto = (a, b) => {
    const lo = a < b ? a : b, hi = a < b ? b : a;
    const k = lo * nV + hi;
    if (!pts.has(k)) {
      const dl = d(lo), dh = d(hi), s = dl / (dl - dh);
      pts.set(k, [P[lo * 3] + (P[hi * 3] - P[lo * 3]) * s, P[lo * 3 + 1] + (P[hi * 3 + 1] - P[lo * 3 + 1]) * s, P[lo * 3 + 2] + (P[hi * 3 + 2] - P[lo * 3 + 2]) * s]);
    }
    return k;
  };
  const ini = [], fim = [];
  for (let t = t0; t < t1; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    const s = [d(a) > 0, d(b) > 0, d(c) > 0];
    if (s[0] === s[1] && s[1] === s[2]) continue;
    const v = [a, b, c];
    let sai = -1, entra = -1;
    for (let q = 0; q < 3; q++) {
      const r = (q + 1) % 3;
      if (s[q] && !s[r]) sai = ponto(v[q], v[r]);
      else if (!s[q] && s[r]) entra = ponto(v[q], v[r]);
    }
    if (sai >= 0 && entra >= 0) { ini.push(sai); fim.push(entra); }
  }
  // grade dos pontos da borda (para "perto da borda")
  const cel = Math.max(1, tol);
  const grade = new Map();
  const chave = (x, y, z) => `${Math.floor(x / cel)},${Math.floor(y / cel)},${Math.floor(z / cel)}`;
  for (const i of lados) {
    const k = chave(MX[i * 3], MX[i * 3 + 1], MX[i * 3 + 2]);
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k).push(i);
  }
  const perto = (q) => {
    const gx = Math.floor(q[0] / cel), gy = Math.floor(q[1] / cel), gz = Math.floor(q[2] / cel);
    for (let x = gx - 1; x <= gx + 1; x++) for (let y = gy - 1; y <= gy + 1; y++) for (let z = gz - 1; z <= gz + 1; z++) {
      const l = grade.get(`${x},${y},${z}`);
      if (!l) continue;
      for (const i of l) if (Math.hypot(MX[i * 3] - q[0], MX[i * 3 + 1] - q[1], MX[i * 3 + 2] - q[2]) <= tol) return true;
    }
    return false;
  };
  const { u: bu, v: bv } = baseDoPlano(n);
  const prox = new Map();
  ini.forEach((k, i) => prox.set(k, i));
  const usado = new Uint8Array(ini.length);
  const lacos = [];
  for (let i0 = 0; i0 < ini.length; i0++) {
    if (usado[i0]) continue;
    let i = i0, comp = 0, bom = 0, guarda = 0, area = 0;
    let melhor = null, mx = 0, my = 0, mz = 0, nPts = 0;
    for (;;) {
      usado[i] = 1;
      const A = pts.get(ini[i]), B = pts.get(fim[i]);
      const l = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      const meio = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
      comp += l;
      area += ((A[0] * bu[0] + A[1] * bu[1] + A[2] * bu[2]) * (B[0] * bv[0] + B[1] * bv[1] + B[2] * bv[2])
        - (B[0] * bu[0] + B[1] * bu[1] + B[2] * bu[2]) * (A[0] * bv[0] + A[1] * bv[1] + A[2] * bv[2])) / 2;
      mx += meio[0]; my += meio[1]; mz += meio[2]; nPts++;
      if (perto(meio)) { bom += l; if (!melhor) melhor = meio; }
      const j = prox.get(fim[i]);
      if (j === undefined || j === i0 || usado[j] || ++guarda > ini.length) break;
      i = j;
    }
    // furo (laço no outro sentido, a cavidade do pescoço): vai junto com o contorno de fora
    if (comp < CONTORNO_MIN || area < 0) continue;
    const centro = [mx / nPts, my / nPts, mz / nPts];
    lacos.push({ comprimento: comp, cobertura: bom / comp, bom: bom / comp >= COBERTURA_BOA, ponto: (melhor || centro).map(arred), raio: comp / (2 * Math.PI) });
  }
  // laços abertos da mesma volta (malha com furinhos) se juntam pela cobertura
  lacos.sort((a, b) => b.comprimento - a.comprimento);
  return lacos;
}

// ---------------------------------------------------------------------------
// receita

/** O plano da borda que vale (alinhado ao eixo, se pedido e houver). */
export function planoDaBorda(b, alinhar = true) {
  return alinhar && b.alinhada ? b.alinhada : b.livre;
}

/** mm: listra mais estreita que isso (entre duas bordas paralelas) não vira peça: fica pintada. */
export const FATIA_MIN = 5;

/**
 * As bordas marcadas que viram corte no "Fatiar nas faixas": as cortáveis, menos as
 * duas bordas de uma listra estreita (paralelas, a menos de FATIA_MIN uma da outra, no
 * mesmo lugar da peça, como o punho da manga): essa fica só pintada.
 * Devolve { cortar: Set de ids, finas: Set de ids }.
 */
export function bordasDoFatiar(faixas, { marcadas, alinhar = true, deslocar = {} } = {}) {
  const lista = faixas.bordas.filter((b) => (!marcadas || marcadas.has(b.id)) && planoDaBorda(b, alinhar).cortavel).map((b) => {
    const pl = planoDaBorda(b, alinhar);
    const dz = Number(deslocar[b.id]) || 0;
    return { id: b.id, n: pl.normal, o: pl.origem.map((x, e) => x + pl.normal[e] * dz), ponto: pl.ponto, raio: pl.raio || 0 };
  });
  const finas = new Set();
  for (let i = 0; i < lista.length; i++) {
    for (let j = i + 1; j < lista.length; j++) {
      const a = lista[i], b = lista[j];
      if (Math.abs(dot(a.n, b.n)) < 0.97) continue;
      const vao = Math.abs(dot(a.n, a.o.map((x, e) => b.o[e] - x)));
      if (vao >= FATIA_MIN) continue;
      const perto = Math.hypot(a.ponto[0] - b.ponto[0], a.ponto[1] - b.ponto[1], a.ponto[2] - b.ponto[2]) <= a.raio + b.raio + FATIA_MIN;
      if (perto) { finas.add(a.id); finas.add(b.id); }
    }
  }
  return { cortar: new Set(lista.filter((x) => !finas.has(x.id)).map((x) => x.id)), finas };
}

/**
 * Bordas da receita (endireitar e fatiar): { origem, normal, cores: [menos, mais], faixa,
 * ponto, limite }, com o deslocamento pedido (mm ao longo da normal).
 */
export function bordasParaReceita(faixas, { marcadas, alinhar = true, deslocar = {} } = {}) {
  return faixas.bordas.filter((b) => !marcadas || marcadas.has(b.id)).map((b) => {
    const pl = planoDaBorda(b, alinhar);
    const dz = Number(deslocar[b.id]) || 0;
    const mover = (q) => q.map((x, e) => arred(x + pl.normal[e] * dz));
    return {
      id: b.id, origem: mover(pl.origem), normal: [...pl.normal], cores: [...b.cores], faixa: arred(pl.faixa + Math.abs(dz)),
      ponto: mover(pl.ponto), limite: pl.limite ? mover(pl.limite) : null,
    };
  });
}

// ---------------------------------------------------------------------------
// contas pequenas

const arred = (x) => Math.round(x * 1000) / 1000;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (M, i, j) => [M[i * 3] - M[j * 3], M[i * 3 + 1] - M[j * 3 + 1], M[i * 3 + 2] - M[j * 3 + 2]];
const distancia = (pl, M, i) => (M[i * 3] - pl.c[0]) * pl.n[0] + (M[i * 3 + 1] - pl.c[1]) * pl.n[1] + (M[i * 3 + 2] - pl.c[2]) * pl.n[2];
const soma = (lista, W) => { let s = 0; for (const i of lista) s += W[i]; return s; };

/** Quantil pesado (q de 0 a 1). */
function quantil(valores, pesos, q) {
  if (!valores.length) return 0;
  const ordem = valores.map((v, i) => i).sort((a, b) => valores[a] - valores[b]);
  let total = 0;
  for (const w of pesos) total += w;
  let acc = 0;
  for (const i of ordem) { acc += pesos[i]; if (acc >= q * total) return valores[i]; }
  return valores[ordem[ordem.length - 1]];
}
