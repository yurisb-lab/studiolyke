// Operação: mover (e, a partir da etapa 1.10b, girar, mudar o tamanho e espelhar)
// peças inteiras. Leve: roda na hora, sem worker.
//
// Receita: { acao, objetos: [índices], matriz: T (12 números, convenção do 3MF), nome }
//   acao  'mover' | 'centralizar' | 'baixar' | 'posicao' | 'girar' | 'tamanho' | 'espelhar' |
//         'deitar' | 'caber', só para o rótulo
//   nome  nome da peça (ou "3 peças"), só para o rótulo
//   eixo, graus (girar, espelhar), fatores [fx, fy, fz] (tamanho), caber (girar para caber
//         na A1, etapa 2.4a): também só para o rótulo
//   matrizes  (opcional) uma T por objeto, no lugar de "matriz" (ex.: baixar cada um até a mesa)
// A peça que cai no meio de outra placa passa a ser dessa placa.
//
// Volta: só o deslocamento, quando a T só desloca (desfazer exato e barato); senão,
// as posições antigas dos vértices mexidos. O app mexe a malha da tela junto
// (transformacoes), sem refazê-la.

import { levarParaPlaca, deslocarObjeto } from '../placas.js';
import {
  soDesloca, inversa, translacao, compor, determinante, verticesDosObjetos,
  transformarVertices, inverterOrdem, atualizarPlacasPeloCentro, atualizarTamanhos,
} from '../pecas.js';

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export const ROTULOS = {
  mover: 'Mover',
  posicao: 'Posição',
  centralizar: 'Centralizar na placa',
  baixar: 'Baixar até a mesa',
  girar: 'Girar',
  tamanho: 'Tamanho',
  espelhar: 'Espelhar',
  deitar: 'Deitar pela face',
  caber: 'Caber na mesa',
  subir: 'Subir ou descer',
  alinhar: 'Alinhar',
  encostar: 'Encostar',
  distancia: 'Distância de',
};

export const transformar = {
  tipo: 'transformar',
  editavel: false,

  rotulo(p) {
    const base = ROTULOS[p.acao] || 'Mover';
    const quem = p.nome ? ` ${p.nome}` : '';
    if ((p.acao === 'mover' || p.acao === 'posicao') && p.matriz && soDesloca(p.matriz)) {
      const d = [p.matriz[9], p.matriz[10], p.matriz[11]];
      const partes = ['X', 'Y', 'Z'].map((e, i) => (Math.abs(d[i]) >= 0.005 ? `${e} ${d[i] > 0 ? '+' : '−'}${fmt(Math.abs(d[i]))}` : '')).filter(Boolean);
      return `${base}${quem}${partes.length ? ` (${partes.join(', ')} mm)` : ''}`;
    }
    if (p.acao === 'girar' && p.caber) return `Girar${quem} para caber na A1`;
    if (p.acao === 'girar' && p.eixo) return `${base}${quem} ${fmt(p.graus)}° em ${p.eixo.toUpperCase()}`;
    if (p.acao === 'espelhar' && p.eixo) return `${base}${quem} em ${p.eixo.toUpperCase()}`;
    if (p.acao === 'tamanho' && p.arquivo) return `Tamanho do arquivo${quem}`;
    if ((p.acao === 'tamanho' || p.acao === 'caber') && p.fatores) {
      const [a, b, c] = p.fatores.map((f) => fmt(f * 100));
      return `${base}${quem} ${a === b && b === c ? `${a} %` : `${a} × ${b} × ${c} %`}`;
    }
    return `${base}${quem}`;
  },

  aplicar(malha, p) {
    const objetos = [...new Set(p.objetos || [])].filter((io) => Number.isInteger(io));
    if (!objetos.length) throw new Error('Nenhuma peça escolhida.');
    for (const io of objetos) if (!malha.objetos[io]) throw new Error('Essa peça não existe mais.');
    const Ts = objetos.map((_, k) => (p.matrizes ? p.matrizes[k] : p.matriz));
    for (const T of Ts) {
      if (!T || T.length !== 12 || T.some((x) => !Number.isFinite(x))) throw new Error('Movimento inválido.');
      if (Math.abs(determinante(T)) < 1e-9) throw new Error('Tamanho zero não dá.');
    }
    // a conferência de peças grudadas vem antes de mexer em qualquer coisa
    const marcas = objetos.map((io) => verticesDosObjetos(malha, [io]));
    const volta = {
      placas: copiarPlacas(malha.placas),
      matrizes: malha.objetos.map((o) => o.matriz),
      montagens: malha.objetos.map((o) => o.montagem || null),
      tamanhos: malha.objetos.map((o) => o.tamanho || null),
      levar: null, // deslocamento de cada objeto ao ir para o espaço da placa (STL/OBJ)
      d: null, // deslocamento de cada objeto (T só desloca)
      vertices: null, posicoes: null, // posições antigas (T gira, escala ou espelha)
      espelhados: [],
    };
    const combinadas = new Map(); // objeto -> T total na tela
    const levar = levarParaPlaca(malha);
    if (levar.length) {
      volta.levar = new Float64Array(malha.objetos.length * 3);
      for (const { objeto, d } of levar) {
        volta.levar.set(d, objeto * 3);
        combinadas.set(objeto, translacao(d));
      }
    }
    const todasDeslocam = Ts.every(soDesloca);
    if (todasDeslocam) {
      volta.d = new Float64Array(malha.objetos.length * 3);
      objetos.forEach((io, k) => {
        const d = [Ts[k][9], Ts[k][10], Ts[k][11]];
        deslocarSemConferir(malha, io, d, marcas[k]);
        volta.d[io * 3] += d[0]; volta.d[io * 3 + 1] += d[1]; volta.d[io * 3 + 2] += d[2];
      });
    } else {
      let n = 0;
      for (const m of marcas) for (let v = 0; v < m.length; v++) if (m[v]) n++;
      volta.vertices = new Uint32Array(n);
      volta.posicoes = new Float64Array(n * 3);
      const pos = malha.posicoes;
      let i = 0;
      for (const m of marcas) {
        for (let v = 0; v < m.length; v++) {
          if (!m[v]) continue;
          volta.vertices[i] = v;
          volta.posicoes[i * 3] = pos[v * 3]; volta.posicoes[i * 3 + 1] = pos[v * 3 + 1]; volta.posicoes[i * 3 + 2] = pos[v * 3 + 2];
          i++;
        }
      }
      objetos.forEach((io, k) => {
        transformarVertices(malha, [io], Ts[k], marcas[k]);
        if (determinante(Ts[k]) < 0) volta.espelhados.push(io);
      });
    }
    objetos.forEach((io, k) => {
      const antes = combinadas.get(io);
      combinadas.set(io, antes ? compor(antes, Ts[k]) : Ts[k]);
    });
    atualizarPlacasPeloCentro(malha, objetos);
    atualizarTamanhos(malha, objetos);
    if (malha.arquivo3mf) malha.arquivo3mf.ordemPreservada = malha.arquivo3mf.ordemPreservada && todasDeslocam;
    const voltaBytes = 512 + (volta.d ? volta.d.byteLength : 0) + (volta.levar ? volta.levar.byteLength : 0)
      + (volta.vertices ? volta.vertices.byteLength + volta.posicoes.byteLength : 0);
    return {
      volta,
      voltaBytes,
      transformacoes: [...combinadas].map(([objeto, matriz]) => ({ objeto, matriz })),
      tela: 'mover',
    };
  },

  desfazer(malha, p, volta) {
    const pos = malha.posicoes;
    const telas = new Map();
    const juntar = (io, T) => { const a = telas.get(io); telas.set(io, a ? compor(a, T) : T); };
    const objetos = [...new Set(p.objetos || [])];
    if (volta.vertices) {
      // a tela desfaz pela inversa (a malha volta exata pelas posições guardadas)
      for (const io of objetos) {
        const k = objetos.indexOf(io);
        const T = p.matrizes ? p.matrizes[k] : p.matriz;
        juntar(io, inversa(T));
      }
      const vs = volta.vertices, ps = volta.posicoes;
      for (let i = 0; i < vs.length; i++) {
        const v = vs[i] * 3;
        pos[v] = ps[i * 3]; pos[v + 1] = ps[i * 3 + 1]; pos[v + 2] = ps[i * 3 + 2];
      }
      // trocar o 2º e o 3º canto de novo volta à ordem de antes
      for (const io of volta.espelhados) inverterOrdem(malha, malha.objetos[io].primeiroTriangulo, malha.objetos[io].numTriangulos);
    }
    if (volta.d) {
      malha.objetos.forEach((o, io) => {
        const d = [-volta.d[io * 3], -volta.d[io * 3 + 1], -volta.d[io * 3 + 2]];
        if (!d[0] && !d[1] && !d[2]) return;
        deslocarSemConferir(malha, io, d);
        juntar(io, translacao(d));
      });
    }
    if (volta.levar) {
      malha.objetos.forEach((o, io) => {
        const d = [-volta.levar[io * 3], -volta.levar[io * 3 + 1], -volta.levar[io * 3 + 2]];
        if (!d[0] && !d[1] && !d[2]) return;
        deslocarSemConferir(malha, io, d);
        juntar(io, translacao(d));
      });
    }
    malha.objetos.forEach((o, io) => {
      o.matriz = volta.matrizes[io];
      o.montagem = volta.montagens[io];
      o.tamanho = volta.tamanhos[io];
    });
    malha.placas = copiarPlacas(volta.placas);
    return { transformacoes: [...telas].map(([objeto, matriz]) => ({ objeto, matriz })), tela: 'mover' };
  },
};

/** Desloca os vértices de um objeto (já conferido que não está grudado em outro). */
function deslocarSemConferir(malha, io, d, marca = null) {
  if (!marca) {
    deslocarObjeto(malha, io, d);
    return;
  }
  const p = malha.posicoes;
  for (let v = 0; v < marca.length; v++) {
    if (!marca[v]) continue;
    p[v * 3] += d[0]; p[v * 3 + 1] += d[1]; p[v * 3 + 2] += d[2];
  }
  const o = malha.objetos[io];
  if (o.matriz) {
    const m = [...o.matriz];
    m[9] += d[0]; m[10] += d[1]; m[11] += d[2];
    o.matriz = m;
  }
  o.montagem = null;
}

function copiarPlacas(lista) {
  return (lista || []).map((pl) => ({ ...pl, objetos: [...pl.objetos], config: (pl.config || []).map((x) => [...x]) }));
}
