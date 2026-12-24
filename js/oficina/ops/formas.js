// Pôr formas prontas na mesa e mudar as medidas depois (aba Criar, C1).
//
// Receitas:
//   forma-por      { itens: [{ forma, medidas, papel: 'solido' | 'furo', filamento, nome, T }] }
//                  T: o lugar (12 números, js/base/pecas.js); sem T, o lugar livre mais perto do
//                  centro da mesa
//   forma-medidas  { objeto, forma, medidas, nome }  a forma muda no lugar em que está: o meio do
//                  fundo dela não sai do ponto, e o giro, a cor e o papel continuam
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { colocarGrupo } from '../../base/mesa/adicionar.js';
import { excluir } from '../../base/mesa/pecas.js';
import { atualizarPlacasPeloCentro, IDENTIDADE_T } from '../../base/pecas.js';
import { levarParaPlaca } from '../../base/placas.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { formaDe } from '../../base/formas3d/tabela.js';
import { porFormas, construcaoDe, dobrarEscala, ehFuro, ordenarPecas } from '../../base/formas3d/objeto.js';
import { garantirFilamentos } from './pintar.js';
import { FICHAS } from '../fichas.js';

export const formaPor = {
  ...FICHAS['forma-por'],
  aplicar(malha, p) {
    return { volta: null, tela: 'refazer', info: porNaMesa(malha, p) };
  },
};

export const formaMedidas = {
  ...FICHAS['forma-medidas'],
  aplicar(malha, p) {
    return { volta: null, tela: 'refazer', info: mudarMedidas(malha, p) };
  },
};

const valeT = (T) => Array.isArray(T) && T.length === 12 && T.every(Number.isFinite);

export function porNaMesa(malha, { itens } = {}) {
  const lista = (itens || []).filter((i) => i && formaDe(i.forma));
  if (!lista.length) throw new Error('Escolha uma forma.');
  levarParaPlaca(malha);
  const usados = new Set(malha.objetos.map((o) => o.nome));
  const nomeLivre = (base) => { let n = base; for (let i = 2; usados.has(n); i++) n = `${base} (${i})`; usados.add(n); return n; };
  const novos = porFormas(malha, lista.map((i) => ({ item: { ...i, nome: nomeLivre(i.nome || (i.papel === 'furo' ? `Furo (${formaDe(i.forma).nome.toLowerCase()})` : formaDe(i.forma).nome)) }, M: valeT(i.T) ? i.T : IDENTIDADE_T })));
  const avisos = [];
  novos.forEach((io, k) => {
    if (valeT(lista[k].T)) { malha.placas[0].objetos.push(io); atualizarPlacasPeloCentro(malha, [io]); } else avisos.push(...colocarGrupo(malha, [io]).avisos);
  });
  garantirFilamentos(malha, Math.max(...lista.map((i) => Math.round(Number(i.filamento)) || 1)), null, [], { definir: false });
  return { novos, avisos };
}

export function mudarMedidas(malha, { objeto, medidas } = {}) {
  const o = malha.objetos[objeto];
  if (!o) throw new Error('Essa peça não existe mais.');
  const item = construcaoDe(malha, o);
  if (!item || !item.forma) throw new Error('Esta peça já mudou por outra ferramenta. Para mudar a medida, use o lápis do passo dela no Histórico.');
  const agora = dobrarEscala(item.forma, item.medidas, o.matriz);
  const pint = malha.pinturaCor, pintada = !!pint && pint.inicio[o.primeiroTriangulo + o.numTriangulos] > pint.inicio[o.primeiroTriangulo];
  const ip = Math.max(0, malha.placas.findIndex((pl) => pl.objetos.includes(objeto)));
  const { uid, nome, imprimivel, config } = o, papel = ehFuro(o) ? 'furo' : 'solido', filamento = filamentoDaParte(o.partes[0], o);
  excluir(malha, [objeto]);
  const [novo] = porFormas(malha, [{ item: { forma: item.forma, medidas: { ...agora.medidas, ...medidas }, papel, filamento, nome }, M: agora.M }]);
  Object.assign(malha.objetos[novo], { uid, imprimivel, config });
  malha.placas[ip].objetos.push(novo);
  const ordem = malha.objetos.map((_, i) => i).filter((i) => i !== novo);
  ordem.splice(objeto, 0, novo);
  ordenarPecas(malha, ordem);
  const avisos = pintada ? ['A pintura feita nesta forma saiu, porque a superfície é outra.'] : [];
  return { objeto, avisos, painel: { avisos } };
}
