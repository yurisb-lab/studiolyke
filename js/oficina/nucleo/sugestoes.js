// Sugestões de corte e "separar isto" (etapa 2.3), escrito do zero.
//
// Sugestões (2.3a): a peça é fatiada em muitos planos paralelos em várias direções
// (X, Y, Z e as direções "naturais" da peça, que pegam um braço inclinado). Em cada
// plano mede-se a área da seção (pelo teorema de Green, somando os pedacinhos de
// cada triângulo cortado, sem montar contornos). Um ponto estreito (pescoço, cintura,
// tornozelo) é um vale nessa curva: a área cai bem abaixo das partes vizinhas dos dois
// lados. Cada vale vira uma sugestão de plano.
//
// Separar isto (2.3b): a pessoa marca uma região (pincel, varinha, laço). Para várias
// direções e alturas, mede-se quanto da região fica do lado certo, quanto do resto
// (perto dela) vai junto e o tamanho da seção ali (o perímetro, que dá para somar
// sem fechar contornos). O melhor plano é o que separa a região inteira passando
// pelo lugar mais estreito. O corte depois é "só neste contorno" (receita do corte
// com limite), para não cortar a outra perna junto.
//
// Tudo em typed arrays, sem copiar a malha; roda no worker.

import { todasAsPartes } from '../../base/projeto.js';
import { baseDoPlano } from './membrana.js';
import { normalizar, secao, avisosDaSecao, caixaDeObjetos, LASCA } from './corte.js';

export const RAZAO_ESTREITO = 0.6; // a seção tem de cair abaixo de 60 % da vizinha menor
export const VOLUME_MIN = 0.03; // cada lado com pelo menos 3 % do volume
export const MAX_SUGESTOES = 6;
const FATIAS = 160; // planos por direção
const ANGULO_IGUAL = Math.cos((20 * Math.PI) / 180); // direções a menos de 20° contam como iguais

/** Partes normais do objeto: [{ t0, t1 }]. */
function faixasDoObjeto(malha, objeto) {
  return todasAsPartes(malha)
    .filter(({ parte, indiceObjeto }) => indiceObjeto === objeto && (!parte.subtipo || parte.subtipo === 'normal_part'))
    .map(({ parte }) => ({ t0: parte.primeiroTriangulo, t1: parte.primeiroTriangulo + parte.numTriangulos }));
}

// ---------------------------------------------------------------------------
// direções naturais (eixos principais da superfície)

/** Autovetores de uma matriz 3 × 3 simétrica (Jacobi), do maior autovalor ao menor. */
export function eixosPrincipais(C) {
  const a = [[C[0], C[1], C[2]], [C[1], C[3], C[4]], [C[2], C[4], C[5]]];
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 50; it++) {
    let p = 0, q = 1;
    if (Math.abs(a[0][2]) > Math.abs(a[p][q])) { p = 0; q = 2; }
    if (Math.abs(a[1][2]) > Math.abs(a[p][q])) { p = 1; q = 2; }
    if (Math.abs(a[p][q]) < 1e-12 * (Math.abs(a[0][0]) + Math.abs(a[1][1]) + Math.abs(a[2][2]) + 1e-30)) break;
    const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
    const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
    const c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let k = 0; k < 3; k++) {
      const akp = a[k][p], akq = a[k][q];
      a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq;
    }
    for (let k = 0; k < 3; k++) {
      const apk = a[p][k], aqk = a[q][k];
      a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk;
    }
    for (let k = 0; k < 3; k++) {
      const vkp = V[k][p], vkq = V[k][q];
      V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq;
    }
  }
  return [0, 1, 2]
    .map((i) => ({ valor: a[i][i], vetor: normalizar([V[0][i], V[1][i], V[2][i]]) }))
    .sort((x, y) => y.valor - x.valor);
}

/** Covariância da superfície (centro de cada triângulo, pesado pela área). */
function covariancia(malha, faixas, filtro = null) {
  const p = malha.posicoes, idx = malha.indices;
  let W = 0, mx = 0, my = 0, mz = 0;
  const S = new Float64Array(6);
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      if (filtro && !filtro(t)) continue;
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const w = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      if (!(w > 0)) continue;
      const x = (p[a] + p[b] + p[c]) / 3, y = (p[a + 1] + p[b + 1] + p[c + 1]) / 3, z = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
      W += w; mx += w * x; my += w * y; mz += w * z;
      S[0] += w * x * x; S[1] += w * x * y; S[2] += w * x * z; S[3] += w * y * y; S[4] += w * y * z; S[5] += w * z * z;
    }
  }
  if (!(W > 0)) return null;
  mx /= W; my /= W; mz /= W;
  return {
    area: W,
    centro: [mx, my, mz],
    C: [S[0] / W - mx * mx, S[1] / W - mx * my, S[2] / W - mx * mz, S[3] / W - my * my, S[4] / W - my * mz, S[5] / W - mz * mz],
  };
}

// ---------------------------------------------------------------------------
// perfil de área ao longo de uma direção

/**
 * Área da seção em planos paralelos (normal n) do objeto: planos h0 + i·passo, i = 1…N−1.
 * Devolve { h0, passo, N, area: Float64Array(N + 1) } (area[0] = area[N] = 0).
 */
export function perfilDeArea(malha, faixas, n, N = FATIAS) {
  const p = malha.posicoes, idx = malha.indices;
  const d = (v) => p[v * 3] * n[0] + p[v * 3 + 1] * n[1] + p[v * 3 + 2] * n[2];
  let lo = Infinity, hi = -Infinity;
  for (const f of faixas) for (let k = f.t0 * 3; k < f.t1 * 3; k++) { const x = d(idx[k]); if (x < lo) lo = x; if (x > hi) hi = x; }
  const area = new Float64Array(N + 1);
  if (!(hi > lo)) return { h0: lo, passo: 0, N, area };
  const passo = (hi - lo) / N;
  const { u, v } = baseDoPlano(n);
  const pu = (i, t, j) => (p[i * 3] + (p[j * 3] - p[i * 3]) * t) * u[0] + (p[i * 3 + 1] + (p[j * 3 + 1] - p[i * 3 + 1]) * t) * u[1] + (p[i * 3 + 2] + (p[j * 3 + 2] - p[i * 3 + 2]) * t) * u[2];
  const pv = (i, t, j) => (p[i * 3] + (p[j * 3] - p[i * 3]) * t) * v[0] + (p[i * 3 + 1] + (p[j * 3 + 1] - p[i * 3 + 1]) * t) * v[1] + (p[i * 3 + 2] + (p[j * 3 + 2] - p[i * 3 + 2]) * t) * v[2];
  const V = [0, 0, 0], D = [0, 0, 0];
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      V[0] = idx[t * 3]; V[1] = idx[t * 3 + 1]; V[2] = idx[t * 3 + 2];
      D[0] = d(V[0]); D[1] = d(V[1]); D[2] = d(V[2]);
      const mn = Math.min(D[0], D[1], D[2]), mx = Math.max(D[0], D[1], D[2]);
      const i0 = Math.max(1, Math.ceil((mn - lo) / passo - 1e-9)), i1 = Math.min(N - 1, Math.floor((mx - lo) / passo + 1e-9));
      for (let i = i0; i <= i1; i++) {
        const h = lo + i * passo;
        // segmento de "sai" (do + para o −) a "entra", como na seção da prévia
        let ax = 0, ay = 0, bx = 0, by = 0, tem = 0;
        for (let q = 0; q < 3; q++) {
          const r = (q + 1) % 3;
          const sq = D[q] > h, sr = D[r] > h;
          if (sq === sr) continue;
          const tt = (h - D[q]) / (D[r] - D[q]);
          if (sq) { ax = pu(V[q], tt, V[r]); ay = pv(V[q], tt, V[r]); tem |= 1; } else { bx = pu(V[q], tt, V[r]); by = pv(V[q], tt, V[r]); tem |= 2; }
        }
        if (tem === 3) area[i] += (ax * by - bx * ay) / 2;
      }
    }
  }
  for (let i = 0; i <= N; i++) area[i] = Math.abs(area[i]);
  return { h0: lo, passo, N, area };
}

/**
 * Vales do perfil (pontos estreitos). Devolve [{ i, h, area, razao, abaixo, acima }]
 * (razao = área do vale / a menor das vizinhas mais largas; abaixo/acima = fração do volume).
 */
export function valesDoPerfil(perfil, { razaoMax = RAZAO_ESTREITO, volumeMin = VOLUME_MIN } = {}) {
  const { N, area, passo, h0 } = perfil;
  if (!(passo > 0)) return [];
  // alisa um pouco (tira o serrilhado dos triângulos)
  const A = new Float64Array(N + 1);
  for (let i = 1; i < N; i++) A[i] = 0.25 * area[i - 1] + 0.5 * area[i] + 0.25 * area[i + 1];
  const vol = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) vol[i] = vol[i - 1] + A[i] * passo;
  const total = vol[N];
  if (!(total > 0)) return [];
  const maxEsq = new Float64Array(N + 1), maxDir = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) maxEsq[i] = Math.max(maxEsq[i - 1], A[i]);
  for (let i = N - 1; i >= 0; i--) maxDir[i] = Math.max(maxDir[i + 1], A[i]);
  const r = [];
  for (let i = 2; i < N - 1; i++) {
    if (!(A[i] <= A[i - 1] && A[i] <= A[i + 1]) || (A[i] === A[i - 1] && A[i] === A[i + 1])) continue;
    if (!(A[i] > 0)) continue; // vão entre pedaços soltos: nada para cortar
    const abaixo = vol[i] / total, acima = 1 - abaixo;
    if (abaixo < volumeMin || acima < volumeMin) continue;
    const ref = Math.min(maxEsq[i], maxDir[i]);
    const razao = A[i] / ref;
    if (!(razao <= razaoMax)) continue;
    // muito perto da ponta: lasca
    if (i * passo < LASCA || (N - i) * passo < LASCA) continue;
    r.push({ i, h: h0 + i * passo, area: area[i], razao, abaixo, acima });
  }
  // um vale só por "garganta": tira os vizinhos piores
  r.sort((a, b) => a.razao - b.razao);
  const longe = Math.max(5, 0.08 * N * passo);
  const aceitos = [];
  for (const v of r) if (!aceitos.some((x) => Math.abs(x.h - v.h) < longe)) aceitos.push(v);
  return aceitos;
}

/** Direções a examinar: X, Y, Z e as da peça que não são quase iguais a elas. */
function direcoes(malha, faixas) {
  const ds = [
    { normal: [1, 0, 0], eixo: 'x' },
    { normal: [0, 1, 0], eixo: 'y' },
    { normal: [0, 0, 1], eixo: 'z' },
  ];
  const cov = covariancia(malha, faixas);
  if (cov) {
    for (const { vetor } of eixosPrincipais(cov.C)) {
      if (ds.some((d) => Math.abs(d.normal[0] * vetor[0] + d.normal[1] * vetor[1] + d.normal[2] * vetor[2]) > ANGULO_IGUAL)) continue;
      ds.push({ normal: vetor[2] < 0 ? vetor.map((x) => -x) : vetor, eixo: 'livre' });
    }
  }
  return ds;
}

const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const pct = (x) => `${Math.round(x * 100)} %`;

/**
 * Sugestões de corte nos pontos estreitos do objeto.
 * Devolve [{ plano: { origem, normal }, eixo, valor (mm da ponta de baixo da peça), area (mm²),
 *            razao, abaixo, acima, contornos, avisos, texto }], da melhor para a pior.
 */
export function sugerirCortes(malha, objeto, { aoProgresso = null, max = MAX_SUGESTOES } = {}) {
  const faixas = faixasDoObjeto(malha, objeto);
  if (!faixas.length) return [];
  const caixa = caixaDeObjetos(malha, [objeto]);
  const ds = direcoes(malha, faixas);
  const candidatos = [];
  ds.forEach((dir, k) => {
    if (aoProgresso) aoProgresso(k / ds.length);
    const perfil = perfilDeArea(malha, faixas, dir.normal);
    for (const v of valesDoPerfil(perfil)) {
      // o plano passa pelo meio da peça, na altura do vale
      const n = dir.normal, c = caixa.centro;
      const dc = c[0] * n[0] + c[1] * n[1] + c[2] * n[2];
      const origem = [c[0] + n[0] * (v.h - dc), c[1] + n[1] * (v.h - dc), c[2] + n[2] * (v.h - dc)];
      candidatos.push({ ...v, plano: { origem, normal: [...n] }, eixo: dir.eixo, valor: v.h - perfil.h0 });
    }
  });
  candidatos.sort((a, b) => a.razao - b.razao);
  // o mesmo lugar visto de duas direções parecidas: fica o melhor
  const r = [];
  for (const s of candidatos) {
    const igual = r.some((x) => {
      const nn = Math.abs(x.plano.normal[0] * s.plano.normal[0] + x.plano.normal[1] * s.plano.normal[1] + x.plano.normal[2] * s.plano.normal[2]);
      if (nn < ANGULO_IGUAL) return false;
      const n = x.plano.normal;
      const dist = Math.abs((s.plano.origem[0] - x.plano.origem[0]) * n[0] + (s.plano.origem[1] - x.plano.origem[1]) * n[1] + (s.plano.origem[2] - x.plano.origem[2]) * n[2]);
      return dist < 6;
    });
    if (!igual) r.push(s);
    if (r.length >= max) break;
  }
  // a seção exata de cada uma (contornos, lascas, pedacinhos soltos)
  for (const s of r) {
    const sc = secao(malha, s.plano, { objetos: [objeto] });
    s.area = sc.area;
    s.contornos = sc.contornos;
    s.avisos = avisosDaSecao(sc);
    const onde = s.eixo === 'livre' ? `inclinado, a ${fmt(s.valor)} mm` : `${s.eixo.toUpperCase()} = ${fmt(s.valor)} mm`;
    s.texto = `${onde} · ${fmt(s.area / 100)} cm²${s.contornos > 1 ? ` em ${s.contornos} contornos` : ''} · ${pct(1 - s.razao)} mais estreito`;
  }
  if (aoProgresso) aoProgresso(1);
  return r.map(({ i, h, ...s }) => s);
}

// ---------------------------------------------------------------------------
// separar isto (2.3b)

/** Gira o vetor n em volta do eixo e (unitário) por a radianos. */
function girar(n, e, a) {
  const c = Math.cos(a), s = Math.sin(a), d = n[0] * e[0] + n[1] * e[1] + n[2] * e[2];
  const x = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]];
  return normalizar([n[0] * c + x[0] * s + e[0] * d * (1 - c), n[1] * c + x[1] * s + e[1] * d * (1 - c), n[2] * c + x[2] * s + e[2] * d * (1 - c)]);
}

/**
 * Melhor plano reto para soltar a região marcada (mascara[t] ≠ 0) do resto da peça.
 * viz: vizinhança da malha (selecao.vizinhanca). Devolve {
 *   objeto, plano: { origem, normal } (a região fica do lado +), limite: { ponto },
 *   dentro (fração da região que vai junto), leva (área do resto que vai junto ÷ área da
 *   região), perimetro, area, contornos, avisos, bom (true se o corte reto serve) }
 * ou { erro }.
 */
export function planoParaSeparar(malha, mascara, viz, { aoProgresso = null } = {}) {
  const p = malha.posicoes, idx = malha.indices;
  // o objeto da maior parte da região
  const os = malha.objetos;
  const conta = new Float64Array(os.length);
  for (let i = 0; i < os.length; i++) {
    const o = os[i];
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) if (mascara[t]) conta[i]++;
  }
  let objeto = 0;
  for (let i = 1; i < os.length; i++) if (conta[i] > conta[objeto]) objeto = i;
  if (!conta[objeto]) return { erro: 'Marque a parte que quer separar (pincel, varinha ou laço).' };
  const faixas = faixasDoObjeto(malha, objeto);
  // pintou só o lado da frente (só faces visíveis)? completa o lado de trás
  mascara = completarAtras(malha, faixas, mascara, viz);
  const dentroDe = (t) => mascara[t] !== 0;
  const S = covariancia(malha, faixas, dentroDe);
  const U = covariancia(malha, faixas, (t) => !mascara[t]);
  if (!S || S.area < 1) return { erro: 'A parte marcada é pequena demais para separar.' };
  if (!U || U.area < 0.08 * (S.area + U.area)) return { erro: 'Quase a peça inteira está marcada: marque só a parte que quer soltar.' };
  // borda da região (comprimento e plano que passa por ela)
  let nx = 0, ny = 0, nz = 0, borda = 0;
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      if (!mascara[t]) continue;
      for (let e = 0; e < 3; e++) {
        const w = viz[t * 3 + e];
        if (w >= 0 && mascara[w]) continue;
        const a = idx[t * 3 + e] * 3, b = idx[t * 3 + (e + 1) % 3] * 3;
        nx += (p[a + 1] - p[b + 1]) * (p[a + 2] + p[b + 2]);
        ny += (p[a + 2] - p[b + 2]) * (p[a] + p[b]);
        nz += (p[a] - p[b]) * (p[a + 1] + p[b + 1]);
        borda += Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
      }
    }
  }
  if (!(borda > 0)) return { erro: 'A parte marcada já é uma peça solta (não encosta no resto). Use "Separar partes" no modo Peças ou "Recortar seleção".' };
  // direções candidatas: a da borda, a do comprimento da região, X, Y, Z, e inclinações
  const fora = [S.centro[0] - U.centro[0], S.centro[1] - U.centro[1], S.centro[2] - U.centro[2]];
  const orientar = (n) => (n[0] * fora[0] + n[1] * fora[1] + n[2] * fora[2] < 0 ? n.map((x) => -x) : n);
  const base = [];
  if (Math.hypot(nx, ny, nz) > 1e-9) base.push(orientar(normalizar([nx, ny, nz])));
  base.push(orientar(eixosPrincipais(S.C)[0].vetor));
  const cand = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(orientar);
  for (const n of base) {
    cand.push(n);
    const { u, v } = baseDoPlano(n);
    for (const a of [15, 30]) for (const e of [u, v]) for (const sinal of [1, -1]) cand.push(girar(n, e, (sinal * a * Math.PI) / 180));
  }
  const unicas = [];
  for (const n of cand) if (!unicas.some((m) => m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > 0.999)) unicas.push(n);

  const B = FATIAS;
  let melhor = null;
  unicas.forEach((n, k) => {
    if (aoProgresso) aoProgresso(0.9 * (k / unicas.length));
    const r = avaliarDirecao(malha, faixas, mascara, viz, n, B, S, borda);
    if (r && (!melhor || r.nota < melhor.nota)) melhor = r;
  });
  if (!melhor) return { erro: 'Não achei um plano que passe pela parte marcada.' };
  const { n, h } = melhor;
  // um ponto do contorno escolhido: o pedaço de corte de um triângulo da região mais
  // perto do centro desses pedaços (o corte depois fica só neste contorno)
  // (triângulos da região e os vizinhos dela; se nenhum cruzar, qualquer um da peça)
  const pts = [], todos = [];
  const vizMarcado = (t, e) => { const w = viz[t * 3 + e]; return w >= 0 && mascara[w] !== 0; };
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      const perto = mascara[t] || vizMarcado(t, 0) || vizMarcado(t, 1) || vizMarcado(t, 2);
      const q = [];
      for (let e = 0; e < 3; e++) {
        const a = idx[t * 3 + e], b = idx[t * 3 + (e + 1) % 3];
        const da = p[a * 3] * n[0] + p[a * 3 + 1] * n[1] + p[a * 3 + 2] * n[2] - h;
        const db = p[b * 3] * n[0] + p[b * 3 + 1] * n[1] + p[b * 3 + 2] * n[2] - h;
        if ((da > 0) === (db > 0)) continue;
        const tt = da / (da - db);
        q.push([p[a * 3] + (p[b * 3] - p[a * 3]) * tt, p[a * 3 + 1] + (p[b * 3 + 1] - p[a * 3 + 1]) * tt, p[a * 3 + 2] + (p[b * 3 + 2] - p[a * 3 + 2]) * tt]);
      }
      if (q.length === 2) (perto ? pts : todos).push([(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2, (q[0][2] + q[1][2]) / 2]);
    }
  }
  if (!pts.length) pts.push(...todos);
  if (!pts.length) return { erro: 'Não achei um plano que passe pela parte marcada.' };
  const cm = pts.reduce((s, x) => [s[0] + x[0] / pts.length, s[1] + x[1] / pts.length, s[2] + x[2] / pts.length], [0, 0, 0]);
  let ponto = pts[0], dm = Infinity;
  for (const x of pts) { const dd = Math.hypot(x[0] - cm[0], x[1] - cm[1], x[2] - cm[2]); if (dd < dm) { dm = dd; ponto = x; } }
  const plano = { origem: ponto, normal: [...n] };
  const sc = secao(malha, plano, { objetos: [objeto], perto: ponto });
  const avisos = avisosDaSecao(sc).filter((a) => !/fina/.test(a));
  const dentro = 1 - melhor.errS, leva = melhor.errU;
  if (melhor.errS > 0.1) avisos.push(`O corte reto deixa ${pct(melhor.errS)} da parte marcada no resto da peça.`);
  if (leva > 0.1) avisos.push(`O corte reto leva junto um pedaço que não estava marcado (${pct(Math.min(leva, 9.99))} do tamanho da parte marcada).`);
  const bom = melhor.errS + melhor.errU <= 0.35;
  if (aoProgresso) aoProgresso(1);
  return { objeto, plano, limite: { ponto }, dentro, leva, perimetro: melhor.P, area: sc.area, contornos: sc.contornos, avisos, bom };
}

/**
 * A pessoa pinta o que vê: num braço, só a frente fica marcada. Para achar o corte, a
 * região é completada pelo lado de trás: a caixa da região (nos eixos dela) cresce para
 * trás (contra a normal média da região) e os triângulos dentro dela, ligados à região
 * pela pele, entram também. Se a região já dá a volta (normal média fraca), fica igual.
 * Devolve uma máscara nova (a seleção da pessoa não muda).
 */
export function completarAtras(malha, faixas, mascara, viz) {
  const p = malha.posicoes, idx = malha.indices;
  let mx = 0, my = 0, mz = 0, W = 0;
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      if (!mascara[t]) continue;
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      mx += nx / 2; my += ny / 2; mz += nz / 2; W += Math.hypot(nx, ny, nz) / 2;
    }
  }
  if (!(W > 0)) return mascara;
  const forca = Math.hypot(mx, my, mz) / W; // 1 = tudo virado para o mesmo lado; 0 = dá a volta
  if (forca < 0.3) return mascara;
  const m = [mx / (forca * W), my / (forca * W), mz / (forca * W)];
  const cov = covariancia(malha, faixas, (t) => mascara[t] !== 0);
  if (!cov) return mascara;
  const eixos = eixosPrincipais(cov.C).map((e) => e.vetor);
  // caixa da região nos eixos dela
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      if (!mascara[t]) continue;
      for (let e = 0; e < 3; e++) {
        const v = idx[t * 3 + e] * 3;
        for (let k = 0; k < 3; k++) {
          const x = p[v] * eixos[k][0] + p[v + 1] * eixos[k][1] + p[v + 2] * eixos[k][2];
          if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x;
        }
      }
    }
  }
  const tam = [0, 1, 2].map((k) => hi[k] - lo[k]);
  // cresce para trás: tanto quanto a região tem de fundo, e pelo menos a largura menor dela
  const largura = Math.min(...[0, 1, 2].map((k) => (Math.abs(eixos[k][0] * m[0] + eixos[k][1] * m[1] + eixos[k][2] * m[2]) > 0.7 ? Infinity : tam[k])));
  for (let k = 0; k < 3; k++) {
    const folga = 0.1 * tam[k] + 1;
    lo[k] -= folga; hi[k] += folga;
    const d = eixos[k][0] * m[0] + eixos[k][1] * m[1] + eixos[k][2] * m[2]; // a frente fica do lado +d
    const fundo = Math.max(tam[k], Number.isFinite(largura) ? largura : 0) * Math.abs(d);
    if (d > 0.3) lo[k] -= fundo; else if (d < -0.3) hi[k] += fundo;
  }
  const dentroDaCaixa = (t) => {
    for (let e = 0; e < 3; e++) {
      const v = idx[t * 3 + e] * 3;
      for (let k = 0; k < 3; k++) {
        const x = p[v] * eixos[k][0] + p[v + 1] * eixos[k][1] + p[v + 2] * eixos[k][2];
        if (x < lo[k] || x > hi[k]) return false;
      }
    }
    return true;
  };
  const nova = mascara.slice();
  const fila = [];
  for (const f of faixas) for (let t = f.t0; t < f.t1; t++) if (mascara[t]) fila.push(t);
  while (fila.length) {
    const t = fila.pop();
    for (let e = 0; e < 3; e++) {
      const w = viz[t * 3 + e];
      if (w < 0 || nova[w] || !dentroDaCaixa(w)) continue;
      nova[w] = 255;
      fila.push(w);
    }
  }
  return nova;
}

/** Melhor altura numa direção: { n, h, nota, errS, errU, P } ou null. */
function avaliarDirecao(malha, faixas, mascara, viz, n, B, S, borda) {
  const p = malha.posicoes, idx = malha.indices;
  const d = (v) => p[v * 3] * n[0] + p[v * 3 + 1] * n[1] + p[v * 3 + 2] * n[2];
  const { u, v } = baseDoPlano(n);
  // "sombra" da região no plano (o resto só conta se estiver perto dela)
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, lo = Infinity, hi = -Infinity;
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      for (let e = 0; e < 3; e++) { const x = d(idx[t * 3 + e]); if (x < lo) lo = x; if (x > hi) hi = x; }
      if (!mascara[t]) continue;
      for (let e = 0; e < 3; e++) {
        const a = idx[t * 3 + e] * 3;
        const pu = p[a] * u[0] + p[a + 1] * u[1] + p[a + 2] * u[2], pv = p[a] * v[0] + p[a + 1] * v[1] + p[a + 2] * v[2];
        if (pu < u0) u0 = pu; if (pu > u1) u1 = pu; if (pv < v0) v0 = pv; if (pv > v1) v1 = pv;
      }
    }
  }
  if (!(hi > lo)) return null;
  const mu = 0.15 * (u1 - u0) + 2, mv = 0.15 * (v1 - v0) + 2;
  u0 -= mu; u1 += mu; v0 -= mv; v1 += mv;
  const passo = (hi - lo) / B;
  const areaS = new Float64Array(B + 1), areaU = new Float64Array(B + 1), per = new Float64Array(B + 1);
  const bordaU = new Float64Array(B + 1); // borda da região: o vizinho de fora, pela altura dele
  let sLo = Infinity, sHi = -Infinity, hBorda = 0, lBorda = 0;
  for (const f of faixas) {
    for (let t = f.t0; t < f.t1; t++) {
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      const sel = mascara[t] !== 0;
      const cx = (p[a * 3] + p[b * 3] + p[c * 3]) / 3, cy = (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3, cz = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3;
      if (!sel) {
        const cu = cx * u[0] + cy * u[1] + cz * u[2], cv = cx * v[0] + cy * v[1] + cz * v[2];
        if (cu < u0 || cu > u1 || cv < v0 || cv > v1) continue; // longe da região
      }
      const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
      const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
      const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      const hc = cx * n[0] + cy * n[1] + cz * n[2];
      const bin = Math.min(B, Math.max(0, Math.floor((hc - lo) / passo)));
      (sel ? areaS : areaU)[bin] += ar;
      if (sel) {
        if (hc < sLo) sLo = hc;
        if (hc > sHi) sHi = hc;
        for (let e = 0; e < 3; e++) {
          const w = viz[t * 3 + e];
          if (w < 0 || mascara[w]) continue;
          const x = idx[t * 3 + e] * 3, y = idx[t * 3 + (e + 1) % 3] * 3;
          const hw = (d(idx[w * 3]) + d(idx[w * 3 + 1]) + d(idx[w * 3 + 2])) / 3;
          const lb = Math.hypot(p[y] - p[x], p[y + 1] - p[x + 1], p[y + 2] - p[x + 2]);
          bordaU[Math.min(B, Math.max(0, Math.floor((hw - lo) / passo)))] += lb;
          hBorda += lb * (d(idx[t * 3 + e]) + d(idx[t * 3 + (e + 1) % 3])) / 2;
          lBorda += lb;
        }
      }
      // perímetro da seção nos planos que cortam o triângulo
      const da = d(a), db = d(b), dc = d(c);
      const mn = Math.min(da, db, dc), mx = Math.max(da, db, dc);
      const i0 = Math.max(1, Math.ceil((mn - lo) / passo - 1e-9)), i1 = Math.min(B - 1, Math.floor((mx - lo) / passo + 1e-9));
      const V = [a, b, c], D = [da, db, dc];
      for (let i = i0; i <= i1; i++) {
        const hh = lo + i * passo;
        const q = [];
        for (let e = 0; e < 3; e++) {
          const r = (e + 1) % 3;
          if ((D[e] > hh) === (D[r] > hh)) continue;
          const tt = (hh - D[e]) / (D[r] - D[e]);
          q.push(p[V[e] * 3] + (p[V[r] * 3] - p[V[e] * 3]) * tt, p[V[e] * 3 + 1] + (p[V[r] * 3 + 1] - p[V[e] * 3 + 1]) * tt, p[V[e] * 3 + 2] + (p[V[r] * 3 + 2] - p[V[e] * 3 + 2]) * tt);
        }
        if (q.length === 6) per[i] += Math.hypot(q[3] - q[0], q[4] - q[1], q[5] - q[2]);
      }
    }
  }
  // errS(i): região abaixo do plano i; errU(i): resto (perto) acima do plano i
  const abaixoS = new Float64Array(B + 2), acimaU = new Float64Array(B + 2);
  for (let i = 1; i <= B + 1; i++) abaixoS[i] = abaixoS[i - 1] + areaS[i - 1];
  for (let i = B; i >= 0; i--) acimaU[i] = acimaU[i + 1] + areaU[i];
  // errB(i): borda cujo vizinho de fora fica bem acima do plano (o plano não passa pela
  // borda: está de lado ou longe dela). "Bem acima" = mais que 1/4 da região (até 10 mm).
  const margem = Math.min(10, 0.25 * Math.max(0, sHi - sLo));
  const acimaB = new Float64Array(B + 2);
  for (let i = B; i >= 0; i--) acimaB[i] = acimaB[i + 1] + bordaU[i];
  let melhor = null;
  for (let i = 1; i < B; i++) {
    if (!(per[i] > 0)) continue;
    const errS = abaixoS[i] / S.area, errU = acimaU[i] / S.area;
    const k = Math.min(B + 1, Math.max(0, Math.ceil((lo + i * passo + margem - lo) / passo)));
    const errB = acimaB[k] / borda;
    // empate: o plano mais perto da borda marcada
    const perto = lBorda > 0 ? Math.abs(lo + i * passo - hBorda / lBorda) / (sHi - sLo + 1) : 0;
    const nota = 3 * (errS + errU + errB) + per[i] / borda + 0.05 * perto;
    if (!melhor || nota < melhor.nota) melhor = { n, h: lo + i * passo, nota, errS, errU, P: per[i] };
  }
  return melhor;
}
