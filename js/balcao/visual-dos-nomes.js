// O visual de cada nome da lista (Balcão, etapa 4.12a): contorno, formato da base, argola,
// espessura… Quem não tem segue o geral. Como as fontes e as cores, fica guardado pelo nome
// ("ana"; o segundo é "ana#2"), e não pela posição na lista:
//   visuaisNomes: { 'ana': { contorno: 'duplo', formato: 'nuvem', furo: 'cima' } }
// Sem tela, para os testes rodarem no Node (a lista na tela está em visuais-tela.js).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { JEITOS, FORMATOS, nomeDoDetalhe } from './contornos.js';
import { linhasDoNome } from '../base/lote.js';
import { chavesDosNomes } from './fontes-dos-nomes.js';

/** A argola ou o furo, com o nome que aparece na lista. */
export const FUROS = Object.freeze([
  { id: 'esquerda', nome: 'Argola à esquerda' }, { id: 'direita', nome: 'Argola à direita' }, { id: 'cima', nome: 'Argola em cima, no começo' },
  { id: 'meio', nome: 'Argola em cima, no meio' }, { id: 'cordao', nome: 'Furo para cordão' }, { id: 'dentro', nome: 'Furo dentro da peça' },
  { id: 'cantos', nome: 'Furos nos quatro cantos' }, { id: 'nenhum', nome: 'Sem furo' },
]);

/** Como o nome é escrito (a conta está em jeitos-do-nome.js). */
export const JEITOS_DO_NOME = Object.freeze([
  { id: 'linha', nome: 'Numa linha' }, { id: 'empilhado', nome: 'Empilhado' }, { id: 'inicial', nome: 'Inicial grande' },
  { id: 'danca', nome: 'Letras dançando' }, { id: 'arco', nome: 'Em arco' },
]);

const umDe = (lista) => (v) => (lista.some((x) => (x.id || x) === v) ? v : undefined);
const entre = (a, b) => (v) => (v !== '' && v != null && Number.isFinite(Number(v)) ? Math.min(b, Math.max(a, Number(v))) : undefined);

/** O que cada nome pode ter diferente do geral, e o valor que serve (undefined = não serve). */
export const CAMPOS_DO_VISUAL = {
  contorno: umDe(JEITOS),
  formato: umDe(FORMATOS),
  furo: umDe(FUROS),
  jeitoNome: umDe(JEITOS_DO_NOME),
  estilo: umDe(['relevo', 'embutido']),
  base: entre(1.2, 10),
  verso: (v) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, 60) : undefined),
};

/** Só o que é visual de verdade, com até "max" nomes. */
export function limparVisuais(visuais, max = 80) {
  if (!visuais || typeof visuais !== 'object') return {};
  const saida = {};
  for (const [nome, x] of Object.entries(visuais).slice(0, max)) {
    if (!x || typeof x !== 'object') continue;
    const limpo = {};
    for (const [k, vale] of Object.entries(CAMPOS_DO_VISUAL)) { const v = vale(x[k]); if (v !== undefined) limpo[k] = v; }
    if (Object.keys(limpo).length) saida[nome] = limpo;
  }
  return saida;
}

/** O visual com um campo trocado ('' ou null = volta ao geral). */
export function trocarNoVisual(visuais, nome, campo, valor) {
  const x = { ...visuais[nome] }, v = valor === '' || valor == null ? undefined : CAMPOS_DO_VISUAL[campo](valor), saida = { ...visuais };
  if (v === undefined) delete x[campo]; else x[campo] = v;
  if (Object.keys(x).length) saida[nome] = x; else delete saida[nome];
  return saida;
}

/** Tira um campo de todos ("Igualar as alturas" tira a espessura e o estilo próprios). */
export function semCampos(visuais, campos, nomes = null) {
  let saida = visuais;
  for (const nome of nomes || Object.keys(visuais)) for (const k of campos) saida = trocarNoVisual(saida, nome, k, null);
  return saida;
}

const nomeDe = (lista, id) => (lista.find((x) => x.id === id) || { nome: '' }).nome;
/** "Duplo · Nuvem · Argola em cima, no meio": o que este nome tem de próprio. */
export function resumoDoVisual(x) {
  if (!x) return '';
  return [x.contorno && nomeDe(JEITOS, x.contorno), x.formato && nomeDe(FORMATOS, x.formato), x.furo && nomeDe(FUROS, x.furo), x.jeitoNome && nomeDe(JEITOS_DO_NOME, x.jeitoNome),
    x.estilo && (x.estilo === 'embutido' ? 'Embutido' : 'Relevo'), x.verso && 'verso próprio', x.base && `Base de ${String(x.base).replace('.', ',')} mm`].filter(Boolean).join(' · ');
}

/**
 * A receita de cada nome da lista: [{ nome, chave, receita }], com a segunda linha, a fonte, as
 * cores e o visual dele. nomes: os de nomesDoLote.
 */
export function receitasDosNomes(receita, nomes) {
  const chaves = chavesDosNomes(nomes);
  return nomes.map((nome, i) => {
    // "Ana; 2026" traz a própria segunda linha; sem ";", vale a segunda linha comum
    const { texto, texto2 } = linhasDoNome(nome), chave = chaves[i];
    return { nome, chave, receita: {
      ...receita, texto, texto2: texto2 ?? receita.texto2, fonte: receita.fontesNomes[chave] || receita.fonte, fontesPalavras: {},
      ...receita.coresNomes[chave], ...(receita.estilo === 'mesa' ? {} : receita.visuaisNomes[chave]), fontesNomes: {}, coresNomes: {}, visuaisNomes: {},
    } };
  });
}

/** O contorno desta receita usa a terceira cor? */
export const temTerceira = (receita) => receita.estilo !== 'mesa' && !!nomeDoDetalhe(receita.contorno);

/** "Igualar as alturas": a base e o tipo de letra da maioria, para todos. receitas: as de receitasDosNomes. */
export function igualarAlturas(receita, receitas) {
  const conta = new Map();
  for (const { receita: r } of receitas) { const k = `${r.base}|${r.estilo}`; conta.set(k, (conta.get(k) || 0) + 1); }
  const [base, estilo] = [...conta].sort((a, b) => b[1] - a[1])[0][0].split('|');
  return { ...receita, base: Number(base), estilo, visuaisNomes: semCampos(receita.visuaisNomes, ['base', 'estilo']) };
}

const SEM_TERCEIRA = { duplo: 'fofo' }; // o mais parecido sem a terceira cor (os outros: liso)
/** Tira a terceira cor dos nomes (chaves), ou de todos. */
export function tirarTerceira(receita, chaves = null) {
  const lisa = nomeDoDetalhe(receita.contorno) ? SEM_TERCEIRA[receita.contorno] || 'liso' : receita.contorno;
  let v = receita.visuaisNomes;
  for (const [k, x] of Object.entries(v)) if ((!chaves || chaves.includes(k)) && nomeDoDetalhe(x.contorno)) v = trocarNoVisual(v, k, 'contorno', SEM_TERCEIRA[x.contorno] || 'liso');
  if (!chaves) return { ...receita, contorno: lisa, visuaisNomes: v };
  if (lisa !== receita.contorno) for (const k of chaves) if (!(v[k] || {}).contorno) v = trocarNoVisual(v, k, 'contorno', lisa);
  return { ...receita, visuaisNomes: v };
}
/** Põe em todos o contorno de quem já usa a terceira cor (quem tem outro com terceira cor fica com o dele). */
export function porTerceira(receita, contorno) {
  let v = receita.visuaisNomes;
  for (const [k, x] of Object.entries(v)) if (x.contorno && !nomeDoDetalhe(x.contorno)) v = trocarNoVisual(v, k, 'contorno', null);
  return { ...receita, contorno, visuaisNomes: v };
}
