// Pôr formas prontas na mesa e mudar as medidas depois (aba Criar, C1).
//
// Receitas:
//   forma-por      { juntar, itens: [{ forma, medidas, papel: 'solido' | 'furo', filamento, nome, T, contas }] }
//                  T: o lugar (12 números, js/base/pecas.js); sem T, o lugar livre mais perto do
//                  centro da mesa
//                  juntar: { objeto, nome } = depois de pôr, soma (ou fura) com a peça "objeto";
//                  sem objeto, só as novas entre si (cores: true = são as cores de um SVG).
//                  modo: 'cruzar' = fica só o que têm em comum (a treliça; limpar: true tira as
//                  migalhas); livre: true = o conjunto vai para um lugar livre da mesa.
//                  Um item com solta: true não entra no juntar (a tampa da caixa)
//   forma-medidas  { objeto, forma, medidas, contas, nome, desvio: [x, y] }  a forma muda no lugar em que está: o meio do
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
  if (juntar && juntar.objeto != null && !malha.objetos[juntar.objeto]) throw new Error('Essa peça não existe mais.');
  const usados = new Set(malha.objetos.map((o) => o.nome)), avisos = [];
  const nomeLivre = (base) => { let n = base; for (let i = 2; usados.has(n); i++) n = `${base} (${i})`; usados.add(n); return n; };
  const nomeDe = (i) => i.nome || (i.papel === 'furo' ? `Furo (${formaDe(i.forma).nome.toLowerCase()})` : formaDe(i.forma).nome);
  const por = (quais, noLugar = false) => {
    const novos = porFormas(malha, quais.map((i) => ({ item: { ...i, nome: nomeLivre(nomeDe(i)) }, M: valeT(i.T) ? i.T : IDENTIDADE_T })), (g) => { const l = avisosDaForma(g); if (l.length) avisos.push(...l); });
    novos.forEach((io, k) => {
      if (noLugar || valeT(quais[k].T)) { malha.placas[0].objetos.push(io); atualizarPlacasPeloCentro(malha, [io]); } else avisos.push(...colocarGrupo(malha, [io]).avisos);
    });
    return novos;
  };
  // as que se juntam primeiro; as soltas (a tampa da caixa) ganham o lugar delas depois
  const junta = juntar ? lista.filter((i) => !i.solta) : [], soltas = juntar ? lista.filter((i) => i.solta) : lista;
  const pecas = [];
  let info = {};
  if (junta.length) {
    const novos = por(junta, !!juntar.livre), objetos = juntar.objeto != null ? [juntar.objeto, ...novos] : novos;
    let feito = novos;
    if (objetos.length > 1) {
      const r = combinarFormas(malha, { objetos, modo: juntar.modo === 'cruzar' ? 'cruzar' : 'somar', limpar: !!juntar.limpar, novoNome: juntar.nome }, { aoProgresso, medir: !juntar.cores && !juntar.conferida });
      feito = [r.objeto];
      info = { objeto: r.objeto };
      if (!juntar.cores) avisos.push(...r.avisos); // (o painel do SVG já avisou das partes soltas e do traço fino)
    }
    if (juntar.livre) avisos.push(...colocarGrupo(malha, feito).avisos);
    pecas.push(...feito.map((io) => malha.objetos[io]));
  }
  if (soltas.length) pecas.push(...por(soltas).map((io) => malha.objetos[io]));
  garantirFilamentos(malha, Math.max(...lista.map((i) => Math.round(Number(i.filamento)) || 1)), null, [], { definir: false });
  // (as cores de um SVG: o filamento novo fica com a cor do desenho)
  for (const i of lista) if (/^#[0-9a-f]{6}$/i.test(i.cor || '')) garantirFilamentos(malha, Math.round(Number(i.filamento)) || 1, i.cor, [], { definir: false });
  return { novos: pecas.map((o) => malha.objetos.indexOf(o)), ...info, avisos, ...(juntar ? { painel: { avisos } } : {}) };
}

/**
 * Troca a peça "objeto" pela que criar() devolve (o número dela), sem mudar o nome, o lugar na
 * lista, a placa e as opções.
 */
export function trocarPeca(malha, objeto, criar, avisos = []) {
  const o = malha.objetos[objeto], pint = malha.pinturaCor, pintada = !!pint && pint.inicio[o.primeiroTriangulo + o.numTriangulos] > pint.inicio[o.primeiroTriangulo];
  const ip = Math.max(0, malha.placas.findIndex((pl) => pl.objetos.includes(objeto)));
  const { uid, nome, imprimivel, config } = o;
  excluir(malha, [objeto]);
  const novo = criar();
  Object.assign(malha.objetos[novo], { uid, nome, imprimivel, config });
  malha.placas[ip].objetos.push(novo);
  const ordem = malha.objetos.map((_, i) => i).filter((i) => i !== novo);
  ordem.splice(objeto, 0, novo);
  ordenarPecas(malha, ordem);
  if (pintada) avisos.push('A pintura feita nesta forma saiu, porque a superfície é outra.');
  return objeto;
}

export function mudarMedidas(malha, { objeto, medidas, contas = null, desvio = null } = {}) {
  const o = malha.objetos[objeto];
  if (!o) throw new Error('Essa peça não existe mais.');
  const item = construcaoDe(malha, o);
  if (!item || !item.forma) throw new Error('Esta peça já mudou por outra ferramenta. Para mudar a medida, use o lápis do passo dela no Histórico.');
  const agora = dobrarEscala(item.forma, item.medidas, o.matriz);
  if (Array.isArray(desvio)) for (let e = 0; e < 3; e++) agora.M[9 + e] += (Number(desvio[0]) || 0) * agora.M[e] + (Number(desvio[1]) || 0) * agora.M[3 + e];
  const papel = ehFuro(o) ? 'furo' : 'solido', filamento = filamentoDaParte(o.partes[0], o), avisos = [];
  // medidas completas valem sozinhas (o que saiu delas, como a parede da caixa aberta, saiu mesmo)
  const completas = medidas && formaDe(item.forma).medidas.every((d) => medidas[d.id] != null);
  const novo = { forma: item.forma, medidas: completas ? medidas : { ...agora.medidas, ...medidas }, contas, papel, filamento, nome: o.nome };
  trocarPeca(malha, objeto, () => porFormas(malha, [{ item: novo, M: agora.M }], (g) => avisos.push(...avisosDaForma(g)))[0], avisos);
  return { objeto, avisos, painel: { avisos } };
}
