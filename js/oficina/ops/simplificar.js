// Operação: simplificar o modelo a qualquer hora (etapa 2.9a).
//
// Antes só dava para simplificar ao abrir (e só quando o app achava o modelo grande
// demais para o aparelho). Aqui o Yuri escolhe quando, quanto e em quais peças.
//
// Receita: { alvo (triângulos das peças escolhidas, no total), desvio (mm: quanto a
//            forma pode mudar, no máximo), objetos? (índices; vazio = todas as peças) }
//
// Como funciona: cada parte é simplificada separada (objetos, partes, filamentos e
// placas continuam os mesmos) com o meshoptimizer (MIT). Dentro da parte, os triângulos
// são separados pela cor da pintura do Bambu: cada cor é simplificada sozinha, com a
// borda travada, então a linha entre as cores não anda e a malha continua fechada.
// Triângulos com pintura fina (várias cores dentro do mesmo triângulo) ficam como estão.
// A cor do modelo (textura) vai junto pela cor de cada ponto.
// Pesada: roda no worker, grava ponto de restauração (desfazer reabre o ponto).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { corSimples, atualizarResumo } from '../../base/pintura.js';
import { coresPorVertice } from '../../base/cor-suave.js';
import { ArrayCrescente } from '../../base/malha.js';
import { folha } from '../../base/io/pintura-bambu.js';
import { DESVIO_SIMPLIFICAR, DESVIO_SIMPLIFICAR_MIN, DESVIO_SIMPLIFICAR_MAX, ALVO_SIMPLIFICAR_MIN } from '../padroes.js';
import { consertarMalha } from './consertar.js';
import { FICHAS } from '../fichas.js';

export class ErroSimplificar extends Error {}

/** Grupos menores que isso não valem a pena simplificar (ficam como estão). */
const GRUPO_MINIMO = 24;

export const simplificar = {
  ...FICHAS['simplificar'],

  aplicar(malha, p = {}) {
    const info = simplificarModelo(malha, p);
    return { volta: null, tela: 'refazer', info };
  },
};

const fmt = (n) => Math.round(n).toLocaleString('pt-BR');
const mm = (x) => (Math.round(x * 100) / 100).toLocaleString('pt-BR');

/** Os parâmetros da receita, com os limites. */
export function paramsDoSimplificar(p = {}, malha = null) {
  const desvio = Number(p.desvio);
  const objetos = Array.isArray(p.objetos) ? [...new Set(p.objetos.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && (!malha || i < malha.objetos.length)))].sort((a, b) => a - b) : [];
  return {
    alvo: Math.max(ALVO_SIMPLIFICAR_MIN, Math.round(Number(p.alvo) || 0)),
    desvio: Number.isFinite(desvio) && desvio > 0 ? Math.min(DESVIO_SIMPLIFICAR_MAX, Math.max(DESVIO_SIMPLIFICAR_MIN, desvio)) : DESVIO_SIMPLIFICAR,
    objetos,
  };
}

/**
 * Simplifica as peças escolhidas (muda a malha no fim). Devolve
 * { antes, depois, desvio (mm, o maior que aconteceu), pecas: [{ nome, antes, depois }],
 *   travados (triângulos de pintura fina que ficaram), frase, avisos }.
 */
export function simplificarModelo(malha, p = {}, { aoProgresso = null } = {}) {
  if (!temBiblioteca('meshopt')) throw new ErroSimplificar('O simplificador (meshoptimizer) não carregou. Confira a internet e tente de novo.');
  const Meshopt = biblioteca('meshopt');
  const { alvo, desvio, objetos } = paramsDoSimplificar(p, malha);
  if (!Number(p.alvo)) throw new ErroSimplificar('Escolha para quantos triângulos simplificar.');
  const escolhido = new Uint8Array(malha.objetos.length);
  if (objetos.length) for (const i of objetos) escolhido[i] = 1;
  else escolhido.fill(1);

  const P = malha.posicoes, I = malha.indices;
  const nTri = I.length / 3;
  let totalEscolhido = 0;
  malha.objetos.forEach((o, io) => { if (escolhido[io]) totalEscolhido += o.partes.reduce((s, pt) => s + pt.numTriangulos, 0); });
  if (!totalEscolhido) throw new ErroSimplificar('Nenhuma peça para simplificar.');
  if (totalEscolhido <= alvo) {
    throw new ErroSimplificar(`As peças escolhidas já têm ${fmt(totalEscolhido)} triângulos (menos que ${fmt(alvo)}). Escolha um número menor.`);
  }
  const proporcao = alvo / totalEscolhido;
  const avisos = [];
  const pint = malha.pinturaCor;
  const outros = malha.pinturaOutros;
  const porVertice = malha.corSuave ? coresPorVertice(malha) : null;

  // malha nova
  const pos = new ArrayCrescente(Float32Array, Math.min(P.length, Math.round(P.length * Math.max(proporcao, 0.05)) + 3 * 4096));
  const tri = new ArrayCrescente(Uint32Array, Math.round(I.length * Math.max(proporcao, 0.05)) + 3 * 4096);
  const cor = malha.corSuave ? new ArrayCrescente(Uint8Array, Math.round(malha.corSuave.length * Math.max(proporcao, 0.05)) + 9 * 4096) : null;
  const codigos = pint ? new ArrayCrescente(Uint8Array, pint.codigos.length + 4096) : null;
  const codIni = pint ? new ArrayCrescente(Uint32Array, nTri + 1) : null;
  const outAtr = outros ? new ArrayCrescente(Uint8Array, outros.atributos.length + 1024) : null;
  const outIni = outros ? new ArrayCrescente(Uint32Array, nTri + 1) : null;

  // mapa vértice velho -> novo (por parte: cada parte ganha a própria faixa de vértices)
  const novoV = new Int32Array(P.length / 3);
  const carimbo = new Uint32Array(P.length / 3);
  let vez = 0;

  let maiorDesvio = 0, travados = 0;
  const pecas = [];
  let feitos = 0;
  const partesTotal = malha.objetos.reduce((s, o) => s + o.partes.length, 0);

  // escreve um triângulo da malha nova; origem = triângulo velho que ele copia (-1 = novo)
  const empurrar = (a, b, c, origem, estado) => {
    tri.push3(a, b, c);
    if (codigos) {
      codIni.push1(codigos.tamanho);
      if (origem >= 0) {
        for (let i = pint.inicio[origem]; i < pint.inicio[origem + 1]; i++) codigos.push1(pint.codigos[i]);
      } else if (estado % 64 > 0) {
        for (const n of folha(estado % 64)) codigos.push1(n);
      }
    }
    if (outAtr) {
      outIni.push1(outAtr.tamanho);
      if (origem >= 0) for (let i = outros.inicio[origem]; i < outros.inicio[origem + 1]; i++) outAtr.push1(outros.atributos[i]);
      else if (estado >= 64) outAtr.push1(Math.floor(estado / 64));
    }
  };

  const objetosNovos = malha.objetos.map((o, io) => {
    const novo = { ...o, partes: [], primeiroTriangulo: tri.tamanho / 3, numTriangulos: 0 };
    let antesObj = 0;
    for (const pt of o.partes) {
      const t0 = pt.primeiroTriangulo, t1 = t0 + pt.numTriangulos;
      antesObj += pt.numTriangulos;
      vez++;
      const primeiroV = pos.tamanho / 3, primeiroT = tri.tamanho / 3;
      const vNovo = (v) => {
        if (carimbo[v] !== vez) {
          carimbo[v] = vez;
          novoV[v] = pos.tamanho / 3;
          pos.push3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
        }
        return novoV[v];
      };
      const pushCor = (a, b, c, origem) => {
        if (!cor) return;
        if (origem >= 0) {
          const C = malha.corSuave, k = origem * 9;
          for (let i = 0; i < 9; i++) cor.push1(C[k + i]);
        } else {
          for (const v of [a, b, c]) cor.push3(porVertice[v * 3], porVertice[v * 3 + 1], porVertice[v * 3 + 2]);
        }
      };
      const simplificavel = escolhido[io] && (!pt.subtipo || pt.subtipo === 'normal_part') && pt.numTriangulos >= GRUPO_MINIMO;
      if (!simplificavel) {
        for (let t = t0; t < t1; t++) {
          const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
          empurrar(vNovo(a), vNovo(b), vNovo(c), t, 0);
          pushCor(a, b, c, t);
        }
      } else {
        // grupos pela cor da pintura: 0 = sem pintura, 1…18 = uma cor, -1 = pintura fina (fica)
        const grupos = new Map();
        for (let t = t0; t < t1; t++) {
          let e = pint ? corSimples(pint, t) : 0;
          if (e < 0) e = -1;
          if (outros && outros.inicio[t + 1] > outros.inicio[t]) {
            // só a marca da textura (fase 5): é um grupo à parte; costura/suporte pintado: fica
            const marca = outros.atributos[outros.inicio[t]];
            e = e < 0 || marca < 128 || outros.inicio[t + 1] - outros.inicio[t] > 1 ? -1 : e + marca * 64;
          }
          let g = grupos.get(e);
          if (!g) grupos.set(e, (g = []));
          g.push(t);
        }
        const varios = grupos.size > 1;
        for (const [e, lista] of grupos) {
          if (e === -1 || lista.length < GRUPO_MINIMO) {
            if (e === -1) travados += lista.length;
            for (const t of lista) {
              const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
              empurrar(vNovo(a), vNovo(b), vNovo(c), t, 0);
              pushCor(a, b, c, t);
            }
            continue;
          }
          const r = simplificarGrupo(Meshopt, P, I, lista, Math.max(4, Math.round(lista.length * proporcao)), desvio, varios);
          if (r.erro > maiorDesvio) maiorDesvio = r.erro;
          if (!r.indices) {
            for (const t of lista) {
              const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
              empurrar(vNovo(a), vNovo(b), vNovo(c), t, 0);
              pushCor(a, b, c, t);
            }
            continue;
          }
          // vértice local -> da malha nova; os pontos novos (separados por leque, raros)
          // ganham um vértice novo no mesmo lugar
          const R = r.indices, vs = r.vertices, nOrig = vs.length, mais = r.extras || [];
          const extra = new Map();
          const vSaida = (l) => {
            if (l < nOrig) return vNovo(vs[l]);
            let n = extra.get(l);
            if (n === undefined) {
              const o = vs[mais[l - nOrig]] * 3;
              n = pos.tamanho / 3;
              pos.push3(P[o], P[o + 1], P[o + 2]);
              extra.set(l, n);
            }
            return n;
          };
          const vCor = (l) => vs[l < nOrig ? l : mais[l - nOrig]];
          for (let i = 0; i < R.length; i += 3) {
            empurrar(vSaida(R[i]), vSaida(R[i + 1]), vSaida(R[i + 2]), -1, e);
            pushCor(vCor(R[i]), vCor(R[i + 1]), vCor(R[i + 2]), -1);
          }
        }
      }
      novo.partes.push({ ...pt, primeiroTriangulo: primeiroT, numTriangulos: tri.tamanho / 3 - primeiroT, primeiroVertice: primeiroV, numVertices: pos.tamanho / 3 - primeiroV });
      feitos++;
      if (aoProgresso) aoProgresso(feitos / partesTotal);
    }
    novo.numTriangulos = tri.tamanho / 3 - novo.primeiroTriangulo;
    if (escolhido[io]) pecas.push({ nome: o.nome, antes: antesObj, depois: novo.numTriangulos });
    return novo;
  });

  const antes = totalEscolhido;
  const depois = pecas.reduce((s, x) => s + x.depois, 0);
  if (depois > alvo * 1.25) {
    avisos.push(`Ficou com ${fmt(depois)} triângulos, mais que os ${fmt(alvo)} pedidos: para não mudar a forma mais que ${mm(desvio)} mm, não deu para tirar mais. Para chegar mais perto, aumente o "pode mudar até".`);
  }
  if (travados) avisos.push(`${fmt(travados)} triângulos com pintura fina do Bambu (várias cores no mesmo triângulo) ficaram como estavam.`);

  if (codIni) codIni.push1(codigos.tamanho);
  if (outIni) outIni.push1(outAtr.tamanho);
  malha.posicoes = pos.final();
  malha.indices = tri.final();
  malha.objetos = objetosNovos;
  if (cor) malha.corSuave = cor.final();
  if (pint) {
    const c = codigos.final();
    malha.pinturaCor = c.length ? { codigos: c, inicio: codIni.final(), resumo: null } : null;
    if (malha.pinturaCor) atualizarResumo(malha);
  }
  if (outros) malha.pinturaOutros = { atributos: outAtr.final(), inicio: outIni.final() };
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;

  // o simplificador às vezes deixa uma dobrinha (dois triângulos de costas) ou uma
  // fresta perto de pontos repetidos: o conserto leve fecha (só se precisar)
  let consertos = 0;
  if (temDefeito(malha, escolhido)) {
    const r = consertarMalha(malha, { partes: false, costurar: false, folhas: false, macica: false, sujeira: false });
    consertos = (r.furos || 0) + (r.leques || 0) + (r.repetidos || 0) + (r.achatados || 0);
    if (!r.fechada) avisos.push('Depois de simplificar, a malha ficou com alguma fresta. Confira em "Conferir a malha".');
  }
  const final = malha.objetos.reduce((s2, o, io) => s2 + (escolhido[io] ? o.numTriangulos : 0), 0);
  const frase = `${fmt(antes)} → ${fmt(final)} triângulos (${Math.round((final / antes) * 100)} %); a forma mudou ${maiorDesvio < 0.01 ? 'menos de 0,01 mm' : `no máximo ${mm(maiorDesvio)} mm`}.`;
  return { antes, depois: final, desvio: maiorDesvio, pecas, travados, consertos, frase, avisos };
}

/**
 * Simplifica um grupo de triângulos (lista de índices de triângulo da malha). Trabalha
 * só com os vértices do grupo. travar: a borda do grupo não mexe (a linha da cor).
 * Devolve { indices (locais), vertices (local -> vértice da malha), erro (mm) } ou
 * { indices: null, erro: 0 } se não deu para tirar nada.
 */
function simplificarGrupo(Meshopt, P, I, lista, alvo, desvio, travar) {
  const local = new Map();
  const vertices = [];
  const idx = new Uint32Array(lista.length * 3);
  for (let i = 0; i < lista.length; i++) {
    const t = lista[i];
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k];
      let l = local.get(v);
      if (l === undefined) { l = vertices.length; local.set(v, l); vertices.push(v); }
      idx[i * 3 + k] = l;
    }
  }
  const nV = vertices.length;
  const pos = new Float32Array(nV * 3);
  for (let i = 0; i < nV; i++) {
    const v = vertices[i] * 3;
    pos[i * 3] = P[v]; pos[i * 3 + 1] = P[v + 1]; pos[i * 3 + 2] = P[v + 2];
  }
  // pontos repetidos no mesmo lugar (comum no Tripo: duas cascas que se tocam num ponto)
  // ficam parados: o simplificador acha que é uma emenda e pode abrir a casca ali
  const travados = new Uint8Array(nV);
  const remap = Meshopt.generatePositionRemap(pos, 3);
  let algum = false;
  for (let i = 0; i < nV; i++) if (remap[i] !== i) { travados[i] = 1; travados[remap[i]] = 1; algum = true; }
  const flags = ['ErrorAbsolute'];
  if (travar) flags.push('LockBorder');
  const [res, erro] = algum
    ? Meshopt.simplifyWithAttributes(idx, pos, 3, new Float32Array(nV), 1, [0], travados, Math.max(3, alvo * 3), desvio, flags)
    : Meshopt.simplify(idx, pos, 3, Math.max(3, alvo * 3), desvio, flags);
  if (!res || res.length >= idx.length || res.length < 3) return { indices: null, erro: 0 };
  if (!algum) return { indices: res, vertices, erro: Number(erro) || 0 };
  return { ...separarGemeos(res, remap, travados, nV), vertices, erro: Number(erro) || 0 };
}

/**
 * Depois de simplificar, junta os pontos repetidos (o simplificador mistura as duas
 * cascas que se tocam ali e deixaria frestas) e separa de novo por leque: em volta de
 * cada um desses pontos, os triângulos que se ligam por arestas normais (duas faces)
 * ficam com um ponto próprio. Assim cada casca volta a ter o seu ponto, como no
 * original, e a malha fica fechada. Devolve { indices, extras: [vértice local de
 * origem de cada ponto novo, a partir de nV] }.
 */
function separarGemeos(res, remap, gemeo, nV) {
  const T = new Uint32Array(res.length);
  for (let i = 0; i < res.length; i++) T[i] = remap[res[i]];
  // triângulos em volta de cada ponto repetido
  const emVolta = new Map();
  for (let t = 0; t < T.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const v = T[t * 3 + k];
      if (!gemeo[v]) continue;
      let l = emVolta.get(v);
      if (!l) emVolta.set(v, (l = []));
      l.push(t);
    }
  }
  // quantas faces tem cada aresta que toca esses pontos
  const chave = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
  const faces = new Map();
  for (const lista of emVolta.values()) {
    for (const t of lista) {
      for (let k = 0; k < 3; k++) {
        const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3];
        if (!gemeo[a] && !gemeo[b]) continue;
        const c = chave(a, b);
        faces.set(c, (faces.get(c) || 0) + 1);
      }
    }
  }
  // (cada aresta foi contada uma vez por ponto repetido nas pontas: corrige)
  for (const [c, n] of faces) {
    const a = Math.floor(c / 4294967296), b = c % 4294967296;
    faces.set(c, gemeo[a] && gemeo[b] ? n / 2 : n);
  }
  // pontos repetidos que sobraram no lugar de cada ponto (para reaproveitar)
  const sobras = new Map();
  for (let i = 0; i < remap.length; i++) {
    if (remap[i] === i) continue;
    let l = sobras.get(remap[i]);
    if (!l) sobras.set(remap[i], (l = []));
    l.push(i);
  }
  const extras = [];
  for (const [v, lista] of emVolta) {
    if (lista.length < 2) continue;
    // leques: triângulos ligados por uma aresta (v, w) de exatamente duas faces
    const pai = new Map(lista.map((t) => [t, t]));
    const achar = (x) => { while (pai.get(x) !== x) { pai.set(x, pai.get(pai.get(x))); x = pai.get(x); } return x; };
    const porAresta = new Map();
    for (const t of lista) {
      for (let k = 0; k < 3; k++) {
        if (T[t * 3 + k] !== v) continue;
        for (const w of [T[t * 3 + (k + 1) % 3], T[t * 3 + (k + 2) % 3]]) {
          if (faces.get(chave(v, w)) !== 2) continue;
          const o = porAresta.get(w);
          if (o === undefined) porAresta.set(w, t);
          else { const ra = achar(o), rb = achar(t); if (ra !== rb) pai.set(ra, rb); }
        }
      }
    }
    const leques = new Map();
    for (const t of lista) { const r = achar(t); if (!leques.has(r)) leques.set(r, []); leques.get(r).push(t); }
    if (leques.size < 2) continue;
    const livres = (sobras.get(v) || []).slice();
    let primeiro = true;
    for (const tris of leques.values()) {
      if (primeiro) { primeiro = false; continue; }
      let novo = livres.shift();
      if (novo === undefined) { novo = nV + extras.length; extras.push(v); }
      for (const t of tris) for (let k = 0; k < 3; k++) if (T[t * 3 + k] === v) T[t * 3 + k] = novo;
    }
  }
  return { indices: T, extras };
}

/**
 * As peças escolhidas ficaram com aresta aberta (uma face só) ou com mais de duas faces?
 * Conta as arestas ordenando as chaves (sem tabela grande na memória).
 */
function temDefeito(malha, escolhido) {
  const I = malha.indices;
  let n = 0;
  malha.objetos.forEach((o, io) => { if (escolhido[io]) n += o.numTriangulos; });
  const chaves = new Float64Array(n * 3);
  let j = 0;
  const K = 4294967296;
  malha.objetos.forEach((o, io) => {
    if (!escolhido[io]) return;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      for (let k = 0; k < 3; k++) {
        const a = I[t * 3 + k], b = I[t * 3 + (k + 1) % 3];
        chaves[j++] = a < b ? a * K + b : b * K + a;
      }
    }
  });
  chaves.sort();
  for (let i = 0; i < chaves.length;) {
    let f = i + 1;
    while (f < chaves.length && chaves[f] === chaves[i]) f++;
    if (f - i !== 2) return true;
    i = f;
  }
  return false;
}
