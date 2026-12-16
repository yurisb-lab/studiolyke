// Operação: pintar a seleção com um filamento (etapa 1.9c).
//
// Em modelos coloridos (cor suave), a seleção da varinha com tolerância corta os
// triângulos no meio, na linha da cor. Aqui a superfície é DIVIDIDA de verdade nessa
// linha: cada triângulo cortado vira triângulos de dentro e de fora, e o vizinho do
// outro lado do lado cortado ganha o mesmo ponto (a malha continua fechada, sem "T").
// Depois os triângulos de dentro viram pintura do Bambu no filamento escolhido
// (paint_color), que o Bambu Studio lê e o AMS imprime.
//
// Receita: { selecao (formato compacto, com as regras da cor), filamento (0 = um novo,
//            com a cor média da região), cor (#RRGGBB do filamento novo), nome }
// Também é usada antes de recortar e de separar uma seleção de cor suave
// (recortar.js e incrustar.js chamam pintarMalha com a mesma receita).

import { ArrayCrescente } from '../../base/malha.js';
import { todasAsPartes, filamentoDaParte, PALETA_EXEMPLO, corDoFilamento } from '../../base/projeto.js';
import { corSimples, atualizarResumo } from '../../base/pintura.js';
import { corNoPontoDoTriangulo, corMedia, hexDe } from '../../base/cor-suave.js';
import { expandir, criarContexto, INTEIRO, MENOS, partePorTriangulo } from '../nucleo/selecao.js';
import { ehSuave, regraDoValor, foraDoValor, campo, fracaoSuave } from '../nucleo/selecao-suave.js';
import { folha, trocarCores, ESTADO_MAXIMO } from '../../base/io/pintura-bambu.js';

export const pintar = {
  tipo: 'pintar',
  editavel: false,
  pesada: true,
  limpaSelecao: true,

  rotulo(p) {
    const f = p.filamento > 0 ? `filamento ${p.filamento}` : `filamento novo${p.cor ? ` (${p.cor})` : ''}`;
    return `Pintar ${p.nome || 'a seleção'} com o ${f}`;
  },

  aplicar(malha, p) {
    const mascara = expandir(p.selecao, malha.indices.length / 3);
    if (!mascara) throw new Error('A seleção deste passo é de outra versão do modelo.');
    const info = pintarMalha(malha, mascara, p);
    return { volta: null, tela: 'refazer', info };
  },
};

/** Erro com texto para o Yuri. */
export class ErroPintar extends Error {}

/**
 * Divide a superfície na linha da cor (se a seleção tiver pedaços de cor suave) e pinta
 * o que está selecionado com o filamento. Muda a malha. Devolve
 * { filamento, novo (criou filamento?), cor, area, triangulos, divididos, mascara (a seleção
 * na malha nova, só 0/255 e pedaços da pintura fina), avisos }.
 */
export function pintarMalha(malha, mascaraEntrada, p = {}) {
  const avisos = [];
  // 1) linha da cor: a superfície é dividida de verdade
  const d = dividirNaCor(malha, mascaraEntrada);
  const mascara = d.mascara;
  if (d.arredondados) avisos.push(`${d.arredondados} triângulo(s) na beira de uma pintura fina do Bambu ficaram inteiros (não dá para dividir a pintura fina).`);
  const nTri = malha.indices.length / 3;
  let triangulos = 0;
  for (let t = 0; t < nTri; t++) if (mascara[t]) triangulos++;
  if (!triangulos) throw new ErroPintar('Selecione primeiro a região que quer pintar (a varinha por cor pega uma cor do modelo).');

  // 2) filamento: o escolhido ou um novo, com a cor média da região
  const sel = [];
  for (let t = 0; t < nTri; t++) if (mascara[t] === INTEIRO) sel.push(t);
  let F = Math.round(Number(p.filamento) || 0);
  let novo = false;
  let cor = p.cor || null;
  if (!(F >= 1)) {
    F = proximoFilamento(malha);
    novo = true;
    if (!cor) cor = malha.corSuave && sel.length ? hexDe(...corMedia(malha, sel)) : PALETA_EXEMPLO[(F - 1) % PALETA_EXEMPLO.length];
  }
  if (F > ESTADO_MAXIMO) throw new ErroPintar(`A pintura do Bambu vai só até o filamento ${ESTADO_MAXIMO}.`);
  garantirFilamentos(malha, F, novo ? cor : null, sel);
  if (F > 4) avisos.push(`A pintura agora usa o filamento ${F}: o AMS tem 4 slots (troque cores no Bambu Studio ou junte cores parecidas).`);

  // 3) pintura do Bambu
  const partes = todasAsPartes(malha);
  const parteDe = partePorTriangulo(malha);
  const fils = partes.map(({ parte, objeto }) => filamentoDaParte(parte, objeto));
  const antiga = malha.pinturaCor;
  const codigos = new ArrayCrescente(Uint8Array, (antiga ? antiga.codigos.length : 0) + nTri + 16);
  const inicio = new Uint32Array(nTri + 1);
  let area = 0;
  const P = malha.posicoes, idx = malha.indices;
  for (let t = 0; t < nTri; t++) {
    inicio[t] = codigos.tamanho;
    const v = mascara[t];
    const fil = fils[parteDe[t]];
    const i0 = antiga ? antiga.inicio[t] : 0, i1 = antiga ? antiga.inicio[t + 1] : 0;
    let c = antiga ? antiga.codigos.subarray(i0, i1) : [];
    if (v === INTEIRO) {
      c = F === fil ? [] : folha(F);
      area += areaT(P, idx, t);
    } else if (v && antiga) {
      // só os pedaços de uma cor da pintura fina (1…18) ou tudo menos ela (101…118)
      const Fp = v > MENOS ? v - MENOS : v;
      const mapa = new Array(ESTADO_MAXIMO + 1).fill(null);
      for (let s = 0; s <= ESTADO_MAXIMO; s++) {
        const ef = s > 0 ? s : fil;
        const entra = v > MENOS ? ef !== Fp : ef === Fp;
        mapa[s] = entra ? (F === fil ? 0 : F) : s;
      }
      const r = trocarCores(antiga.codigos, i0, i1, mapa);
      if (r) c = r;
    }
    for (let i = 0; i < c.length; i++) codigos.push1(c[i]);
  }
  inicio[nTri] = codigos.tamanho;
  malha.pinturaCor = codigos.tamanho ? { codigos: codigos.final(), inicio, resumo: null } : null;
  if (malha.pinturaCor) atualizarResumo(malha);
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
  return { filamento: F, novo, cor: corDoFilamento(malha, F), area, triangulos, divididos: d.divididos, mascara, avisos };
}

function areaT(P, idx, t) {
  const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

/** O primeiro filamento que ninguém usa (nem parte, nem pintura). */
export function proximoFilamento(malha) {
  const usados = new Set();
  for (const { parte, objeto } of todasAsPartes(malha)) usados.add(filamentoDaParte(parte, objeto));
  const r = malha.pinturaCor && malha.pinturaCor.resumo;
  if (r) for (const e of r.estados) usados.add(e);
  let n = Math.max(...usados, 0) + 1;
  // filamentos do arquivo que ainda não são usados também servem
  for (let k = 1; k < n; k++) if (!usados.has(k)) { n = k; break; }
  return n;
}

/**
 * A lista de filamentos chega até F; o filamento novo fica com a cor da região. Num
 * modelo colorido sem lista ainda, o filamento 1 (o corpo) fica com a cor média do
 * resto da peça, para a tela e o Bambu mostrarem algo parecido com o modelo.
 */
function garantirFilamentos(malha, F, cor, sel) {
  const lista = malha.filamentos || (malha.filamentos = []);
  const vazia = lista.length === 0;
  while (lista.length < F) {
    const n = lista.length + 1;
    lista.push({ cor: corDoFilamento(malha, n), tipo: 'PLA', perfil: '', marca: '', novo: true });
  }
  if (cor) lista[F - 1] = { ...lista[F - 1], cor, novo: true };
  // filamento "definido": a tela mostra a cor dele (e não mais a cor do modelo) onde ele é usado
  lista[F - 1] = { ...lista[F - 1], definido: true };
  if (vazia && malha.corSuave && F !== 1) {
    // o corpo: a cor média de tudo que não foi pintado
    const dentro = new Uint8Array(malha.indices.length / 3);
    for (const t of sel) dentro[t] = 1;
    const resto = [];
    const pint = malha.pinturaCor;
    for (let t = 0; t < dentro.length; t++) if (!dentro[t] && !(pint && corSimples(pint, t) > 0)) resto.push(t);
    if (resto.length) lista[0] = { ...lista[0], cor: hexDe(...corMedia(malha, resto)) };
  }
}

// ---------------------------------------------------------------------------
// dividir a superfície na linha da cor

const EPS = 1e-7;

/**
 * Divide os triângulos cortados pela linha da cor suave (valores 200…249 da seleção).
 * Muda a malha (posições, índices, cor, pintura, faixas das partes). Devolve
 * { mascara (na malha nova, sem valores suaves), divididos, arredondados }.
 */
export function dividirNaCor(malha, mascara) {
  const regras = mascara.regras || [];
  const nT = malha.indices.length / 3;
  let temSuave = false;
  for (let t = 0; t < nT; t++) if (ehSuave(mascara[t])) { temSuave = true; break; }
  if (!temSuave || !malha.corSuave) {
    const r = mascara.slice();
    for (let t = 0; t < nT; t++) if (ehSuave(r[t])) r[t] = INTEIRO;
    return { mascara: r, divididos: 0, arredondados: 0 };
  }
  const idx = malha.indices, cor = malha.corSuave, pint = malha.pinturaCor, outros = malha.pinturaOutros;
  const ctx = criarContexto(malha);
  const viz = ctx.viz;
  const sel = mascara.slice();
  // não divide triângulo vizinho de pintura fina (a árvore dela não dá para dividir)
  const fino = (t) => pint && pint.inicio[t + 1] - pint.inicio[t] > 0 && corSimples(pint, t) < 0;
  let arredondados = 0;
  for (let t = 0; t < nT; t++) {
    const v = sel[t];
    if (!ehSuave(v)) continue;
    let ruim = !regras[regraDoValor(v)] || fino(t);
    for (let k = 0; k < 3 && !ruim; k++) { const u = viz[t * 3 + k]; if (u >= 0 && fino(u)) ruim = true; }
    if (ruim) {
      sel[t] = fracaoSuave(malha, t, v, regras) > 0.5 ? INTEIRO : 0;
      arredondados++;
    }
  }

  // 1) pontos da linha da cor em cada lado cortado
  const pos = new ArrayCrescente(Float64Array, malha.posicoes.length + 3 * 4096);
  pos.dados.set(malha.posicoes);
  pos.tamanho = malha.posicoes.length;
  const K = 67108864; // 2^26
  const chave = (a, b) => (a < b ? a * K + b : b * K + a);
  const pontosDoLado = new Map(); // chave -> [{ f (de min para max), v }]
  const cortes = new Map(); // t -> { d: [3], dentro }
  const dd = [0, 0, 0];
  const pontoNoLado = (a, b, f) => {
    // f: de a para b
    if (f <= EPS) return a;
    if (f >= 1 - EPS) return b;
    const lo = a < b ? a : b, hi = a < b ? b : a;
    const fl = a < b ? f : 1 - f;
    let lista = pontosDoLado.get(chave(a, b));
    if (!lista) { lista = []; pontosDoLado.set(chave(a, b), lista); }
    for (const q of lista) if (Math.abs(q.f - fl) < 1e-9) return q.v;
    const P = pos.dados;
    const v = pos.tamanho / 3;
    pos.push3(P[lo * 3] + (P[hi * 3] - P[lo * 3]) * fl, P[lo * 3 + 1] + (P[hi * 3 + 1] - P[lo * 3 + 1]) * fl, P[lo * 3 + 2] + (P[hi * 3 + 2] - P[lo * 3 + 2]) * fl);
    lista.push({ f: fl, v });
    return v;
  };
  for (let t = 0; t < nT; t++) {
    const v = sel[t];
    if (!ehSuave(v)) continue;
    campo(cor, t, regras[regraDoValor(v)], dd);
    const s = foraDoValor(v) ? -1 : 1;
    const d = [dd[0] * s, dd[1] * s, dd[2] * s];
    const pts = [];
    for (let k = 0; k < 3; k++) {
      const k2 = (k + 1) % 3;
      if ((d[k] <= 0) !== (d[k2] <= 0)) {
        const f = d[k] / (d[k] - d[k2]);
        pts.push({ k, v: pontoNoLado(idx[t * 3 + k], idx[t * 3 + k2], f) });
      }
    }
    cortes.set(t, { d, pts });
  }

  // 2) triângulos novos (na mesma ordem: os filhos ocupam o lugar do pai)
  const T = new ArrayCrescente(Uint32Array, idx.length + 3 * 4096);
  const S = new ArrayCrescente(Uint8Array, nT + 4096);
  const C = new ArrayCrescente(Uint8Array, cor.length + 9 * 4096);
  const pc = pint ? new ArrayCrescente(Uint8Array, pint.codigos.length + 4096) : null;
  const pi = pint ? new ArrayCrescente(Uint32Array, nT + 4096) : null;
  const oc = outros ? new ArrayCrescente(Uint8Array, outros.atributos.length + 16) : null;
  const oi = outros ? new ArrayCrescente(Uint32Array, nT + 4096) : null;
  const novoInicio = new Uint32Array(nT + 1);
  const q = [0, 0, 0];
  let divididos = 0, outrosPerdidos = 0;
  const P = () => pos.dados;
  const emitir = (pai, a, b, c, valor) => {
    const p = P();
    // sem triângulos de área zero
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
    const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
    if (a === b || b === c || a === c || Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-14) return;
    T.push3(a, b, c);
    S.push1(valor);
    for (const w of [a, b, c]) {
      corNoPontoDoTriangulo(cor, malha.posicoes, idx, pai, p[w * 3], p[w * 3 + 1], p[w * 3 + 2], q);
      C.push3(q[0], q[1], q[2]);
    }
    if (pint) {
      for (let i = pint.inicio[pai]; i < pint.inicio[pai + 1]; i++) pc.push1(pint.codigos[i]);
      pi.push1(pc.tamanho);
    }
    if (outros) {
      // pintura de suporte/costura num triângulo dividido: não dá para dividir a árvore dela
      if (outros.inicio[pai + 1] > outros.inicio[pai]) outrosPerdidos++;
      oi.push1(oc.tamanho);
    }
  };
  const copiar = (t) => {
    T.push3(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]);
    S.push1(sel[t]);
    for (let i = 0; i < 9; i++) C.push1(cor[t * 9 + i]);
    if (pint) { for (let i = pint.inicio[t]; i < pint.inicio[t + 1]; i++) pc.push1(pint.codigos[i]); pi.push1(pc.tamanho); }
    if (outros) { for (let i = outros.inicio[t]; i < outros.inicio[t + 1]; i++) oc.push1(outros.atributos[i]); oi.push1(oc.tamanho); }
  };
  if (pi) pi.push1(0);
  if (oi) oi.push1(0);
  /** Pontos de outros triângulos em cima do lado (a -> b), em ordem, sem as pontas. */
  const extrasDoLado = (a, b) => {
    const lista = pontosDoLado.get(chave(a, b));
    if (!lista || !lista.length) return [];
    const r = [...lista].sort((x, y) => x.f - y.f).map((x) => x.v);
    return a < b ? r : r.reverse();
  };
  const centroide = (poli) => {
    const p = P();
    let x = 0, y = 0, z = 0;
    for (const w of poli) { x += p[w * 3]; y += p[w * 3 + 1]; z += p[w * 3 + 2]; }
    const v = pos.tamanho / 3;
    pos.push3(x / poli.length, y / poli.length, z / poli.length);
    return v;
  };
  /** Triangula um polígono convexo (com pontos alinhados nos lados). */
  const triangular = (poli, pai, valor, cantos) => {
    if (poli.length < 3) return;
    if (poli.length === 3) { emitir(pai, poli[0], poli[1], poli[2], valor); return; }
    if (poli.length === 4 && cantos === 4) {
      // quadrilátero convexo sem pontos alinhados: dois triângulos
      emitir(pai, poli[0], poli[1], poli[2], valor);
      emitir(pai, poli[0], poli[2], poli[3], valor);
      return;
    }
    const c = centroide(poli);
    for (let i = 0; i < poli.length; i++) emitir(pai, c, poli[i], poli[(i + 1) % poli.length], valor);
  };

  for (let t = 0; t < nT; t++) {
    novoInicio[t] = T.tamanho / 3;
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    const vs = [a, b, c];
    const corte = cortes.get(t);
    const ex = [extrasDoLado(a, b), extrasDoLado(b, c), extrasDoLado(c, a)];
    if (!corte && !ex[0].length && !ex[1].length && !ex[2].length) { copiar(t); continue; }
    divididos++;
    if (!corte) {
      // vizinho de um triângulo cortado: ganha os pontos nos lados (sem T na malha)
      const comPontos = ex.filter((e) => e.length).length;
      if (comPontos === 1) {
        const k = ex.findIndex((e) => e.length);
        const A = vs[k], B = vs[(k + 1) % 3], Cc = vs[(k + 2) % 3];
        const seq = [A, ...ex[k], B];
        for (let i = 0; i + 1 < seq.length; i++) emitir(t, Cc, seq[i], seq[i + 1], sel[t]);
      } else {
        const poli = [a, ...ex[0], b, ...ex[1], c, ...ex[2]];
        triangular(poli, t, sel[t], 3);
      }
      continue;
    }
    // triângulo cortado: polígono com todos os pontos, dividido na corda entre os dois cortes
    const { d, pts } = corte;
    const poli = []; // { v, lado: 'dentro' | 'fora' | 'linha' }
    for (let k = 0; k < 3; k++) {
      poli.push({ v: vs[k], dentro: d[k] <= 0, canto: true });
      const k2 = (k + 1) % 3;
      const proprio = pts.find((x) => x.k === k);
      const lista = ex[k];
      // pontos do lado em ordem; o ponto do próprio corte marca a troca de lado
      for (const w of lista) {
        if (proprio && w === proprio.v) poli.push({ v: w, linha: true });
        else {
          // de que lado da linha está este ponto? (pela posição no lado em relação ao corte)
          const p = P();
          const ax = p[vs[k] * 3], ay = p[vs[k] * 3 + 1], az = p[vs[k] * 3 + 2];
          const bx = p[vs[k2] * 3], by = p[vs[k2] * 3 + 1], bz = p[vs[k2] * 3 + 2];
          const L2 = (bx - ax) ** 2 + (by - ay) ** 2 + (bz - az) ** 2 || 1;
          const fw = ((p[w * 3] - ax) * (bx - ax) + (p[w * 3 + 1] - ay) * (by - ay) + (p[w * 3 + 2] - az) * (bz - az)) / L2;
          const dw = d[k] + (d[k2] - d[k]) * fw;
          poli.push({ v: w, dentro: dw <= 0 });
        }
      }
      if (proprio && !lista.includes(proprio.v)) poli.push({ v: proprio.v, linha: true }); // (corte num canto)
    }
    // tira repetidos seguidos (corte exatamente num canto)
    const limpo = poli.filter((x, i) => x.v !== poli[(i + poli.length - 1) % poli.length].v);
    const iLinha = limpo.map((x, i) => (x.linha ? i : -1)).filter((i) => i >= 0);
    const vDentro = INTEIRO; // (o campo já foi virado para "fora": d ≤ 0 é sempre o lado selecionado)
    if (iLinha.length !== 2) {
      // (corte degenerado: o triângulo fica todo do lado da maioria)
      const meio = d.filter((x) => x <= 0).length >= 2 ? vDentro : 0;
      triangular(limpo.map((x) => x.v), t, meio, 3);
      continue;
    }
    const [i1, i2] = iLinha;
    const parteA = limpo.slice(i1, i2 + 1);
    const parteB = [...limpo.slice(i2), ...limpo.slice(0, i1 + 1)];
    const ladoDe = (lista) => (lista.some((x) => !x.linha && x.dentro) ? vDentro : 0);
    const cantosA = parteA.filter((x) => x.canto || x.linha).length;
    const cantosB = parteB.filter((x) => x.canto || x.linha).length;
    triangular(parteA.map((x) => x.v), t, ladoDe(parteA), parteA.length === cantosA ? cantosA : -1);
    triangular(parteB.map((x) => x.v), t, ladoDe(parteB), parteB.length === cantosB ? cantosB : -1);
  }
  novoInicio[nT] = T.tamanho / 3;

  // 3) malha nova
  const Tipo = malha.posicoes.constructor === Float32Array ? Float32Array : Float64Array;
  const posFinal = pos.final();
  const mexidas = new Set();
  const parteDe = partePorTriangulo(malha);
  for (const t of cortes.keys()) mexidas.add(parteDe[t]);
  let k = 0;
  for (const o of malha.objetos) {
    const p0 = novoInicio[o.primeiroTriangulo], p1 = novoInicio[o.primeiroTriangulo + o.numTriangulos];
    for (const parte of o.partes) {
      const a0 = novoInicio[parte.primeiroTriangulo], a1 = novoInicio[parte.primeiroTriangulo + parte.numTriangulos];
      if (mexidas.has(k) || a1 - a0 !== parte.numTriangulos) { parte.primeiroVertice = 0; parte.numVertices = 0; }
      parte.primeiroTriangulo = a0;
      parte.numTriangulos = a1 - a0;
      k++;
    }
    o.primeiroTriangulo = p0;
    o.numTriangulos = p1 - p0;
  }
  malha.posicoes = Tipo === Float64Array ? posFinal : Float32Array.from(posFinal);
  malha.indices = T.final();
  malha.corSuave = C.final();
  if (pint) malha.pinturaCor = { codigos: pc.final(), inicio: pi.final(), resumo: null };
  if (outros) malha.pinturaOutros = { atributos: oc.final(), inicio: oi.final() };
  const r = S.final();
  if (outrosPerdidos) malha.avisos.push(`${outrosPerdidos} triângulo(s) divididos na linha da cor perderam a pintura de suporte/costura.`);
  return { mascara: r, divididos, arredondados };
}
