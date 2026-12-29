// Purga (3.4a): quanto filamento vai para o lixo nas trocas de cor, e em que altura.
//
// A conta: em cada camada, quais cores aparecem na superfície das peças da placa. Uma camada
// com n cores pede pelo menos n − 1 trocas; a melhor ordem das cores em toda a altura sai de
// uma conta exata (o bico já chega em cada camada com a última cor da de baixo). Cada troca
// gasta o que a tabela de purga do projeto do Bambu diz (flush_volumes_matrix).
//
// É estimativa: o Bambu Studio dá o número certo depois de fatiar. Só lê a malha.

import { pedacos } from './io/pintura-bambu.js';
import { filamentoDaParte } from './projeto.js';
import { placaDeCadaObjeto } from './placas.js';

export const PURGA_PADRAO = 280; // mm³ por troca, quando a tabela não tem o par
const CORES = 20; // cabem nas máscaras (o formato do Bambu pinta até 18)
const MIN_NA_CAMADA = 0.6; // mm de contorno (ou mm² de topo): menos que isso o fatiador ignora
const DEITADA = 0.9; // normal mais em pé que isto: topo ou fundo, que ocupa várias camadas
const TORRE_CAMADA = 15; // mm³ por camada da torre (medido no teste do boneco de camisa: ~6 g)
const MAX_CONJUNTO = 7; // cores numa camada: até aqui a ordem é exata

/** Os ajustes de impressão que contam na purga. cfg: project_settings.config do Bambu (ou null). */
export function ajustesDaPurga(cfg) {
  const c = cfg || {}, num = (v, padrao) => { const x = Number(Array.isArray(v) ? v[0] : v); return v != null && Number.isFinite(x) ? x : padrao; };
  const m = Array.isArray(c.flush_volumes_matrix) ? c.flush_volumes_matrix.map(Number) : [], n = Math.round(Math.sqrt(m.length));
  const certa = n > 0 && n * n === m.length && m.every(Number.isFinite), vezes = num(c.flush_multiplier, 1) || 1;
  const densidades = Array.isArray(c.filament_density) ? c.filament_density.map(Number) : [];
  return {
    camada: Math.max(0.04, num(c.layer_height, 0.2)),
    cascasTopo: Math.max(1, num(c.top_shell_layers, 5)), cascasFundo: Math.max(1, num(c.bottom_shell_layers, 3)),
    volume: (a, b) => (a === b ? 0 : (certa && a <= n && b <= n ? m[(a - 1) * n + b - 1] : PURGA_PADRAO) * vezes),
    densidade: (f) => densidades[f - 1] || 1.24, // g/cm³
    torre: num(c.enable_prime_tower, 1) !== 0,
    torrePorTroca: num(c.filament_prime_volume, num(c.prime_volume, 30)),
    segundosPorTroca: num(c.machine_load_filament_time, 25) + num(c.machine_unload_filament_time, 29),
  };
}

/** A configuração do Bambu que veio no arquivo (objeto) ou null. */
export function configDoArquivo(malha) {
  const e = ((malha.arquivo3mf && malha.arquivo3mf.extras) || []).find((x) => x.caminho === 'Metadata/project_settings.config');
  if (!e) return null;
  try { return JSON.parse(new TextDecoder().decode(e.bytes)); } catch { return null; }
}

/**
 * As cores de cada camada de um objeto: { usa: Uint32Array (um bit por filamento), altura (mm) }.
 * d: a direção que fica para cima na impressão (padrão: como está). O chão é o ponto mais baixo.
 * mudar(filamento, x, y, z): troca a cor de um pedaço (para simular uma opção).
 * maior: o filamento com mais contorno em cada camada.
 */
export function coresPorCamada(malha, io, aj, d = [0, 0, 1], mudar = null) {
  const o = malha.objetos[io], P = malha.posicoes, I = malha.indices, cor = malha.pinturaCor, h = aj.camada;
  const alt = (v) => P[v * 3] * d[0] + P[v * 3 + 1] * d[1] + P[v * 3 + 2] * d[2];
  const partes = o.partes.filter((p) => !p.subtipo || p.subtipo === 'normal_part');
  let lo = Infinity, hi = -Infinity;
  for (const p of partes) for (let k = p.primeiroTriangulo * 3; k < (p.primeiroTriangulo + p.numTriangulos) * 3; k++) { const z = alt(I[k]); if (z < lo) lo = z; if (z > hi) hi = z; }
  if (!(hi > lo)) return { usa: new Uint32Array(0), maior: new Uint8Array(0), altura: 0 };
  const N = Math.max(1, Math.round((hi - lo) / h)), conta = new Float32Array(N * CORES);
  const por = (f, ax, ay, az, bx, by, bz, cx, cy, cz) => {
    if (mudar) f = mudar(f, (ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3);
    if (f >= CORES) return;
    const a = (ax * d[0] + ay * d[1] + az * d[2] - lo) / h, b = (bx * d[0] + by * d[1] + bz * d[2] - lo) / h, c = (cx * d[0] + cy * d[1] + cz * d[2] - lo) / h;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(l > 0)) return;
    const cima = (nx * d[0] + ny * d[1] + nz * d[2]) / l;
    const m0 = Math.min(a, b, c), m1 = Math.max(a, b, c);
    if (Math.abs(cima) > DEITADA) { // topo ou fundo: a cor vai em algumas camadas para dentro
      const area = l / 2;
      const k0 = cima > 0 ? Math.floor(m1 - 1e-3) - aj.cascasTopo + 1 : Math.floor(m0 + 1e-3), k1 = cima > 0 ? Math.floor(m1 - 1e-3) : Math.floor(m0 + 1e-3) + aj.cascasFundo - 1;
      for (let k = Math.max(0, k0); k <= Math.min(N - 1, k1); k++) conta[k * CORES + f] += area;
      return;
    }
    // o contorno no meio de cada camada: comprimento do corte do triângulo
    const inclina = Math.sqrt(Math.max(1e-12, 1 - cima * cima)), areaPorCamada = l / 2;
    for (let k = Math.max(0, Math.ceil(m0 - 0.5)); k <= N - 1 && k + 0.5 < m1; k++) {
      const z = k + 0.5;
      if (z < m0) continue;
      // largura do triângulo nessa altura (linear até o vértice do meio, depois até a ponta)
      const meio = a + b + c - m0 - m1, larga = (2 * areaPorCamada) / ((m1 - m0) * h) * inclina;
      conta[k * CORES + f] += larga * (z < meio ? (z - m0) / (meio - m0) : (m1 - z) / Math.max(1e-9, m1 - meio));
    }
  };
  const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
  for (const p of partes) {
    const base = filamentoDaParte(p, o);
    for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      if (cor && cor.inicio[t + 1] > cor.inicio[t]) {
        for (let e = 0; e < 3; e++) { A[e] = P[a + e]; B[e] = P[b + e]; C[e] = P[c + e]; }
        const fim = pedacos(cor.codigos, cor.inicio[t], cor.inicio[t + 1], A, B, C, (f, ...x) => por(f || base, ...x));
        if (fim >= 0) continue;
      }
      por(base, P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2]);
    }
  }
  const usa = new Uint32Array(N), maior = new Uint8Array(N);
  for (let k = 0; k < N; k++) for (let f = 1, m = 0; f < CORES; f++) {
    const x = conta[k * CORES + f];
    if (x < MIN_NA_CAMADA) continue;
    usa[k] |= 1 << f;
    if (x > m) { m = x; maior[k] = f; }
  }
  return { usa, maior, altura: hi - lo };
}

export const coresDaMascara = (mascara) => { const r = []; for (let f = 1; f < CORES; f++) if (mascara & (1 << f)) r.push(f); return r; };

/** O caminho mais barato que passa uma vez por todas as cores do conjunto: custo[i][j] (começa em i, acaba em j). */
function caminhos(cores, volume) {
  const n = cores.length, r = cores.map(() => new Float64Array(n).fill(Infinity));
  if (n === 1) { r[0][0] = 0; return r; }
  if (n > MAX_CONJUNTO) { // muitas cores: ordem fixa a partir de cada uma
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 1; k < n; k++) { s += volume(cores[(i + k - 1) % n], cores[(i + k) % n]); } r[i][(i + n - 1) % n] = s; }
    return r;
  }
  const cheio = (1 << n) - 1;
  for (let i = 0; i < n; i++) {
    const V = Array.from({ length: 1 << n }, () => new Float64Array(n).fill(Infinity));
    V[1 << i][i] = 0;
    for (let m = 1; m <= cheio; m++) for (let a = 0; a < n; a++) {
      if (!(V[m][a] < Infinity)) continue;
      for (let b = 0; b < n; b++) if (!(m & (1 << b))) { const x = V[m][a] + volume(cores[a], cores[b]); if (x < V[m | (1 << b)][b]) V[m | (1 << b)][b] = x; }
    }
    r[i] = V[cheio];
  }
  return r;
}

/**
 * Trocas e purga de uma placa, camada a camada. usa: máscara de cores de cada camada.
 * sem: filamento a tirar da conta (para saber quanto ele custa); no lugar dele entra "por" (0 = nada).
 * Devolve { trocas, volume (mm³), gramas, camadasComTroca, camadas: [{ k, trocas, volume }] (só as que trocam) }.
 */
export function contarPurga(usa, aj, { sem = 0, por = 0 } = {}) {
  const memo = new Map();
  const dados = (m) => { let x = memo.get(m); if (!x) { const cores = coresDaMascara(m); x = { cores, custo: caminhos(cores, aj.volume) }; memo.set(m, x); } return x; };
  let antes = null, valor = null;
  const passos = [];
  for (let k = 0; k < usa.length; k++) {
    let m = usa[k];
    if (sem && m & (1 << sem)) m = (m & ~(1 << sem)) | (por ? 1 << por : 0);
    if (!m) continue;
    const { cores, custo } = dados(m), n = cores.length;
    const v = new Float64Array(n).fill(Infinity), de = new Int8Array(n), ini = new Int8Array(n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!(custo[i][j] < Infinity)) continue;
      if (!antes) { if (custo[i][j] < v[j]) { v[j] = custo[i][j]; ini[j] = i; de[j] = -1; } continue; }
      for (let p = 0; p < antes.length; p++) { const x = valor[p] + aj.volume(antes[p], cores[i]) + custo[i][j]; if (x < v[j]) { v[j] = x; ini[j] = i; de[j] = p; } }
    }
    passos.push({ k, cores, v, de, ini });
    antes = cores; valor = v;
  }
  const r = { trocas: 0, volume: 0, gramas: 0, camadasComTroca: 0, camadas: [] };
  if (!passos.length) return r;
  let j = valor.indexOf(Math.min(...valor));
  r.volume = valor[j];
  for (let s = passos.length - 1; s >= 0; s--) {
    const x = passos[s], ant = passos[s - 1], p = x.de[j], entra = ant && p >= 0 && ant.cores[p] !== x.cores[x.ini[j]] ? 1 : 0;
    const trocas = x.cores.length - 1 + entra, volume = x.v[j] - (ant ? ant.v[p] : 0);
    if (trocas) { r.trocas += trocas; r.camadasComTroca++; r.camadas.push({ k: x.k, trocas, volume }); }
    j = p;
  }
  r.camadas.reverse();
  r.gramas = (r.volume * aj.densidade(1)) / 1000;
  return r;
}

/** O que as trocas de uma placa custam: { trocas, gramas (purga), torre (g), lixo (os dois), minutos }. usa: a máscara de cada camada. */
export function custoDasCamadas(usa, aj, conta = contarPurga(usa, aj)) {
  const ultima = conta.camadas.length ? conta.camadas[conta.camadas.length - 1].k + 1 : 0;
  const torre = conta.trocas && aj.torre ? ((ultima * TORRE_CAMADA + conta.trocas * aj.torrePorTroca) * aj.densidade(1)) / 1000 : 0;
  return { trocas: conta.trocas, gramas: conta.gramas, torre, lixo: conta.gramas + torre, minutos: (conta.trocas * aj.segundosPorTroca) / 60 };
}

const camadasProntas = new WeakMap();
/** As cores de cada camada de uma peça inteira (todos os objetos dela). Guarda a conta: a malha não muda. */
export function camadasDaPeca(malha, aj) {
  let x = camadasProntas.get(malha);
  if (!x || x.camada !== aj.camada) { x = { camada: aj.camada, usa: juntarCamadas(malha.objetos.map((_, io) => coresPorCamada(malha, io, aj).usa)) }; camadasProntas.set(malha, x); }
  return x.usa;
}

/**
 * Quais peças dividem a placa sem gastar mais: a peça entra num grupo quando as trocas do grupo
 * com ela não passam das que a mais cara já faria sozinha (as cores mudam nas mesmas alturas).
 * camadas: a de cada peça. Devolve [[índices]].
 */
export function gruposSemPurga(camadas, aj) {
  const grupos = [];
  camadas.forEach((usa, i) => {
    const sozinha = contarPurga(usa, aj).trocas;
    for (const g of grupos) {
      const usaJunto = juntarCamadas([g.usa, usa]), trocas = contarPurga(usaJunto, aj).trocas;
      if (trocas > Math.max(g.trocas, sozinha)) continue;
      Object.assign(g, { usa: usaJunto, trocas });
      g.quais.push(i);
      return;
    }
    grupos.push({ usa, trocas: sozinha, quais: [i] });
  });
  return grupos.map((g) => g.quais);
}

const PASSOS = [1, 2, 5, 10, 20, 50];

/** A purga repartida em faixas de altura: { passo (mm), faixas: [{ z0, z1, trocas, gramas }], cara: { z0, z1, gramas } }. */
export function porAltura(conta, aj, altura) {
  const passo = PASSOS.find((p) => altura / p <= 16) || 100, n = Math.max(1, Math.ceil(altura / passo - 1e-6));
  const faixas = Array.from({ length: n }, (_, i) => ({ z0: i * passo, z1: Math.min(altura, (i + 1) * passo), trocas: 0, gramas: 0 }));
  for (const c of conta.camadas) { const f = faixas[Math.min(n - 1, Math.floor(((c.k + 0.5) * aj.camada) / passo))]; f.trocas += c.trocas; f.gramas += (c.volume * aj.densidade(1)) / 1000; }
  // a mais cara, com as vizinhas que gastam quase igual
  let i = 0;
  faixas.forEach((f, k) => { if (f.gramas > faixas[i].gramas) i = k; });
  let a = i, b = i;
  while (a > 0 && faixas[a - 1].gramas >= 0.7 * faixas[i].gramas) a--;
  while (b < n - 1 && faixas[b + 1].gramas >= 0.7 * faixas[i].gramas) b++;
  return { passo, faixas, cara: faixas[i].gramas > 0 ? { z0: faixas[a].z0, z1: faixas[b].z1, gramas: faixas.slice(a, b + 1).reduce((s, f) => s + f.gramas, 0) } : null };
}

/** Junta as camadas de vários objetos da mesma placa. */
export function juntarCamadas(listas) {
  const usa = new Uint32Array(Math.max(0, ...listas.map((x) => x.length)));
  for (const l of listas) for (let k = 0; k < l.length; k++) usa[k] |= l[k];
  return usa;
}

/**
 * Mede a purga do projeto. cfg: configuração do Bambu a usar (padrão: a do arquivo).
 * mudar: ajustes trocados por cima dela ({ layer_height: '0.2' }), para simular uma mudança.
 * detalhe: cada placa leva também passos: [{ k, trocas, volume }], camada a camada.
 * Devolve { camada, doArquivo, placas: [{ placa (−1 = sem placa), objetos, altura, trocas, gramas, torre (g),
 *   minutos, camadas, camadasComTroca, umaCor, alturas (porAltura), cores: [{ cor, economia (g) }],
 *   pecas: [{ objeto, nome, altura, trocas, gramas }] }], trocas, gramas, torre, minutos, corSuave }.
 */
export function medirPurga(malha, { cfg = null, mudar = null, detalhe = false, aoProgresso = null } = {}) {
  const doArquivo = configDoArquivo(malha), aj = ajustesDaPurga({ ...(doArquivo || cfg), ...mudar });
  const placaDe = placaDeCadaObjeto(malha), grupos = new Map();
  malha.objetos.forEach((o, io) => { if (o.imprimivel === false) return; const p = placaDe[io]; if (!grupos.has(p)) grupos.set(p, []); grupos.get(p).push(io); });
  const total = [...grupos.values()].reduce((s, g) => s + g.length, 0) || 1;
  let feitos = 0;
  const placas = [...grupos].sort((a, b) => a[0] - b[0]).map(([placa, objetos]) => {
    const cam = objetos.map((io) => { const c = coresPorCamada(malha, io, aj); if (aoProgresso) aoProgresso(++feitos / total); return c; });
    const usa = juntarCamadas(cam.map((c) => c.usa)), altura = Math.max(0, ...cam.map((c) => c.altura));
    const conta = contarPurga(usa, aj);
    const cores = coresDaMascara(usa.reduce((s, m) => s | m, 0));
    const { torre, minutos } = custoDasCamadas(usa, aj, conta);
    return {
      placa, objetos, altura, camadas: usa.length, camadasComTroca: conta.camadasComTroca, trocas: conta.trocas, gramas: conta.gramas,
      umaCor: cores.length > 1 && usa.every((m) => !(m & (m - 1))),
      torre, minutos,
      alturas: porAltura(conta, aj, altura),
      ...(detalhe ? { passos: conta.camadas } : {}),
      cores: cores.map((cor) => ({ cor, economia: conta.trocas ? Math.max(0, conta.gramas - contarPurga(usa, aj, { sem: cor }).gramas) : 0 })).sort((a, b) => b.economia - a.economia),
      pecas: objetos.map((io, i) => { const c = contarPurga(cam[i].usa, aj); return { objeto: io, nome: malha.objetos[io].nome, altura: cam[i].altura, trocas: c.trocas, gramas: c.gramas }; }).sort((a, b) => b.gramas - a.gramas),
    };
  });
  const soma = (k) => placas.reduce((s, p) => s + p[k], 0);
  return { camada: aj.camada, doArquivo: !!doArquivo, placas, trocas: soma('trocas'), gramas: soma('gramas'), torre: soma('torre'), minutos: soma('minutos'), corSuave: !!malha.corSuave && !malha.pinturaCor };
}

/** Gramas da torre que dá para poupar desligando ela: só quando toda camada tem uma cor só. */
export function torreDispensavel(analise) {
  const l = analise.placas.filter((p) => p.trocas);
  return l.length && l.every((p) => p.umaCor) ? analise.torre : 0;
}
