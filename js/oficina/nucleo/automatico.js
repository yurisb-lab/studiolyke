// Dividir automático (etapa 2.6): a análise que roda no worker.
//
// Cores (2.6a): cada mancha de cor diferente da parte é uma região (triângulos vizinhos
// da mesma cor principal, na mesma parte). Para cada uma, raios entram na peça a partir
// da mancha: se do outro lado é a mesma cor (e a mancha tem uma borda só e espessura),
// é uma parte maciça (sapato, perna, chapéu) e sai como peça; se é outra cor, é uma
// casquinha pintada (olho, sorriso) e vira incrustação. Manchas minúsculas ficam pintadas.
// Tamanho (2.6b): cada peça que não cabe na A1 ganha a divisão do "Caber na A1".
//
// Nada aqui muda a malha: o resultado é a lista de ações para a prévia, e cada ação vira
// um passo comum do histórico (incrustar, cortar, recortar), guardado como receita.

import { acharFaixas, bordasDoFatiar } from './faixas.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { IMPRESSORA } from '../../config.js';
import { criarContexto, corPrincipal, varinha, areaTriangulo } from './selecao.js';
import { GradeRaios } from './raios.js';
import { planoParaSeparar } from './sugestoes.js';
import { planejarDivisao, ladoUtil } from './divisao.js';
import { caixaDeObjetos } from './corte.js';

export const MANCHA_MIN = 3; // mm²: menos que isso fica só pintado
export const MESMA_COR_MIN = 0.6; // fração dos raios que saem na mesma cor para ser maciça
export const ESPESSURA_MACICA = 2; // mm: mais fina que isso é casquinha
export const AMOSTRAS = 24; // raios por mancha
export const MAX_REGIOES = 60; // na lista (as menores viram "manchas pequenas")

/**
 * Regiões de cor da malha, classificadas.
 * Devolve { regioes: [...], manchas: { quantas, area }, avisos }.
 * Cada região: { id, cor, objeto, parte, nome, area, ponto, bordas, mesmaCor, espessura,
 *   tipo: 'casquinha' | 'macica', acao, separar? }
 */
export function analisarCores(malha, { aoProgresso = null, ctx = null } = {}) {
  const avisos = [];
  const cor = malha.pinturaCor;
  if (!cor) {
    if (malha.corSuave) avisos.push('Modelo colorido (cor suave): pinte as cores antes ("Pintar seleção" ou "Separar"), para o automático saber quais são.');
    return { regioes: [], manchas: { quantas: 0, area: 0 }, avisos };
  }
  ctx = ctx || criarContexto(malha);
  const p = malha.posicoes, idx = malha.indices;
  const nTri = ctx.nTri;
  const partes = todasAsPartes(malha);
  const fils = partes.map(({ parte, objeto }) => filamentoDaParte(parte, objeto));
  const ehNormal = partes.map(({ parte }) => !parte.subtipo || parte.subtipo === 'normal_part');
  const parteDe = ctx.parteDe, viz = ctx.viz;
  const corT = new Uint8Array(nTri);
  for (let t = 0; t < nTri; t++) corT[t] = Math.min(255, corPrincipal(cor, t, fils[parteDe[t]]));

  // 1. regiões: vizinhos da mesma cor principal, na mesma parte, diferente da parte
  const comp = new Int32Array(nTri).fill(-1);
  const fila = new Int32Array(nTri);
  const regs = [];
  for (let s = 0; s < nTri; s++) {
    const k = parteDe[s];
    if (comp[s] >= 0 || !ehNormal[k] || corT[s] === fils[k] || corT[s] > ESTADO_MAXIMO) continue;
    const id = regs.length;
    const c = corT[s];
    let ini = 0, fim = 0;
    comp[s] = id;
    fila[fim++] = s;
    const tris = [];
    let area = 0;
    const cm = [0, 0, 0];
    while (ini < fim) {
      const t = fila[ini++];
      tris.push(t);
      const a = areaTriangulo(p, idx, t);
      area += a;
      for (let q = 0; q < 3; q++) { const v = idx[t * 3 + q] * 3; cm[0] += (p[v] * a) / 3; cm[1] += (p[v + 1] * a) / 3; cm[2] += (p[v + 2] * a) / 3; }
      for (let e = 0; e < 3; e++) {
        const u = viz[t * 3 + e];
        if (u < 0 || comp[u] >= 0 || parteDe[u] !== k || corT[u] !== c) continue;
        comp[u] = id;
        fila[fim++] = u;
      }
    }
    regs.push({ id, cor: c, parte: k, tris, area, centro: area > 0 ? cm.map((x) => x / area) : [0, 0, 0] });
    if (aoProgresso && regs.length % 50 === 0) aoProgresso(0.1);
  }

  // 2. manchas pequenas ficam pintadas; as maiores entram na lista (as menores sobram)
  const manchas = { quantas: 0, area: 0 };
  let lista = [];
  for (const r of regs) {
    if (r.area < MANCHA_MIN) { manchas.quantas++; manchas.area += r.area; } else lista.push(r);
  }
  lista.sort((a, b) => b.area - a.area);
  if (lista.length > MAX_REGIOES) {
    for (const r of lista.slice(MAX_REGIOES)) { manchas.quantas++; manchas.area += r.area; }
    lista = lista.slice(0, MAX_REGIOES);
    avisos.push(`A pintura tem muitas manchas: as ${MAX_REGIOES} maiores entram na lista; as outras ficam só pintadas.`);
  }

  // 3. raios: o que há do outro lado de cada mancha
  const grades = new Map();
  const gradeDo = (o) => {
    if (!grades.has(o)) {
      const obj = malha.objetos[o];
      grades.set(o, new GradeRaios(malha, [{ t0: obj.primeiroTriangulo, t1: obj.primeiroTriangulo + obj.numTriangulos }]));
    }
    return grades.get(o);
  };
  const objetoDaParte = partes.map(({ objeto }) => malha.objetos.indexOf(objeto));
  const N = [0, 0, 0], O = [0, 0, 0], D = [0, 0, 0];
  const regioes = [];
  lista.forEach((r, n) => {
    if (aoProgresso) aoProgresso(0.1 + 0.6 * (n / lista.length));
    const k = r.parte;
    const o = objetoDaParte[k];
    const sinal = ctx.sinal[k] || 1;
    // bordas: quantos laços a borda da mancha tem (1 = ponta: sapato, mão; 2+ = faixa)
    const bordas = contarBordas(idx, viz, comp, r);
    // raios a partir de triângulos espalhados pela mancha, para dentro da peça
    const g = gradeDo(o);
    const passo = Math.max(1, Math.floor(r.tris.length / AMOSTRAS));
    let mesma = 0, achou = 0;
    const dist = [];
    for (let i = 0; i < r.tris.length && achou < AMOSTRAS * 2; i += passo) {
      const t = r.tris[i];
      if (!normalUnit(p, idx, t, N)) continue;
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      for (let e = 0; e < 3; e++) {
        D[e] = -N[e] * sinal;
        O[e] = (p[a + e] + p[b + e] + p[c + e]) / 3 + D[e] * 1e-4;
      }
      const h = g.raio(O, D, { ignorar: t });
      if (!h) continue;
      achou++;
      dist.push(h.t);
      if (corT[h.triangulo] === r.cor) mesma++;
    }
    dist.sort((x, y) => x - y);
    const espessura = dist.length ? dist[Math.floor(dist.length / 2)] : 0;
    const mesmaCor = achou ? mesma / achou : 0;
    const macica = bordas === 1 && mesmaCor >= MESMA_COR_MIN && espessura >= ESPESSURA_MACICA;
    // o triângulo mais perto do centro (a semente da varinha e o ponto da receita)
    let semente = r.tris[0], dm = Infinity;
    for (const t of r.tris) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const d = ((p[a] + p[b] + p[c]) / 3 - r.centro[0]) ** 2 + ((p[a + 1] + p[b + 1] + p[c + 1]) / 3 - r.centro[1]) ** 2 + ((p[a + 2] + p[b + 2] + p[c + 2]) / 3 - r.centro[2]) ** 2;
      if (d < dm) { dm = d; semente = t; }
    }
    const a = idx[semente * 3] * 3, b = idx[semente * 3 + 1] * 3, c = idx[semente * 3 + 2] * 3;
    const ponto = [0, 1, 2].map((e) => arred((p[a + e] + p[b + e] + p[c + e]) / 3));
    const obj = malha.objetos[o];
    const parte = partes[k].parte;
    const item = {
      id: n,
      cor: r.cor,
      objeto: o,
      parte: k,
      nome: `${obj.partes.length > 1 ? `${obj.nome} › ${parte.nome}` : obj.nome} · cor ${r.cor}`,
      area: r.area,
      ponto,
      bordas,
      mesmaCor,
      espessura,
      tipo: macica ? 'macica' : 'casquinha',
      acao: macica ? 'recortar' : 'incrustar',
    };
    if (macica) {
      // o corte reto que solta a parte (o mesmo do "Separar isto"): com conector, se servir
      const mascara = varinha(malha, ctx, semente, { modo: 'cor', cor: r.cor });
      const s = planoParaSeparar(malha, mascara, viz);
      if (!s.erro) {
        item.separar = {
          objeto: s.objeto,
          plano: { origem: s.plano.origem.map(arred), normal: [...s.plano.normal] },
          limite: { ponto: s.limite.ponto.map(arred), lado: 1 },
          bom: !!s.bom,
          dentro: s.dentro,
          leva: s.leva,
          avisos: s.avisos || [],
        };
        if (s.bom) item.acao = 'separar';
      }
    }
    regioes.push(item);
  });
  // nomes repetidos (várias manchas da mesma cor na mesma parte): numerados, da maior para a menor
  const vezes = new Map();
  for (const g of regioes) vezes.set(g.nome, (vezes.get(g.nome) || 0) + 1);
  const conta = new Map();
  for (const g of regioes) {
    if (vezes.get(g.nome) < 2) continue;
    const k = (conta.get(g.nome) || 0) + 1;
    conta.set(g.nome, k);
    g.nome = `${g.nome} (${k})`;
  }
  if (manchas.quantas) avisos.push(`${manchas.quantas === 1 ? 'Uma mancha pequena' : `${manchas.quantas} manchas pequenas`} (menos de ${MANCHA_MIN} mm² cada) ficam só pintadas.`);
  return { regioes, manchas, avisos };
}

/**
 * Peças que não cabem na A1 e a divisão de cada uma (2.6b). opcoes vai para o planejador
 * (prioridade, deitadas, esconder). Devolve [{ objeto, nome, cabe, jaCabe, jeito, planos, partes, avisos }].
 */
export function analisarTamanho(malha, opcoes = {}, aoProgresso = null) {
  const L = ladoUtil();
  const r = [];
  malha.objetos.forEach((o, i) => {
    if (aoProgresso) aoProgresso(i / malha.objetos.length);
    const cx = caixaDeObjetos(malha, [i]);
    if (!cx) return;
    const jaCabe = cx.tamanho[0] <= L + 1e-6 && cx.tamanho[1] <= L + 1e-6 && cx.tamanho[2] <= IMPRESSORA.alturaMax + 1e-6;
    if (jaCabe) return;
    const d = planejarDivisao(malha, i, opcoes);
    r.push({
      objeto: i,
      nome: o.nome,
      cabe: d.cabe,
      jeito: d.cabe ? d.jeito : null,
      planos: d.planos.map((pl) => ({ origem: pl.origem, normal: pl.normal, ponto: pl.ponto, caixa: pl.caixa })),
      partes: d.partes.length,
      avisos: d.avisos || [],
    });
  });
  return r;
}

/** Tudo de uma vez (o worker chama): cores e tamanho. */
export function analisarAutomatico(malha, { tamanho = {}, aoProgresso = null } = {}) {
  const ctx = criarContexto(malha);
  const cores = analisarCores(malha, { ctx, aoProgresso: aoProgresso ? (f) => aoProgresso(f * 0.7) : null });
  const grandes = analisarTamanho(malha, tamanho, aoProgresso ? (f) => aoProgresso(0.7 + f * 0.3) : null);
  return { ...cores, tamanho: grandes, listras: listrasDasPecas(malha, cores.regioes, ctx) };
}

/**
 * Peças com listras (2.8b): bordas retas entre cores que dá para fatiar. O painel oferece
 * "≡ Fatiar nas faixas" para elas. Só as peças com regiões de cor (até 4).
 */
function listrasDasPecas(malha, regioes, ctx) {
  const objetos = [...new Set(regioes.map((g) => g.objeto))].slice(0, 4);
  const saida = [];
  for (const io of objetos) {
    if (!malha.objetos[io]) continue;
    const r = acharFaixas(malha, io, { ctx });
    const marcadas = new Set(r.bordas.filter((b) => b.sugerida).map((b) => b.id));
    const { cortar } = bordasDoFatiar(r, { marcadas });
    if (cortar.size) saida.push({ objeto: io, nome: r.nome, cortes: cortar.size });
  }
  return saida;
}

// ---------------------------------------------------------------------------

const arred = (x) => Math.round(x * 1e4) / 1e4;

function normalUnit(p, idx, t, N) {
  const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
  const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  N[0] = uy * vz - uz * vy; N[1] = uz * vx - ux * vz; N[2] = ux * vy - uy * vx;
  const l = Math.hypot(N[0], N[1], N[2]);
  if (!(l > 1e-12)) return false;
  N[0] /= l; N[1] /= l; N[2] /= l;
  return true;
}

/** Quantos laços tem a borda da região (arestas da borda ligadas pelos pontos). */
function contarBordas(idx, viz, comp, r) {
  const pai = new Map();
  const achar = (v) => {
    let x = v;
    while (pai.get(x) !== x) x = pai.get(x);
    let y = v;
    while (pai.get(y) !== x) { const z = pai.get(y); pai.set(y, x); y = z; }
    return x;
  };
  const juntar = (a, b) => {
    if (!pai.has(a)) pai.set(a, a);
    if (!pai.has(b)) pai.set(b, b);
    const ra = achar(a), rb = achar(b);
    if (ra !== rb) pai.set(ra, rb);
  };
  for (const t of r.tris) {
    for (let e = 0; e < 3; e++) {
      const u = viz[t * 3 + e];
      if (u >= 0 && comp[u] === r.id) continue;
      juntar(idx[t * 3 + e], idx[t * 3 + (e + 1) % 3]);
    }
  }
  let n = 0;
  for (const [v, x] of pai) if (v === x) n++;
  return n;
}
