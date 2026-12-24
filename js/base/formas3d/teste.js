// Peças de teste pequenas (C7): antes de imprimir a peça de verdade, dá para conferir o encaixe
// com um pedacinho dela, com a mesma folga, o mesmo passo e a mesma parede.
//
//   pecaDeTeste(forma, medidas) → { itens, juntar } (a receita da operação "forma-por"), ou null
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { IDENTIDADE_T } from '../pecas.js';
import { mudaACaixa } from './encaixes.js';
import { acertarMedidas, medidasDaRosca, PARAFUSOS } from './tabela.js';

const T0 = [...IDENTIDADE_T];
const em = (x, y, z) => [1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z];
const item = (forma, medidas, nome, mais = {}) => ({ forma, medidas: acertarMedidas(forma, medidas), papel: 'solido', filamento: 1, nome, ...mais });

/** Um bloco com um furo no meio da face de cima. */
function bloco(largura, fundo, altura, furo, medidas, sobe) {
  return {
    itens: [item('caixa', { largura, fundo, altura }, 'Teste', { T: T0 }), item(furo, medidas, 'Furo do teste', { papel: 'furo', T: em(0, 0, altura - sobe) })],
    juntar: { nome: 'Teste do furo', livre: true, conferida: true },
  };
}

export function pecaDeTeste(forma, m) {
  if (forma === 'tampa') {
    const jeito = m.jeito, c = m.caixa.medidas, curva = jeito === 'corredica' ? 0 : Math.min(c.canto || 0, 5);
    const caixa = { forma: 'caixa', medidas: acertarMedidas('caixa', { largura: 30, fundo: 24, altura: 14, parede: Math.min(4, c.parede), piso: 1.2, canto: curva, onde: 'pe' }) };
    const tampa = { ...m, caixa, encaixe: Math.min(m.encaixe || 5, 5) }, lado = mudaACaixa(jeito, m.trava);
    return {
      itens: [
        { ...item('caixa', caixa.medidas, 'Teste da caixa'), T: T0 },
        ...(lado ? [item('par-da-tampa', tampa, 'Encaixe', { papel: jeito === 'corredica' ? 'furo' : 'solido', T: T0 })] : []),
        item('tampa', tampa, 'Teste da tampa', { solta: true }),
      ],
      juntar: { nome: 'Teste da caixa', livre: true, conferida: true },
    };
  }
  if (forma === 'pote' || forma === 'tampa-rosca') {
    const diametro = Math.min(m.diametro, 30), rosca = Math.min(m.rosca, Math.max(6, m.passo * 2)), igual = { diametro, parede: m.parede, passo: m.passo, rosca };
    if (medidasDaRosca(igual).boca < 3) return null;
    return { itens: [item('pote', { ...igual, altura: 0, piso: 1.2 }, 'Teste do pote'), item('tampa-rosca', { ...igual, topo: 1.6, folga: m.folga, pega: 'ranhuras' }, 'Teste da tampa')], juntar: null };
  }
  if (forma === 'parafuso' || forma === 'porca' || forma === 'furo-rosca') {
    const igual = { diametro: m.diametro, passo: m.passo }, chave = m.diametro + 8;
    return { itens: [item('parafuso', { ...igual, altura: Math.max(8, m.passo * 3), chave, cabeca: 3 }, 'Teste do parafuso'), item('porca', { ...igual, altura: Math.max(5, m.passo * 2), chave, folga: m.folga }, 'Teste da porca')], juntar: null };
  }
  if (forma === 'dobradica') {
    const menor = { ...m, largura: 24, aba: 12, furos: '' };
    return { itens: [item('dobradica', { ...menor, lado: 'a' }, 'Teste da dobradiça, lado A'), item('dobradica', { ...menor, lado: 'b' }, 'Teste da dobradiça, lado B')], juntar: null };
  }
  if (forma === 'furo-ima') { const l = m.diametro + 6, h = m.altura + 1.6; return bloco(l, l, h, forma, m, m.altura + 0.2); }
  if (forma === 'furo-parafuso') {
    const f = PARAFUSOS[m.tamanho], fundura = m.cabeca === 'morde' ? 6 : Math.max(5, f.altCabeca + 2), l = Math.max(f.cone, f.porca) + 5, h = fundura + (m.cabeca === 'morde' ? 1.2 : -0.2);
    return bloco(l, l, h, forma, { ...m, altura: fundura }, fundura);
  }
  if (forma === 'furo-parede') { const l = m.cabeca + 6; return bloco(l, l + m.curso, m.altura + 1.2, forma, m, m.altura); }
  if (forma === 'poste') {
    const l = m.diametro + 6;
    return { itens: [item('caixa', { largura: l, fundo: l, altura: 1.6 }, 'Teste', { T: T0 }), item('poste', { ...m, altura: Math.min(m.altura, 8) }, 'Pino', { T: em(0, 0, 1.4) })], juntar: { nome: 'Teste do pino', livre: true } };
  }
  return null;
}
