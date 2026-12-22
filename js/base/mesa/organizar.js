// Operação: juntar e separar peças (objetos do 3MF). Pesada (muda a ordem dos
// triângulos): roda no worker, refaz a tela e grava um ponto de restauração.
//
// Receita:
//   { acao: 'juntar', objetos: [índices], nome }   as peças viram UM objeto com várias partes
//                                                  (como "montar" no Bambu Studio); cada parte
//                                                  mantém o filamento e a pintura dela
//   { acao: 'separar', objetos: [índices], nome }  cada parte vira uma peça; numa peça de uma
//                                                  parte só, cada casca solta vira uma peça
//                                                  (uma casca dentro da caixa de outra fica com ela)
// Os vértices não mudam de lugar: só a ordem dos triângulos e a lista de objetos.

import { levarParaPlaca } from '../placas.js';
import { compor, inversa, IDENTIDADE_T } from '../pecas.js';
import { filamentoDaParte } from '../projeto.js';
import { atualizarResumo } from '../pintura.js';

export const organizar = {
  tipo: 'organizar',
  editavel: false,
  pesada: true,
  limpaSelecao: true,

  rotulo(p) {
    const quem = p.nome ? ` ${p.nome}` : '';
    return p.acao === 'juntar' ? `Juntar${quem}` : `Separar${quem}`;
  },

  aplicar(malha, p) {
    const objetos = [...new Set(p.objetos || [])].filter((io) => Number.isInteger(io)).sort((a, b) => a - b);
    for (const io of objetos) if (!malha.objetos[io]) throw new Error('Essa peça não existe mais.');
    let info;
    if (p.acao === 'juntar') info = juntar(malha, objetos);
    else if (p.acao === 'separar') info = separar(malha, objetos);
    else throw new Error(`Ação desconhecida: ${p.acao}`);
    if (malha.pinturaCor) atualizarResumo(malha);
    if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
    return { volta: null, tela: 'refazer', info };
  },
};

/**
 * Põe os triângulos na ordem nova (ordem[i] = triângulo antigo que vai para a posição i)
 * e leva junto a pintura e a cor suave. Os vértices ficam onde estão.
 */
export function reordenarTriangulos(malha, ordem) {
  const n = ordem.length;
  const idx = malha.indices;
  const novos = new Uint32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const t = ordem[i] * 3;
    novos[i * 3] = idx[t]; novos[i * 3 + 1] = idx[t + 1]; novos[i * 3 + 2] = idx[t + 2];
  }
  malha.indices = novos;
  const mover = (pint, campo) => {
    if (!pint) return null;
    const dados = pint[campo], ini = pint.inicio;
    const novo = new Uint8Array(dados.length);
    const inicio = new Uint32Array(n + 1);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const t = ordem[i];
      inicio[i] = k;
      novo.set(dados.subarray(ini[t], ini[t + 1]), k);
      k += ini[t + 1] - ini[t];
    }
    inicio[n] = k;
    return campo === 'codigos' ? { codigos: novo, inicio, resumo: null } : { atributos: novo, inicio };
  };
  malha.pinturaCor = mover(malha.pinturaCor, 'codigos');
  malha.pinturaOutros = mover(malha.pinturaOutros, 'atributos');
  if (malha.corSuave) {
    const cs = new Uint8Array(n * 9);
    for (let i = 0; i < n; i++) cs.set(malha.corSuave.subarray(ordem[i] * 9, ordem[i] * 9 + 9), i * 9);
    malha.corSuave = cs;
  }
}

// --- juntar ----------------------------------------------------------------------

export function juntar(malha, lista) {
  if (lista.length < 2) throw new Error('Escolha pelo menos duas peças para juntar.');
  levarParaPlaca(malha);
  const dentro = new Set(lista);
  const primeiro = lista[0];
  const base = malha.objetos[primeiro];
  const M0 = base.matriz || IDENTIDADE_T;
  const M0i = inversa(M0);
  // ordem dos objetos: os de fora ficam onde estão; o objeto juntado entra no lugar do primeiro
  const ordemObj = [];
  malha.objetos.forEach((_, io) => {
    if (io === primeiro) ordemObj.push('junto');
    else if (!dentro.has(io)) ordemObj.push(io);
  });
  const ordem = [];
  const objetos = [];
  const novoIndice = new Int32Array(malha.objetos.length).fill(-1);
  for (const item of ordemObj) {
    const inicio = ordem.length;
    if (item === 'junto') {
      const partes = [];
      for (const io of lista) {
        const o = malha.objetos[io];
        const Mi = o.matriz || IDENTIDADE_T;
        for (const pt of o.partes) {
          const desloc = ordem.length + (pt.primeiroTriangulo - o.primeiroTriangulo);
          partes.push({
            ...pt,
            nome: o.partes.length > 1 ? `${o.nome} › ${pt.nome}` : o.nome,
            primeiroTriangulo: desloc,
            matriz: compor(compor(pt.matriz || IDENTIDADE_T, Mi), M0i),
            extrusora: filamentoDaParte(pt, o),
            config: (pt.config || []).map((x) => [...x]),
          });
        }
        for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) ordem.push(t);
        novoIndice[io] = objetos.length;
      }
      objetos.push({
        ...base,
        primeiroTriangulo: inicio,
        numTriangulos: ordem.length - inicio,
        matriz: [...M0],
        montagem: null,
        partes,
      });
    } else {
      const o = malha.objetos[item];
      const desloc = inicio - o.primeiroTriangulo;
      for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) ordem.push(t);
      for (const pt of o.partes) pt.primeiroTriangulo += desloc;
      o.primeiroTriangulo = inicio;
      novoIndice[item] = objetos.length;
      objetos.push(o);
    }
  }
  reordenarTriangulos(malha, ordem);
  malha.objetos = objetos;
  const juntado = novoIndice[primeiro];
  malha.placas = malha.placas.map((pl) => {
    const lst = [...new Set(pl.objetos.map((io) => novoIndice[io]).filter((x) => x >= 0))];
    return { ...pl, objetos: lst.sort((a, b) => a - b) };
  });
  // o objeto juntado fica só numa placa (a do primeiro)
  const placaDoPrimeiro = malha.placas.findIndex((pl) => pl.objetos.includes(juntado));
  malha.placas.forEach((pl, ip) => { if (ip !== placaDoPrimeiro) pl.objetos = pl.objetos.filter((x) => x !== juntado); });
  return { pecas: 1, objeto: juntado, avisos: [] };
}

// --- separar ---------------------------------------------------------------------

function separar(malha, lista) {
  if (!lista.length) throw new Error('Escolha uma peça para separar.');
  const novos = []; // por objeto antigo: lista de objetos novos (ou o próprio)
  const ordem = new Uint32Array(malha.indices.length / 3);
  for (let t = 0; t < ordem.length; t++) ordem[t] = t;
  let separadas = 0, juntas = false;
  const dentro = new Set(lista);
  malha.objetos.forEach((o, io) => {
    if (!dentro.has(io)) { novos.push([o]); return; }
    if (o.partes.length > 1) {
      // cada parte vira uma peça (a posição da parte passa para a peça)
      const lst = o.partes.map((pt) => ({
        ...o,
        nome: pt.nome || o.nome,
        primeiroTriangulo: pt.primeiroTriangulo,
        numTriangulos: pt.numTriangulos,
        matriz: compor(pt.matriz || IDENTIDADE_T, o.matriz || IDENTIDADE_T),
        montagem: null,
        extrusora: filamentoDaParte(pt, o),
        config: (o.config || []).map((x) => [...x]),
        partes: [{ ...pt, matriz: [...IDENTIDADE_T], extrusora: filamentoDaParte(pt, o) }],
      }));
      // sem posição (STL): a peça continua sem posição
      if (!o.matriz) for (const x of lst) x.matriz = null;
      separadas += lst.length;
      novos.push(lst);
      return;
    }
    const grupos = cascas(malha, o);
    if (grupos.length < 2) { if (grupos.absorvidas) juntas = true; novos.push([o]); return; }
    // os triângulos de cada casca ficam juntos, dentro da faixa do objeto
    let k = o.primeiroTriangulo;
    const lst = [];
    grupos.forEach((g, i) => {
      const ini = k;
      for (const t of g) ordem[k++] = t;
      const nome = `${o.nome} · ${i + 1}`;
      const pt = o.partes[0];
      lst.push({
        ...o,
        nome,
        primeiroTriangulo: ini,
        numTriangulos: g.length,
        matriz: o.matriz ? [...o.matriz] : null,
        montagem: null,
        config: (o.config || []).map((x) => [...x]),
        partes: [{ ...pt, nome, primeiroTriangulo: ini, numTriangulos: g.length, primeiroVertice: 0, numVertices: 0, config: (pt.config || []).map((x) => [...x]) }],
      });
    });
    separadas += lst.length;
    novos.push(lst);
  });
  if (!separadas && juntas) throw new Error('Não separei: a peça tem pedaços soltos, mas eles ficam dentro do contorno do maior (pode ser uma parede de dentro). Para tirar um, selecione com a varinha no modo Casca e use "Recortar seleção".');
  if (!separadas) throw new Error('Não há o que separar: a peça tem uma parte só e é uma casca só.');
  reordenarTriangulos(malha, ordem);
  const mapa = [];
  const objetos = [];
  novos.forEach((lst, io) => {
    mapa[io] = [];
    for (const o of lst) { mapa[io].push(objetos.length); objetos.push(o); }
  });
  malha.objetos = objetos;
  malha.placas = malha.placas.map((pl) => ({ ...pl, objetos: pl.objetos.flatMap((io) => mapa[io] || []).sort((a, b) => a - b) }));
  return { pecas: separadas, avisos: [] };
}

/**
 * Cascas soltas de um objeto (triângulos ligados por vértices em comum), cada uma
 * como lista de triângulos. Uma casca dentro da caixa de outra (a parede de dentro
 * de uma peça oca, um olho dentro da cabeça) fica junto com ela.
 */
export function cascas(malha, o) {
  const idx = malha.indices, p = malha.posicoes;
  const t0 = o.primeiroTriangulo, nt = o.numTriangulos;
  const pai = new Map();
  const achar = (v) => {
    let r = v;
    while (pai.get(r) !== r) r = pai.get(r);
    let x = v;
    while (pai.get(x) !== r) { const y = pai.get(x); pai.set(x, r); x = y; }
    return r;
  };
  const unir = (a, b) => { const ra = achar(a), rb = achar(b); if (ra !== rb) pai.set(ra, rb); };
  for (let t = t0; t < t0 + nt; t++) for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k]; if (!pai.has(v)) pai.set(v, v); }
  for (let t = t0; t < t0 + nt; t++) { unir(idx[t * 3], idx[t * 3 + 1]); unir(idx[t * 3], idx[t * 3 + 2]); }
  const grupos = new Map();
  for (let t = t0; t < t0 + nt; t++) {
    const r = achar(idx[t * 3]);
    if (!grupos.has(r)) grupos.set(r, []);
    grupos.get(r).push(t);
  }
  let lista = [...grupos.values()].map((tris) => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k] * 3;
      for (let e = 0; e < 3; e++) { if (p[v + e] < min[e]) min[e] = p[v + e]; if (p[v + e] > max[e]) max[e] = p[v + e]; }
    }
    return { tris, min, max, vol: (max[0] - min[0]) * (max[1] - min[1]) * (max[2] - min[2]) };
  });
  // as maiores primeiro; cada casca dentro da caixa de uma maior vai junto com ela
  lista.sort((a, b) => b.vol - a.vol);
  const ficam = [];
  for (const c of lista) {
    const dona = ficam.find((d) => [0, 1, 2].every((e) => c.min[e] >= d.min[e] - 1e-6 && c.max[e] <= d.max[e] + 1e-6));
    if (dona) dona.tris.push(...c.tris);
    else ficam.push(c);
  }
  // em ordem de aparição (a primeira casca da peça continua primeiro)
  const absorvidas = lista.length - ficam.length;
  lista = ficam.map((c) => c.tris.sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]);
  lista.absorvidas = absorvidas; // cascas que ficaram com a maior
  return lista;
}
