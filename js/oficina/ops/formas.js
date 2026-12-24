// Pôr formas prontas na mesa e mudar as medidas depois (aba Criar, C1).
//
// Receitas:
//   forma-por      { juntar, itens: [{ forma, medidas, papel: 'solido' | 'furo', filamento, nome, T }] }
//                  T: o lugar (12 números, js/base/pecas.js); sem T, o lugar livre mais perto do
//                  centro da mesa
//                  juntar: { objeto, nome } = depois de pôr, soma (ou fura) com a peça "objeto";
//                  sem objeto, só as novas entre si (cores: true = são as cores de um SVG)
//   forma-medidas  { objeto, forma, medidas, nome, desvio: [x, y] }  a forma muda no lugar em que está: o meio do
//                  fundo dela não sai do ponto (ou anda "desvio" mm, quando o desenho cresce só
//                  para um lado), e o giro, a cor e o papel continuam
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { colocarGrupo } from '../../base/mesa/adicionar.js';
import { excluir } from '../../base/mesa/pecas.js';
import { atualizarPlacasPeloCentro, IDENTIDADE_T } from '../../base/pecas.js';
import { levarParaPlaca } from '../../base/placas.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { formaDe } from '../../base/formas3d/tabela.js';
import { porFormas, construcaoDe, dobrarEscala, ehFuro, ordenarPecas } from '../../base/formas3d/objeto.js';
import { combinarFormas } from './formas-juntar.js';
import { garantirFilamentos } from './pintar.js';
import { FICHAS } from '../fichas.js';

export const formaPor = {
  ...FICHAS['forma-por'],
  aplicar(malha, p, { aoProgresso = null } = {}) {
    return { volta: null, tela: 'refazer', info: porNaMesa(malha, p, { aoProgresso }) };
  },
};

export const formaMedidas = {
  ...FICHAS['forma-medidas'],
  aplicar(malha, p) {
    return { volta: null, tela: 'refazer', info: mudarMedidas(malha, p) };
  },
};

const valeT = (T) => Array.isArray(T) && T.length === 12 && T.every(Number.isFinite);

const mm = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
/** O que não coube do que foi pedido (borda, inclinação, vão). */
function avisosDaForma({ info, medidas: p }) {
  const r = [];
  if (!info) return r;
  if ((p.cima && info.cima < p.cima - 0.05) || (p.baixo && info.baixo < p.baixo - 0.05)) r.push(`A borda ficou menor do que o pedido: ${[p.cima && info.cima < p.cima - 0.05 ? `${mm(info.cima)} mm em cima` : '', p.baixo && info.baixo < p.baixo - 0.05 ? `${mm(info.baixo)} mm embaixo` : ''].filter(Boolean).join(' e ')}. É o que cabe.`);
  if (p.inclinacao && Math.abs(info.inclinacao - p.inclinacao) > 0.5) r.push(`A parede ficou com ${mm(info.inclinacao)}° de inclinação: com mais do que isso ela se fecha antes do topo.`);
  if (p.parede && !info.vaos) r.push('A parede é grossa demais para este tamanho: a peça ficou maciça.');
  return r;
}

export function porNaMesa(malha, { itens, juntar = null } = {}, { aoProgresso = null } = {}) {
  const lista = (itens || []).filter((i) => i && formaDe(i.forma));
  if (!lista.length) throw new Error('Escolha uma forma.');
  levarParaPlaca(malha);
  const usados = new Set(malha.objetos.map((o) => o.nome));
  const nomeLivre = (base) => { let n = base; for (let i = 2; usados.has(n); i++) n = `${base} (${i})`; usados.add(n); return n; };
  const avisos = [];
  const novos = porFormas(malha, lista.map((i) => ({ item: { ...i, nome: nomeLivre(i.nome || (i.papel === 'furo' ? `Furo (${formaDe(i.forma).nome.toLowerCase()})` : formaDe(i.forma).nome)) }, M: valeT(i.T) ? i.T : IDENTIDADE_T })), (g) => { const l = avisosDaForma(g); if (l.length) avisos.push(...l); });
  novos.forEach((io, k) => {
    if (valeT(lista[k].T)) { malha.placas[0].objetos.push(io); atualizarPlacasPeloCentro(malha, [io]); } else avisos.push(...colocarGrupo(malha, [io]).avisos);
  });
  garantirFilamentos(malha, Math.max(...lista.map((i) => Math.round(Number(i.filamento)) || 1)), null, [], { definir: false });
  // (as cores de um SVG: o filamento novo fica com a cor do desenho)
  for (const i of lista) if (/^#[0-9a-f]{6}$/i.test(i.cor || '')) garantirFilamentos(malha, Math.round(Number(i.filamento)) || 1, i.cor, [], { definir: false });
  if (!juntar) return { novos, avisos };
  const temAlvo = juntar.objeto != null, objetos = temAlvo ? [juntar.objeto, ...novos] : novos;
  if (temAlvo && !malha.objetos[juntar.objeto]) throw new Error('Essa peça não existe mais.');
  if (objetos.length < 2) return { novos, avisos };
  const r = combinarFormas(malha, { objetos, modo: 'somar', novoNome: juntar.nome }, { aoProgresso, medir: !juntar.cores });
  if (juntar.cores) return { novos: [r.objeto], objeto: r.objeto, avisos, painel: { avisos } }; // (o painel do SVG já avisou das partes soltas e do traço fino)
  return { novos: [r.objeto], objeto: r.objeto, avisos: [...avisos, ...r.avisos], painel: { avisos: [...avisos, ...r.avisos] } };
}

export function mudarMedidas(malha, { objeto, medidas, desvio = null } = {}) {
  const o = malha.objetos[objeto];
  if (!o) throw new Error('Essa peça não existe mais.');
  const item = construcaoDe(malha, o);
  if (!item || !item.forma) throw new Error('Esta peça já mudou por outra ferramenta. Para mudar a medida, use o lápis do passo dela no Histórico.');
  const agora = dobrarEscala(item.forma, item.medidas, o.matriz);
  if (Array.isArray(desvio)) for (let e = 0; e < 3; e++) agora.M[9 + e] += (Number(desvio[0]) || 0) * agora.M[e] + (Number(desvio[1]) || 0) * agora.M[3 + e];
  const pint = malha.pinturaCor, pintada = !!pint && pint.inicio[o.primeiroTriangulo + o.numTriangulos] > pint.inicio[o.primeiroTriangulo];
  const ip = Math.max(0, malha.placas.findIndex((pl) => pl.objetos.includes(objeto)));
  const { uid, nome, imprimivel, config } = o, papel = ehFuro(o) ? 'furo' : 'solido', filamento = filamentoDaParte(o.partes[0], o);
  // medidas completas valem sozinhas (o que saiu delas, como a parede da caixa aberta, saiu mesmo)
  const completas = medidas && formaDe(item.forma).medidas.every((d) => medidas[d.id] != null);
  excluir(malha, [objeto]);
  const avisos = [];
  const [novo] = porFormas(malha, [{ item: { forma: item.forma, medidas: completas ? medidas : { ...agora.medidas, ...medidas }, papel, filamento, nome }, M: agora.M }], (g) => avisos.push(...avisosDaForma(g)));
  Object.assign(malha.objetos[novo], { uid, imprimivel, config });
  malha.placas[ip].objetos.push(novo);
  const ordem = malha.objetos.map((_, i) => i).filter((i) => i !== novo);
  ordem.splice(objeto, 0, novo);
  ordenarPecas(malha, ordem);
  if (pintada) avisos.push('A pintura feita nesta forma saiu, porque a superfície é outra.');
  return { objeto, avisos, painel: { avisos } };
}
