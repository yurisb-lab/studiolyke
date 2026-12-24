// Operação: excluir e duplicar peças inteiras (objetos do 3MF). Pesada: muda a
// lista de triângulos, então roda no worker, refaz a tela e grava um ponto de
// restauração (refazer = reabrir pelo ponto).
//
// Receita:
//   { acao: 'excluir', objetos: [índices], nome }
//   { acao: 'duplicar', objetos: [índices], copias: 1…50, nome }
//   { acao: 'repetir', objetos, lugares: [T…], jeito, nome }  uma cópia por lugar, com a peça
//        levada pela T (12 números, como em transformar): repetir em linha, em grade, em
//        círculo e a outra metade espelhada (aba Criar, C3c e C3d)
// Em "duplicar", as cópias vão para o lugar livre mais perto do centro da mesma placa; sem lugar,
// para uma placa nova. Cada cópia leva a pintura, a cor suave, os filamentos e os
// ajustes da peça (é o mesmo que copiar e colar).

import { IMPRESSORA } from '../../config.js';
import { levarParaPlaca, caixaDoObjeto, origemPlaca, acharLugar, deslocarObjeto, verticesDoObjeto } from '../placas.js';
import { determinante, transformarVertices, atualizarPlacasPeloCentro } from '../pecas.js';
import { atualizarResumo } from '../pintura.js';
import { novaPlaca } from './placas.js';

export const MAX_COPIAS = 50;
export const MAX_LUGARES = 400; // cópias de uma vez no Repetir

export const pecas = {
  tipo: 'pecas',
  editavel: false,
  pesada: true,
  limpaSelecao: true,

  rotulo(p) {
    const quem = p.nome ? ` ${p.nome}` : '';
    if (p.acao === 'excluir') return `Excluir${quem}`;
    if (p.acao === 'repetir') return `${p.jeito === 'metade' ? 'Outra metade de' : 'Repetir'}${quem}${p.jeito === 'metade' ? '' : ` (+${(p.lugares || []).length})`}`;
    const n = Math.max(1, p.copias | 0);
    return `Duplicar${quem}${n > 1 ? ` (${n} cópias)` : ''}`;
  },

  aplicar(malha, p) {
    const objetos = [...new Set(p.objetos || [])].filter((io) => Number.isInteger(io)).sort((a, b) => a - b);
    if (!objetos.length) throw new Error('Nenhuma peça escolhida.');
    for (const io of objetos) if (!malha.objetos[io]) throw new Error('Essa peça não existe mais.');
    let info;
    if (p.acao === 'excluir') info = excluir(malha, objetos);
    else if (p.acao === 'duplicar') info = duplicar(malha, objetos, Math.min(MAX_COPIAS, Math.max(1, Math.round(Number(p.copias) || 1))));
    else if (p.acao === 'repetir') info = repetir(malha, objetos, p.lugares);
    else throw new Error(`Ação desconhecida: ${p.acao}`);
    if (malha.pinturaCor) atualizarResumo(malha);
    if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = false;
    return { volta: null, tela: 'refazer', info };
  },
};

// --- excluir ---------------------------------------------------------------------

/** Tira as peças da malha. Pode tirar todas: fica a mesa vazia (aba Criar). */
export function excluir(malha, fora) {
  const sai = new Set(fora);
  const nTri = malha.indices.length / 3;
  const ficaTri = new Uint8Array(nTri).fill(1);
  for (const io of fora) {
    const o = malha.objetos[io];
    ficaTri.fill(0, o.primeiroTriangulo, o.primeiroTriangulo + o.numTriangulos);
  }
  // triângulos que ficam, em ordem; novo índice de cada triângulo antigo
  const novoTri = new Int32Array(nTri).fill(-1);
  let nt = 0;
  for (let t = 0; t < nTri; t++) if (ficaTri[t]) novoTri[t] = nt++;
  // vértices usados pelo que fica, na ordem de antes
  const idx = malha.indices, pos = malha.posicoes;
  const nv = pos.length / 3;
  const novoV = new Int32Array(nv).fill(-1);
  for (let t = 0; t < nTri; t++) {
    if (!ficaTri[t]) continue;
    for (let k = 0; k < 3; k++) novoV[idx[t * 3 + k]] = 0;
  }
  let n = 0;
  for (let v = 0; v < nv; v++) if (novoV[v] === 0) novoV[v] = n++;
  const posicoes = new pos.constructor(n * 3);
  for (let v = 0; v < nv; v++) {
    const d = novoV[v];
    if (d < 0) continue;
    posicoes[d * 3] = pos[v * 3]; posicoes[d * 3 + 1] = pos[v * 3 + 1]; posicoes[d * 3 + 2] = pos[v * 3 + 2];
  }
  const indices = new Uint32Array(nt * 3);
  for (let t = 0, i = 0; t < nTri; t++) {
    if (!ficaTri[t]) continue;
    indices[i++] = novoV[idx[t * 3]]; indices[i++] = novoV[idx[t * 3 + 1]]; indices[i++] = novoV[idx[t * 3 + 2]];
  }
  malha.pinturaCor = filtrarPorTriangulo(malha.pinturaCor, 'codigos', ficaTri, nt);
  malha.pinturaOutros = filtrarPorTriangulo(malha.pinturaOutros, 'atributos', ficaTri, nt);
  if (malha.corSuave) {
    const cs = new Uint8Array(nt * 9);
    for (let t = 0; t < nTri; t++) if (ficaTri[t]) cs.set(malha.corSuave.subarray(t * 9, t * 9 + 9), novoTri[t] * 9);
    malha.corSuave = cs;
  }
  // objetos e partes: faixas novas
  const novoObj = new Int32Array(malha.objetos.length).fill(-1);
  const objetos = [];
  malha.objetos.forEach((o, io) => {
    if (sai.has(io)) return;
    novoObj[io] = objetos.length;
    const t0 = novoTri[o.primeiroTriangulo];
    o.primeiroTriangulo = t0;
    for (const pt of o.partes) {
      pt.primeiroTriangulo = novoTri[pt.primeiroTriangulo];
      ajustarFaixaDeVertices(pt, novoV);
    }
    objetos.push(o);
  });
  malha.posicoes = posicoes;
  malha.indices = indices;
  malha.objetos = objetos;
  malha.placas = malha.placas.map((pl) => ({
    ...pl,
    objetos: pl.objetos.filter((io) => novoObj[io] >= 0).map((io) => novoObj[io]),
  }));
  return { pecas: fora.length, avisos: [] };
}

function filtrarPorTriangulo(pint, campo, fica, nt) {
  if (!pint) return null;
  const ini = pint.inicio, dados = pint[campo];
  let total = 0;
  for (let t = 0; t < fica.length; t++) if (fica[t]) total += ini[t + 1] - ini[t];
  if (!total) return null;
  const novo = new Uint8Array(total);
  const inicio = new Uint32Array(nt + 1);
  let k = 0, j = 0;
  for (let t = 0; t < fica.length; t++) {
    if (!fica[t]) continue;
    inicio[j++] = k;
    novo.set(dados.subarray(ini[t], ini[t + 1]), k);
    k += ini[t + 1] - ini[t];
  }
  inicio[j] = k;
  return campo === 'codigos' ? { codigos: novo, inicio, resumo: null } : { atributos: novo, inicio };
}

/** A faixa de vértices da parte depois de renumerar (vazia se deixou de ser contínua). */
function ajustarFaixaDeVertices(pt, novoV) {
  if (!(pt.numVertices > 0)) return;
  let primeiro = -1, conta = 0, continua = true;
  for (let v = pt.primeiroVertice; v < pt.primeiroVertice + pt.numVertices; v++) {
    const d = novoV[v];
    if (d < 0) { continua = false; continue; }
    if (primeiro < 0) primeiro = d;
    else if (d !== primeiro + conta) continua = false;
    conta++;
  }
  if (!continua || primeiro < 0) { pt.primeiroVertice = 0; pt.numVertices = 0; return; }
  pt.primeiroVertice = primeiro;
  pt.numVertices = conta;
}

// --- duplicar --------------------------------------------------------------------

/** Uma cópia das peças em cada lugar (T leva a peça de agora até lá). */
function repetir(malha, fonte, lugares) {
  if (!Array.isArray(lugares) || !lugares.length) throw new Error('Diga quantas cópias quer.');
  if (lugares.length * fonte.length > MAX_LUGARES) throw new Error(`São cópias demais de uma vez (o limite é ${MAX_LUGARES}).`);
  for (const T of lugares) if (!Array.isArray(T) || T.length !== 12 || !T.every(Number.isFinite) || Math.abs(determinante(T)) < 1e-9) throw new Error('Um dos lugares não vale.');
  const n = malha.objetos.length;
  copiar(malha, fonte, lugares.length);
  const novos = [];
  lugares.forEach((T, c) => fonte.forEach((io, k) => {
    const jo = n + c * fonte.length + k, pl = malha.placas.find((x) => x.objetos.includes(io)) || malha.placas[0];
    transformarVertices(malha, [jo], T, verticesDoObjeto(malha, jo));
    pl.objetos.push(jo);
    novos.push(jo);
  }));
  atualizarPlacasPeloCentro(malha, novos);
  return { pecas: novos.length, novos, avisos: [] };
}

function duplicar(malha, fonte, copias) {
  const { novos, primeiroNovo } = copiar(malha, fonte, copias);
  // lugar das cópias: livre na placa da peça de origem; sem lugar, uma placa nova
  let novasPlacas = 0;
  novos.forEach(({ fonte: io }, k) => {
    const jo = primeiroNovo + k;
    let ip = malha.placas.findIndex((pl) => pl.objetos.includes(io));
    if (ip < 0) ip = 0;
    if (!colocar(malha, jo, ip)) {
      novaPlaca(malha, (o, d) => deslocarObjeto(malha, o, d));
      novasPlacas++;
      if (!colocar(malha, jo, malha.placas.length - 1, true)) throw new Error('Não achei lugar para a cópia.');
    }
  });
  const avisos = novasPlacas ? [`Não coube tudo na mesma placa: ${novasPlacas === 1 ? 'uma placa nova foi criada' : `${novasPlacas} placas novas foram criadas`}.`] : [];
  return { pecas: novos.length, avisos };
}

/** As cópias no fim da malha, em cima das originais (sem placa ainda): { novos, primeiroNovo }. */
function copiar(malha, fonte, copias) {
  levarParaPlaca(malha);
  const idx = malha.indices, pos = malha.posicoes;
  const nTri0 = idx.length / 3, nv0 = pos.length / 3;
  // o que cada cópia leva: triângulos e vértices do objeto (vértices em ordem)
  const moldes = fonte.map((io) => {
    const o = malha.objetos[io];
    const usados = [];
    const mapa = new Map();
    const fim = (o.primeiroTriangulo + o.numTriangulos) * 3;
    const marcados = new Uint8Array(nv0);
    for (let k = o.primeiroTriangulo * 3; k < fim; k++) marcados[idx[k]] = 1;
    for (let v = 0; v < nv0; v++) if (marcados[v]) { mapa.set(v, usados.length); usados.push(v); }
    return { io, o, usados, mapa };
  });
  let somaV = 0, somaT = 0;
  for (const m of moldes) { somaV += m.usados.length; somaT += m.o.numTriangulos; }
  const nv = nv0 + somaV * copias, nt = nTri0 + somaT * copias;
  const posicoes = new pos.constructor(nv * 3);
  posicoes.set(pos);
  const indices = new Uint32Array(nt * 3);
  indices.set(idx);
  const pc = malha.pinturaCor, po = malha.pinturaOutros;
  const cresceu = (pint, campo) => {
    if (!pint) return null;
    let extra = 0;
    for (const m of moldes) extra += pint.inicio[m.o.primeiroTriangulo + m.o.numTriangulos] - pint.inicio[m.o.primeiroTriangulo];
    const dados = new Uint8Array(pint[campo].length + extra * copias);
    dados.set(pint[campo]);
    const inicio = new Uint32Array(nt + 1);
    inicio.set(pint.inicio.subarray(0, nTri0 + 1));
    return { dados, inicio, k: pint.inicio[nTri0] };
  };
  const npc = cresceu(pc, 'codigos'), npo = cresceu(po, 'atributos');
  let cs = null;
  if (malha.corSuave) { cs = new Uint8Array(nt * 9); cs.set(malha.corSuave); }

  const novos = []; // { objeto novo, fonte }
  let v = nv0, t = nTri0;
  for (let c = 0; c < copias; c++) {
    for (const m of moldes) {
      const { o, usados, mapa } = m;
      const baseV = v, baseT = t;
      for (const u of usados) {
        posicoes[v * 3] = pos[u * 3]; posicoes[v * 3 + 1] = pos[u * 3 + 1]; posicoes[v * 3 + 2] = pos[u * 3 + 2];
        v++;
      }
      for (let tt = o.primeiroTriangulo; tt < o.primeiroTriangulo + o.numTriangulos; tt++) {
        for (let e = 0; e < 3; e++) indices[t * 3 + e] = baseV + mapa.get(idx[tt * 3 + e]);
        for (const [src, dst] of [[pc, npc], [po, npo]]) {
          if (!src) continue;
          const campo = src === pc ? 'codigos' : 'atributos';
          dst.inicio[t] = dst.k;
          const a = src.inicio[tt], b = src.inicio[tt + 1];
          dst.dados.set(src[campo].subarray(a, b), dst.k);
          dst.k += b - a;
        }
        if (cs) cs.set(malha.corSuave.subarray(tt * 9, tt * 9 + 9), t * 9);
        t++;
      }
      const desloc = baseT - o.primeiroTriangulo;
      const copia = {
        ...o,
        nome: nomeDaCopia(malha, o.nome, novos),
        primeiroTriangulo: baseT,
        matriz: o.matriz ? [...o.matriz] : null,
        montagem: null,
        config: (o.config || []).map((x) => [...x]),
        partes: o.partes.map((pt) => {
          const np = { ...pt, primeiroTriangulo: pt.primeiroTriangulo + desloc, config: (pt.config || []).map((x) => [...x]) };
          if (pt.numVertices > 0 && mapa.has(pt.primeiroVertice)) {
            const ini = mapa.get(pt.primeiroVertice);
            let ok = true;
            for (let q = 0; q < pt.numVertices && ok; q++) if (mapa.get(pt.primeiroVertice + q) !== ini + q) ok = false;
            np.primeiroVertice = ok ? baseV + ini : 0;
            np.numVertices = ok ? pt.numVertices : 0;
          } else { np.primeiroVertice = 0; np.numVertices = 0; }
          return np;
        }),
      };
      delete copia.tamanho;
      novos.push({ objeto: copia, fonte: m.io });
    }
  }
  for (const dst of [npc, npo]) if (dst) dst.inicio[nt] = dst.k;
  malha.posicoes = posicoes;
  malha.indices = indices;
  if (pc) malha.pinturaCor = { codigos: npc.dados, inicio: npc.inicio, resumo: null };
  if (po) malha.pinturaOutros = { atributos: npo.dados, inicio: npo.inicio };
  if (cs) malha.corSuave = cs;
  const primeiroNovo = malha.objetos.length;
  for (const { objeto } of novos) malha.objetos.push(objeto);

  return { novos, primeiroNovo };
}

/** Põe o objeto jo num lugar livre da placa ip. Devolve false se não coube (forcar: põe no centro). */
function colocar(malha, jo, ip, forcar = false) {
  const pl = malha.placas[ip];
  const n = malha.placas.length;
  const origem = origemPlaca(ip, n);
  const c = caixaDoObjeto(malha, jo);
  const sx = c.max[0] - c.min[0], sy = c.max[1] - c.min[1];
  const ocupadas = pl.objetos.filter((x) => x !== jo).map((x) => caixaDoObjeto(malha, x));
  let lugar = acharLugar(origem, sx, sy, ocupadas);
  if (!lugar) {
    if (!forcar) return false;
    lugar = [origem[0] + IMPRESSORA.mesaX / 2, origem[1] + IMPRESSORA.mesaY / 2];
  }
  deslocarObjeto(malha, jo, [lugar[0] - (c.min[0] + c.max[0]) / 2, lugar[1] - (c.min[1] + c.max[1]) / 2, 0]);
  for (const p of malha.placas) p.objetos = p.objetos.filter((x) => x !== jo);
  pl.objetos = [...pl.objetos, jo].sort((a, b) => a - b);
  return true;
}

/** "Smile (2)", "Smile (3)"…: o primeiro número que ninguém usa. */
function nomeDaCopia(malha, nome, novos) {
  const base = String(nome || 'Peça').replace(/\s\(\d+\)$/, '');
  const usados = new Set([...malha.objetos.map((o) => o.nome), ...novos.map((x) => x.objeto.nome)]);
  for (let i = 2; ; i++) {
    const n = `${base} (${i})`;
    if (!usados.has(n)) return n;
  }
}
