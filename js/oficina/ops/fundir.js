// Operação: conserto forte — fundir num corpo só ou refazer a malha (etapa 1.11c1).
//
// Receita: { modo: 'auto' | 'uniao' | 'voxels', resolucao (mm, 0,1 a 0,3; só voxels),
//            cores: 'auto' | true | false }
//   modo auto:   cada objeto com várias partes vira um corpo só pela união (manifold-3d,
//                detalhe exato); se a malha não deixar, é refeita por voxels.
//   modo uniao:  só a união (avisa se não der).
//   modo voxels: refaz a malha de todos os objetos (para malha muito quebrada ou que
//                atravessa ela mesma). Pode perder detalhe menor que ~2 × a resolução.
//   cores:       cada parte vira uma cor (um filamento) antes de fundir, para a linha
//                entre elas continuar conhecida depois (camisa x manga). 'auto' = só
//                quando todas as partes estão no mesmo filamento (o normal do Tripo e
//                do Meshy, que vêm todas brancas).
// Passo a passo: (cores) -> conserto leve (fecha furos, junta as peças que se
// encostam num objeto com partes, costura pedaços) -> funde cada objeto -> a pintura
// passa para a malha nova (triângulo igual: a árvore inteira; triângulo novo: pinta
// pela cor do ponto mais perto da malha de antes) -> conserto leve de novo onde
// precisou (a simplificação dos voxels pode encostar duas cascas numa aresta).
// Pesada: roda no worker, grava ponto de restauração (desfazer reabre o ponto).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { todasAsPartes, filamentoDaParte, corDoFilamento } from '../../base/projeto.js';
import { corSimples, parteEspelhada, atualizarResumo } from '../../base/pintura.js';
import { LevarCores } from '../../base/cor-suave.js';
import { ArrayCrescente } from '../../base/malha.js';
import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { pedacos, folha, trocarCores, pintarPorRegiao, analisar, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';
import { unirComManifold, refazerPorVoxels, MaisPerto, ErroFundir, RESOLUCAO_PADRAO, RESOLUCAO_MIN, RESOLUCAO_MAX } from '../nucleo/fundir.js';
import { consertarMalha } from './consertar.js';
import { cascas, ehSujeira } from '../nucleo/reparo.js';
import { acharCruzamentos } from '../nucleo/diagnostico.js';
import { FICHAS } from '../fichas.js';

export const MODOS_FUNDIR = ['auto', 'uniao', 'voxels'];

// cores para as partes que ganham filamento novo (fáceis de distinguir na tela)
const PALETA_PARTES = ['#E2574C', '#3B82C4', '#F2C14E', '#4CAF7A', '#9B59B6', '#F08A4B', '#1ABC9C', '#E84393', '#8D6E63', '#7F8C8D', '#C0CA33', '#5C6BC0', '#26A69A', '#FF7043', '#AB47BC', '#78909C', '#D4E157'];

export const fundir = {
  ...FICHAS['fundir'],

  aplicar(malha, p = {}) {
    const info = fundirMalha(malha, p);
    return { volta: null, tela: 'refazer', info };
  },
};

/**
 * Funde a malha (muda-a no fim). Devolve
 * { objetos: [{ nome, jeito, partes, antes, depois }], coresNovas, avisos, novos? }.
 * Com marcarMudancas, novos = Uint32Array dos triângulos (na malha nova) que não são
 * cópia exata de um de antes (para a prévia). Com somente (índice), funde só esse objeto
 * (e nele só as partes de "quais", índices; as outras ficam como estão),
 * e também as cascas de uma parte que se atravessam (corte do boneco, 7.1b).
 */
export function fundirMalha(malha, p = {}, { marcarMudancas = false, aoProgresso = null, somente = null, quais = null } = {}) {
  const modo = MODOS_FUNDIR.includes(p.modo) ? p.modo : 'auto';
  const h = Number(p.resolucao) || RESOLUCAO_PADRAO;
  if (modo === 'voxels' && !(h >= RESOLUCAO_MIN - 1e-9 && h <= RESOLUCAO_MAX + 1e-9)) throw new ErroFundir('A resolução vai de 0,1 a 0,3 mm.');
  const avisos = [];

  // 1. cada parte vira uma cor
  const coresNovas = darCoresAsPartes(malha, p.cores === undefined ? 'auto' : p.cores);

  // 2. conserto leve (fecha, junta as peças que se encostam, costura os pedaços)
  // (só um objeto: tenta a união antes; o conserto entra se as peças não forem fechadas)
  if (somente != null && modo === 'uniao' && temBiblioteca('manifold')) {
    const direto = unirDireto(malha, somente, quais);
    if (direto) return direto;
  }
  const leve = consertarMalha(malha, somente == null ? {} : { partes: false, costurar: false, folhas: false }, { somente });
  for (const a of leve.avisos || []) if (!/1\.11c/.test(a)) avisos.push(a);
  if (aoProgresso) aoProgresso(0.15);

  // 3. funde cada objeto
  const Wasm = temBiblioteca('manifold') ? biblioteca('manifold') : null;
  const Meshopt = temBiblioteca('meshopt') ? biblioteca('meshopt') : null;
  const resultados = new Map(); // índice do objeto -> { V, T, origem, pecas, jeito }
  const relatorio = [];
  malha.objetos.forEach((o, io) => {
    const normais = paraFundir(o, quais);
    if (!normais.length || (somente != null && io !== somente)) return;
    const querUniao = modo !== 'voxels' && (normais.length > 1 || somente != null);
    if (!querUniao && modo !== 'voxels') return;
    const pecas = normais.flatMap((pt) => { const q = pecaDaParte(malha, o, pt); return somente == null ? [q] : porCasca(q); });
    let r = null, jeito = null, motivo = '';
    if (querUniao) {
      if (!Wasm) motivo = 'a biblioteca da união não carregou';
      else {
        try {
          r = unirComManifold(Wasm, pecas);
          jeito = 'uniao';
        } catch (e) {
          if (!(e instanceof ErroFundir)) throw e;
          motivo = e.message;
        }
      }
      if (!r && modo === 'uniao') throw new ErroFundir(`Não deu para fundir "${o.nome}": ${motivo}. Use "Refazer a malha" (voxels).`);
    }
    if (!r) {
      const todos = juntarPecas(pecas);
      const v = refazerPorVoxels(todos.V, todos.T, h, { Meshopt });
      r = { V: v.V, T: v.T, pedaco: null, tri: null };
      jeito = 'voxels';
      if (querUniao) avisos.push(`"${o.nome}" não deu para fundir pela união (${motivo}): a malha foi refeita por voxels de ${fmt(h)} mm.`);
    }
    resultados.set(io, { ...r, pecas, jeito, quais });
    // a união não desfaz uma parte que atravessa ela mesma (mão no bolso costurada na calça)
    if (jeito === 'uniao') {
      const n = cruzamentosDe(r.V, r.T);
      if (n) avisos.push(`"${o.nome}" ainda atravessa ela mesma em ${n === 1 ? 'um lugar' : `${n} lugares`} (uma parte entrando na outra, como a mão no bolso). O fatiador aceita; para resolver de vez, use "Refazer a malha" (voxels).`);
    }
    relatorio.push({ nome: o.nome, jeito, partes: normais.length, antes: normais.reduce((s, pt) => s + pt.numTriangulos, 0), depois: r.T.length / 3 });
    if (aoProgresso) aoProgresso(0.15 + 0.6 * ((io + 1) / malha.objetos.length));
  });
  if (!resultados.size) {
    if (modo === 'uniao') throw new ErroFundir('Não há objeto com mais de uma parte para fundir.');
    return { objetos: [], coresNovas, avisos, leve, novos: marcarMudancas ? new Uint32Array(0) : undefined };
  }

  // 4. monta a malha nova
  const novos = montar(malha, resultados, { marcarMudancas });
  if (aoProgresso) aoProgresso(0.85);

  // 5. conserto leve de novo: a união pode deixar lasquinhas soltas onde as partes se
  // cruzavam, e a simplificação dos voxels pode encostar duas cascas numa aresta
  consertarMalha(malha, { partes: false, costurar: false, folhas: false }, { somente });
  if (relatorio.some((r) => r.jeito === 'voxels')) {
    avisos.push(`Na malha refeita por voxels, detalhes menores que uns ${fmt(2 * h)} mm (fios, rachinhas, bordas finas) podem ter sumido ou engrossado. Confira na prévia.`);
  }
  return { objetos: relatorio, coresNovas, avisos, novos: novos || undefined };
}

/** As partes que viram uma só (quais: índices; null = todas as normais). */
const paraFundir = (o, quais) => o.partes.filter((pt, i) => (!pt.subtipo || pt.subtipo === 'normal_part') && (!quais || quais.has(i)));

/** A união sem conserto nenhum (peças já fechadas): leve de memória. null = não dá. */
function unirDireto(malha, io, quais) {
  const o = malha.objetos[io], normais = paraFundir(o, quais);
  const pecas = normais.flatMap((pt) => porCasca(pecaDaParte(malha, o, pt)));
  let r;
  try { r = unirComManifold(biblioteca('manifold'), pecas); } catch (e) {
    if (!(e instanceof ErroFundir)) throw e;
    return null;
  }
  tirarSujeira(r);
  montar(malha, new Map([[io, { ...r, pecas, jeito: 'uniao', quais }]]), {});
  return { objetos: [{ nome: o.nome, jeito: 'uniao', partes: normais.length, antes: o.numTriangulos, depois: r.T.length / 3 }], coresNovas: 0, avisos: [] };
}

/** Tira as lasquinhas soltas que a união deixa onde duas peças quase coincidem. */
function tirarSujeira(r) {
  const fora = new Uint8Array(r.T.length / 3);
  let n = 0;
  for (const c of cascas({ V: r.V, T: r.T }).lista) if (ehSujeira(c) || Math.abs(c.volume) < 0.05) for (const t of c.tris) { fora[t] = 1; n++; }
  if (!n) return;
  const total = fora.length - n, T = new Uint32Array(total * 3), pedaco = new Int32Array(total), tri = new Int32Array(total);
  let k = 0;
  for (let t = 0; t < fora.length; t++) {
    if (fora[t]) continue;
    for (let e = 0; e < 3; e++) T[k * 3 + e] = r.T[t * 3 + e];
    pedaco[k] = r.pedaco[t]; tri[k++] = r.tri[t];
  }
  Object.assign(r, { T, pedaco, tri });
}

/** Quantos pares de cascas da malha (V, T) se atravessam. */
function cruzamentosDe(V, T) {
  const { lista } = cascas({ V, T });
  const cs = [];
  for (const c of lista) {
    if (c.tris.length < 12 || ehSujeira(c)) continue;
    const tris = new Uint32Array(c.tris.length * 3);
    c.tris.forEach((t, j) => { tris[j * 3] = T[t * 3]; tris[j * 3 + 1] = T[t * 3 + 1]; tris[j * 3 + 2] = T[t * 3 + 2]; });
    cs.push({ V, tris, min: c.min, max: c.max });
  }
  return cs.length > 1 ? acharCruzamentos(cs).pares.length : 0;
}

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/**
 * Cada parte normal ganha um filamento próprio (quando todas usam o mesmo, ou se
 * pedido). Devolve quantas partes mudaram de filamento.
 */
export function darCoresAsPartes(malha, cores) {
  if (cores === false) return 0;
  const lista = todasAsPartes(malha).filter(({ parte }) => !parte.subtipo || parte.subtipo === 'normal_part');
  if (lista.length < 2) return 0;
  const fils = lista.map(({ parte, objeto }) => filamentoDaParte(parte, objeto));
  if (cores === 'auto' && new Set(fils).size > 1) return 0;
  const usados = new Set();
  let proximo = 1, mudou = 0;
  const lista2 = malha.filamentos || (malha.filamentos = []);
  lista.forEach(({ parte, objeto }, i) => {
    const f = fils[i];
    if (!usados.has(f)) { usados.add(f); return; }
    while (usados.has(proximo)) proximo++;
    if (proximo > ESTADO_MAXIMO) return; // (a pintura do Bambu só guarda até 18 cores)
    usados.add(proximo);
    parte.extrusora = proximo;
    if (objeto.partes.filter((x) => !x.subtipo || x.subtipo === 'normal_part').length === 1) objeto.extrusora = proximo;
    while (lista2.length < proximo) {
      const n = lista2.length + 1;
      lista2.push({ cor: corDoFilamento(malha, n), tipo: 'PLA', perfil: '', marca: '', novo: true });
    }
    lista2[proximo - 1] = { ...lista2[proximo - 1], cor: PALETA_PARTES[(proximo - 2 + PALETA_PARTES.length) % PALETA_PARTES.length], novo: true, definido: true };
    mudou++;
  });
  // os filamentos que já existiam mas não tinham cor própria continuam como estavam
  if (mudou) for (let n = 1; n <= lista2.length; n++) if (!lista2[n - 1].cor) lista2[n - 1].cor = corDoFilamento(malha, n);
  return mudou;
}

/** Uma parte como malha local fechada: { V, T, glob (triângulos de origem), fil, espelhada }. */
function pecaDaParte(malha, objeto, parte) {
  const P = malha.posicoes, I = malha.indices;
  const mapa = new Map();
  const V = new ArrayCrescente(Float32Array, parte.numTriangulos * 3);
  const T = new Uint32Array(parte.numTriangulos * 3);
  const glob = new Uint32Array(parte.numTriangulos);
  for (let i = 0; i < parte.numTriangulos; i++) {
    const t = parte.primeiroTriangulo + i;
    glob[i] = t;
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k];
      let j = mapa.get(v);
      if (j === undefined) { j = mapa.size; mapa.set(v, j); V.push3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
      T[i * 3 + k] = j;
    }
  }
  return { V: V.final(), T, glob, fil: filamentoDaParte(parte, objeto), espelhada: parteEspelhada(objeto, parte), parte };
}

/** A peça separada nas cascas dela (o vão de dentro fica com a casca que o contém). */
function porCasca(peca) {
  const { lista } = cascas({ V: peca.V, T: peca.T });
  const cheias = lista.filter((c) => c.volume > 0), vaos = lista.filter((c) => !(c.volume > 0));
  if (cheias.length < 2) return [peca];
  const grupos = cheias.map((c) => ({ c, tris: [...c.tris] }));
  for (const v of vaos) {
    let dona = null;
    for (const g of grupos) if ([0, 1, 2].every((e) => v.min[e] >= g.c.min[e] - 1e-6 && v.max[e] <= g.c.max[e] + 1e-6) && (!dona || g.c.volume < dona.c.volume)) dona = g;
    if (dona) for (const t of v.tris) dona.tris.push(t);
  }
  return grupos.map(({ tris }) => {
    const mapa = new Map(), V = [], T = new Uint32Array(tris.length * 3), glob = new Uint32Array(tris.length);
    tris.forEach((t, i) => {
      glob[i] = peca.glob[t];
      for (let k = 0; k < 3; k++) {
        const v = peca.T[t * 3 + k];
        let j = mapa.get(v);
        if (j === undefined) { j = mapa.size; mapa.set(v, j); V.push(peca.V[v * 3], peca.V[v * 3 + 1], peca.V[v * 3 + 2]); }
        T[i * 3 + k] = j;
      }
    });
    return { ...peca, V: Float32Array.from(V), T, glob };
  });
}

function juntarPecas(pecas) {
  let nV = 0, nT = 0;
  for (const p of pecas) { nV += p.V.length; nT += p.T.length; }
  const V = new Float32Array(nV), T = new Uint32Array(nT);
  let ov = 0, ot = 0;
  for (const p of pecas) {
    V.set(p.V, ov);
    for (let i = 0; i < p.T.length; i++) T[ot + i] = p.T[i] + ov / 3;
    ov += p.V.length; ot += p.T.length;
  }
  return { V, T };
}

/** Índices do triângulo t na ordem do arquivo (a parte espelhada guarda a ordem invertida). */
export const naOrdemDoArquivo = (a, b, c, esp) => (esp ? [a, c, b] : [a, b, c]);

/** Cor (estado da pintura; 0 = a da parte) no ponto (x, y, z) do triângulo t de antes. */
export function corNoTriangulo(malha, t, esp, x, y, z) {
  const cor = malha.pinturaCor;
  if (!cor) return 0;
  const e = corSimples(cor, t);
  if (e >= 0) return e;
  if (e === -2) return 0;
  const I = malha.indices, P = malha.posicoes;
  const [a, b, c] = naOrdemDoArquivo(I[t * 3], I[t * 3 + 1], I[t * 3 + 2], esp);
  const pt = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
  let melhor = -Infinity, estado = 0;
  pedacos(cor.codigos, cor.inicio[t], cor.inicio[t + 1], pt(a), pt(b), pt(c), (es, x0, y0, z0, x1, y1, z1, x2, y2, z2) => {
    const m = minimoBaricentrico(x, y, z, x0, y0, z0, x1, y1, z1, x2, y2, z2);
    if (m > melhor) { melhor = m; estado = es; }
  });
  return estado;
}

/** A menor coordenada baricêntrica do ponto (projetado) no triângulo: ≥ 0 = dentro. */
function minimoBaricentrico(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const v0x = bx - ax, v0y = by - ay, v0z = bz - az, v1x = cx - ax, v1y = cy - ay, v1z = cz - az;
  const v2x = px - ax, v2y = py - ay, v2z = pz - az;
  const d00 = v0x * v0x + v0y * v0y + v0z * v0z, d01 = v0x * v1x + v0y * v1y + v0z * v1z, d11 = v1x * v1x + v1y * v1y + v1z * v1z;
  const d20 = v2x * v0x + v2y * v0y + v2z * v0z, d21 = v2x * v1x + v2y * v1y + v2z * v1z;
  const den = d00 * d11 - d01 * d01;
  if (!(Math.abs(den) > 1e-30)) return -Infinity;
  const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
  return Math.min(1 - v - w, v, w);
}

/**
 * Monta a malha nova: objetos fundidos com a saída deles (uma parte normal, as outras
 * partes como estavam), os outros copiados. Leva pintura, cor suave e o resto.
 */
function montar(malha, resultados, { marcarMudancas }) {
  const P = malha.posicoes, I = malha.indices;
  const cor = malha.pinturaCor, outros = malha.pinturaOutros;
  const Tipo = P.constructor === Float64Array ? Float64Array : Float32Array;
  const pos = new ArrayCrescente(Tipo, P.length + 3 * 4096);
  const tri = new ArrayCrescente(Uint32Array, I.length + 3 * 4096);
  const codigos = new ArrayCrescente(Uint8Array, cor ? cor.codigos.length + 4096 : 16);
  const codIni = new ArrayCrescente(Uint32Array, I.length / 3 + 1024);
  codIni.push1(0);
  let temCodigo = !!cor;
  const outAtr = new ArrayCrescente(Uint8Array, outros ? outros.atributos.length + 16 : 16);
  const outIni = new ArrayCrescente(Uint32Array, outros ? I.length / 3 + 1024 : 16);
  if (outros) outIni.push1(0);
  const lev = malha.corSuave ? new LevarCores(malha) : null;
  const novos = marcarMudancas ? new ArrayCrescente(Uint32Array, 1024) : null;

  const empurrarCodigo = (c) => {
    for (let i = 0; i < c.length; i++) codigos.push1(c[i]);
    if (c.length) temCodigo = true;
    codIni.push1(codigos.tamanho);
  };
  const empurrarOutros = (t) => {
    if (!outros) return;
    if (t >= 0) for (let i = outros.inicio[t]; i < outros.inicio[t + 1]; i++) outAtr.push1(outros.atributos[i]);
    outIni.push1(outAtr.tamanho);
  };

  /** Copia uma parte como está (pontos dela renumerados). */
  const copiarParte = (pt) => {
    const mapa = new Map();
    const primeiroV = pos.tamanho / 3;
    const primeiroT = tri.tamanho / 3;
    for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
      const ids = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const v = I[t * 3 + k];
        let j = mapa.get(v);
        if (j === undefined) { j = pos.tamanho / 3; mapa.set(v, j); pos.push3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
        ids[k] = j;
      }
      tri.push3(ids[0], ids[1], ids[2]);
      empurrarCodigo(cor ? cor.codigos.subarray(cor.inicio[t], cor.inicio[t + 1]) : []);
      empurrarOutros(t);
      if (lev) lev.copiar(t);
    }
    return { ...pt, primeiroTriangulo: primeiroT, primeiroVertice: primeiroV, numVertices: pos.tamanho / 3 - primeiroV };
  };

  const objetosNovos = malha.objetos.map((o, io) => {
    const r = resultados.get(io);
    const novo = { ...o, primeiroTriangulo: tri.tamanho / 3, partes: [] };
    if (!r) {
      for (const pt of o.partes) novo.partes.push(copiarParte(pt));
      novo.numTriangulos = tri.tamanho / 3 - novo.primeiroTriangulo;
      return novo;
    }
    const normais = paraFundir(o, r.quais);
    const primeira = normais[0];
    const espOut = parteEspelhada(o, primeira);
    // cor de cada triângulo que sai: [peça, triângulo de antes, exato?]
    const nT = r.T.length / 3;
    const origem = new Int32Array(nT).fill(-1); // triângulo de antes (global)
    const pecaDe = new Int32Array(nT).fill(-1);
    const exato = new Uint8Array(nT);
    const V = r.V, T = r.T;
    const igual = (v, w) => V[v * 3] === P[w * 3] && V[v * 3 + 1] === P[w * 3 + 1] && V[v * 3 + 2] === P[w * 3 + 2];
    let perto = null;
    if (r.pedaco) {
      for (let t = 0; t < nT; t++) {
        const k = r.pedaco[t], s = r.tri[t];
        if (k < 0 || s < 0 || s >= r.pecas[k].glob.length) continue;
        const g = r.pecas[k].glob[s];
        origem[t] = g; pecaDe[t] = k;
        if (igual(T[t * 3], I[g * 3]) && igual(T[t * 3 + 1], I[g * 3 + 1]) && igual(T[t * 3 + 2], I[g * 3 + 2])) exato[t] = 1;
      }
    }
    // sem origem (voxels, ou o que a união não marcou): o triângulo de antes mais perto
    let faltam = 0;
    for (let t = 0; t < nT; t++) if (origem[t] < 0) faltam++;
    let globTodos = null, pecaDoGlob = null;
    if (faltam) {
      const todos = new ArrayCrescente(Uint32Array, 3 * 4096);
      const lista = [], quem = [];
      r.pecas.forEach((pc, k) => { for (const g of pc.glob) { todos.push3(I[g * 3], I[g * 3 + 1], I[g * 3 + 2]); lista.push(g); quem.push(k); } });
      globTodos = Int32Array.from(lista);
      pecaDoGlob = Int32Array.from(quem);
      perto = new MaisPerto(P, todos.final(), 0.6);
      for (let t = 0; t < nT; t++) {
        if (origem[t] >= 0) continue;
        const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
        const j = perto.mais((V[a] + V[b] + V[c]) / 3, (V[a + 1] + V[b + 1] + V[c + 1]) / 3, (V[a + 2] + V[b + 2] + V[c + 2]) / 3);
        if (j >= 0) { origem[t] = globTodos[j]; pecaDe[t] = pecaDoGlob[j]; }
      }
    }
    // cor (filamento) no ponto, pelo triângulo de antes mais perto
    const corEm = (x, y, z, k0, g0) => {
      let k = k0, g = g0;
      if (perto) {
        const j = perto.mais(x, y, z);
        if (j >= 0) { g = globTodos[j]; k = pecaDoGlob[j]; }
      }
      if (g < 0 || k < 0) return r.pecas[0].fil;
      const e = corNoTriangulo(malha, g, r.pecas[k].espelhada, x, y, z);
      return e > 0 ? e : r.pecas[k].fil;
    };
    // filamento do corpo: a cor que mais aparece (pela área)
    const areas = new Float64Array(ESTADO_MAXIMO + 2);
    const corUnica = new Int16Array(nT); // a cor do triângulo, se for uma só (-1 = várias)
    for (let t = 0; t < nT; t++) {
      const g = origem[t], k = pecaDe[t];
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
      const area = areaTri(V, a, b, c);
      if (g < 0 || k < 0) { corUnica[t] = r.pecas[0].fil; areas[r.pecas[0].fil] += area; continue; }
      const fil = r.pecas[k].fil;
      const e = cor ? corSimples(cor, g) : 0;
      if (e === -1) {
        corUnica[t] = -1;
        const an = analisar(cor.codigos, cor.inicio[g], cor.inicio[g + 1]);
        if (an.valido) for (let s = 0; s <= ESTADO_MAXIMO; s++) if (an.areas[s] > 0) areas[s > 0 ? s : fil] += area * an.areas[s];
        continue;
      }
      let ec = e > 0 ? e : fil;
      // voxels: o triângulo novo pode cair entre duas cores (os cantos dizem)
      if (!exato[t] && perto) {
        const ca = corEm(V[a], V[a + 1], V[a + 2], k, g), cb = corEm(V[b], V[b + 1], V[b + 2], k, g), cc = corEm(V[c], V[c + 1], V[c + 2], k, g);
        if (ca !== ec || cb !== ec || cc !== ec) { corUnica[t] = -1; areas[ec] += area; continue; }
      }
      corUnica[t] = ec;
      areas[ec] += area;
    }
    let F = r.pecas[0].fil;
    for (let e = 1; e <= ESTADO_MAXIMO; e++) if (areas[e] > areas[F]) F = e;

    // a parte fundida
    const primeiroV = pos.tamanho / 3, primeiroT = tri.tamanho / 3;
    for (let v = 0; v < V.length / 3; v++) pos.push3(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]);
    for (let t = 0; t < nT; t++) {
      const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2];
      if (novos && !exato[t]) novos.push1(tri.tamanho / 3);
      tri.push3(primeiroV + a, primeiroV + b, primeiroV + c);
      const g = origem[t], k = pecaDe[t];
      let codigo;
      if (exato[t] && cor && r.pecas[k].espelhada === espOut) {
        // triângulo igual ao de antes: a árvore inteira (com as cores trocadas para o corpo F)
        const fil = r.pecas[k].fil;
        const i0 = cor.inicio[g], i1 = cor.inicio[g + 1];
        if (i1 === i0) codigo = fil === F ? [] : folha(fil);
        else {
          const mapa = new Array(ESTADO_MAXIMO + 1).fill(null);
          mapa[0] = fil === F ? 0 : fil;
          if (fil !== F) mapa[F] = 0;
          codigo = trocarCores(cor.codigos, i0, i1, mapa) || cor.codigos.subarray(i0, i1);
        }
        empurrarOutros(g);
      } else if (corUnica[t] >= 0) {
        codigo = corUnica[t] === F ? [] : folha(corUnica[t]);
        empurrarOutros(exato[t] ? g : -1);
      } else {
        // várias cores no triângulo novo: pinta pela cor de cada ponto (até 4 divisões)
        const [ia, ib, ic] = naOrdemDoArquivo(a, b, c, espOut);
        const pt = (v) => [V[v * 3], V[v * 3 + 1], V[v * 3 + 2]];
        codigo = pintarPorRegiao(pt(ia), pt(ib), pt(ic), (x, y, z) => { const e = corEm(x, y, z, k, g); return e === F ? 0 : e; }, 4, 1);
        empurrarOutros(-1);
      }
      empurrarCodigo(codigo);
      if (lev) {
        if (exato[t]) lev.copiar(g);
        else if (g >= 0) lev.de(g, V[a * 3], V[a * 3 + 1], V[a * 3 + 2], V[b * 3], V[b * 3 + 1], V[b * 3 + 2], V[c * 3], V[c * 3 + 1], V[c * 3 + 2]);
        else lev.semOrigem();
      }
    }
    novo.partes.push({
      ...primeira,
      nome: normais.length > 1 ? o.nome : primeira.nome,
      extrusora: F,
      primeiroTriangulo: primeiroT,
      numTriangulos: nT,
      primeiroVertice: primeiroV,
      numVertices: V.length / 3,
    });
    novo.extrusora = F;
    // modificadores, partes negativas, as que não entraram: ficam como estavam (com o filamento delas)
    for (const pt of o.partes) if (!normais.includes(pt)) novo.partes.push(pt.subtipo && pt.subtipo !== 'normal_part' ? copiarParte(pt) : { ...copiarParte(pt), extrusora: filamentoDaParte(pt, o) });
    novo.numTriangulos = tri.tamanho / 3 - novo.primeiroTriangulo;
    return novo;
  });

  const indices = tri.final();
  const posicoes = pos.final();
  if (lev) malha.corSuave = lev.final(indices, posicoes.length / 3);
  malha.posicoes = posicoes;
  malha.indices = indices;
  malha.objetos = objetosNovos;
  malha.pinturaCor = temCodigo ? { codigos: codigos.final(), inicio: codIni.final(), resumo: null } : null;
  if (outros) malha.pinturaOutros = { atributos: outAtr.final(), inicio: outIni.final() };
  if (malha.pinturaCor) atualizarResumo(malha);
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  return novos ? novos.final() : null;
}

function areaTri(V, a, b, c) {
  const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
  const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

export { ErroFundir, RESOLUCAO_PADRAO, RESOLUCAO_MIN, RESOLUCAO_MAX };
