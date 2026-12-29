// Verso gravado (Balcão, etapa 4.12f): um texto rebaixado embaixo da peça (telefone, data, recado
// ou a marca), sem gastar outra cor e sem encarecer: a primeira camada só desvia das letras.
// O texto sai espelhado no desenho, para ler certo quando a peça vira.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { textoEmForma, espelharX, caixa, mover, unir, inflar, subtrair, area } from '../base/formas2d.js';
import { extrudar } from '../base/extrudar.js';
import { poligonosParaExtrudar } from '../base/formas2d.js';
import { letrasDaFonte } from '../base/fontes.js';

export const FONTE_VERSO = 'fredoka'; // traço grosso e redondo: não falha na primeira camada
export const FUNDURA_VERSO = 0.6; // mm
export const SOBRA_EM_CIMA = 0.8; // mm de base que ficam por cima do rebaixo
const BEIRADA = 1; // mm entre as letras e a beirada (ou o furo)
const MAIOR = 7, MENOR = 2.6, BOA = 3; // mm: altura das maiúsculas

/** O texto em uma, duas ou três linhas parecidas. */
function divisoes(texto) {
  const w = texto.split(/\s+/), saida = [[texto]];
  for (const n of [2, 3]) {
    if (w.length < n) break;
    const alvo = texto.length / n, linhas = [''];
    for (const p of w) {
      const l = linhas.length - 1;
      if (linhas[l] && linhas[l].length + p.length / 2 > alvo && linhas.length < n) linhas.push(p); else linhas[l] = `${linhas[l]} ${p}`.trim();
    }
    if (linhas.length === n) saida.push(linhas);
  }
  return saida;
}

/**
 * Onde o texto cabe no verso. base: a forma da peça, já com os furos. espessura: da base (mm).
 * Devolve { forma (já espelhada, ou [] se não coube), altura (das letras), avisos }.
 */
export function desenharVerso(base, texto, fontes, espessura) {
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim(), avisos = [];
  if (!limpo) return { forma: [], altura: 0, avisos };
  if (espessura < FUNDURA_VERSO + SOBRA_EM_CIMA) return { forma: [], altura: 0, avisos: [`Para gravar no verso, a base precisa de ${(FUNDURA_VERSO + SOBRA_EM_CIMA).toLocaleString('pt-BR')} mm ou mais.`] };
  const fonte = fontes instanceof Map ? fontes.get(FONTE_VERSO) : fontes, l = letrasDaFonte(fonte, limpo);
  if (l.faltam.length) avisos.push(`O verso não tem como gravar: ${l.faltam.join(' ')}.`);
  if (!l.texto.trim()) return { forma: [], altura: 0, avisos };
  const livre = inflar(base, -BEIRADA), cb = caixa(base);
  let melhor = null;
  if (livre.length) for (const linhas of divisoes(l.texto.trim())) {
    // com 10 mm de altura, centrado em (0, 0); depois só muda de tamanho
    const passo = 14, bloco = unir(...linhas.map((t, i) => { const f = textoEmForma(fonte, t, { altura: 10, espacamento: 0.6 }).forma, c = caixa(f); return c ? mover(f, -(c.x0 + c.x1) / 2, -i * passo) : []; }));
    const c = caixa(bloco), centrado = espelharX(mover(bloco, 0, -(c.y0 + c.y1) / 2));
    // três lugares: no meio da peça, e um pouco para cima e para baixo (a argola tira o meio do lugar)
    for (const dy of [0, 0.08, -0.08]) for (const dx of [0, 0.06, -0.06]) {
      const x = (cb.x0 + cb.x1) / 2 + dx * cb.largura, y = (cb.y0 + cb.y1) / 2 + dy * cb.altura;
      const em = (h) => mover(escala(centrado, h / 10), x, y), cabe = (h) => area(subtrair(em(h), livre)) < 0.02;
      const piso = melhor ? melhor.altura * 1.04 : MENOR;
      if (piso > MAIOR || !cabe(piso)) continue;
      let lo = piso, hi = MAIOR;
      if (cabe(hi)) lo = hi; else for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (cabe(m)) lo = m; else hi = m; }
      melhor = { altura: lo, forma: em(lo) };
    }
  }
  if (!melhor) return { forma: [], altura: 0, avisos: [...avisos, `"${limpo}" não coube no verso: encurte o texto, aumente a peça ou troque o formato da base.`] };
  if (melhor.altura < BOA) avisos.push(`O texto do verso ficou com letras de ${melhor.altura.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm, difíceis de ler: encurte ou aumente a peça.`);
  return { ...melhor, avisos };
}

const escala = (forma, f) => forma.map((c) => c.map((p) => ({ x: Math.round(p.x * f), y: Math.round(p.y * f) })));

/** O chão da base com o rebaixo: as fatias [[forma, z0, z1]] até a altura z1. */
export const fatiasComVerso = (base, verso, z1) => (verso && verso.length ? [[subtrair(base, verso), 0, FUNDURA_VERSO], [base, FUNDURA_VERSO, z1]] : [[base, 0, z1]]);
/** Põe só a camada rebaixada na montagem e devolve [triângulos, de que altura a base continua]. */
export function chaoComVerso(m, base, verso) {
  if (!verso || !verso.length) return [0, 0];
  return [extrudar(m, poligonosParaExtrudar(subtrair(base, verso)), 0, FUNDURA_VERSO), FUNDURA_VERSO];
}
