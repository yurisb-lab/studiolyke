// Luminária (bloco P do plano de produtos, etapa P3a): a cúpula, com altura, largura e
// desenho ajustáveis, e o anel de teste da boca. A base com lugar para o LED é a próxima
// etapa, porque depende da medida do LED.
//
// A forma está em luminaria-cupula.js. A boca começa em 69 mm, com aba de 1,8 mm: é a
// medida das bases de rosca com cúpula trocável.

import { montarMesa } from '../../base/lote.js';
import { medidasDaCupula, cupula, anelDeBoca, DESENHOS, CORPOS, ABA_MINIMA, INCLINACAO_MAXIMA } from './luminaria-cupula.js';
import { ErroPlano, montarPeca, numero, opcao, filamento, fmt } from './comum.js';

export const PASSO_TESTE = 0.3; // mm entre as bocas do teste
const inteira = (r) => r.fazer === 'cupula';
const comDesenho = (r) => inteira(r) && r.desenho !== 'lisa';

export const LUMINARIA = {
  id: 'luminaria', nome: 'Luminária', arquivo: 'Cupula', plural: 'cúpulas',
  grupos: [],
  ajustes: { enable_support: '0', wall_loops: '2' },
  secoes: [
    { titulo: 'O que fazer', campos: [
      opcao('fazer', 'O que fazer', 'cupula', [['cupula', 'Cúpula'], ['teste', 'Anel de teste']], { dica: 'Imprima o anel de teste antes da primeira cúpula: são três anéis baixinhos, com 1, 2 e 3 riscos. Veja qual entra na sua base e ponha a medida em "Boca".' }),
    ] },
    { titulo: 'Desenho', mostrar: inteira, campos: [
      opcao('desenho', 'Desenho', 'losangos', Object.entries(DESENHOS).map(([id, d]) => [id, d.nome]), { colunas: true }),
      opcao('corpo', 'Formato', 'redondo', Object.entries(CORPOS), { colunas: true }),
      numero('tamanho', 'Tamanho do desenho', DESENHOS.losangos.tamanho, 10, 40, 1, 'mm', { nota: 'largura de cada um', mostrar: comDesenho }),
      numero('relevo', 'Relevo', DESENHOS.losangos.relevo, 0.4, 5, 0.1, 'mm', { nota: 'quanto o desenho sai', mostrar: comDesenho }),
      numero('torcao', 'Torção', 60, -180, 180, 5, '°', { nota: '0 = ondas retas', mostrar: (r) => inteira(r) && r.desenho === 'ondas' }),
    ] },
    { titulo: 'Tamanho', mostrar: inteira, campos: [
      numero('altura', 'Altura', 200, 60, 245), numero('largura', 'Largura', 150, 70, 240),
      numero('parede', 'Parede', 0.8, 0.8, 2.4, 0.1, 'mm', { dica: 'Mais fina deixa passar mais luz; mais grossa fica mais firme.' }),
    ] },
    { titulo: 'Encaixe na base', campos: [
      numero('boca', 'Boca', 69, 30, 120, 0.1, 'mm', { dica: 'O furo do fundo, por onde a base prende a cúpula. 69 mm é a medida das bases de cúpula trocável.' }),
    ] },
    { titulo: 'Cor (AMS)', campos: [
      filamento('fil', 'Cúpula', 4, { dica: 'Branco ou outra cor clara deixa a luz passar. Use só LED de 5 V, que esquenta pouco: o PLA amolece perto de 55 °C.' }),
    ] },
  ],
  /** Trocou o desenho: o relevo e o tamanho vão para os bons do novo, se ninguém mexeu neles. */
  aoMudar(r, antes) {
    if (!antes || r.desenho === antes.desenho) return r;
    const velho = DESENHOS[antes.desenho], novo = DESENHOS[r.desenho];
    if (r.desenho === 'lisa') return r;
    const intocado = antes.desenho === 'lisa' || (r.relevo === velho.relevo && r.tamanho === velho.tamanho);
    return intocado ? { ...r, relevo: novo.relevo, tamanho: novo.tamanho } : r;
  },
  rotulo: (r) => `${DESENHOS[r.desenho].nome} ${fmt(r.altura)} × ${fmt(r.largura)} mm`,
  detalhe: (r) => `${CORPOS[r.corpo]} · boca de ${fmt(r.boca)} mm`,
  nomeDoArquivo: (r) => (inteira(r) ? `Cupula_${r.desenho}_${fmt(r.altura)}x${fmt(r.largura)}mm` : `Teste_boca_${fmt(r.boca)}mm`),
  gerar: (r) => (inteira(r) ? gerarCupula(r) : gerarTeste(r)),
};

function gerarCupula(r) {
  const m = medidasDaCupula(r);
  if (m.corpo < m.boca + ABA_MINIMA) throw new ErroPlano(`Estreita demais para a boca de ${fmt(r.boca)} mm: use pelo menos ${fmt(Math.ceil(2 * (m.boca + ABA_MINIMA + m.relevo)))} mm de largura.`);
  const lisa = cupula({ ...m, desenho: 'lisa', relevo: 0 });
  if (lisa.inclinacao > INCLINACAO_MAXIMA) throw new ErroPlano('Baixa demais para essa largura: a parede ficaria deitada e pediria suporte. Aumente a altura ou diminua a largura.');
  const c = m.relevo ? cupula(m) : lisa;
  const avisos = [];
  if (c.inclinacao > INCLINACAO_MAXIMA) avisos.push('O desenho ficou inclinado demais para sair bem sem suporte: diminua o relevo ou a torção, ou aumente o tamanho do desenho.');
  return { ...montarPeca(`Cúpula ${LUMINARIA.rotulo(r)}`, [{ nome: 'Cúpula', fil: r.fil, solidos: [c.por] }]), avisos, inclinacao: c.inclinacao, detalhe: `boca de ${fmt(r.boca)} mm` };
}

/** Três anéis: a boca escolhida, +0,3 e +0,6 mm (furo impresso costuma sair menor). */
function gerarTeste(r) {
  const bocas = [0, 1, 2].map((i) => Math.round((r.boca + i * PASSO_TESTE) * 100) / 100);
  const pecas = bocas.map((b, i) => montarPeca(`Boca de ${fmt(b)} mm (${i + 1} risco${i ? 's' : ''})`, [{ nome: 'Anel', fil: r.fil, solidos: [anelDeBoca(b / 2, i + 1)] }]));
  const mesa = montarMesa(pecas.map(({ malha }) => ({ malha })));
  return {
    malha: mesa.malha, placas: mesa.placas, bocas, medidas: pecas[2].medidas,
    avisos: [`${bocas.map((b, i) => `${i + 1} risco${i ? 's' : ''} = ${fmt(b)} mm`).join(', ')}. Ponha em "Boca" a menor que entrar sem forçar.`],
  };
}
