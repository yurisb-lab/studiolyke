// Par que se completa (Balcão, etapa 4.12h): dois chaveiros que, juntos, formam um desenho só.
// Para casal, mãe e filha, amigas e irmãos.
//   partido  uma forma inteira (coração, círculo…) cortada ao meio, com um nome em cada lado
//   placas   duas plaquinhas de nome; quando encostam, aparece o coração no meio
// O corte (rachado, onda, encaixe ou reto) tem uma folga para as duas metades se juntarem na mão.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { retangulo, circulo, arredondar, inflar, subtrair, intersecao, unir, poligono, caixa, area, mover, separar } from '../../base/formas2d.js';
import { desenharEnfeite } from '../enfeites.js';
import { FONTE_VERSO, desenharVerso, fatiasComVerso } from '../verso.js';
import { linhaDeTexto } from './letras.js';
import { resultadoDasPecas } from './varias-pecas.js';
import { ErroPlano, conferirTraco, montarPeca, campoEngrossar, texto, numero, opcao, filamento, fmt } from './comum.js';

const RESPIRO = 2.2; // mm entre o nome e a beirada
const LETRA_MIUDA = 3.5; // mm: maiúsculas menores que isso ficam ruins de ler
const LONGE = 400;
const partido = (r) => r.jeito === 'partido';
const FORMAS = [['coracao', 'Coração'], ['circulo', 'Círculo'], ['flor', 'Flor'], ['nuvem', 'Nuvem']];

export const PAR = {
  id: 'par', nome: 'Par que se completa', arquivo: 'Par', plural: 'pares',
  grupos: [{ id: 'letras', rotulo: 'Fonte', fonte: 'fredoka', textos: ['texto', 'texto2'], soFonte: true }],
  lote: { campos: ['texto', 'texto2'], exemplo: 'Ana; João\nHelena; Mamãe\nBia; Lu', dica: 'Um par por linha, com ponto e vírgula entre os dois nomes: Ana; João. Dois pares iguais: Ana x2; João' },
  acoes: {
    casal: (r) => ({ ...r, jeito: 'partido', forma: 'coracao', corte: 'rachado' }),
    mae: (r) => ({ ...r, jeito: 'placas', corte: 'onda' }),
    amigas: (r) => ({ ...r, jeito: 'partido', forma: 'circulo', corte: 'encaixe' }),
  },
  secoes: [
    { titulo: 'Nomes', id: 'texto', campos: [
      texto('texto', 'Primeiro nome', 'Ana'), texto('texto2', 'Segundo nome', 'João', { exemplo: 'Ex.: Mamãe', mostrar: (r, lote) => !lote }),
    ] },
    { titulo: 'Comece por aqui', campos: [{ tipo: 'botoes', acao: 'modelos', rotulo: 'Modelos do par', botoes: [['casal', 'Casal'], ['mae', 'Mãe e filha'], ['amigas', 'Amigas']] }] },
    { titulo: 'Jeito', campos: [
      opcao('jeito', 'Jeito', 'partido', [['partido', 'Forma partida'], ['placas', 'Placas de nome']], { colunas: 2, dica: 'Forma partida: um desenho cortado ao meio. Placas: o coração aparece quando as duas se encostam.' }),
      opcao('forma', 'Forma', 'coracao', FORMAS, { colunas: 2, mostrar: partido }),
      opcao('corte', 'Corte', 'rachado', [['rachado', 'Rachado'], ['onda', 'Onda'], ['encaixe', 'Encaixe'], ['reto', 'Reto']], { colunas: 2 }),
    ] },
    { titulo: 'Recado no verso', campos: [texto('verso', 'Gravado atrás', '', { nota: 'opcional', max: 60, exemplo: 'Ex.: 12/06/2026', dica: 'Vai nos dois. Não gasta outra cor.' })] },
    { titulo: 'Tamanho e furo', campos: [
      numero('tamanho', 'Tamanho da forma inteira', 75, 45, 160, 1, 'mm', { mostrar: partido }),
      numero('altura', 'Altura das letras', 13, 7, 30, 0.5, 'mm', { mostrar: (r) => !partido(r) }),
      opcao('furo', 'Furo', 'sim', [['sim', 'Com furo'], ['nenhum', 'Sem furo']]), numero('diametroFuro', 'Diâmetro do furo', 4, 2, 10, 0.5, 'mm', { mostrar: (r) => r.furo !== 'nenhum' }),
    ] },
    { titulo: 'Mostrar', mostrar: (r, lote) => !lote, campos: [opcao('ver', 'Mostrar', 'montada', [['montada', 'Juntos'], ['mesa', 'Na mesa']])] },
    { titulo: 'Cores (AMS)', campos: [
      filamento('filBase', 'Primeiro', 1), filamento('filBase2', 'Segundo', 1), filamento('filLetras', 'Nomes', 4, { sobre: 'filBase' }), filamento('filCoracao', 'Coração', 4, { mostrar: (r) => !partido(r), sobre: 'filBase' }),
    ] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('folga', 'Folga do corte por lado', 0.15, 0.05, 0.6, 0.05, 'mm', { dica: 'Se as metades não se encostarem direito, aumente um pouco.' }),
      numero('base', 'Espessura da base', 3, 1.6, 8, 0.2), numero('relevo', 'Letras acima da base', 1, 0.4, 3, 0.2), campoEngrossar,
    ] },
  ],
  fontesExtras: (r) => (r.verso.trim() ? [FONTE_VERSO] : []),
  rotulo: (r) => [r.texto, r.texto2].map((t) => t.trim()).filter(Boolean).join(' e '),
  detalhe: (r) => (partido(r) ? `${FORMAS.find(([id]) => id === r.forma)[1].toLowerCase()} partido`.replace(/^(flor|nuvem) partido/, '$1 partida') : 'placas com coração'),
  gerar,
};

/** O que fica à esquerda do corte em x = 0. alto: a altura da forma, para a ponta do corte cair fora dela. */
function ladoEsquerdo(corte, alto) {
  const H = alto / 2 + 6, pts = [];
  if (corte === 'onda') for (let y = -H; y <= H; y += 0.5) pts.push([Math.sin((y / alto) * Math.PI * 3) * Math.min(3.2, alto * 0.07), y]);
  else if (corte === 'rachado') {
    const n = 7, lado = Math.min(3.6, alto * 0.075);
    for (let i = 0; i <= n; i++) pts.push([(i % 2 ? 1 : -1) * lado * (i % 3 ? 1 : 0.55), -H + (2 * H * i) / n]);
  } else pts.push([0, -H], [0, H]);
  let esq = poligono([[-LONGE, -LONGE], [pts[0][0], -LONGE], ...pts, [pts[pts.length - 1][0], LONGE], [-LONGE, LONGE]].flat());
  if (corte === 'encaixe') { // o pino de quebra-cabeça: o pescoço é mais estreito que a cabeça
    const R = Math.min(5, alto * 0.09);
    esq = arredondarDentro(unir(esq, circulo(R * 1.25, 0, R), retangulo(-1, -R * 0.62, R, R * 0.62)), R * 0.25);
  }
  return esq;
}
/** Tira os cantos vivos de dentro (o bico não faz, e a outra metade não entra). */
const arredondarDentro = (f, r) => inflar(inflar(f, r), -r);

/** O maior pedaço (o corte pode deixar uma lasca solta na beirada). */
const oMaior = (f) => separar(f).sort((a, b) => area(b) - area(a))[0] || [];

/** O maior lugar para um texto de proporção "porAlto" (largura ÷ altura) dentro da forma: { x, y, altura }. */
export function maiorLugar(forma, porAlto) {
  const c = caixa(forma), passo = Math.max(0.5, c.altura / 90), linhas = [];
  for (let y = c.y0 + passo / 2; y < c.y1; y += passo) {
    const faixas = separar(intersecao(forma, retangulo(c.x0 - 1, y - 0.05, c.x1 + 1, y + 0.05))).map(caixa).sort((a, b) => b.largura - a.largura);
    linhas.push(faixas[0] ? { y, x0: faixas[0].x0, x1: faixas[0].x1 } : null);
  }
  let melhor = null;
  for (let i = 0; i < linhas.length; i++) {
    let x0 = -Infinity, x1 = Infinity;
    for (let j = i; j < linhas.length && linhas[j]; j++) {
      x0 = Math.max(x0, linhas[j].x0);
      x1 = Math.min(x1, linhas[j].x1);
      if (x1 <= x0) break;
      const altura = Math.min((j - i + 1) * passo, (x1 - x0) / porAlto);
      if (!melhor || altura > melhor.altura + 1e-6) melhor = { altura, x: (x0 + x1) / 2, y: (linhas[i].y + linhas[j].y) / 2 };
    }
  }
  return melhor;
}

function gerar(r, fontes) {
  const nomes = [r.texto.trim(), r.texto2.trim()], avisos = [], g = r.grupos.letras;
  if (!nomes[0] || !nomes[1]) throw new ErroPlano('O par precisa de dois nomes. Na lista, separe com ponto e vírgula: Ana; João');
  const linha = (i, altura) => {
    const l = linhaDeTexto(fontes, g, i ? 'texto2' : 'texto', nomes[i], altura);
    if (!l.forma.length) throw new ErroPlano('A fonte escolhida não tem essas letras.');
    return l;
  };
  const rf = r.furo === 'nenhum' ? 0 : r.diametroFuro / 2, R = rf + 2, metades = [];
  let coracao = null, inteira, lugares = [null, null];

  if (partido(r)) {
    inteira = r.forma === 'circulo' ? circulo(0, 0, r.tamanho / 2) : desenharEnfeite(r.forma, r.tamanho).corpo;
  } else {
    // [ nome | meio coração ][ meio coração | nome ]: a altura é a das letras ou a do coração
    const textos = [0, 1].map((i) => caixa(linha(i, r.altura).forma)), alto = Math.max(r.altura * 1.9, ...textos.map((c) => c.altura + 2 * RESPIRO + 1)), T = alto - 2 * 1.8;
    const c = desenharEnfeite('coracao', T).corpo, meio = caixa(c).largura / 2 + 2, furo = rf ? 2 * rf + 3.4 : RESPIRO;
    const x = textos.map((t) => meio + t.largura + 1.2 + furo);
    inteira = arredondar(retangulo(-x[0], -alto / 2, x[1], alto / 2), Math.min(6, alto * 0.24));
    coracao = c;
    lugares = textos.map((t, i) => ({ x: (i ? 1 : -1) * (meio + t.largura / 2), y: 0, altura: r.altura }));
  }
  const alto = caixa(inteira).altura, esquerda = ladoEsquerdo(r.corte, alto);
  const partes = [intersecao(inteira, inflar(esquerda, -r.folga)), subtrair(inteira, inflar(esquerda, r.folga))].map(oMaior);
  partes.forEach((parte, i) => {
    let base = parte, furo = null;
    const c = caixa(parte);
    if (rf && partido(r)) { // a argola em cima, no meio da metade
      const x = i ? c.x1 - c.largura * 0.5 : c.x0 + c.largura * 0.5, topo = caixa(intersecao(parte, retangulo(x - 0.1, c.y0 - 1, x + 0.1, c.y1 + 1))).y1, y = topo + rf * 0.6;
      base = unir(parte, circulo(x, y, R));
      furo = circulo(x, y, rf);
    } else if (rf) furo = circulo(i ? c.x1 - rf - 2.2 : c.x0 + rf + 2.2, 0, rf);
    if (furo) base = subtrair(base, furo);
    let letras;
    if (partido(r)) {
      const um = linha(i, 10), cx = caixa(um.forma), livre = inflar(furo ? subtrair(parte, inflar(furo, 0.8)) : parte, -RESPIRO), lugar = livre.length && maiorLugar(livre, cx.largura / cx.altura);
      if (!lugar) throw new ErroPlano('O nome não coube na metade: aumente o tamanho.');
      // (a caixa do texto tem a folga de um passo da procura)
      const h = (10 * lugar.altura * 0.97) / cx.altura, l = linha(i, h), cl = caixa(l.forma);
      avisos.push(...l.avisos);
      if (h < LETRA_MIUDA) avisos.push(`"${nomes[i]}" ficou com letras de ${fmt(h)} mm, difíceis de ler: aumente o tamanho ou use as placas de nome.`);
      letras = mover(l.forma, lugar.x - (cl.x0 + cl.x1) / 2, lugar.y - (cl.y0 + cl.y1) / 2);
    } else {
      const l = linha(i, r.altura), cl = caixa(l.forma);
      avisos.push(...l.avisos);
      letras = mover(l.forma, lugares[i].x - (cl.x0 + cl.x1) / 2, -(cl.y0 + cl.y1) / 2);
    }
    letras = intersecao(conferirTraco(letras, r.engrossar, avisos), base);
    metades.push({ base, letras, coracao: coracao && intersecao(coracao, base) });
  });

  const z = r.base + r.relevo;
  const pecas = metades.map(({ base, letras, coracao: c }, i) => {
    const verso = r.verso.trim() ? desenharVerso(base, r.verso, fontes, r.base) : { forma: [], avisos: [] }, m = montarPeca(`${nomes[i]} (par de ${nomes[1 - i]})`, [
      { nome: 'Base', fil: i ? r.filBase2 : r.filBase, fatias: fatiasComVerso(base, verso.forma, r.base) },
      { nome: 'Nome', fil: r.filLetras, fatias: [[letras, r.base, z]] }, { nome: 'Coração', fil: r.filCoracao, fatias: c ? [[c, r.base, z]] : [] },
    ]);
    avisos.push(...verso.avisos);
    return { malha: m.malha, peca: nomes[i], no: { z: 0 } };
  });
  const c = caixa(unir(metades[0].base, metades[1].base));
  if (Math.max(c.largura, c.altura) > 246 * (partido(r) ? 1 : 2)) throw new ErroPlano('O par passou da mesa da A1 (256 mm): diminua o tamanho.');
  if (r.filLetras === r.filBase || r.filLetras === r.filBase2) avisos.push('Nome e base no mesmo filamento: o nome não vai aparecer em outra cor.');
  const saida = resultadoDasPecas(pecas, r.ver !== 'mesa');
  saida.malha.nome = `Par ${PAR.rotulo(r)}`;
  return { ...saida, avisos: [...new Set(avisos)], metades, titulo: `${fmt(c.largura)} × ${fmt(c.altura)} mm juntos`, detalhe: PAR.detalhe(r), medidas: { largura: c.largura, altura: c.altura, espessura: z } };
}
