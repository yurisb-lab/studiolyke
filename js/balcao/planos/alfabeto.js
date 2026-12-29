// Alfabeto avulso (etapa 4.8c): letras, números e símbolos soltos, com a quantidade de cada um.
// Com o furo do lápis, a letra fica grossa e o lápis a atravessa de lado a lado, na mesma altura em
// todas: enfiadas no lápis, elas formam o nome. Letra repetida no texto conta duas vezes. As de cada cor saem juntas, uma cor por placa: o AMS
// não troca de filamento nenhuma vez.

import { unir, caixa } from '../../base/formas2d.js';
import { PAREDE, solidoDoFuro } from '../../base/furo-deitado.js';
import { carregarManifold } from '../../base/solidos.js';
import { montarMesa } from '../../base/lote.js';
import { MAX_LETRAS } from '../padroes.js';
import { TODOS_OS_SIMBOLOS, letrasDoTexto, letraSolta, pecaDaLetra, coresDasLetras, camposDasCores, nomeDaLetra, avisarFaltam } from './letras-soltas.js';
import { ErroPlano, texto, numero, campoEngrossar, fmt } from './comum.js';

const MAX_LETRAS_ALFABETO = 3 * MAX_LETRAS, MAX_PECAS = 200;
const ALTURA = 40, ALTURA_NO_LAPIS = 13; // mm: a de começo, sem e com o furo
const letrasDe = (r) => letrasDoTexto(r.texto);
const por = (t) => (r) => ({ ...r, texto: t, coresLetras: [] });

export const ALFABETO = {
  id: 'alfabeto', nome: 'Alfabeto avulso', arquivo: 'Letras', plural: 'letras', coresLivres: true,
  ajustes: { enable_support: '0' },
  grupos: [{ id: 'letra', rotulo: 'Fonte', fonte: 'fredoka', textos: ['texto'], soFonte: true, comPingo: true }],
  acoes: {
    alfabeto: por('ABCDEFGHIJKLMNOPQRSTUVWXYZ'), minusculas: por('abcdefghijklmnopqrstuvwxyz'), numeros: por('0123456789'), vogais: por('AEIOU'),
    simbolos: (r) => ({ ...r, texto: `${r.texto}${TODOS_OS_SIMBOLOS}`.slice(0, MAX_LETRAS_ALFABETO) }), limpar: por(''),
    lapis: (r) => ALFABETO.aoMudar({ ...r, lapis: true }, r),
  },
  // a letra do lápis começa menor (se a altura ainda é a de começo)
  aoMudar(r, antes) {
    if (r.lapis === antes.lapis) return r;
    const [de, para] = r.lapis ? [ALTURA, ALTURA_NO_LAPIS] : [ALTURA_NO_LAPIS, ALTURA];
    return r.altura === de ? { ...r, altura: para } : r;
  },
  secoes: [
    { titulo: 'Letras', id: 'texto', campos: [
      texto('texto', 'Letras, números e símbolos', 'ABC123', { max: MAX_LETRAS_ALFABETO, exemplo: 'Ex.: ANA BIA 2026', dica: 'Pode digitar um nome ou uma lista: letra repetida sai repetida. "Desenhos" põe um coração, uma estrela, uma flor e uma nuvem.' }),
      { tipo: 'botoes', acao: 'prontos', rotulo: 'Prontos', botoes: [['alfabeto', 'A a Z'], ['minusculas', 'a a z'], ['numeros', '0 a 9'], ['vogais', 'Vogais'], ['simbolos', 'Desenhos'], ['limpar', 'Limpar']] },
      numero('quantidade', 'Quantas de cada', 1, 1, 50, 1, '', { inteiro: true }),
    ] },
    { titulo: 'Tamanho', campos: [
      numero('altura', 'Altura das letras', ALTURA, 10, 200, 1, 'mm', { nota: 'da maiúscula' }), numero('grossura', 'Espessura', 5, 1.6, 40, 0.2, 'mm', { mostrar: (r) => !r.lapis }),
      numero('grossuraLapis', 'Espessura', 12, 7.4, 30, 0.5, 'mm', { mostrar: (r) => r.lapis }),
      { k: 'macia', tipo: 'marcar', rotulo: 'Beirada macia', padrao: true },
    ] },
    { titulo: 'Furo do lápis', campos: [
      { k: 'lapis', tipo: 'marcar', rotulo: 'O lápis atravessa as letras', padrao: false },
      numero('furo', 'Diâmetro do furo', 7.9, 5, 14, 0.1, 'mm', { mostrar: (r) => r.lapis, dica: 'As letras entram no lápis uma depois da outra e formam o nome. Para achar a medida do seu lápis: Ponteira e nome no lápis, Teste de furo.' }),
    ] },
    { titulo: 'Cores', id: 'cores', campos: camposDasCores(letrasDe) },
    { titulo: 'Ajustes finos', fechada: true, campos: [campoEngrossar] },
  ],
  rotulo: (r) => (r.texto.trim().length > 14 ? `${letrasDe(r).length}_letras` : r.texto.trim()),
  detalhe: (r) => `${letrasDe(r).length * r.quantidade} letras`,
  gerar: (r, fontes) => (r.lapis ? carregarManifold().then(() => gerar(r, fontes)) : gerar(r, fontes)),
};

/** O furo deitado na letra, no meio das maiúsculas: o sólido, ou null se ela é baixa demais ali. */
function furoNaLetra(forma, r, grossura) {
  const c = caixa(forma), u = r.altura / 2, R = r.furo / 2 + PAREDE;
  if (c.y0 > u - R || c.y1 < u + R) return null;
  return solidoDoFuro({ eixo: 'x', z: grossura / 2, r: r.furo / 2 }, { u, boca: c.x0 - 1, fundo: c.x1 + 1, dentro: 1, passa: true });
}

function gerar(r, fontes) {
  const letras = letrasDe(r), avisos = [], faltam = [], g = r.grupos.letra;
  if (!letras.length) throw new ErroPlano('Digite as letras, ou toque num dos botões prontos.');
  if (letras.length * r.quantidade > MAX_PECAS) throw new ErroPlano(`São ${letras.length * r.quantidade} letras: faça até ${MAX_PECAS} por vez.`);
  const semFuro = [], grossura = r.lapis ? Math.max(r.grossuraLapis, r.furo + 2 * PAREDE) : r.grossura;
  if (r.lapis && grossura > r.grossuraLapis) avisos.push(`Para sobrar parede em volta do furo, a espessura ficou com ${fmt(grossura)} mm.`);
  const cores = coresDasLetras(r, letras.length), prontas = new Map(), pecas = [];
  letras.forEach((l, i) => {
    // a mesma letra na mesma cor é uma peça só, copiada
    const chave = `${l}|${cores[i]}`;
    if (!prontas.has(chave)) {
      const s = letraSolta(fontes.get(g.fonte), l, r.altura, { engrossar: r.engrossar, coracao: g.coracao, avisos });
      if (!s) faltam.push(l);
      // a barrinha do acento é baixa, para a letra continuar com cara de letra
      const furo = s && r.lapis ? furoNaLetra(s.forma, r, grossura) : null;
      if (s && r.lapis && !furo) semFuro.push(l);
      prontas.set(chave, s && { ...s, l, fil: cores[i], ...pecaDaLetra(s, { nome: nomeDaLetra(l), fil: cores[i], grossura, ligacaoAte: r.lapis ? 2 : Math.max(0.8, grossura * 0.4), macia: r.macia, furo }) });
    }
    const p = prontas.get(chave);
    if (p) for (let k = 0; k < r.quantidade; k++) pecas.push(p);
  });
  avisarFaltam(faltam, g.fonte, avisos);
  if (semFuro.length) avisos.push(`Sem furo, por ser baixa demais para o lápis: ${[...new Set(semFuro)].join(' ')}. Use maiúsculas ou aumente a altura.`);
  if (!pecas.length) throw new ErroPlano('A fonte escolhida não tem essas letras.');
  const { malha, placas, grandes } = montarMesa(pecas, { porCor: true });
  malha.nome = 'Letras soltas';
  if (grandes.length) throw new ErroPlano('Tem letra maior que a mesa da A1 (256 mm): diminua a altura.');
  const unicas = [...new Set(pecas)], maior = (k) => Math.max(...unicas.map((p) => p.medidas[k]));
  return {
    malha, placas, pecas: pecas.map((p) => ({ malha: p.malha })), letras: unicas, base: unir(unicas[0].forma, unicas[0].ligacao), avisos: [...new Set(avisos)],
    medidas: { largura: maior('largura'), altura: maior('altura'), espessura: maior('espessura') }, detalhe: `${pecas.length} ${pecas.length === 1 ? 'letra' : 'letras'} (a maior com ${fmt(maior('altura'))} mm)`,
  };
}
