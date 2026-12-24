// Medidas com nome (C8a), vários tamanhos (C8b) e formas guardadas (C8c). As formas que usam um
// nome são refeitas com o número novo; dentro de um grupo, cada uma continua à mesma distância da
// borda da maior (ou no meio dela), e a tampa e o encaixe acompanham a caixa.
//
// Receitas:
//   forma-nomes     { nomes: [{ nome, valor }], mudou }   a lista inteira de nomes do projeto, daqui em diante
//   forma-tamanhos  { objetos, tamanhos: [{ nome, nomes }] }   uma cópia de cada peça para cada tamanho,
//                   cada tamanho na própria placa (as cópias não mudam mais com os nomes)
//   forma-guardada  { nome, itens, nomes }   põe na mesa uma forma guardada (js/base/formas-guardadas.js)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { IDENTIDADE_T } from '../../base/pecas.js';
import { valoresDosNomes } from '../../base/nomes.js';
import { caixaDoObjeto, deslocarObjeto, levarParaPlaca } from '../../base/placas.js';
import { colocarGrupo } from '../../base/mesa/adicionar.js';
import { paraPlacasNovas } from '../../base/mesa/placas.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { itemDaPeca } from '../../base/formas3d/objeto.js';
import { refazerItem, semContas, usaNomes } from '../../base/formas3d/refazer.js';
import { trocarPeca } from './formas.js';
import { porItens } from './formas-juntar.js';
import { garantirFilamentos } from './pintar.js';
import { FICHAS } from '../fichas.js';

const operacao = (tipo, fazer) => ({ ...FICHAS[tipo], aplicar(malha, p) { return { volta: null, tela: 'refazer', info: fazer(malha, p) }; } });
export const formaNomes = operacao('forma-nomes', mudarNomes);
export const formaTamanhos = operacao('forma-tamanhos', fazerTamanhos);
export const formaGuardada = operacao('forma-guardada', porGuardada);

const daMesa = (malha, o) => { const x = itemDaPeca(malha, o); return x && { ...x, T: [...o.matriz] }; };
const valoresDe = (nomes) => {
  const { valores, erros } = valoresDosNomes(nomes || []);
  if (erros.size) throw new Error([...erros.values()][0]);
  return valores;
};
const cruza = (a, b) => a.min[0] < b.max[0] - 0.01 && b.min[0] < a.max[0] - 0.01 && a.min[1] < b.max[1] - 0.01 && b.min[1] < a.max[1] - 0.01;
const avisoDoLimite = (limitadas) => (limitadas.length ? [`Passou do limite desta forma e ficou no máximo possível: ${[...new Set(limitadas)].join(', ').toLowerCase()}.`] : []);

export function mudarNomes(malha, { nomes } = {}) {
  const valores = valoresDe(nomes), avisos = [], limitadas = [], mudadas = [], antes = malha.objetos.map((_, io) => caixaDoObjeto(malha, io));
  for (let io = 0; io < malha.objetos.length; io++) {
    const x = malha.objetos[io].matriz && daMesa(malha, malha.objetos[io]);
    if (!x || !usaNomes(x)) continue;
    const r = refazerItem(x, valores);
    limitadas.push(...r.limitadas);
    if (!r.mudou) continue;
    trocarPeca(malha, io, () => porItens(malha, { itens: [r.item] }, IDENTIDADE_T)[0], avisos);
    mudadas.push(io);
  }
  avisos.push(...avisoDoLimite(limitadas));
  // a peça que cresceu por cima de uma vizinha vai para um lugar livre
  let andaram = 0;
  for (const io of mudadas) {
    const c = caixaDoObjeto(malha, io);
    const bate = malha.objetos.some((_, k) => k !== io && (k < io || !mudadas.includes(k)) && !cruza(antes[k], antes[io]) && cruza(caixaDoObjeto(malha, k), c));
    if (bate) { avisos.push(...colocarGrupo(malha, [io]).avisos); andaram++; }
  }
  if (andaram) avisos.push(`${andaram === 1 ? 'Uma peça cresceu por cima de outra e foi' : `${andaram} peças cresceram por cima de outras e foram`} para um lugar livre.`);
  return { mudadas, avisos, painel: { avisos } };
}

export function fazerTamanhos(malha, { objetos, tamanhos } = {}) {
  levarParaPlaca(malha);
  const lista = (objetos || []).map((io) => malha.objetos[io]);
  if (!lista.length || lista.some((o) => !o)) throw new Error('Escolha as peças que vão ter vários tamanhos.');
  const itens = lista.map((o) => daMesa(malha, o)), ruim = itens.findIndex((x) => !x);
  if (ruim >= 0) throw new Error(`"${lista[ruim].nome}" não foi feita na aba Criar, ou já mudou por outra ferramenta. Não dá para refazer em outro tamanho.`);
  const novos = [], limitadas = [], placas = [];
  for (const t of tamanhos || []) {
    const valores = valoresDe(t.nomes), feitos = [];
    for (const x of itens) {
      const r = refazerItem(x, valores);
      limitadas.push(...r.limitadas);
      feitos.push(...porItens(malha, { itens: [{ ...semContas(r.item), nome: `${x.nome} ${t.nome}`.slice(0, 60) }] }, IDENTIDADE_T));
    }
    const quais = paraPlacasNovas(malha, feitos, (io, d) => deslocarObjeto(malha, io, d));
    quais.forEach((ip, k) => { malha.placas[ip].nome = k ? `${t.nome} (${k + 1})` : t.nome; });
    placas.push(...quais);
    novos.push(...feitos);
  }
  const avisos = avisoDoLimite(limitadas);
  return { novos, placas, avisos, painel: { avisos } };
}

export function porGuardada(malha, { itens, nomes } = {}) {
  if (!Array.isArray(itens) || !itens.length) throw new Error('Esta forma guardada está vazia.');
  levarParaPlaca(malha);
  const valores = valoresDe(nomes), feitos = itens.map((x) => refazerItem(x, valores)), mudou = feitos.some((r) => r.mudou);
  const novos = porItens(malha, { itens: feitos.map((r) => r.item) }, IDENTIDADE_T), avisos = avisoDoLimite(feitos.flatMap((r) => r.limitadas));
  // montada (uma peça por cima da outra) fica como estava; lado a lado, cada uma ganha o lugar dela
  const juntas = !mudou || novos.some((a, i) => novos.some((b, k) => k > i && cruza(caixaDoObjeto(malha, a), caixaDoObjeto(malha, b))));
  if (juntas) avisos.push(...colocarGrupo(malha, novos).avisos); else for (const io of novos) avisos.push(...colocarGrupo(malha, [io]).avisos);
  garantirFilamentos(malha, Math.max(...novos.flatMap((io) => malha.objetos[io].partes.map((p) => filamentoDaParte(p, malha.objetos[io])))), null, [], { definir: false });
  return { novos, avisos, painel: { avisos } };
}
