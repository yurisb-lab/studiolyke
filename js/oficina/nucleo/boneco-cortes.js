// Dividir boneco (7.1a): a parte leve, que a página usa para refazer a prévia na hora em que
// um corte é movido, inclinado, ligado ou desligado (sem voltar ao worker).

import { baseDoPlano } from './membrana.js';
import { eixosPrincipais } from './sugestoes.js';
import { prepararGrade, centroDaCelula, celulaPerto, fatiaEm, ladoDaPonta } from './esqueleto.js';

export { prepararGrade };

/** Largura mínima da emenda para o menor pino: 3 mm, a folga e 1,2 mm de parede de cada lado. */
export const LARGURA_PINO = 5.7;
/** E para o pino de filamento de 1,75 mm (7.1c). */
export const LARGURA_FIO = 4.5;
export const LARGURA_BOLA = 11; // mm: pescoço que aceita a bola de 8 mm (7.1d)
export const LARGURA_BOLA_MEMBRO = 8.5; // mm: braço que aceita a bola de 5 mm (7.5)
export const LARGURA_DOBRADICA = 7; // mm

/** Um ponto do plano dentro da peça: a célula da fatia mais perto do meio dela. */
function pontoDaFatia(g, f, { origem, normal }) {
  let q = null, dm = Infinity;
  for (const i of f.celulas) {
    const c = centroDaCelula(g, i), d = (c[0] - f.centro[0]) ** 2 + (c[1] - f.centro[1]) ** 2 + (c[2] - f.centro[2]) ** 2;
    if (d < dm) { dm = d; q = c; }
  }
  const k = [0, 1, 2].reduce((a, e) => a + (q[e] - origem[e]) * normal[e], 0);
  return q.map((x, e) => x - k * normal[e]);
}

const NORMAL_EM_PE = 0.7; // junta mais deitada que isto (perna, pescoço): a referência é o Y, não o Z

/**
 * Para onde olha o lado chato dos pinos de uma junta (7.1c), no plano do corte. No lado
 * esquerdo, para cima (ou para trás, na perna); no direito, um quarto de volta a mais: a
 * parte trocada de lado só entraria torta. par: a normal da mesma junta do outro lado.
 */
export function direcaoDoChato(n, lado = 0, par = null) {
  const emPe = par ? (Math.abs(n[2]) + Math.abs(par[2])) / 2 : Math.abs(n[2]);
  const ref = emPe > NORMAL_EM_PE ? [0, 1, 0] : [0, 0, 1], k = ref.reduce((s, x, e) => s + x * n[e], 0);
  let t = ref.map((x, e) => x - k * n[e]);
  const l = Math.hypot(...t) || 1;
  t = t.map((x) => x / l);
  return lado < 0 ? [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]] : t;
}

/** Para onde a dobradiça desta parte fecha, se ninguém escolheu: 'frente', 'tras' ou 'dois'. */
export const dobraDoTipo = (tipo) => (tipo === 'canela' ? 'tras' : tipo === 'perna' || tipo === 'quadril' ? 'dois' : 'frente');

/** O que a dobradiça precisa na receita (7.5): dobra (direção), dois e entrada (o lado de dentro). */
function receitaDaDobra(c, lateral, costas) {
  const s = costas ? -1 : 1, frente = [lateral[1] * s, -lateral[0] * s, 0], jeito = c.dobra || dobraDoTipo(c.tipo);
  const noPlano = (q) => { const k = q.reduce((a, x, e) => a + x * c.normal[e], 0); return q.map((x, e) => x - k * c.normal[e]); };
  let d = noPlano(frente);
  if (Math.hypot(...d) < 0.35) d = noPlano([0, 0, 1]); // (o braço já aponta para a frente: dobra para cima)
  if (jeito === 'tras') d = d.map((x) => -x);
  const l = Math.hypot(...d) || 1, r3 = (v) => v.map((x) => Math.round(x * 1e3) / 1e3 + 0);
  return { dobra: r3(d.map((x) => x / l)), ...(jeito === 'dois' ? { dois: true } : {}), ...(c.lado ? { entrada: r3(lateral.map((x) => x * -c.lado * s)) } : {}) };
}

/**
 * A receita do corte (7.1b) com as partes ligadas que soltam: a maior primeiro. Nomes
 * repetidos ganham número. Cada corte leva a direção do lado chato dos pinos e, nas partes
 * que têm par, a letra do lado (lateral e costas: de que lado está a frente, para as dobradiças da 7.5) ('E' ou 'D'), para gravar com o número (7.1c). fora: os nomes das ligadas que um corte reto não solta.
 */
export function receitaDoBoneco({ objeto, nome, corpo, cortes, rep, reserva = 1, numeros = true, lateral = [1, 0, 0], costas = false }) {
  const ligados = cortes.filter((c) => c.ligado), usados = new Map([[corpo, 1]]);
  const soltam = ligados.filter((c) => rep.cortes.get(c.id).solta).sort((a, b) => rep.cortes.get(b.id).volume - rep.cortes.get(a.id).volume);
  const r3 = (v) => v.map((x) => Math.round(x * 1e3) / 1e3);
  const planos = soltam.map((c) => {
    const n = (usados.get(c.nome) || 0) + 1;
    usados.set(c.nome, n);
    const par = c.lado ? soltam.find((x) => x.tipo === c.tipo && x.lado === -c.lado) : null;
    return { origem: r3(c.origem), normal: c.normal.map((x) => Math.round(x * 1e6) / 1e6), ponto: r3(rep.cortes.get(c.id).dentro), nome: n > 1 ? `${c.nome} ${n}` : c.nome, conector: c.conector || 'auto', chato: r3(direcaoDoChato(c.normal, c.lado, par && par.normal)), ...(c.lado ? { lado: c.lado > 0 ? 'E' : 'D' } : {}), ...(c.conector === 'dobradica' ? receitaDaDobra(c, lateral, costas) : {}) };
  });
  return {
    params: { planos, objetos: [objeto], posicao: 'deitada', biscoito: null, pino: null, boneco: { corpo, reserva, fio: true }, caber: { deitadas: false, numeros, jeitos: [] }, nome: `"${nome}" em ${planos.length + 1} partes (boneco)` },
    fora: ligados.filter((c) => !soltam.includes(c)).map((c) => c.nome),
  };
}

/**
 * Reparte a peça pelos cortes ligados. g: prepararGrade(grade). Devolve { numero: Uint8Array
 * por célula (1 = tronco, 2… = na ordem de "partes"), partes: [{ numero, corte (id ou null),
 * volume (fração), centro }], cortes: Map id → { solta, area (mm²), largura (mm, a menor),
 * centro, lado (mm, do quadro do plano) } }, noCorte: as células na fatia de cada corte }.
 */
export function repartir(g, tronco, cortes) {
  const numero = new Uint8Array(g.N).fill(1), info = new Map(), ligados = [];
  for (const c of cortes) {
    const perto = celulaPerto(g, c.origem), f = fatiaEm(g, c.origem, c.normal, perto) || fatiaEm(g, centroDaCelula(g, perto), c.normal, perto);
    const l = f && ladoDaPonta(g, f, c.origem, c.normal, c.ponta, tronco);
    const m = f ? medirFatia(g, f, c.normal) : { largura: 0, lado: 10 };
    info.set(c.id, { solta: !!l, area: f ? f.area : 0, centro: f ? f.centro : c.origem, dentro: f ? pontoDaFatia(g, f, c) : c.origem, volume: l ? l.volume : 0, ...m });
    if (l && c.ligado) ligados.push({ c, l, f });
  }
  // o maior primeiro: a mão fica por cima do braço
  ligados.sort((a, b) => b.l.volume - a.l.volume);
  const ordem = cortes.filter((c) => ligados.some((x) => x.c === c)), num = new Map(ordem.map((c, i) => [c.id, i + 2]));
  const noCorte = new Map(); // células da fatia de cada corte: o número de cada lado do plano
  for (const { c, l, f } of ligados) {
    const n = num.get(c.id);
    for (const i of f.celulas) noCorte.set(i, { origem: c.origem, normal: c.normal, dentro: n, fora: numero[i] });
    for (let i = 0; i < g.N; i++) if (l.lado[i]) numero[i] = n;
  }
  const partes = [{ numero: 1, corte: null }, ...ordem.map((c) => ({ numero: num.get(c.id), corte: c.id }))];
  // o rótulo fica no miolo da parte: a célula dela mais perto do centro
  const soma = partes.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < g.N; i++) { const s = soma[numero[i] - 1], c = centroDaCelula(g, i); s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; s[3]++; }
  partes.forEach((p, k) => { const s = soma[k]; p.volume = s[3] / g.N; p.centro = s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : null; });
  return { numero, noCorte, partes, cortes: info };
}

/** A menor largura da seção e o lado do quadro que a cobre (mm). */
function medirFatia(g, f, normal) {
  const { u, v } = baseDoPlano(normal), D = [], M = 12;
  for (let a = 0; a < M; a++) { const t = (Math.PI * a) / M; D.push([0, 1, 2].map((e) => Math.cos(t) * u[e] + Math.sin(t) * v[e])); }
  const lo = new Float64Array(M).fill(Infinity), hi = new Float64Array(M).fill(-Infinity);
  for (const i of f.celulas) {
    const c = centroDaCelula(g, i);
    for (let a = 0; a < M; a++) { const x = c[0] * D[a][0] + c[1] * D[a][1] + c[2] * D[a][2]; if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; }
  }
  const w = Array.from(lo, (x, a) => hi[a] - x);
  return { largura: Math.min(...w), lado: 1.35 * Math.max(...w) + 2 * g.h };
}

/** A célula de cada triângulo da tela (ou −1): [{ faixa, celulas: Int32Array }]. Vale enquanto a tela não muda. */
export function celulasDosTriangulos(g, p, idx, faixas) {
  const { o, h, nx, ny, nz, nxy, id } = g;
  return faixas.map((f) => {
    const r = new Int32Array(f.t1 - f.t0).fill(-1);
    for (let t = f.t0; t < f.t1; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const i = Math.floor(((p[a] + p[b] + p[c]) / 3 - o[0]) / h), j = Math.floor(((p[a + 1] + p[b + 1] + p[c + 1]) / 3 - o[1]) / h), k = Math.floor(((p[a + 2] + p[b + 2] + p[c + 2]) / 3 - o[2]) / h);
      let melhor = -1, dm = Infinity;
      for (let dk = -1; dk <= 1 && dm; dk++) for (let dj = -1; dj <= 1 && dm; dj++) for (let di = -1; di <= 1; di++) {
        const x = i + di, y = j + dj, z = k + dk;
        if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
        const q = id[x + nx * y + nxy * z], d = di * di + dj * dj + dk * dk;
        if (q >= 0 && d < dm) { dm = d; melhor = q; if (!d) break; }
      }
      r[t - f.t0] = melhor;
    }
    return { faixa: f, celulas: r };
  });
}

/** Os triângulos de cada parte, para pintar: Map número → Float32Array (9 por triângulo). */
export function triangulosDasPartes(rep, donos, p, idx) {
  const conta = new Map(), quem = [];
  for (const { faixa, celulas } of donos) {
    const q = new Uint8Array(celulas.length);
    for (let t = 0; t < celulas.length; t++) {
      const i = celulas[t];
      if (i < 0) continue;
      const c = rep.noCorte.get(i);
      let n = rep.numero[i];
      if (c) { // na fatia do corte: o lado certo é o do meio do triângulo
        let d = 0;
        for (let v = 0; v < 3; v++) { const a = idx[(faixa.t0 + t) * 3 + v] * 3; for (let e = 0; e < 3; e++) d += (p[a + e] - c.origem[e]) * c.normal[e]; }
        n = d > 0 ? c.dentro : c.fora;
      }
      q[t] = n;
      conta.set(n, (conta.get(n) || 0) + 1);
    }
    quem.push(q);
  }
  const r = new Map([...conta].map(([n, k]) => [n, new Float32Array(k * 9)])), em = new Map([...conta.keys()].map((n) => [n, 0]));
  donos.forEach(({ faixa }, k) => {
    const q = quem[k];
    for (let t = 0; t < q.length; t++) {
      if (!q[t]) continue;
      const l = r.get(q[t]);
      let w = em.get(q[t]);
      for (let v = 0; v < 3; v++) { const a = idx[(faixa.t0 + t) * 3 + v] * 3; l[w++] = p[a]; l[w++] = p[a + 1]; l[w++] = p[a + 2]; }
      em.set(q[t], w);
    }
  });
  return r;
}

const girar = (n, e, a) => { // gira n em volta do eixo unitário e
  const c = Math.cos(a), s = Math.sin(a), d = (n[0] * e[0] + n[1] * e[1] + n[2] * e[2]) * (1 - c);
  const x = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]];
  return [0, 1, 2].map((k) => n[k] * c + x[k] * s + e[k] * d);
};

/**
 * O plano de um corte com os ajustes da pessoa: mover (mm, + = para a ponta) e inclinar
 * (graus, vistos de frente e de lado). base: { origem, normal } achado; lateral: a direção
 * para a esquerda do boneco.
 */
export function planoAjustado(base, { mover = 0, frente = 0, lado = 0 } = {}, lateral = [1, 0, 0]) {
  const n = base.normal, frontal = [-lateral[1], lateral[0], 0], rad = Math.PI / 180;
  // girar em volta de um eixo paralelo ao corte não muda nada: aí vale o eixo em pé
  const eixo = (e) => (Math.abs(n[0] * e[0] + n[1] * e[1] + n[2] * e[2]) > 0.9 ? [0, 0, 1] : e);
  let m = [...n];
  if (frente) m = girar(m, eixo(frontal), frente * rad);
  if (lado) m = girar(m, eixo(lateral), lado * rad);
  return { origem: base.origem.map((x, e) => x + n[e] * mover), normal: m };
}

/** O corte passa por mais de uma cor pintada? cores: (triângulo) → cor. */
export function pinturaNoCorte(malha, faixas, plano, centro, lado, cores) {
  const p = malha.posicoes, idx = malha.indices, { origem: o, normal: n } = plano, r2 = (lado * 0.5) ** 2, vistas = new Set();
  const off = o[0] * n[0] + o[1] * n[1] + o[2] * n[2];
  for (const f of faixas) for (let t = f.t0; t < f.t1; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const da = p[a] * n[0] + p[a + 1] * n[1] + p[a + 2] * n[2] - off, db = p[b] * n[0] + p[b + 1] * n[1] + p[b + 2] * n[2] - off, dc = p[c] * n[0] + p[c + 1] * n[1] + p[c + 2] * n[2] - off;
    if ((da > 0 && db > 0 && dc > 0) || (da < 0 && db < 0 && dc < 0)) continue;
    if ((p[a] - centro[0]) ** 2 + (p[a + 1] - centro[1]) ** 2 + (p[a + 2] - centro[2]) ** 2 > r2) continue;
    const k = cores(t);
    if (k < 0) return true; // um triângulo com várias cores
    vistas.add(k);
    if (vistas.size > 1) return true;
  }
  return false;
}

/**
 * O plano que passa pela beira da região marcada, pela grade: para a marca que é uma casca
 * inteira entrando no corpo (o "Separar isto" segue as bordas da malha e ali não há borda).
 * mascara: triângulos marcados; faixas: os do boneco. Devolve { origem, normal } ou null.
 */
export function planoDaMarca(g, p, idx, faixas, mascara) {
  const lado = new Uint8Array(g.N); // 1 = só marcado, 2 = só do resto, 3 = os dois
  for (const f of faixas) for (let t = f.t0; t < f.t1; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, v = mascara[t] ? 1 : 2;
    let maior = 0;
    for (let e = 0; e < 3; e++) maior = Math.max(maior, Math.abs(p[a + e] - p[b + e]), Math.abs(p[a + e] - p[c + e]), Math.abs(p[b + e] - p[c + e]));
    const k = Math.max(1, Math.ceil(maior / (0.7 * g.h)));
    for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
      const x = [0, 1, 2].map((e) => Math.floor((p[a + e] + ((p[b + e] - p[a + e]) * i + (p[c + e] - p[a + e]) * j) / k - g.o[e]) / g.h));
      const q = g.id[x[0] + g.nx * x[1] + g.nxy * x[2]];
      if (q >= 0) lado[q] |= v;
    }
  }
  const beira = [], meio = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < g.N; i++) {
    if (!(lado[i] & 1)) continue;
    const c = centroDaCelula(g, i);
    for (let e = 0; e < 3; e++) meio[e] += c[e];
    n++;
    if (lado[i] === 3 || g.desl.some((d) => { const j = g.id[g.cel[i] + d]; return j >= 0 && lado[j] === 2; })) beira.push(c);
  }
  if (beira.length < 6) return null;
  const o = [0, 1, 2].map((e) => beira.reduce((s, c) => s + c[e], 0) / beira.length), C = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]].map(([a, b]) => beira.reduce((s, c) => s + (c[a] - o[a]) * (c[b] - o[b]), 0) / beira.length);
  let normal = eixosPrincipais(C)[2].vetor;
  if ([0, 1, 2].reduce((s, e) => s + (meio[e] / n - o[e]) * normal[e], 0) < 0) normal = normal.map((x) => -x);
  return { origem: o, normal: [...normal] };
}
