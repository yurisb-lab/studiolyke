// Operação: placas (as mesas do Bambu Studio).
// Receita:
//   { acao: 'nova' }                               cria uma placa vazia no fim
//   { acao: 'remover', placa }                     remove a placa (índice ≥ 1); as peças vão para a placa 1
//   { acao: 'mover', objeto, placa, nome }         leva a peça para a placa (placa = nº de placas: cria uma nova)
//   { acao: 'ordem', placa, para }                 a placa muda de posição na lista (as peças vão junto)
//   { acao: 'nome', placa, nome }                  dá nome à placa (vai para o 3MF)
//   { acao: 'arrumar', placa }                     arruma as peças da placa (placa = null: todas),
//                                                  da maior para a menor, a partir do centro; o
//                                                  que não couber vai para uma placa nova.
//                                                  cada: true = cada placa com as peças dela
//   { acao: 'repartir', placa, grupos: [[peças]] } o primeiro grupo fica na placa e cada um dos
//                                                  outros vai para uma placa nova (3.4b: por cor)
// As peças só andam (translação): a volta guarda o quanto cada uma andou, e o
// desfazer é na hora. O app desloca a malha da tela junto (movimentos).

import { IMPRESSORA } from '../../config.js';
import {
  origemPlaca, deslocarObjeto, levarParaPlaca, caixaDoObjeto, acharLugar,
} from '../placas.js';

export const placas = {
  tipo: 'placas',
  editavel: false,

  rotulo(p) {
    if (p.acao === 'nova') return 'Nova placa';
    if (p.acao === 'remover') return `Placa ${p.placa + 1} removida (peças na placa 1)`;
    if (p.acao === 'ordem') return `Placa ${p.placa + 1} → posição ${p.para + 1}`;
    if (p.acao === 'nome') return `Placa ${p.placa + 1}: nome "${p.nome}"`;
    if (p.acao === 'arrumar' && p.cada) return 'Arrumar cada placa';
    if (p.acao === 'arrumar') return p.placa == null ? 'Arrumar todas as placas' : `Arrumar a placa ${p.placa + 1}`;
    if (p.acao === 'repartir') return `Uma placa para cada cor (${p.grupos.length} placas)`;
    return `${p.nome || 'Peça'} → ${p.nova ? 'placa nova' : `placa ${p.placa + 1}`}`;
  },

  aplicar(malha, p) {
    const objetos = malha.objetos;
    const volta = {
      placas: copiarPlacas(malha.placas),
      matrizes: objetos.map((o) => o.matriz),
      montagens: objetos.map((o) => o.montagem || null),
      d: new Float64Array(objetos.length * 3),
    };
    const mover = (io, d) => {
      deslocarObjeto(malha, io, d);
      volta.d[io * 3] += d[0]; volta.d[io * 3 + 1] += d[1]; volta.d[io * 3 + 2] += d[2];
    };
    try {
      // STL/OBJ: primeiro tudo vai para o espaço da placa (como a exportação faria)
      levarParaPlaca(malha, mover);
      if (p.acao === 'nova') novaPlaca(malha, mover);
      else if (p.acao === 'remover') removerPlaca(malha, p.placa, mover);
      else if (p.acao === 'mover') moverParaPlaca(malha, p.objeto, p.placa, mover);
      else if (p.acao === 'ordem') mudarOrdem(malha, p.placa, p.para, mover);
      else if (p.acao === 'nome') darNome(malha, p.placa, p.nome);
      else if (p.acao === 'arrumar' && p.cada) malha.placas.map((_, i) => i).forEach((i) => arrumar(malha, i, mover));
      else if (p.acao === 'arrumar') arrumar(malha, p.placa, mover);
      else if (p.acao === 'repartir') for (const g of p.grupos.slice(1)) paraPlacasNovas(malha, g, mover);
      else throw new Error(`Ação de placa desconhecida: ${p.acao}`);
    } catch (erro) {
      placas.desfazer(malha, p, volta);
      throw erro;
    }
    return { volta, voltaBytes: volta.d.byteLength + 256, movimentos: movimentosDe(volta.d, 1), tela: 'mover' };
  },

  desfazer(malha, p, volta) {
    const pos = malha.posicoes, idx = malha.indices;
    const marca = new Uint8Array(pos.length / 3);
    malha.objetos.forEach((o, io) => {
      const dx = -volta.d[io * 3], dy = -volta.d[io * 3 + 1], dz = -volta.d[io * 3 + 2];
      if (dx || dy || dz) {
        marca.fill(0);
        const fim = (o.primeiroTriangulo + o.numTriangulos) * 3;
        for (let k = o.primeiroTriangulo * 3; k < fim; k++) marca[idx[k]] = 1;
        for (let v = 0; v < marca.length; v++) {
          if (!marca[v]) continue;
          pos[v * 3] += dx; pos[v * 3 + 1] += dy; pos[v * 3 + 2] += dz;
        }
      }
      o.matriz = volta.matrizes[io];
      o.montagem = volta.montagens[io];
    });
    malha.placas = copiarPlacas(volta.placas);
    return { movimentos: movimentosDe(volta.d, -1), tela: 'mover' };
  },
};

function copiarPlacas(lista) {
  return (lista || []).map((pl) => ({ ...pl, objetos: [...pl.objetos], config: (pl.config || []).map((x) => [...x]) }));
}

function movimentosDe(d, sinal) {
  const r = [];
  for (let io = 0; io < d.length / 3; io++) {
    if (d[io * 3] || d[io * 3 + 1] || d[io * 3 + 2]) r.push({ objeto: io, d: [sinal * d[io * 3], sinal * d[io * 3 + 1], sinal * d[io * 3 + 2]] });
  }
  return r;
}

/**
 * Troca a lista de placas e leva as peças de cada placa para o novo lugar dela
 * (o número de colunas do Bambu muda com o número de placas).
 * antigas[i] = índice antigo da placa que agora está na posição i.
 */
function reorganizar(malha, novas, antigas, nAntes, mover) {
  const nDepois = novas.length;
  novas.forEach((pl, i) => {
    const j = antigas[i];
    if (j == null || j < 0) return;
    const a = origemPlaca(j, nAntes), b = origemPlaca(i, nDepois);
    const d = [b[0] - a[0], b[1] - a[1], 0];
    if (!d[0] && !d[1]) return;
    for (const io of pl.objetos) mover(io, d);
  });
  // o Bambu numera as placas em ordem; ajustes que apontam para arquivos da placa antiga saem
  novas.forEach((pl, i) => {
    if (pl.id !== i + 1) {
      pl.config = (pl.config || []).filter(([, v]) => !/^Metadata\//.test(String(v)));
      pl.id = i + 1;
    }
  });
  malha.placas = novas;
}

export function novaPlaca(malha, mover) {
  const n = malha.placas.length;
  const novas = copiarPlacas(malha.placas);
  novas.push({ id: n + 1, nome: '', bloqueada: false, objetos: [], config: [] });
  reorganizar(malha, novas, novas.map((_, i) => (i < n ? i : -1)), n, mover);
}

function removerPlaca(malha, ip, mover) {
  const n = malha.placas.length;
  if (!(ip >= 1 && ip < n)) throw new Error(ip === 0 ? 'A placa 1 não pode ser removida.' : 'Essa placa não existe mais.');
  const levar = [...malha.placas[ip].objetos];
  const novas = copiarPlacas(malha.placas.filter((_, i) => i !== ip));
  const antigas = malha.placas.map((_, i) => i).filter((i) => i !== ip);
  reorganizar(malha, novas, antigas, n, mover);
  // as peças da placa removida (ainda no lugar antigo) vão para a placa 1
  for (const io of levar) colocarNaPlaca(malha, io, 0, mover);
}

function moverParaPlaca(malha, io, ip, mover) {
  if (!malha.objetos[io]) throw new Error('Essa peça não existe mais.');
  let n = malha.placas.length;
  if (ip === n) {
    novaPlaca(malha, mover);
    n++;
  }
  if (!(ip >= 0 && ip < n)) throw new Error('Essa placa não existe mais.');
  const atual = malha.placas.findIndex((pl) => pl.objetos.includes(io));
  if (atual === ip) return;
  for (const pl of malha.placas) pl.objetos = pl.objetos.filter((x) => x !== io);
  colocarNaPlaca(malha, io, ip, mover);
}

/** Põe a peça num lugar livre da placa ip (o mais perto do centro) e a registra nela. */
export function colocarNaPlaca(malha, io, ip, mover) {
  const pl = malha.placas[ip];
  const n = malha.placas.length;
  const origem = origemPlaca(ip, n);
  const c = caixaDoObjeto(malha, io);
  const sx = c.max[0] - c.min[0], sy = c.max[1] - c.min[1];
  const ocupadas = pl.objetos.filter((x) => x !== io).map((x) => caixaDoObjeto(malha, x));
  const lugar = acharLugar(origem, sx, sy, ocupadas) || [origem[0] + IMPRESSORA.mesaX / 2, origem[1] + IMPRESSORA.mesaY / 2];
  mover(io, [lugar[0] - (c.min[0] + c.max[0]) / 2, lugar[1] - (c.min[1] + c.max[1]) / 2, -c.min[2]]);
  pl.objetos = [...pl.objetos.filter((x) => x !== io), io].sort((a, b) => a - b);
}

function mudarOrdem(malha, de, para, mover) {
  const n = malha.placas.length;
  if (!(de >= 0 && de < n && para >= 0 && para < n)) throw new Error('Essa placa não existe.');
  if (de === para) return;
  const antigas = malha.placas.map((_, i) => i);
  const [x] = antigas.splice(de, 1);
  antigas.splice(para, 0, x);
  const novas = copiarPlacas(antigas.map((i) => malha.placas[i]));
  reorganizar(malha, novas, antigas, n, mover);
}

function darNome(malha, ip, nome) {
  const pl = malha.placas[ip];
  if (!pl) throw new Error('Essa placa não existe.');
  pl.nome = String(nome || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/**
 * Arruma as peças da placa (ou de todas): da maior para a menor caixa, cada uma no lugar
 * livre mais perto do centro (3 mm entre elas). O que não couber vai para a próxima placa
 * arrumada; no fim, para placas novas.
 */
export function arrumar(malha, ip, mover) {
  const alvo = ip == null ? malha.placas.map((_, i) => i) : [ip];
  for (const i of alvo) if (!malha.placas[i]) throw new Error('Essa placa não existe.');
  const fila = [];
  for (const i of alvo) {
    for (const io of malha.placas[i].objetos) {
      const c = caixaDoObjeto(malha, io);
      fila.push({ io, area: (c.max[0] - c.min[0]) * (c.max[1] - c.min[1]) });
    }
    malha.placas[i].objetos = [];
  }
  fila.sort((a, b) => b.area - a.area || a.io - b.io);
  const destinos = [...alvo];
  for (const { io } of fila) {
    let ok = false;
    for (const i of destinos) {
      if (cabeLivre(malha, io, i, mover)) { ok = true; break; }
    }
    while (!ok) {
      novaPlaca(malha, mover);
      const nova = malha.placas.length - 1;
      destinos.push(nova);
      ok = cabeLivre(malha, io, nova, mover);
      if (!ok) { colocarNaPlaca(malha, io, nova, mover); ok = true; } // maior que a mesa: fica no centro
    }
  }
}

/** Leva as peças para uma placa nova; as que não couberem nela vão para outra (nunca uma por cima da outra). */
export function paraPlacasNovas(malha, pecas, mover) {
  for (const io of pecas) if (!malha.objetos[io]) throw new Error('Essa peça não existe mais.');
  for (const pl of malha.placas) pl.objetos = pl.objetos.filter((x) => !pecas.includes(x));
  const novas = [];
  for (const io of pecas) {
    if (novas.some((i) => cabeLivre(malha, io, i, mover))) continue;
    novaPlaca(malha, mover);
    novas.push(malha.placas.length - 1);
    if (!cabeLivre(malha, io, malha.placas.length - 1, mover)) colocarNaPlaca(malha, io, malha.placas.length - 1, mover); // maior que a mesa
  }
  return novas;
}

/** Põe a peça num lugar livre da placa ip, se houver. */
export function cabeLivre(malha, io, ip, mover) {
  const pl = malha.placas[ip];
  const origem = origemPlaca(ip, malha.placas.length);
  const c = caixaDoObjeto(malha, io);
  const sx = c.max[0] - c.min[0], sy = c.max[1] - c.min[1];
  const lugar = acharLugar(origem, sx, sy, pl.objetos.map((x) => caixaDoObjeto(malha, x)));
  if (!lugar) return false;
  mover(io, [lugar[0] - (c.min[0] + c.max[0]) / 2, lugar[1] - (c.min[1] + c.max[1]) / 2, -c.min[2]]);
  pl.objetos = [...pl.objetos, io].sort((a, b) => a - b);
  return true;
}
