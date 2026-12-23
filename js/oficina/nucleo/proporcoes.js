// Proporções e pose (blocos 7.2a e 7.2b), escrito do zero: muda o tamanho ou gira cada parte
// do boneco sem cortar. Só as posições dos pontos mudam: os triângulos, as cores e as partes
// ficam iguais, e uma malha fechada continua fechada.
//
// Cada junta (o corte achado pelo Dividir boneco) ganha um peso em cada célula da grade: 0 no
// corpo, 1 na parte, e uma passagem lisa logo depois do corte (a conta do calor: cada célula
// é a média das vizinhas). O ponto da malha pega o peso das células em volta dele, e anda
// "peso" do caminho até onde a parte inteira iria. A mão é feita antes do braço, e vai junto.

import { fatiaEm, ladoDaPonta, celulaPerto, centroDaCelula, ondas, fundura } from './esqueleto.js';
import { IMPRESSORA } from '../../config.js';

export const PCT_MIN = 25, PCT_MAX = 300;
export const GIRO_MAX = 60; // graus: mais que isso amassa qualquer junta
export const JEITOS = Object.freeze({ tudo: 'Tamanho todo', comprimento: 'Só comprimento', grossura: 'Só grossura' });
const PAREDE_MIN = 1.2; // mm
const FAIXA = 1.3; // comprimento da passagem, em raios da junta
const EM_PE = Math.cos(Math.PI / 6); // até 30° do prumo, a parte conta como em pé

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unir = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const liso = (u) => u * u * (3 - 2 * u);

/** O ajuste de uma parte muda alguma coisa? */
export const temAjuste = (a) => !!a && (Math.abs((a.pct ?? 100) - 100) > 0.05 || (a.giro || []).some((x) => Math.abs(x) > 0.05));

/**
 * As juntas de um boneco. g: prepararGrade(grade); cortes: [{ id, tipo, lado, origem, normal,
 * ponta (célula) }]. Devolve Map id → { solta, peso (Float32Array por célula), meio (pivô, mm),
 * eixo (do corpo para a ponta), fora (para onde ela pode crescer sem entrar no corpo), raio,
 * faixa (mm), volume (fração), lado } (sem solta: a parte está colada no corpo).
 */
export function prepararJuntas(g, tronco, cortes, lateral = [1, 0, 0]) {
  const juntas = new Map();
  for (const c of cortes) {
    const perto = celulaPerto(g, c.origem), f = fatiaEm(g, c.origem, c.normal, perto) || fatiaEm(g, centroDaCelula(g, perto), c.normal, perto);
    const l = f && ladoDaPonta(g, f, c.origem, c.normal, c.ponta, tronco);
    juntas.set(c.id, l ? juntaDe(g, f, l, c, lateral) : { solta: false });
  }
  // os dois pés têm de continuar na mesma altura: as juntas do par crescem do mesmo lugar em Z
  for (const tipo of ['perna', 'pe']) {
    const par = [...juntas.values()].filter((j) => j.solta && j.tipo === tipo && j.lado);
    if (par.length !== 2 || Math.abs(par[0].meio[2] - par[1].meio[2]) > Math.max(par[0].faixa, par[1].faixa)) continue;
    for (const onde of ['meio', 'encosto']) { const z = (par[0][onde][2] + par[1][onde][2]) / 2; for (const j of par) j[onde][2] = z; }
  }
  return juntas;
}

function juntaDe(g, fatia, { lado, volume }, c, lateral) {
  const { N, cel, id, nx, nxy, h } = g, seis = [1, -1, nx, -nx, nxy, -nxy];
  const D = ondas(g, fatia.celulas), raio = Math.sqrt(fatia.area / Math.PI);
  let longe = 0;
  for (let i = 0; i < N; i++) if (lado[i] && Number.isFinite(D[i]) && D[i] > longe) longe = D[i];
  const faixa = Math.min(Math.max(4, (FAIXA * raio) / h), Math.max(2, 0.6 * longe)); // em células
  // o peso: 0 na fatia e no corpo, 1 depois da faixa, e no meio a média das vizinhas
  const u = new Float32Array(N), meio = [];
  for (const i of fatia.celulas) lado[i] = 2;
  for (let i = 0; i < N; i++) if (lado[i] === 1) { u[i] = Math.min(1, D[i] / faixa); if (u[i] < 1) meio.push(i); }
  for (let volta = 0; volta < 60; volta++) {
    for (const i of meio) {
      let s = 0, n = 0;
      for (const d of seis) { const j = id[cel[i] + d]; if (j >= 0) { s += u[j]; n++; } }
      if (n) u[i] += 1.5 * (s / n - u[i]);
      u[i] = u[i] < 0 ? 0 : u[i] > 1 ? 1 : u[i];
    }
  }
  const pivo = [0, 0, 0], centro = [0, 0, 0];
  let nP = 0, nC = 0;
  for (let i = 0; i < N; i++) {
    if (lado[i] !== 1) { u[i] = 0; continue; }
    const p = centroDaCelula(g, i);
    if (u[i] > 0.35 && u[i] < 0.65) { nP++; for (let e = 0; e < 3; e++) pivo[e] += p[e]; }
    if (u[i] >= 0.5) { nC++; for (let e = 0; e < 3; e++) centro[e] += p[e]; }
  }
  for (let e = 0; e < 3; e++) { pivo[e] = nP ? pivo[e] / nP : fatia.centro[e] + (c.normal[e] * faixa * h) / 2; centro[e] = nC ? centro[e] / nC : pivo[e] + c.normal[e]; }
  let eixo = unir([0, 1, 2].map((e) => centro[e] - pivo[e]));
  if (c.tipo === 'cabeca' || Math.abs(eixo[2]) > EM_PE) eixo = [0, 0, Math.sign(eixo[2]) || 1];
  // cresce para fora: o lado de dentro do braço e da perna, e o queixo, ficam onde estão
  const fora = c.lado ? lateral.map((x) => x * c.lado) : [...c.normal];
  let dentro = Infinity;
  for (let i = 0; i < N; i++) if (u[i] >= 0.5) { const x = dot(centroDaCelula(g, i), fora); if (x < dentro) dentro = x; }
  const recuo = Math.max(-1.5 * Math.max(raio, 0.5 * faixa * h), Math.min(0, dentro - h / 2 - dot(pivo, fora)));
  const peso = new Float32Array(N);
  for (let i = 0; i < N; i++) peso[i] = liso(u[i]);
  return { solta: true, peso, meio: pivo, encosto: pivo.map((x, e) => x + fora[e] * recuo), eixo, fora, raio, faixa: faixa * h, centro, volume, lado: c.lado || 0, tipo: c.tipo };
}

/** Matriz (linhas) da mudança de tamanho. */
function escalaDe(pct, jeito, a) {
  const f = pct / 100, ao = jeito === 'grossura' ? 1 : f, de = jeito === 'comprimento' ? 1 : f; // ao longo e de través
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? de : 0) + (ao - de) * a[i] * a[j]));
}

const vezes = (M, v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];
function rodar(eixo, rad) {
  const [x, y, z] = eixo, c = Math.cos(rad), s = Math.sin(rad), t = 1 - c;
  return [[t * x * x + c, t * x * y - s * z, t * x * z + s * y], [t * x * y + s * z, t * y * y + c, t * y * z - s * x], [t * x * z - s * y, t * y * z + s * x, t * z * z + c]];
}
const mult = (A, B) => A.map((l) => [0, 1, 2].map((j) => l[0] * B[0][j] + l[1] * B[1][j] + l[2] * B[2][j]));

/**
 * Os três giros de uma parte, em graus: [frente, abrir, torcer]. frente: a ponta vai para a
 * frente (−Y, ou a cabeça olha para baixo); abrir: afasta do corpo (a cabeça deita para a
 * esquerda dele); torcer: em volta do próprio eixo. Devolve { eixo, rad } de um giro só.
 */
export function giroDe(j, giro, lateral) {
  const g = (giro || [0, 0, 0]).map((x) => (Math.max(-GIRO_MAX, Math.min(GIRO_MAX, Number(x) || 0)) * Math.PI) / 180);
  if (!g.some((x) => x)) return null;
  const cima = [0, 0, 1], frente = unir(cruz(cima, lateral).map((x) => -x)); // para onde ele olha
  // o eixo de cada giro é o que leva a ponta para a direção pedida
  const para = (d) => { const k = cruz(j.eixo, d), l = Math.hypot(...k); return l > 0.2 ? k.map((x) => x / l) : null; };
  const abrirPara = j.lado ? (j.eixo[2] < -0.3 ? lateral.map((x) => x * j.lado) : cima) : lateral;
  let R = rodar(j.eixo, g[2] * (j.lado || 1));
  const e1 = para(abrirPara), e0 = para(frente) || lateral;
  if (e1) R = mult(rodar(e1, g[1]), R);
  R = mult(rodar(e0, g[0]), R);
  // de volta para um eixo e um ângulo, para girar aos poucos na passagem
  const rad = Math.acos(Math.max(-1, Math.min(1, (R[0][0] + R[1][1] + R[2][2] - 1) / 2)));
  if (rad < 1e-6) return null;
  return { eixo: unir([R[2][1] - R[1][2], R[0][2] - R[2][0], R[1][0] - R[0][1]]), rad };
}

/**
 * Prepara a mudança. ajustes: Map id → { pct, jeito, giro }. Devolve { ordem (as juntas que
 * mudam, a menor primeiro), mover(x, y, z, saida) (o ponto novo; false = não mudou),
 * pesosDe(x, y, z) } — a mesma conta serve para a prévia e para a peça de verdade.
 */
export function criarMudanca(g, juntas, ajustes, lateral = [1, 0, 0]) {
  const ordem = [];
  for (const [id, a] of ajustes) {
    const j = juntas.get(id);
    if (!j || !j.solta || !temAjuste(a)) continue;
    const pct = Math.max(PCT_MIN, Math.min(PCT_MAX, Number(a.pct) || 100)), F = escalaDe(pct, a.jeito, j.eixo), p = pct > 100 ? j.encosto : j.meio;
    const quanto = F.map((l, i) => l.map((x, k) => x - (i === k ? 1 : 0))); // F − I
    const q = vezes(quanto, j.meio.map((x, e) => x - p[e])).map((x, e) => j.meio[e] + x / 2); // o pivô do giro, já na peça maior
    ordem.push({ id, j, pct, cabe: Math.min(1, dot(F[0], cruz(F[1], F[2]))), quanto, p, q, giro: giroDe(j, a.giro, lateral) });
  }
  ordem.sort((a, b) => a.j.volume - b.j.volume);
  const { o, h, nx, ny, nz, nxy, id, cel, N } = g, K = ordem.length;
  // as células com algum peso por perto: fora delas nada anda
  const mexe = new Uint8Array(N), viz = g.desl;
  for (const { j } of ordem) for (let i = 0; i < N; i++) {
    if (!j.peso[i]) continue;
    mexe[i] = 1;
    for (let v = 0; v < viz.length; v++) { const k = id[cel[i] + viz[v]]; if (k >= 0) mexe[k] = 1; }
  }
  const W = new Float64Array(Math.max(1, K)), b = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  /** Os pesos do ponto em W (média lisa das 27 células em volta). false = ponto parado. */
  const pesar = (x, y, z) => {
    const fx = (x - o[0]) / h, fy = (y - o[1]) / h, fz = (z - o[2]) / h, i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    let c = i >= 1 && j >= 1 && k >= 1 && i < nx - 1 && j < ny - 1 && k < nz - 1 ? id[i + nx * j + nxy * k] : -1;
    if (c < 0) { // fora das células cheias (arredondamento): a mais perto
      c = celulaPerto(g, [x, y, z]);
      for (let m = 0; m < K; m++) W[m] = ordem[m].j.peso[c];
      return !!mexe[c];
    }
    if (!mexe[c]) return false;
    const base = cel[c];
    [fx - i, fy - j, fz - k].forEach((t, e) => { b[e][0] = 0.5 * (1 - t) * (1 - t); b[e][2] = 0.5 * t * t; b[e][1] = 1 - b[e][0] - b[e][2]; });
    let soma = 0;
    W.fill(0);
    for (let dz = 0; dz < 3; dz++) for (let dy = 0; dy < 3; dy++) {
      const bzy = b[2][dz] * b[1][dy], linha = base + nxy * (dz - 1) + nx * (dy - 1) - 1;
      for (let dx = 0; dx < 3; dx++) {
        const v = id[linha + dx];
        if (v < 0) continue;
        const B = bzy * b[0][dx];
        soma += B;
        for (let m = 0; m < K; m++) W[m] += B * ordem[m].j.peso[v];
      }
    }
    for (let m = 0; m < K; m++) W[m] /= soma;
    return true;
  };
  const mover = (x, y, z, s) => {
    if (!K || !pesar(x, y, z)) { s[0] = x; s[1] = y; s[2] = z; return false; }
    for (let m = 0; m < K; m++) {
      const w = W[m];
      if (w < 1e-6) continue;
      const { quanto: Q, p, q, giro } = ordem[m], dx = x - p[0], dy = y - p[1], dz = z - p[2];
      x += w * (Q[0][0] * dx + Q[0][1] * dy + Q[0][2] * dz);
      y += w * (Q[1][0] * dx + Q[1][1] * dy + Q[1][2] * dz);
      z += w * (Q[2][0] * dx + Q[2][1] * dy + Q[2][2] * dz);
      if (giro) {
        const [ex, ey, ez] = giro.eixo, a = x - q[0], bb = y - q[1], cc = z - q[2], co = Math.cos(w * giro.rad), se = Math.sin(w * giro.rad), t = (1 - co) * (ex * a + ey * bb + ez * cc);
        x = q[0] + co * a + se * (ey * cc - ez * bb) + t * ex;
        y = q[1] + co * bb + se * (ez * a - ex * cc) + t * ey;
        z = q[2] + co * cc + se * (ex * bb - ey * a) + t * ez;
      }
    }
    s[0] = x; s[1] = y; s[2] = z;
    return true;
  };
  return { ordem, mover, pesosDe: (x, y, z) => (pesar(x, y, z) ? ordem.map((m, k) => [m.id, W[k]]) : []) };
}

/**
 * O que a mudança causa, pela grade (rápido: serve para a prévia). chao: a altura da mesa.
 * Devolve { sobe (mm que a peça anda para voltar à mesa), tamanho [x, y, z], caixa { min, max }, avisos: [{ tipo:
 * 'encosta' | 'fina' | 'amassa' | 'grande' | 'noar', id, texto }] }.
 */
export function conferirMudanca(g, juntas, mudanca, nomes = new Map()) {
  const { N, h } = g, { ordem, mover } = mudanca, avisos = [], s = [0, 0, 0], nome = (id) => nomes.get(id) || 'esta parte';
  const dono = new Uint8Array(N); // 1… = a junta (a de dentro ganha); 0 = corpo ou passagem
  const passagem = new Uint8Array(N);
  for (let m = ordem.length - 1; m >= 0; m--) for (let i = 0; i < N; i++) { const w = ordem[m].j.peso[i]; if (w >= 0.98) dono[i] = m + 1; else if (w > 0) passagem[i] = 1; }
  const novo = new Float64Array(N * 3), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let chaoAntes = Infinity, quemEmbaixo = 0;
  const embaixoAntes = new Set();
  for (let i = 0; i < N; i++) {
    const c = centroDaCelula(g, i);
    if (c[2] < chaoAntes) chaoAntes = c[2];
    mover(c[0], c[1], c[2], s);
    for (let e = 0; e < 3; e++) { novo[i * 3 + e] = s[e]; if (s[e] < lo[e]) { lo[e] = s[e]; if (e === 2) quemEmbaixo = dono[i]; } if (s[e] > hi[e]) hi[e] = s[e]; }
  }
  for (let i = 0; i < N; i++) if (centroDaCelula(g, i)[2] < chaoAntes + 1.5 * h) embaixoAntes.add(dono[i]);
  // uma parte que entrou em outra: a célula nova dela cai onde está uma célula de outro dono
  const lugar = new Map(), chave = (i) => { const q = [0, 1, 2].map((e) => Math.round((novo[i * 3 + e] - g.o[e]) / h) + 512); return q[0] + 2048 * (q[1] + 2048 * q[2]); };
  for (let i = 0; i < N; i++) if (!dono[i] && !passagem[i]) lugar.set(chave(i), 0);
  const familia = ordem.map((a) => ordem.map((b) => a === b || parentes(a, b)));
  const entrou = new Float64Array(ordem.length + 1), total = new Float64Array(ordem.length + 1);
  for (let i = 0; i < N; i++) {
    const d = dono[i];
    if (!d) continue;
    total[d]++;
    const k = chave(i), outro = lugar.get(k);
    if (outro === undefined) lugar.set(k, d);
    else if (outro !== d && !(outro && familia[outro - 1][d - 1])) entrou[d]++;
  }
  ordem.forEach((m, k) => { if (entrou[k + 1] > Math.max(4, 0.015 * total[k + 1])) avisos.push({ tipo: 'encosta', id: m.id, texto: `"${nome(m.id)}" entrou no corpo ou em outra parte.` }); });
  // fina demais: o miolo dos trechos finos, já no tamanho novo
  let F = null;
  for (const [k, m] of ordem.entries()) {
    const f = Math.min(...[0, 1, 2].map((e) => 1 + m.quanto[e][e]));
    if (f >= 0.999) continue;
    if (!F) F = g.fundura || (g.fundura = fundura(g)); // guardada: a prévia pede várias vezes
    let fino = 0, todos = 0;
    for (let i = 0; i < N; i++) {
      if (dono[i] !== k + 1) continue;
      todos++;
      let miolo = F[i];
      for (let v = 0; v < g.desl.length; v++) { const j = g.id[g.cel[i] + g.desl[v]]; if (j >= 0 && F[j] > miolo) miolo = F[j]; }
      if (2 * miolo * h * f < PAREDE_MIN) fino++;
    }
    if (todos && fino > Math.max(2, 0.02 * todos)) avisos.push({ tipo: 'fina', id: m.id, texto: `"${nome(m.id)}" fica com trechos de menos de ${String(PAREDE_MIN).replace('.', ',')} mm.` });
  }
  // a passagem dobrou sobre ela mesma? (o volume de um cubinho ali some ou vira do avesso)
  ordem.forEach((m) => {
    let ruim = 0, todos = 0;
    const limite = 0.15 * m.cabe; // (encolher já diminui o volume: isso não é dobra)
    const e = 0.05 * h, a = [0, 0, 0], v = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < N; i++) {
      const w = m.j.peso[i];
      if (w <= 0.02 || w >= 0.98) continue;
      const c = centroDaCelula(g, i);
      mover(c[0], c[1], c[2], a);
      for (let k = 0; k < 3; k++) { mover(c[0] + (k === 0 ? e : 0), c[1] + (k === 1 ? e : 0), c[2] + (k === 2 ? e : 0), v[k]); for (let x = 0; x < 3; x++) v[k][x] = (v[k][x] - a[x]) / e; }
      todos++;
      if (dot(v[0], cruz(v[1], v[2])) < limite) ruim++;
    }
    if (ruim > Math.max(1, 0.04 * todos)) avisos.push({ tipo: 'amassa', id: m.id, texto: `A junta de "${nome(m.id)}" amassa com ${m.giro ? 'esse giro. Para girar tanto, divida e encaixe a parte' : 'esse tamanho'}.`, cortar: !!m.giro });
  });
  const tamanho = [0, 1, 2].map((e) => hi[e] - lo[e] + h), max = [IMPRESSORA.mesaX, IMPRESSORA.mesaY, IMPRESSORA.alturaMax];
  if (tamanho.some((x, e) => x > max[e])) avisos.push({ tipo: 'grande', id: null, texto: `A peça passa do tamanho da A1 (${tamanho.map((x) => Math.round(x)).join(' × ')} mm). Dá para diminuir ou dividir depois.` });
  if (quemEmbaixo && !embaixoAntes.has(quemEmbaixo)) avisos.push({ tipo: 'noar', id: ordem[quemEmbaixo - 1].id, texto: `"${nome(ordem[quemEmbaixo - 1].id)}" ficou mais baixo que os pés: o boneco não apoia mais neles.` });
  const sobe = chaoAntes - lo[2];
  return { sobe, tamanho, avisos, caixa: { min: [lo[0], lo[1], lo[2] + sobe], max: [hi[0], hi[1], hi[2] + sobe] } };
}

/** Uma das partes está dentro da outra (a mão e o braço)? */
function parentes(a, b) {
  const [p, q] = a.j.volume < b.j.volume ? [a, b] : [b, a]; // p: a menor
  for (let i = 0; i < p.j.peso.length; i++) if (p.j.peso[i] >= 0.98) return q.j.peso[i] >= 0.5;
  return false;
}

/** Os ajustes do painel numa receita que se refaz sozinha (tudo em mm, nada da grade). */
export function receitaDasProporcoes({ objeto, nome, g, tronco, lateral, cortes, ajustes }) {
  const partes = [];
  for (const c of cortes) {
    const a = ajustes.get(c.id);
    if (!temAjuste(a)) continue;
    partes.push({ nome: c.nome, tipo: c.tipo, lado: c.lado, origem: [...c.origem], normal: [...c.normal], ponta: centroDaCelula(g, c.ponta), pct: a.pct ?? 100, jeito: a.jeito || 'tudo', giro: a.giro ? [...a.giro] : [0, 0, 0] });
  }
  return { objeto, nome, tronco: centroDaCelula(g, tronco), lateral: [...lateral], partes };
}

/** "Cabeça 200 %", "Braços 50 % (só grossura)": os pares iguais juntos. */
export function resumoDasPartes(partes) {
  const PAR = { braco: 'Braços', mao: 'Mãos', perna: 'Pernas', pe: 'Pés' }, feitos = new Map();
  for (const p of partes) {
    const muda = [Math.abs(p.pct - 100) > 0.05 ? `${Math.round(p.pct)} %${p.jeito === 'comprimento' ? ' (só comprimento)' : p.jeito === 'grossura' ? ' (só grossura)' : ''}` : '', (p.giro || []).some((x) => Math.abs(x) > 0.05) ? `${Math.round(Math.max(...p.giro.map(Math.abs)))}°` : ''].filter(Boolean).join(' e '), k = `${PAR[p.tipo] ? p.tipo : p.nome} ${muda}`;
    if (feitos.has(k)) feitos.set(k, `${PAR[p.tipo] || p.nome} ${muda}`); else feitos.set(k, `${p.nome} ${muda}`);
  }
  return [...feitos.values()].join(', ');
}
