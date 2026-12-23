// Operação: consertar a malha — conserto leve (etapa 1.11a).
//
// Receita: { itens: { partes, costurar, folhas, soldar, limpar, sujeira, leques, virar, furos, macica },
//            espessura (mm, das folhas; padrão 1,2), lado ('dentro', 'centro' ou 'fora'),
//            fora: [índices das peças que ficam fora da proposta de partes] }
//   (ver ITENS_PADRAO em js/oficina/nucleo/reparo.js; item faltando = ligado)
// O que faz, por parte (ou grupo de pedaços costurados), sem perder detalhe:
//   costurar pedaços cortados no lugar errado, soldar pontos repetidos, tirar
//   triângulos achatados/repetidos e sujeira solta, desfazer arestas em leque,
//   desvirar faces (e peças do avesso), fechar furos acompanhando a curva (os grandes
//   ganham tampa) e tirar as paredes de dentro de peça oca (fica maciça).
// A pintura do Bambu, a pintura de suporte/costura e a cor suave vão junto: cada
// triângulo que fica leva a dele (o desvirado tem a pintura fina reescrita com o
// mesmo desenho); tampa pega a cor da borda em volta.
// Pesada: roda no worker, grava ponto de restauração (desfazer reabre o ponto).

import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { atualizarResumo } from '../../base/pintura.js';
import { levarParaPlaca } from '../../base/placas.js';
import { LevarCores } from '../../base/cor-suave.js';
import { ArrayCrescente } from '../../base/malha.js';
import { biblioteca } from '../../base/bibliotecas.js';
import { ITENS_PADRAO, FURO_GRANDE } from '../nucleo/reparo.js';
import { ESPESSURA_FOLHA, LADOS_FOLHA } from '../nucleo/folhas.js';
import { proporPartes, aplicarPartes } from '../nucleo/partes.js';
import { acharEmendas, planejarUnidades, consertarUnidade } from '../nucleo/diagnostico.js';
import { inverterCodigo, folha, trocarCores, ESTADO_MAXIMO, textoParaNibbles, nibblesParaTexto } from '../../base/io/pintura-bambu.js';
import { FICHAS } from '../fichas.js';

export const consertar = {
  ...FICHAS['consertar'],

  aplicar(malha, p = {}) {
    const info = consertarMalha(malha, p.itens || {}, { espessura: p.espessura, lado: p.lado, fora: p.fora || [] });
    return { volta: null, tela: 'refazer', info };
  },
};

/** Itens da receita completados com os padrões. */
export function itensDe(itens = {}) {
  const r = { ...ITENS_PADRAO };
  for (const k of Object.keys(r)) if (itens[k] === false) r[k] = false;
  return r;
}

/**
 * Conserta a malha (muda-a no fim). Devolve o resumo:
 * { furos, tampas, furosGrandes, viradas, avesso, sujeira, leques, soldados, achatados,
 *   repetidos, oca, costurados, fechada, bordasDepois, avisos, novos?, virados? }
 * Com marcarMudancas, devolve também novos/virados: Uint32Array dos triângulos (na malha
 * nova) criados e desvirados (para o "depois" da prévia). Com somente (índice de um
 * objeto), os outros ficam como estão.
 */
export function consertarMalha(malha, itensEntrada = {}, { marcarMudancas = false, espessura = ESPESSURA_FOLHA, lado = 'dentro', fora = [], somente = null } = {}) {
  if (!(espessura >= 0.4 && espessura <= 5)) throw new Error('A espessura das folhas vai de 0,4 a 5 mm.');
  if (!LADOS_FOLHA.includes(lado)) throw new Error(`Lado da espessura desconhecido: ${lado}`);
  const itens = itensDe(itensEntrada);
  const earcut = biblioteca('earcut');
  // 1.11b: peças que se encostam ou se atravessam viram partes de um objeto (antes do
  // conserto: a costura dos pedaços e o resto trabalham parte por parte)
  const infoPartes = itens.partes ? aplicarPartes(malha, proporPartes(malha), fora) : null;
  let partes = todasAsPartes(malha);
  let emendas = itens.costurar ? acharEmendas(malha, partes) : { grupos: [], pares: [] };
  // pedaços de objetos diferentes: as posições precisam estar no mesmo espaço (o da placa)
  const objDe = (k) => partes[k].indiceObjeto;
  if (emendas.grupos.some((g) => g.some((k) => objDe(k) !== objDe(g[0])))) {
    if (levarParaPlaca(malha).length) {
      partes = todasAsPartes(malha);
      emendas = acharEmendas(malha, partes);
    }
  }
  const { unidades, absorvidas, grupos } = planejarUnidades(malha, itens, partes, emendas);
  const unidadeDe = new Map(unidades.filter((u) => somente == null || objDe(u.alvo) === somente).map((u) => [u.alvo, u]));

  const idx = malha.indices, P = malha.posicoes;
  const nV0 = P.length / 3;
  const cor = malha.pinturaCor, outros = malha.pinturaOutros;
  const T = new ArrayCrescente(Uint32Array, idx.length + 4096);
  const extras = new ArrayCrescente(Float64Array, 3 * 1024); // pontos novos (tampas, leques)
  const codigos = new ArrayCrescente(Uint8Array, cor ? cor.codigos.length + 4096 : 16);
  const codIni = new ArrayCrescente(Uint32Array, idx.length / 3 + 1024);
  codIni.push1(0);
  let temCodigo = !!cor;
  const outAtr = new ArrayCrescente(Uint8Array, outros ? outros.atributos.length + 16 : 16);
  const outIni = new ArrayCrescente(Uint32Array, outros ? idx.length / 3 + 1024 : 16);
  if (outros) outIni.push1(0);
  const lev = malha.corSuave ? new LevarCores(malha) : null;
  const novos = marcarMudancas ? new ArrayCrescente(Uint32Array, 1024) : null;
  const virados = marcarMudancas ? new ArrayCrescente(Uint32Array, 1024) : null;

  const empurrarCodigo = (c) => {
    for (let i = 0; i < c.length; i++) codigos.push1(c[i]);
    if (c.length) temCodigo = true;
    codIni.push1(codigos.tamanho);
  };
  const empurrarOutros = (t, vira) => {
    if (!outros) return;
    if (t >= 0) {
      const a = outros.atributos.subarray(outros.inicio[t], outros.inicio[t + 1]);
      const b = vira ? inverterAtributos(a) : a;
      for (let i = 0; i < b.length; i++) outAtr.push1(b[i]);
    }
    outIni.push1(outAtr.tamanho);
  };
  /** Copia um triângulo original como está. */
  const copiar = (t) => {
    T.push3(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]);
    empurrarCodigo(cor ? cor.codigos.subarray(cor.inicio[t], cor.inicio[t + 1]) : []);
    empurrarOutros(t, false);
    if (lev) lev.copiar(t);
  };

  const total = {
    furos: 0, tampas: 0, furosGrandes: 0, maiorFuro: 0, viradas: 0, avesso: 0, sujeira: 0, leques: 0,
    soldados: 0, achatados: 0, repetidos: 0, oca: 0, costurados: grupos.reduce((s, g) => s + g.length, 0),
    bordasDepois: 0, lequesDepois: 0, fechada: true, avisos: [], folhas: 0,
  };

  /** Emite o resultado de uma unidade (malha local consertada). */
  const emitir = (r) => {
    const { local } = r;
    const n = local.src.length;
    const nGlob = local.glob.length;
    const base = nV0 + extras.tamanho / 3; // os pontos novos desta unidade entram aqui
    const idDe = (v) => (v < nGlob ? local.glob[v] : base + (v - nGlob));
    for (let v = nGlob; v < local.V.length / 3; v++) extras.push3(local.V[v * 3], local.V[v * 3 + 1], local.V[v * 3 + 2]);
    const LT = local.T;
    for (let i = 0; i < n; i++) {
      const s = local.src[i], vira = local.vira[i] === 1;
      const ids = [idDe(LT[i * 3]), idDe(LT[i * 3 + 1]), idDe(LT[i * 3 + 2])];
      if (novos && s < 0) novos.push1(T.tamanho / 3);
      if (virados && s >= 0 && vira) virados.push1(T.tamanho / 3);
      T.push3(ids[0], ids[1], ids[2]);
      if (s >= 0) {
        // pintura: a do triângulo de antes (desvirada se preciso); pedaço de outra cor
        // costurado numa parte: a cor dele vira pintura
        let c = cor ? cor.codigos.subarray(cor.inicio[s], cor.inicio[s + 1]) : new Uint8Array(0);
        const fil = r.filDoTri(s);
        if (fil !== r.filAlvo && fil <= ESTADO_MAXIMO) {
          const mapa = new Array(ESTADO_MAXIMO + 1).fill(null);
          mapa[0] = fil;
          c = c.length ? Uint8Array.from(trocarCores(c, 0, c.length, mapa) || c) : Uint8Array.from(folha(fil));
        }
        if (vira && c.length) {
          const inv = inverterCodigo(c, 0, c.length);
          if (inv) c = inv;
        }
        empurrarCodigo(c);
        empurrarOutros(s, vira);
        if (lev) {
          if (!vira && LT[i * 3] < nGlob && local.glob[LT[i * 3]] === idx[s * 3] && local.glob[LT[i * 3 + 1]] === idx[s * 3 + 1] && local.glob[LT[i * 3 + 2]] === idx[s * 3 + 2]) lev.copiar(s);
          else lev.de(s, ...ponto(local, LT[i * 3]), ...ponto(local, LT[i * 3 + 1]), ...ponto(local, LT[i * 3 + 2]));
        }
      } else {
        const e = local.cor[i];
        empurrarCodigo(e > 0 && e <= ESTADO_MAXIMO ? folha(e) : []);
        empurrarOutros(-1, false);
        if (lev) lev.semOrigem();
      }
    }
    const rel = r.relatorio;
    for (const ch of ['furos', 'furosGrandes', 'viradas', 'avesso', 'sujeira', 'leques', 'soldados', 'achatados', 'repetidos', 'oca', 'folhas', 'bordasDepois', 'lequesDepois']) total[ch] += rel[ch];
    total.tampas += rel.tampas.length;
    total.maiorFuro = Math.max(total.maiorFuro, rel.maiorFuro);
    if (!rel.fechada) total.fechada = false;
  };

  // objetos e partes na mesma ordem; partes absorvidas (costuradas em outra) somem
  const objetosNovos = [];
  const mapaObjeto = new Int32Array(malha.objetos.length).fill(-1);
  let k = 0;
  malha.objetos.forEach((o, io) => {
    const novo = { ...o, partes: [], primeiroTriangulo: T.tamanho / 3 };
    for (const p of o.partes) {
      const kk = k++;
      if (absorvidas.has(kk)) continue;
      const np = { ...p, primeiroTriangulo: T.tamanho / 3 };
      const u = unidadeDe.get(kk);
      if (u) {
        const r = consertarUnidade(malha, u, itens, partes, { earcut, espessura, lado });
        emitir(r);
        if (u.partes.length > 1) total.soldados -= r.relatorio.soldados; // (a solda da costura)
      } else {
        for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) copiar(t);
      }
      np.numTriangulos = T.tamanho / 3 - np.primeiroTriangulo;
      if (np.numTriangulos) novo.partes.push(np);
    }
    novo.numTriangulos = T.tamanho / 3 - novo.primeiroTriangulo;
    if (!novo.partes.length) return; // (todas as partes foram costuradas em outro objeto, ou viraram sujeira)
    mapaObjeto[io] = objetosNovos.length;
    objetosNovos.push(novo);
  });
  if (!objetosNovos.length) throw new Error('O conserto tiraria o modelo inteiro (só havia sujeira). Nada foi mudado.');

  // posições finais: os pontos usados, na ordem de antes, e os novos no fim
  const indices = T.final();
  const nTrab = nV0 + extras.tamanho / 3;
  const novoId = new Int32Array(nTrab).fill(-1);
  for (let i = 0; i < indices.length; i++) novoId[indices[i]] = 0;
  let n = 0;
  for (let v = 0; v < nTrab; v++) if (novoId[v] === 0) novoId[v] = n++;
  const Tipo = P.constructor === Float64Array ? Float64Array : Float32Array;
  const posicoes = new Tipo(n * 3);
  const ex = extras.dados;
  for (let v = 0; v < nTrab; v++) {
    const d = novoId[v];
    if (d < 0) continue;
    if (v < nV0) { posicoes[d * 3] = P[v * 3]; posicoes[d * 3 + 1] = P[v * 3 + 1]; posicoes[d * 3 + 2] = P[v * 3 + 2]; }
    else { const w = (v - nV0) * 3; posicoes[d * 3] = ex[w]; posicoes[d * 3 + 1] = ex[w + 1]; posicoes[d * 3 + 2] = ex[w + 2]; }
  }
  for (let i = 0; i < indices.length; i++) indices[i] = novoId[indices[i]];
  for (const o of objetosNovos) {
    for (const p of o.partes) {
      if (!(p.numVertices > 0)) continue;
      let primeiro = -1, conta = 0, seguidos = true;
      for (let v = p.primeiroVertice; v < p.primeiroVertice + p.numVertices; v++) {
        if (novoId[v] < 0) continue;
        if (primeiro < 0) primeiro = novoId[v];
        else if (novoId[v] !== primeiro + conta) seguidos = false;
        conta++;
      }
      p.primeiroVertice = primeiro < 0 || !seguidos ? 0 : primeiro;
      p.numVertices = primeiro < 0 || !seguidos ? 0 : conta;
    }
  }
  const placas = malha.placas.map((pl) => ({ ...pl, objetos: pl.objetos.map((io) => mapaObjeto[io]).filter((x) => x >= 0) }));

  if (lev) malha.corSuave = lev.final(indices, n);
  malha.posicoes = posicoes;
  malha.indices = indices;
  malha.objetos = objetosNovos;
  malha.placas = placas;
  malha.pinturaCor = temCodigo ? { codigos: codigos.final(), inicio: codIni.final(), resumo: null } : null;
  if (outros) malha.pinturaOutros = { atributos: outAtr.final(), inicio: outIni.final() };
  if (malha.pinturaCor) atualizarResumo(malha);
  if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;

  // avisos para o Yuri
  if (total.furosGrandes) {
    total.avisos.push(`${total.furosGrandes === 1 ? 'Um furo grande ganhou' : `${total.furosGrandes} furos grandes ganharam`} uma tampa (maior: ${total.maiorFuro.toFixed(0)} mm). A forma que faltava não é adivinhada: confira se a tampa ficou boa.`);
  }
  if (!total.fechada) {
    total.avisos.push('Alguns pontos não fecharam com o conserto leve (partes muito quebradas). O conserto forte (1.11c) vai cuidar disso.');
  }
  if (infoPartes && infoPartes.juntados) {
    total.partes = infoPartes;
  }
  if (novos) { total.novos = novos.final(); total.virados = virados.final(); }
  return total;
}

function ponto(local, v) {
  return [local.V[v * 3], local.V[v * 3 + 1], local.V[v * 3 + 2]];
}

/**
 * Pintura de suporte/costura de um triângulo desvirado: os atributos (texto
 * ` paint_supports="…"`) com cada árvore reescrita para a ordem nova dos cantos.
 */
export function inverterAtributos(bytes) {
  const texto = String.fromCharCode(...bytes);
  const novo = texto.replace(/="([0-9A-Fa-f]+)"/g, (inteiro, hex) => {
    try {
      const nib = textoParaNibbles(hex);
      const inv = inverterCodigo(nib, 0, nib.length);
      return inv && inv.length ? `="${nibblesParaTexto(Uint8Array.from(inv))}"` : inteiro;
    } catch {
      return inteiro;
    }
  });
  return Uint8Array.from(novo, (c) => c.charCodeAt(0));
}

export { FURO_GRANDE, filamentoDaParte };
