// Operação: deixar a peça oca (7.6), com parede escolhida, telhado de 45° por dentro e furo embaixo.
//
// Receita: { objetos: [i…], nome, parede, nervuras, furo (Ø em mm, 0 = sem) }
// O vão é achado numa grade (nucleo/oco.js), vira um sólido liso e sai das partes por dentro. A
// casca de fora, as cores e a pintura não mudam.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { todasAsPartes } from '../../base/projeto.js';
import { acharVao, ErroOco } from '../nucleo/oco.js';
import { prepararParte, trocarCorpo, ErroNaPeca } from './na-peca.js';
import { FICHAS } from '../fichas.js';

export const oco = {
  ...FICHAS.oco,

  aplicar(malha, p, { aoProgresso = null } = {}) {
    return { volta: null, tela: 'refazer', info: deixarOco(malha, p, aoProgresso) };
  },
};

const partesDo = (malha, objeto) => todasAsPartes(malha).map((x, k) => ({ ...x, k })).filter((x) => x.objeto === objeto && (!x.parte.subtipo || x.parte.subtipo === 'normal_part'));

/** O vão pronto para tirar: { solido (com os furos), info }. guardar: o que liberar no fim. */
function solidoDoVao(malha, io, p, guardar, aoProgresso) {
  if (!temBiblioteca('manifold')) throw new ErroNaPeca('Uma parte do app (manifold) não carregou. Confira a internet e tente de novo.');
  const { Manifold } = biblioteca('manifold'), objeto = malha.objetos[io];
  if (!objeto) throw new ErroNaPeca('A peça não está mais na mesa.');
  const v = acharVao(malha.posicoes, malha.indices, partesDo(malha, objeto).map(({ parte }) => [parte.primeiroTriangulo, parte.primeiroTriangulo + parte.numTriangulos]), p, aoProgresso);
  const { campo, n: [nx, ny, nz], h, o } = v, A = nx * ny;
  const valor = ([x, y, z]) => {
    const a = (x - o[0]) / h, b = (y - o[1]) / h, c = (z - o[2]) / h, i = Math.floor(a), j = Math.floor(b), k = Math.floor(c);
    if (i < 0 || j < 0 || k < 0 || i > nx - 2 || j > ny - 2 || k > nz - 2) return -h;
    const u = a - i, s = b - j, t = c - k, q = k * A + j * nx + i, l = (q0) => (campo[q0] * (1 - u) + campo[q0 + 1] * u) * (1 - s) + (campo[q0 + nx] * (1 - u) + campo[q0 + nx + 1] * u) * s;
    return l(q) * (1 - t) + l(q + A) * t;
  };
  const cru = guardar(Manifold.levelSet(valor, { min: [...o], max: [o[0] + (nx - 1) * h, o[1] + (ny - 1) * h, o[2] + (nz - 1) * h] }, 1.6 * h, 0));
  const liso = guardar(cru.simplify(h / 2.5));
  if (liso.isEmpty()) throw new ErroNaPeca('Não consegui montar o vão de dentro. Tente uma parede mais fina.');
  const furos = v.furos.map((f) => guardar(guardar(Manifold.cylinder(f.z1 - f.z0, f.r, f.r, 40)).translate([f.x, f.y, f.z0])));
  const solido = furos.length ? guardar(Manifold.union([liso, ...furos])) : liso;
  const semFuro = Number(p.furo) > 0 ? v.vaos - v.furos.length : 0, avisos = [];
  if (semFuro) avisos.push(!v.furos.length ? 'Não achei lugar para o furo embaixo: a peça apoia pouco na mesa ou a sola é pequena. O vão ficou fechado, e imprime do mesmo jeito.' : `${semFuro === 1 ? 'Um vão ficou fechado' : `${semFuro} vãos ficaram fechados`}, sem furo: não há sola embaixo. Imprime do mesmo jeito.`);
  return { solido, info: { parede: v.parede, volume: liso.volume(), peca: v.peca, vaos: v.vaos, furos: v.furos.length, avisos } };
}

/** O corpo menos o vão. Cascas que se atravessam (cabelo dentro da cabeça) são juntadas antes: o miolo delas também sai. */
function tirar(m, solido, guardar) {
  const cascas = m.decompose();
  cascas.forEach(guardar);
  if (cascas.length < 2 || cascas.some((c) => c.volume() <= 0)) return guardar(m.subtract(solido));
  return guardar(biblioteca('manifold').Manifold.union(cascas.map((c) => guardar(c.subtract(solido)))));
}

/** Uma peça de cada vez. fazer(io, guardar, aoProgresso) → info. Peça fina no meio de várias só vira aviso. */
function emCadaPeca(malha, p, aoProgresso, fazer) {
  const lista = (p.objetos || []).filter((io) => malha.objetos[io]), r = { parede: Number(p.parede), volume: 0, peca: 0, vaos: 0, furos: 0, pecas: 0, avisos: [] };
  let erro = new ErroNaPeca('A peça não está mais na mesa.');
  lista.forEach((io, n) => {
    const lixo = [], guardar = (x) => { lixo.push(x); return x; }, nome = malha.objetos[io].nome;
    try {
      const i = fazer(io, guardar, aoProgresso && ((x) => aoProgresso((n + x) / lista.length)));
      for (const c of ['volume', 'peca', 'vaos', 'furos']) r[c] += i[c];
      r.pecas++;
      r.avisos.push(...i.avisos.map((a) => (lista.length > 1 ? `${nome}: ${a}` : a)));
    } catch (e) {
      if (!(e instanceof ErroOco)) throw e;
      erro = e;
      r.avisos.push(`${nome}: ${e.message}`);
    } finally {
      for (const x of lixo) x.delete();
    }
  });
  if (!r.pecas) throw erro;
  return r;
}

/** Muda a malha. Devolve { parede, volume (mm³ do vão), peca (mm³), vaos, furos, pecas, avisos, painel }. */
export function deixarOco(malha, p = {}, aoProgresso = null) {
  const r = emCadaPeca(malha, p, aoProgresso, (io, guardar, anda) => {
    const { solido, info } = solidoDoVao(malha, io, p, guardar, anda);
    let mudou = 0;
    for (const { k } of partesDo(malha, malha.objetos[io])) {
      const pega = prepararParte(malha, k, guardar), corpo = tirar(pega.entrada.m, solido, guardar);
      if (pega.entrada.m.volume() - corpo.volume() < 0.01) continue; // o vão não chega nesta parte
      if (corpo.status() !== 'NoError' || corpo.isEmpty()) throw new ErroNaPeca('A conta do vão falhou nesta peça. Use Consertar › Conferir e tente de novo.');
      trocarCorpo(malha, pega, corpo, pega.filamento);
      mudou++;
    }
    if (!mudou) throw new ErroOco('A peça já está oca.');
    return info;
  });
  return { ...r, painel: { avisos: r.avisos } };
}

/** A prévia: os triângulos do vão (9 números cada) e o resumo. Não muda a malha. */
export function verOco(malha, p, aoProgresso = null) {
  const listas = [], r = emCadaPeca(malha, p, aoProgresso, (io, guardar, anda) => {
    const { solido, info } = solidoDoVao(malha, io, p, guardar, anda), s = solido.getMesh(), pos = new Float32Array(s.triVerts.length * 3);
    for (let i = 0; i < s.triVerts.length; i++) for (let e = 0; e < 3; e++) pos[i * 3 + e] = s.vertProperties[s.triVerts[i] * s.numProp + e];
    listas.push(pos);
    return info;
  }), pos = new Float32Array(listas.reduce((n, l) => n + l.length, 0));
  let n = 0;
  for (const l of listas) { pos.set(l, n); n += l.length; }
  return { ...r, pos };
}
