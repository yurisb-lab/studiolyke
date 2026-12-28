// Alfabeto avulso (etapa 4.8c): letras, números e símbolos soltos, com a quantidade de cada um.
// Letra repetida no texto conta duas vezes. As de cada cor saem juntas, uma cor por placa: o AMS
// não troca de filamento nenhuma vez.

import { unir } from '../../base/formas2d.js';
import { montarMesa } from '../../base/lote.js';
import { MAX_LETRAS } from '../padroes.js';
import { TODOS_OS_SIMBOLOS, letrasDoTexto, letraSolta, pecaDaLetra, coresDasLetras, camposDasCores, nomeDaLetra, avisarFaltam } from './letras-soltas.js';
import { ErroPlano, texto, numero, campoEngrossar, fmt } from './comum.js';

const MAX_LETRAS_ALFABETO = 3 * MAX_LETRAS, MAX_PECAS = 200;
const letrasDe = (r) => letrasDoTexto(r.texto);
const por = (t) => (r) => ({ ...r, texto: t, coresLetras: [] });

export const ALFABETO = {
  id: 'alfabeto', nome: 'Alfabeto avulso', arquivo: 'Letras', plural: 'letras', coresLivres: true,
  ajustes: { enable_support: '0' },
  grupos: [{ id: 'letra', rotulo: 'Fonte', fonte: 'fredoka', textos: ['texto'], soFonte: true, comPingo: true }],
  acoes: {
    alfabeto: por('ABCDEFGHIJKLMNOPQRSTUVWXYZ'), minusculas: por('abcdefghijklmnopqrstuvwxyz'), numeros: por('0123456789'), vogais: por('AEIOU'),
    simbolos: (r) => ({ ...r, texto: `${r.texto}${TODOS_OS_SIMBOLOS}`.slice(0, MAX_LETRAS_ALFABETO) }), limpar: por(''),
  },
  secoes: [
    { titulo: 'Letras', id: 'texto', campos: [
      texto('texto', 'Letras, números e símbolos', 'ABC123', { max: MAX_LETRAS_ALFABETO, exemplo: 'Ex.: ANA BIA 2026', dica: 'Pode digitar um nome ou uma lista: letra repetida sai repetida. "Desenhos" põe um coração, uma estrela, uma flor e uma nuvem.' }),
      { tipo: 'botoes', acao: 'prontos', rotulo: 'Prontos', botoes: [['alfabeto', 'A a Z'], ['minusculas', 'a a z'], ['numeros', '0 a 9'], ['vogais', 'Vogais'], ['simbolos', 'Desenhos'], ['limpar', 'Limpar']] },
      numero('quantidade', 'Quantas de cada', 1, 1, 50, 1, '', { inteiro: true }),
    ] },
    { titulo: 'Tamanho', campos: [
      numero('altura', 'Altura das letras', 40, 10, 200, 1, 'mm', { nota: 'da maiúscula' }), numero('grossura', 'Espessura', 5, 1.6, 40, 0.2),
      { k: 'macia', tipo: 'marcar', rotulo: 'Beirada macia', padrao: true },
    ] },
    { titulo: 'Cores', id: 'cores', campos: camposDasCores(letrasDe) },
    { titulo: 'Ajustes finos', fechada: true, campos: [campoEngrossar] },
  ],
  rotulo: (r) => (r.texto.trim().length > 14 ? `${letrasDe(r).length}_letras` : r.texto.trim()),
  detalhe: (r) => `${letrasDe(r).length * r.quantidade} letras`,
  gerar,
};

function gerar(r, fontes) {
  const letras = letrasDe(r), avisos = [], faltam = [], g = r.grupos.letra;
  if (!letras.length) throw new ErroPlano('Digite as letras, ou toque num dos botões prontos.');
  if (letras.length * r.quantidade > MAX_PECAS) throw new ErroPlano(`São ${letras.length * r.quantidade} letras: faça até ${MAX_PECAS} por vez.`);
  const cores = coresDasLetras(r, letras.length), prontas = new Map(), pecas = [];
  letras.forEach((l, i) => {
    // a mesma letra na mesma cor é uma peça só, copiada
    const chave = `${l}|${cores[i]}`;
    if (!prontas.has(chave)) {
      const s = letraSolta(fontes.get(g.fonte), l, r.altura, { engrossar: r.engrossar, coracao: g.coracao, avisos });
      if (!s) faltam.push(l);
      // a barrinha do acento é baixa, para a letra continuar com cara de letra
      prontas.set(chave, s && { ...s, l, fil: cores[i], ...pecaDaLetra(s, { nome: nomeDaLetra(l), fil: cores[i], grossura: r.grossura, ligacaoAte: Math.max(0.8, r.grossura * 0.4), macia: r.macia }) });
    }
    const p = prontas.get(chave);
    if (p) for (let k = 0; k < r.quantidade; k++) pecas.push(p);
  });
  avisarFaltam(faltam, g.fonte, avisos);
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
