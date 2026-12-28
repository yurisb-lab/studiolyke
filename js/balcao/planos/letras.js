// Produtos planos do Balcão (tag, lápis, letreiro, topo): o texto em contornos, com fonte e
// espaçamento gerais e por palavra (pedido do Yuri em 22/12/2026).
//
// Um "grupo" é o ajuste de um conjunto de textos da peça:
//   { fonte, letras, palavras, porPalavra, itens: { 'campo:0': { fonte, letras } } }
//   fonte     id da fonte geral
//   letras    espaço a mais (ou a menos) entre as letras, em % da altura das maiúsculas
//   palavras  espaço a mais entre as palavras, também em %
//   itens     o que muda numa palavra só (fonte '' ou letras null = segue o geral). A chave
//             é o campo e a posição da palavra: no lote, vale para a mesma posição em todos.
//   nomes     { 'maria': id }: a fonte de cada nome da lista, no lugar da geral (etapa 4.6b)
// Em % (e não em mm) o mesmo ajuste serve para a linha grande e para a pequena.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { textoEmForma, alturaMaiusculaDaFonte, unir, mover, caixa, area, intersecao } from '../../base/formas2d.js';
import { FONTES, fichaDaFonte, letrasDaFonte } from '../../base/fontes.js';
import { limparFontes } from '../fontes-dos-nomes.js';

/** Erro com texto para o Yuri. */
export class ErroPlano extends Error {}

export const LIMITES_LETRAS = Object.freeze({ letras: [-20, 60], palavras: [-20, 150] });
const IDS_FONTES = new Set(FONTES.map((f) => f.id));
const CURSIVA_SOLTA = 4; // %: daí para cima as letras ligadas começam a se desligar

export const grupoPadrao = (fonte) => ({ fonte, letras: 0, palavras: 0, porPalavra: false, itens: {}, nomes: {} });
const prender = (v, [a, b], padrao) => (v !== '' && v != null && Number.isFinite(Number(v)) ? Math.min(b, Math.max(a, Number(v))) : padrao);

export function normalizarGrupo(g, padrao) {
  g = g && typeof g === 'object' ? g : {};
  const itens = {};
  for (const [k, x] of Object.entries(g.itens || {})) {
    if (!/^\w+:\d+$/.test(k) || !x || typeof x !== 'object') continue;
    const i = { fonte: IDS_FONTES.has(x.fonte) ? x.fonte : '', letras: prender(x.letras, LIMITES_LETRAS.letras, null) };
    if (i.fonte || i.letras != null) itens[k] = i;
  }
  return {
    fonte: IDS_FONTES.has(g.fonte) ? g.fonte : padrao.fonte,
    letras: prender(g.letras, LIMITES_LETRAS.letras, padrao.letras),
    palavras: prender(g.palavras, LIMITES_LETRAS.palavras, padrao.palavras),
    porPalavra: !!g.porPalavra,
    itens,
    nomes: limparFontes(g.nomes),
  };
}

export const palavrasDe = (texto) => String(texto || '').trim().split(/\s+/).filter(Boolean);

/** O ajuste que vale para a palavra i do campo. */
export function ajusteDaPalavra(g, campo, i) {
  const x = (g.porPalavra && g.itens[`${campo}:${i}`]) || {};
  return { fonte: x.fonte || g.fonte, letras: x.letras ?? g.letras };
}

/** As fontes que o grupo usa (para baixar antes de desenhar). */
export function fontesDoGrupo(g) {
  return [g.fonte, ...Object.values(g.nomes || {}), ...(g.porPalavra ? Object.values(g.itens).map((x) => x.fonte).filter(Boolean) : [])];
}

/** O grupo de um nome da lista: a fonte dele no lugar da geral. */
export const grupoDoNome = (g, chave) => ({ ...g, fonte: (g.nomes && g.nomes[chave]) || g.fonte, nomes: {} });

/**
 * Uma linha de texto: { forma, avisos }, com a linha de base em y = 0 e começando perto de x = 0.
 * fontes: Map id -> fonte lida. colar: junta as letras até uma entrar na outra (letreiro).
 */
export function linhaDeTexto(fontes, g, campo, texto, altura, { colar = false } = {}) {
  const avisos = [];
  const formas = [];
  let x = 0;
  palavrasDe(texto).forEach((palavra, i) => {
    const { fonte: id, letras } = ajusteDaPalavra(g, campo, i);
    const fonte = fontes.get(id);
    if (!fonte) throw new ErroPlano(`A fonte ${fichaDaFonte(id).nome} ainda não foi lida.`);
    const { texto: limpa, faltam } = letrasDaFonte(fonte, palavra);
    if (faltam.length) avisos.push(`A fonte ${fichaDaFonte(id).nome} não tem: ${faltam.join(' ')}. Troque a fonte ou tire do texto.`);
    if (!limpa) return;
    let forma, fim;
    if (colar) {
      forma = letrasColadas(fonte, limpa, altura);
      fim = forma.length ? caixa(forma).x1 : 0;
    } else {
      const t = textoEmForma(fonte, limpa, { altura, espacamento: (altura * letras) / 100 });
      forma = t.forma;
      fim = t.glifos.length ? t.glifos[t.glifos.length - 1].x1 : 0;
      if (letras > CURSIVA_SOLTA && fichaDaFonte(id).estilo === 'cursiva' && !fichaDaFonte(id).soltas && limpa.length > 1) {
        avisos.push(`"${palavra}": a fonte ${fichaDaFonte(id).nome} é cursiva e, com esse espaço, as letras se desligam umas das outras.`);
      }
    }
    if (!forma.length) return;
    if (formas.length) {
      const espaco = (fonte.charToGlyph(' ').advanceWidth || fonte.unitsPerEm * 0.25) * (altura / alturaMaiusculaDaFonte(fonte));
      // letras mais espaçadas pedem palavras mais afastadas, senão os nomes se juntam
      x += Math.max(0, espaco + (altura * (g.palavras + Math.max(0, letras))) / 100);
    }
    formas.push(mover(forma, x, 0));
    x += fim;
  });
  return { forma: unir(...formas), avisos };
}

/** Letra por letra, cada uma encostada na anterior até entrar um pouco nela. */
function letrasColadas(fonte, palavra, altura) {
  const precisa = altura * altura * 0.004; // mm² em comum: liga sem esconder a letra
  let tudo = [];
  for (const c of Array.from(palavra)) {
    const g = textoEmForma(fonte, c, { altura }).forma;
    if (!g.length) continue;
    const cg = caixa(g);
    if (!tudo.length) { tudo = mover(g, -cg.x0, 0); continue; }
    const ct = caixa(tudo);
    const junta = (dx) => area(intersecao(tudo, mover(g, dx, 0))) >= precisa;
    let longe = ct.x1 - cg.x0, perto = longe - Math.min(cg.largura, ct.largura) * 0.45;
    if (junta(perto)) for (let k = 0; k < 12; k++) { const m = (longe + perto) / 2; if (junta(m)) perto = m; else longe = m; }
    tudo = unir(tudo, mover(g, perto, 0));
  }
  return tudo;
}
