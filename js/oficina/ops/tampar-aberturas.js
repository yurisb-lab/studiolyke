// Operação: tampar as aberturas (etapa 2.9c).
//
// A parte de dentro de cada abertura (a bacia do pescoço, das mangas, da cintura, achada
// por nucleo/aberturas.js) sai, e a borda dela ganha uma tampa: plana quando a borda
// cabe num plano, senão um disco que acompanha a curva (a mesma membrana do recorte).
// A peça continua fechada e a tampa sai na cor da borda. Se a tampa fosse atravessar a
// peça, ou a borda for complicada (dois laços, um ponto beliscado), aquela abertura fica
// como estava e o app avisa.
//
// Receita: { fora: [números das aberturas que não são abertura] } (a ordem das aberturas
// é sempre a mesma para a mesma malha).

import { ArrayCrescente } from '../../base/malha.js';
import { coresPorVertice } from '../../base/cor-suave.js';
import { corSimples, atualizarResumo } from '../../base/pintura.js';
import { folha } from '../../base/io/pintura-bambu.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { vizinhanca, partePorTriangulo, sinalDasPartes } from '../nucleo/selecao.js';
import { acharAberturas } from '../nucleo/aberturas.js';
import { membranaPlana, membranaHarmonica, GradeDeTriangulos } from '../nucleo/membrana.js';
import { foraDoPlano } from '../nucleo/reparo.js';
import { FICHAS } from '../fichas.js';

const VOLTAS_TAMPA = 12; // tentativas, crescendo o buraco sobre o que a tampa raspa
const RASPAO = 0.002; // fração dos triângulos da tampa que pode raspar na beirada

export const tamparAberturas = {
  ...FICHAS['tampar-aberturas'],

  aplicar(malha, p) {
    const info = tamparAsAberturas(malha, p);
    return { volta: null, tela: 'refazer', info };
  },
};

/** Erro com texto para o Yuri. */
export class ErroTampar extends Error {}

/** Receita completa. */
export function paramsDoTampar(p = {}) {
  return {
    fora: Array.isArray(p.fora) ? [...new Set(p.fora.map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b) : [],
  };
}

/**
 * Tampa as aberturas da malha (muda a malha). Devolve { tampadas, puladas,
 * aberturas: [{ numero, objeto, nome, area, fora, tampada, jeito, motivo }], frase, avisos }.
 */
export function tamparAsAberturas(malha, pEntrada = {}, { aoProgresso = null } = {}) {
  const { fora: foraLista } = paramsDoTampar(pEntrada);
  if (!temBiblioteca('earcut')) throw new ErroTampar('A biblioteca das tampas (earcut) não carregou. Confira a internet e tente de novo.');
  const earcut = biblioteca('earcut');
  const fora = new Set(foraLista);
  const P = malha.posicoes, I = malha.indices;
  const nT = I.length / 3;
  const viz = vizinhanca(malha);
  const parteDe = partePorTriangulo(malha);
  const sinal = sinalDasPartes(malha);
  const ab = acharAberturas(malha, { viz, parteDe, sinal });
  if (!ab.lista.length) throw new ErroTampar('Não achei aberturas (bacias afundadas cercadas por uma quina) neste modelo.');
  if (aoProgresso) aoProgresso(0.2);
  const regiao = ab.regiao;
  for (let t = 0; t < nT; t++) if (regiao[t] >= 0 && fora.has(regiao[t])) regiao[t] = -1;
  engolirIlhas(malha, regiao, viz, ab.lista);

  const partes = [];
  malha.objetos.forEach((o, io) => o.partes.forEach((pt) => partes.push({ parte: pt, objeto: o, io })));
  const pint = malha.pinturaCor;
  const estadoDe = (t) => {
    const e = pint ? corSimples(pint, t) : 0;
    if (e > 0) return e;
    if (e < 0) return -1;
    const { parte, objeto } = partes[parteDe[t]];
    return filamentoDaParte(parte, objeto);
  };

  // tampa de cada abertura
  const resultado = ab.lista.map((a, numero) => ({
    numero, objeto: a.objeto, nome: malha.objetos[a.objeto].nome || `Peça ${a.objeto + 1}`, area: a.area, fora: fora.has(numero), tampada: false, jeito: '', motivo: '',
  }));
  const tampas = new Map(); // abertura -> { parte, tris (vértices da malha; >= nV0 = novos), novos, estado }
  const nV0 = P.length / 3;
  let novosTotal = 0;
  const triPorAbertura = ab.lista.map(() => []);
  for (let t = 0; t < nT; t++) if (regiao[t] >= 0) triPorAbertura[regiao[t]].push(t);
  ab.lista.forEach((a, r) => {
    if (fora.has(r)) return;
    const R = triPorAbertura[r];
    const res = resultado[r];
    if (!R.length) { res.motivo = 'sumiu'; return; }
    const k = parteDe[R[0]];
    let escolhida = null;
    // se a tampa raspa na beirada da borda, o buraco cresce sobre os triângulos raspados
    // (e os vizinhos deles) e tenta de novo
    for (let volta = 0; volta < VOLTAS_TAMPA && !escolhida; volta++) {
      if (R.some((t) => parteDe[t] !== k)) { res.motivo = 'passa por mais de uma parte'; return; }
      desbeliscar(malha, I, viz, regiao, R, r, parteDe, k, ab.lista);
      const laco = lacoDaRegiao(I, viz, regiao, R, r);
      if (!laco) { res.motivo = 'a borda é complicada (mais de um laço)'; return; }
      const n = laco.length;
      const pts = new Float64Array(n * 3);
      for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) pts[i * 3 + e] = P[laco[i] * 3 + e];
      let perim = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        perim += Math.hypot(pts[j * 3] - pts[i * 3], pts[j * 3 + 1] - pts[i * 3 + 1], pts[j * 3 + 2] - pts[i * 3 + 2]);
      }
      const plano = foraDoPlano(P, laco) <= Math.max(0.2, (perim / Math.PI) * 0.06);
      const raspados = new Set();
      for (const jeito of plano ? ['plana', 'curva'] : ['curva', 'plana']) {
        const m = jeito === 'plana' ? membranaPlana(pts, earcut) : membranaHarmonica(pts);
        if (!m) continue;
        const base = nV0 + novosTotal;
        const tris = new Uint32Array(m.tris.length);
        for (let i = 0; i < m.tris.length; i++) tris[i] = m.tris[i] < n ? laco[m.tris[i]] : base + (m.tris[i] - n);
        orientar(tris, laco);
        const c = cruzamentos(malha, regiao, a.objeto, tris, m.novos, base);
        // depois de crescer duas vezes, um raspão mínimo na beirada passa (e o app avisa)
        const tolera = volta >= 2 ? Math.max(2, Math.floor((tris.length / 3) * RASPAO)) : 0;
        if (!c.entreSi && c.outros.length <= tolera) { escolhida = { tris, novos: m.novos, jeito, raspa: c.outros.length }; break; }
        for (const t of c.outros) raspados.add(t);
      }
      if (escolhida || !raspados.size) break;
      // cresce: os raspados e os vizinhos deles que encostam na abertura
      let crescer = new Set(raspados);
      for (let anel = 0; anel < 2; anel++) {
        const mais = new Set(crescer);
        for (const t of crescer) for (let q = 0; q < 3; q++) { const u = viz[t * 3 + q]; if (u >= 0 && regiao[u] < 0 && parteDe[u] === k) mais.add(u); }
        crescer = mais;
      }
      for (const t of crescer) if (regiao[t] < 0 && parteDe[t] === k) { regiao[t] = r; R.push(t); }
      engolirIlhas(malha, regiao, viz, ab.lista, a.objeto);
      R.length = 0;
      for (let t = 0; t < nT; t++) if (regiao[t] === r) R.push(t);
    }
    if (!escolhida) { res.motivo = 'a tampa atravessaria a peça'; return; }
    // cor: a que mais aparece do lado de fora da borda
    const votos = new Map();
    for (const t of R) {
      for (let q = 0; q < 3; q++) {
        const u = viz[t * 3 + q];
        if (u < 0 || regiao[u] === r) continue;
        const e = estadoDe(u);
        if (e > 0) votos.set(e, (votos.get(e) || 0) + 1);
      }
    }
    let estado = 0, mv = -1;
    for (const [e, v] of votos) if (v > mv || (v === mv && e < estado)) { mv = v; estado = e; }
    tampas.set(r, { parte: k, ...escolhida, estado });
    novosTotal += escolhida.novos.length / 3;
    res.tampada = true;
    res.jeito = escolhida.jeito;
    res.raspa = escolhida.raspa;
  });
  if (aoProgresso) aoProgresso(0.6);
  if (!tampas.size) {
    const motivo = resultado.find((x) => x.motivo);
    throw new ErroTampar(`Nenhuma abertura deu para tampar${motivo ? ` (${motivo.motivo})` : ''}.`);
  }

  // malha nova: cada parte com a própria faixa de vértices; as aberturas tampadas saem
  // (os pontos novos foram numerados na ordem das tampas)
  const posNovos = new Float64Array(novosTotal * 3);
  let o = 0;
  for (const tp of tampas.values()) { posNovos.set(tp.novos, o); o += tp.novos.length; }
  const coordNova = (v, e) => (v < nV0 ? P[v * 3 + e] : posNovos[(v - nV0) * 3 + e]);
  const tampaDaParte = new Map();
  for (const [r, tp] of tampas) {
    if (!tampaDaParte.has(tp.parte)) tampaDaParte.set(tp.parte, []);
    tampaDaParte.get(tp.parte).push(r);
  }
  const sai = new Uint8Array(nT);
  for (let t = 0; t < nT; t++) if (regiao[t] >= 0 && tampas.has(regiao[t])) sai[t] = 1;

  const outros = malha.pinturaOutros;
  const porVertice = malha.corSuave ? coresPorVertice(malha) : null;
  const pos = new ArrayCrescente(Float32Array, P.length + posNovos.length + 3 * 1024);
  const tri = new ArrayCrescente(Uint32Array, I.length + 3 * 4096);
  const cor = malha.corSuave ? new ArrayCrescente(Uint8Array, malha.corSuave.length + 9 * 4096) : null;
  const precisaPintura = !!pint || [...tampas.values()].some((tp) => tp.estado > 0);
  const codigos = precisaPintura ? new ArrayCrescente(Uint8Array, (pint ? pint.codigos.length : 0) + 4096) : null;
  const codIni = precisaPintura ? new ArrayCrescente(Uint32Array, nT + 1) : null;
  const outAtr = outros ? new ArrayCrescente(Uint8Array, outros.atributos.length + 1024) : null;
  const outIni = outros ? new ArrayCrescente(Uint32Array, nT + 1) : null;
  const novoV = new Int32Array(nV0 + novosTotal);
  const carimbo = new Uint32Array(nV0 + novosTotal);
  let vez = 0;
  // cor de um ponto novo da tampa: a média da borda
  const corDoLaco = (tp) => {
    const s = [0, 0, 0];
    let n = 0;
    for (const v of tp.tris) if (v < nV0) { s[0] += porVertice[v * 3]; s[1] += porVertice[v * 3 + 1]; s[2] += porVertice[v * 3 + 2]; n++; }
    return s.map((x) => Math.round(x / (n || 1)));
  };

  let k = 0;
  const objetosNovos = malha.objetos.map((o) => {
    const novo = { ...o, partes: [], primeiroTriangulo: tri.tamanho / 3, numTriangulos: 0 };
    for (const pt of o.partes) {
      vez++;
      const primeiroV = pos.tamanho / 3, primeiroT = tri.tamanho / 3;
      const vNovo = (v) => {
        if (carimbo[v] !== vez) {
          carimbo[v] = vez;
          novoV[v] = pos.tamanho / 3;
          pos.push3(coordNova(v, 0), coordNova(v, 1), coordNova(v, 2));
        }
        return novoV[v];
      };
      const fil = filamentoDaParte(pt, o);
      for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
        if (sai[t]) continue;
        tri.push3(vNovo(I[t * 3]), vNovo(I[t * 3 + 1]), vNovo(I[t * 3 + 2]));
        if (codigos) {
          codIni.push1(codigos.tamanho);
          if (pint) for (let i = pint.inicio[t]; i < pint.inicio[t + 1]; i++) codigos.push1(pint.codigos[i]);
        }
        if (outAtr) {
          outIni.push1(outAtr.tamanho);
          for (let i = outros.inicio[t]; i < outros.inicio[t + 1]; i++) outAtr.push1(outros.atributos[i]);
        }
        if (cor) for (let i = 0; i < 9; i++) cor.push1(malha.corSuave[t * 9 + i]);
      }
      for (const r of tampaDaParte.get(k) || []) {
        const tp = tampas.get(r);
        const meio = cor ? corDoLaco(tp) : null;
        for (let i = 0; i < tp.tris.length; i += 3) {
          tri.push3(vNovo(tp.tris[i]), vNovo(tp.tris[i + 1]), vNovo(tp.tris[i + 2]));
          if (codigos) {
            codIni.push1(codigos.tamanho);
            if (tp.estado > 0 && tp.estado !== fil) for (const x of folha(tp.estado)) codigos.push1(x);
          }
          if (outAtr) outIni.push1(outAtr.tamanho);
          if (cor) {
            for (let q = 0; q < 3; q++) {
              const v = tp.tris[i + q];
              if (v < nV0) cor.push3(porVertice[v * 3], porVertice[v * 3 + 1], porVertice[v * 3 + 2]);
              else cor.push3(meio[0], meio[1], meio[2]);
            }
          }
        }
      }
      novo.partes.push({ ...pt, primeiroTriangulo: primeiroT, numTriangulos: tri.tamanho / 3 - primeiroT, primeiroVertice: primeiroV, numVertices: pos.tamanho / 3 - primeiroV });
      k++;
    }
    novo.numTriangulos = tri.tamanho / 3 - novo.primeiroTriangulo;
    return novo;
  });
  if (codIni) codIni.push1(codigos.tamanho);
  if (outIni) outIni.push1(outAtr.tamanho);
  malha.posicoes = pos.final();
  malha.indices = tri.final();
  malha.objetos = objetosNovos;
  if (cor) malha.corSuave = cor.final();
  if (codigos) {
    const c = codigos.final();
    malha.pinturaCor = c.length ? { codigos: c, inicio: codIni.final(), resumo: null } : null;
    if (malha.pinturaCor) atualizarResumo(malha);
  }
  if (outros) malha.pinturaOutros = { atributos: outAtr.final(), inicio: outIni.final() };
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  if (aoProgresso) aoProgresso(1);

  const avisos = [];
  const tampadas = resultado.filter((x) => x.tampada).length;
  const puladas = resultado.filter((x) => !x.fora && !x.tampada);
  for (const x of puladas) avisos.push(`Abertura ${x.numero + 1} (${x.nome}) ficou como estava: ${x.motivo}.`);
  for (const x of resultado) if (x.raspa) avisos.push(`A tampa da abertura ${x.numero + 1} (${x.nome}) encosta de leve na beirada da borda (${x.raspa} ${x.raspa === 1 ? 'triângulo' : 'triângulos'} se cruzam).`);
  const frase = `${tampadas} ${tampadas === 1 ? 'abertura tampada' : 'aberturas tampadas'} na cor da borda; a peça continua fechada.`;
  return { tampadas, puladas: puladas.length, aberturas: resultado, frase, avisos };
}

/**
 * Pedacinhos que ficaram ilhados dentro de uma abertura (a quina riscou um "x" no
 * meio da bacia) entram nela: assim a borda da abertura é um laço só.
 */
function engolirIlhas(malha, regiao, viz, lista, soObjeto = -1) {
  const nT = regiao.length;
  const objDe = new Int32Array(nT).fill(-1);
  let t0 = 0, t1 = nT;
  malha.objetos.forEach((o, io) => {
    if (soObjeto >= 0 && io !== soObjeto) return;
    for (const pt of o.partes) if (!pt.subtipo || pt.subtipo === 'normal_part') objDe.fill(io, pt.primeiroTriangulo, pt.primeiroTriangulo + pt.numTriangulos);
  });
  if (soObjeto >= 0) {
    const o = malha.objetos[soObjeto];
    t0 = Math.min(...o.partes.map((p) => p.primeiroTriangulo));
    t1 = Math.max(...o.partes.map((p) => p.primeiroTriangulo + p.numTriangulos));
  }
  const comp = new Int32Array(nT).fill(-1);
  const fila = new Uint32Array(nT);
  const areaDaAbertura = lista.map((a) => a.area);
  for (let s = t0; s < t1; s++) {
    if (objDe[s] < 0 || regiao[s] >= 0 || comp[s] >= 0) continue;
    let ler = 0, escrever = 0, area = 0, toca = -2;
    fila[escrever++] = s; comp[s] = s;
    while (ler < escrever) {
      const t = fila[ler++];
      area += areaT(malha.posicoes, malha.indices, t);
      for (let q = 0; q < 3; q++) {
        const u = viz[t * 3 + q];
        if (u < 0 || objDe[u] !== objDe[s]) continue;
        if (regiao[u] >= 0) { toca = toca === -2 || toca === regiao[u] ? regiao[u] : -1; continue; }
        if (comp[u] < 0) { comp[u] = s; fila[escrever++] = u; }
      }
    }
    if (toca >= 0 && area < areaDaAbertura[toca] * 0.5) for (let i = 0; i < escrever; i++) regiao[fila[i]] = toca;
  }
}

/**
 * O laço da borda da região r, no sentido dos triângulos da região (a → b de cada lado
 * de borda). null se a borda não for um laço só, sem ponto repetido.
 */
function lacoDaRegiao(I, viz, regiao, R, r) {
  const prox = new Map();
  let lados = 0;
  for (const t of R) {
    for (let q = 0; q < 3; q++) {
      const u = viz[t * 3 + q];
      if (u >= 0 && regiao[u] === r) continue;
      const a = I[t * 3 + q], b = I[t * 3 + (q + 1) % 3];
      if (prox.has(a)) return null; // ponto beliscado
      prox.set(a, b);
      lados++;
    }
  }
  if (lados < 3) return null;
  const inicio = prox.keys().next().value;
  const laco = [inicio];
  let v = prox.get(inicio);
  while (v !== inicio) {
    if (v === undefined || laco.length > lados) return null;
    laco.push(v);
    v = prox.get(v);
  }
  return laco.length === lados ? laco : null;
}

/**
 * Pontos beliscados (a borda passa duas vezes pelo mesmo ponto): todos os triângulos em
 * volta dele entram na abertura, até a borda virar um laço simples (R é atualizada).
 */
function desbeliscar(malha, I, viz, regiao, R, r, parteDe, k, lista) {
  for (let volta = 0; volta < 8; volta++) {
    const saidas = new Map();
    const umTri = new Map();
    for (const t of R) {
      for (let q = 0; q < 3; q++) {
        const u = viz[t * 3 + q];
        if (u >= 0 && regiao[u] === r) continue;
        const a = I[t * 3 + q];
        saidas.set(a, (saidas.get(a) || 0) + 1);
        umTri.set(a, t);
      }
    }
    let mudou = false;
    for (const [v, n] of saidas) {
      if (n < 2) continue;
      // o leque em volta de v, andando pelos lados que tocam v
      const fila = [umTri.get(v)];
      const visto = new Set(fila);
      while (fila.length) {
        const t = fila.pop();
        if (regiao[t] < 0 && parteDe[t] === k) { regiao[t] = r; mudou = true; }
        for (let q = 0; q < 3; q++) {
          const a = I[t * 3 + q], b = I[t * 3 + (q + 1) % 3];
          if (a !== v && b !== v) continue;
          const u = viz[t * 3 + q];
          if (u >= 0 && !visto.has(u) && parteDe[u] === k && (regiao[u] < 0 || regiao[u] === r)) { visto.add(u); fila.push(u); }
        }
      }
    }
    if (!mudou) return;
    engolirIlhas(malha, regiao, viz, lista, lista[r].objeto);
    R.length = 0;
    for (let t = 0; t < regiao.length; t++) if (regiao[t] === r) R.push(t);
  }
}

/** A tampa anda a borda no mesmo sentido da parte de dentro que ela substitui. */
function orientar(tris, laco) {
  const n = laco.length;
  const pos = new Map();
  laco.forEach((v, i) => pos.set(v, i));
  let mesmo = 0, contra = 0;
  for (let t = 0; t < tris.length; t += 3) {
    for (let q = 0; q < 3; q++) {
      const ia = pos.get(tris[t + q]), ib = pos.get(tris[t + (q + 1) % 3]);
      if (ia === undefined || ib === undefined) continue;
      if ((ia + 1) % n === ib) mesmo++;
      else if ((ib + 1) % n === ia) contra++;
    }
  }
  if (contra > mesmo) for (let t = 0; t < tris.length; t += 3) { const b = tris[t + 1]; tris[t + 1] = tris[t + 2]; tris[t + 2] = b; }
}

/**
 * O que a tampa atravessa: { entreSi (ela mesma se cruza), outros: [triângulos da peça,
 * fora da abertura, que ela atravessa] }.
 */
function cruzamentos(malha, regiao, io, tris, novos, base) {
  const P = malha.posicoes, I = malha.indices;
  const pos = (v, e) => (v < base ? P[v * 3 + e] : novos[(v - base) * 3 + e]);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const v of tris) for (let e = 0; e < 3; e++) { const x = pos(v, e); if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
  const folga = 1e-3;
  const grade = new GradeDeTriangulos(tris, pos);
  const outros = [];
  for (const pt of malha.objetos[io].partes) {
    for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
      if (regiao[t] >= 0) continue;
      let dentro = true;
      for (let e = 0; e < 3 && dentro; e++) {
        const a = P[I[t * 3] * 3 + e], b = P[I[t * 3 + 1] * 3 + e], c = P[I[t * 3 + 2] * 3 + e];
        if (Math.max(a, b, c) < lo[e] - folga || Math.min(a, b, c) > hi[e] + folga) dentro = false;
      }
      if (dentro && grade.cruza(pos, I[t * 3], I[t * 3 + 1], I[t * 3 + 2])) outros.push(t);
    }
  }
  const entreSi = seCruza(tris, pos);
  return { entreSi, outros };
}

/** A tampa se cruza com ela mesma? */
function seCruza(tris, pos) {
  const g = new GradeDeTriangulos(tris, pos);
  for (let i = 0; i < tris.length; i += 3) if (g.cruza(pos, tris[i], tris[i + 1], tris[i + 2])) return true;
  return false;
}

function areaT(P, I, t) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}
